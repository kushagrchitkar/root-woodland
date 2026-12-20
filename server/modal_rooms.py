"""
Root Woodland multi-iPhone room server, deployed on Modal.

    modal deploy server/modal_rooms.py

REST:
    GET  /health                 -> {"ok": true}
    POST /api/rooms              {clientId, name} -> {code, room}
    GET  /api/rooms/{code}       -> {room} | 404
WebSocket:
    /ws/{code}?clientId=...&name=...

Rooms live in memory for instant fan-out (one container: max_containers=1) and
are written through to a modal.Dict after every change, so an idle scale-down
or a restart never loses a family game. The room rules are a line-for-line
port of src/online/protocol.ts (which the local test server runs directly).
"""


import asyncio
import json
import random
import re
import time
import traceback
from typing import Any

import modal

app = modal.App("root-woodland-rooms")
image = modal.Image.debian_slim().pip_install("fastapi[standard]")
store = modal.Dict.from_name("root-woodland-rooms-store", create_if_missing=True)

FACTIONS = ["marquise", "eyrie", "alliance", "vagabond"]
SHORT_NAME = {"marquise": "Cats", "eyrie": "Eyrie", "alliance": "Alliance", "vagabond": "Vagabond"}
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O or 1/I
ROOM_TTL_MS = 48 * 60 * 60 * 1000
MAX_STATE_BYTES = 2_000_000
MAX_NAME_LENGTH = 16
WOODLAND_WORDS = [
    "FERN", "BARK", "DEER", "HAWK", "LEAF", "FAWN", "HARE", "WREN", "LARK", "BEAR",
    "DALE", "GLEN", "VALE", "TERN", "SWAN", "DUSK", "MUSK", "HUSK", "NEST", "FLAX",
    "BURR", "CUBS", "PAWS", "TUSK", "ELKS", "YEWS", "KELP", "SAGE", "RUSH", "REED",
    "SEED", "HERB", "BEAN", "PEAR", "PLUM", "MEAD", "HAZE", "GALE", "LYNX", "STAG",
    "BUCK", "DUCK", "TEAL", "WASP", "GNAT", "SLUG", "CRAG", "PEAK", "LAKE", "TREE",
    "PATH", "GRUB", "DEWY", "MULE", "RAMS", "BEES", "HEMP", "MAST", "PUCK", "SUNS",
]


def now_ms() -> int:
    return int(time.time() * 1000)


# ---------------------------------------------------------------- room rules (mirror of protocol.ts)


def normalize_code(raw: str) -> str:
    return re.sub(r"[^A-Z]", "", (raw or "").upper())[:4]


def is_valid_code(code: str) -> bool:
    return len(code) == 4 and all(ch in CODE_ALPHABET for ch in code)


def clean_name(name: Any, fallback: str = "Player") -> str:
    n = re.sub(r"\s+", " ", name).strip()[:MAX_NAME_LENGTH] if isinstance(name, str) else ""
    return n or fallback


def empty_seat(mode: str) -> dict:
    return {"mode": mode, "name": "", "clientId": None, "connected": False}


def create_room(code: str, client_id: str, name: Any, now: int) -> dict:
    host = clean_name(name)
    return {
        "code": code,
        "hostClientId": client_id,
        "hostName": host,
        "hostConnected": False,
        "status": "lobby",
        "revision": 0,
        "openHand": False,
        "quickSetup": True,
        "seats": {
            "marquise": {"mode": "human", "name": host, "clientId": client_id, "connected": False},
            "eyrie": empty_seat("open"),
            "alliance": empty_seat("bot"),
            "vagabond": empty_seat("bot"),
        },
        "stateJson": None,
        "lastAction": None,
        "createdAt": now,
        "updatedAt": now,
    }


def seat_of(room: dict, client_id: str | None) -> str | None:
    if not client_id:
        return None
    for f in FACTIONS:
        s = room["seats"][f]
        if s["mode"] == "human" and s["clientId"] == client_id:
            return f
    return None


def seat_display_name(room: dict, f: str) -> str:
    s = room["seats"][f]
    if s["mode"] == "bot":
        return f"{SHORT_NAME[f]} Bot"
    if s["mode"] == "human":
        return s["name"] or SHORT_NAME[f]
    return SHORT_NAME[f]


def refresh_presence(room: dict, live: set[str]) -> bool:
    changed = False
    for f in FACTIONS:
        s = room["seats"][f]
        on = s["mode"] == "human" and bool(s["clientId"]) and s["clientId"] in live
        if s["connected"] != on:
            s["connected"] = on
            changed = True
    host = room["hostClientId"] in live
    if room["hostConnected"] != host:
        room["hostConnected"] = host
        changed = True
    return changed


def bot_driver_client_id(room: dict) -> str | None:
    if room["hostConnected"]:
        return room["hostClientId"]
    for f in FACTIONS:
        s = room["seats"][f]
        if s["mode"] == "human" and s["connected"] and s["clientId"]:
            return s["clientId"]
    return None


def can_commit_for(room: dict, client_id: str, faction: str) -> bool:
    s = room["seats"].get(faction)
    if not s:
        return False
    if s["mode"] == "human":
        return s["clientId"] == client_id
    if s["mode"] == "bot":
        return bot_driver_client_id(room) == client_id
    return False


def lobby_counts(room: dict) -> tuple[int, int]:
    modes = [room["seats"][f]["mode"] for f in FACTIONS]
    active = sum(1 for m in modes if m in ("human", "bot"))
    humans = sum(1 for m in modes if m == "human")
    return active, humans


def presence_view(room: dict) -> dict:
    return {k: v for k, v in room.items() if k != "stateJson"}


def _err(code: str, message: str) -> dict:
    return {"kind": "reply", "message": {"type": "error", "code": code, "message": message}}


def _valid_state(x: Any) -> bool:
    return isinstance(x, str) and 2 < len(x) <= MAX_STATE_BYTES


def _commit_id(msg: dict) -> str | None:
    c = msg.get("commitId")
    return c[:64] if isinstance(c, str) else None


def handle_message(room: dict, client_id: str, msg: Any, now: int) -> dict:
    """Returns {"kind": "reply", "message": ...} or {"kind": "change", "full": bool}."""
    if not isinstance(msg, dict):
        return _err("badRequest", "Unknown message")
    is_host = client_id == room["hostClientId"]
    t = msg.get("type")

    def touch(full: bool) -> dict:
        room["updatedAt"] = now
        return {"kind": "change", "full": full}

    if t == "ping":
        return {"kind": "reply", "message": {"type": "pong", "at": now}}

    if t == "claimSeat":
        f = msg.get("faction")
        if f not in FACTIONS:
            return _err("badRequest", "Unknown seat")
        seat = room["seats"][f]
        mine = seat_of(room, client_id)
        if seat["mode"] == "human" and seat["clientId"] == client_id:
            if "name" in msg and msg["name"] is not None:
                seat["name"] = clean_name(msg["name"], seat["name"] or "Player")
            return touch(False)
        if seat["mode"] != "open":
            return _err("forbidden", "That seat is not open")
        fallback = room["seats"][mine]["name"] if mine else (room["hostName"] if is_host else "Player")
        name = clean_name(msg.get("name"), fallback)
        if mine:
            room["seats"][mine] = empty_seat("open")
        room["seats"][f] = {"mode": "human", "name": name, "clientId": client_id, "connected": True}
        if is_host:
            room["hostName"] = name
        return touch(False)

    if t == "releaseSeat":
        f = msg.get("faction")
        if f not in FACTIONS:
            return _err("badRequest", "Unknown seat")
        seat = room["seats"][f]
        if seat["mode"] != "human" or seat["clientId"] != client_id:
            return _err("forbidden", "Not your seat")
        room["seats"][f] = empty_seat("open")
        return touch(False)

    if t == "configureSeat":
        if not is_host:
            return _err("forbidden", "Only the host can change seats")
        f = msg.get("faction")
        if f not in FACTIONS:
            return _err("badRequest", "Unknown seat")
        mode = msg.get("mode")
        if mode not in ("open", "bot", "off"):
            return _err("badRequest", "Unknown seat mode")
        seat = room["seats"][f]
        if room["status"] == "playing" and (mode == "off" or seat["mode"] == "off"):
            return _err("invalid", "Factions can’t join or leave mid-game")
        if seat["mode"] == "human" and seat["connected"] and seat["clientId"] != client_id:
            return _err("forbidden", "That player is still connected")
        if seat["mode"] == mode:
            return touch(False)
        room["seats"][f] = empty_seat(mode)
        return touch(False)

    if t == "updateOptions":
        if not is_host:
            return _err("forbidden", "Only the host can change options")
        if room["status"] != "lobby":
            return _err("invalid", "Options are set in the lobby")
        if isinstance(msg.get("openHand"), bool):
            room["openHand"] = msg["openHand"]
        if isinstance(msg.get("quickSetup"), bool):
            room["quickSetup"] = msg["quickSetup"]
        return touch(False)

    if t == "updateName":
        f = seat_of(room, client_id)
        name = clean_name(msg.get("name"), room["seats"][f]["name"] if f else "Player")
        if f:
            room["seats"][f]["name"] = name
        if is_host:
            room["hostName"] = name
        return touch(False)

    if t == "startGame":
        if not is_host:
            return _err("forbidden", "Only the host can start")
        if room["status"] != "lobby":
            return _err("invalid", "The game has already started")
        if not _valid_state(msg.get("stateJson")):
            return _err("badRequest", "Bad game state")
        active, humans = lobby_counts(room)
        if active < 2:
            return _err("invalid", "Pick at least 2 factions")
        if humans < 1:
            return _err("invalid", "At least one player needs a seat")
        for f in FACTIONS:
            if room["seats"][f]["mode"] == "open":
                room["seats"][f] = empty_seat("off")
        room["status"] = "playing"
        room["revision"] = 1
        room["stateJson"] = msg["stateJson"]
        room["lastAction"] = {
            "actorFaction": seat_of(room, client_id),
            "actorName": room["hostName"],
            "summary": "Started the game",
            "at": now,
        }
        return touch(True)

    if t == "commit":
        if room["status"] != "playing":
            return _err("invalid", "No game in progress")
        f = msg.get("deciderFaction")
        if not _valid_state(msg.get("stateJson")) or f not in FACTIONS:
            return _err("badRequest", "Bad move")
        if msg.get("expectedRevision") != room["revision"]:
            return {"kind": "reply", "message": {"type": "conflict", "room": room}}
        if not can_commit_for(room, client_id, f):
            return _err("forbidden", "Not your turn to decide")
        room["revision"] += 1
        room["stateJson"] = msg["stateJson"]
        summary = msg.get("summary")
        room["lastAction"] = {
            "actorFaction": f,
            "actorName": seat_display_name(room, f),
            "summary": summary[:120] if isinstance(summary, str) else "",
            "at": now,
            "commitId": _commit_id(msg),
        }
        return touch(True)

    if t == "undo":
        if room["status"] != "playing":
            return _err("invalid", "No game in progress")
        if not _valid_state(msg.get("stateJson")):
            return _err("badRequest", "Bad undo")
        if msg.get("expectedRevision") != room["revision"]:
            return {"kind": "reply", "message": {"type": "conflict", "room": room}}
        f = seat_of(room, client_id)
        if not is_host and not f:
            return _err("forbidden", "Only players can undo")
        room["revision"] += 1
        room["stateJson"] = msg["stateJson"]
        room["lastAction"] = {
            "actorFaction": f,
            "actorName": seat_display_name(room, f) if f else room["hostName"],
            "summary": "Undo",
            "at": now,
            "commitId": _commit_id(msg),
            "undo": True,
        }
        return touch(True)

    if t == "returnToLobby":
        if not is_host:
            return _err("forbidden", "Only the host can do that")
        room["status"] = "lobby"
        room["stateJson"] = None
        room["revision"] += 1
        room["lastAction"] = None
        return touch(True)

    return _err("badRequest", "Unknown message")


# ---------------------------------------------------------------- ASGI app


def build_app():
    from fastapi import FastAPI, WebSocket, WebSocketDisconnect
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse

    api = FastAPI(title="Root Woodland Rooms")
    api.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    rooms: dict[str, dict] = {}
    sockets: dict[str, set] = {}  # code -> {(client_id, websocket)}
    locks: dict[str, asyncio.Lock] = {}
    last_scan = {"at": 0}

    def lock_for(code: str) -> asyncio.Lock:
        if code not in locks:
            locks[code] = asyncio.Lock()
        return locks[code]

    def live_ids(code: str) -> set[str]:
        return {cid for cid, _ in sockets.get(code, set())}

    def fresh(room: dict) -> bool:
        return now_ms() - room.get("updatedAt", 0) <= ROOM_TTL_MS

    async def persist(room: dict) -> None:
        try:
            await store.put.aio(room["code"], json.dumps(room))
        except Exception as e:  # never let storage hiccups break live play
            print("persist failed", room["code"], e)

    writing: set[str] = set()
    dirty: set[str] = set()

    def schedule_persist(room: dict) -> None:
        """Write-behind: broadcasts never wait on storage; the latest room always lands."""
        code = room["code"]
        dirty.add(code)
        if code in writing:
            return
        writing.add(code)

        async def writer() -> None:
            try:
                while code in dirty:
                    dirty.discard(code)
                    await persist(room)
            finally:
                writing.discard(code)

        asyncio.create_task(writer())

    async def load(code: str) -> dict | None:
        room = rooms.get(code)
        if room is None:
            try:
                raw = await store.get.aio(code)
            except Exception as e:
                print("load failed", code, e)
                raw = None
            if raw:
                room = json.loads(raw)
                room["hostConnected"] = False
                for f in FACTIONS:
                    room["seats"][f]["connected"] = False
                rooms[code] = room
        if room is not None and not fresh(room) and not sockets.get(code):
            rooms.pop(code, None)
            try:
                await store.pop.aio(code)
            except Exception:
                pass
            return None
        return room

    async def prune_stale() -> None:
        """At most hourly: drop rooms idle for more than 48 hours."""
        if now_ms() - last_scan["at"] < 3_600_000:
            return
        last_scan["at"] = now_ms()
        try:
            async for key in store.keys.aio():
                try:
                    raw = await store.get.aio(key)
                    room = json.loads(raw) if raw else None
                    if not room or (not fresh(room) and not sockets.get(key)):
                        await store.pop.aio(key)
                        rooms.pop(key, None)
                except Exception:
                    continue
        except Exception as e:
            print("prune failed", e)

    async def send(ws: WebSocket, msg: dict) -> None:
        try:
            await ws.send_text(json.dumps(msg))
        except Exception:
            pass

    async def broadcast(code: str, msg: dict) -> None:
        text = json.dumps(msg)
        targets = list(sockets.get(code, set()))

        async def one(ws: WebSocket) -> None:
            try:
                await ws.send_text(text)
            except Exception:
                pass

        await asyncio.gather(*(one(ws) for _, ws in targets))

    @api.get("/health")
    async def health():
        return {"ok": True}

    @api.post("/api/rooms")
    async def create(body: dict):
        client_id = body.get("clientId") if isinstance(body, dict) else None
        if not isinstance(client_id, str) or not client_id:
            return JSONResponse({"error": "clientId required"}, status_code=400)
        asyncio.create_task(prune_stale())
        taken_cache: dict[str, bool] = {}

        async def taken(code: str) -> bool:
            if code in rooms:
                return True
            if code not in taken_cache:
                taken_cache[code] = (await load(code)) is not None
            return taken_cache[code]

        words = WOODLAND_WORDS[:]
        random.shuffle(words)
        code = None
        for w in words:
            if not await taken(w):
                code = w
                break
        while code is None:
            c = "".join(random.choice(CODE_ALPHABET) for _ in range(4))
            if not await taken(c):
                code = c
        room = create_room(code, client_id[:64], body.get("name"), now_ms())
        rooms[code] = room
        await persist(room)
        return {"code": code, "room": room}

    @api.get("/api/rooms/{code}")
    async def get_room(code: str):
        room = await load(normalize_code(code))
        if room is None:
            return JSONResponse({"error": "Room not found"}, status_code=404)
        return {"room": room}

    @api.websocket("/ws/{code}")
    async def ws_room(ws: WebSocket, code: str):
        try:
            await run_socket(ws, code)
        except Exception:
            traceback.print_exc()
            try:
                # Modal's ASGI bridge needs a string close reason, never None.
                await ws.close(code=1011, reason="server error")
            except Exception:
                pass

    async def run_socket(ws: WebSocket, code: str) -> None:
        await ws.accept()
        code = normalize_code(code)
        client_id = (ws.query_params.get("clientId") or "")[:64]
        room = await load(code) if is_valid_code(code) else None
        if room is None or not client_id:
            await send(ws, {"type": "error", "code": "notFound", "message": "Room not found"})
            await ws.close(code=4404, reason="Room not found")
            return
        entry = (client_id, ws)
        async with lock_for(code):
            sockets.setdefault(code, set()).add(entry)
            changed = refresh_presence(room, live_ids(code))
            await send(ws, {"type": "snapshot", "room": room})
            if changed:
                await broadcast(code, {"type": "presence", "room": presence_view(room)})
        try:
            while True:
                text = await ws.receive_text()
                try:
                    msg = json.loads(text)
                except Exception:
                    await send(ws, {"type": "error", "code": "badRequest", "message": "Bad JSON"})
                    continue
                async with lock_for(code):
                    out = handle_message(room, client_id, msg, now_ms())
                    if out["kind"] == "reply":
                        await send(ws, out["message"])
                        continue
                    refresh_presence(room, live_ids(code))
                    if out["full"]:
                        await broadcast(code, {"type": "snapshot", "room": room})
                    else:
                        await broadcast(code, {"type": "presence", "room": presence_view(room)})
                    schedule_persist(room)
        except WebSocketDisconnect:
            pass
        except Exception as e:
            print("socket error", code, e)
        finally:
            async with lock_for(code):
                sockets.get(code, set()).discard(entry)
                if refresh_presence(room, live_ids(code)):
                    await broadcast(code, {"type": "presence", "room": presence_view(room)})

    return api


@app.function(image=image, max_containers=1, scaledown_window=300, timeout=3600)
@modal.concurrent(max_inputs=500)
@modal.asgi_app()
def web():
    return build_app()

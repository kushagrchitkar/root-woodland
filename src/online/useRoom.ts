/** React binding for one online room: live room, local game, optimistic commits. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { serializeGame, type Faction, type GameState } from '../engine'
import { RoomConnection, randomId, type ConnStatus } from './client'
import { adoptSnapshot, type LocalGame } from './sync'
import type { ClientMessage, Room, ServerMessage } from './types'

export interface RoomHandle {
  room: Room | null
  status: ConnStatus
  game: LocalGame | null
  /** True while one of our writes awaits the server's echo. */
  pending: boolean
  /** "Room not found" and similar dead ends. */
  fatal: string | null
  /** Last rejected request, e.g. "That seat is not open". */
  notice: { text: string; at: number } | null
  send: (msg: ClientMessage) => boolean
  commit: (next: GameState, decider: Faction, summary?: string) => boolean
  undo: (next: GameState) => boolean
}

export function useRoom({
  code,
  serverUrl,
  clientId,
  name,
}: {
  code: string
  serverUrl: string
  clientId: string
  name: string
}): RoomHandle {
  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState<ConnStatus>('connecting')
  const [game, setGameState] = useState<LocalGame | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null)
  const gameRef = useRef<LocalGame | null>(null)
  const pendingRef = useRef<string | null>(null)
  const confirmedRef = useRef<LocalGame | null>(null)
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const connRef = useRef<RoomConnection | null>(null)
  const nameRef = useRef(name)
  nameRef.current = name

  const setGame = (g: LocalGame | null) => {
    gameRef.current = g
    setGameState(g)
  }
  const setPending = (id: string | null) => {
    pendingRef.current = id
    setPendingId(id)
    clearTimeout(pendingTimer.current)
    // An echo that never comes means a half-dead socket: replace it and take the server's snapshot.
    if (id)
      pendingTimer.current = setTimeout(
        () => pendingRef.current === id && connRef.current?.restart(),
        12_000,
      )
  }

  useEffect(() => {
    setRoom(null)
    setFatal(null)
    setGame(null)
    setPending(null)
    confirmedRef.current = null
    const onMessage = (msg: ServerMessage, info: { initial: boolean }) => {
      if (msg.type === 'snapshot' || msg.type === 'conflict') {
        setRoom(msg.room)
        const r = adoptSnapshot(gameRef.current, msg.room, {
          pendingCommitId: pendingRef.current,
          initial: info.initial,
          conflict: msg.type === 'conflict',
        })
        if (r.changed) setGame(r.game)
        if (r.settled) {
          setPending(null)
          confirmedRef.current = r.game
        }
        if (msg.type === 'conflict')
          setNotice({ text: 'Someone moved first — synced to the latest board.', at: Date.now() })
      } else if (msg.type === 'presence') {
        setRoom((prev) => ({ ...msg.room, stateJson: prev?.stateJson ?? null }))
      } else if (msg.type === 'error') {
        if (msg.code === 'notFound') setFatal(msg.message || 'Room not found')
        else {
          setNotice({ text: msg.message, at: Date.now() })
          // A rejected write: drop the optimistic state and go back to what the server has.
          if (pendingRef.current) {
            setGame(confirmedRef.current)
            setPending(null)
          }
        }
      }
    }
    const conn = new RoomConnection({
      serverUrl,
      code,
      clientId,
      name: nameRef.current,
      onMessage,
      onStatus: setStatus,
    })
    connRef.current = conn
    conn.start()
    return () => {
      clearTimeout(pendingTimer.current)
      conn.close()
      if (connRef.current === conn) connRef.current = null
    }
  }, [code, serverUrl, clientId])

  const send = useCallback((msg: ClientMessage) => connRef.current?.send(msg) ?? false, [])

  const write = useCallback(
    (kind: 'commit' | 'undo', next: GameState, decider?: Faction, summary?: string) => {
      const cur = gameRef.current
      if (!cur) return false
      const commitId = randomId()
      const stateJson = serializeGame(next)
      const ok =
        kind === 'commit'
          ? send({
              type: 'commit',
              expectedRevision: cur.rev,
              stateJson,
              deciderFaction: decider!,
              summary,
              commitId,
            })
          : send({ type: 'undo', expectedRevision: cur.rev, stateJson, commitId })
      if (!ok) return false
      setPending(commitId)
      setGame({ state: next, rev: cur.rev + 1 })
      return true
    },
    [send],
  )

  const commit = useCallback(
    (next: GameState, decider: Faction, summary?: string) => write('commit', next, decider, summary),
    [write],
  )
  const undo = useCallback((next: GameState) => write('undo', next), [write])

  return { room, status, game, pending: pendingId !== null, fatal, notice, send, commit, undo }
}

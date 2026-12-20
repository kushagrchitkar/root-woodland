/**
 * Multi-iPhone online rooms: the wire protocol shared by the web client, the
 * Modal room server (server/modal_rooms.py) and the local Node test server
 * (server/local_rooms.mjs). Types only: the constants live in protocol.ts.
 */
import type { Faction } from '../engine'

export type RoomStatus = 'lobby' | 'playing'
export type SeatMode = 'open' | 'human' | 'bot' | 'off'
/** Modes the host may set directly (a seat only becomes `human` when someone claims it). */
export type HostSeatMode = 'open' | 'bot' | 'off'

export interface Seat {
  mode: SeatMode
  name: string
  clientId: string | null
  connected: boolean
}

export interface LastAction {
  actorFaction: Faction | null
  actorName: string
  summary: string
  at: number
  /** Echo of the committing client's id for this change, so it can recognise its own write. */
  commitId?: string | null
  undo?: boolean
}

export interface Room {
  code: string
  hostClientId: string
  hostName: string
  hostConnected: boolean
  status: RoomStatus
  revision: number
  openHand: boolean
  quickSetup: boolean
  seats: Record<Faction, Seat>
  /** Serialized GameState (no undo history); null in the lobby. Omitted on presence updates. */
  stateJson: string | null
  lastAction: LastAction | null
  createdAt: number
  updatedAt: number
}

export type ClientMessage =
  | { type: 'claimSeat'; faction: Faction; name?: string }
  | { type: 'releaseSeat'; faction: Faction }
  | { type: 'configureSeat'; faction: Faction; mode: HostSeatMode }
  | { type: 'updateOptions'; openHand?: boolean; quickSetup?: boolean }
  | { type: 'updateName'; name: string }
  | { type: 'startGame'; stateJson: string }
  | {
      type: 'commit'
      expectedRevision: number
      stateJson: string
      deciderFaction: Faction
      summary?: string
      commitId?: string
    }
  | { type: 'undo'; expectedRevision: number; stateJson: string; commitId?: string }
  | { type: 'returnToLobby' }
  | { type: 'ping' }

export type ErrorCode = 'notFound' | 'forbidden' | 'invalid' | 'badRequest'

export type ServerMessage =
  /** Full room including stateJson: on connect, start, commit, undo, return to lobby. */
  | { type: 'snapshot'; room: Room }
  /** Seats / names / options / connection changes. `room.stateJson` is left out: keep yours. */
  | { type: 'presence'; room: Omit<Room, 'stateJson'> & { stateJson?: undefined } }
  /** Your write was based on an old revision: here is the current room, resync to it. */
  | { type: 'conflict'; room: Room }
  | { type: 'error'; code: ErrorCode; message: string }
  | { type: 'pong'; at: number }

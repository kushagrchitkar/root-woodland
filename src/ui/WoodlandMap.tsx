/**
 * The interactive Autumn map: painted forests, river, dirt trails, clearings
 * with every piece, live action previews, floating event popups, and
 * touch-friendly pan & pinch zoom.
 */
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as RPointerEvent,
} from 'react'
import {
  CLEARINGS,
  FORESTS,
  RIVER_POLYLINE,
  ROADS,
  clearingDef,
  getClearingRule,
  totalSlots,
  type Faction,
  type GameState,
  type PawnLocation,
} from '../engine'
import { GrovePattern, TreeDefs } from './WoodlandArt'
import { CREAM, Glyph, INK, pieceGlyph, suitGlyph, warriorGlyph } from './icons'
import { FACTION_COLOR, FACTION_SHORT, SUIT_COLOR, SUIT_NAME } from './theme'

export type Loc = { kind: 'clearing'; id: number } | { kind: 'forest'; id: string }
export interface Pip {
  text: string
  tone: 'gold' | 'red' | 'blue' | 'green' | 'wood'
}
export interface MapTarget {
  kind: 'clearing' | 'forest'
  id: string
  pips?: Pip[]
}
export interface MapArrow {
  from: Loc
  to: Loc
  strong?: boolean
}
export interface MapPopup {
  key: string
  clearingId: number
  label: string
  tone: string
  delay: number
}

export interface WoodlandMapProps {
  state: GameState
  targets?: MapTarget[]
  selected?: number[]
  pulse?: number[]
  arrows?: MapArrow[]
  woodPath?: { roads: [number, number][]; sources: number[] } | null
  popups?: MapPopup[]
  verdict?: { clearingId: number; text: string; ok: boolean } | null
  onClearing?: (id: number) => void
  onForest?: (id: string) => void
}

const R = 60
/** Clearing art is drawn for R=60 and scaled up so pieces stay legible on phones. */
const K = 1.17
const RK = R * K
const BASE = { x: 12, y: -18, w: 978, h: 726 }
const MIN_W = BASE.w / 3.2
const ASPECT = BASE.w / BASE.h
/** Room kept free for the zoom buttons (44px + margins). */
const ZPAD = 56

// ---------------------------------------------------------------- static scenery

type Pt = [number, number]

function centroid(pts: Pt[]): Pt {
  return [
    pts.reduce((s, p) => s + p[0], 0) / pts.length,
    pts.reduce((s, p) => s + p[1], 0) / pts.length,
  ]
}

function inset(pts: Pt[], k: number): Pt[] {
  const c = centroid(pts)
  return pts.map(([x, y]) => [x + (c[0] - x) * k, y + (c[1] - y) * k])
}

const FOREST_FACES: Record<string, number[]> = {
  F1: [1, 5, 2, 10],
  F2: [1, 10, 12, 9],
  F3: [10, 11, 12],
  F4: [2, 6, 11, 10],
  F5: [6, 3, 11],
  F6: [11, 3, 7],
  F7: [12, 11, 7],
  F8: [9, 12, 4],
  F9: [4, 12, 7, 8],
}

const FOREST_POLYS: Record<string, Pt[]> = Object.fromEntries(
  Object.entries(FOREST_FACES).map(([id, face]) => [
    id,
    face.map((c) => [clearingDef(c).x, clearingDef(c).y] as Pt),
  ]),
)

function pointInPoly([x, y]: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!
    const [xj, yj] = poly[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function segDist([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

interface Tree {
  x: number
  y: number
  s: number
  kind: number
  color: string
}

const TREE_COLORS = [
  '#71983e',
  '#669746',
  '#d1a12f',
  '#538346',
  '#df832f',
  '#c4542b',
  '#eab43d',
  '#8aab4b',
]

const TREES: Tree[] = (() => {
  let seed = 1234567
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const roadSegs = ROADS.map(([a, b]) => [
    [clearingDef(a).x, clearingDef(a).y] as Pt,
    [clearingDef(b).x, clearingDef(b).y] as Pt,
  ])
  const river = RIVER_POLYLINE as readonly Pt[]
  const ok = (pt: Pt, gap: number) => {
    if (CLEARINGS.some((c) => Math.hypot(c.x - pt[0], c.y - pt[1]) < RK + 18)) return false
    if (roadSegs.some(([a, b]) => segDist(pt, a!, b!) < gap)) return false
    for (let i = 0; i < river.length - 1; i++)
      if (segDist(pt, river[i]!, river[i + 1]!) < gap + 4) return false
    return true
  }
  const out: Tree[] = []
  const placed = (pt: Pt) => out.some((t) => Math.hypot(t.x - pt[0], t.y - pt[1]) < 26)
  for (const poly of Object.values(FOREST_POLYS)) {
    const xs = poly.map((p) => p[0])
    const ys = poly.map((p) => p[1])
    const inner = inset(poly, 0.12)
    let n = 0
    for (let tries = 0; tries < 400 && n < 12; tries++) {
      const pt: Pt = [
        Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)),
        Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys)),
      ]
      if (!pointInPoly(pt, inner) || !ok(pt, 29) || placed(pt)) continue
      out.push({
        x: pt[0],
        y: pt[1],
        s: 21 + rnd() * 13,
        kind: Math.floor(rnd() * 3),
        color: TREE_COLORS[Math.floor(rnd() * TREE_COLORS.length)]!,
      })
      n++
    }
  }
  // Border woods outside the clearing network.
  for (let tries = 0, n = 0; tries < 900 && n < 45; tries++) {
    const pt: Pt = [BASE.x + 10 + rnd() * (BASE.w - 20), BASE.y + 14 + rnd() * (BASE.h - 28)]
    if (Object.values(FOREST_POLYS).some((poly) => pointInPoly(pt, poly)) || !ok(pt, 27) || placed(pt))
      continue
    out.push({
      x: pt[0],
      y: pt[1],
      s: 21 + rnd() * 10,
      kind: Math.floor(rnd() * 3),
      color: TREE_COLORS[Math.floor(rnd() * TREE_COLORS.length)]!,
    })
    n++
  }
  return out.sort((a, b) => a.y - b.y)
})()

function smoothPath(pts: readonly Pt[]): string {
  let d = `M${pts[0]![0]} ${pts[0]![1]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]!
    const [nx, ny] = pts[i + 1]!
    d += ` Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`
  }
  const last = pts[pts.length - 1]!
  return d + ` L${last[0]} ${last[1]}`
}
// Carry the stream on into the surrounding forest instead of ending it
// at the edge of the fitted board. Each trail still follows its road.
const RIVER_D = smoothPath([
  [-800, 1000],
  [-110, 720],
  ...(RIVER_POLYLINE as readonly Pt[]),
  [1110, -44],
  [1700, -465],
])
const TRAILS_D = ROADS.map(([a, b]) => {
  const from = clearingDef(a)
  const to = clearingDef(b)
  return `M${from.x} ${from.y}L${to.x} ${to.y}`
}).join(' ')

// The edge meanders through the tree line on all four sides. There is no
// hard boundary between the playing area and the rest of the illustration.
const MEADOW_D = `M-6 74 Q15 2 82-23 T213 3 Q258 31 290 11 T361-5
  Q418 21 459-11 T613-4 Q658 16 708-1 T809 7 Q841-8 895-13 T989 56
  Q1013 105 981 162 T991 246 Q964 285 981 326 T983 433 Q970 481 997 524
  Q1012 585 960 655 Q928 698 850 683 T691 702 Q654 719 588 694
  T455 710 Q384 736 305 696 Q265 670 199 686 T74 699 Q5 671 5 609
  T20 509 Q-8 475 6 397 T-2 293 Q20 247 12 199 T-6 74Z`

const Scenery = memo(function Scenery() {
  return (
    <g className="scenery" aria-hidden="true">
      <TreeDefs />
      <defs>
        <GrovePattern />
        <radialGradient id="floor" gradientUnits="userSpaceOnUse" cx="414" cy="238" r="602">
          <stop stopColor="#b5c766" />
          <stop offset=".52" stopColor="#8aad52" />
          <stop offset=".84" stopColor="#5f9147" />
          <stop offset="1" stopColor="#3c7347" />
        </radialGradient>
        <radialGradient id="woodLight" gradientUnits="userSpaceOnUse" cx="374" cy="155" r="680">
          <stop stopColor="#ffd35e" stopOpacity=".24" />
          <stop offset=".66" stopColor="#47642c" stopOpacity="0" />
          <stop offset="1" stopColor="#143c37" stopOpacity=".36" />
        </radialGradient>
        <radialGradient id="copse">
          <stop stopColor="#31582c" stopOpacity=".65" />
          <stop offset="1" stopColor="#406b29" stopOpacity="0" />
        </radialGradient>
        <pattern id="moss" width="137" height="101" patternUnits="userSpaceOnUse">
          <path
            d="M12 54l-2-6m4 6 2-8m2 8 2-4M78 29l-2-4m5 4 2-7M104 81l-3-4m6 4 1-6"
            stroke="#355c28"
            strokeWidth="2"
            strokeLinecap="round"
            opacity=".42"
          />
          <path
            d="M54 56q7-10 13-3-7 6-13 3ZM36 16q-8 0-10-5 9-3 10 5ZM118 29q-2-7 6-9 0 8-6 9Z"
            fill="#efd06d"
            opacity=".72"
          />
          <path
            d="M47 84h4m-9-4h1m79-17h2m-7-5h2M8 13h1M71 3h2"
            stroke="#fff6bb"
            strokeWidth="3.5"
            strokeLinecap="round"
            opacity=".52"
          />
          <path
            d="M27 71h4m47-36h2m11 22h2M2 84h3m34-54h3m48 40h4"
            stroke="#315b27"
            strokeWidth="2.3"
            strokeLinecap="round"
            opacity=".4"
          />
        </pattern>
        <pattern id="pebbles" width="48" height="34" patternUnits="userSpaceOnUse">
          <rect width="48" height="34" fill="#f4d291" />
          <path
            d="M6 5h4m11 4h2M41 4l2 1M3 24l3 1m24-7h6M18 30h4"
            stroke="#b6783e"
            strokeWidth="2.7"
            strokeLinecap="round"
            opacity=".56"
          />
          <path
            d="M15 17h5m7 8h3m5-16h3m4 18h2"
            stroke="#fff4bd"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </pattern>
        <linearGradient id="water" gradientUnits="userSpaceOnUse" x1="215" y1="680" x2="814" y2="0">
          <stop stopColor="#39a6bc" />
          <stop offset=".4" stopColor="#63caca" />
          <stop offset=".7" stopColor="#42acbc" />
          <stop offset="1" stopColor="#84d2c8" />
        </linearGradient>
        <radialGradient id="parch" cx="38%" cy="27%" r="80%">
          <stop stopColor="#fffbeb" />
          <stop offset=".8" stopColor="#f9e8be" />
          <stop offset="1" stopColor="#e9c690" />
        </radialGradient>
        <radialGradient id="clearingShade">
          <stop offset=".75" stopColor="#172913" stopOpacity=".6" />
          <stop offset="1" stopColor="#182810" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rim" x1="0" y1="0" x2=".2" y2="1">
          <stop stopColor="#fff4b5" stopOpacity=".88" />
          <stop offset=".35" stopColor="#ffc45d" stopOpacity="0" />
          <stop offset=".7" stopColor="#7a3219" stopOpacity=".04" />
          <stop offset="1" stopColor="#631d0e" stopOpacity=".5" />
        </linearGradient>
        <marker
          id="arrowHead"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0 0 L10 5 L0 10 Z" fill="#fff4c2" stroke={INK} strokeWidth="1" />
        </marker>
      </defs>
      <rect x="-4500" y="-2000" width="10000" height="5000" fill="url(#grove)" />
      <path d={MEADOW_D} fill="url(#floor)" stroke="#36693c" strokeWidth="30" strokeOpacity=".4" />
      <path d={MEADOW_D} fill="url(#moss)" />
      {TREES.map(({ x, y, s }, i) => (
        <ellipse key={i} cx={x} cy={y + 4} rx={s * 1.7} ry={s * 1.35} fill="url(#copse)" />
      ))}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={RIVER_D} stroke="#2c5e42" strokeWidth="40" opacity=".6" />
        <path d={RIVER_D} stroke="#d7c175" strokeWidth="35" />
        <path d={RIVER_D} stroke="#286b76" strokeWidth="31" />
        <path d={RIVER_D} stroke="url(#water)" strokeWidth="25" />
        <path
          d={RIVER_D}
          transform="translate(-5 -6)"
          stroke="#effff6"
          strokeWidth="2.6"
          strokeDasharray="3 9 24 58 12 16"
          opacity=".8"
        />
        <path
          d={RIVER_D}
          stroke="#d4ffef"
          strokeWidth="3"
          strokeDasharray="36 51 4 14 13 86"
          className="river-light"
        />
        <path
          d={RIVER_D}
          transform="translate(5 6)"
          stroke="#2385a4"
          strokeWidth="3.3"
          strokeDasharray="27 23 8 11"
          opacity=".7"
        />
        <path
          d={TRAILS_D}
          stroke="#355529"
          strokeOpacity=".42"
          strokeWidth="27"
          transform="translate(1 3)"
        />
        <path d={TRAILS_D} stroke="#704728" strokeWidth="21" />
        <path d={TRAILS_D} stroke="#c28b4a" strokeWidth="17" />
        <path d={TRAILS_D} stroke="url(#pebbles)" strokeWidth="14" transform="translate(0 -1)" />
      </g>
      {TREES.map(({ x, y, s, kind, color }, i) => (
        <use
          key={i}
          href={['#fir', '#oak', '#aspen'][kind]}
          color={kind === 0 ? '#398052' : color}
          transform={`translate(${x} ${y}) scale(${s / 21})`}
        />
      ))}
      <rect x="-4500" y="-2000" width="10000" height="5000" fill="url(#woodLight)" />
    </g>
  )
})

// ---------------------------------------------------------------- helpers

function locPoint(l: Loc | PawnLocation): Pt {
  if (l.kind === 'clearing') {
    const c = clearingDef(Number(l.id))
    return [c.x, c.y]
  }
  const f = FORESTS.find((x) => x.id === l.id)!
  return [f.x, f.y]
}

const TONE: Record<string, [string, string]> = {
  gold: ['#f6c945', INK],
  red: ['#c2372b', '#fff'],
  blue: ['#2a5f99', '#fff'],
  green: ['#2f7d3e', '#fff'],
  wood: ['#8a5a2b', '#fff'],
}

// The centre clearings have another crown or the forest pawn immediately
// below. Tuck compact price tags against the open side of their rims.
const PIP_SIDE: Record<number, number> = { 5: 1, 10: -1, 11: 1, 12: -1 }

function pillWidth(text: string, tone: string, size: number): number {
  return Math.max(size * 1.8, text.length * size * 0.56 + size) + (tone === 'wood' ? size * 1.3 : 0)
}

function PillSvg({
  x,
  y,
  text,
  tone,
  size = 17,
}: {
  x: number
  y: number
  text: string
  tone: string
  size?: number
}) {
  const [bg, fg] = TONE[tone] ?? TONE.gold!
  const w = pillWidth(text, tone, size)
  const h = size * 1.6
  const log = tone === 'wood'
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={h / 2}
        fill={bg}
        stroke={INK}
        strokeWidth={Math.max(1.2, size / 11)}
      />
      {log && (
        <g transform={`translate(${-w / 2 + size * 0.14} ${-size * 0.74}) scale(${size / 21.5})`}>
          {pieceGlyph('wood', '#a8743f')}
        </g>
      )}
      <text
        x={log ? size * 0.55 : 0}
        y={size * 0.36}
        textAnchor="middle"
        fontSize={size}
        fontWeight="800"
        fill={fg}
      >
        {text}
      </text>
    </g>
  )
}

// ---------------------------------------------------------------- clearing

interface ClearingViewProps {
  state: GameState
  id: number
  target?: MapTarget
  selected: boolean
  pulse: boolean
  woodSource: boolean
  onTap?: (id: number) => void
}

function ClearingView({ state, id, target, selected, pulse, woodSource, onTap }: ClearingViewProps) {
  const def = clearingDef(id)
  const c = state.clearings[id - 1]!
  const rule = getClearingRule(state, id)
  const total = totalSlots(id)
  const slots: (
    { kind: 'building'; b: (typeof c.buildings)[number] } | { kind: 'ruin' } | { kind: 'open' }
  )[] = [
    ...c.buildings.map((b) => ({ kind: 'building' as const, b })),
    ...(c.ruin ? [{ kind: 'ruin' as const }] : []),
  ]
  while (slots.length < total) slots.push({ kind: 'open' })
  const slotSize = 28
  const gap = 5
  const slotsW = slots.length * slotSize + (slots.length - 1) * gap
  const warriorGroups = (['marquise', 'eyrie', 'alliance'] as Faction[]).filter(
    (f) => c.warriors[f] > 0,
  )
  const wood = c.tokens.filter((t) => t.type === 'wood').length
  const keep = c.tokens.some((t) => t.type === 'keep')
  const sympathy = c.tokens.some((t) => t.type === 'sympathy')
  const vb = state.vagabond?.location
  const hasPawn = vb?.kind === 'clearing' && vb.id === id
  const tokens: ('keep' | 'wood' | 'sympathy')[] = []
  if (keep) tokens.push('keep')
  if (wood) tokens.push('wood')
  if (sympathy) tokens.push('sympathy')
  const pieceText = [
    ...warriorGroups.map((f) => `${c.warriors[f]} ${FACTION_SHORT[f]} warriors`),
    ...c.buildings.map((b) => `${FACTION_SHORT[b.faction]} ${b.type}`),
    ...(wood ? [`${wood} wood`] : []),
    ...(keep ? ['Keep'] : []),
    ...(sympathy ? ['Sympathy'] : []),
    ...(c.ruin ? ['Ruins'] : []),
    ...(hasPawn ? ['Vagabond'] : []),
  ]
  const label =
    `Clearing ${id}, ${SUIT_NAME[def.suit]}${rule.ruler ? `, ${FACTION_SHORT[rule.ruler]} rule` : ''}${pieceText.length ? '. ' + pieceText.join(', ') : ''}` +
    (target?.pips?.length
      ? `. ${target.pips.map((pp) => (pp.tone === 'wood' ? `${pp.text} Wood` : pp.text)).join(', ')}`
      : '')
  const cls = [
    'clearing',
    target ? 'is-target' : '',
    selected ? 'is-selected' : '',
    pulse ? 'is-pulse' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <g
      className={cls}
      transform={`translate(${def.x} ${def.y}) scale(${K})`}
      data-clearing={id}
      data-label={label}
      onClick={() => onTap?.(id)}
    >
      {/* Visuals are summarised by the hit circle's accessible name below. */}
      <g aria-hidden="true">
        <ellipse cx="2" cy="7" rx={R + 15} ry={R + 13} fill="url(#clearingShade)" />
        {target && <circle className="glow" r={R + 14} />}
        {pulse && <circle className="pulse-ring" r={R + 12} />}
        {selected && <circle r={R + 10} fill="none" stroke="#fff4c2" strokeWidth="6" />}
        <circle r={R + 4} cy="4" fill="#633d24" stroke={INK} strokeWidth="2.4" />
        <circle r={R + 4} fill={SUIT_COLOR[def.suit]} stroke={INK} strokeWidth="2.4" />
        <circle r={R + 1} fill="none" stroke="url(#rim)" strokeWidth="4" />
        <circle r={R - 4} fill="url(#parch)" stroke="#754622" strokeWidth="1.5" />
        <circle r={R - 6} fill="none" stroke="#fff5d4" strokeWidth="2" />
        {woodSource && (
          <circle
            r={R + 8}
            fill="none"
            stroke="#f6c945"
            strokeWidth="4"
            strokeDasharray="6 6"
            className="spin"
          />
        )}
        {/* Rule crown */}
        {rule.ruler && (
          <g transform="translate(0 -66)">
            <path
              d="M-16-5 -8 0 0-11 8 0 16-5 13 12H-13Z"
              fill={FACTION_COLOR[rule.ruler]}
              stroke={INK}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M-13-1 -8 3 0-7 8 3 13-1M-12 9H12"
              fill="none"
              stroke="#f6c945"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            {rule.eyrieTiebreak && (
              <g transform="translate(19 -6)">
                <circle r="9" fill="#f6c945" stroke={INK} strokeWidth="1.6" />
                <text y="4.4" textAnchor="middle" fontSize="14" fontWeight="900" fill={INK}>
                  =
                </text>
              </g>
            )}
          </g>
        )}
        {/* Suit badge + number */}
        <g transform={slots.length > 2 ? 'translate(-45 -52)' : 'translate(-50 -40)'}>
          <circle r="17" cy="2" fill={INK} />
          <circle r="17" fill={SUIT_COLOR[def.suit]} stroke={INK} strokeWidth="2" />
          <g transform="translate(-12 -12)">{suitGlyph(def.suit, CREAM, SUIT_COLOR[def.suit])}</g>
        </g>
        <g transform={slots.length > 2 ? 'translate(45 -52)' : 'translate(50 -40)'}>
          <circle r="18" cy="1" fill={INK} stroke={INK} strokeWidth="2" />
          <circle r="17" fill={INK} stroke={CREAM} strokeWidth="2.3" />
          <text y="7.5" textAnchor="middle" fontSize="21" fontWeight="900" fill={CREAM}>
            {id}
          </text>
        </g>
        {/* Building slots */}
        <g transform={`translate(${-slotsW / 2} ${slots.length > 2 ? -31 : -38})`}>
          {slots.map((sl, i) => {
            const x = i * (slotSize + gap)
            if (sl.kind === 'open')
              return (
                <rect
                  key={i}
                  x={x}
                  y={0}
                  width={slotSize}
                  height={slotSize}
                  rx="5"
                  fill="#f5e5c1"
                  stroke="#896941"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
              )
            if (sl.kind === 'ruin')
              return (
                <g key={i} transform={`translate(${x} 0)`}>
                  <rect
                    width={slotSize}
                    height={slotSize}
                    rx="5"
                    fill="#d8d2c2"
                    stroke={INK}
                    strokeWidth="1.4"
                  />
                  <g transform="scale(0.875)">{pieceGlyph('ruin', '#888')}</g>
                </g>
              )
            const col = FACTION_COLOR[sl.b.faction]
            return (
              <g key={i} transform={`translate(${x} 0)`}>
                <rect
                  width={slotSize}
                  height={slotSize}
                  rx="5"
                  fill={col}
                  stroke={INK}
                  strokeWidth="1.6"
                />
                <path d="M2 6Q2 2 6 2H22" stroke="#fff9d7" strokeWidth="2" opacity=".46" fill="none" />
                <g transform="translate(1 1) scale(0.81)">{pieceGlyph(sl.b.type, col)}</g>
                {sl.b.suit && (
                  <circle
                    cx={slotSize - 3}
                    cy={slotSize - 3}
                    r="5"
                    fill={SUIT_COLOR[sl.b.suit]}
                    stroke={INK}
                    strokeWidth="1.2"
                  />
                )}
              </g>
            )
          })}
        </g>
        {/* Warriors */}
        <g transform={`translate(${-(warriorGroups.length * 34 - 4) / 2} -4)`}>
          {warriorGroups.map((f, i) => (
            <g key={f} transform={`translate(${i * 34} 0)`}>
              <ellipse cx="14" cy="31" rx="11" ry="3.4" fill="#82512f" opacity=".4" />
              <g transform="translate(-2 0) scale(1.03)">{warriorGlyph(f, FACTION_COLOR[f])}</g>
              <g transform="translate(28 26)">
                <circle r={c.warriors[f] >= 10 ? 14 : 12} fill="#fffaf0" stroke={INK} strokeWidth="2" />
                <text y="6.2" textAnchor="middle" fontSize="17.5" fontWeight="900" fill={INK}>
                  {c.warriors[f]}
                </text>
              </g>
            </g>
          ))}
        </g>
        {/* Tokens on the rim */}
        <g transform={`translate(${-(tokens.length * 30 - 4) / 2} 34)`}>
          {tokens.map((t, i) => (
            <g key={t} transform={`translate(${i * 30} 0)`}>
              {t === 'wood' ? (
                <g transform="scale(0.82)">{pieceGlyph('wood', '#a8743f')}</g>
              ) : (
                <g>
                  <circle
                    cx="13"
                    cy="13"
                    r="13"
                    fill={FACTION_COLOR[t === 'keep' ? 'marquise' : 'alliance']}
                    stroke={INK}
                    strokeWidth="1.6"
                  />
                  <g transform="translate(1.6 1.6) scale(0.72)">
                    {pieceGlyph(t, FACTION_COLOR[t === 'keep' ? 'marquise' : 'alliance'])}
                  </g>
                </g>
              )}
              {t === 'wood' && wood > 1 && (
                <g transform="translate(24 6)">
                  <circle r="8" fill="#8a5a2b" stroke={INK} strokeWidth="1.2" />
                  <text y="4.2" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fff">
                    {wood}
                  </text>
                </g>
              )}
            </g>
          ))}
        </g>
        {hasPawn && (
          <g transform={`translate(${R - 4} 2)`} className="pawn">
            <circle r="21" fill={CREAM} stroke={INK} strokeWidth="2" />
            <circle r="21" fill="none" stroke="#d69828" strokeWidth="3" opacity="0.9" />
            <g transform="translate(-16 -18) scale(1.05)">
              {warriorGlyph('vagabond', FACTION_COLOR.vagabond)}
            </g>
          </g>
        )}
      </g>
      <circle
        r={R + 6}
        fill="transparent"
        className="hit"
        role="button"
        tabIndex={0}
        aria-label={label}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onTap?.(id)
          }
        }}
      />
    </g>
  )
}

// ---------------------------------------------------------------- map

export function WoodlandMap({
  state,
  targets = [],
  selected = [],
  pulse = [],
  arrows = [],
  woodPath = null,
  popups = [],
  verdict = null,
  onClearing,
  onForest,
}: WoodlandMapProps) {
  const [view, setView] = useState(BASE)
  const svgRef = useRef<SVGSVGElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ view: typeof BASE; pts: Pt[]; dist: number } | null>(null)
  const moved = useRef(false)
  const down = useRef<Pt | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [wrap, setWrap] = useState({ w: 390, h: 300 })
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0)
        setWrap((o) => (o.w === r.width && o.h === r.height ? o : { w: r.width, h: r.height }))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Keep zoom controls outside the clearings. If the dock is tall, a side
  // column can fit larger pieces than the same strip below the board.
  const fitH = wrap.w / ASPECT
  let svgW = wrap.w
  let svgH = wrap.h
  let ctlCol = false
  if ((wrap.h - fitH) / 2 < ZPAD) {
    if ((wrap.w - wrap.h * ASPECT) / 2 >= ZPAD) ctlCol = true
    else {
      const h1 = 2 * wrap.h - fitH - 2 * ZPAD
      svgH = h1 >= fitH ? Math.min(wrap.h, h1) : Math.max(60, wrap.h - ZPAD)
      if (svgH < Math.min(wrap.h, (wrap.w - ZPAD) / ASPECT)) {
        svgW = wrap.w - ZPAD
        svgH = wrap.h
        ctlCol = true
      }
    }
  }
  const box = { w: svgW, h: svgH }
  /** SVG units per CSS pixel at the current zoom (keeps labels a constant on-screen size). */
  const upp = Math.max(view.w / box.w, view.h / box.h)
  /** Slide a centred pill sideways so edge clearings don't clip their popups. */
  const keepInView = (x: number, text: string, tone: string, size: number) => {
    const half = pillWidth(text, tone, size) / 2 + 4 * upp
    const visW = box.w * upp
    const left = view.x + view.w / 2 - visW / 2
    const right = left + visW
    if (right - left <= half * 2) return x
    return Math.min(right - half, Math.max(left + half, x))
  }
  const clearingTargets = useMemo(() => {
    const m = new Map<number, MapTarget>()
    for (const t of targets) if (t.kind === 'clearing') m.set(Number(t.id), t)
    return m
  }, [targets])
  const forestTargets = useMemo(
    () => new Set(targets.filter((t) => t.kind === 'forest').map((t) => t.id)),
    [targets],
  )

  const clamp = useCallback((v: typeof BASE) => {
    const w = Math.max(MIN_W, Math.min(BASE.w, v.w))
    const h = (w / BASE.w) * BASE.h
    const x = Math.max(BASE.x, Math.min(BASE.x + BASE.w - w, v.x))
    const y = Math.max(BASE.y, Math.min(BASE.y + BASE.h - h, v.y))
    return { x, y, w, h }
  }, [])

  const toSvg = useCallback((px: number, py: number, v: typeof BASE): Pt => {
    const svg = svgRef.current
    if (!svg) return [px, py]
    const r = svg.getBoundingClientRect()
    const k = Math.max(v.w / (r.width || 1), v.h / (r.height || 1))
    const offX = (r.width - v.w / k) / 2
    const offY = (r.height - v.h / k) / 2
    return [v.x + (px - r.left - offX) * k, v.y + (py - r.top - offY) * k]
  }, [])

  const zoomAt = useCallback(
    (factor: number, center?: Pt) => {
      setView((v) => {
        const c: Pt = center ?? [v.x + v.w / 2, v.y + v.h / 2]
        const w = Math.max(MIN_W, Math.min(BASE.w, v.w / factor))
        const k = w / v.w
        return clamp({
          x: c[0] - (c[0] - v.x) * k,
          y: c[1] - (c[1] - v.y) * k,
          w,
          h: (w / BASE.w) * BASE.h,
        })
      })
    },
    [clamp],
  )

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      moved.current = false
      down.current = [e.clientX, e.clientY]
    }
    const pts = [...pointers.current.values()].map((p) => [p.x, p.y] as Pt)
    gesture.current = {
      view,
      pts,
      dist: pts.length > 1 ? Math.hypot(pts[0]![0] - pts[1]![0], pts[0]![1] - pts[1]![1]) : 0,
    }
  }
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = [...pointers.current.values()].map((p) => [p.x, p.y] as Pt)
    const g = gesture.current
    if (down.current && Math.hypot(e.clientX - down.current[0], e.clientY - down.current[1]) > 8)
      moved.current = true
    if (pts.length >= 2 && g.pts.length >= 2 && g.dist > 0) {
      moved.current = true
      const dist = Math.hypot(pts[0]![0] - pts[1]![0], pts[0]![1] - pts[1]![1])
      const mid: Pt = [(g.pts[0]![0] + g.pts[1]![0]) / 2, (g.pts[0]![1] + g.pts[1]![1]) / 2]
      const c = toSvg(mid[0], mid[1], g.view)
      const w = Math.max(MIN_W, Math.min(BASE.w, (g.view.w * g.dist) / dist))
      const k = w / g.view.w
      setView(
        clamp({
          x: c[0] - (c[0] - g.view.x) * k,
          y: c[1] - (c[1] - g.view.y) * k,
          w,
          h: (w / BASE.w) * BASE.h,
        }),
      )
      return
    }
    if (pts.length === 1 && g.view.w < BASE.w && moved.current) {
      const a = toSvg(g.pts[0]![0], g.pts[0]![1], g.view)
      const b = toSvg(pts[0]![0], pts[0]![1], g.view)
      setView(clamp({ ...g.view, x: g.view.x - (b[0] - a[0]), y: g.view.y - (b[1] - a[1]) }))
    }
  }
  const endPointer = (e: RPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId)
    const pts = [...pointers.current.values()].map((p) => [p.x, p.y] as Pt)
    gesture.current = pts.length ? { view, pts, dist: 0 } : null
  }

  const vagabondLoc = state.vagabond?.location ?? null
  const pulseSet = new Set(pulse)
  const selectedSet = new Set(selected)
  const woodSources = new Set(woodPath?.sources ?? [])
  const zoomed = view.w < BASE.w - 1

  return (
    <div className="map-wrap" ref={wrapRef}>
      {/* Extend the illustration under the controls without changing the
          interactive SVG, its fit, or the coordinates for gestures and pips. */}
      <svg
        className="woodland-art"
        aria-hidden="true"
        focusable="false"
        viewBox={`${view.x + (view.w - box.w * upp) / 2} ${view.y + (view.h - box.h * upp) / 2} ${wrap.w * upp} ${wrap.h * upp}`}
      >
        <Scenery />
      </svg>
      <svg
        ref={svgRef}
        style={{
          width: svgW < wrap.w ? svgW : undefined,
          height: svgH < wrap.h ? svgH : undefined,
        }}
        className={`woodland-map${zoomed ? ' is-zoomed' : ''}`}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="group"
        aria-label="Autumn woodland map"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={endPointer}
        onWheel={(e) => zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, toSvg(e.clientX, e.clientY, view))}
        onClickCapture={(e) => {
          if (moved.current) {
            e.stopPropagation()
            e.preventDefault()
            moved.current = false
          }
        }}
      >
        {/* Forest targets & tap areas */}
        {FORESTS.map((f) => {
          const isTarget = forestTargets.has(f.id)
          const poly = inset(FOREST_POLYS[f.id]!, 0.2)
          return (
            <g
              key={f.id}
              className={`forest${isTarget ? ' is-target' : ''}`}
              data-forest={f.id}
              role={isTarget ? 'button' : undefined}
              aria-label={isTarget ? `Forest ${f.id}` : undefined}
              tabIndex={isTarget ? 0 : undefined}
              onClick={() => onForest?.(f.id)}
              onKeyDown={(e) => {
                if (isTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  onForest?.(f.id)
                }
              }}
            >
              <polygon points={poly.map((p) => p.join(',')).join(' ')} className="forest-hit" />
              {isTarget && (
                <g transform={`translate(${f.x} ${f.y})`}>
                  <circle r="26" fill="#f6c945" stroke={INK} strokeWidth="2" className="forest-dot" />
                  <g transform="translate(-14 -14) scale(1.16)" color={INK}>
                    <path
                      d="M12 2 L18.6 11 H15.4 L20 17 H4 L8.6 11 H5.4 Z"
                      fill="#3e6b37"
                      stroke={INK}
                      strokeWidth="1.2"
                    />
                  </g>
                </g>
              )}
            </g>
          )
        })}
        {/* Golden connected-Wood trail */}
        {woodPath && (
          <g className="wood-trail" aria-hidden="true">
            {woodPath.roads.map(([a, b]) => {
              const A = clearingDef(a)
              const B = clearingDef(b)
              return (
                <g key={`${a}-${b}`}>
                  <line
                    x1={A.x}
                    y1={A.y}
                    x2={B.x}
                    y2={B.y}
                    stroke="#f6c945"
                    strokeWidth="18"
                    strokeLinecap="round"
                    opacity="0.5"
                  />
                  <line
                    x1={A.x}
                    y1={A.y}
                    x2={B.x}
                    y2={B.y}
                    stroke="#fff1b0"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray="10 12"
                    className="march"
                  />
                </g>
              )
            })}
          </g>
        )}
        {CLEARINGS.map((c) => (
          <ClearingView
            key={c.id}
            state={state}
            id={c.id}
            target={clearingTargets.get(c.id)}
            selected={selectedSet.has(c.id)}
            pulse={pulseSet.has(c.id)}
            woodSource={woodSources.has(c.id)}
            onTap={onClearing}
          />
        ))}
        {/* Target pips (Wood cost, Ruins, Outrage!) sit above every clearing so neighbours never hide them. */}
        <g className="pips" aria-hidden="true">
          {targets.map((t) => {
            if (t.kind !== 'clearing' || !t.pips?.length) return null
            const def = clearingDef(Number(t.id))
            const size = 11 * upp
            const widths = t.pips.map((q) => pillWidth(q.text, q.tone, size) + 4)
            const total = widths.reduce((a, b) => a + b, 0)
            const side = total < 2 * RK ? PIP_SIDE[def.id] : undefined
            const tagX = side ? def.x + side * (RK * 0.62 + total / 2) : def.x
            const tagY = def.y + (side ? RK * 0.6 : RK + 2 * upp)
            return (
              <g key={t.id} transform={`translate(${tagX} ${tagY})`}>
                {t.pips.map((pp, i) => {
                  const x = -total / 2 + widths.slice(0, i).reduce((a, b) => a + b, 0) + widths[i]! / 2
                  return <PillSvg key={i} x={x} y={0} text={pp.text} tone={pp.tone} size={size} />
                })}
              </g>
            )
          })}
        </g>
        {/* Vagabond in a forest */}
        {vagabondLoc?.kind === 'forest' && (
          <g
            transform={`translate(${locPoint(vagabondLoc)[0]} ${locPoint(vagabondLoc)[1]})`}
            className="pawn"
            role="img"
            aria-label="Vagabond in the forest"
          >
            <circle r="23" fill={CREAM} stroke={INK} strokeWidth="2" />
            <circle r="23" fill="none" stroke="#d69828" strokeWidth="3" />
            <g transform="translate(-17 -19) scale(1.1)">
              {warriorGlyph('vagabond', FACTION_COLOR.vagabond)}
            </g>
          </g>
        )}
        {/* Move / Slip arrows */}
        {arrows.map((a, i) => {
          const [x1, y1] = locPoint(a.from)
          const [x2, y2] = locPoint(a.to)
          const d = Math.hypot(x2 - x1, y2 - y1) || 1
          const r1 = a.from.kind === 'clearing' ? RK + 6 : 28
          const r2 = a.to.kind === 'clearing' ? RK + 14 : 32
          const sx = x1 + ((x2 - x1) * r1) / d
          const sy = y1 + ((y2 - y1) * r1) / d
          const ex = x2 - ((x2 - x1) * r2) / d
          const ey = y2 - ((y2 - y1) * r2) / d
          return (
            <g key={i} className={`arrow${a.strong ? ' strong' : ''}`} aria-hidden="true">
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={INK}
                strokeWidth={a.strong ? 13 : 10}
                strokeLinecap="round"
                opacity="0.55"
              />
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke="#fff4c2"
                strokeWidth={a.strong ? 7 : 5}
                strokeLinecap="round"
                strokeDasharray={a.strong ? undefined : '12 10'}
                markerEnd="url(#arrowHead)"
                className={a.strong ? '' : 'march'}
              />
            </g>
          )
        })}
        {/* Floating event popups */}
        {popups.map((p) => {
          const c = clearingDef(p.clearingId)
          return (
            <g
              key={p.key}
              transform={`translate(${keepInView(c.x, p.label, p.tone, 15 * upp)} ${c.y - 30})`}
              aria-hidden="true"
            >
              <g className="popup" style={{ animationDelay: `${p.delay}ms` }}>
                <PillSvg x={0} y={0} text={p.label} tone={p.tone} size={15 * upp} />
              </g>
            </g>
          )
        })}
        {verdict && (
          <g
            transform={`translate(${keepInView(clearingDef(verdict.clearingId).x, (verdict.ok ? '✓ ' : '✕ ') + verdict.text, verdict.ok ? 'green' : 'red', 14 * upp)} ${clearingDef(verdict.clearingId).y + 4})`}
            className="verdict"
            aria-hidden="true"
          >
            <PillSvg
              x={0}
              y={0}
              text={(verdict.ok ? '✓ ' : '✕ ') + verdict.text}
              tone={verdict.ok ? 'green' : 'red'}
              size={14 * upp}
            />
          </g>
        )}
      </svg>
      <div className={`zoom-ctl${ctlCol ? ' is-col' : ''}`}>
        <button type="button" className="zbtn" aria-label="Zoom in" onClick={() => zoomAt(1.4)}>
          <Glyph name="plus" size={20} />
        </button>
        <button
          type="button"
          className="zbtn"
          aria-label="Zoom out"
          onClick={() => zoomAt(1 / 1.4)}
          disabled={!zoomed}
        >
          <Glyph name="minus" size={20} />
        </button>
        <button
          type="button"
          className="zbtn"
          aria-label="Fit map"
          onClick={() => setView(BASE)}
          disabled={!zoomed}
        >
          <Glyph name="fit" size={20} />
        </button>
      </div>
    </div>
  )
}

export function roadsWithin(ids: number[]): [number, number][] {
  const set = new Set(ids)
  return ROADS.filter(([a, b]) => set.has(a) && set.has(b))
}

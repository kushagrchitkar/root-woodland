/**
 * The interactive Autumn map: painted forests, river, dirt trails, clearings
 * with every piece, live action previews, floating event popups, and
 * touch-friendly pan & pinch zoom.
 */
import {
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
  '#3f6b35',
  '#4e7a3a',
  '#5d8a3f',
  '#3f6b35',
  '#c9772e',
  '#b5532d',
  '#d9a441',
  '#4e7a3a',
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
    for (let tries = 0; tries < 400 && n < 9; tries++) {
      const pt: Pt = [
        Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)),
        Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys)),
      ]
      if (!pointInPoly(pt, inner) || !ok(pt, 24) || placed(pt)) continue
      out.push({
        x: pt[0],
        y: pt[1],
        s: 15 + rnd() * 9,
        kind: Math.floor(rnd() * 3),
        color: TREE_COLORS[Math.floor(rnd() * TREE_COLORS.length)]!,
      })
      n++
    }
  }
  // Border woods outside the clearing network.
  for (let tries = 0, n = 0; tries < 900 && n < 34; tries++) {
    const pt: Pt = [BASE.x + 10 + rnd() * (BASE.w - 20), BASE.y + 14 + rnd() * (BASE.h - 28)]
    if (Object.values(FOREST_POLYS).some((poly) => pointInPoly(pt, poly)) || !ok(pt, 22) || placed(pt))
      continue
    out.push({
      x: pt[0],
      y: pt[1],
      s: 13 + rnd() * 8,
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
const RIVER_D = smoothPath(RIVER_POLYLINE as readonly Pt[])

function TreeShape({ t }: { t: Tree }) {
  const { x, y, s, kind, color } = t
  if (kind === 0)
    return (
      <g transform={`translate(${x} ${y})`}>
        <rect x={-s * 0.1} y={s * 0.2} width={s * 0.2} height={s * 0.55} fill="#5b3a20" />
        <path
          d={`M0 ${-s} L${s * 0.62} ${s * 0.3} H${-s * 0.62} Z`}
          fill="#355e2e"
          stroke="#1f3a1b"
          strokeWidth="1.2"
        />
        <path d={`M0 ${-s * 0.62} L${s * 0.48} ${s * 0.02} H${-s * 0.48} Z`} fill="#4a7a3c" />
      </g>
    )
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={-s * 0.1} y={s * 0.1} width={s * 0.2} height={s * 0.6} fill="#5b3a20" />
      <circle cx={0} cy={-s * 0.2} r={s * 0.55} fill={color} stroke="#24361c" strokeWidth="1.1" />
      <circle
        cx={-s * 0.32}
        cy={s * 0.02}
        r={s * 0.36}
        fill={color}
        stroke="#24361c"
        strokeWidth="1.1"
      />
      <circle
        cx={s * 0.32}
        cy={s * 0.02}
        r={s * 0.36}
        fill={color}
        stroke="#24361c"
        strokeWidth="1.1"
      />
      <circle cx={-s * 0.12} cy={-s * 0.36} r={s * 0.16} fill="#fff" opacity="0.18" />
    </g>
  )
}

const Scenery = (() => {
  // Static layer, memoised by identity: rendered once per mount.
  return function SceneryLayer() {
    return (
      <g className="scenery" aria-hidden="true">
        <defs>
          <radialGradient id="floor" cx="50%" cy="45%" r="70%">
            <stop offset="0%" stopColor="#8fae6a" />
            <stop offset="70%" stopColor="#6f9152" />
            <stop offset="100%" stopColor="#557a40" />
          </radialGradient>
          <pattern id="moss" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="5" r="1.4" fill="#5e8246" opacity="0.5" />
            <circle cx="15" cy="14" r="1.1" fill="#a3bf7a" opacity="0.45" />
          </pattern>
          <linearGradient id="forestFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f7a3d" />
            <stop offset="100%" stopColor="#3f6732" />
          </linearGradient>
          <radialGradient id="parch" cx="45%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#fbf1d6" />
            <stop offset="100%" stopColor="#ecd9ab" />
          </radialGradient>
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
        <rect
          x={BASE.x - 400}
          y={BASE.y - 400}
          width={BASE.w + 800}
          height={BASE.h + 800}
          fill="#557a40"
        />
        <rect x={BASE.x} y={BASE.y} width={BASE.w} height={BASE.h} rx="28" fill="url(#floor)" />
        <rect x={BASE.x} y={BASE.y} width={BASE.w} height={BASE.h} rx="28" fill="url(#moss)" />
        {Object.entries(FOREST_POLYS).map(([id, poly]) => (
          <polygon
            key={id}
            points={inset(poly, 0.16)
              .map((p) => p.join(','))
              .join(' ')}
            fill="url(#forestFill)"
            opacity="0.55"
            stroke="#35562b"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        ))}
        <path
          d={RIVER_D}
          fill="none"
          stroke="#2f6f96"
          strokeWidth="26"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.9"
        />
        <path
          d={RIVER_D}
          fill="none"
          stroke="#5aa6d1"
          strokeWidth="18"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={RIVER_D}
          fill="none"
          stroke="#bfe3f2"
          strokeWidth="2.4"
          strokeDasharray="18 26"
          strokeLinecap="round"
          opacity="0.8"
        />
        {ROADS.map(([a, b]) => {
          const A = clearingDef(a)
          const B = clearingDef(b)
          return (
            <g key={`${a}-${b}`}>
              <line
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                stroke="#8a6a3e"
                strokeWidth="20"
                strokeLinecap="round"
              />
              <line
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                stroke="#d4b07a"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <line
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                stroke="#b99260"
                strokeWidth="2"
                strokeDasharray="3 13"
                strokeLinecap="round"
              />
            </g>
          )
        })}
        {TREES.map((t, i) => (
          <TreeShape key={i} t={t} />
        ))}
      </g>
    )
  }
})()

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
        <g transform={`translate(${-w / 2 + size * 0.25} ${-size * 0.62}) scale(${size / 26})`}>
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
        {target && <circle className="glow" r={R + 16} />}
        {pulse && <circle className="pulse-ring" r={R + 12} />}
        {selected && <circle r={R + 10} fill="none" stroke="#fff4c2" strokeWidth="6" />}
        <circle r={R + 4} fill={INK} opacity="0.35" transform="translate(3 5)" />
        <circle r={R + 3.5} fill="none" stroke={INK} strokeWidth="2" />
        <circle r={R} fill="url(#parch)" stroke={SUIT_COLOR[def.suit]} strokeWidth="7" />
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
              d="M-15 4 L-8 -4 L0 -12 L8 -4 L15 4 L13 12 H-13 Z"
              fill={FACTION_COLOR[rule.ruler]}
              stroke={INK}
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M-15 4 L-8 -4 L0 -12 L8 -4 L15 4"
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
        <g transform="translate(-50 -40)">
          <circle r="16" fill={SUIT_COLOR[def.suit]} stroke={INK} strokeWidth="2" />
          <g transform="translate(-11 -11) scale(0.92)">
            {suitGlyph(def.suit, CREAM, SUIT_COLOR[def.suit])}
          </g>
        </g>
        <g transform="translate(50 -40)">
          <circle r="16" fill={INK} stroke={CREAM} strokeWidth="2" />
          <text y="6.6" textAnchor="middle" fontSize="19" fontWeight="900" fill={CREAM}>
            {id}
          </text>
        </g>
        {/* Building slots */}
        <g transform={`translate(${-slotsW / 2} -38)`}>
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
                  fill="#fff8e6"
                  stroke="#8a7350"
                  strokeWidth="1.8"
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
                <g transform="translate(2.2 2.2) scale(0.74)">{pieceGlyph(sl.b.type, col)}</g>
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
              <g transform="scale(0.92)">{warriorGlyph(f, FACTION_COLOR[f])}</g>
              <g transform="translate(26 27)">
                <circle r="10.5" fill={CREAM} stroke={INK} strokeWidth="1.6" />
                <text y="5.4" textAnchor="middle" fontSize="15.5" fontWeight="900" fill={INK}>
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
  // Keep the zoom buttons off the clearings: use the letterbox when there is one,
  // otherwise shrink the fitted map just enough to free a strip for them.
  const fitH = wrap.w / ASPECT
  let svgH = wrap.h
  let ctlCol = false
  if ((wrap.h - fitH) / 2 < ZPAD) {
    if ((wrap.w - wrap.h * ASPECT) / 2 >= ZPAD) ctlCol = true
    else {
      const h1 = 2 * wrap.h - fitH - 2 * ZPAD
      svgH = h1 >= fitH ? Math.min(wrap.h, h1) : Math.max(60, wrap.h - ZPAD)
    }
  }
  const box = { w: wrap.w, h: svgH }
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
      <svg
        ref={svgRef}
        style={svgH < wrap.h ? { height: svgH } : undefined}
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
        <Scenery />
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
            return (
              <g key={t.id} transform={`translate(${def.x} ${def.y + R * K + 2 * upp})`}>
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

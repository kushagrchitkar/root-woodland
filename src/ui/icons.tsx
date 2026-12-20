/**
 * Hand-drawn storybook SVG art: suits, faction warriors, buildings, tokens,
 * Vagabond items and small UI glyphs. Everything is inline SVG so it stays
 * crisp on Retina phones and works in the offline single-file build.
 */
import type { ReactNode } from 'react'
import type { BuildingType, Faction, ItemType, Suit, TokenType } from '../engine'
import { FACTION_COLOR, SUIT_COLOR } from './theme'

export const INK = '#2c2015'
export const CREAM = '#fbf3df'
const GOLD = '#e2a730'

type Size = { size?: number; className?: string; title?: string }

function Svg({
  size = 24,
  box = 24,
  className,
  title,
  children,
}: Size & { box?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      className={className ? `ico ${className}` : 'ico'}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {children}
    </svg>
  )
}

// ---------------------------------------------------------------- Suits (24×24 glyphs)

export function suitGlyph(suit: Suit, fill: string, detail: string): ReactNode {
  switch (suit) {
    case 'fox':
      return (
        <g strokeLinejoin="round">
          <path
            d="M3 3.5 L9 8.6 H15 L21 3.5 L20.2 12 C19.2 16.4 15.4 20.2 12 21.2 C8.6 20.2 4.8 16.4 3.8 12 Z"
            fill={fill}
          />
          <path
            d="M6.4 12.6 C8.8 13.4 10.4 15.4 12 18 C13.6 15.4 15.2 13.4 17.6 12.6 C16.6 15.6 14.6 18.8 12 20 C9.4 18.8 7.4 15.6 6.4 12.6 Z"
            fill={detail}
          />
          <path d="M5 5.6 L8.2 8.4 L5.6 9.4 Z M19 5.6 L15.8 8.4 L18.4 9.4 Z" fill={detail} opacity="0.7" />
          <circle cx="9.2" cy="11.6" r="1.1" fill={INK} />
          <circle cx="14.8" cy="11.6" r="1.1" fill={INK} />
          <circle cx="12" cy="18.6" r="1.1" fill={INK} />
        </g>
      )
    case 'rabbit':
      return (
        <g>
          <path d="M8.2 1.6 C5.8 1.6 5.6 9.6 7.6 12.6 L10.2 12 C10.6 8 10.4 1.6 8.2 1.6 Z" fill={fill} />
          <path d="M15.8 1.6 C18.2 1.6 18.4 9.6 16.4 12.6 L13.8 12 C13.4 8 13.6 1.6 15.8 1.6 Z" fill={fill} />
          <path d="M8.2 3.6 C7.4 4.6 7.4 8.6 8.2 10.6 C8.8 8.6 8.8 4.6 8.2 3.6 Z" fill={detail} />
          <path d="M15.8 3.6 C16.6 4.6 16.6 8.6 15.8 10.6 C15.2 8.6 15.2 4.6 15.8 3.6 Z" fill={detail} />
          <ellipse cx="12" cy="16" rx="7.2" ry="6.2" fill={fill} />
          <ellipse cx="12" cy="18.6" rx="3.2" ry="2.2" fill={detail} />
          <circle cx="9.4" cy="15" r="1.1" fill={INK} />
          <circle cx="14.6" cy="15" r="1.1" fill={INK} />
          <path d="M11 17.6 H13 L12 18.8 Z" fill={INK} />
        </g>
      )
    case 'mouse':
      return (
        <g>
          <circle cx="5.8" cy="8" r="5" fill={fill} />
          <circle cx="18.2" cy="8" r="5" fill={fill} />
          <circle cx="5.8" cy="8" r="2.7" fill={detail} />
          <circle cx="18.2" cy="8" r="2.7" fill={detail} />
          <path
            d="M4.6 14 C4.6 9.6 8 8 12 8 C16 8 19.4 9.6 19.4 14 C19.4 17.6 15.4 21.6 12 22 C8.6 21.6 4.6 17.6 4.6 14 Z"
            fill={fill}
          />
          <circle cx="9.3" cy="13.6" r="1.1" fill={INK} />
          <circle cx="14.7" cy="13.6" r="1.1" fill={INK} />
          <circle cx="12" cy="19.4" r="1.3" fill={INK} />
          <path d="M6 17.4 L9.4 17.8 M18 17.4 L14.6 17.8" stroke={detail} strokeWidth="0.9" />
        </g>
      )
    case 'bird':
      return (
        <g strokeLinejoin="round">
          <path
            d="M2.6 14.4 C5.6 8.4 11.4 6.2 16.6 7.6 L21.6 5.6 L19.4 10.8 C19.4 16 14.6 19.8 8.6 19.4 C6.2 19.2 4 17.4 2.6 14.4 Z"
            fill={fill}
          />
          <path d="M7.4 13.4 C10.6 11 14 11.6 15.4 14 C12.2 16.4 9.6 16.4 7.4 13.4 Z" fill={detail} />
          <path d="M19 8.2 L23.2 9.2 L19.6 11 Z" fill={GOLD} />
          <circle cx="16.8" cy="9.4" r="1.1" fill={INK} />
          <path d="M8.6 19.4 L7.6 22.4 M11.4 19.2 L11 22.2" stroke={INK} strokeWidth="1" strokeLinecap="round" />
        </g>
      )
  }
}

export function SuitIcon({
  suit,
  size = 22,
  badge = false,
  className,
}: Size & { suit: Suit; badge?: boolean }) {
  const label = suit[0]!.toUpperCase() + suit.slice(1)
  if (badge)
    return (
      <Svg size={size} box={24} className={className} title={label}>
        <circle cx="12" cy="12" r="11.4" fill={SUIT_COLOR[suit]} stroke={INK} strokeWidth="0.8" />
        <g transform="translate(3.6 3.4) scale(0.7)">{suitGlyph(suit, CREAM, SUIT_COLOR[suit])}</g>
      </Svg>
    )
  return (
    <Svg size={size} box={24} className={className} title={label}>
      {suitGlyph(suit, SUIT_COLOR[suit], CREAM)}
    </Svg>
  )
}

// ---------------------------------------------------------------- Warriors (32×32)

const BODY =
  'M13 13.4 L5.2 15.6 C3.1 16.2 3.3 19.6 5.4 19.6 L10.2 19.6 L7.3 28.9 C7 30.2 7.8 31 9 31 L13.9 31 L16 26.6 L18.1 31 L23 31 C24.2 31 25 30.2 24.7 28.9 L21.8 19.6 L26.6 19.6 C28.7 19.6 28.9 16.2 26.8 15.6 L19 13.4 Z'

export function warriorGlyph(faction: Faction, fill: string): ReactNode {
  const stroke = { stroke: INK, strokeWidth: 1.3, strokeLinejoin: 'round' as const }
  const paintedBody = (
    <g>
      <path d={BODY} fill={fill} {...stroke} />
      <path
        d="M4.3 17.9H10.8L11.9 19H5Q4.3 19 4.3 17.9M8 29H13.8L16 24.2L18.8 29H23L20 18H27.6Q28.1 19 26 19H21L24 29Q24.4 30.3 23 30.3H18.5L16 25.2L13.5 30.3H8.8Q7.7 30.3 8 29"
        fill="#461f0c" opacity=".36"
      />
      <path d="M5.4 16.9 10 15.6M11.4 20.7 9.5 26.5M23.3 15.9 26.3 16.8" fill="none" stroke="#fff3b0" opacity=".6" strokeWidth=".9" strokeLinecap="round" />
      <path d="M11.8 14.8Q16 18.6 21.4 14.7Q17.1 20.2 11.8 14.8" fill="#47210e" opacity=".3" />
    </g>
  )
  switch (faction) {
    case 'marquise':
      return (
        <g>
          {paintedBody}
          <path d="M9.6 9.6 L9.4 1.8 L14.2 5.2 Z M22.4 9.6 L22.6 1.8 L17.8 5.2 Z" fill={fill} {...stroke} />
          <circle cx="16" cy="9" r="6.2" fill={fill} {...stroke} />
          <path d="M11.5 6.6Q13 3 17.4 4Q14.1 4 11.5 6.6" fill="#ffbd67" />
          <path d="M11 3.6 L11.4 6.6 M21 3.6 L20.6 6.6" stroke={CREAM} strokeWidth="1" />
          <ellipse cx="13.6" cy="8.6" rx="1.1" ry="1.5" fill={CREAM} />
          <ellipse cx="18.4" cy="8.6" rx="1.1" ry="1.5" fill={CREAM} />
          <path d="M15 11.6 H17 L16 12.6 Z" fill={INK} />
        </g>
      )
    case 'eyrie':
      return (
        <g>
          {paintedBody}
          <path d="M12.6 4.6 L9.6 0.8 L15 2.8 Z M15.6 3.4 L16.2 -0.4 L18.4 3.4 Z" fill={fill} {...stroke} />
          <circle cx="16" cy="9" r="6.2" fill={fill} {...stroke} />
          <path d="M11.2 8Q12 3.4 16.6 4Q13 4.7 11.2 8" fill="#92cbeb" />
          <path d="M20.6 7.6 L27 9.8 L20.6 12 Z" fill={GOLD} {...stroke} />
          <circle cx="17.6" cy="8" r="1.6" fill={CREAM} />
          <circle cx="18" cy="8" r="0.8" fill={INK} />
          <path d="M11 12.6 C12.6 14 15 14.4 17 13.6" stroke={CREAM} strokeWidth="1" fill="none" />
        </g>
      )
    case 'alliance':
      return (
        <g>
          {paintedBody}
          <circle cx="10.4" cy="4.4" r="3.2" fill={fill} {...stroke} />
          <circle cx="21.6" cy="4.4" r="3.2" fill={fill} {...stroke} />
          <circle cx="16" cy="9.4" r="6.2" fill={fill} {...stroke} />
          <path d="M11.6 6.9Q12.2 3.6 17 4.4Q14.1 4.8 11.6 6.9" fill="#b0dc87" />
          <path d="M9.8 7.4 C13.6 6.2 18.4 6.2 22.2 7.4 L22 9.4 C18.4 8.4 13.6 8.4 10 9.4 Z" fill="#c94934" />
          <path d="M22 8 L25.6 6.6 L24.8 10 Z" fill="#c94934" />
          <circle cx="13.6" cy="11" r="1.1" fill={CREAM} />
          <circle cx="18.4" cy="11" r="1.1" fill={CREAM} />
        </g>
      )
    case 'vagabond':
      return (
        <g>
          <path
            d="M16 12.4 C9.6 12.4 6.6 21 5.8 31 L26.2 31 C25.4 21 22.4 12.4 16 12.4 Z"
            fill={fill}
            {...stroke}
          />
          <path d="M8 28Q9.4 18 13.6 16Q10.4 20 8 28" fill="#f3e6ce" opacity=".5" />
          <path d="M24 29Q23 22 20 18Q24.7 21 25.4 30H7V29Z" fill="#281f1e" opacity=".42" />
          <path d="M16 13 L13.4 31 M16 13 L18.6 31" stroke={GOLD} strokeWidth="1" opacity="0.8" />
          <circle cx="16" cy="15.4" r="1.6" fill={GOLD} stroke={INK} strokeWidth="0.8" />
          <path d="M10.4 6.6 L9.6 1.6 L13.8 3.8 Z M21.6 6.6 L22.4 1.6 L18.2 3.8 Z" fill="#8b8e98" {...stroke} />
          <circle cx="16" cy="8.4" r="6.2" fill="#8b8e98" {...stroke} />
          <path d="M11.4 6.5Q12.9 2.4 17 3.7Q13.5 4.1 11.4 6.5" fill="#eae0b9" />
          <path d="M9.8 7.4 C12 6.4 14 7.6 16 8.4 C18 7.6 20 6.4 22.2 7.4 L21.6 10.4 C19.6 11 17.6 10.2 16 9.8 C14.4 10.2 12.4 11 10.4 10.4 Z" fill={INK} />
          <circle cx="13.2" cy="8.6" r="1" fill={CREAM} />
          <circle cx="18.8" cy="8.6" r="1" fill={CREAM} />
          <path d="M14.4 12.2 C15.4 13 16.6 13 17.6 12.2" stroke={CREAM} strokeWidth="0.9" fill="none" />
        </g>
      )
  }
}

export function Meeple({ faction, size = 24, className, title }: Size & { faction: Faction }) {
  return (
    <Svg size={size} box={32} className={className} title={title}>
      {warriorGlyph(faction, FACTION_COLOR[faction])}
    </Svg>
  )
}

// ---------------------------------------------------------------- Buildings & tokens (32×32)

function sawPath(): string {
  const pts: string[] = []
  const teeth = 12
  for (let i = 0; i < teeth * 2; i++) {
    const a = (Math.PI * i) / teeth
    const r = i % 2 === 0 ? 10.6 : 8
    const a2 = a + (i % 2 === 0 ? 0.12 : 0)
    pts.push(`${(16 + r * Math.cos(a2)).toFixed(2)} ${(16 + r * Math.sin(a2)).toFixed(2)}`)
  }
  return `M${pts.join(' L')} Z`
}
const SAW = sawPath()

export function pieceGlyph(type: BuildingType | TokenType | 'ruin', color: string): ReactNode {
  const s = { stroke: INK, strokeWidth: 1.1, strokeLinejoin: 'round' as const }
  switch (type) {
    case 'sawmill':
      return (
        <g>
          <path d={SAW} fill={CREAM} {...s} />
          <circle cx="16" cy="16" r="4" fill={color} {...s} />
          <circle cx="16" cy="16" r="1.4" fill={CREAM} />
        </g>
      )
    case 'workshop':
      return (
        <g>
          <path
            d="M5.6 10.6 H22.6 L28 10.6 C27.2 13 25 14.2 22.6 14.2 C21.6 15.8 20 16.6 18.4 16.8 L19.4 21.6 H23.4 V25.4 H8.6 V21.6 H12.6 L13.6 16.8 C9 16.4 5.6 14.4 5.6 10.6 Z"
            fill={CREAM}
            {...s}
          />
          <path d="M9 6.4 L12 9 M16 4.6 V8.6 M23 6.4 L20 9" stroke={GOLD} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )
    case 'recruiter':
      return (
        <g>
          <path d="M4.6 13.4 L12 12 C17 9.4 21.6 6.2 26.4 4.6 V25.4 C21.6 23.8 17 20.6 12 18 L4.6 16.6 Z" fill={CREAM} {...s} />
          <path d="M12 12 V18" stroke={INK} strokeWidth="1.1" />
          <ellipse cx="26.4" cy="15" rx="1.6" ry="10.4" fill={GOLD} {...s} />
          <path d="M8 18.4 L7 25 H10.6 L11 18.8" fill={CREAM} {...s} />
        </g>
      )
    case 'roost':
      return (
        <g>
          <path d="M7.4 11 L16 4.4 L24.6 11 Z" fill={GOLD} {...s} />
          <path d="M9 11 H23 V17 H9 Z" fill={CREAM} {...s} />
          <circle cx="16" cy="14" r="1.8" fill={INK} />
          <path d="M4.4 18.4 C5.2 25.6 26.8 25.6 27.6 18.4 Z" fill="#a8743f" {...s} />
          <path d="M6.4 20.4 L13 23 M25.6 20.4 L19 23 M10 19.4 L22 21.6" stroke={CREAM} strokeWidth="1" />
        </g>
      )
    case 'base':
      return (
        <g>
          <path d="M7.4 27 V11.4 H10.6 V7.6 H13.8 V11.4 H18.2 V7.6 H21.4 V11.4 H24.6 V27 Z" fill={CREAM} {...s} />
          <path d="M13.2 27 V21.6 C13.2 19.6 18.8 19.6 18.8 21.6 V27 Z" fill={INK} />
          <path d="M16 3 V8 M16 3 L21 4.6 L16 6.2" stroke={INK} strokeWidth="1" fill="#c94934" />
        </g>
      )
    case 'keep':
      return (
        <g>
          <path d="M16 4.6 L25.4 7.8 V15 C25.4 21 21.4 25.4 16 27.6 C10.6 25.4 6.6 21 6.6 15 V7.8 Z" fill={CREAM} {...s} />
          <path d="M11.4 22 V13.6 H13.2 V11.6 H15 V13.6 H17 V11.6 H18.8 V13.6 H20.6 V22 Z" fill={color} {...s} />
        </g>
      )
    case 'wood':
      return (
        <g>
          <path d="M6.6 10.6 H24 C27.4 10.6 27.4 21.4 24 21.4 H6.6 Z" fill="#a8743f" {...s} />
          <ellipse cx="6.6" cy="16" rx="3.4" ry="5.4" fill="#e3b77a" {...s} />
          <ellipse cx="6.6" cy="16" rx="1.6" ry="2.8" fill="none" stroke="#a8743f" strokeWidth="0.9" />
          <path d="M12 13.4 H20 M14 18.4 H23" stroke="#6e4723" strokeWidth="1" strokeLinecap="round" />
        </g>
      )
    case 'sympathy':
      return (
        <g>
          <path d="M10.4 5.4 V27" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M10.4 6 H25 L21.6 10.8 L25 15.6 H10.4 Z" fill={CREAM} {...s} />
          <circle cx="16.4" cy="10.8" r="2.2" fill={color} />
        </g>
      )
    case 'ruin':
      return (
        <g>
          <path
            d="M5.4 27 V14 C5.4 8 10.2 4.4 16 4.4 C21.8 4.4 26.6 8 26.6 14 V27 H20.4 V15.4 C20.4 12.6 18.4 11 16 11 C13.6 11 11.6 12.6 11.6 15.4 V27 Z"
            fill="#a59f92"
            {...s}
          />
          <path d="M8 13 H11.4 M20.6 13 H24 M7 20 H11.4 M20.6 20.4 H25.2 M14 6.6 L15.4 9 M19 7 L18 9.4" stroke={INK} strokeWidth="0.9" />
          <path d="M4 27.4 H28" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )
  }
}

const PIECE_OWNER: Partial<Record<string, Faction>> = {
  sawmill: 'marquise',
  workshop: 'marquise',
  recruiter: 'marquise',
  keep: 'marquise',
  wood: 'marquise',
  roost: 'eyrie',
  base: 'alliance',
  sympathy: 'alliance',
}

/** Building tile (square) or token (round) in the owner's color. */
export function PieceIcon({
  type,
  faction,
  size = 24,
  className,
  title,
  suit,
}: Size & { type: BuildingType | TokenType | 'ruin'; faction?: Faction; suit?: Suit }) {
  const f = faction ?? PIECE_OWNER[type] ?? 'marquise'
  const color = FACTION_COLOR[f]
  const round = type === 'keep' || type === 'sympathy'
  if (type === 'wood' || type === 'ruin')
    return (
      <Svg size={size} box={32} className={className} title={title}>
        {pieceGlyph(type, color)}
      </Svg>
    )
  return (
    <Svg size={size} box={32} className={className} title={title}>
      {round ? (
        <circle cx="16" cy="16" r="14.6" fill={color} stroke={INK} strokeWidth="1.3" />
      ) : (
        <rect x="1.4" y="1.4" width="29.2" height="29.2" rx="5" fill={color} stroke={INK} strokeWidth="1.3" />
      )}
      <g transform="translate(3.2 3.2) scale(0.8)">{pieceGlyph(type, color)}</g>
      {suit && (
        <g transform="translate(19 19) scale(0.5)">
          <circle cx="12" cy="12" r="11.4" fill={SUIT_COLOR[suit]} stroke={INK} strokeWidth="1.4" />
          <g transform="translate(3.6 3.4) scale(0.7)">{suitGlyph(suit, CREAM, SUIT_COLOR[suit])}</g>
        </g>
      )}
    </Svg>
  )
}

// ---------------------------------------------------------------- Items (32×32)

export function itemGlyph(item: ItemType): ReactNode {
  const s = { stroke: INK, strokeWidth: 1.2, strokeLinejoin: 'round' as const }
  switch (item) {
    case 'boot':
      return (
        <g>
          <path d="M9.6 3.6 H19 V16.6 L26 19.4 C28.8 20.6 28.6 26 26 26 H8 C6.8 26 6.4 25 6.6 24 L8.6 16.6 Z" fill="#9a6235" {...s} />
          <path d="M6.4 26 H27.4 V28.6 H6.4 Z" fill="#5b3a20" {...s} />
          <path d="M10 7.4 H18.4 M10 10.4 H18.4" stroke={CREAM} strokeWidth="1" />
        </g>
      )
    case 'bag':
      return (
        <g>
          <path d="M11.4 8.6 C8.8 10.8 5.6 15 5.6 20.6 C5.6 25.6 10 27.8 16 27.8 C22 27.8 26.4 25.6 26.4 20.6 C26.4 15 23.2 10.8 20.6 8.6 Z" fill="#c9a26b" {...s} />
          <path d="M11.8 4.6 H20.2 L19 8.6 H13 Z" fill="#c9a26b" {...s} />
          <path d="M11 8.8 H21" stroke="#7a4a2a" strokeWidth="2" strokeLinecap="round" />
          <path d="M12 16 C14 18 18 18 20 16" stroke="#7a4a2a" strokeWidth="1.2" fill="none" />
        </g>
      )
    case 'sword':
      return (
        <g>
          <path d="M16 1.6 L18.8 5.8 V20 H13.2 V5.8 Z" fill="#dfe3e8" {...s} />
          <path d="M16 4 V19" stroke="#9aa3ad" strokeWidth="1" />
          <path d="M8.6 20 H23.4 V22.8 H8.6 Z" fill={GOLD} {...s} />
          <path d="M14.4 22.8 H17.6 V28 H14.4 Z" fill="#7a4a2a" {...s} />
          <circle cx="16" cy="29.2" r="1.8" fill={GOLD} {...s} />
        </g>
      )
    case 'torch':
      return (
        <g>
          <path d="M13.4 14.6 H18.6 L17.2 29.4 H14.8 Z" fill="#7a4a2a" {...s} />
          <path d="M12.6 13.4 H19.4 V16 H12.6 Z" fill="#5b3a20" {...s} />
          <path d="M16 1.6 C20.6 5.6 22.6 8.8 21.6 11.6 C20.8 13.6 18.6 13.8 16 13.8 C13.4 13.8 11.2 13.6 10.4 11.6 C9.6 9 12.6 7 13.8 4.2 C14.8 6.6 15.8 6.4 16 1.6 Z" fill="#ef7d22" {...s} />
          <path d="M16 6.6 C18.2 8.6 18.8 10.6 18 11.8 C17.2 12.6 14.8 12.6 14 11.8 C13.2 10.6 14.6 9 16 6.6 Z" fill="#ffd24a" />
        </g>
      )
    case 'tea':
      return (
        <g>
          <path d="M5.6 12.4 H22.4 V19.6 C22.4 24.2 19 27.4 14 27.4 C9 27.4 5.6 24.2 5.6 19.6 Z" fill="#e7d3a6" {...s} />
          <path d="M22.4 14.4 C27.6 14 27.6 21.6 22.4 21.4" stroke={INK} strokeWidth="1.8" fill="none" />
          <path d="M7.6 14.6 H20.4" stroke="#8c5a2b" strokeWidth="2.2" />
          <path d="M10 3.4 C8.6 5.4 11.4 6.6 10 9.4 M14 2.4 C12.6 4.6 15.4 5.8 14 8.8 M18 3.4 C16.6 5.4 19.4 6.6 18 9.4" stroke="#8a8f96" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        </g>
      )
    case 'coin':
      return (
        <g>
          <circle cx="16" cy="16" r="12" fill={GOLD} {...s} />
          <circle cx="16" cy="16" r="8.6" fill="none" stroke="#a66f12" strokeWidth="1.3" />
          <path d="M16 10.4 L17.6 14 L21.4 14.2 L18.4 16.6 L19.4 20.4 L16 18.2 L12.6 20.4 L13.6 16.6 L10.6 14.2 L14.4 14 Z" fill="#fff1c4" stroke="#a66f12" strokeWidth="0.8" />
        </g>
      )
    case 'crossbow':
      return (
        <g>
          <path d="M3.6 11.6 C9.6 5.4 22.4 5.4 28.4 11.6" stroke="#7a4a2a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M3.6 11.6 L16 17.4 L28.4 11.6" stroke={INK} strokeWidth="0.9" fill="none" />
          <path d="M14.4 6.6 H17.6 V29 H14.4 Z" fill="#9a6235" {...s} />
          <path d="M16 2 L18 5 H14 Z" fill="#dfe3e8" {...s} />
          <path d="M16 5 V17" stroke="#dfe3e8" strokeWidth="1.2" />
        </g>
      )
    case 'hammer':
      return (
        <g>
          <path d="M13.8 12.6 H18.2 V29.2 H13.8 Z" fill="#9a6235" {...s} />
          <path d="M5.4 5.6 H23.4 C25.6 5.6 26.6 7.6 26.6 9.4 C26.6 11.2 25.6 13 23.4 13 H5.4 Z" fill="#9aa3ad" {...s} />
          <path d="M8.4 5.6 V13" stroke={INK} strokeWidth="1" />
        </g>
      )
  }
}

export function ItemIcon({ item, size = 24, className, title }: Size & { item: ItemType }) {
  return (
    <Svg size={size} box={32} className={className} title={title}>
      {itemGlyph(item)}
    </Svg>
  )
}

export type ItemState = 'ready' | 'exhausted' | 'damaged'

/** Satchel tile with unmistakable Ready / Exhausted / Damaged states. */
export function ItemTile({
  item,
  state = 'ready',
  size = 44,
  label,
}: {
  item: ItemType
  state?: ItemState
  size?: number
  label?: string
}) {
  const name = label ?? `${item} (${state})`
  return (
    <span className={`item-tile item-${state}`} style={{ width: size, height: size }} role="img" aria-label={name}>
      <svg viewBox="0 0 32 32" width={size * 0.72} height={size * 0.72} aria-hidden="true">
        {itemGlyph(item)}
        {state === 'damaged' && (
          <path d="M4 6 L13 15 L9 18 L20 28" stroke="#b3261e" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        )}
      </svg>
      {state === 'exhausted' && (
        <span className="item-pip" aria-hidden="true">
          <Glyph name="evening" size={12} />
        </span>
      )}
      {state === 'damaged' && (
        <span className="item-pip dmg" aria-hidden="true">
          !
        </span>
      )}
    </span>
  )
}

// ---------------------------------------------------------------- UI glyphs (24×24, currentColor)

export type GlyphName =
  | 'vp'
  | 'card'
  | 'action'
  | 'move'
  | 'battle'
  | 'craft'
  | 'recruit'
  | 'build'
  | 'decree'
  | 'officer'
  | 'supporter'
  | 'explore'
  | 'slip'
  | 'aid'
  | 'quest'
  | 'strike'
  | 'repair'
  | 'special'
  | 'dominance'
  | 'effect'
  | 'endPhase'
  | 'pass'
  | 'ambush'
  | 'hit'
  | 'outrage'
  | 'leader'
  | 'forest'
  | 'clearing'
  | 'lock'
  | 'crown'
  | 'dice'
  | 'birdsong'
  | 'daylight'
  | 'evening'
  | 'undo'
  | 'menu'
  | 'coach'
  | 'plus'
  | 'minus'
  | 'fit'
  | 'close'
  | 'info'
  | 'bot'
  | 'pause'
  | 'play'
  | 'fast'
  | 'hand'
  | 'board'
  | 'supply'
  | 'eye'
  | 'check'
  | 'warn'
  | 'turmoil'
  | 'heart'
  | 'back'
  | 'home'
  | 'trophy'
  | 'mobilize'
  | 'train'
  | 'organize'
  | 'revolt'
  | 'share'
  | 'link'
  | 'phones'

export function Glyph({ name, size = 20, className, title }: Size & { name: GlyphName }) {
  const st = {
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
  let body: ReactNode
  switch (name) {
    case 'vp':
      body = (
        <path
          d="M12 2.6 L14.8 8.4 L21.2 9.2 L16.5 13.6 L17.7 20 L12 16.9 L6.3 20 L7.5 13.6 L2.8 9.2 L9.2 8.4 Z"
          fill={GOLD}
          stroke={INK}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      )
      break
    case 'card':
      body = (
        <g>
          <rect x="5" y="2.6" width="14" height="18.8" rx="2.4" fill={CREAM} stroke={INK} strokeWidth="1.4" />
          <rect x="7.4" y="5" width="9.2" height="4.4" rx="1" fill="#7a4a2a" />
          <path d="M8 13 H16 M8 16 H13.6" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )
      break
    case 'action':
      body = (
        <g fill="currentColor">
          <ellipse cx="12" cy="15.6" rx="5" ry="4.4" />
          <ellipse cx="5.6" cy="10.4" rx="2.2" ry="2.8" />
          <ellipse cx="9.4" cy="6.2" rx="2.2" ry="2.8" />
          <ellipse cx="14.6" cy="6.2" rx="2.2" ry="2.8" />
          <ellipse cx="18.4" cy="10.4" rx="2.2" ry="2.8" />
        </g>
      )
      break
    case 'move':
      body = (
        <g {...st}>
          <path d="M3 17 C7 17 8 7 14 7 H20" />
          <path d="M16 3 L20.4 7 L16 11" />
          <circle cx="4" cy="17" r="1.6" fill="currentColor" />
        </g>
      )
      break
    case 'battle':
      body = (
        <g {...st}>
          <path d="M4 4 L15 15 M4 4 H7.6 M4 4 V7.6 M13 17 L17 13 M16 16 L20 20" />
          <path d="M20 4 L9 15 M20 4 H16.4 M20 4 V7.6 M11 17 L7 13 M8 16 L4 20" />
        </g>
      )
      break
    case 'craft':
      body = (
        <g {...st}>
          <path d="M5 9 L11 3 L14 6 L8 12 Z" fill="currentColor" />
          <path d="M9.6 10.6 L19 20" strokeWidth="2.6" />
          <path d="M15 4 L17.4 2.6 M17.4 7.4 L20.6 6.6 M18.6 10.8 L21 11.4" strokeWidth="1.6" />
        </g>
      )
      break
    case 'recruit':
      body = (
        <g>
          <path d="M7.4 9.4 L3 10.8 C2 11.2 2.2 13 3.2 13 H6 L4.4 19.8 C4.2 20.6 4.8 21 5.4 21 H8 L9.2 18.4 L10.4 21 H13 C13.6 21 14.2 20.6 14 19.8 L12.4 13 H15.2 C16.2 13 16.4 11.2 15.4 10.8 L11 9.4 Z" fill="currentColor" />
          <circle cx="9.2" cy="6" r="3.4" fill="currentColor" />
          <path d="M19 3.4 V10.6 M15.4 7 H22.6" {...st} />
        </g>
      )
      break
    case 'build':
      body = (
        <g {...st}>
          <path d="M3 11 L11 4 L19 11" />
          <path d="M5.4 9.6 V20 H16.6 V9.6" />
          <path d="M9 20 V15 H13 V20" />
          <path d="M19.6 14 V21 M16.2 17.5 H23" stroke={GOLD} strokeWidth="2.4" />
        </g>
      )
      break
    case 'decree':
      body = (
        <g>
          <path d="M6 3.6 H18 C19.4 3.6 20 4.6 20 6 V20.4 H8 C6.6 20.4 6 19.4 6 18 Z" fill={CREAM} stroke={INK} strokeWidth="1.3" />
          <path d="M4 6 C4 4.6 4.8 3.6 6 3.6 C7.2 3.6 8 4.6 8 6 V7.4 H4 Z" fill="#e7d3a6" stroke={INK} strokeWidth="1.2" />
          <path d="M10 8 H17 M10 11 H17 M10 14 H15" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="16.4" cy="17.4" r="2.4" fill="#2a5f99" stroke={INK} strokeWidth="0.9" />
        </g>
      )
      break
    case 'officer':
      body = (
        <g>
          <path d="M8 2.6 H16 L14.4 9 H9.6 Z" fill="#c94934" stroke={INK} strokeWidth="1.1" />
          <circle cx="12" cy="14.6" r="6.6" fill={GOLD} stroke={INK} strokeWidth="1.3" />
          <path d="M12 10.6 L13.2 13.4 L16 13.6 L13.8 15.4 L14.6 18.2 L12 16.6 L9.4 18.2 L10.2 15.4 L8 13.6 L10.8 13.4 Z" fill={CREAM} />
        </g>
      )
      break
    case 'supporter':
      body = (
        <g>
          <rect x="4.6" y="3" width="14.8" height="18.6" rx="2.4" fill="#358444" stroke={INK} strokeWidth="1.3" />
          <path d="M9 8.4 V17.6 M9 8.6 H16.4 L14.6 11 L16.4 13.4 H9" fill={CREAM} stroke={CREAM} strokeWidth="1.4" strokeLinejoin="round" />
        </g>
      )
      break
    case 'explore':
      body = (
        <g {...st}>
          <circle cx="10.4" cy="10.4" r="6" />
          <path d="M15 15 L20.6 20.6" strokeWidth="2.8" />
          <path d="M8 10.4 C8 9 9 8 10.4 8" strokeWidth="1.4" />
        </g>
      )
      break
    case 'slip':
      body = (
        <g {...st}>
          <path d="M3 18 C6 10 12 15 14 9 C15 6 18 5 21 6" strokeDasharray="2.6 2.6" />
          <path d="M17.6 3 L21 6 L18 9.4" />
        </g>
      )
      break
    case 'aid':
    case 'heart':
      body = (
        <path
          d="M12 20.4 C6.4 16.4 2.8 13.2 2.8 9 C2.8 6.2 5 4 7.6 4 C9.4 4 11 5 12 6.6 C13 5 14.6 4 16.4 4 C19 4 21.2 6.2 21.2 9 C21.2 13.2 17.6 16.4 12 20.4 Z"
          fill="#d9534f"
          stroke={INK}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )
      break
    case 'quest':
      body = (
        <g>
          <path d="M5 3.6 H17 C18.4 3.6 19 4.6 19 6 V20.4 H7 C5.6 20.4 5 19.4 5 18 Z" fill={CREAM} stroke={INK} strokeWidth="1.3" />
          <path d="M8.4 12 L11 14.6 L16 8.6" stroke="#358444" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )
      break
    case 'strike':
      body = (
        <g {...st}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.6" />
          <path d="M12 1.6 V6 M12 18 V22.4 M1.6 12 H6 M18 12 H22.4" />
        </g>
      )
      break
    case 'repair':
      body = (
        <g {...st}>
          <path d="M14.6 3.4 C17.6 2.6 21 5.6 20.2 9 L17.6 7.8 L15.6 9.8 L16.8 12.4 C13.4 13.2 10.6 10 11.4 6.8 Z" fill="currentColor" />
          <path d="M12.6 11.4 L4.4 19.6" strokeWidth="3" />
        </g>
      )
      break
    case 'special':
    case 'effect':
      body = (
        <g fill={GOLD} stroke={INK} strokeWidth="1.1" strokeLinejoin="round">
          <path d="M10 2.6 L11.8 8.2 L17.4 10 L11.8 11.8 L10 17.4 L8.2 11.8 L2.6 10 L8.2 8.2 Z" />
          <path d="M18 13.4 L19 16 L21.6 17 L19 18 L18 20.6 L17 18 L14.4 17 L17 16 Z" />
        </g>
      )
      break
    case 'dominance':
    case 'crown':
    case 'leader':
      body = (
        <path
          d="M3 8 L7.6 12 L12 4.6 L16.4 12 L21 8 L19.4 18.6 H4.6 Z M4.6 20 H19.4"
          fill={GOLD}
          stroke={INK}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )
      break
    case 'endPhase':
      body = (
        <g {...st}>
          <path d="M4 12 H18" />
          <path d="M13 6 L19 12 L13 18" />
        </g>
      )
      break
    case 'back':
      body = (
        <g {...st}>
          <path d="M20 12 H6" />
          <path d="M11 6 L5 12 L11 18" />
        </g>
      )
      break
    case 'pass':
      body = (
        <g {...st}>
          <circle cx="12" cy="12" r="8.4" />
          <path d="M6 18 L18 6" />
        </g>
      )
      break
    case 'ambush':
      body = (
        <g>
          <path d="M2 12 C5.6 6 18.4 6 22 12 C18.4 18 5.6 18 2 12 Z" fill={CREAM} stroke={INK} strokeWidth="1.4" />
          <circle cx="12" cy="12" r="3.6" fill="#b3261e" />
          <circle cx="12" cy="12" r="1.4" fill={INK} />
        </g>
      )
      break
    case 'hit':
      body = (
        <path
          d="M12 2 L13.8 8 L19.6 5 L16.4 10.6 L22 12 L16.4 13.4 L19.6 19 L13.8 16 L12 22 L10.2 16 L4.4 19 L7.6 13.4 L2 12 L7.6 10.6 L4.4 5 L10.2 8 Z"
          fill="#ef7d22"
          stroke={INK}
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      )
      break
    case 'outrage':
    case 'warn':
    case 'turmoil':
      body = (
        <g>
          <path d="M12 2.6 L22 20.4 H2 Z" fill={name === 'turmoil' ? '#d9534f' : GOLD} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M12 9 V14" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="12" cy="17.2" r="1.3" fill={INK} />
        </g>
      )
      break
    case 'forest':
      body = (
        <g>
          <path d="M12 2 L18.6 11 H15.4 L20 17 H4 L8.6 11 H5.4 Z" fill="#3e6b37" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M10.6 17 H13.4 V22 H10.6 Z" fill="#7a4a2a" />
        </g>
      )
      break
    case 'clearing':
      body = <circle cx="12" cy="12" r="8.4" fill={CREAM} stroke={INK} strokeWidth="1.6" />
      break
    case 'lock':
      body = (
        <g>
          <path d="M8 10.6 V7.6 C8 5.2 9.8 3.4 12 3.4 C14.2 3.4 16 5.2 16 7.6 V10.6" stroke="currentColor" strokeWidth="2.2" fill="none" />
          <rect x="5" y="10.4" width="14" height="10.6" rx="2.2" fill="currentColor" />
          <circle cx="12" cy="15.2" r="1.6" fill={CREAM} />
        </g>
      )
      break
    case 'dice':
      body = (
        <g>
          <path d="M12 2.6 L21.4 19.6 H2.6 Z" fill={CREAM} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M12 2.6 L12 19.6" stroke={INK} strokeWidth="0.8" opacity="0.4" />
          <circle cx="12" cy="13.4" r="1.6" fill={INK} />
        </g>
      )
      break
    case 'birdsong':
      body = (
        <g>
          <path d="M3 17 H21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M6.6 17 C6.6 13.6 9 11 12 11 C15 11 17.4 13.6 17.4 17 Z" fill={GOLD} stroke={INK} strokeWidth="1.2" />
          <path d="M12 4.4 V7.4 M5.4 7.6 L7.4 9.6 M18.6 7.6 L16.6 9.6" stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
        </g>
      )
      break
    case 'daylight':
      body = (
        <g>
          <circle cx="12" cy="12" r="5" fill={GOLD} stroke={INK} strokeWidth="1.2" />
          <path d="M12 2 V4.6 M12 19.4 V22 M2 12 H4.6 M19.4 12 H22 M4.9 4.9 L6.8 6.8 M17.2 17.2 L19.1 19.1 M4.9 19.1 L6.8 17.2 M17.2 6.8 L19.1 4.9" stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
        </g>
      )
      break
    case 'evening':
      body = (
        <path
          d="M19.6 15.2 C18.4 15.8 17 16.2 15.6 16.2 C10.8 16.2 7 12.4 7 7.6 C7 6 7.4 4.6 8.2 3.4 C4.8 4.8 2.6 8.2 2.6 12 C2.6 17.2 6.8 21.4 12 21.4 C15.4 21.4 18.4 19.4 19.6 15.2 Z"
          fill="#f2df9a"
          stroke={INK}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      )
      break
    case 'undo':
      body = (
        <g {...st}>
          <path d="M8.4 4.6 L3.6 9.4 L8.4 14.2" />
          <path d="M3.6 9.4 H14.6 C18 9.4 20.6 12 20.6 15.2 C20.6 18.4 18 21 14.6 21 H9" />
        </g>
      )
      break
    case 'menu':
      body = (
        <g {...st}>
          <path d="M4 6.4 H20 M4 12 H20 M4 17.6 H20" />
        </g>
      )
      break
    case 'coach':
      body = (
        <g>
          <path d="M12 2.6 C8.2 2.6 5.4 5.4 5.4 9 C5.4 11.6 6.8 13.2 8 14.6 C8.8 15.6 9 16.4 9 17.4 H15 C15 16.4 15.2 15.6 16 14.6 C17.2 13.2 18.6 11.6 18.6 9 C18.6 5.4 15.8 2.6 12 2.6 Z" fill="#ffd24a" stroke={INK} strokeWidth="1.4" />
          <path d="M9.4 19.6 H14.6 M10.4 21.8 H13.6" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )
      break
    case 'plus':
      body = <path d="M12 5 V19 M5 12 H19" {...st} strokeWidth="2.6" />
      break
    case 'minus':
      body = <path d="M5 12 H19" {...st} strokeWidth="2.6" />
      break
    case 'fit':
      body = (
        <g {...st}>
          <path d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15" />
        </g>
      )
      break
    case 'close':
      body = <path d="M6 6 L18 18 M18 6 L6 18" {...st} strokeWidth="2.4" />
      break
    case 'info':
      body = (
        <g>
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 11 V17" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="12" cy="7.6" r="1.3" fill="currentColor" />
        </g>
      )
      break
    case 'bot':
      body = (
        <g>
          <rect x="4" y="7" width="16" height="12.4" rx="3.4" fill="currentColor" />
          <circle cx="9" cy="12.6" r="1.7" fill={CREAM} />
          <circle cx="15" cy="12.6" r="1.7" fill={CREAM} />
          <path d="M12 7 V3.4" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="3" r="1.6" fill="currentColor" />
          <path d="M9.4 16.4 H14.6" stroke={CREAM} strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )
      break
    case 'pause':
      body = <path d="M8 5 V19 M16 5 V19" {...st} strokeWidth="3" />
      break
    case 'play':
      body = <path d="M7 4.6 L19 12 L7 19.4 Z" fill="currentColor" />
      break
    case 'fast':
      body = <path d="M3 5 L12 12 L3 19 Z M12 5 L21 12 L12 19 Z" fill="currentColor" />
      break
    case 'hand':
      body = (
        <g>
          <rect x="3" y="5" width="11" height="15" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.3" transform="rotate(-10 8 12)" />
          <rect x="10" y="4" width="11" height="15" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.3" transform="rotate(8 15 12)" />
          <rect x="12" y="6.4" width="6.6" height="3" rx="0.8" fill="#7a4a2a" transform="rotate(8 15 12)" />
        </g>
      )
      break
    case 'board':
      body = (
        <g>
          <rect x="3" y="4" width="18" height="16" rx="2.4" fill="#e7d3a6" stroke={INK} strokeWidth="1.3" />
          <path d="M3 9 H21 M9 9 V20 M15 9 V20" stroke={INK} strokeWidth="1.1" />
        </g>
      )
      break
    case 'supply':
      body = (
        <g>
          <path d="M3 9 L12 4 L21 9 V19 H3 Z" fill="#c9a26b" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M3 9 H21 M8 13 H16 M8 16 H16" stroke={INK} strokeWidth="1.1" />
        </g>
      )
      break
    case 'eye':
      body = (
        <g {...st}>
          <path d="M2 12 C5.6 6 18.4 6 22 12 C18.4 18 5.6 18 2 12 Z" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </g>
      )
      break
    case 'check':
      body = <path d="M4.6 12.6 L9.6 17.4 L19.4 6.6" {...st} strokeWidth="2.8" />
      break
    case 'share':
      body = (
        <g {...st}>
          <path d="M12 3.4 V14.6 M7.6 7.6 L12 3.4 L16.4 7.6" />
          <path d="M8 10.4 H5.6 V20.6 H18.4 V10.4 H16" />
        </g>
      )
      break
    case 'link':
      body = (
        <g {...st}>
          <path d="M10.4 13.6 A4 4 0 0 0 16.2 13.8 L19 11 A4 4 0 0 0 13.4 5.4 L12 6.8" />
          <path d="M13.6 10.4 A4 4 0 0 0 7.8 10.2 L5 13 A4 4 0 0 0 10.6 18.6 L12 17.2" />
        </g>
      )
      break
    case 'phones':
      body = (
        <g strokeLinejoin="round" strokeLinecap="round">
          <rect x="2.6" y="5.2" width="8.4" height="15" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.5" transform="rotate(-8 6.8 12.7)" />
          <rect x="12.6" y="3.4" width="8.4" height="15" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.5" transform="rotate(7 16.8 10.9)" />
          <path d="M5.6 9.6 L8.6 9.2 M5.9 12 L8.4 11.7" stroke="#2a5f99" strokeWidth="1.5" transform="rotate(-8 6.8 12.7)" />
          <path d="M15.3 7.6 L18.3 7.9 M15.2 10 L17.8 10.3" stroke="#358444" strokeWidth="1.5" transform="rotate(7 16.8 10.9)" />
          <path d="M9.6 21.4 Q12 22.6 14.6 20.2" fill="none" stroke={GOLD} strokeWidth="1.6" strokeDasharray="1.4 2" />
        </g>
      )
      break
    case 'home':
      body = (
        <g {...st}>
          <path d="M3 11 L12 3.6 L21 11" />
          <path d="M5.6 9.4 V20 H18.4 V9.4" />
        </g>
      )
      break
    case 'trophy':
      body = (
        <g strokeLinejoin="round" strokeLinecap="round">
          <path d="M7 5H2Q2 12 9 12M17 5H22Q22 12 15 12" fill="none" stroke="#633710" strokeWidth="2.2" />
          <path d="M7 5H2Q2 11.5 9 12M17 5H22Q22 11.5 15 12" fill="none" stroke="#ffc245" strokeWidth=".88" />
          <path d="M10.6 13H13.4V16.5L16 18H8L10.6 16.5Z" fill="#e69319" stroke="#62300f" strokeWidth="1" />
          <path d="M11.2 14V16.5L9.7 17.5" fill="none" stroke="#ffed74" strokeWidth=".8" />
          <path d="M6 3H18V7C18 11.4 15.4 14.5 12 14.5S6 11.4 6 7Z" fill="#ffcb36" stroke="#693512" strokeWidth="1.1" />
          <path d="M7 4H15.8L9 12.4Q6.8 10.4 7 4" fill="#ffdf53" />
          <path d="M16.6 5V7Q16.6 13.2 11.2 13.7Q17.7 14.2 17.4 5Z" fill="#c66513" />
          <path d="M7.6 5.2Q7.3 8 8.5 9.8" stroke="#fffcba" strokeWidth="1.3" fill="none" />
          <path d="M12 5.7 13 7.8 15.4 8 13.6 9.6 14 11.9 12 10.8 10 11.9 10.4 9.6 8.6 8 11 7.8Z" stroke="#a75613" strokeWidth=".54" fill="#fff4ad" />
          <rect x="5" y="2" width="14" height="2.3" rx="1.1" fill="#f8ac1d" stroke="#753812" strokeWidth=".96" />
          <path d="M6.4 2.9H14" stroke="#fff8af" strokeWidth=".8" />
          <path d="M7.5 18H16.5L17.4 21.8H6.6Z" fill="#965625" stroke="#552b0f" strokeWidth="1" />
          <path d="M6.2 22H17.8" stroke="#492915" strokeWidth="1.45" />
          <rect x="9.4" y="18.9" width="5.2" height="1.9" rx=".4" fill="#ffdf68" />
        </g>
      )
      break
    case 'mobilize':
      body = (
        <g>
          <rect x="3" y="5" width="12" height="15" rx="2" fill={CREAM} stroke={INK} strokeWidth="1.3" />
          <path d="M14 12 H21 M18 9 L21 12 L18 15" stroke="#358444" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )
      break
    case 'train':
      return <Glyph name="officer" size={size} className={className} title={title} />
    case 'organize':
    case 'revolt':
      body = (
        <g>
          <path d="M7 21 V3.4" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M7 4 H19 L16.4 8 L19 12 H7 Z" fill={name === 'revolt' ? '#c94934' : '#358444'} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          {name === 'revolt' && <path d="M14 15 L16 18 L19 16 L18 20 L21 21" stroke="#ef7d22" strokeWidth="1.8" fill="none" strokeLinecap="round" />}
        </g>
      )
      break
  }
  return (
    <Svg size={size} box={24} className={className} title={title}>
      {body}
    </Svg>
  )
}

const GLYPHS = new Set<string>([
  'share', 'link', 'phones',
  'vp', 'card', 'action', 'move', 'battle', 'craft', 'recruit', 'build', 'decree', 'officer',
  'supporter', 'explore', 'slip', 'aid', 'quest', 'strike', 'repair', 'special', 'dominance',
  'effect', 'endPhase', 'pass', 'ambush', 'hit', 'outrage', 'leader', 'forest', 'clearing', 'lock',
  'crown', 'dice', 'birdsong', 'daylight', 'evening', 'undo', 'menu', 'coach', 'plus', 'minus',
  'fit', 'close', 'info', 'bot', 'pause', 'play', 'fast', 'hand', 'board', 'supply', 'eye',
  'check', 'warn', 'turmoil', 'heart', 'back', 'home', 'trophy', 'mobilize', 'train', 'organize',
  'revolt',
])
const SUITS = new Set(['fox', 'rabbit', 'mouse', 'bird'])
const PIECES = new Set(['sawmill', 'workshop', 'recruiter', 'roost', 'base', 'keep', 'wood', 'sympathy', 'ruin'])
const ITEMS = new Set(['boot', 'bag', 'sword', 'torch', 'tea', 'coin', 'crossbow', 'hammer'])
const FACTIONS = new Set(['marquise', 'eyrie', 'alliance', 'vagabond'])
const ALIASES: Record<string, string> = {
  item: 'bag',
  warrior: 'recruit',
  vagabond: 'vagabond',
  bird: 'bird',
  pass: 'pass',
  chooseClearing: 'clearing',
  hostile: 'battle',
}

/** Resolve any engine icon key (action, cost, lock or piece) to crisp SVG art. */
export function Icon({ name, size = 20, className, title }: Size & { name: string }) {
  const key = ALIASES[name] ?? name
  if (SUITS.has(key)) return <SuitIcon suit={key as Suit} size={size} className={className} />
  if (FACTIONS.has(key)) return <Meeple faction={key as Faction} size={size} className={className} title={title} />
  if (PIECES.has(key))
    return <PieceIcon type={key as BuildingType} size={size} className={className} title={title} />
  if (ITEMS.has(key)) return <ItemIcon item={key as ItemType} size={size} className={className} title={title} />
  if (GLYPHS.has(key)) return <Glyph name={key as GlyphName} size={size} className={className} title={title} />
  return <Glyph name="special" size={size} className={className} title={title} />
}

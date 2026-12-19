/** Tactile Root cards: suit header, art, craft cost pips, one-line subtitle, tag. */
import type { ReactNode } from 'react'
import { card, type CardDef } from '../engine'
import { Glyph, ItemIcon, SuitIcon } from './icons'
import { SUIT_DARK } from './theme'

function cardArt(c: CardDef, size: number): ReactNode {
  if (c.kind === 'item' && c.item) return <ItemIcon item={c.item} size={size} />
  if (c.kind === 'ambush') return <Glyph name="ambush" size={size} />
  if (c.kind === 'dominance') return <Glyph name="dominance" size={size} />
  if (c.kind === 'favor') return <Glyph name="hit" size={size} />
  return <Glyph name="effect" size={size} />
}

export function cardTag(c: CardDef): { text: string; tone: string } | null {
  if (c.kind === 'ambush') return { text: 'Ambush', tone: 'red' }
  if (c.kind === 'dominance') return { text: 'Dominance', tone: 'gold' }
  if (c.kind === 'item' && c.vp) return { text: `+${c.vp} VP`, tone: 'gold' }
  if (c.kind === 'persistent') return { text: 'Effect', tone: 'teal' }
  if (c.kind === 'favor') return { text: 'Favor', tone: 'red' }
  return null
}

export function CostPips({ cost, size = 14 }: { cost: CardDef['cost']; size?: number }) {
  if (!cost.length) return null
  return (
    <span className="cost-pips" aria-label={`Cost: ${cost.join(', ')}`}>
      {cost.map((c, i) =>
        c === 'any' ? (
          <span key={i} className="pip-any" style={{ width: size, height: size }} />
        ) : (
          <SuitIcon key={i} suit={c} size={size} badge />
        ),
      )}
    </span>
  )
}

export interface RootCardProps {
  id: number
  size?: 'mini' | 'full'
  playable?: boolean
  selected?: boolean
  dim?: boolean
  note?: ReactNode
  onClick?: () => void
  hidden?: boolean
}

export function RootCard({ id, size = 'full', playable, selected, dim, note, onClick, hidden }: RootCardProps) {
  if (hidden)
    return (
      <div className={`rcard rcard-${size} rcard-back`} role="img" aria-label="Hidden card">
        <Glyph name="forest" size={size === 'mini' ? 26 : 40} />
      </div>
    )
  const c = card(id)
  const tag = cardTag(c)
  const cls = [
    'rcard',
    `rcard-${size}`,
    playable ? 'is-playable' : '',
    selected ? 'is-selected' : '',
    dim ? 'is-dim' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const body = (
    <>
      <span className="rcard-head" style={{ backgroundColor: SUIT_DARK[c.suit] }}>
        <SuitIcon suit={c.suit} size={size === 'mini' ? 14 : 18} badge />
        <span className="rcard-name">{c.name}</span>
        {size !== 'full' && c.subtitle && <span className="sr-only">: {c.subtitle}.</span>}
      </span>
      <span className="rcard-art">{cardArt(c, size === 'mini' ? 28 : 42)}</span>
      {size === 'full' && <span className="rcard-sub">{c.subtitle}</span>}
      <span className="rcard-foot">
        <CostPips cost={c.cost} size={size === 'mini' ? 12 : 15} />
        {tag && <span className={`tag tag-${tag.tone}`}>{tag.text}</span>}
      </span>
      {note && <span className="rcard-note">{note}</span>}
    </>
  )
  const label = `${c.name} (${c.suit})${c.subtitle ? ': ' + c.subtitle : ''}`
  if (onClick)
    return (
      // Named by its visible text (suit, name, cost, VP) plus the hidden subtitle on mini cards.
      <button type="button" className={cls} onClick={onClick} aria-pressed={selected} data-suit={c.suit}>
        {body}
      </button>
    )
  return (
    <div className={cls} aria-label={label} role="group" data-suit={c.suit}>
      {body}
    </div>
  )
}

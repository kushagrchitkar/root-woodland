/** Shared bot pacing for the family game, the tutorial and online rooms. */
import { useEffect, useRef } from 'react'

export const BOT_DELAY = 450
export const BOT_DELAY_FAST = 110

/** Play one automatic decision at a time so families can follow along. */
export function useAutoPlay(enabled: boolean, fast: boolean, key: unknown, step: () => void) {
  const stepRef = useRef(step)
  stepRef.current = step
  useEffect(() => {
    if (!enabled) return
    const t = window.setTimeout(() => stepRef.current(), fast ? BOT_DELAY_FAST : BOT_DELAY)
    return () => window.clearTimeout(t)
  }, [enabled, fast, key])
}

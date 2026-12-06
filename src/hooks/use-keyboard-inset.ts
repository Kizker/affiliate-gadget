import { useState, useEffect } from 'react'

export interface KeyboardInsetState {
  keyboardInset: number
  offsetTop: number
  visualHeight: number | null
  isKeyboardOpen: boolean
  isIos: boolean
  accessoryClearance: number
}

function detectIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

/**
 * Melacak keyboard virtual pada layar HP dengan VisualViewport API.
 * - keyboardInset: tinggi keyboard yang menutupi layout viewport (px)
 * - offsetTop: pergeseran visual viewport (iOS Safari/Chrome scroll saat fokus input)
 * - visualHeight: tinggi aktual area pandang di atas keyboard (px)
 * - isKeyboardOpen: true saat virtual keyboard aktif
 * - accessoryClearance: jarak aman ekstra di atas input accessory bar (iOS ⚙️/^v/⌨️ ~60px, Android ~16px)
 */
export function useKeyboardInset(enabled = true): KeyboardInsetState {
  const [state, setState] = useState<KeyboardInsetState>({
    keyboardInset: 0,
    offsetTop: 0,
    visualHeight: null,
    isKeyboardOpen: false,
    isIos: false,
    accessoryClearance: 0,
  })

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) {
      setState({
        keyboardInset: 0,
        offsetTop: 0,
        visualHeight: null,
        isKeyboardOpen: false,
        isIos: false,
        accessoryClearance: 0,
      })
      return
    }

    const vv = window.visualViewport
    const isIos = detectIosDevice()
    let rafId: number | null = null
    let focusTimers: number[] = []
    // Simpan baseline tinggi viewport saat keyboard tertutup untuk mendeteksi Android yang mengubah innerHeight
    let baselineHeight = Math.max(window.innerHeight, vv.height)

    const update = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        const activeEl =
          typeof document !== 'undefined' ? document.activeElement : null
        const isInputFocused = Boolean(
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.getAttribute('contenteditable') === 'true')
        )

        if (!isInputFocused && vv.height > baselineHeight) {
          baselineHeight = Math.max(window.innerHeight, vv.height)
        }

        // Penurunan tinggi visual viewport menandakan adanya virtual keyboard (hanya saat input aktif)
        const rawDelta = window.innerHeight - vv.height
        const baselineDelta = baselineHeight - vv.height
        const hasKeyboard = isInputFocused && rawDelta > 75
        const inset = hasKeyboard ? Math.round(rawDelta) : 0
        const isKeyboardActive =
          hasKeyboard ||
          (isInputFocused &&
            (baselineDelta > 75 || (isIos && vv.offsetTop > 0)))
        const visualHeight = isKeyboardActive ? Math.round(vv.height) : null
        const accessoryClearance = isKeyboardActive ? (isIos ? 60 : 16) : 0

        setState((prev) => {
          const nextOffsetTop = Math.max(0, Math.round(vv.offsetTop))
          if (
            prev.keyboardInset === inset &&
            prev.offsetTop === nextOffsetTop &&
            prev.visualHeight === visualHeight &&
            prev.isKeyboardOpen === isKeyboardActive &&
            prev.isIos === isIos &&
            prev.accessoryClearance === accessoryClearance
          ) {
            return prev
          }
          return {
            keyboardInset: inset,
            offsetTop: nextOffsetTop,
            visualHeight,
            isKeyboardOpen: isKeyboardActive,
            isIos,
            accessoryClearance,
          }
        })
      })
    }

    const handleFocusIn = () => {
      update()
      focusTimers.forEach((id) => window.clearTimeout(id))
      focusTimers = [
        window.setTimeout(update, 120),
        window.setTimeout(update, 300),
      ]
    }

    // Only listen to actual viewport changes (opening/closing keyboard) to avoid forced reflow on initial mount
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    window.addEventListener('focusin', handleFocusIn)

    const handleFocusOut = () => {
      focusTimers.forEach((id) => window.clearTimeout(id))
      focusTimers = []
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      }
      setTimeout(update, 50)
      setTimeout(update, 200)
    }
    window.addEventListener('focusout', handleFocusOut)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      focusTimers.forEach((id) => window.clearTimeout(id))
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      window.removeEventListener('focusin', handleFocusIn)
      window.removeEventListener('focusout', handleFocusOut)
    }
  }, [enabled])

  return state
}

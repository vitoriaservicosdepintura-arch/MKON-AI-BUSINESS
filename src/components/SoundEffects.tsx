import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { playClick, playNavigate, playToggle } from '@/lib/sfx'

/** Elementos que contam como "botão" para o som de clique. */
const CLICKABLE = 'button, a[href], [role="button"], [role="tab"], [role="menuitem"], summary, select, label[for]'
/** Interruptores têm o seu próprio som (ligar/desligar). */
const TOGGLES = '[role="switch"], input[type="checkbox"], input[type="radio"]'

/**
 * Efeitos sonoros globais, sem precisar de alterar cada botão:
 *  - clique em qualquer botão/link/separador → "tick"
 *  - mudança de página → "whoosh" de transição
 *  - caixas de seleção → som de ligar/desligar
 * Desligar/ligar: useUiPrefs().sound (o motor em lib/sfx respeita-o).
 * Para silenciar um elemento: data-sound="off".
 */
export function SoundEffects() {
  const { pathname } = useLocation()
  const firstRender = useRef(true)

  useEffect(() => {
    const isUsable = (el: Element) =>
      !(el as HTMLButtonElement).disabled &&
      el.getAttribute('aria-disabled') !== 'true' &&
      !el.closest('[data-sound="off"]')

    // Rato/toque: toca ao premir (resposta imediata)
    const onPointerDown = (e: PointerEvent) => {
      if (e.button > 0) return
      const el = (e.target as Element | null)?.closest?.(CLICKABLE)
      if (!el || el.matches(TOGGLES) || !isUsable(el)) return
      playClick()
    }
    // Teclado (Enter/Espaço num botão gera click com detail = 0)
    const onClick = (e: MouseEvent) => {
      if (e.detail !== 0) return
      const el = (e.target as Element | null)?.closest?.(CLICKABLE)
      if (!el || el.matches(TOGGLES) || !isUsable(el)) return
      playClick()
    }
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null
      if (!t || t.tagName !== 'INPUT' || (t.type !== 'checkbox' && t.type !== 'radio')) return
      if (t.closest('[data-sound="off"]')) return
      playToggle(t.checked)
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('click', onClick, true)
    document.addEventListener('change', onChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('change', onChange, true)
    }
  }, [])

  // Transição entre páginas
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    playNavigate()
  }, [pathname])

  return null
}

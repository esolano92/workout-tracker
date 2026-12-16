import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/** The app's name as index.html gives it; each page's title goes before it. */
const APP_TITLE = typeof document === 'undefined' ? '' : document.title

/** How far the page goes before the bar's actions fold, and back before they return. */
const FOLD_AFTER = 40
const FOLD_DOWN = 4
const UNFOLD_UP = 12
/** As long as the fold's transition: the bar changing height is not somebody scrolling. */
const SETTLE_MS = 300

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Whether the page's own header has scrolled out from under the bar. */
function usePinned(header: RefObject<HTMLElement | null>) {
  const [pinned, setPinned] = useState(false)
  useEffect(() => {
    const node = header.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting && entry.boundingClientRect.top < 0), {
      rootMargin: '-56px 0px 0px 0px',
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [header])
  return pinned
}

/**
 * Folds the bar's actions while the page scrolls down, and unfolds them on the way up, near the top,
 * and whenever focus is in them, so a keyboard never lands on a control that is not there.
 */
function useFold(enabled: boolean, bar: RefObject<HTMLElement | null>) {
  const [folded, setFolded] = useState(false)

  useEffect(() => {
    if (!enabled || reducedMotion()) return
    let last = window.scrollY
    let settledAt = 0
    let current = false
    const set = (value: boolean) => {
      if (current === value) return
      current = value
      settledAt = performance.now() + SETTLE_MS
      setFolded(value)
    }
    const onScroll = () => {
      const y = window.scrollY
      if (performance.now() >= settledAt) {
        const focused = bar.current?.contains(document.activeElement) ?? false
        if (y < FOLD_AFTER || focused) set(false)
        else if (y > last + FOLD_DOWN) set(true)
        else if (y < last - UNFOLD_UP) set(false)
      }
      last = y
    }
    const onFocus = () => set(false)
    const node = bar.current
    window.addEventListener('scroll', onScroll, { passive: true })
    node?.addEventListener('focusin', onFocus)
    return () => {
      window.removeEventListener('scroll', onScroll)
      node?.removeEventListener('focusin', onFocus)
      setFolded(false)
    }
  }, [enabled, bar])

  return enabled && folded
}

/** The bar's height as `--page-bar-height`, which the page's scroll padding keeps focused fields clear of. */
function useBarHeight(shown: boolean, bar: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = bar.current
    const root = document.documentElement
    if (!shown || !node || typeof ResizeObserver === 'undefined') {
      root.style.removeProperty('--page-bar-height')
      return
    }
    const observer = new ResizeObserver(() => root.style.setProperty('--page-bar-height', `${node.offsetHeight}px`))
    observer.observe(node)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--page-bar-height')
    }
  }, [shown, bar])
}

interface Props {
  title: string
  eyebrow?: ReactNode
  /** Under the title, a segmented control mostly. Kept in the bar too, folded away while the page goes down. */
  actions?: ReactNode
  /** Either side of the title in the bar, and above the eyebrow on the page: Back and a clock in a workout. */
  leading?: ReactNode
  trailing?: ReactNode
}

/**
 * A page's large title, and a frosted bar that floats in over the top of the page once it scrolls
 * away, with the title small and the page's controls still to hand. The bar lies over the page
 * rather than in it, so nothing under it moves as it comes and goes.
 */
export function PageHeader({ title, eyebrow, actions, leading, trailing }: Props) {
  const header = useRef<HTMLElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const pinned = usePinned(header)
  const folded = useFold(pinned && Boolean(actions), bar)
  useBarHeight(pinned, bar)

  useEffect(() => {
    const before = document.title
    document.title = APP_TITLE && APP_TITLE !== title ? `${title} · ${APP_TITLE}` : title
    return () => {
      document.title = before
    }
  }, [title])

  return (
    <>
      <header ref={header} className="page-head">
        {(leading || trailing) && (
          <div className="page-head-row">
            {leading}
            {trailing}
          </div>
        )}
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
      </header>
      {actions && <div className="page-actions">{actions}</div>}

      {/* On the body: the page's entrance animation would make it the bar's containing block. */}
      {createPortal(
        <div className={`page-bar${pinned ? ' is-shown' : ''}${folded ? ' is-folded' : ''}`} aria-hidden={!pinned} inert={!pinned}>
          <div ref={bar} className="page-bar-glass">
            <div className="page-bar-row">
              {leading}
              <span className="page-bar-title">{title}</span>
              {trailing}
            </div>
            {actions && <div className="page-bar-actions">{actions}</div>}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

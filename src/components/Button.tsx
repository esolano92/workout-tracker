import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  /** Returning a promise marks the button busy until it settles, and a second press does nothing meanwhile. */
  onClick?: (e: MouseEvent<HTMLButtonElement>) => unknown
  icon?: ReactNode
}

const isThenable = (v: unknown): v is PromiseLike<unknown> =>
  typeof (v as PromiseLike<unknown> | undefined)?.then === 'function'

/**
 * A `.btn` that shows a spinner while the work its press started is going. Busy and disabled are
 * announced with aria rather than the `disabled` attribute, so focus stays on the button.
 */
export function Button({ onClick, icon, children, disabled, className = 'btn', ...rest }: Props) {
  const going = useRef(false)
  const mounted = useRef(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (going.current || disabled) return
    const result = onClick?.(e)
    if (!isThenable(result)) return
    going.current = true
    setBusy(true)
    const done = () => {
      going.current = false
      if (mounted.current) setBusy(false)
    }
    result.then(done, done)
  }

  return (
    <button
      type="button"
      {...rest}
      className={className}
      aria-busy={busy || undefined}
      aria-disabled={disabled || busy || undefined}
      onClick={press}
    >
      {busy ? <span className="btn-spinner" aria-hidden="true" /> : icon}
      {children}
    </button>
  )
}

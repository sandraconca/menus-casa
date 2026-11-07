// Componentes visuales del rediseño premium (docs/diseno-premium.md).
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'

export function ScreenTitle({
  title,
  kicker,
  right,
  className = '',
}: {
  title: string
  kicker?: ReactNode
  right?: ReactNode
  className?: string
}) {
  return (
    <header className={`sticky top-0 z-20 flex items-end justify-between gap-3 bg-bg px-5 pt-[max(18px,env(safe-area-inset-top))] pb-2 ${className}`}>
      <div className="flex min-w-0 flex-col">
        {kicker && <span className="text-[13px] font-medium text-ink-soft">{kicker}</span>}
        <h1 className="m-0 font-display text-[31px] leading-[1.08] font-semibold tracking-[0.2px] text-red">{title}</h1>
      </div>
      {right && <div className="shrink-0 pb-1">{right}</div>}
    </header>
  )
}

export function Card({ className = '', children, ...rest }: ComponentProps<'div'>) {
  return (
    <div className={`rounded-[18px] bg-card shadow-[var(--shadow-card)] ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function GroupedList({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`overflow-hidden rounded-[16px] bg-card shadow-[var(--shadow-card)] ${className}`}>{children}</div>
}

export function GroupedRow({
  className = '',
  first = false,
  children,
  ...rest
}: ComponentProps<'div'> & { first?: boolean }) {
  return (
    <div className={`${first ? '' : 'border-t border-hairline'} ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function PillNotice({
  tone = 'warn',
  to,
  children,
  className = '',
}: {
  tone?: 'warn' | 'ok'
  to?: string
  children: ReactNode
  className?: string
}) {
  const styles =
    tone === 'ok'
      ? 'bg-blue-tint text-blue'
      : 'bg-yellow-tint text-yellow-ink'
  const dot = tone === 'ok' ? 'bg-blue' : 'bg-yellow'
  const inner = (
    <>
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-[13px] font-semibold">{children}</span>
    </>
  )
  const common = `mx-4 mt-2 flex min-h-10 items-center gap-2 rounded-full px-3.5 ${styles} ${className}`
  return to ? (
    <Link to={to} className={common}>
      {inner}
    </Link>
  ) : (
    <div className={common}>{inner}</div>
  )
}

const buttonBase = 'inline-flex h-11 items-center justify-center rounded-full px-5 text-[14.5px] font-semibold disabled:opacity-50'

export function PrimaryButton({ className = '', ...rest }: ComponentProps<'button'>) {
  return <button {...rest} className={`${buttonBase} bg-red text-white ${className}`} />
}

export function SecondaryButton({ className = '', ...rest }: ComponentProps<'button'>) {
  return <button {...rest} className={`${buttonBase} border border-[#E2D8CA] bg-card text-ink ${className}`} />
}

export function RoundCheck({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean
  onChange: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="flex h-11 w-9 shrink-0 items-center justify-center disabled:opacity-40"
    >
      <span
        className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${
          checked ? 'bg-blue text-white' : 'border-[1.5px] border-[#CFC5B8] bg-transparent'
        }`}
      >
        {checked && (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </button>
  )
}

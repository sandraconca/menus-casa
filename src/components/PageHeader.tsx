import { Link } from 'react-router'
import { ChevronLeftIcon } from './icons'

type Props = { title: string; backTo?: string; backLabel?: string; kicker?: string }

// Cabecera de las pantallas: título Fredoka rojo, con flecha de volver en las que no tienen barra inferior.
export default function PageHeader({ title, backTo, backLabel = 'Volver', kicker }: Props) {
  const titleBlock = (
    <div className="flex min-w-0 flex-col">
      {kicker && <span className="text-[13px] font-medium text-ink-soft">{kicker}</span>}
      <h1 className="m-0 font-display text-[31px] leading-[1.08] font-semibold tracking-[0.2px] text-red">{title}</h1>
    </div>
  )
  if (!backTo) {
    return <header className="px-5 pt-[max(28px,env(safe-area-inset-top))] pb-2">{titleBlock}</header>
  }
  return (
    <header className="flex items-center gap-2 px-3 pt-[max(20px,env(safe-area-inset-top))] pb-2">
      <Link
        to={backTo}
        aria-label={backLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft"
      >
        <ChevronLeftIcon size={22} />
      </Link>
      {titleBlock}
    </header>
  )
}

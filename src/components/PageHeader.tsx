import { Link } from 'react-router'
import { ChevronLeftIcon } from './icons'

type Props = { title: string; backTo?: string; backLabel?: string; kicker?: string }

// Cabecera de las pantallas: nota a mano y título Fredoka tomate, con flecha de volver si no hay barra inferior.
export default function PageHeader({ title, backTo, backLabel = 'Volver', kicker }: Props) {
  const titleBlock = (
    <div className="flex min-w-0 flex-col">
      {kicker && <span className="font-hand text-[22px] leading-[1.05] font-semibold text-pencil">{kicker}</span>}
      <h1 className="m-0 font-display text-[34px] leading-[1.15] font-semibold text-tomato">{title}</h1>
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
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-note text-ink shadow-soft"
      >
        <ChevronLeftIcon size={22} />
      </Link>
      {titleBlock}
    </header>
  )
}

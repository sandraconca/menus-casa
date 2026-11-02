import { Link } from 'react-router'
import { ChevronLeftIcon } from './icons'

type Props = { title: string; backTo?: string; backLabel?: string }

// Cabecera de las pantallas: título, con flecha de volver en las que no tienen barra inferior.
export default function PageHeader({ title, backTo, backLabel = 'Volver' }: Props) {
  if (!backTo) {
    return (
      <header className="px-4 pt-5 pb-3">
        <h1 className="m-0 text-2xl font-bold tracking-[-0.3px]">{title}</h1>
      </header>
    )
  }
  return (
    <header className="flex items-center gap-1 px-4 pt-5 pb-2">
      <Link
        to={backTo}
        aria-label={backLabel}
        className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft"
      >
        <ChevronLeftIcon size={22} />
      </Link>
      <h1 className="m-0 text-xl font-bold tracking-[-0.3px]">{title}</h1>
    </header>
  )
}

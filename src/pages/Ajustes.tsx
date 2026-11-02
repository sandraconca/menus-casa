import PageHeader from '../components/PageHeader'
import Placeholder from '../components/Placeholder'
import { signOut, useAuth } from '../lib/auth'

export default function Ajustes() {
  const { session } = useAuth()
  return (
    <main className="flex flex-1 flex-col">
      <PageHeader title="Ajustes" backTo="/" backLabel="Volver al inicio" />
      <Placeholder phase="2" />
      <div className="mt-6 flex flex-col gap-2 px-4">
        <span className="text-[13px] text-ink-soft">Has entrado como {session?.user.email}</span>
        <button
          type="button"
          onClick={() => void signOut()}
          className="h-11 self-start rounded-xl border border-[#DDE1E7] bg-surface px-4 text-sm font-semibold"
        >
          Cerrar sesión
        </button>
      </div>
    </main>
  )
}

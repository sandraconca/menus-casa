import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export default function Login() {
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) {
      setError(
        error.message.includes('Invalid login credentials')
          ? 'Email o contraseña incorrectos.'
          : `No se ha podido entrar: ${error.message}`,
      )
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-bg-home px-4 pt-[max(40px,env(safe-area-inset-top))] pb-8">
      <h1 className="m-0 font-display text-[40px] leading-[1.1] font-semibold tracking-[-0.3px] text-forest">
        Menú para dos
      </h1>
      <img
        src="/img/hipopotamos.jpg"
        alt="Dos hipopótamos cocineros con gorro de chef"
        width={160}
        height={159}
        className="mt-4 block h-[159px] w-[160px] rounded-3xl object-cover"
      />

      <form onSubmit={submit} className="mt-6 flex w-full max-w-sm flex-col gap-4 rounded-[22px] bg-surface p-5">
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-[13px] font-semibold text-[#3E4757]">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 rounded-[14px] border border-[#DDE1E7] px-3.5 text-base outline-none focus:border-[1.5px] focus:border-accent"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-[13px] font-semibold text-[#3E4757]">
            Contraseña
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 rounded-[14px] border border-[#DDE1E7] px-3.5 text-base outline-none focus:border-[1.5px] focus:border-accent"
          />
        </div>
        {error && (
          <p role="alert" className="m-0 text-sm font-medium text-[#B23A22]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-[54px] rounded-2xl bg-accent text-base font-bold text-white disabled:opacity-60"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}

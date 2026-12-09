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
    <div className="flex min-h-dvh flex-col items-center px-4 pt-[max(56px,env(safe-area-inset-top))] pb-8">
      <img src="/img/logo-gordis.png" alt="Gordi's" className="block h-auto w-[300px] max-w-full object-contain" />
      <span className="mt-2 text-[13px] font-semibold text-ink-soft">Menú semanal para dos</span>

      <form onSubmit={submit} className="mt-8 flex w-full max-w-sm flex-col gap-4 rounded-note bg-note p-5 shadow-note-lg">
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-[13px] font-semibold text-chip-ink">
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
            className="h-12 rounded-[14px] border border-chip-line px-3.5 text-base outline-none focus:border-[1.5px] focus:border-tomato"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-[13px] font-semibold text-chip-ink">
            Contraseña
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 rounded-[14px] border border-chip-line px-3.5 text-base outline-none focus:border-[1.5px] focus:border-tomato"
          />
        </div>
        {error && (
          <p role="alert" className="m-0 text-sm font-semibold text-tomato-ink">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-11 rounded-full bg-tomato shadow-tomato text-[14.5px] font-extrabold text-white disabled:opacity-60"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}

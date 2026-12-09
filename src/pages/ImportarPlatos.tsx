// Importar platos desde un CSV (docs/especificacion.md, sección 5).
import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import PageHeader from '../components/PageHeader'
import { InfoButton, primaryButtonClass, secondaryButtonClass } from '../components/Cuaderno'
import { UploadIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { validateDishCsv, type CsvResult } from '../lib/csv'
import { importDishes, listDishes, planImport } from '../lib/dishes'

type Preview = CsvResult & { fileName: string; inserts: number; updates: number }

export default function ImportarPlatos() {
  const householdId = useHouseholdId()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [done, setDone] = useState<{ inserted: number; updated: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir el mismo archivo
    if (!file) return
    setDone(null)
    setError(null)
    try {
      const result = validateDishCsv(await file.text())
      const { toInsert, toUpdate } = planImport(
        await listDishes(householdId),
        result.rows.map((r) => r.dish),
        !result.hasRole,
      )
      setPreview({ ...result, fileName: file.name, inserts: toInsert.length, updates: toUpdate.length })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function run() {
    if (!preview) return
    setBusy(true)
    setError(null)
    try {
      setDone(await importDishes(householdId, preview.rows.map((r) => r.dish), !preview.hasRole))
      setPreview(null)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  const valid = preview?.rows.length ?? 0
  const invalid = preview?.errors.length ?? 0

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="Importar platos" backTo="/platos" backLabel="Volver a platos" />

      <div className="flex flex-col gap-4 px-4">
        <div className="flex items-center justify-between">
          <h2 className="m-0 pl-1 font-display text-[20px] font-semibold">Archivo CSV</h2>
          <InfoButton label="Qué archivo vale" title="Archivo CSV">
            Elige un archivo CSV con la cabecera de la plantilla (separado por punto y coma o por comas). Los platos que ya existan con el mismo nombre se actualizan; los demás se añaden.
          </InfoButton>
        </div>

        <label className={`${secondaryButtonClass} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-tomato`}>
          <UploadIcon size={18} />
          {preview ? 'Elegir otro archivo' : 'Elegir archivo CSV'}
          <input type="file" accept=".csv,text/csv" onChange={(e) => void pick(e)} className="sr-only" />
        </label>

        {preview && (
          <section className="flex flex-col gap-3 rounded-note bg-note p-4 shadow-note">
            <h2 className="m-0 font-display text-[18px] font-semibold break-all">{preview.fileName}</h2>
            <p className="m-0 text-[14px] font-semibold text-ink-soft">
              {valid} {valid === 1 ? 'fila válida' : 'filas válidas'} ({preview.inserts}{' '}
              {preview.inserts === 1 ? 'nuevo' : 'nuevos'}, {preview.updates}{' '}
              {preview.updates === 1 ? 'se actualiza' : 'se actualizan'})
              {invalid > 0 && ` · ${invalid} con errores`}
            </p>

            {invalid > 0 && (
              <ul className="m-0 flex max-h-72 list-none flex-col gap-1.5 overflow-y-auto rounded-[14px] bg-tomato-tint p-3 text-[13.5px] font-semibold text-tomato-ink">
                {preview.errors.map((e) => (
                  <li key={e.line}>
                    <strong>Fila {e.line}:</strong> {e.messages.join('; ')}.
                  </li>
                ))}
              </ul>
            )}

            {valid > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run()}
                className={`${primaryButtonClass} disabled:opacity-60`}
              >
                {busy
                  ? 'Importando…'
                  : invalid > 0
                    ? `Importar solo las ${valid} válidas`
                    : `Importar ${valid} ${valid === 1 ? 'plato' : 'platos'}`}
              </button>
            )}
            {invalid > 0 && (
              <p className="m-0 text-[12.5px] font-semibold text-ink-soft">
                O corrige el archivo y vuelve a elegirlo para importarlo entero.
              </p>
            )}
          </section>
        )}

        {error && (
          <p role="alert" className="m-0 rounded-[14px] bg-tomato-tint px-3.5 py-3 text-[14px] font-bold text-tomato-ink">
            {error}
          </p>
        )}

        {done && (
          <section className="flex flex-col items-start gap-3 rounded-note bg-wash-legumbre p-4 text-tag-legumbre-ink">
            <p className="m-0 text-[15px] font-semibold">
              Hecho: {done.inserted} {done.inserted === 1 ? 'plato nuevo' : 'platos nuevos'} y {done.updated}{' '}
              {done.updated === 1 ? 'actualizado' : 'actualizados'}.
            </p>
            <Link to="/platos" className={secondaryButtonClass}>
              Ver platos
            </Link>
          </section>
        )}
      </div>
    </main>
  )
}

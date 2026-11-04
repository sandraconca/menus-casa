// Importar los ingredientes de los platos desde datos/recetas.csv (paso A de la lista de la compra).
import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import PageHeader from '../components/PageHeader'
import { UploadIcon } from '../components/icons'
import { useHouseholdId } from '../lib/auth'
import { listDishes } from '../lib/dishes'
import { importRecipes, listIngredients } from '../lib/ingredients'
import { planRecipeImport, validateRecipeCsv, type RecipeError, type RecipeImportPlan } from '../lib/recipes'

type Preview = { fileName: string; plan: RecipeImportPlan; errors: RecipeError[] }
type Done = { rows: number; dishes: number; created: number; errors: RecipeError[]; reviewed: string[] }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Errors({ errors }: { errors: RecipeError[] }) {
  return (
    <ul className="m-0 flex max-h-72 list-none flex-col gap-1.5 overflow-y-auto rounded-[12px] bg-[#F8E1E1] p-3 text-[13px] text-[#A3132A]">
      {errors.map((e) => (
        <li key={e.line}>
          <strong>Fila {e.line}:</strong> {e.messages.join('; ')}.
        </li>
      ))}
    </ul>
  )
}

export default function ImportarRecetas() {
  const householdId = useHouseholdId()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // permite volver a elegir el mismo archivo
    if (!file) return
    setDone(null)
    setError(null)
    try {
      const [dishes, ingredients] = await Promise.all([listDishes(householdId), listIngredients(householdId)])
      const { rows, errors } = validateRecipeCsv(await file.text(), dishes)
      const plan = planRecipeImport(rows, ingredients, new Map(dishes.map((d) => [d.id, d.ingredients_status])))
      setPreview({ fileName: file.name, plan, errors })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function run() {
    if (!preview) return
    setBusy(true)
    setError(null)
    try {
      const { plan, errors } = preview
      await importRecipes(householdId, plan)
      setDone({ rows: plan.rows.length, dishes: plan.dishIds.length, created: plan.newIngredients.length, errors, reviewed: plan.reviewed })
      setPreview(null)
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  const plan = preview?.plan
  const invalid = preview?.errors.length ?? 0

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="Importar recetas" backTo="/ajustes" backLabel="Volver a ajustes" />

      <div className="flex flex-col gap-4 px-4">
        <p className="m-0 text-sm leading-relaxed text-ink-muted">
          Elige el CSV de recetas (plato;ingrediente;cantidad;unidad;seccion;basico;nota). Los ingredientes que no
          existan se crean. En los platos con ingredientes pendientes se sustituyen por los del archivo; los platos ya
          revisados no se tocan. Todo queda como pendiente de revisar.
        </p>

        <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#E2D8CA] bg-surface text-[15px] font-semibold">
          <UploadIcon size={18} />
          {preview ? 'Elegir otro archivo' : 'Elegir archivo CSV'}
          <input type="file" accept=".csv,text/csv" onChange={(e) => void pick(e)} className="sr-only" />
        </label>

        {preview && plan && (
          <section className="flex flex-col gap-3 rounded-[18px] bg-surface p-4">
            <h2 className="m-0 text-[15px] font-bold">{preview.fileName}</h2>
            <p className="m-0 text-sm leading-[1.5] text-ink-muted">
              {plural(plan.rows.length, 'fila', 'filas')} de {plural(plan.dishIds.length, 'plato', 'platos')} ·{' '}
              {plural(plan.newIngredients.length, 'ingrediente nuevo', 'ingredientes nuevos')}
              {invalid > 0 && ` · ${plural(invalid, 'fila', 'filas')} con errores`}
            </p>
            {plan.reviewed.length > 0 && (
              <p className="m-0 text-[13px] text-ink-soft">
                No se tocan ({plural(plan.reviewed.length, 'plato revisado', 'platos revisados')}): {plan.reviewed.join(', ')}.
              </p>
            )}
            {invalid > 0 && <Errors errors={preview.errors} />}
            {plan.rows.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run()}
                className="h-[54px] rounded-2xl bg-accent text-base font-bold text-white disabled:opacity-60"
              >
                {busy ? 'Importando…' : invalid > 0 ? `Importar solo las ${plan.rows.length} válidas` : `Importar ${plan.rows.length} filas`}
              </button>
            )}
          </section>
        )}

        {error && (
          <p role="alert" className="m-0 text-sm font-medium text-[#A3132A]">
            {error}
          </p>
        )}

        {done && (
          <section className="flex flex-col items-start gap-3 rounded-[18px] bg-tag-legumbre p-4 text-tag-legumbre-ink">
            <p className="m-0 text-[15px] font-semibold leading-[1.45]">
              Hecho: {plural(done.rows, 'fila importada', 'filas importadas')} en {plural(done.dishes, 'plato', 'platos')},{' '}
              {plural(done.created, 'ingrediente creado', 'ingredientes creados')} y{' '}
              {plural(done.errors.length, 'fila con error', 'filas con error')}.
            </p>
            {done.reviewed.length > 0 && (
              <p className="m-0 text-[13px]">Sin tocar por estar revisados: {done.reviewed.join(', ')}.</p>
            )}
            {done.errors.length > 0 && <Errors errors={done.errors} />}
            <Link to="/platos?pendientes=1" className="flex h-11 items-center rounded-xl bg-surface px-4 text-sm font-semibold text-ink">
              Ver platos pendientes
            </Link>
          </section>
        )}
      </div>
    </main>
  )
}

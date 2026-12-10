// Piezas visibles de la demo: el aviso fijo de arriba y la nota que sale al tocar una función que en la
// app real necesita una conexión externa (IA o cuenta de Mercadona).
import { useEffect, useState } from 'react'
import { NoteDialog } from '../components/Cuaderno'
import { DEMO_REPO } from './flag'

export type DemoFeature = 'ia' | 'importar' | 'mercadona'

const NOTES: Record<DemoFeature, { title: string; connection: string; text: string }> = {
  ia: {
    title: 'Ideas y recetas con IA',
    connection: 'conectando un proveedor de IA',
    text: 'En la app real propone platos nuevos según vuestros gustos y completa los ingredientes y los pasos de una receta.',
  },
  importar: {
    title: 'Importar receta',
    connection: 'conectando un proveedor de IA',
    text: 'En la app real lee la receta de una web o de un vídeo de TikTok y la guarda como plato con sus ingredientes.',
  },
  mercadona: {
    title: 'Enviar a Mercadona',
    connection: 'conectando una cuenta de Mercadona',
    text: 'En la app real manda los productos pendientes al carrito de la tienda online, con vista previa y confirmación. «Copiar lista» sí funciona aquí.',
  },
}

let show: ((feature: DemoFeature) => void) | null = null

/** Abre la nota de «disponible en la app real» para esa función. */
export function showDemoNote(feature: DemoFeature) {
  show?.(feature)
}

/** Mensaje de error si algo intenta llamar igualmente al servidor (segunda barrera). */
export function demoUnavailable(feature: DemoFeature): Error {
  return new Error(`Demo: disponible ${NOTES[feature].connection}.`)
}

export function DemoNoteHost() {
  const [feature, setFeature] = useState<DemoFeature | null>(null)
  useEffect(() => {
    show = setFeature
    return () => {
      show = null
    }
  }, [])
  if (!feature) return null
  const note = NOTES[feature]
  return (
    <NoteDialog title={note.title} onClose={() => setFeature(null)}>
      <p className="m-0 font-extrabold text-tomato">Demo: disponible {note.connection}.</p>
      <p className="mt-2 mb-0">{note.text}</p>
    </NoteDialog>
  )
}

export function DemoBanner() {
  return (
    <div className="bg-notice px-4 py-1.5 text-center text-[12.5px] leading-snug font-bold text-notice-ink">
      Demo · Datos de ejemplo · Los cambios se guardan solo en este navegador ·{' '}
      <a href={DEMO_REPO} target="_blank" rel="noreferrer" className="underline underline-offset-2">
        Código en GitHub
      </a>
    </div>
  )
}

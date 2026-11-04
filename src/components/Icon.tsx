// Iconos «tinta y acuarela» (src/assets/icons/README.md), pintados en línea para que funcionen
// currentColor (trazo), --wash (mancha) y --accent (detalles de color).
import type { CSSProperties } from 'react'

const sources = import.meta.glob<string>('../assets/icons/*.svg', { query: '?raw', import: 'default', eager: true })

export const ICON_NAMES = [
  'inicio', 'semana', 'compra', 'equilibrio', 'platos', 'historial', 'nuevo', 'ajustes', 'sugerencia',
  'pescado', 'carne', 'ave', 'embutido', 'huevo', 'legumbre', 'verdura', 'queso', 'otro',
] as const
export type IconName = (typeof ICON_NAMES)[number]

// Los var() se pasan de atributo a style: en atributos de presentación no todos los navegadores los aceptan.
// Fuera los <metadata>: algunos SVG traen un certificado enorme que acabaría en el texto de los enlaces.
const toStyle = (svg: string) =>
  svg.replace(/<metadata>[\s\S]*?<\/metadata>/g, '').replace(/fill="(var\([^"]+\))"/g, 'style="fill:$1"')

const markup = new Map<string, string>(
  Object.entries(sources).map(([path, svg]) => [path.replace(/^.*\/(.+)\.svg$/, '$1'), toStyle(svg)]),
)

type Props = {
  name: IconName
  size?: number
  /** Mancha de acuarela detrás del dibujo. */
  wash?: boolean
  /** Color de la mancha; si no se indica, se usa el de cada SVG. */
  washColor?: string
  className?: string
  /** Texto alternativo; sin él, el icono es decorativo. */
  title?: string
}

export default function Icon({ name, size = 24, wash = true, washColor, className, title }: Props) {
  return (
    <span
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-wash={wash}
      className={`icon inline-block shrink-0 ${className ?? ''}`}
      style={{ width: size, height: size, ...(washColor ? { '--wash': washColor } : {}) } as CSSProperties}
      dangerouslySetInnerHTML={{ __html: markup.get(name) ?? '' }}
    />
  )
}

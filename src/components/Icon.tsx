// Iconos «tinta y acuarela» del cuaderno (docs/mockup/cuaderno/Icono.dc.html): dibujo de tinta en
// currentColor y, detrás, una mancha de acuarela con bordes irregulares (feTurbulence + feDisplacementMap),
// dos capas superpuestas en multiply, desplazadas respecto al trazo y con un giro distinto por icono.
import { useId, type CSSProperties } from 'react'
import { ICON_DRAWINGS } from './iconDrawings'

export const ICON_NAMES = [
  'inicio', 'semana', 'compra', 'equilibrio', 'platos', 'historial', 'nuevo', 'ajustes', 'sugerencia',
  'pescado', 'carne', 'ave', 'embutido', 'huevo', 'legumbre', 'verdura', 'queso', 'otro', 'postre',
] as const
export type IconName = (typeof ICON_NAMES)[number]

// Orden del mockup: de él salen la semilla del ruido y el giro de cada mancha.
const MOCKUP_ORDER = [
  'inicio', 'semana', 'equilibrio', 'platos', 'historial', 'ajustes', 'sugerencia', 'compra',
  'pescado', 'carne', 'ave', 'huevo', 'legumbre', 'verdura', 'embutido', 'queso', 'otro', 'nuevo', 'postre',
]
const BLOB = 'M12.5 4.2C17.6 3.8 21 7.6 20.4 12.6 19.8 17.4 16.2 20.6 11.6 20.2 6.8 19.8 3.6 16.4 4 11.8 4.4 7.4 7.8 4.6 12.5 4.2Z'

// En atributos de presentación no todos los navegadores aceptan var(): se pasan a style.
const drawings = Object.fromEntries(
  Object.entries(ICON_DRAWINGS).map(([k, svg]) => [
    k,
    svg.replace(/(fill|stroke)="(var\([^"]+\))"/g, 'style="$1:$2"'),
  ]),
) as Record<IconName, string>

type Props = {
  name: IconName
  size?: number
  /** Mancha de acuarela detrás del dibujo. */
  wash?: boolean
  /** Color de la mancha (un token, p. ej. var(--color-wash-carne)); por defecto, el de cada icono. */
  washColor?: string
  className?: string
  /** Texto alternativo; sin él, el icono es decorativo. */
  title?: string
}

export default function Icon({ name, size = 24, wash = true, washColor, className, title }: Props) {
  const filterId = `acuarela-${useId().replace(/:/g, '')}`
  const idx = Math.max(0, MOCKUP_ORDER.indexOf(name))
  const color = washColor ?? `var(--color-wash-${name})`
  return (
    <span
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`relative inline-block shrink-0 ${className ?? ''}`}
      style={{ width: size, height: size } as CSSProperties}
    >
      {wash && (
        <svg viewBox="0 0 24 24" fill="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <filter id={filterId} x="-25%" y="-25%" width="150%" height="150%">
              <feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves={2} seed={3 + idx * 7} result="ruido" />
              <feDisplacementMap in="SourceGraphic" in2="ruido" scale={2.6} xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
          <g filter={`url(#${filterId})`} transform={`rotate(${(idx * 47) % 360} 12 12)`}>
            <path d={BLOB} style={{ fill: color }} opacity={0.95} transform="translate(1.6 1.3)" />
            <path
              d={BLOB}
              style={{ fill: color, mixBlendMode: 'multiply' }}
              opacity={0.6}
              transform="translate(3.2 2.2) scale(0.78)"
            />
          </g>
        </svg>
      )}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="relative block h-full w-full"
        dangerouslySetInnerHTML={{ __html: drawings[name] }}
      />
    </span>
  )
}

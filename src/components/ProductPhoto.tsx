// Foto de un producto del catálogo: hueco cuadrado fijo (la lista no salta al cargar), sin recortar
// el envase, carga diferida y un icono si no hay foto o no llega (sin red, enlace roto).
import { useState } from 'react'
import { photoUrl } from '../mercadona/adapter'
import Icon from './Icon'

type Props = { url: string | null; alt: string; size: number; eager?: boolean }

export default function ProductPhoto({ url, ...rest }: Props) {
  // Solo fotos HTTPS del servidor de Mercadona; cualquier otra cosa se trata como «sin foto».
  const safe = photoUrl(url)
  return <Frame key={safe ?? 'sin-foto'} url={safe} {...rest} />
}

function Frame({ url, alt, size, eager }: Omit<Props, 'url'> & { url: string | null }) {
  const [state, setState] = useState<'loading' | 'ok' | 'error'>(url ? 'loading' : 'error')
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-[14px] border-[1.5px] border-rule bg-white"
      style={{ width: size, height: size }}
    >
      {url && state !== 'error' && (
        <img
          src={url}
          alt={alt}
          // CORS: así el service worker puede guardar la foto para verla sin red (vite.config.ts).
          crossOrigin="anonymous"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          width={size}
          height={size}
          onLoad={() => setState('ok')}
          onError={() => setState('error')}
          className={`h-full w-full object-contain transition-opacity duration-150 ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {state === 'loading' && <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-rail" />}
      {state === 'error' && (
        <span role="img" aria-label={`${alt} (sin foto)`} className="flex items-center justify-center text-ink-soft">
          <Icon name="compra" size={Math.round(size * 0.5)} wash={false} />
        </span>
      )}
    </span>
  )
}

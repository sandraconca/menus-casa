import { CATEGORY_CLASS, CATEGORY_LABEL, dishCategory, type Protein } from '../lib/catalog'
import Icon from './Icon'

type Props = { protein: Protein; vegLevel: number; small?: boolean }

// Etiqueta de color de la categoría de un plato, con su icono (20 px, sin mancha) en la tinta de la etiqueta.
export default function CategoryTag({ protein, vegLevel, small = false }: Props) {
  const cat = dishCategory(protein, vegLevel)
  return (
    <span
      className={`inline-flex h-[22px] shrink-0 items-center gap-0.5 rounded-full pl-1 font-semibold ${
        small ? 'pr-2 text-[11.5px]' : 'pr-2.5 text-xs'
      } ${CATEGORY_CLASS[cat]}`}
    >
      <Icon name={cat} size={20} wash={false} />
      {CATEGORY_LABEL[cat]}
    </span>
  )
}

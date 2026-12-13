import { CATEGORY_CLASS, CATEGORY_LABEL, dishCategory, type DishRole, type Protein } from '../lib/catalog'
import Icon from './Icon'

type Props = { protein: Protein; vegLevel: number; role?: DishRole; small?: boolean }

// Etiqueta de color de la categoría de un plato, con su icono (20 px, sin mancha) en la tinta de la etiqueta.
export default function CategoryTag({ protein, vegLevel, role, small = false }: Props) {
  const cat = dishCategory(protein, vegLevel, role)
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full pl-1 text-[12.5px] font-bold ${
        small ? 'pr-2' : 'pr-2.5'
      } ${CATEGORY_CLASS[cat]}`}
    >
      <Icon name={cat} size={20} wash={false} />
      {CATEGORY_LABEL[cat]}
    </span>
  )
}

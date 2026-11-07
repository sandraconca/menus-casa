// Ayudas para artículos añadidos a mano con producto del catálogo (D5).
// No crean ingredientes ni platos: solo deciden la sección de la lista.
import type { Section } from '../lib/recipes'

/** Sección de la lista a partir de la categoría del catálogo. */
export function sectionForCategory(category: string | null): Section {
  const c = (category ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (c.startsWith('fruta y verdura')) return 'Fruta y verdura'
  if (c.startsWith('carne') || c.startsWith('marisco y pescado')) return 'Carne y pescado'
  if (c.startsWith('charcuteria') || c.startsWith('huevos, leche')) return 'Refrigerados'
  if (c.startsWith('congelados')) return 'Congelados'
  if (/^(arroz|conservas|aceite|panaderia|cereales|azucar|bodega|aperitivos)/.test(c)) return 'Despensa'
  return 'Otros'
}



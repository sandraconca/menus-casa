import PageHeader from '../components/PageHeader'
import Placeholder from '../components/Placeholder'

export default function NuevoPlato() {
  return (
    <main className="flex-1">
      <PageHeader title="Nuevo plato" backTo="/platos" backLabel="Volver a platos" />
      <Placeholder phase="1b" />
    </main>
  )
}

import PageHeader from '../components/PageHeader'
import Placeholder from '../components/Placeholder'

export default function Equilibrio() {
  return (
    <main className="flex-1">
      <PageHeader title="Equilibrio" backTo="/semana" backLabel="Volver a la semana" />
      <Placeholder phase="1d" />
    </main>
  )
}

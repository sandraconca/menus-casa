import { Navigate, Route, Routes } from 'react-router'
import PlainLayout from './components/PlainLayout'
import TabLayout from './components/TabLayout'
import Ajustes from './pages/Ajustes'
import Equilibrio from './pages/Equilibrio'
import Historial from './pages/Historial'
import Inicio from './pages/Inicio'
import NuevoPlato from './pages/NuevoPlato'
import Platos from './pages/Platos'
import Semana from './pages/Semana'

export default function App() {
  return (
    <Routes>
      <Route element={<TabLayout />}>
        <Route index element={<Inicio />} />
        <Route path="semana" element={<Semana />} />
        <Route path="platos" element={<Platos />} />
        <Route path="historial" element={<Historial />} />
      </Route>
      <Route element={<PlainLayout />}>
        <Route path="platos/nuevo" element={<NuevoPlato />} />
        <Route path="equilibrio" element={<Equilibrio />} />
        <Route path="ajustes" element={<Ajustes />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

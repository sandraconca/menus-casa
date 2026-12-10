import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import PlainLayout from './components/PlainLayout'
import RequireAuth, { Notice } from './components/RequireAuth'
import TabLayout from './components/TabLayout'
import { DemoBanner, DemoNoteHost } from './demo/DemoUi'
import { IS_DEMO } from './demo/flag'
import { AuthProvider } from './lib/auth'
import { supabaseConfigured } from './lib/supabase'
import Ajustes from './pages/Ajustes'
import EditarPlato from './pages/EditarPlato'
import Compra from './pages/Compra'
import Equilibrio from './pages/Equilibrio'
import FichaPlato from './pages/FichaPlato'
import GustosIA from './pages/GustosIA'
import Historial from './pages/Historial'
import Ideas from './pages/Ideas'
import ImportarReceta from './pages/ImportarReceta'
import ImportarPlatos from './pages/ImportarPlatos'
import ImportarRecetas from './pages/ImportarRecetas'
import Inicio from './pages/Inicio'
import Login from './pages/Login'
import PlatoForm from './pages/PlatoForm'
import Platos from './pages/Platos'
import Semana from './pages/Semana'
import SemanaPasada from './pages/SemanaPasada'

// Muestra del catálogo (paso C1): solo con npm run dev; en el build esta rama desaparece.
const MuestraCatalogo = import.meta.env.DEV ? lazy(() => import('./pages/dev/MuestraCatalogo')) : null
const ExportarCompra = import.meta.env.DEV ? lazy(() => import('./pages/dev/ExportarCompra')) : null

export default function App() {
  if (!supabaseConfigured) {
    return (
      <Notice title="Falta configurar Supabase">
        No se encuentran VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. En local van en el archivo .env.local; en
        Vercel, en Settings → Environment Variables.
      </Notice>
    )
  }
  return (
    <AuthProvider>
      {IS_DEMO && <DemoBanner />}
      {IS_DEMO && <DemoNoteHost />}
      <Routes>
        <Route path="login" element={<Login />} />
        {MuestraCatalogo && (
          <Route path="dev/muestra" element={<Suspense fallback={null}><MuestraCatalogo /></Suspense>} />
        )}
        <Route element={<RequireAuth />}>
          {ExportarCompra && (
            <Route path="dev/exportar" element={<Suspense fallback={null}><ExportarCompra /></Suspense>} />
          )}
          <Route element={<TabLayout />}>
            <Route index element={<Inicio />} />
            <Route path="semana" element={<Semana />} />
            <Route path="compra" element={<Compra />} />
            <Route path="platos" element={<Platos />} />
          </Route>
          <Route element={<PlainLayout />}>
            <Route path="platos/nuevo" element={<PlatoForm />} />
            <Route path="platos/importar" element={<ImportarPlatos />} />
            <Route path="platos/ideas" element={<Ideas />} />
            <Route path="platos/importar-receta" element={<ImportarReceta />} />
            <Route path="platos/:id" element={<FichaPlato />} />
            <Route path="platos/:id/editar" element={<EditarPlato />} />
            <Route path="platos/:id/clasificacion" element={<PlatoForm />} />
            <Route path="historial" element={<Historial />} />
            <Route path="historial/:week" element={<SemanaPasada />} />
            <Route path="equilibrio" element={<Equilibrio />} />
            <Route path="ajustes" element={<Ajustes />} />
            <Route path="ajustes/importar-recetas" element={<ImportarRecetas />} />
            <Route path="ajustes/gustos-ia" element={<GustosIA />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}

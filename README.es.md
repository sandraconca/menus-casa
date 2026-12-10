<div align="center">

<a href="https://menu-para-dos-demo.vercel.app"><img src="public/img/logo-gordis.png" alt="Logo de Gordi's: un ratón cocinero sobre un cartel rojo" width="260"></a>

# Menú para dos

**App web instalable para planificar las comidas y cenas de la semana en casa —para una persona, una pareja o toda la familia—, hacer la lista de la compra y mandarla al carrito de Mercadona.**

[**Probar la demo →**](https://menu-para-dos-demo.vercel.app) · [English](README.md)

<a href="https://menu-para-dos-demo.vercel.app"><img src="docs/media/inicio-movil.jpg" alt="Pantalla de Inicio en el móvil: lo que toca hoy y accesos a Semana, Compra, Platos, Equilibrio, Historial y Ajustes" width="300"></a>

</div>

> 📱 **Pensada para el móvil.** Funciona en cualquier navegador, también en el ordenador, pero el diseño está
> optimizado para usarla en el día a día desde el móvil: se instala como una app en la pantalla de inicio,
> tiene navegación inferior y botones grandes. En el ordenador, la demo se ve como una columna centrada.

## Qué es

Cada domingo tocaba decidir qué comer, comprobar que la semana fuera variada y equilibrada, y hacer la
compra. Esta app lo resuelve a partir de una base de platos clasificados (hidrato, proteína, verdura,
contundencia y esfuerzo): genera una semana que cumple unas reglas de equilibrio y prepara la compra.

- **Semana:** genera los 14 huecos (comida y cena) siguiendo 17 reglas configurables. Puedes bloquear un
  plato, pedir otra sugerencia o marcar una comida como «fuera».
- **Equilibrio:** explica regla a regla por qué la semana está bien o qué falla (pescado, legumbre,
  verdura, contundencia…).
- **Platos:** ficha de cada plato con ingredientes y pasos, filtros e importación desde CSV.
- **Compra:** una lista permanente por secciones del súper, con foto y precio del catálogo de Mercadona.
  Se marca lo que va al carro, se copia en texto o se envía al carrito de la tienda online.
- **Historial:** semanas anteriores, lo que más repetís y lo que hace tiempo que no coméis.
- **Ideas con IA:** propone platos nuevos según vuestros gustos, completa recetas e importa una receta
  desde una web o un vídeo de TikTok.
- **Para todo el hogar:** cada persona entra desde su móvil y los datos se sincronizan en tiempo real.

## Galería

<table>
  <tr>
    <td><img src="docs/media/semana-movil.jpg" alt="Semana: cada día con comida y cena, icono de la proteína, candado en los platos bloqueados y botón de otra sugerencia" width="200"></td>
    <td><img src="docs/media/compra-movil.jpg" alt="Lista de la compra por secciones del súper, con casillas, fotos de productos, total estimado y botones A Mercadona y Copiar lista" width="200"></td>
    <td><img src="docs/media/producto-movil.jpg" alt="Elegir producto: resultados del catálogo de Mercadona con foto, precio por bandeja y por kilo, y alternativas para revisar" width="200"></td>
    <td><img src="docs/media/equilibrio-movil.jpg" alt="Equilibrio: aviso de proteína repetida y reglas de pescado, carne y huevo con su recuento y los platos que cuentan" width="200"></td>
  </tr>
</table>

## La demo

[menu-para-dos-demo.vercel.app](https://menu-para-dos-demo.vercel.app) es la misma app compilada en modo demo:

- **Sin cuenta:** entra directamente, con platos, recetas, semanas y una compra de ejemplo.
- **Editable:** puedes generar semanas, cambiar platos o marcar la compra. Los cambios se guardan solo en
  tu navegador, y «Restablecer la demo» (en Ajustes) vuelve al principio.
- **Sin conexiones externas:** la IA, la importación de recetas y vídeos y el envío a Mercadona se ven,
  pero muestran «Demo: disponible conectando…» en lugar de ejecutarse.

Cómo está hecha: [docs/demo.md](docs/demo.md).

## Arquitectura

```mermaid
flowchart LR
  subgraph Movil["Móvil (PWA)"]
    UI["React + Tailwind"]
    GEN["Generador de menús<br/>(funciones puras)"]
  end
  subgraph Vercel
    API["Vercel Functions<br/>/api/*"]
  end
  subgraph Supabase
    DB[("Postgres + RLS")]
    RT["Realtime"]
  end
  UI --> GEN
  UI <-->|"supabase-js"| DB
  RT -->|"cambios del otro móvil"| UI
  UI -->|"JWT de Supabase"| API
  API --> DB
  API -->|"IA"| LLM["Proveedor de IA"]
  API -->|"carrito"| MER["Tienda online de Mercadona"]
```

- **El generador vive en el navegador:** son funciones puras de TypeScript, sin React ni Supabase, con sus
  propios tests. Recibe platos, reglas e historial, y devuelve una semana con su puntuación.
- **Supabase guarda los datos de cada hogar.** Cada tabla lleva `household_id` y políticas RLS, así que
  cada usuario solo puede leer y escribir lo de su hogar.
- **Lo que necesita secretos va en el servidor:** las llamadas a la IA y a Mercadona pasan por funciones
  de Vercel que comprueban la sesión de Supabase y el hogar. La IA tiene además un cupo diario. La sesión de Mercadona se guarda
  cifrada (AES) y su clave solo existe en el servidor.
- **El catálogo de Mercadona** (nombre, formato, precio y foto) se importa de un dataset público a una
  tabla de solo lectura. La búsqueda consulta esa tabla y ordena los resultados por relevancia en el
  propio móvil.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Interfaz | React 19, TypeScript (strict), Tailwind CSS 4, React Router |
| App instalable | vite-plugin-pwa (manifiesto, iconos, service worker) |
| Datos y login | Supabase: Postgres, Auth, Row Level Security y Realtime |
| Servidor | Vercel Functions (Node) |
| IA | API compatible con OpenAI (en uso: DeepSeek) |
| Tests | Vitest (298 tests) |
| Despliegue | GitHub → Vercel (plan Hobby) |

Todo funciona en planes gratuitos excepto la IA, que se paga por uso y tiene un límite diario por hogar.

## Retos y decisiones

- **Un generador que no repite y explica sus decisiones.** Cada hueco se rellena eligiendo al azar entre
  los 5 mejores candidatos, con más peso para los que más puntúan. Se hacen 200 intentos y se queda el
  mejor. Las reglas duras (no repetir plato en 10 días, ingrediente principal) solo se relajan si no queda
  ningún plato posible, y entonces se avisa. Las
  blandas tienen un peso, y Equilibrio enseña cuánto suma cada una.
- **Seguridad sin backend propio:** RLS en las 25 tablas, ningún permiso por defecto para `authenticated`
  (cada tabla tiene su `grant`), registro de cuentas cerrado y migraciones SQL numeradas con
  comprobaciones.
- **Escribir en el carrito real sin sorpresas:** antes de enviar se ve una vista previa. El envío está
  ligado a una huella del carrito y de la lista, así que si algo cambió entre la vista previa y la
  confirmación, no se envía. Nunca se reduce lo que ya estaba en el carrito, y repetir el envío no
  duplica nada.
- **Varios móviles a la vez:** índices únicos en la base de datos para resolver que dos personas creen
  la misma semana o la misma lista a la vez, y Realtime para refrescar la pantalla de las demás.
- **Una demo sin servidor:** el cliente de Supabase recibe un `fetch` propio que imita la API de
  PostgREST en el navegador. Así la demo usa exactamente el mismo código que la app real, y el build
  normal no contiene nada de la demo.
- **Diseño propio, «cuaderno ilustrado»:** iconos de tinta y acuarela, colores y tipografías solo desde
  tokens, contraste mínimo de 4,5:1, botones de al menos 44 px y animaciones que respetan «Reducir
  movimiento».

## Cómo lo hice

Soy Data Analyst en consultoría (SQL · Python · Power BI) y me estoy formando en data engineering. No
soy desarrolladora web: este proyecto lo construí trabajando con un agente de IA.

## Estructura del repositorio

```
src/
  generator/     generador de menús: funciones puras + tests
  shopping/      cálculo de la lista y de los productos (puro, con tests)
  mercadona/     adaptador del catálogo y búsqueda (puro, con tests)
  pages/         pantallas (Inicio, Semana, Compra, Platos, Ajustes…)
  components/    piezas de la interfaz (estilo cuaderno)
  lib/           acceso a Supabase y estado de cada pantalla
  demo/          modo demo: Supabase de mentira y datos de ejemplo
server/          funciones de Vercel (IA y Mercadona); se empaquetan en api/
supabase/        migraciones SQL numeradas y sus comprobaciones
datos/           platos y recetas de ejemplo (CSV) y muestra del catálogo
docs/            especificación, diseño y explicación de la demo
```

## Cómo montarlo tú

1. Clona el repositorio y ejecuta `npm install`.
2. **Solo para probarla, sin nada más:** `npm run dev:demo` y abre http://localhost:5175.
3. **Para la versión completa:**
   1. Crea un proyecto en [Supabase](https://supabase.com) y ejecuta en orden las migraciones de
      `supabase/migrations`.
   2. Crea tu hogar en la tabla `households` y añade tu usuario a `household_members`.
   3. Copia `.env.example` a `.env.local` y pon la URL y la clave pública de tu proyecto.
   4. Ejecuta `npm run dev`.
4. **IA y Mercadona (opcionales):** necesitan variables de servidor en Vercel. Están descritas en
   `docs/mercadona-cloud.md` y en `server/_lib/ai.ts`.

`npm run test` lanza los tests y `npm run build` genera la versión de producción.

## Licencia

Código bajo [The Unlicense](LICENSE) (dominio público). **El logo y los iconos de Gordi's** son obra
original de la autora y no están incluidos: no se pueden reutilizar sin permiso
([public/img/LICENSE.md](public/img/LICENSE.md)).

Proyecto personal sin relación con Mercadona. La integración con su tienda online es experimental y usa la
cuenta del propio usuario.

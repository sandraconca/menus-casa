# Mercadona en la nube: Vercel Functions + Supabase

**Arquitectura elegida:** Vercel Functions para el servidor y Supabase para autenticación, datos y
persistencia. La app publicada sigue siendo estática; el navegador solo envía su JWT de Supabase
y las selecciones de producto. Ninguna petición autenticada a Mercadona sale del servidor.

## Por qué esta solución

- Vercel despliega automáticamente las funciones de `api/` junto con la PWA; no hay que mantener
  otro servidor.
- Supabase ya contiene las recetas, la lista y la autenticación del hogar. El servidor usa la
  service role solo en Node, nunca en el navegador.
- La sesión de Mercadona se guarda cifrada en Postgres; la clave AES vive separada en una variable
  de entorno de Vercel.
- El bloqueo de escritura es una restricción única de Postgres, no un archivo local, y funciona
  desde varios móviles.

## Migración

Ejecutar en Supabase SQL Editor:

1. `supabase/migrations/0017_mercadona_integration.sql`
2. `supabase/migrations/0018_purchase_lists.sql`
3. `supabase/checks/0017_mercadona_integration_checks.sql`
4. `supabase/checks/0018_purchase_lists_checks.sql`

La migración crea:

- `mercadona_sessions`: token cifrado, lease de renovación y fecha;
- `mercadona_operations`: idempotencia y una sola operación pendiente por hogar/carrito;
- funciones `mercadona_claim_refresh` y `mercadona_release_refresh`.

No se concede acceso a `anon` ni a `authenticated`; solo `service_role`.

## Variables privadas en Vercel

Configurar en **Project Settings → Environment Variables** (Production, y Preview si se usa):

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | URL del proyecto Supabase |
| `SUPABASE_ANON_KEY` | clave anon pública |
| `SUPABASE_SERVICE_ROLE_KEY` | clave service role; **solo servidor** |
| `MERCADONA_TOKEN_KEY` | 32 bytes aleatorios en base64 |

Generar la clave de cifrado en local:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

No pongas ninguna de estas variables en `VITE_*`, en Git, en capturas ni en el chat. `MERCADONA_TOKEN_KEY`
no se guarda en la base de datos; sin ella, los tokens cifrados no se pueden leer.

## Conectar la cuenta una vez

1. Entra en la app publicada con tu cuenta de Gordi's.
2. Abre **Compra → Enviar a Mercadona**.
3. Pega el `refresh_token` de Mercadona en el campo privado de la hoja.
4. El servidor lo valida, lo cifra y lo guarda. El navegador no lo conserva.
5. A partir de ahí, para el uso diario basta con entrar en Gordi's.

El token se obtiene una vez desde la web oficial de Mercadona (DevTools → Red → `auth/tokens/`),
nunca desde el chat.

## Endpoints

| Endpoint | Función |
|---|---|
| `GET /api/mercadona/status` | indica si el hogar tiene sesión conectada |
| `POST /api/mercadona/session` | valida y guarda el refresh token cifrado |
| `POST /api/mercadona/proposal` | lee la lista activa permanente, valida fichas actuales y devuelve la propuesta |
| `POST /api/mercadona/apply` | relee, comprueba huella/versión, aplica un PUT y verifica |

El servidor obtiene el hogar de `household_members` a partir del JWT; nunca acepta un
`household_id` del navegador. No acepta semana ni menú: resuelve `purchase_lists` activa y
`purchase_list_items`. Las listas semanales solo se usan para sugerencias.

## Concurrencia e idempotencia

- `operationId` único por intento. Repetir la misma operación devuelve el resultado ya guardado.
- Índice único de operaciones `pending` por `(household_id, cart_id)`: dos móviles no escriben a
  la vez sobre el mismo carrito.
- La sesión de Mercadona usa un lease atómico; si otra petición está renovando, se responde 409.
- Si la versión o las líneas del carrito cambian entre la propuesta y el PUT, no se aplica: se
  devuelve una propuesta nueva.
- Un timeout no se reintenta; se lee el carrito y se devuelve `ambiguous` si no se puede confirmar.

## Pruebas locales y despliegue

```powershell
npm run test
npm run build
```

Las pruebas no necesitan las variables de Vercel ni el token de Mercadona. El flujo real solo se
puede probar después de aplicar la migración y configurar las variables en Vercel. La hoja
`/dev/exportar` sigue siendo exclusiva de desarrollo y no se incluye en el build de producción.

## Limitaciones actuales

- La primera prueba de escritura real requiere que la persona confirme los productos y cantidades
  en la hoja; no se añaden productos de prueba automáticamente.
- No hay compra, pedido, checkout ni pago.
- La sincronización automática no está implementada.
- Si Mercadona cambia su API o caduca el refresh token, hay que volver a conectar la cuenta.

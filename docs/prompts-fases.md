# Prompts para Claude Code — Menú para dos

Un prompt por sesión, en orden. Al terminar cada uno: probar en el móvil, commit y push (Vercel publica solo).
Si el generador o el diseño no convencen, volver al chat de diseño con capturas.

---

## 1a · Esqueleto, diseño base e Inicio

Lee CLAUDE.md, docs/especificacion.md y los mockups de docs/mockup/. Los mockups son HTML con estilos en línea:
úsalos como referencia visual exacta (colores, tipografías, tamaños, radios, espaciados, iconos), no como código
a copiar; sus enlaces internos usan nombres antiguos (Main = Semana, Cambiar = ElegirPlato).

Crea el esqueleto: Vite + React + TypeScript + Tailwind + vite-plugin-pwa + React Router + Vitest.
- Define en Tailwind los tokens de diseño de los mockups: fondo #F7F8FA, fondo de Inicio #F0EDE9, acento #D9472B,
  texto #1D2433 / #5B6475, colores de las etiquetas por proteína, fuentes Plus Jakarta Sans (todo) y Fredoka (título de Inicio).
- Rutas y pantallas: Inicio, Semana, Platos, Nuevo plato, Equilibrio, Historial, Ajustes (vacías salvo Inicio).
- Barra de navegación inferior en Inicio, Semana, Platos e Historial: Inicio · Semana · Platos · Historial.
- Maqueta la pantalla Inicio igual que docs/mockup/Inicio.dc.html, con public/img/hipopotamos.jpg y datos de ejemplo.
- PWA: nombre "Menú para dos", color de fondo #F0EDE9, icono recortado de public/img/hipopotamos.jpg (192 y 512 px).
- Añade .env.example con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
No implementes lógica todavía. Al final explícame paso a paso cómo subirlo a GitHub (repo privado) y publicarlo en Vercel.

---

## 1b · Base de datos, login y Platos

Crea supabase/migrations/0001_init.sql con el esquema de docs/especificacion.md (tipos, tablas, RLS por hogar) y un
0002_seed_rules.sql con las reglas por defecto. Dame las instrucciones para ejecutarlos en el editor SQL de Supabase y
para crear los 2 usuarios y el hogar a mano. Implementa:
- Login con email y contraseña.
- Pantalla Platos como docs/mockup/Platos.dc.html: lista, búsqueda y filtros (comidas/cenas y por proteína).
- Nuevo plato / editar plato como docs/mockup/NuevoPlato.dc.html, con "Más opciones" (esfuerzo, etiquetas, favorito).
  Desactivar plato desde la edición.
- Importar datos/platos.csv (separador ;, UTF-8) validando cada fila y mostrando errores por número de fila.

---

## 1c · Generador

Implementa el generador en src/generator como funciones puras sin acceso a Supabase, siguiendo la sección
"Algoritmo" de docs/especificacion.md: reglas duras D1–D4, reglas blandas con pesos leídos de la tabla rules,
elección ponderada entre los 5 mejores, 200 intentos, semilla reproducible, relajación de D2 si un hueco se queda
sin candidatos, suggestAlternatives(hueco) y scoreWeek con el desglose por regla para el panel de Equilibrio.
Tests con Vitest usando datos/platos.csv como datos de prueba: al menos un test por regla.
Enséñame 2 semanas de ejemplo generadas con esos platos y su puntuación desglosada.

---

## 1d · Semana, Elegir plato y Equilibrio

- Pantalla Semana como docs/mockup/Semana.dc.html: lunes a domingo, comida y cena; navegación entre semanas;
  aviso de equilibrio arriba; botón pequeño por hueco para "otra sugerencia" (mejor alternativa distinta de la
  actual); botón discreto "Regenerar los huecos sin bloquear"; si la semana está vacía, botón "Generar semana".
- Al tocar un hueco, hoja inferior "Elegir plato" como docs/mockup/ElegirPlato.dc.html: buscador sobre todos los
  platos, 5 sugerencias con su motivo, y acciones Bloquear / Fuera / Libre. Lo elegido a mano queda bloqueado.
- Pantalla Equilibrio como docs/mockup/Equilibrio.dc.html, con los datos reales de scoreWeek.
- Todo se guarda en weekly_menus y menu_slots. Comprueba que se usa bien a 390 px de ancho.

---

## 2 · Historial y Ajustes

- Historial como docs/mockup/Historial.dc.html: resumen de las últimas 5 semanas (barras por proteína, más
  repetidos, platos no comidos con botón "Proponer") y lista de semanas con la cuadrícula 2×7 y "Repetir".
- Ajustes: reglas activables con su valor editable e importancia baja/media/alta (mapear a pesos), plantilla de
  comidas fuera (default_slots) y exportar platos a CSV.
- Sincronización en tiempo real con Supabase Realtime para que los dos móviles vean los cambios al momento.

Orden acordado (03/11/2026): 2a Historial · 2b Ajustes · 2c Realtime, cada una con su commit.

2a · Historial, además:
- Con pocos datos: estado vacío ("Aún no hay semanas guardadas") y resumen "Últimas N semanas" con las que haya
  (máx. 5). La semana en curso sale marcada "en curso" y no cuenta en el resumen.
- "Proponer": abre la lista de huecos sin bloquear de la semana actual (o de la siguiente si a la actual le quedan
  menos de 3 días); se elige el hueco, el plato queda bloqueado y se muestra el cambio en Equilibrio.

2b · Ajustes, además:
- Editor de excepciones de max_main_per_week: lista ingrediente + máximo (1, 2, 3 o sin límite), con añadir y
  quitar filas.
- Importancia baja/media/alta = pesos 3/6/12; si el peso actual no es uno de esos, se conserva el peso y se marca
  la importancia más cercana.
- Botón "Restaurar valores por defecto" en reglas, con confirmación.

---

## 3 · Lista de la compra (cuando haga falta)

Sustituido el 03/11/2026 por docs/plan-lista-compra-mercadona.md (con cantidades, envases y coste), por pasos:
A) recetas (fase 1) · B) lista sin catálogo (fase 2) · C) validación del catálogo (fase 0) y, solo si los datos
reales sirven y con OK tras ver la muestra, catálogo y preferencias (fase 3) · D) envases y coste (fases 4 y 5).
Simplificaciones: raciones y comensales = 2 sin selector; básicos fuera de la lista salvo que se pidan (sección
plegada «¿Te falta algún básico?»); «Ya tengo» cubre todo con un toque (parcial en el detalle); lo comprado baja
al final de su sección, atenuado; barra inferior Inicio · Semana · Compra · Platos y el Historial pasa a un
recuadro de Inicio. Pasos A, B, C1 y C2 hechos (ver especificación, secciones 8, 9 y 10).

Texto original:

Tablas ingredients y dish_ingredients (sin cantidades), ingredientes en la ficha del plato y lista de la compra
de la semana agrupada por pasillo, con casillas para marcar lo comprado.

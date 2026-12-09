# Diseño «cuaderno ilustrado» de Gordi's (09/12/2026)

Sustituye a `docs/diseno-premium.md`. Estilo scrapbook / cozy: papel punteado, notas con cinta washi, iconos de tinta y acuarela como protagonistas.

Mockups: `docs/mockup/cuaderno/` (Main = Inicio, Semana, Compra, Equilibrio, Cambiar = elegir plato, Platos, FichaPlato, EditarPlato, AnadirIngrediente, NuevoPlato, DetalleArticulo, Historial, Ajustes, Sistema = guía visual, Icono = componente de icono).
Lienzo: (documento privado)
Las pantallas de ideas con IA (`docs/mockup/ia/`) aún no están rediseñadas: se les aplican los mismos tokens y componentes.

## Tokens
| Token | Valor | Uso |
|---|---|---|
| papel | #FBF4E6 + puntos #E9DCC6 (radial-gradient 1,1 px, rejilla 18 px) | fondo de todas las pantallas |
| nota | #FFFDF8 | tarjetas; radio 20; sombra 0 1px 1px rgba(90,60,30,.06), 0 6px 16px rgba(90,60,30,.07) |
| tinta | #3A2A21 | texto e iconos |
| lápiz | #8A6A55 | notas a mano, textos secundarios grandes |
| tinta suave | #7A6656 | textos secundarios pequeños |
| tomate | #C23B2A | títulos de pantalla, «hoy», pestaña activa, botón principal (sombra inferior 0 3px 0 #9A2C1F) |
| cinta | rgba(255,196,176,.8) con bordes punteados blancos | solo en lo de hoy y alguna tarjeta destacada, girada 2–4° |
| separador | 1,5 px discontinuo #EFE4D2 | entre filas de una lista |
| aviso | fondo #FFF3C4, texto #6A5212 | avisos de una línea que llevan a donde se arregla |
| chip activo | fondo #FFE3D9, borde 1,5 #C23B2A, texto #8E2A1E | filtros y opciones elegidas |
| chip inactivo | fondo #FFFDF8, borde 1,5 #E2D4BE, texto #5C4A3E | |
| segmentado | carril #F3EADB, opción activa #FFFDF8 con sombra suave | unidades, «¿tenéis ya en casa?», importancia |

## Tipografía
- Fredoka 600: títulos de pantalla (34 px, tomate), títulos de sección (17–22 px, tinta), etiquetas de campos y nombres de accesos.
- Caveat 600/700 (notas a mano): fechas, «comida / cena», «hoy», cantidades, contadores («faltan 4», «para 2»). Nunca en textos largos.
- Nunito 600–800: nombres de platos e ingredientes (15–16,5 px, 800) y todo lo demás. Mínimo 12,5 px.

## Iconos
- Componente de icono (`docs/mockup/cuaderno/Icono.dc.html`): los dibujos de tinta de siempre + mancha de acuarela con bordes irregulares (filtro SVG feTurbulence + feDisplacementMap, escala 2,6), dos capas de la mancha superpuestas (multiply) y desplazadas respecto al trazo, giro distinto por icono. Incluye embutido y queso.
- Tamaños: 30–32 en barra inferior, 34–46 en filas, 50 en accesos de Inicio, 58–76 en cabeceras de ficha.
- Barra inferior: Inicio · Semana · Compra · Platos; activa con mancha y texto tomate, inactivas sin mancha; fondo nota y borde superior discontinuo.

## Componentes
- Hojas inferiores (elegir plato, añadir ingrediente, detalle del artículo): fondo papel, radio 28 arriba, cinta washi como asa, pantalla de detrás atenuada.
- Casilla de la compra: cuadrado dibujado a mano 26 px; marcada = tic rojo y texto tachado en rojo al 50 %.
- Hoy en Semana: cinta + círculo rojo dibujado alrededor del número; días pasados al 55 %.
- Comidas fuera: recuadro discontinuo con «comemos fuera».
- Editar plato: los pasos en un textarea rayado como un cuaderno.
- Historial: cada semana como cuadrícula de puntos de acuarela (comida/cena × días), fuera con borde discontinuo.
- Información extra detrás de un botón (i), sin textos explicativos en pantalla.
- Objetivos táctiles de 44 px como mínimo.

## Marca
- Logo: `public/img/logo-gordis.png` tal cual, 230 px de ancho en Inicio.
- PWA: theme_color y background_color #FBF4E6.

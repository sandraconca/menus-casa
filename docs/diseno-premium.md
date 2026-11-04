# Diseño premium «Gordi's» (04/11/2026)

Mockups: docs/mockup/premium/ (P_Inicio, P_Semana, P_Compra, P_Guia). Lienzo: (documento privado) (página «Rework premium»).
Sustituye a la estética anterior (hipopótamos, Plus Jakarta Sans, acento tomate). Los iconos «tinta y acuarela» se mantienen.

## Tokens
| Token | Valor | Uso |
|---|---|---|
| bg | #FBF4E4 (vainilla) | fondo de todas las pantallas |
| card | #FFFCF7 | paneles y listas; sombra 0 1px 2px rgba(60,40,20,.06) |
| ink | #2B211B | texto principal y trazo de iconos |
| ink-soft | #7B6D63 | detalles, fechas, subtítulos |
| ink-muted | #9A8E85 | pestañas inactivas, iconos secundarios |
| hairline | #EFE7DB | separadores dentro de listas |
| red | #A3132A | títulos, botón principal, pestaña activa, «HOY» |
| red-tint | #F8E1E1 | mancha del icono de la pestaña activa |
| blue | #2448B8 | hecho y progreso: casillas marcadas, barra, «ya tenéis» |
| blue-tint | #E3E9F8 | aviso positivo («todo en orden») |
| yellow | #E4BE1A | punto de aviso |
| yellow-tint | #FCF2CC | fondo de avisos (texto #6B5210) |

Manchas de los iconos por categoría: pescado #E5EDF1 · carne #F4E3E1 · ave #F6E6CF · huevo #FBF0CF · legumbre #E3ECDF · verdura #E1EEE7 · queso #F7EDD2 · otro #EEE8DF.
Accesos de Inicio: semana #F4E3E1 · compra #F6E6CF · platos #E3ECDF · equilibrio #FBF0CF · historial #EEDFE6 · ajustes #EAE4D9.

## Tipografía
- Títulos de pantalla: Fredoka 600, 31 px, color red.
- Texto: Inter. Nombres 15/600 (14,5 en Semana), detalles 12–13, etiquetas 11/700 mayúsculas con 0,8–1 px de espaciado.
- Números de día en Semana: Fredoka 600, 21 px.

## Componentes
- Tarjetas radio 18–20, listas agrupadas tipo iOS (radio 16, filas de 52 px, separador hairline sangrado).
- Botón principal: píldora 44 px, fondo red, texto blanco 14,5/600. Secundario: borde #E2D8CA.
- Avisos: píldora 40 px con punto de color y chevron.
- Casillas: círculo 22 px, borde 1,5 #CFC5B8; marcada = blue con ✓ blanco.
- Barra inferior: 84 px, fondo rgba(255,252,247,.88) + backdrop-filter blur(20px), borde superior hairline; iconos 28 px; activa en red con mancha red-tint, inactivas ink-muted sin mancha; etiquetas 10,5 px.
- En Semana, cada comida muestra su icono de categoría (30 px con mancha) en lugar de la etiqueta de color; los días pasados al 60 % de opacidad; hoy con borde red de 1,5 px y etiqueta «HOY».

## Marca
- Logo: public/img/logo-gordis.png (obra de la dueña del proyecto; usar tal cual). En Inicio, 300 px de ancho, centrado.
- Icono de la app: public/img/icono-gordis/ (pwa-192x192, pwa-512x512, maskable-512x512, apple-touch-icon 180, icon-1024). theme_color y background_color: #FBF4E4.

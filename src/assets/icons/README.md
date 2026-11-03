# Iconos «tinta y acuarela»

Diseño: lienzo del mockup, pantalla «7 · Iconos». 18 iconos en rejilla de 24×24.

- Trazo: `currentColor`, grosor 1.6, puntas redondeadas. Tinta por defecto #2E2A28.
- Mancha de acuarela: el `path.wash`, con color `var(--wash, <pastel por defecto>)`. Para quitarla: `--wash: none`.
- Detalles de color (corazón de Semana, «+» de Nuevo plato): `var(--accent, #D9472B)`.
- Deben usarse en línea (inline SVG), no con `<img>`, para que funcionen `currentColor` y las variables CSS.

Uso previsto:
- Recuadros de Inicio: icono de 48 px con mancha (sustituye al cuadrado de color de fondo).
- Barra inferior: 28–34 px. Pestaña activa en tinta #D9472B con mancha; inactivas en #5B6475 sin mancha.
- Etiquetas de categoría: 18–22 px sin mancha, tinta = color de texto de la etiqueta.
- Botón «otra sugerencia» de cada comida: `sugerencia`, 36 px con mancha.

Navegación: inicio, semana, equilibrio, platos, compra, historial, nuevo, ajustes, sugerencia.
Categorías: pescado, carne, ave, embutido, huevo, legumbre, verdura, queso, otro.

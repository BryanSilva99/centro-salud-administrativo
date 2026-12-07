# Rediseño — fase 5: identidad, login e Inicio

Fecha: 06/12/2026. Rama: `main`. Cambios en el árbol de trabajo, sin commit.

## Alcance y referencias

Se consultaron `ORGANIZACION_DEL_CODIGO.md`, `LOGIN_COMPLETO.md`, el sistema visual, catálogo, patrones UX, referencias Figma y los componentes/pruebas existentes. Esta fase sigue la revisión y las tres imágenes adjuntas del usuario: el logotipo oficial y las capturas actuales de login e Inicio a 1366×768. La referencia del logo se utilizó únicamente de forma visual: no se copia, importa ni versiona el PNG.

La composición nueva, los gradientes y las sombras son decisiones expresamente autorizadas en esta fase; no se atribuyen a propiedades extraídas de Figma. Se conservan la estructura acceso/marca del login, la paleta y los puntos responsive existentes. No se consultó ni modificó el archivo remoto de Figma.

## Cambios y archivos

| Archivo | Cambio |
|---|---|
| `frontend/src/shared/ui/Logo.tsx` | Cruz redondeada trazada como tres paths SVG con curvas Bézier en S, azul marino `#2d3a5e`, azul `#8fa9ff` y lila `#d7c6ff`. `viewBox` escalable, sin imágenes, máscaras, IDs globales ni recursos externos. |
| `frontend/public/favicon.svg` | Misma geometría y colores, sobre fondo claro redondeado para pestañas claras y oscuras. |
| `frontend/index.html` | Enlace `rel="icon" type="image/svg+xml"`. Se conserva el título descriptivo existente, «Centro de salud». |
| `frontend/src/app/App.tsx` | Marca superior con Logo y panel ilustrado con logo grande, órbita suave, recorrido curvo y tres tarjetas Admisión → Atención → Caja; utiliza los iconos compartidos. Se mantienen el titular y los textos previos del login. |
| `frontend/src/features/identity/components/SessionView.tsx` | Logo en menú lateral y marca de agua en bienvenida. Cabecera con fecha de Lima, saludo original y contexto por rol; multirrol combina los contextos actuales. Notas inferiores agrupadas. |
| `frontend/src/app/styles.css` | Sustituye las cruces provisionales y añade composición estática, profundidad suave y espaciado compacto limitado a marca/login/Inicio. No cambia los tokens globales de sombras ni los estilos de otros módulos. |
| `frontend/tests/logo.test.tsx` | Comprueba identificación de la marca sola y ausencia de nombre duplicado junto al texto. |
| `frontend/tests/login.test.tsx` | Amplía la prueba existente para comprobar el nombre original del enlace de marca y que los SVG decorativos no se exponen como imágenes accesibles. |
| `frontend/tests/session-view.test.tsx` | Añade contexto por rol/multirrol, actualización al cambiar roles, marca decorativa, conservación del ID/foco y de accesos basados en permisos. |

## Comportamiento y accesibilidad

- `Logo` expone por defecto `role="img"` y `aria-label="Centro de Salud"`. Con `decorative` aplica `aria-hidden` y omite rol/nombre. Todas las instancias junto al texto de marca, en la ilustración y como marca de agua son decorativas; el SVG no recibe foco.
- El menú usa un soporte claro de 38 px con padding de 3 px para conservar el contraste de la banda azul marino. El SVG mantiene los tres colores oficiales.
- La ilustración completa está bajo `aria-hidden="true"`, sin enlaces, botones, estadísticas ni registros ficticios. Los trazos que simulan contenido de tarjetas son CSS decorativo.
- El formulario `LoginForm.tsx` queda intacto: campos, textos, nombres accesibles, validaciones, envío y mensajes. La máquina de estados de `App` y las solicitudes existentes se conservan.
- El saludo mantiene `h1`, `id="session-title"`, `tabIndex={-1}`, ref y foco. Fecha y contextos se derivan de los datos/reloj existentes, sin llamadas nuevas. En Inicio la fecha pasa a la tarjeta de bienvenida; en los demás módulos sigue en la barra superior, evitando duplicarla.
- Los contextos son orientación por rol, no autorización. Navegación, accesos rápidos y estados de participación/supervisión siguen dependiendo de sus condiciones originales. Se mantienen el recorrido, «Tu trabajo», avisos de cuenta sin roles, permiso de consulta y recordatorio de cierre.
- Texto oscuro sobre superficies claras, foco existente y estados expresados con texto. No se agregan animaciones ni transiciones; permanece la regla global `prefers-reduced-motion`.

## Densidad y adaptación

Para compensar la nueva cabecera a 1366×768 se reduce el espacio entre secciones de Inicio de 20 a 16 px; padding vertical del recorrido de 20 a 16 px; separación del mapa de 16 a 12 px; márgenes internos de títulos/descripciones de pasos de 8 a 4 px; padding vertical de accesos de 16 a 12 px. Las notas finales comparten un grupo con 8 px de separación y el padding inferior del contenido de Inicio pasa de 48 a 24 px.

No se imponen alturas máximas, recortes ni ocultación de información a Inicio. El mapa conserva cuatro columnas y los accesos tres en escritorio; se mantienen dos/una columnas en los puntos existentes de 1050/680 px. La bienvenida permite envolver el contenido; textos largos, multirrol, zoom o avisos adicionales pueden requerir desplazamiento. La ilustración adapta sus tarjetas a columnas internas en anchuras intermedias y se oculta en móvil como antes. Estos son ajustes de CSS revisados; la altura final de la página no pudo medirse en navegador en este entorno.

## Verificación y resultados

Desde `frontend/`:

- `npm test`: **122 pruebas aprobadas, 14 archivos, cero fallos**. Incluye la cobertura existente de login, navegación, permisos, fecha de Lima/cambio de día y Axe en jsdom. En la primera ejecución fallaron dos expectativas nuevas que suponían un espacio inexistente en el nombre del enlace de marca; se corrigieron las expectativas para conservar exactamente el nombre previo, sin cambiar el producto.
- `npm run build`: **correcto**, TypeScript y Vite.
- `npx tsc --noEmit -p .`: **correcto**, ejecutado explícitamente además del typecheck del build.
- `git diff --check`: **correcto**.
- Comprobación XML del favicon, igualdad de sus tres paths/colores con `Logo.tsx` y presencia idéntica en `dist/favicon.svg`: **correcta**.
- Rasterización del SVG con `rsvg-convert` e inspección del resultado a 480×480: cruz, curvas y bandas revisadas. Archivo temporal en `/tmp`, sin incorporar el PNG de referencia ni añadir capturas al repositorio.
- Cálculo de contraste de título y fecha/contexto frente a los extremos del gradiente de bienvenida y la marca de agua al 12%: mínimos **7,95:1** y **5,39:1**, respectivamente. Es un cálculo de los colores CSS, no una medición renderizada.

## Límites y riesgos pendientes

Chromium headless no pudo arrancar: `sandbox_host_linux.cc: Operation not permitted`. El host de navegador de la herramienta de interfaz tampoco está disponible. Por ello quedan pendientes capturas y revisión renderizada a **1366×768**, **1360×860**, móvil, zoom y Firefox; no se declara comprobada la altura final, fidelidad píxel a píxel ni conformidad AA integral. Axe en jsdom tiene contraste desactivado y no sustituye la revisión manual. El logo fue reconstruido mediante trazado manual de la referencia visual, con colores sólidos.

La geometría del favicon está duplicada de forma deliberada en un SVG autónomo: si cambia el logotipo, ambos archivos deben actualizarse juntos. Su igualdad fue comprobada en esta entrega.

No se modifica backend, API, permisos, dependencias, infraestructura ni `frontend/public/images/`. No se inician servicios persistentes ni se hace commit. Los archivos ajenos preexistentes sin seguimiento permanecen intactos.

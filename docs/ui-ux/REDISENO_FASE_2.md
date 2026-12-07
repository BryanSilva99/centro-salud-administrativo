# Rediseño — Fase 2: estructura, navegación e Inicio

Aplicado en `rediseno-ui`, 05/12/2026, encima del árbol de trabajo de la [fase 1](REDISENO_FASE_1.md), sin commit. Se conservan sus tokens, componentes y cambios en las demás vistas. No se modificaron `features/billing/**`, el CSS propio de Caja, backend, API ni dependencias.

## Decisiones

- **Una familia de sidebar:** se adopta la variante tardía oscura de Figma (28:412 / 28:488), de 232 px, fondo Primary, texto Surface y selección Accent con texto Primary. Se elimina la alternancia clara/oscura por sección. Es una decisión autorizada de esta fase que sustituye la convivencia de familias descrita en la fase 1 y en el sistema visual histórico; no cambia las mediciones originales de Figma.
- **Orden por proceso:** Inicio → Admisión → Atención → Caja → Administración. Cada grupo tiene subtítulo visible, `role="group"`, `aria-labelledby` y lista de opciones. Los SVG de `Icon` siguen siendo decorativos. Se mantienen exactamente los nombres de los botones del menú, sus permisos, `aria-current`, cierre de sesión y montaje de cada área. Se omiten grupos vacíos.
- **Una definición de accesos:** el menú y las tarjetas de «Tu trabajo» salen del mismo catálogo filtrado por permisos; ambos navegan mediante el estado existente. Las tarjetas se anuncian como «Ir a {sección}», con su descripción asociada, para distinguirlas de los botones originales. Al revocar permisos se retiran los dos accesos y la vista restringida; el retorno a Inicio conserva el foco en `Hola, {identificador}`.
- **Cabecera:** ruta actual, fecha completa en español mediante `Intl.DateTimeFormat`, zona explícita `America/Lima`, chips de roles en español y avatar del identificador. Un reloj local de un minuto actualiza la fecha al cambiar el día, sin red. La consulta/renovación de sesión conserva su mecanismo anterior.
- **Inicio orientativo:** cuatro pasos numerados, horizontales en escritorio, con «Tu rol participa», «Supervisa» u «Otro rol». Los permisos de sesión para citas y caja son de consulta y no bastan para deducir capacidad operativa. Conforme a la matriz de requisitos, se combinan con REC para programación/llegada, PRO para atención y CAJ para cobro/cierre; registrar pacientes usa `PACIENTES_GESTIONAR`. ADM con `CITAS_CONSULTAR` supervisa Admisión, Llegada y Atención; con `CAJA_CONSULTAR` supervisa Caja. La supervisión exige tanto ADM como el permiso correspondiente: consultar una agenda propia como PRO no implica supervisar el proceso del centro. Si también puede operar un paso, prevalece «Tu rol participa». Sin operación ni supervisión, se muestra «Otro rol». Los roles combinados acumulan participación. La atención recuerda que requiere ficha activa vinculada y citas asignadas; la capacidad efectiva sigue validándose dentro del área y en servidor.
- **Sin datos inventados:** no hay cifras operativas, métricas ni nuevas solicitudes de API. Se conservan el aviso de cuenta sin roles, la nota de consulta de cuentas y el consejo de cerrar sesión. Se añade un estado explícito para cuentas sin secciones permitidas.

## Presentación y accesibilidad

El sidebar permanece visible al desplazar el contenido y admite desplazamiento propio si la altura o el zoom lo requieren. Su pie agrupa perfil y cierre de sesión con colores de la misma familia. El orden del DOM sigue el orden visual; no se añaden valores positivos de `tabIndex`. Se conserva el skip-link y el foco visible de la fase 1. La selección también usa peso e indicador interior, y los pasos ajenos incluyen «Otro rol» sin reducir opacidad del texto.

Se reutilizan tokens existentes para espaciado, tipografía, radios y colores. La composición nueva es una decisión de implementación para el panel solicitado, no una medición adicional de Figma. Las tarjetas tienen tres columnas en escritorio, dos hasta 1050 px y una hasta 680 px. El proceso pasa a dos/una columnas en esos tamaños. La cabecera permite saltos de línea, y el sidebar vuelve al flujo normal en pantalla estrecha. Se conserva `prefers-reduced-motion` sin introducir animaciones.

Contrastes calculados con luminancia sRGB de los tokens usados: Surface/Primary **11.02:1**, Primary/Accent **4.94:1**, Violet/Primary **7.14:1**, Muted/Surface **7.47:1**, Help/Surface **4.69:1**, Primary/Pink **9.48:1**. Estos pares superan AA para texto normal; no constituyen una auditoría de todos los píxeles renderizados.

## Archivos de esta fase

| Archivo | Cambio |
|---|---|
| `frontend/src/features/identity/components/SessionView.tsx` | Grupos, cabecera, mapa del proceso, accesos rápidos y pie del sidebar |
| `frontend/src/app/styles.css` | Familia única oscura y composición adaptable de estructura e Inicio; sin cambiar selectores propios de Caja |
| `frontend/tests/session-view.test.tsx` | 17 casos de navegación, permisos, tres estados del proceso, revocación de supervisión, fecha, foco, ausencia de solicitudes y Axe |
| `docs/ui-ux/REDISENO_FASE_2.md` | Decisiones, evidencias y límites de esta fase |

La prueba se trasladó de `frontend/src` a `frontend/tests` y se ajustaron sus imports para mantener las dependencias de pruebas fuera del código compilado en Docker. No se debilitó ninguna aserción. Los textos existentes comprobados por login se mantienen o se trasladan a la cabecera con su mismo significado.

## Verificación inicial y límites

- Desde `frontend/`, `npm test`: **104 pruebas, 13 archivos, todos pasan** en la ejecución anterior a la revisión visual, que incluye las pruebas incorporadas por el trabajo paralelo de Caja. Esta fase añade 11 pruebas; la primera suite satisfactoria tuvo 97 (86 previas y 11 nuevas). La prueba de login no falló por espera. Una primera ejecución detectó un espacio perdido en el nombre accesible de las tarjetas; se corrigió el componente y se repitió la suite completa con éxito.
- `npm run build`: **correcto**, incluidos TypeScript y Vite.
- Axe sobre Inicio en jsdom: **sin infracciones detectadas**, con contraste desactivado porque necesita render real. Se prueban REC, PRO, CAJ, ADM consultor, roles combinados, permisos retirados y el cambio de día de Lima cuando UTC ya está en el día siguiente.
- `git diff --check`: **correcto**.
- Se intentó arrancar Chromium con Playwright; el sandbox lo bloqueó con `sandbox_host_linux.cc: Operation not permitted`. **Pendiente la inspección visual real a 1366×768**, además de fuente efectiva, teclado/zoom y contraste renderizado en Chrome/Firefox. No se ejecutó la auditoría de navegador `npm run a11y` ni se declara conformidad completa o fidelidad píxel a píxel.

No se inició ningún servicio persistente ni se hizo commit. La revisión final con los cambios paralelos de Caja deberá comprobar la composición conjunta; esta fase solo cambia el marco compartido que la contiene.


## Revisión tras capturas reales a 1366×768

Se corrigen los tres defectos comunicados en la revisión visual de Chromium:

1. **Foco de títulos y contenido:** se mantiene el foco programático y la regla `[tabindex='-1']:focus:not(:focus-visible)` sin contorno. Cuando Chromium sí considera visible ese foco, títulos y `main` usan un contorno discontinuo de 2 px con separación de 4 px, en lugar del marco sólido de 3 px de los controles. Se conserva el contraste Primary/Surface y no cambia el indicador de botones, campos o enlaces.
2. **Supervisión:** se incorpora «Supervisa» con borde superior discontinuo y peso intermedio, además del texto visible. Operación usa borde sólido y mayor peso; «Otro rol» mantiene su texto secundario legible. La regla de ADM y permisos está detallada arriba. Se ajusta la expectativa anterior que consideraba los cuatro pasos ajenos para ADM y se amplía la prueba a permisos parciales, ausencia de permisos, roles combinados con prioridad operativa y revocación de supervisión. No se debilitan las aserciones de navegación ni de foco.
3. **Altura del sidebar:** se conserva `position: sticky; top: 0` con `height: 100vh` y su equivalente dinámico `100dvh`, y scroll propio. Sus hijos no se encogen cuando falta altura. La cuadrícula exterior prolonga el fondo Primary de la columna durante todo el documento; el área de trabajo conserva su fondo y su flujo normal. Así el fondo no depende de los 768 px del elemento sticky cuando Inicio tiene más contenido. En pantalla estrecha se mantiene la adaptación anterior al flujo normal.

Solo se modifican `SessionView.tsx`, `styles.css`, `SessionView.test.tsx` y este documento. No se tocan los archivos de Caja ni se hace commit. Las capturas originales proceden de la revisión del usuario; esta corrección no aporta una nueva captura ni acredita una nueva inspección visual en Chromium.

Verificación después de estas correcciones: desde `frontend/`, `npm test` **111 pruebas / 13 archivos, todos pasan**, incluida la suite concurrente de Caja; `npm run build` **correcto** (TypeScript y Vite); `git diff --check` **correcto**. La prueba de login no falló por espera. La fase 2 tiene ahora 17 casos propios. El render corregido queda pendiente de una nueva comprobación en navegador.

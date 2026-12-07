# Rediseño — fase 3: Caja y cobros

Fecha: 05/12/2026. Rama: `rediseno-ui`. Cambios en el árbol de trabajo, sin commit. Se conserva la fase 1 ya aplicada y se consumen sus variables CSS sin modificar `app/styles.css`, navegación, Inicio ni otros módulos.

## Antes y después

| Antes | Después |
|---|---|
| Operaciones mezcladas en una página sin secuencia económica | Resumen superior y encabezados visibles: **1. Abrir caja**, **2. Cobrar una cita**, **3. Devoluciones y anulaciones**, **4. Cerrar y conciliar**, seguidos por **Reporte económico** e **Historial de sesiones** |
| Selección solo mediante un select | Tabla del día con hora de Lima, paciente, estado, importe, saldo y botón Cobrar/Ver; el selector **Cita** sigue disponible y sincronizado |
| Saldo integrado en un párrafo | Tarjeta del paciente con importe, cobrado, devuelto y saldo destacado; saldo cero se identifica con **Saldo cancelado**, importe y estilo semántico de éxito |
| Códigos y UUID completos en textos operativos | Etiquetas en español, cargos y solicitudes identificados por paciente, cajeros **Mi cuenta**/**Otro cajero**, constancias `#` + ocho caracteres; el UUID completo de la constancia queda en `title` |
| Sesiones y movimientos como párrafos o tablas sin contexto suficiente | Historial tabular y tablas con `caption`, encabezados con `scope`, importes PEN a la derecha y cifras tabulares |

Los pasos mantienen explicación visible cuando falta perfil, caja abierta o una cita con cargos. La modalidad sin cargo conserva su aviso y las restricciones existentes. Las secciones permanecen en flujo normal; la numeración no introduce un asistente con bloqueos nuevos.

## Decisiones técnicas y límites de las métricas

- No se cambia `billingApi`, sus argumentos, endpoints ni disparadores de consulta. No se añaden llamadas para las tarjetas. Se mantienen claves de idempotencia, permisos `perfil.cajero`/`perfil.administrador`, validaciones nativas y mensajes existentes de resultado/error; la referencia transitoria de pago usa el identificador abreviado solicitado.
- **Estado y fondo** corresponden exclusivamente a la sesión abierta propia. Se muestra desde cuándo está abierta o la fecha del último cierre propio disponible. Sin sesión abierta se muestra **Cerrada** y `—` en métricas de sesión, con explicación, sin reutilizar el fondo de otra persona ni de una sesión cerrada.
- **Cobrado hoy en la sesión** suma únicamente movimientos `COBRO`, de hoy en Lima y de la sesión propia. Excluye fondos, devoluciones y movimientos de otras sesiones o días. Combina movimientos disponibles en `Contexto` y, si ya se consultó, el `Cierre` de esa misma sesión, deduplicados por identificador.
- El contexto solo contiene movimientos de las citas de la fecha consultada: **puede ser un subtotal**. La tarjeta lo indica y remite al resumen de sesión ya existente para conciliar. Consultar una fecha distinta no transforma esos movimientos en cobros de hoy. No se presenta esta tarjeta como un total conciliado ni como ingreso neto.
- **Citas con saldo pendiente** cuenta cada cita una vez cuando tiene un cargo vigente con saldo positivo, dentro de la fecha consultada. Excluye cargos anulados y reservas sin cargo generado; la tarjeta explicita ese alcance. En la tabla una reserva todavía sin cargo muestra **Sin cargo**, sin inventar deuda ni saldo cero.
- Los mapas de etiquetas y colores son de presentación. Un código desconocido conserva su texto original con estilo neutro. Se mantienen los cuatro medios reales: Efectivo, Tarjeta, Transferencia y Otro; el backend vigente no admite Yape/Plin.
- Las solicitudes resuelven paciente e importe a partir de cargos y movimientos del contexto. Si la operación no está disponible, muestran **Operación #xxxxxxxx**. Los valores internos de selects conservan sus códigos e identificadores para enviar exactamente el contrato existente.
- CSS propio, importado desde `BillingView.tsx`, con selectores bajo `.billing-panel`. Usa paleta, tipografía, radios, espaciado, foco y colores semánticos de la [fase 1](REDISENO_FASE_1.md). La grilla adaptable es una decisión de composición para este flujo; no se atribuyen medidas nuevas a Figma.

## Accesibilidad

Se conservan nombres accesibles de controles existentes, etiquetas y anuncios de error/resultado. Las tablas tienen nombre, `caption`, `scope="col"`/`scope="row"` y contenedores con foco para desplazamiento por teclado. La selección utiliza `aria-pressed`, borde e indicador además de color. Estados, saldo cancelado e indisponibilidad tienen texto explícito. El foco usa el token compartido de 3 px.

Cálculo sRGB de los pares usados, con umbral AA de texto normal 4,5:1: éxito **4,79:1**, advertencia **4,84:1**, peligro **5,91:1**, información **5,57:1**, neutro **8,88:1**, texto secundario sobre Surface **7,47:1**, texto de botón primario **11,02:1** y de peligro **6,38:1**. Es una comprobación de pares de colores, no una auditoría integral del render.

## Pruebas y comprobaciones

Desde `frontend/`:

- `npm test`: **105 pruebas aprobadas, 13 archivos, cero fallos**. Incluye los cambios concurrentes presentes en el árbol en el momento de ejecutar. No fue necesario repetir la prueba de login.
- `npm run build`: **correcto**, tanto TypeScript como empaquetado Vite.
- `git diff --check`: **correcto**.

`tests/billing.test.tsx` pasa de **5 a 13 pruebas**. Se mantienen las cinco originales, sus nombres accesibles y sus aserciones de permisos, generación por cita, modalidad gratuita, reintento idempotente y sesión común. No fue necesario sustituir ninguna expectativa basada en UUID. Se refuerza el reintento fallido para comprobar que no aparece un mensaje de éxito.

Las ocho pruebas nuevas cubren: orden y motivos de indisponibilidad sin consultas adicionales; selección desde fila y pago hasta saldo cero tras refrescar contexto; métricas por sesión/fecha y deduplicación con cierre; nombres de pacientes, identificadores abreviados, ausencia de UUID completos, etiquetas, solicitud con contrato original y prohibición de aprobar solicitud propia; medios traducidos con valor de API y referencia obligatoria; cierre fallido sin éxito falso y con datos conservados; códigos desconocidos; cierre correcto con resumen conservado, historial y reporte.

## Archivos de esta tarea

- `frontend/src/features/billing/components/BillingView.tsx`: composición, etiquetas, selección, tarjetas y tablas; conserva las operaciones existentes y los estilos de botones aplicados en fase 1.
- `frontend/src/features/billing/billing.css`: nuevo CSS local que consume los tokens compartidos.
- `frontend/tests/billing.test.tsx`: cobertura anterior conservada y ampliada.
- `docs/ui-ux/REDISENO_FASE_3.md`: este documento, añadido por la entrega explícitamente solicitada.

## Riesgos y verificación pendiente

- Chromium headless no pudo arrancar por la restricción del entorno: `sandbox_host_linux.cc: Operation not permitted`. No se obtuvieron capturas ni se verificaron visualmente los viewports 1360×860/1366×768, zoom, fuente efectiva o Firefox. Queda pendiente esa revisión y una auditoría Axe en navegador; no se declara fidelidad visual exacta ni conformidad integral AA.
- Los subtotales dependen de los datos cargados y pueden quedar incompletos hasta consultar el resumen de la sesión; esta limitación se comunica junto a la cifra.
- No se ejecutaron pruebas de backend ni operaciones con una base real: no hubo cambios allí. Se mantienen los límites previos de devoluciones completas e idempotencia en memoria durante la vista.
- No se iniciaron servicios persistentes, no se añadieron dependencias y no se hizo commit. Los cambios ajenos y de fase 1 se conservaron.

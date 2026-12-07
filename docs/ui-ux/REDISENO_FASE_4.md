# Rediseño — fase 4: Agenda y citas, Administración y Pacientes

Fecha: 05/12/2026. Rama: `rediseno-ui`. Aplicado sobre las fases 1–3 presentes en el árbol de trabajo, sin commit. Se conservan esos cambios, incluido el estilo de las acciones peligrosas de la fase 1. Caja se consultó como referencia: sus componentes, CSS y pruebas permanecen idénticos a los encontrados al iniciar esta tarea, comprobados mediante SHA-256.

## Antes y después

| Antes | Después |
|---|---|
| Saludo repetido en Citas y pestaña «Dashboard» | Título **Agenda y citas**, con el mismo ID y foco, subtítulo según rol y pestañas **Agenda**, **Sala de espera y atención**, **Resumen del día** |
| Sin conexión visible con el recorrido de Inicio | Cuatro tarjetas de resumen y franja **Ciclo de la cita**: Programada → En espera → En atención → Atendida, más Cancelada / Ausente / Retiro |
| Agenda como tarjetas y acciones con apariencia de enlace | Tabla con intervalo horario, paciente, servicio/profesional, consultorio, modalidad, importe PEN a la derecha, estado y botones secundarios o de peligro |
| Reserva como columna larga | Tres grupos numerados visibles y resumen de paciente, servicio, profesional, consultorio, modalidad/importe y fecha/hora antes de **Programar cita**; horarios conservados como radios con apariencia de chips |
| Espera y atención con acciones pequeñas | Tablero de dos columnas, contadores, tiempo de espera destacado e icono, botones de inicio/retiro/finalización |
| Conteos aislados en el resumen | Tarjetas y barras horizontales CSS por estado, siempre acompañadas por etiquetas y cantidades en texto |
| Roles asignados como ADM / REC / CAJ / PRO y filas desalineadas | Badges en español, mapa compartido con la cabecera y celdas centradas verticalmente |
| Pacientes como pila de botones | Tabla de Código, Nombre, Documento y Acción, con contador de resultados de la página y selección explícita |
| Disponibilidad casi vacía sin recurso | Icono y explicación del propósito de los turnos, su relación con las reservas de Recepción y cómo elegir profesional/consultorio |

## Decisiones y alcance

- **Consultas y operaciones conservadas:** no se modifican endpoints, parámetros, disparadores de consulta, CSRF, versiones, idempotencia, validaciones, confirmaciones ni mensajes existentes de éxito/error. Se mantienen `can(...)`, el límite de `profesionalAsignadoId` y las condiciones de llegada/ausencia. El error existente «No pudimos cargar el dashboard.» permanece por la restricción explícita sobre mensajes de error; los títulos, la pestaña, la carga y el botón de actualización se traducen.
- **Métricas sin llamadas nuevas:** en Agenda se cuentan los registros ya cargados; en Resumen se usa `dashboard`. En Sala, espera y atención provienen de `attention`; total y atendidas conservan el ámbito de la agenda. Una única línea de contexto para el grupo indica la fecha en español y «según filtros aplicados». En Sala explicita que total/atendidas proceden de la agenda y espera/atención se filtran por profesional. La sala no admite filtros de servicio/consultorio: no se mezclan sus cifras como si compartieran ese alcance.
- **Datos pendientes o desactualizados:** se guarda únicamente una marca local de la selección que produjo cada respuesta válida. Mientras se carga otra selección o falla su consulta, las tarjetas muestran «—»; las filas/tablero/resumen anteriores no se presentan bajo la fecha o los filtros nuevos. Cero se muestra cuando la consulta completada devuelve cero. No se añaden reintentos automáticos ni se convierte un error en éxito o en una lista vacía confirmada.
- **Ciclo orientativo:** Retiro se presenta como cierre de una cita en espera, sin añadir un estado al backend. La relación Admisión → Llegada y espera → Atención → Caja conecta con Inicio sin navegar ni conceder permisos.
- **Reserva:** los tres grupos se muestran juntos, sin un asistente ni bloqueos nuevos. Los valores iniciales, la selección de modalidad y las reglas de limpieza de horario siguen siendo los existentes. El resumen refleja esos mismos valores y no valida ni envía por otra vía.
- **Pacientes:** se muestran código, nombre y documento ya incluidos en la respuesta. El contador pertenece a la página, no inventa un total global. La acción visible «Editar paciente» conserva exactamente su nombre accesible anterior `Código · Nombres Apellidos` y `aria-pressed`, también al seleccionar.
- **Roles:** se extrae el mapa de presentación vigente de la cabecera a `identity/lib/roleLabels.ts`; cabecera y panel lo comparten. Los códigos internos, las casillas y los datos enviados permanecen iguales. No se amplía la tarea al resto de formularios o historiales.

## Estilos y accesibilidad

`appointments.css` se importa desde `AppointmentsWorkspace.tsx`, con selectores limitados a `.appointments-workspace` y variables de la fase 1. Se utiliza la tipografía de cabecera común a Caja, paleta, radios y controles existentes. La agenda ocupa el ancho disponible y la reserva queda debajo; en escritorio los tres grupos de reserva forman columnas. La composición adapta columnas en los puntos existentes de 1050/680 px; son decisiones de implementación, no medidas nuevas atribuidas a Figma.

El único añadido a `styles.css` es un bloque final de ocho reglas limitadas a `.roles-panel`: alineación de tablas, márgenes de badges, encabezados de fila y selección de pacientes, y espaciado del vacío de disponibilidad. Son ajustes mínimos de los dos directorios y el panel que ya consumen ese archivo; el CSS de citas permanece en su archivo propio. No hay cambios de tokens ni selectores de Caja.

Las pestañas tienen IDs, `aria-controls`, `aria-selected`, tabulación itinerante y paneles con `aria-labelledby`. Flechas izquierda/derecha recorren circularmente; Inicio/Fin seleccionan extremos. Los tres paneles existen para que las referencias sean válidas, con contenido montado solo para la vista activa y paneles inactivos ocultos. El título conserva `id="citas-title"`, `tabIndex={-1}`, ref y foco inicial.

Las tablas tienen caption y encabezados `scope="col"`/`scope="row"`; sus contenedores permiten desplazamiento por teclado. La selección usa texto y borde además de color. Estados, cantidades y tiempos son texto real; los iconos y barras son decorativos. Se conserva el foco visible compartido y el foco de los chips de radio, y se respeta `prefers-reduced-motion`. Los colores se reutilizan de los pares de la fase 1; la revisión renderizada de contraste y conformidad integral AA queda pendiente.

## Archivos de esta fase

- `frontend/src/features/appointments/components/AppointmentsWorkspace.tsx`: composición de citas, pestañas, tabla, reserva, tablero, métricas y barras.
- `frontend/src/features/appointments/appointments.css`: CSS local nuevo.
- `frontend/src/features/identity/components/RolesPanel.tsx`: badges traducidos.
- `frontend/src/features/identity/components/SessionView.tsx`: importación del mismo mapa compartido, sin cambiar navegación ni Inicio.
- `frontend/src/features/identity/lib/roleLabels.ts`: mapa de nombres reutilizado.
- `frontend/src/features/administration/components/BuscarPacientesPanel.tsx`: tabla, acción y contador por página.
- `frontend/src/features/administration/components/DisponibilidadPanel.tsx`: vacío explicativo.
- `frontend/src/app/styles.css`: bloque administrativo mínimo descrito arriba.
- `frontend/tests/appointments.test.tsx`, `roles.test.tsx`, `editar-pacientes.test.tsx`, `disponibilidad.test.tsx`: ajustes y cobertura descritos abajo.
- `frontend/tests/a11y/auditar.mjs`: selectores equivalentes para la nueva semántica y textos.
- `docs/ui-ux/REDISENO_FASE_4.md`: esta entrega.

## Pruebas y justificación de ajustes

- Las expectativas de **Atención**, **Dashboard** y **Dashboard operativo** pasan a los nombres completos en español solicitados. Se conserva la comprobación de la vista, las operaciones HTTP y sus versiones; no se eliminan escenarios. La prueba del resumen delimita sus cifras al panel porque ahora también existe un resumen superior y comprueba además que **Actualizar resumen** vuelve a consultar.
- La programación original también verifica el cuerpo completo enviado. Se añaden seis pruebas de citas: foco, referencias/tabulación/teclado y carga diferida; tabla y métricas sin consultas adicionales; pasos y sincronización de la reserva; consulta fallida sin cifras/filas de otra fecha; capacidades/vínculo en el tablero; envío fallido conservando selección y sin éxito falso. Se verifican cantidades por estado y Axe en tabla, tablero y resumen además del caso inicial existente.
- Roles añade un caso de los cuatro nombres en español, cuenta sin roles, acción original y Axe. La prueba existente de búsqueda de pacientes conserva la selección por su nombre accesible y agrega encabezados, documento, contador y estado seleccionado. Disponibilidad agrega la explicación inicial y su retirada al elegir recurso.
- El script de auditoría real cambia las pestañas, la lista de pacientes por su tabla y la tarjeta de agenda por su primera fila de datos. La selección de paciente usa su nombre accesible conservado, ya que el texto visible del botón ahora es la acción. Se mantienen recorridos y auditorías; no se toca su flujo de Caja. El script se comprueba sintácticamente, pero no se ejecuta contra servicios reales.

Verificación final desde `frontend/`:

- `npm test`: **119 pruebas aprobadas, 13 archivos, cero fallos**. No fue necesario repetir login por su espera de un segundo. Una ejecución intermedia detectó una carrera en la prueba nueva del resumen de reserva: se corrigió para esperar los valores inicializados por el catálogo antes de mantener las mismas aserciones.
- `npm run build`: **correcto**, TypeScript y Vite.
- `node --check tests/a11y/auditar.mjs`: **correcto**.
- `git diff --check`: **correcto**.
- Comparación SHA-256 de componente, CSS y pruebas de Caja respecto del inicio: **sin cambios**.

## Riesgos y comprobaciones pendientes

Chromium headless no pudo arrancar: `sandbox_host_linux.cc: Operation not permitted`. No se obtuvieron capturas ni se verificaron visualmente 1360×860/1366×768, fuente efectiva, zoom, contraste renderizado o Firefox. Axe se ejecutó en jsdom con contraste desactivado; no equivale a certificación AA ni a fidelidad píxel a píxel. Queda pendiente el recorrido visual con backend.

Las cifras son instantáneas de las consultas existentes y no se actualizan en tiempo real; sus ámbitos se explicitan en la línea de contexto del grupo. El indicador de espera conserva su reloj local existente. No se ejecutan pruebas backend porque no se modifica esa capa. No se inician servicios persistentes, no se añaden dependencias ni se hace commit.


## Ajuste de densidad tras revisión visual a 1366×768

La revisión del usuario, con backend, encontró que las tarjetas (aproximadamente 160 px) y el ciclo (aproximadamente 155 px) desplazaban las citas fuera de la primera pantalla. Se compactan únicamente el componente y CSS de `features/appointments/**`; además se ajustan sus pruebas y este documento. No se modifica `styles.css`, Administración, Pacientes, Inicio ni Caja en esta revisión.

- **Resumen:** cada tarjeta coloca etiqueta y cifra en la misma fila, con padding vertical de 8 px, horizontal de 12 px y cifra de 26 px/interlineado 1,2. La altura nominal de una tarjeta de una línea pasa a unos 49 px. Se eliminan sus cuatro pies repetidos; una sola línea encima del grupo muestra, por ejemplo, **sábado, 5 de diciembre de 2026 · Agenda · según filtros aplicados**. La fecha no se divide entre líneas. El grupo conserva nombre accesible y asocia esa línea como descripción. En Sala, la línea única conserva la distinción entre los ámbitos de las métricas.
- **Ciclo:** título, flujo principal y cierres comparten una franja flex, con padding vertical de 8 px y badges existentes. La altura nominal cuando todo cabe en una fila es 44 px. Se conservan la región accesible **Ciclo de la cita**, la lista ordenada, todos los estados y **Retiro**. La explicación complementaria del recorrido queda disponible para lectores de pantalla. En anchuras menores o con zoom se permite envolver el contenido, sin altura fija ni recortes.
- **Espaciado:** se reducen también los márgenes de cabecera/resumen y los espacios internos de cabecera y filtros de Agenda, dentro del CSS local. El objetivo es dejar visible el encabezado **Agenda del día** y la primera cita a 1366×768; las alturas anteriores son cálculos de las reglas CSS, no mediciones de una captura nueva.
- **Reserva:** se reutiliza un formato `Intl.DateTimeFormat('es-PE')` con zona `America/Lima`, día de semana, día, mes y año. El resumen muestra **martes, 13 de octubre de 2026 · Elige un horario**, por ejemplo. La conversión se limita a presentación y maneja fecha vacía; inputs, estado, parámetros y cuerpo enviado conservan `AAAA-MM-DD`.

`tests/appointments.test.tsx` mantiene las aserciones de cantidades, permisos, accesibilidad, ausencia de consultas nuevas y el cuerpo ISO completo de programación. Se adapta la expectativa de fecha visible al formato solicitado y se comprueba además que el input conserva su valor ISO. La expectativa anterior de dos pies de Sala se sustituye por una sola explicación que mantiene explícitos ambos ámbitos. Se añade una prueba de contexto único, fecha española, atributo `datetime`, descripción accesible y filtro ISO; no se elimina ningún escenario.

Verificación de esta revisión: `npm test` **120 pruebas aprobadas / 13 archivos**; `npm run build` **correcto** (TypeScript y Vite); `git diff --check` **correcto**. Login pasó sin repetición. Comparación de hashes respecto del comienzo de esta revisión: solo cambian `AppointmentsWorkspace.tsx`, `appointments.css`, `tests/appointments.test.tsx` y este documento; Caja y el resto del frontend se conservan.

La validación visual del resultado corregido a 1366×768 continúa pendiente: no se obtuvieron nuevas capturas propias en esta revisión. Se mantiene la limitación de Chromium del entorno descrita arriba. No se añaden dependencias, llamadas a API, cambios de permisos o servicios persistentes ni se hace commit.

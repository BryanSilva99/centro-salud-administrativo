# T-04 · Auditoría Axe en navegador real (EV-04, RNF-08)

La auditoría separada `frontend/tests/a11y/auditar.mjs` usa Playwright y
`@axe-core/playwright` sobre la aplicación completa y su API real. Analiza WCAG
2.0/2.1 A y AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) a **1366 × 768**,
con contraste activo, fuentes cargadas y zona America/Lima. No excluye elementos
ni reglas. Las pruebas existentes de Vitest/jsdom conservan su configuración.
Cero hallazgos automáticos no significa accesibilidad completa ni certificación.

## Reproducción local y protección de credenciales

Usar exclusivamente un **Compose local aislado**, con ADM inicial aprovisionado
según [Docker](DOCKER.md), y cargar [Datos demo](DATOS_DEMO.md) por la API. No
ejecutar contra Render ni contra datos reales. El ejecutor rechaza hosts distintos
de loopback, aun si `BASE_URL` se configura por entorno. No iniciar auditorías en
paralelo: la prueba provoca una carrera de reserva real y modifica su propio
escenario ficticio.

Desde `frontend`, instalar dependencias con `npm ci` y los navegadores con
`npx playwright install chromium firefox`. Si faltan bibliotecas del sistema,
seguir los prerrequisitos de Playwright para el equipo. Los binarios no van al repo.

Variables:

| Variable | Uso |
|---|---|
| `BASE_URL` | Origen local del frontend, por ejemplo `http://localhost:8088`. |
| `ADMIN_IDENTIFIER`, `ADMIN_PASSWORD` | Cuenta ADM del Compose de pruebas. |
| `REC_IDENTIFIER`, `CAJ_IDENTIFIER`, `PRO_IDENTIFIER` | Cuentas demo correspondientes, PRO vinculado a su ficha. |
| `DEMO_PASSWORD` | Contraseña común que se usó en el cargador demo; solo en memoria. |
| `REC_PASSWORD`, `CAJ_PASSWORD`, `PRO_PASSWORD` | Opcionales: sustituyen la común para cada rol. |
| `DEMO_FECHA` | Misma fecha futura de la carga demo, `YYYY-MM-DD`; próximo lunes por defecto. Debe tener turnos y huecos libres. |
| `A11Y_FASE` | `antes` o `despues` (predeterminado). Selecciona la carpeta de evidencia. |
| `A11Y_BROWSER` | `chromium` (predeterminado) o `firefox`. |

Ejemplo en Bash, dentro de un subshell para no conservar secretos al terminar.
Si el shell habitual es zsh, abrir primero `bash`. Los identificadores se piden
también por entorno; ninguna contraseña se pega en el comando, historial o archivo:

```bash
(
  set +x
  export BASE_URL='http://localhost:8088'
  export DEMO_FECHA='2026-12-07' # Cambiar por la fecha futura cargada.
  IFS= read -r -p 'Identificador ADM: ' ADMIN_IDENTIFIER
  IFS= read -r -s -p 'Contraseña ADM: ' ADMIN_PASSWORD; printf '\n'
  IFS= read -r -p 'Identificador REC: ' REC_IDENTIFIER
  IFS= read -r -p 'Identificador CAJ: ' CAJ_IDENTIFIER
  IFS= read -r -p 'Identificador PRO: ' PRO_IDENTIFIER
  IFS= read -r -s -p 'Contraseña común demo: ' DEMO_PASSWORD; printf '\n'
  export ADMIN_IDENTIFIER ADMIN_PASSWORD REC_IDENTIFIER CAJ_IDENTIFIER PRO_IDENTIFIER DEMO_PASSWORD
  A11Y_FASE=despues A11Y_BROWSER=chromium npm run a11y
  A11Y_FASE=despues A11Y_BROWSER=firefox npm run a11y
)
```

El cargador demo se ejecuta desde la raíz **antes** de la auditoría con las mismas
variables ADM/DEMO, `BASE_URL` y `DEMO_FECHA`: `node infra/demo/cargar-demo.mjs`.
Se crean sesiones independientes por rol con login real y CSRF. No se reintenta
login ni escrituras; solo el GET de salud. Una cuenta inexistente aleatoria produce
el error de login sin consumir intentos de las cuentas demo. Cookies y contraseñas
permanecen en memoria: no se guardan trazas, vídeo, storageState ni respuestas de
autenticación. Los JSON omiten valores de inputs y sustituyen las credenciales
del entorno también en los mensajes de error.

El ejecutor añade un paciente ficticio CE con prefijo AXE, provoca un duplicado de
documento demo y crea una cita propia para comprobar éxito y pago de S/1. Antes de
la reserva exitosa, un segundo cliente ocupa el mismo horario: la UI debe recibir
**409** real. Esa reserva concurrente se cancela por API en `finally`. Se conservan
el paciente y la cita/cargo/pago propios como evidencia funcional; repetir consume
otro hueco y añade otro paciente/pago, no es un cargador idempotente. No cambia
cuentas, roles, turnos ni los pagos originales de la demo y no cierra la caja.
Eliminar el proyecto/volumen aislado al terminar, nunca el Compose habitual.

Cada JSON registra motor/versiones, fecha, tags, reglas aprobadas/no aplicables,
violaciones e indeterminados con nodos/estilos para su revisión. `resumen.json`
solo se genera tras completar **todos** los estados. La salida es no cero ante
un fallo de recorrido o una violación critical/serious; moderate/minor e incomplete
se conservan y necesitan revisión, no se convierten en aprobados.

## Estados auditados

| Rol | Pantallas / estados |
|---|---|
| Anónimo | Login vacío y error de autenticación real. |
| REC | Inicio; pacientes lista, edición, registro, duplicado y resultado; agenda; diálogos de reprogramación y cancelación sin confirmar; programación con horario, conflicto real y resultado; dashboard operativo. |
| PRO | Inicio, agenda propia y sala de espera/atención. |
| CAJ | Inicio, lista de cargos, formulario de pago, resultado/saldo y resumen previo al cierre. |
| ADM | Inicio, directorio de usuarios y edición de cuenta/roles sin guardar. |

## Ejecución y resultados — 5 de diciembre de 2026

Campañas completas contra **Compose `axe-t04`, localhost:8097**, sin Render,
con PostgreSQL/Java/Nginx reales y los datos de `cargar-demo.mjs` para
**2026-12-07**. El primer ADM se aprovisionó con la herramienta bootstrap existente;
la carga demo y las reservas, duplicado, cancelación de carrera y pago auditados
usaron exclusivamente HTTP con CSRF y los permisos de cada cuenta. El día futuro
impide llegada/atención: la sala de espera PRO se auditó vacía, sin falsear el reloj.

Versiones ejecutadas: Node **26.13.1**, Playwright **1.65.2**,
`@axe-core/playwright` y motor Axe **4.14.1**, Chromium **159.0.8154.6**,
viewport **1366 × 768**. Vitest conserva Axe **4.13.0** y sus pruebas originales.
El primer estado inicial tiene timestamp `2026-12-05T06:38:20.613Z`; el primer
estado final, `2026-12-05T07:03:13.959Z`. Los JSON registran el resto de timestamps.

La tabla cuenta **reglas infringidas por estado**, sumadas en 26 escaneos; no son
26 defectos independientes. Una regla puede afectar varios nodos. Hubo **dos
causas de nombres accesibles**, con **29 incidencias de nodo → 0**.

| Impacto / resultado | Antes | Después |
|---|---:|---:|
| Critical | 0 | 0 |
| Serious | 26 | 0 |
| Moderate | 0 | 0 |
| Minor | 0 | 0 |
| Nodos con violación | 29 | 0 |
| Indeterminados (regla/nodo por estado) | 36 | 12 |
| Estados completados | 26 | 26 |

Todas las infracciones pertenecían a `label-content-name-mismatch` (WCAG 2.1,
2.5.3, A). **Color-contrast se ejecutó en cada estado**, sin desactivarlo ni
excluir nodos: no detectó infracciones antes ni después. Los 12 indeterminados
finales siguen en los JSON y se revisan a continuación; no se cuentan como pases.

Evidencia: [resumen inicial](evidencias/axe/antes/chromium/resumen.json) y
[resumen final](evidencias/axe/despues/chromium/resumen.json), más un JSON por cada
estado en ambas carpetas. La campaña inicial terminó con código 1 por serious;
la final con código **0** tras completar todos los estados.

| Estado (JSON final) | Rol | Serious antes→después | Indeterminados antes→después |
|---|---|---:|---:|
| [login-vacio](evidencias/axe/despues/chromium/login-vacio.json) | anónimo | 1→0 | 0→0 |
| [login-error](evidencias/axe/despues/chromium/login-error.json) | anónimo | 1→0 | 0→0 |
| [inicio-rec](evidencias/axe/despues/chromium/inicio-rec.json) | REC | 1→0 | 2→1 |
| [pacientes-lista](evidencias/axe/despues/chromium/pacientes-lista.json) | REC | 1→0 | 1→0 |
| [pacientes-edicion](evidencias/axe/despues/chromium/pacientes-edicion.json) | REC | 1→0 | 1→0 |
| [pacientes-registro](evidencias/axe/despues/chromium/pacientes-registro.json) | REC | 1→0 | 1→0 |
| [pacientes-registro-error](evidencias/axe/despues/chromium/pacientes-registro-error.json) | REC | 1→0 | 1→0 |
| [pacientes-registro-resultado](evidencias/axe/despues/chromium/pacientes-registro-resultado.json) | REC | 1→0 | 1→0 |
| [agenda](evidencias/axe/despues/chromium/agenda.json) | REC | 1→0 | 2→1 |
| [citas-reprogramacion-dialogo](evidencias/axe/despues/chromium/citas-reprogramacion-dialogo.json) | REC | 1→0 | 3→2 |
| [citas-cancelacion-dialogo](evidencias/axe/despues/chromium/citas-cancelacion-dialogo.json) | REC | 1→0 | 3→2 |
| [citas-programacion](evidencias/axe/despues/chromium/citas-programacion.json) | REC | 1→0 | 2→1 |
| [citas-conflicto](evidencias/axe/despues/chromium/citas-conflicto.json) | REC | 1→0 | 2→1 |
| [citas-programacion-resultado](evidencias/axe/despues/chromium/citas-programacion-resultado.json) | REC | 1→0 | 2→1 |
| [dashboard-rec](evidencias/axe/despues/chromium/dashboard-rec.json) | REC | 1→0 | 1→0 |
| [inicio-pro](evidencias/axe/despues/chromium/inicio-pro.json) | PRO | 1→0 | 2→1 |
| [agenda-pro](evidencias/axe/despues/chromium/agenda-pro.json) | PRO | 1→0 | 1→0 |
| [atencion-pro](evidencias/axe/despues/chromium/atencion-pro.json) | PRO | 1→0 | 1→0 |
| [inicio-caj](evidencias/axe/despues/chromium/inicio-caj.json) | CAJ | 1→0 | 2→1 |
| [caja-cargos](evidencias/axe/despues/chromium/caja-cargos.json) | CAJ | 1→0 | 1→0 |
| [caja-registro-pago](evidencias/axe/despues/chromium/caja-registro-pago.json) | CAJ | 1→0 | 1→0 |
| [caja-pago-resultado-saldo](evidencias/axe/despues/chromium/caja-pago-resultado-saldo.json) | CAJ | 1→0 | 1→0 |
| [caja-resumen-cierre](evidencias/axe/despues/chromium/caja-resumen-cierre.json) | CAJ | 1→0 | 1→0 |
| [inicio-admin](evidencias/axe/despues/chromium/inicio-admin.json) | ADM | 1→0 | 2→1 |
| [usuarios-lista](evidencias/axe/despues/chromium/usuarios-lista.json) | ADM | 1→0 | 1→0 |
| [usuarios-edicion-roles](evidencias/axe/despues/chromium/usuarios-edicion-roles.json) | ADM | 1→0 | 1→0 |

### Correcciones mínimas

- **Marca en login y sesión:** retirar el `aria-label` que reemplazaba el nombre
  visible por «Centro de Salud, inicio», omitiendo «Sistema Administrativo».
  El enlace conserva `href=/` y obtiene ahora su nombre de todo el texto visible.
  Evita una discrepancia para lectores de pantalla/control por voz y no cambia
  destino, diseño ni contenido.
- **Menú de usuarios:** retirar el nombre alternativo «Administrar cuentas y
  roles» / «Administrar roles», que no incluía el texto visible «Usuarios y roles».
  Se conserva el filtrado por permisos y la acción original. Sus pruebas funcionales
  ahora consultan el nombre visible; las pruebas Axe de Vitest se mantienen.
- **Avatar del encabezado:** añadir `role=img` al span etiquetado como cuenta.
  `aria-label` no estaba bien soportado en un span de rol genérico. El nombre de
  la cuenta se conserva para tecnología asistiva y desaparecen los **24** casos
  `aria-prohibited-attr` indeterminados. No hubo cambio de estilo.

No fue necesario cambiar CSS, colores Figma, lógica de negocio ni backend.
No quedaron moderate/minor detectados que requirieran una excepción.

### Revisión de todos los indeterminados

Se inspeccionaron los nodos, su marcado y los estilos efectivos guardados en
`revision` de cada JSON, y recortes reales de los tres símbolos en Chromium.
Los recortes temporales no incluyen credenciales. Se calculó el contraste WCAG
sobre los colores sólidos efectivos (luminancia sRGB); esto revisa esos casos,
no sustituye una medición general de accesibilidad ni convierte el resultado
`incomplete` de Axe en `pass`.

| Regla / nodo | Estados finales | Revisión y decisión |
|---|---|---|
| `color-contrast`: `●` decorativo en badge | Los cuatro `inicio-*` (4) | Axe informa `nonBmp` por contenido solo simbólico. El punto está oculto con `aria-hidden=true` y acompañado por «Sesión iniciada»; no comunica estado solo por color. Verde `#15803d` sobre `#f0fdf4`: **4.79:1**. Se ve sin recorte y el texto adyacente pasa. No se detecta defecto en este estado; se conserva el indeterminado. |
| `color-contrast`: flecha `→` del botón | `agenda`, ambos diálogos y los tres `citas-programacion`/`citas-conflicto`/resultado (6) | Mismo motivo `nonBmp`. La flecha es decorativa, `aria-hidden=true`; la acción tiene el texto «Programar cita». `#fffdfb` sobre `#2d3a5e`: **11.02:1**. El recorte muestra la flecha y el texto legibles. No se detecta defecto; permanece registrado. |
| `label-content-name-mismatch`: botón `×` | Los dos diálogos (2) | Axe no decide si el glifo pertenece al nombre. El botón es un control nativo con nombre «Cerrar», representa el cierre convencional y conserva su acción. `#355c4d` sobre blanco: **7.53:1**; se verificó su representación en el diálogo. No se considera una etiqueta textual contradictoria. Permanece indeterminado; Escape/foco se tratan por separado en la revisión de teclado. |
| `aria-prohibited-attr`: avatar | 24 estados iniciales, **0** finales | Era un problema real de marcado: corregido con rol explícito; no se descartó como falso positivo. |

Los cuatro grupos cubren **36** indeterminados iniciales y **12** finales. No hay
indeterminados adicionales omitidos ni exclusiones para ocultar estos símbolos.

### Verificaciones y pendientes

- `npm test`: **12 archivos, 86 pruebas correctas**, incluidas las de Axe/jsdom.
  Una ejecución intermedia falló en la prueba preexistente de invalidación de
  sesión por `visibilitychange`; la repetición completa pasó, sin modificar esa
  prueba ni el manejo de sesión. Se conserva como posible intermitencia a vigilar.
- `npm run build`: correcto (TypeScript y Vite). `node --check` del ejecutor y
  `git diff --check`: correctos. Imágenes Compose reconstruidas y tres servicios
  saludables durante la auditoría. Se retiraron después los contenedores, red y
  volumen exclusivos de `axe-t04`, conservando el Compose habitual. No se tocó
  Java/backend; no correspondía Maven.
- **Firefox:** el binario Playwright **159.0** descargado como fallback Ubuntu
  24.04 en CachyOS/Arch cerró su proceso Web Content (`segfault` en `libxul.so`)
  tras el primer escaneo. No completó login/recorrido; el intento parcial no se
  presenta como campaña ni se incluye en la tabla. El ejecutor permite repetirlo
  con `A11Y_BROWSER=firefox` en un entorno compatible. Chromium empaquetado tampoco
  equivale por sí solo a comprobar Chrome estable instalado del usuario.
- **Teclado pendiente:** el código de los diálogos ARIA no implementa Escape ni
  contención de foco; las pestañas no implementan navegación con flechas/Home/End.
  Los errores de negocio se muestran como alertas generales, no asociados siempre
  a cada campo. Son brechas que Axe no resolvió con estos escaneos. Requieren
  revisión funcional específica; se documentan respetando el alcance de cambios
  de marcado sin alterar interacciones. No se afirma RNF-08 íntegramente cumplido.
- Faltan los recorridos humanos en **Chrome y Firefox estables**, ayudas técnicas,
  zoom y teclado del checklist siguiente. No se declara accesibilidad completa.
  La sala de espera poblada y los cambios de estado de atención necesitan otra
  ejecución el mismo día que las citas, según las reglas de los datos demo.

## Verificación manual pendiente — ejecutar en ambos navegadores

Registrar navegador, versión, fecha, rol y resultado de cada punto a 1366 × 768.
Usar exclusivamente las fichas ficticias y las cuentas del escenario de demo.
No marcar estas casillas a partir del resultado de Axe:

- [ ] **Login:** Tab/Shift+Tab recorren identificador, contraseña, mostrar/ocultar
  y envío en orden lógico; foco visible. Enter envía; Espacio activa mostrar.
  El error se anuncia y se puede corregir sin ratón.
- [ ] **Navegación:** el enlace «Saltar al contenido» aparece con foco, Enter
  llega al contenido; menú e Inicio funcionan con Enter/Espacio y sin perder foco.
- [ ] **Registro:** completar documento, nombres, nacimiento y contacto con
  teclado; comprobar select/date, obligatorios y duplicado; leer error y resultado.
  Confirmar asociación comprensible entre campo y mensaje, no solo color.
- [ ] **Edición:** elegir una ficha ficticia, recorrer campos hacia delante y
  atrás, guardar y localizar anuncio/código conservado; no modificar fichas reales.
- [ ] **Reserva:** cambiar fecha/recursos y modalidad; Tab llega a los horarios,
  flechas/Espacio seleccionan un radio, Enter reserva. Verificar orden lógico,
  foco visible y anuncio de conflicto/resultado sin perder los datos elegidos.
- [ ] **Pestañas:** recorrer Agenda, Atención y Dashboard; comprobar selección,
  orden de foco, flechas/Home/End y lectura de contenido con tecnología asistiva.
- [ ] **Diálogos:** abrir reprogramación/cancelación, comprobar foco inicial,
  Tab/Shift+Tab contenidos dentro, Escape cierra y foco retorna al disparador.
  Los diálogos actuales usan secciones ARIA: comprobar estos puntos expresamente;
  el escaneo de marcado no demuestra gestión de foco ni Escape.
- [ ] **Pago:** seleccionar cargo ficticio pendiente, revisar saldo, elegir
  importe/medio y referencia; Enter registra una sola vez; verificar anuncio,
  constancia y saldo. Ver resumen de cierre sin cerrarlo antes de la exposición.
- [ ] **Usuarios/roles:** seleccionar cuenta, navegar checkbox con Tab, cambiar
  con Espacio y salir sin guardar; no alterar permisos para superar el recorrido.
- [ ] **Legibilidad:** foco visible en todos los controles, zoom 200 %, ausencia
  de recortes/solapamientos y estados comprensibles sin distinguir colores.

## Fuentes y límites

Se sigue la [guía oficial de auditoría con Playwright y Axe](https://playwright.dev/docs/accessibility-testing).
Deque explica que los [resultados que necesitan revisión](https://docs.deque.com/devtools-for-web/4/en/devtools-scanning/)
no permiten decidir automáticamente si existe una infracción. Deben investigarse
con su contexto visual, no suprimirse.

La evidencia automática cubre estados concretos, no todas las combinaciones de
roles, permisos, mensajes, zoom o ayudas técnicas. No reemplaza lectura con lector
de pantalla ni pruebas humanas por teclado. RNF-08 permanece sujeto a ese recorrido
manual y a la revisión de los indeterminados; no se declara conformidad completa.

## Resumen para diapositiva

Se auditaron 26 estados en Chromium real, con contraste WCAG 2.0/2.1 A/AA activo.
Se recorrieron login, pacientes, citas, caja y roles sobre API y datos ficticios locales.
Las incidencias serias bajaron de 26 a 0 (29 nodos → 0), corrigiendo nombres accesibles.
Los indeterminados bajaron de 36 a 12; símbolos revisados y conservados como tales.
Reserva exitosa, conflicto 409 real y pago dejaron evidencia JSON reproducible.
Faltan teclado y navegadores estables del usuario; cero violaciones no es accesibilidad completa.

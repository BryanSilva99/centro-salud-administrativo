# Datos ficticios para la presentación

`infra/demo/cargar-demo.mjs` prepara la demostración exclusivamente mediante la API
HTTP autenticada, siguiendo los contratos de los controladores y
`SistemaIntegradoHttpTest`. No usa SQL, librerías PostgreSQL ni archivos de estado.
No modifica backend, frontend, migraciones, roles existentes o contraseñas para
forzar un escenario. Solo crea recursos propios con prefijo DEMO o cuentas `.demo`.

Se necesita Node **22 o posterior**, con `fetch` y `Headers.getSetCookie`, sin
instalar dependencias. Debe existir previamente una cuenta ADM operativa; el
cargador no intenta crear el primer administrador ni restablecer credenciales.
El aprovisionamiento inicial se explica en [Docker](DOCKER.md) y
[Render](DESPLIEGUE_NUBE.md). Esa instalación inicial es un prerrequisito separado.

## Uso

Desde la raíz, ejecutar `node infra/demo/cargar-demo.mjs` con estas variables:

| Variable | Contenido |
|---|---|
| `BASE_URL` | Origen del frontend, por ejemplo `https://centro-salud-web.onrender.com`, sin ruta, usuario, contraseña ni query. Para Compose: `http://localhost:8088`. |
| `ADMIN_IDENTIFIER` | Identificador del ADM inicial que ya existe. |
| `ADMIN_PASSWORD` | Contraseña de ese ADM, solo en memoria. |
| `DEMO_PASSWORD` | Una única contraseña para las cinco cuentas demo, 12–128 caracteres. Debe mantenerse entre ejecuciones. |
| `DEMO_FECHA` | Fecha civil `YYYY-MM-DD` en **America/Lima**. Por defecto, el próximo lunes estricto: si hoy ya es lunes, el predeterminado es el lunes siguiente. |
| `BACKEND_HEALTH_URL` | Opcional, recomendado en Render: URL pública real de la API terminada en `/actuator/health`, sin parámetros ni credenciales. |

En **Bash** (abrir `bash` si la terminal habitual es zsh), usar prompts sin eco
para las contraseñas. El bloque usa un subshell: las variables desaparecen al salir.
No pegar valores secretos en comandos, historial, archivos `.env`, capturas o Git.

```bash
(
  set +x
  export BASE_URL='http://localhost:8088'
  export DEMO_FECHA='2026-12-07' # Sustituir por la fecha real de la presentación.
  IFS= read -r -p 'Identificador ADM existente: ' ADMIN_IDENTIFIER
  IFS= read -r -s -p 'Contraseña ADM: ' ADMIN_PASSWORD
  printf '\n'
  IFS= read -r -s -p 'Contraseña común de las cuentas demo: ' DEMO_PASSWORD
  printf '\n'
  export ADMIN_IDENTIFIER ADMIN_PASSWORD DEMO_PASSWORD
  node infra/demo/cargar-demo.mjs
)
```

Para Render, cambiar `BASE_URL` al hostname real del frontend y, dentro del mismo
bloque, añadir `export BACKEND_HEALTH_URL='https://HOST-REAL-DE-LA-API/actuator/health'`.
El script se probó solo localmente, no se ejecutó contra Render en esta tarea.

### Arranque en frío y sesiones

Primero se espera `BASE_URL/health` (Nginx) y, si se indicó, `BACKEND_HEALTH_URL`
(backend). Solo estos **GET de salud** se reintentan: hasta diez intentos de 30 s
con esperas progresivas de 2–10 s. Una página HTML 200 de arranque de Render no
cuenta como salud hasta recibir `ok` o `status=UP`. No se envían credenciales a
estas sondas. `/health` del frontend no garantiza que la API esté despierta: sin
la URL adicional se avisa y la primera petición CSRF puede fallar si aún arranca.

Los demás requests tienen timeout de 210 s y **no se reintentan automáticamente**,
especialmente login y escrituras. Cada cuenta tiene su propio almacén de cookies
en memoria. Se pide CSRF antes de cada escritura, incluyendo login/logout, y se
conserva la cookie nueva cuando el servidor rota la sesión. Al finalizar se intenta
cerrar cada sesión una vez. Un fallo de autenticación detiene la carga: no agota
intentos ni cambia contraseñas. El script no imprime respuestas crudas del servidor
ni secretos en errores; sí informa método/ruta y estado HTTP.

## Estado que prepara

| Elemento | Datos |
|---|---|
| Cuentas | `recepcion.demo` REC, `caja.demo` CAJ, `dra.demo` PRO, `dr2.demo` PRO, `admin2.demo` ADM. Todas usan `DEMO_PASSWORD`; el resumen no la muestra. |
| Servicios | DEMO Medicina general S/40, DEMO Pediatría S/60 y DEMO Control S/20, cada uno de 30 minutos con modalidad Particular y Gratuita. |
| Recursos | DEMO-C1 y DEMO-C2; dos fichas Profesionales Ficticios DEMO, compatibles con los tres servicios y vinculadas a sus cuentas PRO. |
| Turnos | 08:00–21:00 (la exposición es a partir de las 18:00), desde `DEMO_FECHA` hasta el domingo de esa misma semana, para ambos profesionales y consultorios. Si se elige lunes, son 28 turnos. |
| Pacientes | Diez fichas `Paciente Ficticio 01` a `10`, apellidos `DEMOSTRACION NO REAL`, fecha de nacimiento sintética, sin teléfono ni correo. |
| Caja | Una caja abierta de `caja.demo`, fondo S/100, un pago parcial S/15 y otro completo S/60; se conserva una caja abierta existente si ya la tiene. |

Los documentos son CE de formato alfanumérico de nueve caracteres:
`DEMO00001`–`DEMO00010`. Son identificadores inventados para este escenario,
no DNI aleatorios ni datos obtenidos de personas o padrones. El backend valida
formato, no identidad. Si un documento ya corresponde a una ficha con otros
nombres, el cargador se detiene: no la sobrescribe ni la incorpora a la demo.

Agenda inicial en `DEMO_FECHA`, con todos los intervalos de 30 minutos. La mañana queda
como historial ya atendido; la tarde coincide con la exposición (18:00) para operar en vivo:

| Paciente ficticio | Hora | Profesional / consultorio | Servicio | Estado previsto el día de la demo | Saldo inicial |
|---|---|---|---|---|---:|
| 01 | 09:00 | dra.demo / DEMO-C1 | Medicina Particular | ATENDIDA | S/25 |
| 02 | 09:30 | dr2.demo / DEMO-C2 | Pediatría Particular | ATENDIDA | S/0 |
| 03 | 17:30 | dra.demo / DEMO-C1 | Medicina Particular | EN_ESPERA | S/40 |
| 04 | 18:00 | dr2.demo / DEMO-C2 | Control Particular | PROGRAMADA | Sin cargo generado |
| 05 | 18:30 | dra.demo / DEMO-C1 | Medicina Gratuita | PROGRAMADA | Sin cargo generado |
| 06 | 19:00 | dr2.demo / DEMO-C2 | Pediatría Particular | PROGRAMADA | Sin cargo generado |

Los pacientes 07–10 quedan libres. El hueco previsto para reservar en vivo es
**19:00, Profesional DEMO 1, DEMO-C1, Medicina Particular, paciente 07**. Al final
se consulta la disponibilidad real por HTTP: si ese hueco ya se ocupó, el resumen
propone otro; si no hay ninguno futuro, lo indica sin prometer una reserva válida.
Los IDs de citas/cargos y saldos impresos permiten localizarlos sin consultar SQL.

## Domingo por la noche y fase del día

1. El domingo preparar la fecha del lunes y anotar explícitamente `DEMO_FECHA`.
   Se crean recursos, reservas, caja y pagos. Se provoca una reserva solapada que
   debe devolver **409**, generando un rechazo de negocio real si OTEL está activo.
2. El lunes temprano repetir **el mismo comando, la misma fecha explícita y las
   mismas contraseñas**, preferiblemente antes de las 09:00. No dejar que el valor
   predeterminado salte al lunes siguiente. No hay otro parámetro para falsear hoy:
   `DEMO_FECHA` debe coincidir con la fecha real de Lima para ejecutar llegada/atención.
3. Se registra llegada como REC; se inicia/finaliza como cada PRO vinculado, usando
   las versiones actuales devueltas por la API. La deuda parcial no se paga para
   forzar atención. La tercera cita se deja solo con llegada. Los estados ya
   alcanzados no se repiten ni se retroceden.

El contrato impide registrar llegada en una fecha futura: no se intenta saltarlo.
Si la primera carga se realiza después de las horas previstas, **no se pueden
crear citas matutinas en el pasado**; se avisa y se omiten. Las ya creadas con
antelación sí se pueden reutilizar y avanzar ese mismo día. Las citas existentes
con otra hora se conservan y se señala la diferencia, sin reprogramarlas.

Los movimientos económicos llevan la fecha real de ejecución: si se cargan el
domingo, el pago no se fecha artificialmente el lunes. Para el reporte elegir el
rango domingo–lunes. La sesión abierta puede cruzar días según el contrato actual.
Con la caja recién creada, antes de operaciones en vivo, el efectivo esperado es
S/100 + S/15 + S/60 = **S/175**.

## Idempotencia y límites

Se busca antes de crear: cuentas y pacientes con paginación completa y coincidencia
exacta; servicios por nombre, profesionales por identificación, consultorios por
código; turnos activos que ya cubran el intervalo. Los vínculos usan la versión
actual de cuenta. Los catálogos existentes deben seguir activos/compatibles y con
las tarifas esperadas: si cambiaron, se detiene en vez de sobrescribir decisiones.

Una cita demo se identifica por paciente y fecha y se validan sus recursos/servicio/
modalidad. Se lee el contexto económico antes de crear un cargo y se leen todos
sus movimientos antes de pagar. Apertura y pagos usan claves UUID deterministas
sin archivos locales. Un reintento manual después de una respuesta perdida vuelve
a consultar estado; no reenvía automáticamente la operación incierta.

Repetir la misma fecha sin cambios conserva 5 cuentas, 10 pacientes, 6 citas,
3 cargos y 2 pagos. Cada ejecución sí inicia sesiones y busca provocar **un único
rechazo de reserva** intencionado, siempre que quede una cita activa futura. Si
ya pasaron todas las horas, no se presenta un rechazo de horario pasado como si
fuera un conflicto. No se añaden pagos para volver a producir trazas de éxito.

No es un sincronizador ni una operación atómica global. No ejecutarlo en paralelo.
No borra fichas, revierte movimientos ni restaura datos tras una demo en vivo. Los
pagos/reversiones existentes se preservan; si cambian sus cantidades se avisa.
Cargos anulados y citas canceladas/ausentes no se recrean. Si la sesión de esta
carga fue cerrada y la clave devuelve esa sesión cerrada, se avisa y no se reabre:
abrir una nueva manualmente. Si se cerró por completo el escenario, revisar la
salida antes de repetir; no hay un modo de reseteo destructivo.

La idempotencia corresponde a la fecha y claves indicadas, no a reconstruir todo
el historial: una cita trasladada a otro día no se encuentra en la agenda original.
Una cuenta existente con distinta contraseña o roles no se restablece. RF-03
(restablecimiento) y los límites de auditoría global RF-28 siguen siendo los del
backend; usar HTTP respeta la auditoría implementada, no implementa la pendiente.

## Guion corto en vivo

1. **REC** (`recepcion.demo`): mostrar la agenda, las dos atendidas y la espera.
   Reservar paciente 07 en el hueco impreso; intentar un solapamiento y mostrar
   el rechazo. Consultar SigNoz por `cita.programar`, resultado y duración.
2. **PRO** (`dra.demo`): iniciar/finalizar la cita en espera de su ficha. `dr2.demo`
   atiende solo las suyas; no usar un ADM para suplir el profesional.
3. **CAJ** (`caja.demo`): mostrar parcial de paciente 01, pagado de paciente 02 y
   cargo pendiente de paciente 03. Cobrar este último en vivo, siguiendo su ID.
   Consultar SigNoz por `pago.registrar` y trace ID; no mostrar claves de ingestión.
4. **Reversión**: CAJ solicita devolver un pago y `admin2.demo` lo aprueba. Un CAJ
   sin rol ADM recibe 403 por falta de permiso: **eso solo no demuestra separación
   solicitante/aprobador**. Para demostrar esa regla aun con permiso, el ADM inicial
   puede añadir temporalmente ADM a `caja.demo` desde Usuarios y roles; esta cuenta
   dual solicita y su propia aprobación debe fallar, mientras `admin2.demo` sí puede
   resolverla. Luego retirar el rol extra y volver a CAJ. El cargador no concede ese
   rol adicional ni ejecuta reversiones automáticamente.
5. **Cierre**: tras terminar los cobros/reversiones, contar el efectivo ficticio y
   cerrar como CAJ. El cargador nunca cierra la caja para dejar ese paso disponible.

Ver [Observabilidad SigNoz](OBSERVABILIDAD_SIGNOZ.md). La primera carga produce
trazas de reserva/pago si el backend exporta; las repeticiones producen principalmente
el rechazo y HTTP. Para rastrear la carga del domingo desde la exposición del lunes,
ampliar el rango temporal (por ejemplo últimas 24 h). Las operaciones en vivo deben
aparecer en el rango corto. Compose sin OTEL valida negocio/contratos, no recepción Cloud.

## Comprobaciones realizadas

- `node --check infra/demo/cargar-demo.mjs` y
  `node --test infra/demo/cargar-demo.test.mjs`: seis pruebas correctas de fecha Lima,
  próximo lunes, claves estables, login sin reintentos/sin secretos en errores,
  rotación de cookies/CSRF y salud con 503 o HTML 200 de arranque.
- Proyecto **Compose aislado**, datos/credenciales aleatorias de prueba, sin llamadas
  a Render. El ADM inicial se aprovisionó con la herramienta existente, separadamente;
  toda la carga demo y las consultas de verificación se hicieron por HTTP.
- Primera carga futura: 5 cuentas, 3 servicios, 2 profesionales/vínculos, 2 consultorios,
  28 turnos, 10 pacientes, 6 reservas, 1 sesión, 3 cargos y 2 pagos. Segunda carga:
  mismos IDs y cantidades; saldos 25/0/40, sin duplicar movimientos; 409 de conflicto
  esperado en cada ejecución con cita futura.
- Fecha de hoy después de la mañana: se verificó la omisión de reservas pasadas.
  Para comprobar también la fase del día sin cambiar el reloj ni el backend, la
  fixture de prueba creó por HTTP turnos y seis citas en horas de esa noche aún
  futuras, con los mismos recursos/pacientes. El cargador conservó esas horas y
  avanzó los estados: **2 ATENDIDA, 1 EN_ESPERA, 3 PROGRAMADA**. Repetir la fase
  conservó los estados, 3 cargos y 2 pagos de esa fecha sin duplicarlos.
- Se retiró únicamente el proyecto/volumen temporal. Los datos y credenciales del
  Compose habitual se conservaron. No hubo cambios de backend/migraciones/frontend,
  ni se hizo commit. No se afirma una ejecución real en Render ni capturas Cloud.

# T-05 · SigNoz Cloud — EV-05 / RNF-05

Instrumentación del backend para seguir RF-13 (reserva) y RF-21 (pago), con apoyo
al diagnóstico de RNF-04/RNF-09. No reemplaza auditoría RF-28, pruebas de carga,
concurrencia ni recuperación. No se ha desplegado esta versión ni conectado una
cuenta real de SigNoz desde esta tarea: la demostración Cloud queda pendiente de
configurar los secretos en Render y seguir el guion inferior.

## Arquitectura y elección

```mermaid
flowchart LR
    N[Nginx / mismo origen] --> H[Spring MVC: span HTTP]
    H --> F[TelemetriaFlujos: reserva o pago]
    F --> U[ProgramarCita / CajaIntegrada → RegistrarPago]
    U --> P[(PostgreSQL)]
    F --> O[Micrometer Observation / Tracing]
    H --> O
    O --> Q[BatchSpanProcessor: cola acotada]
    Q --> S[ExportadorSeguro: lista cerrada]
    S -.->|OTLP HTTP protobuf / TLS 443| C[SigNoz Cloud]
    M[Micrometer: HTTP, flujos, JVM, pool] -.->|OTLP periódico| C
    O --> L[Consola Render: trace_id / span_id]
```

Se usa el starter **oficial de Spring Boot** `spring-boot-starter-opentelemetry`
con versiones resueltas por el BOM de Boot **4.1.1**, más
`micrometer-registry-otlp`. No se utiliza el starter comunitario de instrumentación
ni el javaagent de OpenTelemetry. La decisión evita instrumentación de bytecode
y cobertura automática indiscriminada, y permite limitar volumen y exposición
en Render Free. Las dependencias mantienen el stack vigente.
[Tracing de Spring Boot 4.1](https://docs.spring.io/spring-boot/4.1/reference/actuator/tracing.html).

Boot configura SDK, propagación, Micrometer Tracing y exportador; se conservan sus
colas/procesadores nativos. Un postprocesador de entorno activa el SDK y los dos
exportadores solo si existen endpoint **y** clave, con opción de desactivarlos.
Un decorador de `SpanExporter` filtra inmediatamente antes del envío; no crea un
segundo SDK ni exportador. El dominio y los casos de uso no importan OpenTelemetry.
Las observaciones explícitas están en las dos entradas HTTP: rodean la ejecución
real, no solo la creación de un comando. Pago incluye permisos, idempotencia y
la transacción de `CajaIntegrada`, que llama a `RegistrarPago`; por tanto su duración
incluye la confirmación. Una llamada directa a los casos de uso fuera de estas
entradas no añade esos spans explícitos.

El soporte nativo aporta HTTP y métricas de Hikari/JVM. **No hay spans individuales
de JDBC/SQL**: Boot remite a Datasource Micrometer para esa instrumentación adicional.
Se evita incorporar el proxy JDBC y su captura SQL en este alcance ligero. La
duración del flujo incluye persistencia, pero no permite atribuir milisegundos a
una sentencia concreta; las métricas del pool solo indican presión/conexiones.
Boot puede exportar logs OTLP, pero requiere un puente/appender adicional para
Logback. Se elige la alternativa autorizada: correlación en consola, sin exportar
logs genéricos que podrían contener datos de excepciones.
[Observabilidad nativa de Boot 4.1](https://docs.spring.io/spring-boot/4.1/reference/actuator/observability.html).

## Datos enviados y exclusiones

| Señal | Datos conservados |
|---|---|
| Trazas HTTP | Nombre fijo `http.server.requests`, trace/span/parent, timestamps/duración y resultado técnico categórico. No se conserva ruta ni URL. |
| Reserva | Span `cita.programar`; `resultado`, `tipo_rechazo`, `modalidad` categórica en éxito. |
| Pago | Span `pago.registrar`; `resultado`, `tipo_rechazo`, `medio_pago` del enum vigente. |
| Recursos | `service.name=centro-salud-api`, `deployment.environment=render`. No añadir información de usuarios a variables de recurso. |
| Métricas | Timers de HTTP/reserva/pago, CPU, uptime, memoria JVM y conexiones Hikari activas/ociosas/pendientes. |
| Consola | Línea de operación/resultado/tipo y MDC `trace_id`/`span_id`, sin argumentos ni excepción original. No se envía por OTLP. |

Valores de `resultado`: `exito`, `rechazo_negocio`, `error_inesperado`.
`tipo_rechazo`: `ninguno`, `permisos`, `conflicto_horario`, `sobrepago`, `validacion`,
`estado`, `referencia`. La modalidad libre del catálogo puede ser un UUID o texto:
no se envía; se deriva únicamente `con_cargo`/`sin_cargo` de la condición económica,
sin exportar el importe. El medio admite EFECTIVO/TARJETA/TRANSFERENCIA/OTRO o
`desconocido` si falta. Una reserva rechazada no publica modalidad libre.

Se eliminan todos los demás atributos de spans, nombres arbitrarios, eventos,
enlaces y descripciones de estado: **sin nombres, documentos, IDs de pacientes u
otros registros de negocio, importes, referencias de pago, cookies, Authorization,
cabeceras de sesión, cuerpos, URL/query strings, parámetros ni texto SQL**.
El filtro de métricas elimina rutas, excepciones y etiquetas arbitrarias; solo
retiene las categorías de negocio y, para memoria JVM, las etiquetas técnicas
`area`/`id` de sus pools de memoria. Ese `id` es el nombre del pool JVM, nunca el
identificador de una entidad. Las métricas no llevan trace/span IDs como etiquetas.
Los exemplars técnicos, si los aporta Micrometer, sirven para enlazar trazas.

Los rechazos esperados se relanzan intactos para conservar la respuesta del negocio,
pero sin llamar a `Observation.error`: se exportan con estado `UNSET`. Un fallo
inesperado registra únicamente un error genérico y conserva estado `ERROR`, sin
mensaje ni stack originales en OTLP. Los HTTP 4xx son rechazos y los 5xx errores.
Un 403 interceptado por seguridad antes del controlador tiene solo span HTTP,
clasificado como `permisos`; no se fabrica un span de caso de uso no ejecutado.
La detección específica de sobrepago usa el mensaje fijo de la excepción vigente;
si cambia ese contrato, hay que actualizar la clasificación y su prueba.

Actuator sigue exponiendo **solo health**: no se abren metrics, env, loggers ni
endpoints nuevos. No hay cambios en sesiones, CSRF, permisos, migraciones o frontend.
La política anterior cubre la telemetría añadida y enviada a SigNoz; no convierte
los logs históricos de otras bibliotecas en un canal de datos de negocio seguro.
No habilitar DEBUG de SQL/bindings/HTTP ni añadir appenders OTLP sin revisar privacidad.

## Configuración de SigNoz Cloud y Render

En SigNoz: Settings → Ingestion, copiar **Ingestion URL** y crear/seleccionar una
ingestion key. Elegir el endpoint del workspace, no el dominio de su interfaz:

| Región | Base de ingestión |
|---|---|
| us | `https://ingest.us.signoz.cloud:443` |
| us2 | `https://ingest.us2.signoz.cloud:443` |
| eu | `https://ingest.eu.signoz.cloud:443` |
| eu2 | `https://ingest.eu2.signoz.cloud:443` |
| in | `https://ingest.in.signoz.cloud:443` |
| in2 | `https://ingest.in2.signoz.cloud:443` |

Se usa OTLP **HTTP/protobuf**, no gRPC. La autenticación es la cabecera
`signoz-ingestion-key`. No usar endpoints antiguos `ingest.signoz.io` ni cabeceras
`signoz-access-token`. Consultado el 2 de diciembre de 2026; confirmar siempre la
URL en el workspace. [Ingestión oficial SigNoz Cloud](https://signoz.io/docs/ingestion/signoz-cloud/overview/).

| Variable del backend | Valor / comportamiento |
|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Base HTTPS de la región, **sin** `/v1/traces` ni `/v1/metrics`. Se admite barra final. |
| `SIGNOZ_INGESTION_KEY` | Solo el valor secreto; el backend construye la cabecera. No incluir `signoz-ingestion-key=` en el valor. |
| `OTEL_SERVICE_NAME` | `centro-salud-api` por defecto y en Blueprint. |
| `OTEL_DEPLOYMENT_ENVIRONMENT` | `render` en Blueprint; `local` por defecto. Se publica como `deployment.environment`. |
| `OTEL_TRACES_SAMPLER_ARG` | Probabilidad 0–1, por defecto `1.0`. |
| `TELEMETRY_ENABLED` | Opcional: `false` apaga SDK y ambos exportadores aunque existan credenciales. Por defecto se activa solo con endpoint y clave no vacíos. |

Para un Blueprint **ya creado**, `sync: false` no solicita automáticamente valores
nuevos: Render → servicio **centro-salud-api** → **Environment** → añadir endpoint
y clave, guardar y redesplegar esta versión. El Blueprint declara ambos con
`sync: false`, sin secretos reales. Comprobar también nombre de servicio/entorno.
No poner la clave en `JAVA_TOOL_OPTIONS`, Dockerfile, frontend, Git, argumentos
de comandos ni capturas. La base y las sesiones no dependen de esos secretos.
[Variables manuales en Blueprint](https://render.com/docs/blueprint-spec#prompting-for-secret-values).

Con variables ausentes o incompletas (tests/local/Compose), SDK y exportaciones
quedan desactivados; no se intenta conectar a localhost:4318. Con
`TELEMETRY_ENABLED=false` se obtiene la misma desconexión. La configuración de
entorno OTEL se traduce explícitamente al soporte Boot; `map-environment-variables`
está desactivado para que otras variables estándar no reactiven exportadores ni
reemplazen la política de cabeceras. No se utiliza `OTEL_EXPORTER_OTLP_HEADERS`.
Una URL inválida o una probabilidad fuera de rango son errores de configuración,
no una caída remota: corregirlos antes de desplegar.

100 % permite encontrar las tres trazas de la demo sin depender del azar. Para
tráfico sostenido reducir, por ejemplo, a `0.1`; las métricas no se muestrean y
las trazas omitidas no podrán localizarse. Se conserva el muestreo parent-based
nativo: un padre remoto no muestreado puede suprimir también sus hijos. No es
una promesa de retención de todas las trazas.

## Continuidad y consumo

Las peticiones solo encolan spans: lote máximo 64, cola 256, envío periódico 5 s,
timeout del exportador/procesador 2 s. Las métricas se publican desde su scheduler
cada 60 s, con conexión de 1 s y lectura de 2 s (presupuesto de envío acotado).
Una caída de SigNoz no cambia el commit ni bloquea el hilo de la operación de
negocio. Si se satura la cola pueden perderse trazas; no se guardan indefinidamente
ni se reintentan dentro de la transacción. La telemetría es de mejor esfuerzo.

La prueba `colectorQueNoRespondeNoBloqueaNiImpideGuardarPagos` usa el exportador
OTLP real contra un servidor que acepta la conexión y no responde. Con procesador
asíncrono y cola pequeña, 50 pagos adicionales completan en menos de un segundo,
51 guardados se verifican y las excepciones de red no salen del caso de uso. Es
una prueba con repositorios simulados: no demuestra integridad transaccional ni
concurrencia PostgreSQL. Además se probaron los recorridos HTTP con BD real.

## Guion de demostración EV-05

Usar exclusivamente datos ficticios y preparar disponibilidad futura válida.

1. Abrir salud de API y frontend para absorber el arranque frío. En SigNoz elegir
   últimos 15 minutos y filtrar recurso `service.name = centro-salud-api`,
   `deployment.environment = render`.
2. Con REC reservar una cita válida. Buscar `cita.programar` y
   `resultado = exito`. Abrir la traza: padre HTTP e hijo reserva, timestamps y
   duración; identificar que el hijo cubre `ProgramarCita`, incluida persistencia.
   Copiar su **trace ID técnico** y buscarlo en los logs de Render: la línea
   `operacion=cita.programar resultado=exito` debe llevar el mismo `trace_id`.
3. Con CAJ y sesión abierta registrar un pago válido. Buscar `pago.registrar`,
   `resultado = exito`, `medio_pago = EFECTIVO` (o el utilizado). Revisar padre/hijo,
   duración y línea de consola correlacionada. El span cubre `CajaIntegrada` y
   `RegistrarPago`; no hay un span SQL independiente que pueda mostrarse.
4. Provocar un sobrepago, o una segunda reserva solapada. Buscar
   `resultado = rechazo_negocio`, `tipo_rechazo = sobrepago` o `conflicto_horario`.
   El span de flujo debe quedar `UNSET`, no rojo por error técnico; el rechazo
   HTTP debe coincidir con la interfaz. No provocar fallos usando datos reales.
5. En Metrics Explorer buscar los timers de `cita.programar`, `pago.registrar` y
   `http.server.requests` y el estado de `hikaricp.connections.pending`/active,
   `process.cpu.usage` y `jvm.memory.used`. Elegir el nombre que ofrezca el
   autocompletado OTLP (algunas vistas normalizan puntos a guiones bajos).
   Usar count y duración sum/count para media; no presentar percentil p95 si
   no existe una distribución configurada. Agrupar los timers de negocio por
   `resultado` o `tipo_rechazo`, nunca por pacientes.
6. Revisar atributos/resource del padre y los hijos: solo las categorías
   documentadas. Buscar expresamente nombres/documentos sintéticos del escenario,
   IDs de paciente, cookie, referencia, importe y términos `http.url`, `db.statement`,
   `exception.message`, `exception.stacktrace`: no deben aparecer. Las líneas de
   consola propias tampoco deben incluirlos. No compartir una captura de Network
   del navegador con cookies/cuerpos.
7. En entorno de prueba, sustituir temporalmente la base OTLP por un endpoint
   inaccesible manteniendo la clave; redesplegar y repetir una operación válida.
   Verificar respuesta y persistencia recargando, salud UP y advertencia de envío
   sin bloqueo. Restaurar el endpoint real y comprobar nuevas trazas. Para una
   prueba inmediata reproducible sin redespliegue usar el test automatizado citado.
   `TELEMETRY_ENABLED=false` prueba desconexión voluntaria, no por sí solo fallo de red.

Filtros útiles en el Query Builder de Traces: nombre `cita.programar` o
`pago.registrar`; atributo `resultado` igual a cada categoría; `tipo_rechazo`;
`medio_pago`; Trace ID exacto para seguir una operación. Para errores inesperados,
filtrar estado ERROR y `resultado = error_inesperado`. No buscar por una ruta con
UUID: se elimina deliberadamente. Los logs están en Render, **no** en Logs Explorer
de SigNoz; la correlación cruzada es manual por trace ID.

Guardar en `docs/evidencias/signoz/` cuando se realice la demo Cloud:

- `01-reserva`: árbol padre/hijo, duración, resultado y recurso de servicio.
- `02-pago`: árbol, duración y medio categórico; consola con mismo trace ID.
- `03-rechazo`: tipo y resultado sin error técnico.
- `04-metricas`: temporizadores/CPU/pool y rango temporal.
- `05-privacidad`: atributos inspeccionados, sin datos personales ni clave.
- `06-continuidad`: respuesta y persistencia durante interrupción, estado de salud
  y posterior reanudación de envío. Redactar secretos antes de capturar.

Estas capturas todavía no existen; no se simula evidencia de una cuenta Cloud.

## Verificación y medición local

Resultados de la tarea, 2 de diciembre de 2026:

- `spotless:apply` y `verify`: **BUILD SUCCESS**, 272 pruebas contabilizadas,
  **154 ejecutadas**, 118 omitidas por las condiciones PostgreSQL existentes,
  cero errores/fallos. Incluye privacidad, clasificación de rechazos, opt-in por
  entorno y continuidad ante receptor sin respuesta.
- Pruebas HTTP adicionales de `SistemaIntegradoHttpTest` y `CajaIntegradaHttpTest`
  con PostgreSQL 17 temporal y receptor OTLP local: **11 correctas**, cero omitidas.
  Se recibieron **6 peticiones de trazas y 5 de métricas**, cero de logs, con la
  cabecera esperada; aparecieron los spans de reserva/pago/rechazo. Los marcadores
  sensibles de las fixtures, campos URL/SQL y eventos de excepción no aparecieron
  en los payloads inspeccionados; la clave solo estuvo en la cabecera.
  Se comprobó correlación trace/span en consola. Esto valida protocolo y cableado,
  no credenciales, cuota ni recepción efectiva de una cuenta SigNoz Cloud.
- `docker compose build backend` y arranque de Compose sin variables OTEL:
  tres servicios saludables, salud UP; sin exportación configurada. Se conservan
  frontend, base y variables locales; no se añadió un colector a Compose.

| Escenario con 512 MiB y 0,1 CPU | Salud UP | Memoria observada |
|---|---:|---:|
| Referencia anterior a T-05 | 117 s | ~306 MiB |
| T-05 sin endpoint/clave | 112 s | 293,6 MiB |
| T-05 exportando a receptor OTLP local | 115 s | 326,1 MiB |

Mismo procedimiento de `docker run`, opciones JVM del Blueprint y pool 5/hilos
20, PostgreSQL Compose 18.4; medida hasta `/actuator/health` UP. Una ejecución válida por
escenario, sin carga concurrente de usuarios. La primera comprobación activa
intentó alcanzar un receptor en el host desde Docker y no recibió envíos; se
repitió usando un receptor accesible en la misma red Docker. La fila activa es
esta última: recibió ambas señales y se midió tras su primer envío. No se usa
el intento sin recepción como evidencia de exportación. El receptor activo es local y HTTP,
no SigNoz Cloud/TLS; latencia y coste TLS reales pueden diferir. La medida sin
exportación se toma al alcanzar salud; la activa también revisa consumo tras el
primer envío. Cachés y variación del host explican diferencias: no se atribuye
la reducción aparente a una optimización ni se garantiza ausencia de OOM. Frente
a la referencia, la medición activa supone unos **+20 MiB (~6,6 %)** y −2 s de
arranque; esa diferencia temporal no demuestra una mejora de rendimiento.

Continúan pendientes la demo/capturas Cloud, carga sostenida, granularidad SQL y
logs centralizados. Free tiene arranque frío y CPU limitada; habilitar observabilidad
no implica cumplir el p95 de RNF-04 ni validar recuperación de RNF-09. Revisar
cuotas de ingestión, pérdida de spans y memoria bajo uso real antes de aumentar
instrumentación. No se hizo commit ni push.

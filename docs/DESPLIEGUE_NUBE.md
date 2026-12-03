# Despliegue público en Render Free

Preparación para la demostración del curso (diseño nativo para nube). El repositorio
incluye `render.yaml`; los pasos siguientes crean el despliegue en la cuenta del
usuario. Preparar estos archivos o construir las imágenes localmente no equivale
a haber publicado la aplicación: registrar las URL y el commit desplegado al
terminar los pasos del Dashboard. No se incluyen credenciales ni datos de pacientes.

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] -->|HTTPS, mismo origen| F[Render web Free: Nginx + React]
    F -->|HTTPS público, Host y SNI del backend| B[Render web Free: Spring Boot]
    B -->|JDBC, red privada de la región| D[(Render Postgres Free 17)]
    L[Máquina del administrador] -->|TLS verificado, solo bootstrap| D
    R[Render health checks] -->|GET /actuator/health| B
```

Los dos servicios Docker y Postgres están en `oregon`. Free puede iniciar
conexiones privadas, pero no recibirlas; por ello el backend usa el host interno
de Postgres y Nginx usa HTTPS público hacia la API. No usar `fromService.property:
host` para el proxy de la API Free: devuelve su dirección privada.
[Red privada de Render](https://render.com/docs/private-network).

El navegador solo solicita `/api/` al origen del frontend. Nginx conserva la ruta,
envía el Host del backend, activa SNI y verifica el certificado de su conexión TLS.
No reescribe cookies ni añade Domain: `SESSION` queda en el host del frontend,
con `Secure`, `HttpOnly` y `SameSite=Strict`. Se conservan sesión JDBC y CSRF; no
se habilita CORS. El backend sigue siendo público y mantiene toda autorización.
La salud del frontend comprueba Nginx, no la disponibilidad completa de la API.

Este diseño usa imágenes reproducibles, configuración por entorno, PostgreSQL
gestionado, estado de sesión fuera del contenedor y sondas HTTP para recuperación.
El mismo monolito modular se despliega sin introducir microservicios. Estas son
las decisiones concretas para el requisito de nube; Free no demuestra alta
disponibilidad ni escalado automático.

## Crear con New → Blueprint

1. Revisar los cambios y publicar esta versión del repositorio cuando corresponda.
   Render construye desde Git; **esta tarea no hace commit ni push**. Confirmar
   que `render.yaml`, Dockerfiles, plantilla Nginx y bootstrap están en esa versión.
2. Abrir [Render Dashboard](https://dashboard.render.com/), conectar GitHub y elegir
   **New → Blueprint**. Seleccionar el repositorio y la rama que contiene los cambios;
   usar `render.yaml` en la raíz. Revisar que los tres recursos muestran **Free**.
3. Confirmar `oregon` en los tres recursos y PostgreSQL **17**. Un workspace solo
   admite una base Free activa: si ya existe otra, resolverlo antes de crear esta.
4. Aplicar el Blueprint. Esperar Postgres disponible y backend saludable. Flyway
   ejecuta las migraciones al arrancar el backend, sin `preDeployCommand` ni jobs.
5. Render pedirá `BACKEND_HOST` para `centro-salud-web` (`sync: false`). Escribir
   el hostname público del backend sin `https://`, normalmente
   `centro-salud-api.onrender.com`. Render no permite encadenar referencias a
   `RENDER_EXTERNAL_HOSTNAME`, por eso no se enlaza automáticamente. Tras crear los
   servicios, comparar con el hostname real que muestra `centro-salud-api`; si Render
   asignó un sufijo, corregir `BACKEND_HOST` en Environment y redesplegar el frontend.
6. Abrir la URL `https://...onrender.com` del frontend; crear el ADM como se indica
   abajo y completar la verificación. Guardar ambas URL públicas y el SHA en la
   evidencia del curso, sin capturas de variables secretas.

Los contextos de construcción son `./backend` y `./frontend`; los Dockerfiles se
indican desde la raíz. Render usa su runtime Docker y las imágenes multietapa;
las credenciales no se consumen como argumentos de build.
[Docker en Render](https://render.com/docs/docker).

## Variables y secretos

| Destino | Variable | Origen / valor |
|---|---|---|
| Backend | `DB_HOST`, `DB_PORT`, `DB_NAME` | `fromDatabase`: host, port, database de `centro-salud-db`. |
| Backend | `DB_USERNAME`, `DB_PASSWORD` | `fromDatabase`: user y password; Render administra la contraseña. |
| Backend | `SPRING_SERVLET_ENCODING_CHARSET`, `SPRING_SERVLET_ENCODING_FORCE` | UTF-8 y `true`, igual que Compose. |
| Backend | `PORT` | Render la proporciona; Spring la usa antes de `SERVER_PORT`, con 8080 como fallback local. |
| Backend | `SESSION_COOKIE_SECURE` | `true` en Blueprint; Compose conserva `false` para HTTP local. |
| Backend | `SERVER_FORWARD_HEADERS_STRATEGY` | `framework` en Render, `none` por defecto local. |
| Backend | `JAVA_TOOL_OPTIONS` | Heap máximo 50 %, SerialGC, un procesador activo y stack de 512 KiB. |
| Backend | `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE` | 5 conexiones para limitar consumo. |
| Backend | `SERVER_TOMCAT_THREADS_MAX` | 20 hilos para limitar stacks y concurrencia en Free. |
| Frontend | `BACKEND_SCHEME`, `BACKEND_HOST` | `https` y hostname público del backend, introducido manualmente (`sync: false`). |
| Frontend | `PORT` | Render la proporciona; la plantilla Nginx usa 80 por defecto fuera de Render. |
| Solo máquina local | `DATABASE_URL`, `ADMIN_IDENTIFIER`, `ADMIN_PASSWORD` | Entrada temporal para bootstrap; no agregarlas al frontend ni al Blueprint. |

`DB_URL`, si existe, conserva prioridad sobre la composición
`jdbc:postgresql://${DB_HOST}:${DB_PORT}/${DB_NAME}`. No definir `DB_URL` en Render:
un valor antiguo puede desviar la conexión. El pool usa la red privada de la región;
el bootstrap externo exige TLS con validación de certificado y hostname.

La contraseña de BD se referencia con `fromDatabase`. La telemetría opcional
requiere endpoint OTLP y clave de ingestión en Environment del backend; ver
[Observabilidad SigNoz](OBSERVABILIDAD_SIGNOZ.md). Para secretos manuales usar
`sync: false`, nunca `value`, y completarlo en Environment del servicio. Render
solo pide esos valores al crear el Blueprint; en actualizaciones deben introducirse
manualmente. `ADMIN_PASSWORD` no es un secreto del servicio: permanece únicamente
en memoria durante el aprovisionamiento local.
[Especificación Blueprint](https://render.com/docs/blueprint-spec).

Los servicios escuchan en todas las interfaces del contenedor y en `PORT`.
`EXPOSE` documenta el puerto local; no decide el puerto de Render.
[Puertos HTTP de Render](https://render.com/docs/web-services#port-binding).

Con 512 MB, el heap máximo queda aproximadamente en 256 MiB y reserva el resto
para metaspace, caché de código, stacks y memoria nativa. SerialGC y un procesador
activo reducen competencia en 0,1 CPU. No se limita metaspace de forma especulativa:
medir memoria/arranque en el Dashboard; estos valores no garantizan ausencia de OOM
ni tiempos de respuesta. Los contenedores no guardan estado de negocio en disco.

## PostgreSQL 17 y migraciones V1–V18

Render permite elegir versiones mayores 13–18 al crear la base. Se fija **17**
explícitamente, evitando depender del valor predeterminado de la plataforma.
El Compose local mantiene su PostgreSQL 18.4 sin cambios.
[Versiones y conexiones de Postgres](https://render.com/docs/postgresql-creating-connecting).

Se revisaron las 18 migraciones: usan tablas, índices (incluidos parciales), UUID,
BYTEA, NUMERIC, TIMESTAMPTZ, arrays, claves y comprobaciones, PL/pgSQL y triggers.
V15 utiliza `hashtextextended`, `unnest` y `pg_advisory_xact_lock` con comparación
explícita de intervalos. No usa `WITHOUT OVERLAPS`, claves temporales `PERIOD`,
UUIDv7 nativo ni sintaxis exclusiva de PostgreSQL 18. No requiere extensiones ni
superusuario. V13 evita expresamente `CREATE EXTENSION`/GiST. La comprobación de
compatibilidad se completa aplicando V1–V18 en una base 17 temporal (ver registro
de verificaciones al final); no se alteró ninguna migración.

La cuenta generada por Render es propietaria del esquema y ejecuta tanto Flyway
como la aplicación. **No cumple la separación de credenciales de migración y
runtime prevista en ADD/Zero Trust.** Es una simplificación explícita de este
Blueprint Free; no demuestra mínimo privilegio completo. El usuario de BD no es
la cuenta ADM de la aplicación. Compose conserva sus roles locales actuales.

## Crear el primer ADM desde tu máquina

Esperar a que el backend complete Flyway y `/actuator/health` devuelva 200.
Free no ofrece one-off jobs ni shell del servicio. Usar Node compatible con
`infra/docker/package-lock.json` y ejecutar desde la raíz:

```sh
npm ci --prefix infra/docker --omit=dev
```

En Postgres → Connect/Info, copiar la **External Database URL** (no la interna).
Render crea las bases con la regla `0.0.0.0/0` ("everywhere") salvo que el Blueprint
indique otra cosa; por eso `render.yaml` declara `ipAllowList: []` (sin acceso externo).
En Networking → PostgreSQL Inbound IP Rules permitir temporalmente únicamente tu IP
pública `/32` para bootstrap. Tras crearlo, deshabilitar acceso externo o retirar esa IP; la conexión
privada del backend no depende de este acceso. No guardar la URL en `.env`, notas,
historial ni mensajes; contiene la contraseña de BD.

En **Bash** (abrir `bash` si usas zsh), pegar este bloque y responder a los prompts;
los valores secretos se leen sin eco y no forman parte del comando del historial:

```bash
(
  set +x
  IFS= read -r -s -p 'External Database URL: ' render_database_url
  printf '\n'
  IFS= read -r -p 'Identificador ADM: ' render_admin_identifier
  IFS= read -r -s -p 'Contraseña ADM (12–128 caracteres): ' render_admin_password
  printf '\n'
  DATABASE_URL="$render_database_url" \
    ADMIN_IDENTIFIER="$render_admin_identifier" \
    ADMIN_PASSWORD="$render_admin_password" \
    node infra/docker/bootstrap.mjs
)
```

El subshell descarta las variables al salir. El programa no imprime la URL,
contraseña ni hash y no los escribe a archivos. Descompone la URL y configura
`ssl: { rejectUnauthorized: true }`, sin permitir que `sslmode` en su query
reemplace la validación TLS. No usar `NODE_TLS_REJECT_UNAUTHORIZED=0`.
[SSL en node-postgres](https://node-postgres.com/features/ssl).

El script conserva transacción, bloqueo y auditoría: crea solo el primer ADM;
un reintento verifica contraseña, actividad y rol sin restablecerlos. Si ya hay
otro ADM activo, usar Usuarios y roles. Un error remoto se presenta sin detalles
de conexión. La ejecución con `DB_HOST/DB_PORT/DB_NAME/DB_USERNAME/DB_PASSWORD`
sigue disponible para `docker compose --profile tools run --rm --build bootstrap`.

## Salud, HTTPS y verificación pública

Actuator expone solo `/actuator/health`, sin probes adicionales, descubrimiento, componentes ni detalles,
y JMX no expone endpoints. La única excepción nueva de Security es **GET** de esa
ruta. Con backend y BD disponibles responde `200 {"status":"UP"}`; una dependencia
caída debe fallar la salud, no ocultarse tras un 200 fijo. No se abren `/actuator/**`
ni `/actuator/env`. [Actuator](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html).

`server.forward-headers-strategy=framework` interpreta las cabeceras del proxy
HTTPS. Nginx conserva el protocolo externo cuando Render termina TLS; en Compose
usa el esquema HTTP local. Render administra TLS público.
[Proxies de Spring Boot](https://docs.spring.io/spring-boot/how-to/webserver.html#howto.webserver.use-behind-a-proxy-server),
[TLS de Render](https://render.com/docs/tls).

Reemplazar los hostnames de ejemplo por los del Dashboard:

```sh
curl --fail https://API.onrender.com/actuator/health
curl --fail https://WEB.onrender.com/health
curl -i https://WEB.onrender.com/api/auth/me
```

Comprobar salud 200, `/api/auth/me` sin sesión 401 y que `/actuator/env` no entrega
información ni siquiera con sesión. En el navegador del frontend: obtener CSRF,
entrar como ADM, recargar, abrir Usuarios y roles y cerrar sesión. Revisar cookie
`SESSION` asociada a WEB, sin Domain de API, con Secure/HttpOnly/SameSite=Strict;
logout debe invalidarla y una escritura sin CSRF debe rechazarse. Nunca guardar
cookies/tokens o capturas de contraseñas como evidencia.

Nginx usa las plantillas `/etc/nginx/templates` de la imagen oficial. El filtro
de `envsubst` solo sustituye `PORT`, `BACKEND_SCHEME` y `BACKEND_HOST`, conservando
variables Nginx como `$uri` o `$proxy_host`. Compose no requiere nuevas variables:
los defaults siguen siendo `http`, `backend:8080` y puerto 80.
[Imagen oficial Nginx](https://hub.docker.com/_/nginx).

## Límites Free y demostración

Los servicios se suspenden tras 15 minutos sin tráfico y el próximo acceso tiene
arranque en frío. El proxy espera hasta 180 s por respuestas, pero puede ser
necesario reintentar mientras Render despierta la API. Preparar la demostración
abriendo web y salud de API. Las 750 horas mensuales se comparten entre servicios;
dos servicios siempre activos agotan el cupo antes de completar el mes. No añadir
pings para evitar suspensión. Disco efímero, sin escalado de instancias ni jobs.
Postgres Free tiene 1 GB, caduca a los 30 días y se elimina después del plazo de
gracia de 14 días si no se actualiza; no tiene backups gestionados. Programar la
exposición antes de caducar y conservar solo datos ficticios. No es una instalación
productiva de salud. [Restricciones Free](https://render.com/docs/free).

Free no ofrece zero-downtime deploys: durante el cambio de instancia la API responde
502. Observado el 2 de diciembre de 2026, cuando un push que solo cambiaba
`infra/demo/` redesplegó el backend en plena carga de datos. Por eso cada servicio
declara `buildFilter` (`backend/**` o `frontend/**`): los cambios de documentación,
infraestructura de demo o `render.yaml` no redespliegan. **No hacer push de código
de backend/frontend el día de la exposición.**

El canal público Nginx→API consume tráfico saliente y puede sufrir arranques fríos
independientes. Revisar cuotas de builds, transferencia y memoria. Las credenciales
únicas de BD, la falta de redundancia y la necesidad de probar concurrencia siguen
siendo límites declarados. Ver [Observabilidad SigNoz](OBSERVABILIDAD_SIGNOZ.md).

## Registro de verificaciones

Comprobaciones realizadas el 2 de diciembre de 2026:

- `./mvnw spotless:apply` y `./mvnw verify` desde backend: BUILD SUCCESS;
  142 pruebas ejecutadas, 118 omitidas por las condiciones existentes de PostgreSQL,
  cero fallos y cero errores.
- `npm test`: 12 archivos, 86 pruebas correctas; `npm run build`: correcto.
- `render.yaml`: válido contra el esquema oficial descargado de
  `https://render.com/schema/render.yaml.json`. Esto valida estructura, no
  disponibilidad/cuotas de una cuenta concreta ni sustituye aplicar el Blueprint.
- `node --check infra/docker/bootstrap.mjs`: correcto.
- PostgreSQL **17.12** temporal: Flyway aplicó las 18 migraciones con rol
  `NOSUPERUSER NOCREATEDB NOCREATEROLE`, Hibernate validó el esquema y salud devolvió
  exactamente `{"status":"UP"}`. Se verificaron ruta de gestión no expuesta,
  API sin sesión 401 y cookie Secure/HttpOnly/SameSite=Strict sin Domain con
  cabeceras de proxy HTTPS simuladas.
- En esa base temporal: creación y reintento idempotente del ADM, login con CSRF,
  consulta de sesión, rechazo de login/logout sin CSRF y logout válido, correctos.
  Bootstrap `DATABASE_URL` aceptó TLS con CA temporal confiada y rechazó tanto
  servidor sin TLS como certificado no confiado, incluso con `sslmode=disable`
  en la URL. No se imprimieron ni guardaron contraseñas. No fue una conexión real
  a Render: la validación externa definitiva queda para el aprovisionamiento allí.
- `docker compose build` y `docker compose up -d --wait`: correctos con PostgreSQL
  local 18.4 y los tres servicios saludables. `nginx -t`, web/SPA, proxy `/api`,
  401 sin sesión, cookie local sin Secure y rechazo 403 sin CSRF, correctos.
  Frontend también probado con `PORT=10000` sin cambiar la plantilla.
- Backend Docker con `--memory 512m --cpus 0.1`, las opciones JVM del Blueprint,
  `PORT=10000` y URL compuesta desde `DB_HOST/DB_PORT/DB_NAME`: salud UP en unos
  **117 s**, memoria observada **305,9 MiB / 512 MiB** tras arrancar (PostgreSQL
  local 18.4, pool 5/hilos 20). No es una prueba de carga ni una garantía de
  arranque/rendimiento en Render; confirma que el arranque cabe en ese límite.

La verificación en la cuenta de Render requiere publicar esta versión y aplicar
el Blueprint: **no hay URL pública desplegada/comprobada por esta tarea todavía**.
No se ha hecho commit ni push. Los recursos temporales de comprobación se retiran;
los servicios de Compose se detienen y sus volúmenes/datos existentes se conservan.

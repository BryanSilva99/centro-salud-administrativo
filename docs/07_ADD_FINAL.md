# ADD — Iteración final: arquitectura implementada y desplegada

Versión 2.0 · 5 de diciembre de 2026 · Estado: implementado, desplegado en nube (Render) y verificado con las evidencias indicadas. Base de código: `main` a partir de `a67b749` más la auditoría Axe (T-04).

Este documento cierra el ciclo ADD iniciado en [ADD — Primera iteración](05_ADD_ITERACION_1.md). La primera iteración definió drivers, escenarios y decisiones (DA-01 a DA-09) **sin evidencia**; esta iteración registra cómo se concretó cada decisión, qué vistas resultaron y qué escenarios quedaron demostrados, parcialmente demostrados o pendientes. No se repiten los drivers D-01 a D-10 ni los escenarios EC-01 a EC-04: se evalúan.

## 1. Contexto del sistema

Sistema interno administrativo de una sede de salud. El paciente es una entidad del negocio, no un usuario. Cuatro roles combinables (REC, CAJ, ADM, PRO) operan desde una única aplicación web.

```mermaid
flowchart LR
    REC[Recepción / admisión] -->|Pacientes, citas, llegadas| S[Sistema administrativo del centro de salud]
    CAJ[Caja] -->|Cargos, pagos, cierres| S
    ADM[Administrador] -->|Cuentas, roles, recursos, aprobaciones| S
    PRO[Profesional de salud] -->|Agenda propia, inicio y fin de atención| S
    S -->|Trazas y métricas sin datos personales| SZ[SigNoz Cloud]
```

SigNoz es el único sistema externo; recibe telemetría técnica y nunca participa en una operación de negocio. No hay integraciones con bancos, aseguradoras ni sistemas clínicos.

## 2. Objetivo de la iteración

1. Concretar DA-01 a DA-09 en código para los flujos de identidad, administración, citas/atención y caja.
2. Desplegar el sistema **completo en nube** (requisito obligatorio del curso) y resolver el asunto abierto “Plataforma y recuperación”.
3. Implementar las seis tendencias con evidencia ejecutable (EV-01 a EV-06).
4. Evaluar EC-01 a EC-04 con resultados observados, sin presentar como cumplido lo que no se midió.

## 3. Concreción de las decisiones

| Decisión | Cómo quedó implementada | Evidencia |
|---|---|---|
| DA-01 · Monolito modular | Una API Spring Boot 4.1 (Java 21) con módulos `identity`, `administration`, `appointments` y `billing`. Los módulos colaboran solo mediante puertos: p. ej. `billing` consulta citas a través de `ReservasCaja`, implementado por el adaptador `ReservasCajaCitas`. | Paquetes `modules/*` y `adapters/outbound/modules/*`. |
| DA-02 · Hexagonal | Cada módulo tiene `domain`, `application/usecases` y `application/ports`. Adaptadores de entrada `adapters/inbound/http/*`; de salida `postgres`, `security`, `telemetry` y `modules`. El dominio no importa Spring ni JDBC. | Estructura de paquetes; pruebas unitarias de dominio sin contexto Spring. |
| DA-03 · Acceso | PBKDF2-HMAC-SHA256 (600 000 iteraciones, sal de 16 bytes, prefijo `{pbkdf2-sha256-v1}`). Sesiones Spring Session JDBC, cookie `HttpOnly`, `Secure`, `SameSite=Strict`; CSRF en toda escritura; 30 min de inactividad y 8 h absolutas; bloqueo tras 5 fallos en 15 min. Roles y permisos se recargan desde PostgreSQL **en cada solicitud** y una versión de acceso revoca sesiones al cambiar estado o roles. | `SesionHttpTest`, `IntentosLoginTest`, `VigenciaSesionTest`, `RolesAdminHttpTest`. |
| DA-04 · Consistencia | Una transacción por operación; versión optimista en citas y pacientes; un trigger de PostgreSQL (`impedir_solape_citas`, V15) toma bloqueos transaccionales `pg_advisory_xact_lock` ordenados por paciente, profesional y consultorio y rechaza solapes con intervalos `[inicio, fin)`; claves de idempotencia en pagos y aperturas de caja. | `reservasConcurrentesSoloConfirmanUna…`, `diezPagosConcurrentesSinSobrepago…`, `cierreConcurrente…Rollback`. |
| DA-05 · Dinero e historial | Tipo `Dinero` (PEN, 2 decimales, sin punto flotante). Pagos y cargos no se borran: la reversión es una compensación aprobada por otra cuenta; los cierres de caja son inmutables. La tarifa se congela al reservar. | `DineroTest`, `AprobarReversionTest`, `SistemaIntegradoHttpTest` (tarifa histórica S/40 tras cambio a S/70). |
| DA-06 · Lecturas | Consultas específicas por fecha y profesional; agenda diaria. | Paginación y reportes avanzados quedan como trabajo futuro (§8). |
| DA-07 · Diagnóstico | OpenTelemetry nativo de Spring Boot 4.1 exporta por OTLP/HTTP a SigNoz Cloud. Exportación desacoplada (timeout 2 s), activada solo si existen endpoint y clave. `ExportadorSeguro` aplica una **lista cerrada** de atributos. Spans de negocio `cita.programar` y `pago.registrar` con `resultado` (`exito`, `rechazo_negocio`, `error`). | [Observabilidad SigNoz](OBSERVABILIDAD_SIGNOZ.md); capturas en `entregables/Presentacion_Final/evidencias/signoz/`. |
| DA-08 · Nube | Blueprint `render.yaml` (infraestructura como código): 2 servicios Docker + PostgreSQL 17 gestionado. Configuración y secretos por entorno (`sync: false`), migraciones Flyway V1–V18 al arrancar, health check `/actuator/health`, cabeceras de proxy reenviadas. | [Despliegue en nube](DESPLIEGUE_NUBE.md); capturas en `evidencias/nube/`. |
| DA-09 · Verificación | Pruebas unitarias, de integración HTTP con PostgreSQL real y de concurrencia; PIT sobre reglas críticas; Axe en navegador real más checklist de teclado. | [Mutation testing](MUTATION_TESTING.md), [Accesibilidad Axe](ACCESIBILIDAD_AXE.md). |

### 3.1 Decisiones nuevas de esta iteración

| Decisión | Elección y motivo | Consecuencia |
|---|---|---|
| DA-10 · Proveedor de nube | Render, plan Free, región Oregon. Sin coste, admite Docker y PostgreSQL gestionado y se describe entero en un Blueprint versionado. | Recursos limitados (512 MB, 0,1 CPU), suspensión por inactividad, sin zero-downtime y base de datos que caduca a los 30 días. Aceptable para un entregable académico, no para producción. |
| DA-11 · Frontera de red | El navegador solo habla con `centro-salud-web` (nginx). nginx sirve React y reenvía `/api` al backend por HTTPS. PostgreSQL **sin acceso externo** (`ipAllowList: []`): solo la red privada de Render. | Mismo origen para cookie `SameSite=Strict` y CSRF. Las tareas administrativas sobre la BD exigen abrir temporalmente una IP /32 y cerrarla. |
| DA-12 · Redespliegue selectivo | `buildFilter` por servicio: un cambio en `frontend/**` no reinicia el backend. | Evita los 502 observados el 2/12 al redesplegar el backend sin zero-downtime. |
| DA-13 · Privacidad de la telemetría | Lista cerrada (permitir solo lo enumerado) en vez de lista negra. Se excluyen rutas `/actuator/**` y observaciones que no sean HTTP, `cita.programar` o `pago.registrar`. | Un atributo nuevo nunca se exporta por accidente; agregar uno exige cambiar código y prueba. |

## 4. Vistas

### 4.1 Contenedores y despliegue (Render)

```mermaid
flowchart LR
    U[Navegador del personal] -->|HTTPS| W
    subgraph Render["Render · región Oregon · plan Free"]
        W["centro-salud-web<br/>nginx + React 19 (Docker)"]
        A["centro-salud-api<br/>Spring Boot 4.1 · Java 21 (Docker)"]
        D[("centro-salud-db<br/>PostgreSQL 17 · ipAllowList vacía")]
    end
    W -->|"/api/* · proxy HTTPS"| A
    A -->|"JDBC · red privada"| D
    A -.->|"OTLP/HTTP + clave de ingesta<br/>lista cerrada de atributos"| S[SigNoz Cloud]
```

| Elemento | Responsabilidad | Configuración relevante |
|---|---|---|
| `centro-salud-web` | Servir la SPA y actuar como único origen público. | Plantilla nginx con `BACKEND_SCHEME`/`BACKEND_HOST`; health `/health`. |
| `centro-salud-api` | Casos de uso, autorización, persistencia y telemetría. | `JAVA_TOOL_OPTIONS` para 512 MB, Hikari 5, Tomcat 20 hilos; Actuator expone solo `health` sin detalles. |
| `centro-salud-db` | Datos de negocio y sesiones. | Sin acceso externo; credenciales inyectadas con `fromDatabase`. |
| SigNoz Cloud | Diagnóstico técnico. | Clave de ingesta como secreto; su caída no afecta al negocio. |

URLs: https://centro-salud-web.onrender.com (aplicación) y `https://centro-salud-api-zj53.onrender.com/actuator/health`.

### 4.2 Módulos y dependencias (hexagonal)

```mermaid
flowchart LR
    subgraph IN[Adaptadores de entrada]
        H[HTTP: identity, administration, appointments, billing]
    end
    subgraph CORE[Núcleo por módulo]
        UC[Casos de uso] --> DOM[Dominio: Cita, Dinero, Cargo, Pago, SesionCaja, Cuenta…]
        UC --> P[Puertos]
    end
    subgraph OUT[Adaptadores de salida]
        PG[postgres/*]
        SEC[security: PBKDF2, sesiones]
        MOD["modules/*: puentes entre módulos"]
        TEL[telemetry: ExportadorSeguro]
    end
    H --> UC
    PG -->|implementa| P
    SEC -->|implementa| P
    MOD -->|implementa| P
```

| Módulo | Contenido | RF implementados |
|---|---|---|
| `identity` | Cuentas, credenciales, roles combinables, sesiones, intentos. | RF-01, RF-02 |
| `administration` | Pacientes, profesionales, servicios, consultorios, turnos. | RF-04, RF-05, RF-07 a RF-10 |
| `appointments` | Reserva, reprogramación, cancelación, llegada, atención, ausencia/retiro, dashboard. | RF-12 a RF-18, RF-25 |
| `billing` | Cargos, sesiones de caja, pagos, saldos, reversiones, cierre, reporte. | RF-19 a RF-24, RF-27 (parciales indicados en §8) |
| `audit`, `reporting` | Paquetes reservados. | Trabajo futuro (RF-26, RF-28, RF-29) |

Las dependencias entre módulos pasan por puertos (`AutorizacionCitas` → `AutorizacionCitasIdentidad`, `CatalogoCitas` → `CatalogoCitasAdministracion`, `AccesoCaja` → `AccesoCajaIdentidad`, `ReservasCaja` → `ReservasCajaCitas`). Limitación conocida: `CitasController` y `BillingController` (entrada) usan directamente `TelemetriaFlujos` (salida); lo correcto sería un puerto de observación. Se acepta por plazo y se documenta como deuda.

### 4.3 Frontend (React 19 + TypeScript)

Organización por funcionalidad (`src/features/{identity, administration, appointments, billing, …}`) y una capa compartida `shared/api/http.ts` que centraliza CSRF, tiempos de espera (15 s) y manejo de sesión expirada. La vista se adapta a los **permisos** devueltos por `/api/auth/me`; el servidor vuelve a autorizar cada operación, por lo que ocultar un botón nunca es la única protección.

### 4.4 Secuencia: registrar un pago (con límites de confianza y telemetría)

```mermaid
sequenceDiagram
    actor C as Caja (navegador)
    participant N as nginx (web)
    participant A as API · BillingController
    participant S as Spring Security
    participant U as RegistrarPago
    participant DB as PostgreSQL
    participant T as ExportadorSeguro → SigNoz
    C->>N: POST /api/billing/pagos (cookie + X-CSRF + clave idempotencia)
    N->>A: proxy HTTPS
    A->>S: valida sesión, versión de acceso, CSRF
    S->>DB: recarga roles y permisos actuales
    A->>U: ejecutar(cargo, sesión de caja, importe)
    U->>DB: verifica caja propia abierta, saldo y clave (transacción)
    alt Regla incumplida (sobrepago, caja ajena, clave reutilizada)
        U-->>A: rechazo de negocio → 4xx
    else Correcto
        U->>DB: inserta pago y confirma
        U-->>A: 200 + saldo pendiente
    end
    A-->>T: span pago.registrar {resultado, medio_pago} sin datos personales
```

## 5. Evaluación de los escenarios de calidad

| Escenario | Resultado observado | Estado |
|---|---|---|
| **EC-01 · Acceso a una cita ajena** | Un PRO ajeno que pide la agenda de otro profesional recibe `[]`; CAJ recibe 403 en el contexto de citas; ADM consulta agenda pero no reserva (403); quitar el rol con la sesión abierta produce 403 en la siguiente solicitud; desactivar PRO invalida su sesión. | **Cumplido** en pruebas (`CitasIntegradasHttpTest.contextoYAgendaRespetanAmbitoYRevocacion`, `SistemaIntegradoHttpTest`). |
| **EC-02 · Reservas simultáneas** | 6 reservas concurrentes del mismo intervalo: 1 confirmada (201) y 5 conflictos (409); cancelar libera el horario. Caja: 10 pagos concurrentes → 1 aceptado, saldo 0, un único registro. | **Cumplido** para la propiedad (una sola confirmación, cero solapamientos). La prueba de reservas usa 6 hilos, no los 10 del escenario. |
| **EC-03 · Tiempo de respuesta** | No se ejecutó la prueba de carga de 20 usuarios en el entorno de referencia (4 vCPU / 8 GiB). En Render Free (0,1 CPU), SigNoz muestra lecturas por debajo de 1 s una vez “caliente”, pero el login tarda ≈5,7 s por las 600 000 iteraciones de PBKDF2, y el arranque en frío ≈70 s. | **No evaluado** en el entorno de referencia. Trade-off explícito: seguridad del hash frente a latencia en hardware mínimo. |
| **EC-04 · Restauración** | Render Free no ofrece copias de seguridad ni PITR. | **No cumplido**: requiere plan de pago o copias externas (trabajo futuro). |

### 5.1 Trade-offs asumidos

- **Seguridad vs. latencia:** se mantienen 600 000 iteraciones (recomendación OWASP) aunque el login sea lento con 0,1 CPU.
- **Coste vs. disponibilidad:** plan Free, con arranque en frío y sin zero-downtime; se mitiga calentando servicios y con `buildFilter`.
- **Privacidad vs. diagnóstico:** la lista cerrada impide ver datos del paciente en SigNoz; el diagnóstico se apoya en ruta, método, resultado y tipo de rechazo.
- **Monolito vs. servicios:** transacciones locales simples a cambio de escalar todo junto.

## 6. Correspondencia con las seis tendencias

| Tendencia | Dónde vive en la arquitectura | Evidencia |
|---|---|---|
| T-01 Zero Trust | Spring Security + recarga de permisos por solicitud + autorización por recurso en casos de uso + BD sin acceso externo + telemetría filtrada. | EV-01 |
| T-02 Mutation testing | Proceso de verificación (PIT sobre `domain` y casos de uso de caja). No es componente de ejecución. | EV-02 |
| T-03 OpenAI Codex | Proceso de desarrollo. | EV-03 |
| T-04 Axe-core | Proceso de verificación del frontend (jsdom + navegador real). | EV-04 |
| T-05 SigNoz | Sistema externo de observación, conectado por OTLP. | EV-05 |
| T-06 React | Contenedor `centro-salud-web`. | EV-06 |

Detalle y resultados: [Evidencias de las tendencias](08_EVIDENCIAS_TENDENCIAS.md).

## 7. Resolución de los asuntos abiertos de la primera iteración

| Asunto (§11 de la iteración 1) | Resolución |
|---|---|
| Esquema físico de reservas | Migraciones V15–V17; trigger con bloqueos consultivos ordenados y versión optimista. |
| Contratos completos | API REST implementada y probada por HTTP; no se publicó OpenAPI (trabajo futuro). |
| Seguridad concreta | DA-03 concretado (ver §3). Restablecimiento de acceso (RF-03) pendiente. |
| Motivos financieros | Reversión de pago y anulación de cargo con aprobación de otra cuenta; corrección sin devolución física pendiente. |
| Plataforma y recuperación | Render (DA-10). Recuperación no resuelta en el plan Free. |
| Herramientas de verificación | PIT 1.22.0 y `@axe-core/playwright` configurados y ejecutados. |

## 8. Trabajo futuro (funcionalidades congeladas el 2/12/2026)

RF-03 (restablecer acceso), RF-06 (historial administrativo), RF-11 (bloqueos e impacto en citas), RF-26/RF-29 (reportes detallados y exportación), RF-28 (auditoría global de citas y caja), filtros y paginación de RF-22/RF-27, agenda semanal de RF-12, prueba de carga de EC-03, copias y restauración de EC-04, credenciales separadas para migraciones y aplicación en la BD, puerto de observación entre adaptadores y verificación en Firefox.

## 9. Cierre

La arquitectura definida en la primera iteración se sostuvo sin cambios estructurales: monolito modular hexagonal, React y PostgreSQL. Esta iteración añadió las decisiones de plataforma (DA-10 a DA-13) y convirtió los escenarios en resultados medidos. Dos escenarios quedan cumplidos (EC-01, EC-02) y dos quedan honestamente pendientes por limitaciones del entorno gratuito (EC-03, EC-04).

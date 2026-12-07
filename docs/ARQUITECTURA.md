# Arquitectura vigente

Estado: implementada y desplegada en Dokploy (VPS), 6 de diciembre de 2026. Render Free queda como alternativa evaluada.

Este documento resume la arquitectura. La referencia vigente es el [ADD final](07_ADD_FINAL.md): decisiones concretadas, vistas de despliegue y módulos y evaluación de escenarios. El [ADD — Primera iteración](05_ADD_ITERACION_1.md) conserva drivers, escenarios y justificación inicial.

## Contexto C4

- Recepción / admisión: gestiona pacientes, citas y llegadas.
- Caja: gestiona cargos, pagos y cierres.
- Profesional de salud: consulta su agenda y gestiona atención.
- Administrador: gestiona usuarios, roles, recursos y reportes.
- Sistema: centraliza la operación administrativa de centros de salud.

## Contenedores C4

```mermaid
flowchart LR
    U[Recepción / Caja / Profesional / Administrador] -->|HTTPS| W[centro-salud-web: nginx + React 19]
    W -->|/api/* proxy HTTPS| A[centro-salud-api: Spring Boot 4.1]
    A -->|JDBC, red privada| D[(centro-salud-db: PostgreSQL 17)]
    A -.->|OTLP: trazas y métricas filtradas| O[SigNoz Cloud]
```

Los tres contenedores corren en un VPS administrado con Dokploy, definidos en `compose.dokploy.yaml`; solo nginx tiene dominio público (https://centro-salud.ryodev.me) y ni la API ni la base de datos publican puertos. La variante para Render Free está en `render.yaml`.

La interfaz React reemplaza a Flutter. Se elimina la CLI administrativa. Las funciones de administración del negocio se realizan desde la web mediante operaciones autorizadas de la API.

## Componentes y dependencias de código

```mermaid
flowchart LR
    H[Adaptador HTTP: Spring Boot] --> A[Casos de uso]
    A --> D[Dominio]
    A --> P[Puertos de aplicación]
    I[Adaptadores de persistencia, identidad y telemetría] -->|Implementan| P
```

El dominio contiene entidades, estados y reglas; no depende de frameworks ni de la base de datos. Los casos de uso coordinan reglas, autorización y persistencia mediante puertos. Los adaptadores implementan la conexión con PostgreSQL, identidad y SigNoz.

Módulos implementados: `identity`, `administration` (pacientes, profesionales, servicios, consultorios, turnos), `appointments` (citas, admisión, atención, dashboard) y `billing` (caja). `audit` y `reporting` quedan reservados para trabajo futuro. El backend se organiza como un monolito modular con arquitectura hexagonal, según DA-01 y DA-02 del ADD.

## Aspectos transversales

- Zero Trust: identidad y autorización por rol y registro en cada operación; mínimo privilegio.
- Nube: API sin estado local de sesión, persistencia externa, configuración por entorno, secretos fuera del código, HTTPS y comprobaciones de disponibilidad.
- Integridad: protección concurrente de reservas de pacientes, profesionales y consultorios, disponibilidad, ocupación efectiva, pagos, anulaciones y cierres; auditoría de modificaciones en la misma transacción.
- Observabilidad: métricas, logs y trazas del backend, evitando datos personales innecesarios.
- Desarrollo: OpenAI Codex, con revisión humana y evidencia de implementación.
- Verificación: Mutation testing sobre reglas del dominio y Axe-core sobre la interfaz, complementados por pruebas de concurrencia y revisión manual de accesibilidad.
- Las seis tendencias y sus relaciones están en [la matriz](03_MATRIZ_TENDENCIAS_REQUERIMIENTOS.md). Instrucciones compartidas y entorno reproducible se mantienen como prácticas de apoyo.

El PDF C4 conserva la vista preliminar anterior a esta consolidación; para los contratos y decisiones detalladas debe consultarse el ADD vigente. El PDF se reconstruyó localmente a partir del documento anterior. El proyecto remoto original de IcePanel no fue modificado.

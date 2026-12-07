# Evidencias de las seis tendencias (EV-01 a EV-06)

Versión 1.0 · 5 de diciembre de 2026. Cierra la sección 6 de la [matriz](03_MATRIZ_TENDENCIAS_REQUERIMIENTOS.md) con los resultados reales. Arquitectura de referencia: [ADD final](07_ADD_FINAL.md).

| ID | Tendencia | Estado | Resultado principal |
|---|---|---|---|
| EV-01 | T-01 Zero trust architecture | ✅ Verificada | Autorización por acción y recurso en cada solicitud; revocación inmediata; BD sin acceso externo. |
| EV-02 | T-02 Mutation testing | ✅ Verificada | PIT: 98,98 % (campaña 1) y 98,55 % (campaña 2, 138 mutantes). |
| EV-03 | T-03 OpenAI Codex | ✅ Registrada | Siete tareas de código con prompt acotado, revisión y verificación. |
| EV-04 | T-04 Axe-core | ✅ Verificada (Chromium) | 26 estados en navegador real: hallazgos *serious* 26 → 0. |
| EV-05 | T-05 SigNoz | ✅ Verificada | Trazas y métricas de reserva y pago en SigNoz Cloud, sin datos personales. |
| EV-06 | T-06 React | ✅ Verificada | Flujo completo en la nube, de la interfaz a PostgreSQL. |

---

## EV-01 · Zero trust architecture

Principio aplicado: **nunca confiar por ubicación o por sesión previa; verificar identidad, permiso y recurso en cada operación.**

### Controles implementados

| Control | Implementación |
|---|---|
| Identidad fuerte | PBKDF2-SHA256 (600 000 iteraciones), mismo error para cuenta inexistente o inactiva y contraseña incorrecta, bloqueo tras 5 fallos en 15 min. |
| Verificación continua | Roles y permisos se recargan desde PostgreSQL **en cada solicitud**; una versión de acceso invalida sesiones al cambiar roles, estado o contraseña. |
| Mínimo privilegio | Cuatro roles sin herencia implícita; endpoints no declarados denegados por defecto. |
| Autorización por recurso | Un PRO solo ve su agenda; una caja solo opera su propia sesión; ADM consulta pero no reserva. |
| Separación de funciones | Quien solicita una reversión no puede aprobarla, aunque tenga ADM. |
| Sesión y navegador | Cookie `HttpOnly` + `Secure` + `SameSite=Strict`; CSRF obligatorio en escrituras. |
| Segmentación de red | Dokploy: solo nginx tiene dominio; API y PostgreSQL sin puertos publicados (5432 y 8080 cerrados desde Internet). Render: PostgreSQL con `ipAllowList: []`. |
| Superficie mínima | Actuator expone solo `health` y sin detalles. |
| Datos hacia terceros | La telemetría pasa por `ExportadorSeguro` (lista cerrada): SigNoz no recibe nombres, documentos ni importes por paciente. |
| Secretos | Ninguno en el repositorio: *Environment* de Dokploy (el Compose falla si faltan), `sync: false` en Render y lectura sin eco en los scripts. |

### Casos verificados (pruebas automáticas)

| # | Caso del diseño (matriz §4) | Resultado | Prueba |
|---|---|---|---|
| 1 | PRO pide la agenda de otro profesional alterando el identificador | Respuesta vacía `[]`, sin datos ajenos | `CitasIntegradasHttpTest.contextoYAgendaRespetanAmbitoYRevocacion`; `SistemaIntegradoHttpTest` |
| 2 | REC no puede operar caja ni aprobar anulaciones | 403 | `CajaIntegradaHttpTest.permisosPropiedadSesionCsrfYRevocacion` |
| 3 | Cuenta CAJ+ADM solicita una reversión e intenta aprobarla ella misma | 403; otro ADM sí puede | `CajaIntegradaHttpTest`, `AprobarReversionTest` (RF-23/CA-2), `SistemaIntegradoHttpTest` |
| 4 | Se quita el rol o se desactiva la cuenta con la sesión abierta | La misma cookie recibe 403 en la siguiente solicitud | `CitasIntegradasHttpTest`, `CajaIntegradaHttpTest`, `SistemaIntegradoHttpTest` |
| 5 | Escritura sin token CSRF | 403 | `CitasIntegradasHttpTest`, `CajaIntegradaHttpTest` |
| 6 | Otra caja intenta pagar, consultar o cerrar una sesión de caja ajena | 403 | `CajaIntegradaHttpTest` |
| 7 | Rutas de negocio sin sesión | Denegadas | `AppointmentsPostgresTest`, `SesionHttpTest` |

### Evidencia en la nube

- Cookie de sesión en producción con `Secure`, `HttpOnly` y `SameSite=Strict` (verificable con las herramientas del navegador en la demo).
- `compose.dokploy.yaml`: `postgres` y `backend` sin `ports`; solo `frontend` recibe tráfico vía Traefik. Verificado el 6/12: `/api/auth/me` sin sesión → 401, puertos 5432 y 8080 cerrados.
- Variante Render: `centro-salud-db` sin reglas de acceso externo (`render.yaml`, `ipAllowList: []`).

### Limitaciones

En Dokploy la app usa el rol `centro_salud` (dueño del esquema, no superusuario) y el superusuario `centro_admin` solo inicializa la BD; la API no es alcanzable desde Internet. En la variante Render se usa una sola credencial de BD y el tráfico nginx → API sale por la URL pública HTTPS. En ambos casos **toda** solicitud sigue autenticada y autorizada: la red nunca concede confianza.

---

## EV-02 · Mutation testing (PIT)

Detalle completo: [Mutation testing](MUTATION_TESTING.md); informes en `docs/evidencias/pitest/`.

| Campaña | Alcance | Mutantes | Inicial | Final | Equivalentes |
|---|---|---|---|---|---|
| 1 | Dominio de citas y caja | 98 | 79,59 % | **98,98 %** | 1 |
| 2 | + casos de uso `RegistrarPago`, `ConsultarSaldo`, `CerrarCaja`, `AprobarReversion` y `Dinero` | 138 | 88,41 % | **98,55 %** | 2 |

- Herramienta: PIT 1.22.0 con `pitest-junit5-plugin` 1.2.3, ejecutada manualmente (`./mvnw test-compile org.pitest:pitest-maven:mutationCoverage`) para no alargar `verify`.
- Se añadieron pruebas que **matan** mutantes sobrevivientes sin tocar el código de producción (`ReglasCitaTest`, `EstadosEconomicosTest`, `DineroTest`, `ReglasCajaTest`).
- Ejemplo: un mutante que contaba pagos con tarjeta como efectivo sobrevivía; la nueva prueba lo detecta porque altera el cierre esperado de S/360.
- Límite: la mutación no prueba carreras concurrentes ni el SQL; eso lo cubren las pruebas de concurrencia contra PostgreSQL (EV-01 y ADD §5).

---

## EV-03 · Desarrollo asistido con OpenAI Codex

**Método de trabajo:** cada tarea partió de un prompt acotado (objetivo, RF o tendencia, archivos permitidos, restricciones de seguridad y criterio de aceptación). Codex implementó y ejecutó las pruebas; luego se revisaron el diff y el resultado. Si algo no cumplía, se lanzó una tarea correctiva. Las instrucciones permanentes del repositorio están en `AGENTS.md`.

**Atribución honesta:** Codex escribió el código. Claude Code (asistente de apoyo, no contado como tendencia) ayudó a redactar los prompts y a revisar los diffs; sus ajustes directos se marcan abajo. Commit y push los hizo el estudiante.

| # | Tarea (fecha) | Relación | Resultado de Codex | Revisión y verificación |
|---|---|---|---|---|
| 1 | Campaña PIT 1 (2/12) | T-02, RF-13/RF-21/RF-24 | Configuró PIT y añadió pruebas: 79,59 % → 98,98 %. | Revisión: el alcance (solo `domain`) dejaba fuera reglas monetarias de los casos de uso → se lanzó la tarea 2. |
| 2 | Campaña PIT 2 (2/12) | T-02, RF-21/RF-23/RF-24 | Amplió a 5 casos de uso: 88,41 % → 98,55 %. Commit `7d46bcc`. | Equivalentes justificados; `CajaIntegrada` excluida por falta de pruebas unitarias. |
| 3 | Despliegue nativo para nube (2/12) | DA-08, requisito de nube | `render.yaml`, Dockerfiles, health check, configuración por entorno, `bootstrap.mjs` con TLS. Commit `b9448e0`. | Al aplicar el Blueprint aparecieron dos ajustes: `BACKEND_HOST` manual (`bebeade`) y BD sin acceso externo (`f1df006`). |
| 4 | Telemetría SigNoz (2/12) | T-05, RNF-05 | OpenTelemetry nativo, `ExportadorSeguro` con lista cerrada y spans de negocio. Commit `923f120`. | Se verificó en SigNoz que llegan trazas y métricas; se detectó ruido de sondas de health y spans sin ruta → tarea 5. |
| 5 | Spans HTTP con ruta (2/12) | T-05 | Excluye `/actuator/**` y publica `http.route` y el método. Commit `a21f155`. | Captura `03_spans_con_ruta_sin_sondas.png`. |
| 6 | Cargador de datos demo (2/12) | EV-06, demo | Script idempotente por HTTP con datos ficticios y 6 pruebas. Commit `a288ab6`. | Claude ajustó horarios a la exposición (`638f493`). Un 502 durante la carga reveló redespliegues sin zero-downtime → `buildFilter` (`a67b749`). |
| 7 | Auditoría Axe en navegador real (5/12) | T-04, RNF-08 | Playwright + `@axe-core/playwright`, 26 estados, corrigió nombres accesibles. | Revisado el diff; 86 pruebas y build verificados de nuevo de forma independiente. |

Lecciones: los prompts mal acotados producen resultados correctos pero incompletos (tarea 1). Las pruebas de Codex pasaban, pero solo la ejecución en la nube y en SigNoz reveló los problemas de las tareas 3 a 6. Por eso la revisión humana y la verificación en el entorno real fueron imprescindibles. No se afirma ganancia de productividad porque no se midió.

---

## EV-04 · Axe-core

Detalle: [Accesibilidad Axe](ACCESIBILIDAD_AXE.md); JSON por estado en `docs/evidencias/axe/{antes,despues}/chromium/`.

| Medida | Antes | Después |
|---|---|---|
| Estados auditados (login, pacientes, citas, caja, usuarios, por rol) | 26 | 26 |
| Hallazgos *critical* | 0 | 0 |
| Hallazgos *serious* | 26 | **0** |
| *moderate* / *minor* | 0 | 0 |
| Indeterminados (*incomplete*) | 36 | 12 (revisados manualmente y documentados) |

- Configuración: Chromium 159, 1366 × 768, WCAG 2.0/2.1 A y AA, **contraste activo**, sin excluir reglas.
- Defectos corregidos: el `aria-label` de la marca y del botón “Usuarios y roles” no coincidía con el texto visible (WCAG 2.5.3, *label in name*); al avatar le faltaba un rol que permitiera su `aria-label`.
- Dos niveles: Axe en jsdom dentro de Vitest (cada `npm test`) y Axe en navegador real (`npm run a11y`).
- Pendiente y declarado: recorrido manual por teclado (checklist en el documento) y Firefox. **Cero hallazgos automáticos no equivale a accesibilidad completa.**

---

## EV-05 · SigNoz

Detalle: [Observabilidad SigNoz](OBSERVABILIDAD_SIGNOZ.md); capturas en `entregables/Presentacion_Final/evidencias/signoz/`.

| Criterio de la matriz | Evidencia |
|---|---|
| Seguir una reserva y un pago | Spans `cita.programar` y `pago.registrar` dentro de la traza HTTP (`POST /api/citas`, `POST /api/billing/pagos`). |
| Distinguir rechazo de negocio de error | Atributo `resultado` (`exito`, `rechazo_negocio`, `error`) y `tipo_rechazo`; los 4xx no marcan ERROR, los 5xx sí. |
| Duración y componente | Duración por span y por ruta (`http.route`) en SigNoz. |
| Sin datos personales | Lista cerrada en `ExportadorSeguro`; capturas `02_trazas_atributos_filtrados.png`. |
| Continuidad ante caída de telemetría | Exportación con timeout de 2 s y fuera de la transacción. Observado: una exportación con timeout no afectó la operación. |
| Métricas | `01_metricas_otlp_recibidas.png`: métricas HTTP, de negocio (`cita.programar`, `pago.registrar`), JVM y Hikari por OTLP, filtradas también con una lista cerrada. |

Límite: no hay spans JDBC. Datasource Micrometer captura por defecto el SQL y las claves de las consultas, lo que es un riesgo de privacidad; se dejaron fuera y la duración de la BD se infiere del span del caso de uso y de las métricas de Hikari.

---

## EV-06 · React

- SPA React 19 + TypeScript servida por nginx en https://centro-salud.ryodev.me (Dokploy; respaldo en https://centro-salud-web.onrender.com).
- Recorrido: login por rol, registrar paciente, programar y reprogramar cita, registrar llegada, iniciar y finalizar atención, cargo, pago, saldo, reversión aprobada por otra cuenta y cierre de caja. Cubierto end-to-end por `SistemaIntegradoHttpTest` (API + PostgreSQL) y 86 pruebas de interfaz con Vitest y Testing Library.
- La interfaz muestra los conflictos (409) y la falta de permisos sin simular éxito; tras recargar, los datos persisten.
- La vista se adapta a los permisos de `/api/auth/me`, pero el servidor vuelve a autorizar cada operación (EV-01).
- Evidencia en la nube: `evidencias/nube/01_login_adm_onrender.png` y la demo en vivo con datos ficticios.

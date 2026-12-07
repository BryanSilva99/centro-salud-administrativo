# Decisiones vigentes del proyecto

Actualización: 5 de diciembre de 2026. Sistema implementado y desplegado en Render y, desde el 6/12, en Dokploy sobre VPS (despliegue vigente); seis tendencias verificadas ([evidencias](08_EVIDENCIAS_TENDENCIAS.md)). Arquitectura vigente: [ADD final](07_ADD_FINAL.md). Las secciones siguientes conservan el registro histórico.

## Alcance y roles

Sistema interno administrativo y operativo de una sede: pacientes, personal, servicios, consultorios, citas, admisión, caja, reportes y auditoría. Dos grupos de usuarios y cuatro roles: recepción/admisión, caja, administrador del centro y profesional de salud. El paciente es entidad del negocio sin acceso directo. El contexto completo está en [01_CONTEXTO_Y_PROBLEMA.md](01_CONTEXTO_Y_PROBLEMA.md).

## Seis tendencias confirmadas

| Categoría | Tendencia | Aporte |
|---|---|---|
| Techniques | Zero trust architecture | Identidad, mínimo privilegio y autorización por operación y registro. |
| Techniques | Mutation testing | Verificar que las pruebas detectan errores en reglas del dominio. |
| Tools | OpenAI Codex | Desarrollo asistido con revisión y evidencia de código. |
| Tools | Axe-core | Comprobaciones automáticas de accesibilidad complementadas manualmente. |
| Platforms | SigNoz | Observabilidad de errores, latencia y operaciones. |
| Languages and Frameworks | React JS | Interfaz interna del centro. |

Se respeta 2 + 2 + 1 + 1. El grupo “Technologies” de los lineamientos corresponde en esta selección a Techniques del Radar. La [evaluación](03_EVALUACION_DE_TENDENCIAS.md) explica las alternativas; la [matriz](03_MATRIZ_TENDENCIAS_REQUERIMIENTOS.md) define relaciones y evidencia prevista.

## Cambios y prácticas de apoyo

Mutation testing reemplaza a Curated Shared Instructions; Axe-core reemplaza a Dev Containers entre las seis tendencias. Se pueden conservar instrucciones compartidas y contenedores como apoyo, sin contarlos como tendencias adicionales. OpenAI Codex es el nombre oficial usado en la matriz; Claude Code no se contabiliza ni se atribuye uso.

React reemplazó a Typer en la selección y a Flutter en la interfaz. La CLI administrativa quedó fuera del alcance.

## Arquitectura y evidencias

React → Spring Boot → PostgreSQL. La API envía telemetría a SigNoz. Backend modular con arquitectura hexagonal y diseño nativo para nube; las decisiones, interfaces y escenarios están consolidados en [ADD — Primera iteración](05_ADD_ITERACION_1.md). Las herramientas de pruebas y de desarrollo no son componentes de ejecución del producto.

Las pruebas de mutación no reemplazan las transacciones ni las pruebas de concurrencia. Axe-core no acredita accesibilidad completa. SigNoz no sustituye auditoría de negocio. Codex no acredita cumplimiento de un RF sin implementación revisada y probada.

La primera iteración está cerrada a nivel de diseño, no de validación. La siguiente refina identidad, transacciones y auditoría junto con reserva y admisión. Los contratos HTTP completos, el esquema físico y la configuración de despliegue siguen pendientes según la sección 11 del ADD.

## Entregables y conservación

- Requerimientos: [02_REQUERIMIENTOS_DEL_SISTEMA.md](02_REQUERIMIENTOS_DEL_SISTEMA.md), versión 1.1; RNF-08 ampliado y RNF-12 incorporado.
- Preparación parcial: [PRESENTACION_PARCIAL.md](PRESENTACION_PARCIAL.md).
- Lineamientos oficiales y Technology Radar se conservan íntegros.
- El PDF C4 es local y conserva la vista preliminar; las vistas detalladas vigentes están en el ADD. No se modificó el proyecto remoto de IcePanel.

## Stack confirmado el 8 de octubre de 2026

El usuario eligió Java con Spring Boot para el backend y React para el frontend. Se conservan PostgreSQL, SigNoz y la arquitectura hexagonal de monolito modular. PIT queda como candidato para ejecutar Mutation testing sobre Java; las seis tendencias no cambian. El estado autorizado es solo estructura: no implementar funcionalidades. Los PDF e imágenes anteriores deben actualizarse antes de presentarlos; la documentación Markdown refleja la elección vigente.


## Decisiones de la etapa final (2 al 5 de diciembre de 2026)

- **Funcionalidades congeladas (2/12):** los RF pendientes (RF-03, RF-06, RF-11, RF-26, RF-28, RF-29 y partes de RF-12/RF-22/RF-27) se presentan como trabajo futuro; el esfuerzo se dirige a tendencias, nube y entregables.
- **Nube obligatoria:** se eligió Render Free con Blueprint (DA-10 a DA-13 del ADD final).
- **Cambio a Dokploy (6/12):** el arranque en frío de Render Free (hasta 120 s) ponía en riesgo la demostración. Se desplegó el mismo sistema con `compose.dokploy.yaml` en un VPS con Dokploy: siempre activo, ≈0,3 s por solicitud ligera, API y BD sin puertos públicos. Coste asumido: operar la plataforma y resolver las copias por cuenta propia. Render se conserva como respaldo.
- **Rama única:** se trabaja sobre `main`; la rama `integracion-completa` se descartó porque eliminaba la infraestructura Docker y pruebas.
- **Mutation testing con PIT** ejecutado aparte de `verify`; **Axe** en dos niveles (jsdom y navegador real).
- **SigNoz Cloud** con OpenTelemetry nativo de Spring Boot 4.1, sin agente Java, y lista cerrada de atributos.
- **Datos de demostración** solo ficticios, cargados por la API con un script idempotente.

# Pruebas del login y appointments

`npm test` ejecuta Vitest, Testing Library y Axe-core en jsdom. Se comprueban login/logout, restauración de sesión, errores, CSRF, actividad, agenda, programación, reprogramación, sala de espera, transición de atención y dashboard.

Axe analiza formulario, error y workspace con contraste desactivado por la ausencia de layout real en jsdom. Complementar con revisión visual y teclado; no se atribuye accesibilidad completa a este resultado.

`npm run a11y` es una auditoría independiente con Playwright y
`@axe-core/playwright`, en navegador real, con contraste activo y tags WCAG
2.0/2.1 A/AA. No sustituye ni altera las pruebas de Vitest. Requiere un Compose
local aislado con los datos del cargador demo y credenciales por entorno; realiza
escrituras ficticias y rechaza destinos remotos. Preparación, variables, evidencia
y revisión manual: [Accesibilidad Axe](../../docs/ACCESIBILIDAD_AXE.md).

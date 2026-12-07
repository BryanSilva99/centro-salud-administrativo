# Rediseño visual — fase 1

Aplicación en la rama `rediseno-ui`, 05/12/2026. Alcance: estilos y composición presentacional de las vistas existentes; sin cambios de contratos, permisos, navegación, validaciones ni textos. Fuentes: [sistema visual](DESIGN_SYSTEM.md), [referencias](FIGMA_REFERENCIAS.md), [patrones](PATRONES_UX.md), [catálogo](CATALOGO_VISTAS.md) y los cuatro JSON de `evidencias/`. El catálogo conserva contexto histórico de otras ramas; la cobertura de esta fase corresponde al código integrado actual.

## Tokens implementados

Todos se declaran en `frontend/src/app/styles.css`. Los valores medidos se distinguen de las decisiones de implementación.

| Variables CSS | Valor | Procedencia / uso |
|---|---|---|
| `--primary`, `--text` | `#2d3a5e` | Primary; texto y acciones |
| `--accent` | `#8fa9ff` | Accent; selección y horarios |
| `--surface`, `--background` | `#fffdfb` | Ambos son iguales en Figma |
| `--border` | `#e8e3f0` | Bordes decorativos y separadores |
| `--muted`, `--help` | `#475569`, `#64748b` | Texto secundario y ayuda |
| `--pink`, `--violet` | `#fbe7f1`, `#d7c6ff` | Marca, navegación y variante tardía |
| `--success`, `--warning`, `--danger`, `--info` | `#15803d`, `#b45309`, `#b91c1c`, `#0369a1` | Semántica Figma |
| `--success-subtle`, `--warning-subtle`, `--danger-subtle`, `--info-subtle` | `#f0fdf4`, `#fffbeb`, `#fef2f2`, `#f0f9ff` | Fondos de badges; cancelación usa el fondo rojo medido |
| `--success-notice`, `--danger-notice`, `--info-notice` | `#dcfce7`, `#fee2e2`, `#dbeafe` | Estados del frame 28:867 |
| `--control-border`, `--focus`, `--focus-inverse` | Help, Primary, Surface | Adaptación de contraste; foco de 3 px, separación de 3 px |
| `--hover-surface`, `--disabled-surface` | Info subtle, Border | Decisiones de interacción |
| `--primary-hover`, `--danger-hover` | Color base al 88 %, negro al 12 % | Hover derivado mediante `color-mix`; sin nueva paleta fija |
| `--overlay` | Primary al 48 % | Fondo del diálogo existente; decisión de implementación |
| `--shadow-panel`, `--shadow-dialog` | `none` | La extracción no encontró sombras |
| `--radius-field`, `--radius-button`, `--radius-button-compact` | 8 / 10 / 8 px | Campos; botones iniciales y de cuentas |
| `--radius-panel`, `--radius-badge`, `--radius-mark`, `--radius-illustration` | 12 / 13 / 11 / 32 px | Usos medidos; no constituyen una escala universal de Figma |
| `--space-1` … `--space-8`, `--field-gap` | 4 / 8 / 12 / 16 / 20 / 24 / 28 / 32 px; 30 px | Convención de implementación basada en medidas locales; Figma no publica una escala global |
| `--font-family` | `Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Inter local existente; sin peticiones externas |
| `--font-xs`, `--font-label`, `--font-body`, `--font-lead`, `--font-section`, `--font-brand` | 11 / 12 / 13 / 14 / 15 / 17 px | Tamaños medidos por función |
| `--font-title`, `--font-metric`, `--font-login`, `--font-hero` | 26 / 28 / 30 / 31 px | Títulos, cifras y login |
| `--weight-regular`, `--weight-medium`, `--weight-semibold` | 400 / 500 / 600 | Pesos medidos |
| `--sidebar-width`, `--header-height` | 232 / 64 px; sidebar inicial 248 px | Variantes explícitas, sin reorganizar accesos |

## Componentes y cobertura

Se reutilizan controles HTML y clases compartidas, sin añadir una biblioteca ni envolver cada control en un componente React nuevo.

- Botones secundarios por defecto, primarios, enlaces y acciones de peligro, con hover, foco y disabled. Las acciones sensibles existentes de citas, disponibilidad, modalidades y caja reciben la variante correspondiente.
- Campos, selects, textarea, fieldset y leyendas compartidos. Se mantienen etiquetas, ayudas, restricciones nativas, ARIA y mensajes existentes; se estilizan `aria-invalid` y `:user-invalid` sin introducir validadores.
- Paneles con borde, radio y separación de encabezado; listas seleccionables con estado `aria-pressed` visible mediante borde e indicador, además del color.
- Tablas de cuentas y movimientos con cabecera, separadores, hover/foco por fila e importes a la derecha con cifras tabulares. Desplazamiento horizontal localizado en sus contenedores.
- Badges de sesión, cuentas y los seis estados reales de citas. Los textos siguen comunicando el estado. Avisos de éxito/error; información para estados vacíos y orientación; advertencia para desactivaciones o pérdida temporal de conectividad.
- Login con acceso a la izquierda y panel de marca rosa a la derecha, cruz y geometría CSS ya existentes. Se conserva la marca usada por el código; la imagen no versionada de `public/images` no se incorpora.
- `shared/ui/Icon.tsx`: SVG propios decorativos de navegación y cierre de sesión (`aria-hidden`, `focusable=false`), sin modificar los nombres accesibles.
- Registro/edición de pacientes y turnos: envoltorios presentacionales para grupos de campos en dos columnas, apilados en pantalla estrecha.

La familia inicial de sidebar claro de 248 px y selección rosa se aplica explícitamente a pacientes, recursos y citas (frames 23/24/25). Inicio conserva su composición actual y cuentas/caja la familia tardía oscura de 232 px, con selección Accent y texto Primary. Se conserva la estructura y el orden de navegación existente, incluida su selección por permisos.

## Decisiones donde Figma no define interacción o adaptación

Los estados hover, foco y disabled no tienen variantes medidas. Se derivan de la paleta: foco Primary sobre superficies claras y Surface sobre sidebar oscuro; controles deshabilitados legibles sin reducir su opacidad. El borde lavanda medido se conserva para paneles y divisores; los controles utilizan Help para identificar su límite con contraste superior a 3:1. Las sombras decorativas siguen ausentes; los indicadores interiores de selección son señales de estado.

El aviso de advertencia conserva el fondo violeta de 28:895, con texto Primary y borde Warning: Warning sobre violeta solo daría 3.21:1 para texto normal. Los badges de espera/ausencia usan Warning sobre el fondo claro medido de espera. No se crean estados del negocio a partir de nombres del mockup.

El interlineado de títulos usa `normal`; el cuerpo usa 1.5 por legibilidad. Este último es una decisión CSS y no una conversión del AUTO de Figma. Inter se referencia mediante el `@font-face` y el archivo local ya existentes; se comprobó que es un TrueType Inter Variable. La fuente efectivamente renderizada queda pendiente de comprobación en navegador.

Los frames solo definen escritorio. Se usa flujo normal, alturas flexibles y padding vertical adaptable en login para evitar la altura mínima anterior de 860 px en una pantalla de 768 px. La agenda pasa a una columna por debajo de 1200 px sin cambiar el orden del DOM; los campos se apilan a 680 px, y atención pasa a una columna a 1050 px. La navegación conserva sus controles. Se respeta `prefers-reduced-motion` para animación, transición y desplazamiento.

## Verificación y límites

- `npm test`, desde `frontend/`: **86 pruebas, 12 archivos, todos pasan**. No se modificaron pruebas ni aserciones.
- `npm run build`, desde `frontend/`: **correcto**, incluidos TypeScript y empaquetado Vite.
- `git diff --check`: correcto.
- Cálculo de contraste sRGB de pares de tokens: texto base 11.02:1, secundario 7.47:1, ayuda/borde de control 4.69:1 sobre Surface; selección Primary/Accent 4.94:1; avisos éxito 4.57:1, error 5.30:1 e información 4.86:1; advertencia Primary/violeta 7.14:1. Los badges semánticos superan 4.5:1. Esto comprueba esos pares, no acredita una auditoría completa de accesibilidad.
- Se intentó una revisión temporal en Chromium con respuestas sintéticas y sin iniciar servidores. El sandbox bloqueó el arranque del navegador con `sandbox_host_linux.cc: Operation not permitted`. No se obtuvieron capturas ni se verificó el render efectivo a 1366×768/1024, Firefox o zoom. El script temporal está fuera del repositorio.
- No se ejecutó `npm run a11y`, conforme a la tarea. No se inició ningún servicio persistente ni se hizo commit.

Antes de la exposición: revisión del render a 1366×768 y 1024 px, fuente efectiva, teclado/zoom y `npm run a11y` por el revisor en su entorno con datos. Para la fase 2 quedan los cambios de navegación y cualquier evolución de comportamiento; esta fase conserva las validaciones y errores generales existentes, sin inventar errores de API asociados a campos individuales ni funcionalidades del mockup. No se declara fidelidad píxel a píxel con los 44 frames.

## Archivos de esta fase

Todos los cambios de aplicación están en `frontend/src`:

| Área | Archivos |
|---|---|
| Aplicación | `app/styles.css`, `app/App.tsx` |
| Compartidos | `shared/ui/Icon.tsx` (nuevo) |
| Identidad | `features/identity/components/SessionView.tsx`, `LoginForm.tsx`, `RolesPanel.tsx`, `FormulariosCuenta.tsx`, `VinculoProfesional.tsx` |
| Pacientes | `features/administration/components/RegistrarPacienteForm.tsx`, `EditarPacienteForm.tsx`, `BuscarPacientesPanel.tsx` |
| Recursos | `features/administration/components/ServiciosPanel.tsx`, `ServicioForm.tsx`, `ConsultoriosPanel.tsx`, `ConsultorioForm.tsx`, `ProfesionalesPanel.tsx`, `ProfesionalForm.tsx` |
| Disponibilidad | `features/administration/components/DisponibilidadPanel.tsx`, `TurnoForm.tsx` |
| Citas y caja | `features/appointments/components/AppointmentsWorkspace.tsx`, `features/billing/components/BillingView.tsx` |
| Documentación | `docs/ui-ux/REDISENO_FASE_1.md` (este documento) |

Los archivos no versionados que ya existían al empezar (`docs/BITACORA_IA.md`, `docs/evidencias-ia/`, `frontend/public/images/`) se dejaron intactos. No se cambian backend, API, dependencias ni despliegue.

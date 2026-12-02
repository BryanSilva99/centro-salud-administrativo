# T-02 · Mutation testing — EV-02 / RNF-12

## Reproducción y alcance

Campaña realizada el 2 de diciembre de 2026 sobre la base Git
`2b83a7b5fdf718f96a7778897feda4bb2fa63652`, más los cambios locales de configuración
PIT y pruebas descritos aquí. Java OpenJDK 21.0.13.1, PIT **1.22.0**,
`pitest-junit5-plugin` **1.2.3**; operadores predeterminados de PIT.
La compatibilidad se comprobó ejecutando las campañas con el JUnit Platform
resuelto por el proyecto. [Compatibilidad del plugin JUnit 5](https://github.com/pitest/pitest-junit5-plugin).

Desde `backend`:

```sh
./mvnw test-compile org.pitest:pitest-maven:mutationCoverage
```

No hay ejecución de PIT enlazada a `verify`, ni umbral porcentual que oculte
supervivientes. Se generan HTML y XML en `backend/target/pit-reports/`.
La evidencia final se conserva en [evidencias/pitest/index.html](evidencias/pitest/index.html),
con [XML final de campaña 2](evidencias/pitest/mutations.xml),
[XML inicial de campaña 1](evidencias/pitest/campaign-1-initial.xml),
[XML final de campaña 1](evidencias/pitest/campaign-1-final.xml) y registros identificados
por campaña. El HTML principal corresponde a la campaña 2.
Para actualizar la evidencia, copiar el contenido completo de `target/pit-reports/`
a `docs/evidencias/pitest/` desde la raíz, conservando por separado los XML históricos.

En la campaña 1, `targetClasses` incluyó exclusivamente los dos patrones siguientes;
la campaña 2 conserva ambos y añade las cinco clases enumeradas en su sección:

- `pe.centrosalud.modules.appointments.domain.*`: `HorarioCita` verifica intervalos
  positivos y superposición semiabierta (RN-07); `Cita` conserva las transiciones,
  versiones, motivos y responsables de reserva, atención y cierre.
- `pe.centrosalud.modules.billing.domain.*`: `Cargo` valida importe y vigencia;
  `Pago` valida importe positivo y distingue cobro/devolución (RN-13);
  `SesionCaja` valida fondo y distingue estados (RN-15);
  `SolicitudReversion` valida motivo y distingue resoluciones (RN-14).

PIT generó mutaciones en esas seis clases. También están dentro de los patrones
los enums, `Reprogramacion` y `package-info`, pero no generaron mutaciones con
los operadores y filtros predeterminados. No se excluyeron métodos ni mutantes
manualmente. El universo de 98 corresponde a los mutantes que PIT emitió después
de sus filtros; no es un conteo de toda alteración concebible del código.

`targetTests = pe.centrosalud.unit.*` utiliza únicamente las pruebas unitarias,
incluidas las de casos de uso con repositorios simulados, sin PostgreSQL.
Las campañas pasaron la comprobación inicial de pruebas sin mutaciones. PIT
examinó 47 clases de prueba inicialmente y 49 tras las mejoras; los conteos
«Ran tests» de sus registros son ejecuciones durante mutación, no pruebas únicas.

## Campaña 1: dominio — resultados

| Campaña | Generados | Muertos | Supervivientes | Sin cobertura | Mutation score |
|---|---:|---:|---:|---:|---:|
| Inicial | 98 | 78 | 5 | 15 | 79,59 % |
| Final | 98 | 97 | 1 | 0 | 98,98 % |

Mutation score = muertos / generados × 100, sin descontar equivalentes.
PIT redondea esos valores a 80 % y 99 %. La cobertura de líneas de las clases
mutadas pasó de 204/243 (84 %) a 218/243 (90 %). En ambas campañas hubo cero
mutantes con timeout, error de ejecución/memoria, no viables o de otro estado.
Los mutantes sin cobertura se contabilizan separadamente de `SURVIVED`.

## Análisis de los cinco supervivientes iniciales

Las líneas corresponden al código de producción, que no fue modificado.

| Clase, método y línea | Alteración | Análisis y resultado final |
|---|---|---|
| `Cita.<init>`, 68 | `duracionMinutos <= 0` pasa a `< 0` | Permitía duración cero con un horario válido. `ReglasCitaTest.duracionCeroNoEsUnaReservaValida` comprueba el rechazo. Muerto. |
| `Cita.motivoObligatorio`, 378 | `length > 500` pasa a `>= 500` | Rechazaba un motivo válido de exactamente 500 caracteres. La prueba acepta 500 y rechaza 501. Muerto. |
| `Cita.reprogramar`, 244 | Incremento de versión pasa a decremento | Se comprueba versión 1, horario nuevo y rechazo de un segundo cambio con versión obsoleta. Muerto. |
| `Cargo.estaVigente`, 24 | Retorno constante `true` | Consideraba vigente un cargo anulado. `EstadosEconomicosTest` verifica vigencia y anulación para todos los estados. Muerto. |
| `HorarioCita.desde`, 18 | `duracionMinutos <= 0` pasa a `< 0` | Equivalente: para cero, el horario construido tiene inicio igual a fin y el constructor rechaza `!fin.isAfter(inicio)`; las duraciones negativas se rechazan en ambos caminos y las positivas se conservan. La prueba de duración cero sigue pasando también bajo el mutante. Permanece superviviente, sin cambiar aceptación de entradas ni tipo de excepción; solo cambia el mensaje explicativo. No se fija ese mensaje para fabricar una muerte. |

## Los quince mutantes inicialmente sin cobertura

Todos quedaron muertos en la campaña final mediante comprobaciones de contratos
observables, sin cambiar producción:

| Clase y método | Mutantes | Comprobación añadida |
|---|---:|---|
| `Cita.atencionFinalizadaPor` | 1 | Responsable de finalización conservado. |
| `Cita.atencionIniciadaPor` | 1 | Responsable de inicio conservado. |
| `Cita.cerradaPor` | 1 | Responsable de cancelación conservado. |
| `Cita.creadaEn` | 1 | Fecha de creación del reloj suministrado. |
| `Cita.creadaPor` | 1 | Autor de la reserva conservado. |
| `Cita.llegadaPor` | 1 | Responsable de recepción conservado. |
| `Cita.modalidad` | 1 | Modalidad económica conservada. |
| `Cita.restaurar` (sobrecargas, líneas 145 y 195) | 2 | Restauración de identidad, versión y marcas de cierre. |
| `SolicitudReversion.estaAprobada` | 2 | Predicado verdadero solo para APROBADA. |
| `SolicitudReversion.estaRechazada` | 2 | Predicado verdadero solo para RECHAZADA. |
| `SesionCaja.estaCerrada` | 2 | Predicado verdadero solo para CERRADA. |

Los predicados se prueban con todos los estados de sus enums. Las nuevas pruebas
se encuentran en `ReglasCitaTest` y `billing/EstadosEconomicosTest`.

## Verificación de campaña 1 y límites actuales

Se ejecutó `spotless:check`, se corrigió el formato con `spotless:apply` y se
repitió `spotless:check` correctamente. Al terminar se ejecutaron, en orden,
`./mvnw spotless:apply` y `./mvnw verify`: **BUILD SUCCESS**, 241 pruebas
contabilizadas, 118 omitidas por las condiciones existentes, 123 ejecutadas,
cero errores y cero fallos. Las pruebas PostgreSQL requieren
`RUN_POSTGRES_TESTS=true`; no se activaron ni se inició infraestructura.

La campaña 2 amplía el alcance a `ConsultarSaldo`, `RegistrarPago`, `CerrarCaja`,
`AprobarReversion` y `Dinero`: ahora se mutan el cálculo del saldo, los límites de
pago, los filtros y validaciones de cierre y la separación solicitante/aprobador.
`CajaIntegrada` permanece fuera: la búsqueda en `src/test` solo encuentra
`integration/CajaIntegradaHttpTest`, condicionada por `RUN_POSTGRES_TESTS=true`,
sin pruebas en `pe.centrosalud.unit.*` de sus reglas de saldo/cierre/aprobación.
No se puede extender el resultado de los casos de uso a esa orquestación ni a
sus controles de permisos o efectos transaccionales. No se modificó producción,
no se excluyeron mutantes y PIT sigue sin enlazarse a `verify`.

Tampoco se mutan adaptadores HTTP/PostgreSQL, seguridad ni otros módulos.
La campaña no sustituye las pruebas de concurrencia de RNF-03: exclusión de
reservas simultáneas, cobros concurrentes, atomicidad de reversiones y carrera
cobro/cierre necesitan pruebas independientes con PostgreSQL. Los filtros de PIT
y los operadores predeterminados tampoco prueban toda posible alteración de una
regla. Los equivalentes restantes se conservan visibles, sin exclusiones ni cambios
de producción para mejorar el porcentaje.


## Campaña 2: casos de uso de caja

Ejecutada el 2 de diciembre de 2026 con las mismas versiones, operadores y comando
anteriores, manteniendo `targetTests = pe.centrosalud.unit.*`. Los nuevos objetivos
son nombres exactos, sin comodín de paquete:

| Clase bajo `pe.centrosalud.modules.billing.application.usecases` | Regla incluida |
|---|---|
| `RegistrarPago` | Importe positivo, precisión monetaria, referencia no efectiva, sesión abierta, límite de saldo y estado PARCIAL/PAGADO (RN-13/RN-15). |
| `ConsultarSaldo` | Cargo menos cobros más devoluciones, saldo cero al anular y consulta por paciente (RN-13). |
| `CerrarCaja` | Solo efectivo: fondo + cobros − devoluciones, diferencia declarada y motivo obligatorio (RN-15). |
| `AprobarReversion` | Solicitud pendiente, solicitante distinto del aprobador y resolución (RN-14). |
| `Dinero` | No negativo, máximo dos decimales significativos y máximo 9999999999.99 soles. |

`CajaIntegrada` no se añadió por la ausencia de las pruebas unitarias sin
PostgreSQL exigidas para autorizar su inclusión. No se añadieron otros casos de uso.

### Inicial → final de la ampliación

La medición inicial ya contiene las pruebas finales de la campaña 1, antes de
incorporar `ReglasCajaTest` y `DineroTest`. Ambas ejecuciones pasaron la validación
sin mutaciones de PIT (49 y 51 clases de prueba examinadas, respectivamente).

| Campaña 2 | Generados | Muertos | Supervivientes | Sin cobertura | Mutation score |
|---|---:|---:|---:|---:|---:|
| Inicial, dominio + cinco clases | 138 | 122 | 9 | 7 | 88,41 % |
| Final, dominio + cinco clases | 138 | 136 | 2 | 0 | 98,55 % |
| Solo las cinco clases nuevas, inicial | 40 | 25 | 8 | 7 | 62,50 % |
| Solo las cinco clases nuevas, final | 40 | 39 | 1 | 0 | 97,50 % |

El score no descuenta equivalentes. PIT redondea el total a 88 % y 99 %.
Cobertura de líneas de las clases mutadas: 330/363 (91 %) → 336/363 (93 %).
Cero timeouts, errores de ejecución/memoria, mutantes no viables u otros estados
en las dos ejecuciones; ninguna exclusión manual.

Evidencia: [XML inicial](evidencias/pitest/campaign-2-initial.xml),
[XML final](evidencias/pitest/campaign-2-final.xml),
[registro inicial](evidencias/pitest/campaign-2-initial.log),
[registro final](evidencias/pitest/campaign-2-final.log) y
[HTML final](evidencias/pitest/index.html). Los XML de campaña 1 están conservados
como `campaign-1-initial.xml` y `campaign-1-final.xml`, con sus registros.

### Análisis de cada superviviente inicial

| Clase, método y línea | Alteración | Resultado y justificación |
|---|---|---|
| `RegistrarPago.ejecutar`, 39 | `importe <= 0` pasa a `< 0` | Sigue vivo; equivalente respecto a la regla de negocio: un pago cero puede superar esta primera guarda, pero `new Pago` rechaza cero con `IllegalArgumentException` antes de cualquier `guardar`. Si falla la búsqueda del cargo/sesión, también se rechaza sin persistencia. Puede cambiar el mensaje o realizar lecturas adicionales, pero nunca acepta ni guarda el pago. La prueba de cero comprueba rechazo y ausencia de escrituras; no se comprueban mensajes ni orden de lecturas para matarlo artificialmente. |
| `RegistrarPago.ejecutar`, 81 | Niega igualdad con el saldo al elegir estado | Muerto: se verifica el cargo guardado como PARCIAL para S/20 y PAGADO para S/60 con saldo S/60 tras una devolución. |
| `RegistrarPago.ejecutar`, 43 | Elimina `Dinero.validar` | Muerto: el pago S/0.001 es rechazado antes de guardar. `Pago` por sí solo solo comprueba positividad. |
| `CerrarCaja.ejecutar`, 31 | Elimina `Dinero.validar` | Muerto: el cierre rechaza efectivo negativo y con más de dos decimales, sin guardar. |
| `CerrarCaja.lambda$ejecutar$0`, 41 | Filtro de cobros retorna siempre `true` | Muerto: el cierre mixto distingue cobros/devoluciones y medios; S/100 + S/300 − S/40 = S/360, declarados S/350 dejan −S/10. |
| `Dinero.validar`, 10 | `< 0` pasa a `<= 0` | Muerto: cero es válido para dinero (fondo/conteo), aunque no para un pago. |
| `Dinero.validar`, 11 | Escala `> 2` pasa a `>= 2` | Muerto: S/0.01 y S/1.2300 deben admitirse tras normalizar ceros. |
| `Dinero.validar`, 12 | Máximo `>` pasa a `>=` | Muerto: se acepta exactamente 9999999999.99 y se rechaza 10000000000.00. |
| `HorarioCita.desde`, 18 | Límite de duración `<= 0` pasa a `< 0` | Equivalente heredado de campaña 1: el constructor rechaza el intervalo vacío. Conserva la justificación anterior. |

### Análisis de los siete mutantes inicialmente sin cobertura

| Ubicación | Cantidad | Prueba que ahora los detecta |
|---|---:|---|
| `RegistrarPago.ejecutar`, 44, negaciones de referencia nula/en blanco | 2 | TARJETA, TRANSFERENCIA y OTRO rechazan referencia nula, vacía o de espacios; la prueba de pago total acepta referencia válida. |
| `RegistrarPago.lambda$ejecutar$0`, 49, excepción por cargo inexistente retorna null | 1 | Cargo inexistente debe producir `IllegalArgumentException`, sin guardar. |
| `RegistrarPago.lambda$ejecutar$1`, 57, excepción por sesión inexistente retorna null | 1 | Sesión inexistente debe producir `IllegalArgumentException`, sin guardar. |
| `CerrarCaja.ejecutar`, 54, negación de motivo en blanco | 1 | Una diferencia de −S/10 con motivo de espacios se rechaza sin guardar. |
| `CerrarCaja.lambda$ejecutar$1`, 46, negación del medio efectivo | 1 | Devoluciones de efectivo se descuentan y las de transferencia no afectan el efectivo esperado. |
| `ConsultarSaldo.consultarPorPaciente`, 51, retorna lista vacía | 1 | Se verifica la lista de cargos del paciente devuelta por el repositorio. |

Todos quedaron muertos. También se comprueba expresamente saldo S/80 − S/30 +
S/10 = S/60, conservación de movimientos y saldo cero para cargo anulado.
Los mutantes de `AprobarReversion`, incluido el que niega la comparación de
identidades, ya murieron en la medición inicial por las pruebas existentes;
no se inventaron defectos ni pruebas duplicadas de esa separación.

Los operadores predeterminados de PIT no sustituyen llamadas de `BigDecimal`
como `add`/`subtract` por otras operaciones: las pruebas comprueban las fórmulas,
pero este informe no afirma que se hayan generado mutantes aritméticos para esas
llamadas. Se conservaron los operadores de campaña 1 para comparar sin cambiar
el universo entre las mediciones inicial y final de la ampliación.

### Verificación final de campaña 2

Tras la campaña final se ejecutó `./mvnw spotless:apply` y después `./mvnw verify`:
**BUILD SUCCESS**. Surefire contabilizó 260 pruebas: 142 ejecutadas y 118 omitidas,
sin errores ni fallos. `verify` comprobó también Spotless; previamente se había
corregido y vuelto a comprobar el formato con `spotless:check`. Las omisiones
mantienen las condiciones existentes de PostgreSQL; no se inició infraestructura.
No se modificó código de producción ni se realizó commit.

## Resumen para diapositiva

- Se mutaron los dominios de citas/caja y cinco casos de uso monetarios con PIT 1.22.0.
- Campaña 1: 97/98 muertos, score final 98,98 %; un equivalente.
- Campaña 2 ampliada: 136/138 muertos, score final 98,55 %; dos equivalentes, cero sin cobertura.
- Las cinco clases añadidas alcanzaron 39/40 muertos (97,50 %), sin cambiar producción.
- Ejemplo detectado: incluir pagos con tarjeta como efectivo altera el cierre esperado de S/360.
- CajaIntegrada y las carreras concurrentes con PostgreSQL requieren verificación independiente.

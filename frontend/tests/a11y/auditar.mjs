// Auditoría con API real: usar exclusivamente un Compose local de pruebas con datos demo.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium, firefox } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { Api, esperarSalud, proximoLunes, sumarDias } from '../../../infra/demo/cargar-demo.mjs';

const env = process.env;
const require = createRequire(import.meta.url);
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const viewport = { width: 1366, height: 768 };
const fase = env.A11Y_FASE || 'despues';
const motor = env.A11Y_BROWSER || 'chromium';
const fecha = env.DEMO_FECHA || proximoLunes();
const salida = new URL(`../../../docs/evidencias/axe/${fase}/${motor}/`, import.meta.url);
const secretos = Object.entries(env).filter(([k, v]) => v && /PASSWORD|IDENTIFIER/.test(k)).map(([, v]) => v).sort((a, b) => b.length - a.length);
const resumen = [];
let browser;
let api;
let citaConcurrente;

function limpiar(value) {
  const patron = secretos.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const expresion = patron ? new RegExp(patron, 'g') : null;
  function visitar(dato) {
    if (typeof dato === 'string') return expresion ? dato.replace(expresion, '[credencial omitida]') : dato;
    if (Array.isArray(dato)) return dato.map(visitar);
    if (dato && typeof dato === 'object') return Object.fromEntries(Object.entries(dato).map(([k, v]) => [k, visitar(v)]));
    return dato;
  }
  return visitar(value);
}

function requerido(nombre) {
  assert(env[nombre]?.trim(), `Falta la variable ${nombre}.`);
  return env[nombre];
}
async function guardar(nombre, value) {
  await writeFile(new URL(nombre, salida), JSON.stringify(limpiar(value), null, 2) + '\n');
}
async function visible(locator) { await locator.waitFor({ state: 'visible' }); }
async function listo(page) {
  await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some(n => /^Cargando/.test(n.textContent)));
  await page.waitForFunction(() => ![...document.querySelectorAll('button:disabled')].some(n => /^(Guardando|Registrando|Ingresando)/.test(n.textContent)));
  await page.evaluate(() => document.fonts.ready);
}
async function auditar(page, estado, rol) {
  await listo(page);
  // No exclusiones ni disableRules: color-contrast se ejecuta con layout real.
  const resultado = await new AxeBuilder({ page }).withTags(tags).analyze();
  assert([...resultado.passes, ...resultado.violations, ...resultado.incomplete].some(r => r.id === 'color-contrast'), 'Contraste no ejecutado.');
  // Evidencia para investigar indeterminados: estilos y geometría, sin valores de campos.
  const revision = [];
  for (const regla of resultado.incomplete) {
    for (const nodo of regla.nodes) {
      const selector = nodo.target[0];
      if (typeof selector !== 'string') continue;
      const estilos = await page.locator(selector).first().evaluate(el => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { color: s.color, background: s.backgroundColor, fontSize: s.fontSize, fontWeight: s.fontWeight,
          rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          ancestors: [...(function* () { for (let n = el.parentElement; n; n = n.parentElement) yield n; })()].map(n => ({ tag: n.tagName, background: getComputedStyle(n).backgroundColor })) };
      });
      revision.push({ regla: regla.id, target: nodo.target, estilos });
    }
  }
  // Axe serializa HTML; eliminar valores de inputs incluso si el campo es de texto.
  for (const grupo of ['violations', 'incomplete']) for (const regla of resultado[grupo]) for (const nodo of regla.nodes) {
    nodo.html = nodo.html.replace(/\svalue="[^"]*"/g, ' value="[valor omitido]"');
  }
  const impactos = Object.fromEntries(['critical', 'serious', 'moderate', 'minor'].map(i => [i, resultado.violations.filter(v => v.impact === i).length]));
  const fila = { estado, rol, impactos, nodos: resultado.violations.reduce((n, r) => n + r.nodes.length, 0), incomplete: resultado.incomplete.map(r => ({ id: r.id, nodos: r.nodes.length })) };
  resumen.push(fila);
  await guardar(`${estado}.json`, { ...fila, fechaDemo: fecha, fase, viewport, tags, contraste: true,
    browser: { motor, version: browser.version() }, playwright: require('playwright/package.json').version,
    axePlaywright: require('../../package.json').devDependencies['@axe-core/playwright'],
    testEngine: resultado.testEngine, testEnvironment: resultado.testEnvironment, timestamp: resultado.timestamp,
    ruta: new URL(page.url()).pathname, violations: resultado.violations, incomplete: resultado.incomplete,
    revision, passes: resultado.passes.map(r => ({ id: r.id, nodos: r.nodes.length })), inapplicable: resultado.inapplicable.map(r => r.id) });
  console.log(`${estado}: ${resultado.violations.length} reglas infringidas; ${resultado.incomplete.length} reglas indeterminadas.`);
}
async function sesion(rol, base) {
  const identifier = requerido(`${rol}_IDENTIFIER`);
  const password = rol === 'ADMIN' ? requerido('ADMIN_PASSWORD') : (env[`${rol}_PASSWORD`] || requerido('DEMO_PASSWORD'));
  const context = await browser.newContext({ viewport, locale: 'es-PE', timezoneId: 'America/Lima' });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(base);
  await page.getByLabel('Identificador', { exact: true }).fill(identifier);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await visible(page.getByRole('button', { name: 'Cerrar sesión', exact: true }));
  await auditar(page, `inicio-${rol.toLowerCase()}`, rol);
  return { context, page };
}
async function salir({ context, page }) {
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await visible(page.getByRole('heading', { name: 'Iniciar sesión', exact: true }));
  await context.close();
}
async function agenda(page) {
  await page.getByRole('button', { name: 'Agenda y citas', exact: true }).click();
  await visible(page.getByRole('heading', { name: 'Agenda del día' }));
  await page.locator('.agenda-panel').getByLabel('Fecha', { exact: true }).fill(fecha);
  await listo(page);
}

async function ejecutar() {
  assert(['antes', 'despues'].includes(fase), 'A11Y_FASE debe ser antes o despues.');
  assert(['chromium', 'firefox'].includes(motor), 'A11Y_BROWSER debe ser chromium o firefox.');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(fecha) && sumarDias(fecha, 0) === fecha, 'DEMO_FECHA no válida.');
  const base = new URL(requerido('BASE_URL'));
  assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) && ['http:', 'https:'].includes(base.protocol) && !base.username && !base.password && !base.search && !base.hash && base.pathname === '/', 'La auditoría escribe datos ficticios: BASE_URL debe ser un origen local, nunca Render.');
  for (const key of ['ADMIN_IDENTIFIER', 'ADMIN_PASSWORD', 'REC_IDENTIFIER', 'CAJ_IDENTIFIER', 'PRO_IDENTIFIER']) requerido(key);
  if (!env.DEMO_PASSWORD) for (const rol of ['REC', 'CAJ', 'PRO']) requerido(`${rol}_PASSWORD`);
  await esperarSalud(new URL('/health', base));
  await mkdir(salida, { recursive: true });
  // Una repetición fallida no debe conservar el resumen de una ejecución anterior.
  await rm(new URL('resumen.json', salida), { force: true });
  browser = await ({ chromium, firefox })[motor].launch();
  const anon = await browser.newContext({ baseURL: base.origin, viewport, locale: 'es-PE', timezoneId: 'America/Lima' });
  const login = await anon.newPage();
  await login.goto(base.origin);
  await visible(login.getByRole('heading', { name: 'Iniciar sesión' }));
  await auditar(login, 'login-vacio', 'anónimo');
  // Una cuenta inexistente evita bloquear las cuentas de demo; no se reintenta login.
  const inexistente = `axe.inexistente.${randomBytes(6).toString('hex')}`;
  secretos.push(inexistente);
  await login.getByLabel('Identificador', { exact: true }).fill(inexistente);
  const passwordInvalido = randomBytes(18).toString('hex');
  secretos.push(passwordInvalido);
  await login.getByLabel('Contraseña', { exact: true }).fill(passwordInvalido);
  await login.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await visible(login.getByRole('alert'));
  await auditar(login, 'login-error', 'anónimo');
  await anon.close();

  const rec = await sesion('REC', base.origin);
  const page = rec.page;
  await page.getByRole('button', { name: 'Buscar pacientes', exact: true }).click();
  await visible(page.getByRole('table', { name: 'Pacientes encontrados en esta página', exact: true }));
  await auditar(page, 'pacientes-lista', 'REC');
  await page.getByRole('table', { name: 'Pacientes encontrados en esta página', exact: true }).getByRole('button', { name: /Paciente Ficticio 01/ }).click();
  await visible(page.getByRole('heading', { name: /^Editar paciente/ }));
  await auditar(page, 'pacientes-edicion', 'REC');
  await page.getByRole('button', { name: 'Registrar paciente', exact: true }).click();
  const form = page.getByRole('form', { name: 'Registrar paciente', exact: true });
  await visible(form);
  await auditar(page, 'pacientes-registro', 'REC');
  await form.getByLabel('Tipo de documento').selectOption('CE');
  await form.getByLabel('Número de documento').fill('DEMO00001');
  await form.getByLabel('Nombres', { exact: true }).fill('Paciente Ficticio AXE');
  await form.getByLabel('Apellidos', { exact: true }).fill('DEMOSTRACION NO REAL');
  await form.getByLabel('Fecha de nacimiento').fill('2000-01-01');
  await form.getByRole('button', { name: 'Registrar paciente', exact: true }).click();
  await visible(form.getByRole('alert'));
  await auditar(page, 'pacientes-registro-error', 'REC');
  await form.getByLabel('Número de documento').fill(`AXE${randomBytes(3).toString('hex').toUpperCase()}`);
  await form.getByRole('button', { name: 'Registrar paciente', exact: true }).click();
  await visible(form.getByRole('status'));
  await auditar(page, 'pacientes-registro-resultado', 'REC');

  await agenda(page);
  await visible(page.getByRole('table', { name: /^Citas del/ }).getByRole('row').nth(1));
  await auditar(page, 'agenda', 'REC');
  await page.getByRole('button', { name: 'Reprogramar', exact: true }).first().click();
  await visible(page.getByRole('dialog'));
  await auditar(page, 'citas-reprogramacion-dialogo', 'REC');
  await page.getByRole('dialog').getByRole('button', { name: /Cerrar/ }).click();
  await page.getByRole('button', { name: 'Cancelar cita', exact: true }).first().click();
  await visible(page.getByRole('dialog'));
  await auditar(page, 'citas-cancelacion-dialogo', 'REC');
  await page.getByRole('dialog').getByRole('button', { name: /Cerrar/ }).click();
  const booking = page.locator('.booking-panel');
  await booking.getByLabel('Fecha', { exact: true }).fill(fecha);
  await booking.getByRole('combobox', { name: /^Paciente/ }).selectOption(await booking.locator('option').filter({ hasText: 'Paciente Ficticio 08' }).getAttribute('value'));
  await booking.getByRole('combobox', { name: /^Servicio/ }).selectOption({ label: 'DEMO Medicina general (30 min)' });
  await booking.getByRole('combobox', { name: /^Modalidad/ }).selectOption(await booking.getByRole('combobox', { name: /^Modalidad/ }).locator('option').filter({ hasText: 'Particular' }).getAttribute('value'));
  await visible(booking.getByRole('radio').first());
  await booking.getByRole('radio').first().focus();
  await booking.getByRole('radio').first().press('Space');
  await auditar(page, 'citas-programacion', 'REC');
  const datos = await booking.locator('form').evaluate(f => {
    const valor = nombre => [...f.querySelectorAll('label')].find(l => l.firstChild.textContent === nombre)?.querySelector('select,input')?.value;
    return { pacienteId: valor('Paciente'), profesionalId: valor('Profesional'), servicioId: valor('Servicio'), consultorioId: valor('Consultorio'), modalidad: valor('Modalidad'), fecha: valor('Fecha'), hora: f.querySelector('input[type=radio]:checked').value };
  });
  // Carrera real: otro cliente ocupa el horario después de consultar disponibilidad.
  api = await new Api(base.origin).login(env.REC_IDENTIFIER, env.REC_PASSWORD || env.DEMO_PASSWORD);
  citaConcurrente = await api.escribir('POST', '/api/citas', datos, [201]);
  try {
    const respuesta = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/citas');
    await booking.getByRole('button', { name: 'Programar cita' }).click();
    assert.equal((await respuesta).status(), 409, 'Debe ser un conflicto real, no otro rechazo.');
    await visible(page.getByRole('alert'));
    await auditar(page, 'citas-conflicto', 'REC');
  } finally {
    await api.escribir('PUT', `/api/citas/${citaConcurrente.id}/cancelacion`, { version: citaConcurrente.version, motivo: 'Fin de carrera ficticia de auditoría AXE' });
    citaConcurrente = null;
  }
  const programada = page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/citas');
  await booking.getByRole('button', { name: 'Programar cita' }).click();
  const response = await programada;
  assert.equal(response.status(), 201);
  const citaPropia = await response.json();
  await visible(page.getByRole('status').filter({ hasText: 'La cita se programó correctamente.' }));
  await auditar(page, 'citas-programacion-resultado', 'REC');
  await page.getByRole('tab', { name: 'Resumen del día', exact: true }).click();
  await visible(page.getByText('Total de citas', { exact: true }));
  await auditar(page, 'dashboard-rec', 'REC');
  await salir(rec);

  const pro = await sesion('PRO', base.origin);
  await agenda(pro.page);
  await auditar(pro.page, 'agenda-pro', 'PRO');
  await pro.page.getByRole('tab', { name: 'Sala de espera y atención', exact: true }).click();
  await listo(pro.page);
  await auditar(pro.page, 'atencion-pro', 'PRO');
  await salir(pro);

  const caj = await sesion('CAJ', base.origin);
  await caj.page.getByRole('button', { name: 'Caja y cobros', exact: true }).click();
  await caj.page.getByLabel('Fecha de las citas', { exact: true }).fill(fecha);
  await caj.page.getByRole('button', { name: 'Actualizar caja', exact: true }).click();
  await caj.page.getByRole('combobox', { name: /^Cita/ }).locator(`option[value="${citaPropia.id}"]`).waitFor({ state: 'attached' });
  await auditar(caj.page, 'caja-cargos', 'CAJ');
  await caj.page.getByRole('combobox', { name: /^Cita/ }).selectOption(citaPropia.id);
  await caj.page.getByRole('button', { name: 'Generar cargo', exact: true }).click();
  await visible(caj.page.getByRole('heading', { name: 'Registrar pago', exact: true }));
  await auditar(caj.page, 'caja-registro-pago', 'CAJ');
  await caj.page.getByLabel('Importe del pago', { exact: true }).fill('1');
  await caj.page.getByRole('button', { name: 'Registrar pago', exact: true }).click();
  await visible(caj.page.getByRole('status').filter({ hasText: 'Pago registrado' }));
  await auditar(caj.page, 'caja-pago-resultado-saldo', 'CAJ');
  await caj.page.getByRole('button', { name: 'Ver resumen antes del cierre', exact: true }).click();
  await visible(caj.page.getByText('Efectivo esperado:', { exact: false }));
  await auditar(caj.page, 'caja-resumen-cierre', 'CAJ');
  await salir(caj);

  const adm = await sesion('ADMIN', base.origin);
  await adm.page.getByRole('button', { name: 'Usuarios y roles', exact: true }).click();
  await visible(adm.page.getByRole('table'));
  await auditar(adm.page, 'usuarios-lista', 'ADM');
  await adm.page.getByRole('button', { name: `${env.PRO_IDENTIFIER} · Activa`, exact: true }).click();
  await visible(adm.page.getByRole('group', { name: 'Roles de la cuenta', exact: true }));
  await auditar(adm.page, 'usuarios-edicion-roles', 'ADM');
  await salir(adm);
  await guardar('resumen.json', { fase, browser: { motor, version: browser.version() }, viewport, fechaDemo: fecha, estados: resumen,
    totales: Object.fromEntries(['critical', 'serious', 'moderate', 'minor'].map(i => [i, resumen.reduce((n, r) => n + r.impactos[i], 0)])) });
  if (resumen.some(r => r.impactos.critical || r.impactos.serious)) process.exitCode = 1;
}

try { await ejecutar(); }
catch (error) {
  console.error(limpiar(String(error.message)));
  process.exitCode = 1;
} finally {
  if (citaConcurrente && api) {
    await api.escribir('PUT', `/api/citas/${citaConcurrente.id}/cancelacion`, { version: citaConcurrente.version, motivo: 'Limpieza de carrera ficticia AXE' }).catch(() => console.error('Revisar manualmente la reserva temporal AXE; no se pudo cancelar.'));
  }
  if (api) await api.escribir('POST', '/api/auth/logout', undefined, [204]).catch(() => console.error('No se confirmó logout de la sesión auxiliar.'));
  await browser?.close();
}

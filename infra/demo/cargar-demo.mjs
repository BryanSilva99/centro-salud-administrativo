// Datos exclusivamente HTTP. No importa módulos de BD ni escribe archivos de estado/credenciales.
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const ZONA = 'America/Lima';
class ErrorDemo extends Error {}
const sesiones = [];
const estadisticas = new Map();
const avisos = new Set();

export function fechaLima(ahora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function proximoLunes(hoy = fechaLima()) {
  const dia = new Date(`${hoy}T12:00:00Z`).getUTCDay();
  return sumarDias(hoy, ((8 - dia) % 7) || 7);
}

export function claveOperacion(texto) {
  const hex = createHash('sha256').update(`centro-salud-demo-v1:${texto}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function contar(tipo, accion) {
  const fila = estadisticas.get(tipo) ?? { creados: 0, reutilizados: 0 };
  fila[accion]++;
  estadisticas.set(tipo, fila);
}

function exigir(condicion, mensaje) {
  if (!condicion) throw new ErrorDemo(mensaje);
}

function configuracion(env) {
  for (const key of ['BASE_URL', 'ADMIN_IDENTIFIER', 'ADMIN_PASSWORD', 'DEMO_PASSWORD']) {
    exigir(env[key]?.trim(), `Falta ${key}.`);
  }
  const base = new URL(env.BASE_URL);
  exigir(!base.username && !base.password && !base.search && !base.hash && base.pathname === '/', 'BASE_URL debe ser solo el origen, sin credenciales ni ruta.');
  exigir(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)), 'Usa HTTPS; HTTP solo se admite en loopback para Compose.');
  exigir([...env.DEMO_PASSWORD].length >= 12 && [...env.DEMO_PASSWORD].length <= 128, 'DEMO_PASSWORD requiere entre 12 y 128 caracteres.');
  const fecha = env.DEMO_FECHA || proximoLunes();
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(fecha) && !Number.isNaN(Date.parse(`${fecha}T12:00:00Z`)) && sumarDias(fecha, 0) === fecha, 'DEMO_FECHA debe ser una fecha válida YYYY-MM-DD.');
  exigir(fecha >= fechaLima(), 'DEMO_FECHA no puede estar en el pasado.');
  let backendHealth;
  if (env.BACKEND_HEALTH_URL) {
    backendHealth = new URL(env.BACKEND_HEALTH_URL);
    exigir(!backendHealth.username && !backendHealth.password && !backendHealth.search && !backendHealth.hash && backendHealth.pathname === '/actuator/health', 'BACKEND_HEALTH_URL debe apuntar a /actuator/health sin credenciales.');
    exigir(backendHealth.protocol === 'https:' || (backendHealth.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(backendHealth.hostname)), 'BACKEND_HEALTH_URL requiere HTTPS o loopback.');
  }
  return { base: base.origin, fecha, backendHealth, admin: env.ADMIN_IDENTIFIER, password: env.ADMIN_PASSWORD, demoPassword: env.DEMO_PASSWORD };
}

export async function esperarSalud(url) {
  for (let intento = 0; intento < 10; intento++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
      const texto = await response.text();
      if (response.ok) {
        let up = texto.trim() === 'ok';
        try { up ||= JSON.parse(texto).status === 'UP'; } catch { /* /health de Nginx devuelve texto. */ }
        if (up) return;
        // Render puede responder 200 con una página HTML mientras despierta: aún no es salud.
      }
      if (!response.ok && response.status < 500 && ![408, 429].includes(response.status)) {
        throw new ErrorDemo('La URL de salud no está disponible públicamente; revisa su ruta.');
      }
    } catch (error) {
      if (error.message.startsWith('La URL de salud')) throw error;
    }
    if (intento < 9) {
      console.log(`Esperando arranque en frío: comprobación de salud ${intento + 1}/10.`);
      await sleep(Math.min(2000 * (intento + 1), 10_000));
    }
  }
  throw new ErrorDemo('No se alcanzó salud tras los reintentos; no se intentó login.');
}

export class Api {
  constructor(base) { this.base = base; this.cookies = new Map(); }

  async solicitar(method, path, body, esperados = [200], headers = {}) {
    let response;
    try {
      response = await fetch(new URL(path, this.base), {
        method, redirect: 'error', signal: AbortSignal.timeout(210_000),
        headers: { ...(this.cookies.size ? { Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ErrorDemo(`Sin respuesta confirmada para ${method} ${path.split('?')[0]}. No se reintenta: consulta el estado antes de volver a ejecutar.`);
    }
    for (const cookie of response.headers.getSetCookie()) {
      const [par] = cookie.split(';');
      const indice = par.indexOf('=');
      if (indice > 0) {
        if (/max-age=0(?:;|$)/i.test(cookie) || !par.slice(indice + 1)) this.cookies.delete(par.slice(0, indice));
        else this.cookies.set(par.slice(0, indice), par.slice(indice + 1));
      }
    }
    // Nunca volcar un ProblemDetail: podría reflejar entradas o información sensible.
    if (!esperados.includes(response.status)) {
      await response.body?.cancel();
      throw new ErrorDemo(`HTTP ${response.status} en ${method} ${path.split('?')[0]}. No se reintenta ni se modifican reglas para forzarlo.`);
    }
    const texto = await response.text();
    if (!texto) return null;
    try { return JSON.parse(texto); }
    catch { throw new ErrorDemo('La API no devolvió JSON. Comprueba BACKEND_HEALTH_URL y el arranque del backend antes de repetir.'); }
  }

  get(path) { return this.solicitar('GET', path); }
  async escribir(method, path, body, esperados = [200]) {
    const token = await this.get('/api/auth/csrf');
    return this.solicitar(method, path, body, esperados, { [token.headerName]: token.token });
  }
  async login(identificador, password) {
    const cuenta = await this.escribir('POST', '/api/auth/login', { identificador, contrasena: password });
    sesiones.push(this);
    this.cuenta = cuenta;
    return this;
  }
}

async function pagina(api, path) {
  const elementos = [];
  for (let numero = 0; ; numero++) {
    const p = await api.get(`${path}${path.includes('?') ? '&' : '?'}pagina=${numero}`);
    elementos.push(...p.elementos);
    if (!p.hayMas) return elementos;
  }
}

async function asegurar(tipo, lista, coincide, crear, validar = () => {}) {
  const encontrados = lista.filter(coincide);
  exigir(encontrados.length <= 1, `Hay más de un registro candidato de ${tipo}; resolver la ambigüedad manualmente.`);
  if (encontrados.length) {
    validar(encontrados[0]);
    contar(tipo, 'reutilizados');
    return encontrados[0];
  }
  const nuevo = await crear();
  lista.push(nuevo);
  contar(tipo, 'creados');
  return nuevo;
}

async function preparar(config) {
  await esperarSalud(`${config.base}/health`);
  if (config.backendHealth) await esperarSalud(config.backendHealth);
  else avisos.add('Solo se comprobó salud de Nginx. Para Render con backend frío, configura BACKEND_HEALTH_URL (no se reintenta login/CSRF).');
  const adm = await new Api(config.base).login(config.admin, config.password);
  exigir(adm.cuenta.roles.includes('ADM'), 'La cuenta inicial no tiene rol ADM.');
  const cuentas = {};
  for (const [identificador, rol] of [['recepcion.demo', 'REC'], ['caja.demo', 'CAJ'], ['dra.demo', 'PRO'], ['dr2.demo', 'PRO'], ['admin2.demo', 'ADM']]) {
    const candidatas = await pagina(adm, `/api/cuentas?busqueda=${encodeURIComponent(identificador)}`);
    cuentas[identificador] = await asegurar('cuentas', candidatas, c => c.identificador === identificador,
      () => adm.escribir('POST', '/api/cuentas', { identificador, contrasena: config.demoPassword, roles: [rol] }, [201]),
      c => exigir(c.activa && c.roles.length === 1 && c.roles[0] === rol, `La cuenta ${identificador} cambió de estado/roles; no se sobrescribe.`));
  }
  console.log('Cuentas demo creadas/verificadas; comprobando sus credenciales una sola vez.');
  const rec = await new Api(config.base).login('recepcion.demo', config.demoPassword);
  const caj = await new Api(config.base).login('caja.demo', config.demoPassword);
  const pro = [await new Api(config.base).login('dra.demo', config.demoPassword), await new Api(config.base).login('dr2.demo', config.demoPassword)];
  await new Api(config.base).login('admin2.demo', config.demoPassword);

  const catalogo = await adm.get('/api/servicios');
  const servicios = [];
  for (const [nombre, tarifa] of [['DEMO Medicina general', '40.00'], ['DEMO Pediatría', '60.00'], ['DEMO Control', '20.00']]) {
    const modalidades = [{ id: null, nombre: 'Particular', conCargo: true, tarifa, activa: true }, { id: null, nombre: 'Gratuita', conCargo: false, tarifa: '0.00', activa: true }];
    servicios.push(await asegurar('servicios', catalogo, s => s.nombre === nombre,
      () => adm.escribir('POST', '/api/servicios', { nombre, duracionMinutos: 30, modalidades }, [201]),
      s => exigir(s.activo && s.duracionMinutos === 30 && modalidades.every(m => s.modalidades.some(a => a.nombre === m.nombre && a.activa && a.conCargo === m.conCargo && Number(a.tarifa) === Number(m.tarifa))), `El servicio ${nombre} fue modificado; no se sobrescribe.`)));
  }
  const idsServicios = servicios.map(s => s.id);
  const fichasActuales = await adm.get('/api/profesionales/fichas');
  const fichas = [];
  const consultorios = [];
  const actualesConsultorios = await adm.get('/api/consultorios');
  for (let i = 0; i < 2; i++) {
    const identificacion = `DEMO-PRO-${i + 1}`;
    fichas.push(await asegurar('profesionales', fichasActuales, f => f.identificacion === identificacion,
      () => adm.escribir('POST', '/api/profesionales/fichas', { identificacion, nombre: `Profesional Ficticio DEMO ${i + 1}`, funcion: i === 0 ? 'Medicina general' : 'Pediatría', serviciosHabilitados: idsServicios }, [201]),
      f => exigir(f.activa && idsServicios.every(id => f.serviciosHabilitados.includes(id)), `La ficha ${identificacion} no está activa/compatible.`)));
    const cuenta = await adm.get(`/api/cuentas/${cuentas[i === 0 ? 'dra.demo' : 'dr2.demo'].id}/roles`);
    exigir(!cuenta.profesionalId || cuenta.profesionalId === fichas[i].id, 'Un PRO demo está vinculado a otra ficha; no se modifica.');
    if (!cuenta.profesionalId) {
      await adm.escribir('PUT', `/api/cuentas/${cuenta.id}/profesional`, { profesionalId: fichas[i].id, version: cuenta.version });
      contar('vínculos PRO', 'creados');
    } else contar('vínculos PRO', 'reutilizados');
    const codigo = `DEMO-C${i + 1}`;
    consultorios.push(await asegurar('consultorios', actualesConsultorios, c => c.codigo === codigo,
      () => adm.escribir('POST', '/api/consultorios', { codigo, nombre: `Consultorio Ficticio DEMO ${i + 1}`, serviciosCompatibles: idsServicios }, [201]),
      c => exigir(c.activo && idsServicios.every(id => c.serviciosCompatibles.includes(id)), `El consultorio ${codigo} no está activo/compatible.`)));
  }
  const diaSemana = new Date(`${config.fecha}T12:00:00Z`).getUTCDay();
  const dias = 7 - ((diaSemana + 6) % 7);
  for (const [tipo, recursos] of [['profesionales', fichas], ['consultorios', consultorios]]) {
    for (const recurso of recursos) {
      const path = `/api/disponibilidad/${tipo}/${recurso.id}`;
      const turnos = await adm.get(path);
      for (let d = 0; d < dias; d++) {
        const fecha = sumarDias(config.fecha, d);
        const cubre = turnos.find(t => t.activo && t.fecha === fecha && t.tipo === 'DISPONIBLE' && t.horaInicio.slice(0, 5) <= '08:00' && t.horaFin.slice(0, 5) >= '21:00');
        if (cubre) contar('turnos', 'reutilizados');
        else {
          exigir(!turnos.some(t => t.activo && t.fecha === fecha && t.horaInicio.slice(0, 5) < '21:00' && t.horaFin.slice(0, 5) > '08:00'), `Turno incompatible de ${tipo} en ${fecha}; no se reemplaza.`);
          turnos.push(await adm.escribir('POST', path, { fecha, horaInicio: '08:00', horaFin: '21:00', tipo: 'DISPONIBLE' }, [201]));
          contar('turnos', 'creados');
        }
      }
    }
  }
  console.log('Catálogos, vínculos y disponibilidad preparados.');
  const pacientes = [];
  for (let i = 1; i <= 10; i++) {
    const documento = `DEMO${String(i).padStart(5, '0')}`;
    const nombre = `Paciente Ficticio ${String(i).padStart(2, '0')}`;
    const candidatos = await pagina(rec, `/api/pacientes?busqueda=${documento}`);
    pacientes.push(await asegurar('pacientes', candidatos, p => p.tipoDocumento === 'CE' && p.numeroDocumento === documento,
      () => rec.escribir('POST', '/api/pacientes', { tipoDocumento: 'CE', numeroDocumento: documento, nombres: nombre, apellidos: 'DEMOSTRACION NO REAL', fechaNacimiento: '2000-01-01', telefono: null, correo: null }, [201]),
      p => exigir(p.nombres === nombre && p.apellidos === 'DEMOSTRACION NO REAL', `Colisión con el documento sintético ${documento}; no se reutiliza una persona ajena.`)));
  }
  const agenda = await rec.get(`/api/citas/agenda?fecha=${config.fecha}`);
  // Exposición a partir de las 18:00 (Lima): mañana = historial atendido; tarde = operación en vivo.
  const plan = [
    { paciente: 0, pro: 0, servicio: 0, hora: '09:00', modo: 'Particular', pago: '15.00', atender: true },
    { paciente: 1, pro: 1, servicio: 1, hora: '09:30', modo: 'Particular', pago: '60.00', atender: true },
    { paciente: 2, pro: 0, servicio: 0, hora: '17:30', modo: 'Particular', llegada: true, pendiente: true },
    { paciente: 3, pro: 1, servicio: 2, hora: '18:00', modo: 'Particular' },
    { paciente: 4, pro: 0, servicio: 0, hora: '18:30', modo: 'Gratuita' },
    { paciente: 5, pro: 1, servicio: 1, hora: '19:00', modo: 'Particular' },
  ];
  for (const item of plan) {
    const paciente = pacientes[item.paciente];
    const servicio = servicios[item.servicio];
    const body = { pacienteId: paciente.id, profesionalId: fichas[item.pro].id, consultorioId: consultorios[item.pro].id, servicioId: servicio.id, modalidad: servicio.modalidades.find(m => m.nombre === item.modo).id, fecha: config.fecha, hora: item.hora };
    item.body = body;
    const existentes = agenda.filter(c => c.pacienteId === paciente.id);
    exigir(existentes.length <= 1, 'Más de una cita para un paciente demo en la fecha; revisar manualmente.');
    if (existentes.length) {
      item.cita = existentes[0];
      exigir(item.cita.profesionalId === body.profesionalId && item.cita.servicioId === body.servicioId && item.cita.consultorioId === body.consultorioId && item.cita.modalidad === body.modalidad, 'Una cita demo fue modificada; no se sobrescribe.');
      if (Date.parse(item.cita.inicio) !== Date.parse(`${config.fecha}T${item.hora}:00-05:00`)) avisos.add(`La cita de ${paciente.nombres} tiene otra hora: se conserva su horario actual.`);
      contar('citas', 'reutilizados');
    } else if (Date.parse(`${config.fecha}T${item.hora}:00-05:00`) <= Date.now()) {
      avisos.add(`No se creó cita pasada de ${paciente.nombres} (${item.hora}); prepara la fecha con antelación.`);
    } else {
      item.cita = await rec.escribir('POST', '/api/citas', body, [201]);
      agenda.push(item.cita);
      contar('citas', 'creados');
    }
    if (item.cita && !['PROGRAMADA', 'EN_ESPERA', 'EN_ATENCION', 'ATENDIDA'].includes(item.cita.estado)) {
      avisos.add(`Cita ${item.cita.id} en ${item.cita.estado}: no se reactiva ni se cobra.`);
      item.noOperar = true;
    }
  }
  // Un intento esperado por ejecución. Solo se hace si la reserva base sigue activa y futura.
  const conflicto = plan.find(p => p.cita && !p.noOperar && Date.parse(p.cita.inicio) > Date.now());
  if (conflicto) {
    const horaActual = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(conflicto.cita.inicio));
    const body = { ...conflicto.body, hora: horaActual };
    await rec.escribir('POST', '/api/citas', body, [409]);
    console.log('Reserva solapada rechazada (409 esperado; telemetría de rechazo si OTEL está habilitado).');
  } else avisos.add('No quedó una cita futura activa para el rechazo controlado; no se usa una hora pasada como falso conflicto.');

  let contexto = await caj.get(`/api/billing/contexto?fecha=${config.fecha}`);
  let sesion = contexto.sesiones.find(s => s.estado === 'ABIERTA' && s.cajeroId === caj.cuenta.id);
  if (sesion) contar('sesiones caja', 'reutilizados');
  else {
    sesion = await caj.escribir('POST', '/api/billing/sesiones', { fondoInicial: '100.00', clave: claveOperacion(`abrir:${config.fecha}:${caj.cuenta.id}`) });
    if (sesion.estado !== 'ABIERTA') {
      avisos.add('La sesión creada por esta demo fue cerrada. No se reabre: abre otra caja manualmente antes de cobrar.');
      sesion = null;
    } else contar('sesiones caja', 'creados');
  }
  for (const item of plan.filter(p => (p.pago || p.pendiente) && p.cita && !p.noOperar)) {
    const guardados = contexto.citas.find(c => c.cita.id === item.cita.id)?.cargos ?? [];
    if (guardados.length && guardados.every(s => s.cargo.estado === 'ANULADO')) {
      avisos.add(`El cargo de ${pacientes[item.paciente].nombres} fue anulado; no se crea otro.`);
      continue;
    }
    let cargo = guardados.find(s => s.cargo.estado !== 'ANULADO')?.cargo;
    if (cargo) contar('cargos', 'reutilizados');
    else {
      cargo = await caj.escribir('POST', '/api/billing/cargos', { citaId: item.cita.id });
      contar('cargos', 'creados');
    }
    item.cargo = cargo;
    const saldo = await caj.get(`/api/billing/cargos/${cargo.id}/saldo`);
    if (item.pago && saldo.movimientos.length === 0 && sesion) {
      await caj.escribir('POST', '/api/billing/pagos', { cargoId: cargo.id, sesionCajaId: sesion.id, importe: item.pago, medio: 'EFECTIVO', referencia: null, clave: claveOperacion(`pagar:${config.fecha}:${cargo.id}:${item.pago}`) });
      contar('pagos', 'creados');
    } else if (item.pago && saldo.movimientos.length) {
      contar('pagos', 'reutilizados');
      if (saldo.totalPagado !== Number(item.pago) || saldo.totalReversiones !== 0) avisos.add(`Los movimientos de ${pacientes[item.paciente].nombres} cambiaron; no se añaden pagos ni se revierten.`);
    }
    item.saldo = await caj.get(`/api/billing/cargos/${cargo.id}/saldo`);
  }
  if (config.fecha === fechaLima()) {
    for (const item of plan.filter(p => (p.atender || p.llegada) && p.cita && !p.noOperar)) {
      let cita = (await rec.get(`/api/citas/agenda?fecha=${config.fecha}`)).find(c => c.id === item.cita.id);
      if (cita.estado === 'PROGRAMADA') {
        cita = await rec.escribir('PUT', `/api/citas/${cita.id}/llegada`, { version: cita.version });
        contar('llegadas', 'creados');
      }
      if (item.atender && cita.estado === 'EN_ESPERA') cita = await pro[item.pro].escribir('PUT', `/api/citas/${cita.id}/atencion/inicio`, { version: cita.version });
      if (item.atender && cita.estado === 'EN_ATENCION') {
        cita = await pro[item.pro].escribir('PUT', `/api/citas/${cita.id}/atencion/finalizacion`, { version: cita.version });
        contar('atenciones', 'creados');
      }
      item.cita = cita;
      if (item.llegada && cita.estado !== 'EN_ESPERA') avisos.add('La cita destinada a espera ya avanzó; no se retrocede su estado.');
    }
  } else avisos.add(`Llegada/atención omitidas: requieren hoy en Lima. Repite con DEMO_FECHA=${config.fecha} ese día, sin cambiar contraseñas.`);

  console.log(`\nResumen demo ${config.fecha} (${ZONA})`);
  for (const [tipo, cantidades] of estadisticas) console.log(`${tipo}: ${cantidades.creados} creados, ${cantidades.reutilizados} reutilizados.`);
  for (const item of plan) {
    console.log(`${pacientes[item.paciente].nombres}: ${item.cita ? `${item.cita.id} — ${item.cita.estado}` : 'sin cita (hora pasada)'}`);
    if (item.cargo) console.log(`  Cargo ${item.cargo.id}; saldo S/${Number(item.saldo.saldoPendiente).toFixed(2)}.`);
  }
  for (const aviso of avisos) console.log(`AVISO: ${aviso}`);
  const libre = '19:00';
  const candidatos = await rec.get(`/api/citas/disponibilidad?${new URLSearchParams({ fecha: config.fecha, pacienteId: pacientes[6].id, profesionalId: fichas[0].id, servicioId: servicios[0].id, consultorioId: consultorios[0].id })}`);
  const disponible = candidatos.find(h => new Date(h.inicio).getTime() === Date.parse(`${config.fecha}T${libre}:00-05:00`)) ?? candidatos[0];
  console.log('\nGuion:');
  console.log(`1. recepcion.demo: agenda ${config.fecha}. Reservar Paciente Ficticio 07 (${pacientes[6].numeroDocumento}), DEMO Medicina general, Profesional Ficticio DEMO 1, DEMO-C1, Particular.`);
  console.log(disponible ? `   Hueco libre al consultar: ${new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit' }).format(new Date(disponible.inicio))} (volver a comprobar en vivo).` : '   No hay hueco libre futuro para esos recursos; elegir otra fecha desde la interfaz.');
  const pendiente = plan.find(p => p.pendiente && p.saldo?.saldoPendiente > 0);
  console.log(pendiente ? `2. caja.demo: cobrar cargo ${pendiente.cargo.id}, Paciente Ficticio 03, saldo S/${Number(pendiente.saldo.saldoPendiente).toFixed(2)}.` : '2. El cargo previsto para cobro en vivo ya no está pendiente; no se restablece artificialmente.');
  console.log('3. dra.demo / dr2.demo: atender únicamente citas de su propia ficha, después de que REC registre llegada en el día.');
  console.log('4. caja.demo solicita una reversión; admin2.demo la resuelve. CAJ solo no tiene permiso para aprobar: ver guía para demostrar separación con rol dual.');
  console.log('5. SigNoz: buscar cita.programar / pago.registrar y resultado=rechazo_negocio. No hay trazas nuevas si los registros se reutilizan sin escrituras.');
}

export async function main(env = process.env) {
  estadisticas.clear();
  avisos.clear();
  try { await preparar(configuracion(env)); }
  finally {
    for (const api of sesiones.splice(0)) {
      try { await api.escribir('POST', '/api/auth/logout', undefined, [204]); }
      catch { console.error('No se confirmó un cierre de sesión; no se reintenta.'); }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // No mostrar causas, URLs de conexión ni respuestas que puedan contener secretos.
    console.error(error instanceof ErrorDemo ? error.message : 'Carga detenida por un error de configuración o respuesta; no se muestra su contenido.');
    console.error('Se conserva lo ya confirmado. Sin rollback global ni reintentos automáticos de escrituras/login.');
    process.exitCode = 1;
  });
}

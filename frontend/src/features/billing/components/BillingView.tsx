import { useEffect, useRef, useState, type FormEvent } from 'react';
import { billingApi, type Contexto, type Cierre, type Pago, type Reporte, type Solicitud } from '../api/billing';
import { ApiError } from '../../../shared/api/http';
import type { Cuenta } from '../../identity/api/auth';
import '../billing.css';

const soles = (valor: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(valor);
const fechaLima = (fecha: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
const hoy = () => fechaLima(new Date());
const hora = (fecha: string) => new Date(fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' });
const horaCita = (fecha: string) => new Date(fecha).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false });
const constancia = (id: string) => `#${id.slice(0, 8)}`;
const etiquetas: Record<string, string> = {
  PROGRAMADA: 'Programada', EN_ESPERA: 'En espera', EN_ATENCION: 'En atención',
  ATENDIDA: 'Atendida', CANCELADA: 'Cancelada', AUSENTE: 'Ausente',
  PENDIENTE: 'Pendiente', PARCIAL: 'Pago parcial', PAGADO: 'Pagado', ANULADO: 'Anulado',
  ABIERTA: 'Abierta', CERRADA: 'Cerrada', APROBADA: 'Aprobada', RECHAZADA: 'Rechazada',
  COBRO: 'Cobro', DEVOLUCION: 'Devolución', EFECTIVO: 'Efectivo', TARJETA: 'Tarjeta',
  TRANSFERENCIA: 'Transferencia', OTRO: 'Otro',
};
const etiqueta = (codigo: string) => etiquetas[codigo] ?? codigo;
const tonos: Record<string, string> = {
  PROGRAMADA: 'info', EN_ESPERA: 'warning', EN_ATENCION: 'info', ATENDIDA: 'success',
  CANCELADA: 'danger', AUSENTE: 'warning', PENDIENTE: 'warning', PARCIAL: 'warning',
  PAGADO: 'success', ANULADO: 'danger', ABIERTA: 'success', CERRADA: 'neutral',
  APROBADA: 'success', RECHAZADA: 'danger',
};
function Estado({ codigo }: { codigo: string }) {
  return <span className={`billing-badge billing-badge--${tonos[codigo] ?? 'neutral'}`}>{etiqueta(codigo)}</span>;
}
function descripcionSolicitud(solicitud: Solicitud, data: Contexto) {
  for (const { cita, cargos } of data.citas) {
    for (const { cargo, movimientos } of cargos) {
      if (solicitud.operacionTipo === 'CARGO' && cargo.id === solicitud.operacionId) return `Anulación de cargo de ${cita.paciente}`;
      const pago = movimientos.find(p => p.id === solicitud.operacionId);
      if (solicitud.operacionTipo === 'PAGO' && pago) return `Devolución de pago de ${cita.paciente} · ${soles(pago.importe)}`;
    }
  }
  return `Operación ${constancia(solicitud.operacionId)}`;
}

export function BillingView({ cuenta, onExpired }: { cuenta: Cuenta; onExpired: () => void }) {
  const [fecha, setFecha] = useState(hoy);
  const [data, setData] = useState<Contexto | null>(null);
  const [error, setError] = useState(''); const [mensaje, setMensaje] = useState(''); const [busy, setBusy] = useState(false);
  const [citaId, setCitaId] = useState(''); const [fondo, setFondo] = useState('0.00');
  const [importe, setImporte] = useState(''); const [medio, setMedio] = useState('EFECTIVO'); const [referencia, setReferencia] = useState('');
  const [operacion, setOperacion] = useState(''); const [motivo, setMotivo] = useState('');
  const [referenciaDev, setReferenciaDev] = useState(''); const [declarado, setDeclarado] = useState(''); const [motivoDif, setMotivoDif] = useState('');
  const [detalle, setDetalle] = useState<Cierre | null>(null); const [reporte, setReporte] = useState<Reporte | null>(null);
  const [desde, setDesde] = useState(hoy); const [hasta, setHasta] = useState(hoy);
  const claves = useRef(new Map<string, string>());
  const clave = (datos: string) => { if (!claves.current.has(datos)) claves.current.set(datos, crypto.randomUUID()); return claves.current.get(datos)!; };
  const seleccionado = data?.citas.find(c => c.cita.id === citaId);
  const saldo = seleccionado?.cargos.find(s => s.cargo.estado !== 'ANULADO');
  const sesion = data?.sesiones.find(s => s.cajeroId === cuenta.id && s.estado === 'ABIERTA');
  function fallo(e: unknown) { if (e instanceof ApiError && e.status === 401) onExpired(); if (e instanceof ApiError && e.status === 403) setData(null); setError(e instanceof Error ? e.message : 'No pudimos completar la operación.'); }
  async function cargar() { setData(await billingApi.contexto(fecha)); }
  useEffect(() => { let vigente = true; setData(null); setCitaId(''); setDetalle(null); setReporte(null); setError(''); billingApi.contexto(fecha).then(d => { if (vigente) setData(d); }).catch(e => { if (vigente) fallo(e); }); return () => { vigente = false; }; }, [fecha]);
  async function ejecutar(trabajo: () => Promise<unknown>, texto: string) { setBusy(true); setError(''); setMensaje(''); try { await trabajo(); setMensaje(texto); await cargar(); } catch (e) { fallo(e); } finally { setBusy(false); } }
  function submit(e: FormEvent, trabajo: () => Promise<unknown>, texto: string) { e.preventDefault(); void ejecutar(trabajo, texto); }
  function seleccionar(id: string) { setCitaId(id); setOperacion(''); }

  return <section className="billing-panel" aria-labelledby="billing-title">
    <h1 id="billing-title">Caja y cobros</h1>
    <p>Importes en soles. Los registros son constancias internas; no procesan pagos bancarios ni reemplazan comprobantes tributarios.</p>
    {error && <p role="alert" className="error">{error}</p>}{mensaje && <p role="status" className="notice">{mensaje}</p>}
    {data && <Resumen data={data} cuentaId={cuenta.id} sesionId={sesion?.id} detalle={detalle} />}
    <div className="billing-toolbar">
      <label>Fecha de las citas<input type="date" value={fecha} disabled={busy} onChange={e => setFecha(e.target.value)} required /></label>
      <button type="button" disabled={busy || !fecha} onClick={() => void ejecutar(cargar, 'Datos actualizados.')}>Actualizar caja</button>
    </div>
    {!data ? <p role="status">{error ? 'No hay datos disponibles.' : 'Cargando caja…'}</p> : <>
      <section aria-labelledby="billing-open-title">
        <h2 id="billing-open-title">1. Abrir caja</h2>
        {!data.perfil.cajero ? <p className="billing-help">Solo un cajero puede abrir su caja y registrar cobros.</p> : sesion ? <p>Tu caja está <Estado codigo={sesion.estado} /> desde {hora(sesion.fechaApertura)} · Fondo {soles(sesion.fondoInicial)}</p> :
          <form onSubmit={e => submit(e, () => billingApi.abrir(fondo, clave(`abrir|${fondo}`)), 'Sesión de caja abierta.')}>
            <p className="billing-help">Registra el efectivo inicial antes de comenzar a cobrar.</p>
            <label>Fondo inicial<input type="number" min="0" step="0.01" required value={fondo} onChange={e => setFondo(e.target.value)} /></label>
            <button className="primary-button" disabled={busy}>Abrir caja</button>
          </form>}
      </section>

      <section aria-labelledby="billing-charge-title">
        <h2 id="billing-charge-title">2. Cobrar una cita</h2>
        {!data.perfil.cajero ? <p className="billing-help">Puedes consultar citas y saldos. Registrar cobros requiere perfil de cajero.</p> : !sesion && <p className="billing-help">Abre tu caja para registrar cobros.</p>}
        {data.citas.length === 0 ? <p>No hay citas para esta fecha.</p> : <>
          <div className="billing-table" role="region" aria-label="Citas del día" tabIndex={0}>
            <table>
              <caption>Citas de la fecha consultada · elige una para ver su saldo y movimientos</caption>
              <thead><tr><th scope="col">Hora</th><th scope="col">Paciente</th><th scope="col">Estado de la cita</th><th scope="col" className="amount">Importe</th><th scope="col" className="amount">Saldo</th><th scope="col">Acción</th></tr></thead>
              <tbody>{data.citas.map(({ cita, cargos }) => {
                const vigente = cargos.find(s => s.cargo.estado !== 'ANULADO');
                const cobrar = data.perfil.cajero && sesion && vigente && vigente.saldoPendiente > 0;
                const generar = data.perfil.cajero && cita.importe > 0 && !vigente && cita.estado !== 'CANCELADA';
                return <tr key={cita.id} className={cita.id === citaId ? 'billing-selected-row' : undefined}>
                  <td>{horaCita(cita.inicio)}</td><th scope="row">{cita.paciente}</th><td><Estado codigo={cita.estado} /></td>
                  <td className="amount">{soles(cita.importe)}</td>
                  <td className="amount">{cita.importe === 0 ? 'Sin costo' : !vigente ? 'Cargo por generar' : vigente.saldoPendiente === 0 ? <span className="billing-badge billing-badge--success">Pagado · {soles(0)}</span> : soles(vigente.saldoPendiente)}</td>
                  <td><button type="button" disabled={busy} aria-pressed={cita.id === citaId} aria-label={cobrar ? `Cobrar a ${cita.paciente}` : generar ? `Generar cargo para ${cita.paciente}` : `Ver cita de ${cita.paciente}`} title={generar ? 'Seleccionar cita para generar su cargo' : undefined} onClick={() => seleccionar(cita.id)}>{cobrar ? 'Cobrar' : generar ? 'Generar cargo' : 'Ver'}</button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <label>Cita<select value={citaId} disabled={busy} onChange={e => seleccionar(e.target.value)}><option value="">Selecciona una cita</option>{data.citas.map(({ cita }) => <option key={cita.id} value={cita.id}>{hora(cita.inicio)} · {cita.paciente} · {etiqueta(cita.estado)}</option>)}</select></label>
        </>}
        {!seleccionado && data.citas.length > 0 && <p className="billing-help">Selecciona una cita para consultar el detalle o registrar su pago.</p>}
        {seleccionado && <div className="billing-selection" role="region" aria-labelledby="billing-patient-title">
          <h3 id="billing-patient-title">{seleccionado.cita.paciente}</h3>
          <p>Importe de la reserva: <strong>{soles(seleccionado.cita.importe)}</strong>. Estado: <Estado codigo={seleccionado.cita.estado} /></p>
          {seleccionado.cita.importe === 0 ? <p className="info">Modalidad sin cargo: no genera deuda ni requiere pago.</p> : !saldo && data.perfil.cajero && seleccionado.cita.estado !== 'CANCELADA' && <button className="primary-button" disabled={busy} onClick={() => void ejecutar(() => billingApi.cargo(citaId), 'Cargo registrado con el importe de la reserva.')}>Generar cargo</button>}
          {seleccionado.cargos.map(s => <article key={s.cargo.id} className="billing-charge">
            <h3>Cargo de {seleccionado.cita.paciente}</h3>
            <p><Estado codigo={s.cargo.estado} /></p>
            <dl className="billing-totals">
              <div><dt>Importe</dt><dd>{soles(s.cargo.importe)}</dd></div>
              <div><dt>Cobrado</dt><dd>{soles(s.totalPagado)}</dd></div>
              <div><dt>Devuelto</dt><dd>{soles(s.totalReversiones)}</dd></div>
              <div className={s.saldoPendiente === 0 ? 'billing-balance billing-balance--settled' : 'billing-balance'}>
                <dt>{s.saldoPendiente === 0 ? 'Saldo cancelado' : 'Saldo pendiente'}</dt><dd>{soles(s.saldoPendiente)}</dd>
              </div>
            </dl>
            <Movimientos lista={s.movimientos} caption={`Movimientos del cargo de ${seleccionado.cita.paciente}`} />
          </article>)}
          {data.perfil.cajero && sesion && saldo && saldo.saldoPendiente > 0 && <form className="billing-payment-form" onSubmit={e => submit(e, async () => {
            const pago = await billingApi.pagar(saldo.cargo.id, sesion.id, importe, medio, referencia, clave(`pago|${saldo.cargo.id}|${sesion.id}|${importe}|${medio}|${referencia}`));
            claves.current.delete(`pago|${saldo.cargo.id}|${sesion.id}|${importe}|${medio}|${referencia}`);
            setImporte(''); setReferencia(''); setMensaje(`Pago registrado: ${constancia(pago.id)}`);
          }, 'Pago registrado. Consulta su constancia en los movimientos.')}>
            <h3>Registrar pago</h3>
            <div>
              <label>Importe del pago<input type="number" min="0.01" max={saldo.saldoPendiente} step="0.01" required aria-describedby="billing-payment-balance" value={importe} onChange={e => setImporte(e.target.value)} /></label>
              <p id="billing-payment-balance" className="billing-payment-help">Saldo por cobrar: <strong>{soles(saldo.saldoPendiente)}</strong></p>
            </div>
            <label>Medio de pago<select value={medio} onChange={e => setMedio(e.target.value)}>{['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'OTRO'].map(m => <option key={m} value={m}>{etiqueta(m)}</option>)}</select></label>
            <label>Referencia del pago<input maxLength={100} required={medio !== 'EFECTIVO'} value={referencia} onChange={e => setReferencia(e.target.value)} /></label>
            <button className="primary-button" disabled={busy}>Registrar pago</button>
          </form>}
        </div>}
      </section>

      <section aria-labelledby="billing-reversal-title">
        <h2 id="billing-reversal-title">3. Devoluciones y anulaciones</h2>
        {data.perfil.cajero && (seleccionado && seleccionado.cargos.length > 0 ? <form onSubmit={e => submit(e, () => { const [tipo, id] = operacion.split(':'); return billingApi.solicitar(id, tipo, motivo); }, 'Solicitud enviada a revisión de otro administrador.')}>
          <h3>Solicitar anulación o devolución</h3>
          <p>Los pagos se revierten mediante una devolución completa. Usa el motivo para explicar la devolución; los registros originales se conservan.</p>
          <label>Operación original<select required value={operacion} onChange={e => setOperacion(e.target.value)}><option value="">Selecciona una operación</option>{seleccionado.cargos.flatMap(s => [
            <option key={s.cargo.id} value={`CARGO:${s.cargo.id}`}>Anulación de cargo de {seleccionado.cita.paciente} · {soles(s.cargo.importe)}</option>,
            ...s.movimientos.filter(p => p.tipo === 'COBRO').map(p => <option key={p.id} value={`PAGO:${p.id}`}>Devolución de pago de {seleccionado.cita.paciente} · {soles(p.importe)} · {constancia(p.id)}</option>),
          ])}</select></label>
          <label>Motivo de anulación o devolución<textarea required maxLength={500} value={motivo} onChange={e => setMotivo(e.target.value)} /></label>
          <button disabled={busy}>Solicitar revisión</button>
        </form> : <p className="billing-help">Selecciona una cita con cargos para solicitar una anulación o devolución.</p>)}
        <h3>Solicitudes de reversión</h3>
        {data.solicitudes.length === 0 && <p>No hay solicitudes.</p>}
        {data.perfil.administrador && <label>Referencia de devolución (medios no efectivos)<input maxLength={100} value={referenciaDev} onChange={e => setReferenciaDev(e.target.value)} /></label>}
        {data.solicitudes.map(s => <article key={s.id}>
          <h3>{descripcionSolicitud(s, data)}</h3><p><Estado codigo={s.estado} /></p><p>{s.motivo}</p>
          {s.estado === 'PENDIENTE' && data.perfil.administrador && s.solicitanteId !== cuenta.id && <>
            <button className="danger-button" disabled={busy} onClick={() => void ejecutar(() => billingApi.resolver(s.id, true, referenciaDev), 'Reversión aprobada y aplicada.')}>Aprobar reversión</button>
            <button disabled={busy} onClick={() => void ejecutar(() => billingApi.resolver(s.id, false, ''), 'Solicitud rechazada.')}>Rechazar reversión</button>
          </>}
        </article>)}
      </section>

      <section aria-labelledby="billing-close-title">
        <h2 id="billing-close-title">4. Cerrar y conciliar</h2>
        {!data.perfil.cajero ? <p className="billing-help">Solo un cajero puede cerrar su propia caja. Consulta los cierres en el historial de sesiones.</p> : !sesion ? <p className="billing-help">No tienes una caja abierta para cerrar. Puedes consultar tus cierres en el historial de sesiones.</p> :
          <form onSubmit={e => submit(e, async () => { setDetalle(await billingApi.cerrar(sesion.id, declarado, motivoDif)); claves.current.delete(`abrir|${fondo}`); }, 'Caja cerrada. El resumen queda conservado.')}>
            <p className="billing-help">Revisa los movimientos y compara el efectivo esperado con el contado.</p>
            <button type="button" disabled={busy} onClick={() => void ejecutar(async () => setDetalle(await billingApi.cierre(sesion.id)), 'Resumen actualizado.')}>Ver resumen antes del cierre</button>
            <label>Efectivo contado<input type="number" min="0" step="0.01" required value={declarado} onChange={e => setDeclarado(e.target.value)} /></label>
            <label>Motivo de diferencia (obligatorio si existe)<textarea maxLength={500} value={motivoDif} onChange={e => setMotivoDif(e.target.value)} /></label>
            <button className="danger-button" disabled={busy}>Confirmar cierre de caja</button>
          </form>}
        {detalle && <div className="billing-close-detail" role="region" aria-label="Resumen de conciliación">
          <h3>Resumen de sesión · {hora(detalle.sesion.fechaApertura)}</h3>
          <p><Estado codigo={detalle.sesion.estado} /></p>
          <dl className="billing-totals">
            <div><dt>Efectivo esperado</dt><dd>{soles(detalle.efectivoEsperado)}</dd></div>
            <div><dt>Efectivo declarado</dt><dd>{detalle.sesion.efectivoDeclarado === null ? 'Sin declarar' : soles(detalle.sesion.efectivoDeclarado)}</dd></div>
            <div><dt>Diferencia</dt><dd>{detalle.sesion.diferencia === null ? 'Sin cierre' : soles(detalle.sesion.diferencia)}</dd></div>
          </dl>
          <p>{detalle.sesion.motivoDiferencia}</p>
          <Movimientos lista={detalle.movimientos} caption="Movimientos de la sesión consultada" />
        </div>}
      </section>

      <section aria-labelledby="billing-report-title">
        <h2 id="billing-report-title">Reporte económico</h2>
        <p>{data.perfil.administrador ? 'Todas las sesiones del centro.' : 'Solo mis sesiones y cierres.'} Cobros y devoluciones por fecha del movimiento, hora de Lima; excluye fondos iniciales y deuda no cobrada.</p>
        <form onSubmit={e => submit(e, async () => setReporte(await billingApi.reporte(desde, hasta)), 'Reporte actualizado.')}>
          <label>Desde<input type="date" required value={desde} onChange={e => setDesde(e.target.value)} /></label>
          <label>Hasta<input type="date" required min={desde} value={hasta} onChange={e => setHasta(e.target.value)} /></label>
          <button className="primary-button" disabled={busy}>Consultar reporte</button>
        </form>
        {reporte && <>
          <p>{reporte.fechaInicio} a {reporte.fechaFin}: Cobros {soles(reporte.totalCobros)} · Devoluciones {soles(reporte.totalDevoluciones)} · Neto {soles(reporte.ingresosNetos)}</p>
          <Movimientos lista={[...reporte.cobros, ...reporte.devoluciones]} caption="Movimientos del reporte económico" />
        </>}
      </section>

      <section aria-labelledby="billing-history-title">
        <h2 id="billing-history-title">Historial de sesiones</h2>
        {data.sesiones.length === 0 ? <p>No hay sesiones registradas.</p> : <div className="billing-table" role="region" aria-label="Historial de sesiones" tabIndex={0}>
          <table>
            <caption>Sesiones de caja disponibles para tu perfil</caption>
            <thead><tr><th scope="col">Apertura</th><th scope="col">Cajero</th><th scope="col">Estado</th><th scope="col" className="amount">Fondo inicial</th><th scope="col" className="amount">Diferencia</th><th scope="col">Acción</th></tr></thead>
            <tbody>{data.sesiones.map(s => <tr key={s.id}>
              <th scope="row">{hora(s.fechaApertura)}</th><td>{s.cajeroId === cuenta.id ? 'Mi cuenta' : 'Otro cajero'}</td><td><Estado codigo={s.estado} /></td>
              <td className="amount">{soles(s.fondoInicial)}</td><td className="amount">{s.diferencia === null ? 'Sin cierre' : soles(s.diferencia)}</td>
              <td><button disabled={busy} onClick={() => void ejecutar(async () => setDetalle(await billingApi.cierre(s.id)), 'Detalle actualizado.')}>Ver detalle de sesión</button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </>}
  </section>;
}

function Resumen({ data, cuentaId, sesionId, detalle }: { data: Contexto; cuentaId: string; sesionId: string | undefined; detalle: Cierre | null }) {
  const sesion = data.sesiones.find(s => s.id === sesionId);
  const ultimoCierre = data.sesiones.filter(s => s.cajeroId === cuentaId && s.fechaCierre !== null)
    .sort((a, b) => Date.parse(b.fechaCierre!) - Date.parse(a.fechaCierre!))[0];
  const detallePropio = sesion && detalle?.sesion.id === sesion.id;
  // El contexto contiene movimientos de las citas consultadas, no el libro completo de la sesión.
  const disponibles = [...(detallePropio ? detalle.movimientos : []), ...data.citas.flatMap(c => c.cargos.flatMap(s => s.movimientos))];
  const movimientos = [...new Map(disponibles.map(p => [p.id, p])).values()];
  const cobrado = movimientos.filter(p => p.sesionCajaId === sesionId && p.tipo === 'COBRO' && fechaLima(new Date(p.fechaRegistro)) === hoy()).reduce((total, p) => total + p.importe, 0);
  const pendientes = data.citas.filter(c => c.cargos.some(s => s.cargo.estado !== 'ANULADO' && s.saldoPendiente > 0)).length;
  return <div className="billing-summary" role="group" aria-label="Resumen de caja">
    <div className="billing-summary-card"><h2>Estado de mi caja</h2><p><Estado codigo={sesion ? 'ABIERTA' : 'CERRADA'} /></p><p className="billing-help">{sesion ? `Desde ${hora(sesion.fechaApertura)}` : ultimoCierre?.fechaCierre ? `Cerrada desde ${hora(ultimoCierre.fechaCierre)}` : data.perfil.cajero ? 'Sin sesión abierta.' : 'La apertura requiere perfil de cajero.'}</p></div>
    <div className="billing-summary-card"><h2>Fondo inicial</h2><p className="billing-metric">{sesion ? soles(sesion.fondoInicial) : '—'}</p><p className="billing-help">{sesion ? 'Efectivo inicial de tu sesión.' : 'Sin sesión abierta.'}</p></div>
    <div className="billing-summary-card"><h2>Cobrado hoy en la sesión</h2><p className="billing-metric">{sesion ? soles(cobrado) : '—'}</p><p className="billing-help">{!sesion ? 'Sin sesión abierta.' : detallePropio ? 'Cobros de hoy disponibles, sin descontar devoluciones.' : 'Subtotal disponible en las citas consultadas. Puede omitir cobros de citas de otras fechas; revisa el resumen de sesión.'}</p></div>
    <div className="billing-summary-card"><h2>Citas con saldo pendiente</h2><p className="billing-metric">{pendientes}</p><p className="billing-help">Solo cargos vigentes de la fecha consultada. No incluye reservas sin cargo.</p></div>
  </div>;
}
function Movimientos({ lista, caption }: { lista: Pago[]; caption: string }) {
  return lista.length === 0 ? <p>Sin movimientos.</p> : <div className="billing-table" role="region" aria-label={caption} tabIndex={0}>
    <table><caption>{caption}</caption><thead><tr><th scope="col">Constancia interna</th><th scope="col">Fecha</th><th scope="col">Tipo</th><th scope="col">Medio</th><th scope="col" className="amount">Importe</th><th scope="col">Referencia</th></tr></thead>
      <tbody>{lista.map(p => <tr key={p.id}><th scope="row" title={p.id}>{constancia(p.id)}</th><td>{hora(p.fechaRegistro)}</td><td>{etiqueta(p.tipo)}</td><td>{etiqueta(p.medio)}</td><td className="amount">{soles(p.importe)}</td><td>{p.referencia || '—'}</td></tr>)}</tbody>
    </table>
  </div>;
}

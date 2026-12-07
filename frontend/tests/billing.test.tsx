import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionView } from '../src/features/identity/components/SessionView';
import { BillingView } from '../src/features/billing/components/BillingView';
import { billingApi, type Contexto, type Pago, type SesionCaja } from '../src/features/billing/api/billing';
import type { Cuenta } from '../src/features/identity/api/auth';
vi.mock('../src/features/identity/hooks/useSessionActivity', () => ({ useSessionActivity: vi.fn() }));
vi.mock('../src/features/billing/api/billing', () => ({ billingApi: { contexto: vi.fn(), cargo: vi.fn(), abrir: vi.fn(), pagar: vi.fn(), solicitar: vi.fn(), resolver: vi.fn(), cerrar: vi.fn(), cierre: vi.fn(), reporte: vi.fn() } }));
const cuenta: Cuenta = { id: 'cajero', identificador: 'caja', activa: true, roles: ['CAJ'], permisos: ['CAJA_CONSULTAR'] };
const contexto = (): Contexto => ({ perfil: { cajero: true, administrador: false }, citas: [{ cita: { id: 'cita', pacienteId: 'paciente', paciente: 'Paciente Sintético', inicio: '2026-10-12T14:00:00Z', estado: 'PROGRAMADA', modalidad: 'Particular', importe: 40 }, cargos: [] }], sesiones: [], solicitudes: [] });
const sesionAbierta = (): SesionCaja => ({ id: '11111111-1111-4111-8111-111111111111', cajeroId: cuenta.id, fondoInicial: 100, estado: 'ABIERTA', fechaApertura: new Date().toISOString(), fechaCierre: null, efectivoDeclarado: null, diferencia: null, motivoDiferencia: null });
const pagoRegistrado = (sesion: SesionCaja): Pago => ({ id: '22222222-2222-4222-8222-222222222222', cargoId: '33333333-3333-4333-8333-333333333333', sesionCajaId: sesion.id, importe: 40, medio: 'EFECTIVO', tipo: 'COBRO', referencia: null, fechaRegistro: new Date().toISOString() });
function contextoConSaldo(): Contexto {
 const d = contexto();
 d.sesiones = [sesionAbierta()];
 d.citas[0].cargos = [{ cargo: { id: '33333333-3333-4333-8333-333333333333', citaId: 'cita', pacienteId: 'paciente', importe: 40, estado: 'PENDIENTE' }, movimientos: [], totalPagado: 0, totalReversiones: 0, saldoPendiente: 40 }];
 return d;
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(billingApi.contexto).mockResolvedValue(contexto()); });
describe('Caja integrada', () => {
 it('genera cargo seleccionando la cita sin pedir paciente ni importe libres', async () => {
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Cita'), { target: { value: 'cita' } });
  fireEvent.click(screen.getByRole('button', { name: 'Generar cargo' }));
  await waitFor(() => expect(billingApi.cargo).toHaveBeenCalledWith('cita'));
  expect(screen.queryByLabelText('ID del paciente')).not.toBeInTheDocument();
 });
 it('ADM consulta y resuelve solicitudes ajenas sin recibir operaciones de cajero', async () => {
  const d = contexto(); d.perfil = { cajero: false, administrador: true };
  d.solicitudes = [{ id: 'sol', operacionId: 'pago', operacionTipo: 'PAGO', solicitanteId: 'otro', motivo: 'Devolver', estado: 'PENDIENTE' }];
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  render(<BillingView cuenta={{ ...cuenta, roles: ['ADM'] }} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Cita'), { target: { value: 'cita' } });
  expect(screen.queryByRole('button', { name: 'Abrir caja' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Generar cargo' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar reversión' }));
  await waitFor(() => expect(billingApi.resolver).toHaveBeenCalledWith('sol', true, ''));
 });
 it('recupera caja abierta y una modalidad gratuita no ofrece cargo o pago', async () => {
  const d = contexto(); d.citas[0].cita.importe = 0;
  d.sesiones = [{ id: 'sesion', cajeroId: cuenta.id, fondoInicial: 100, estado: 'ABIERTA', fechaApertura: '2026-10-12T14:00:00Z', fechaCierre: null, efectivoDeclarado: null, diferencia: null, motivoDiferencia: null }];
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Cita'), { target: { value: 'cita' } });
  expect(screen.getByText(/Modalidad sin cargo/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Generar cargo' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Abrir caja' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirmar cierre de caja' })).toBeInTheDocument();
 });
 it('conserva clave del pago al reintentar después de error de red', async () => {
  const d = contexto();
  d.citas[0].cargos = [{ cargo: { id: 'cargo', citaId: 'cita', pacienteId: 'paciente', importe: 40, estado: 'PENDIENTE' }, movimientos: [], totalPagado: 0, totalReversiones: 0, saldoPendiente: 40 }];
  d.sesiones = [{ id: 'sesion', cajeroId: cuenta.id, fondoInicial: 100, estado: 'ABIERTA', fechaApertura: '2026-10-12T14:00:00Z', fechaCierre: null, efectivoDeclarado: null, diferencia: null, motivoDiferencia: null }];
  vi.mocked(billingApi.contexto).mockResolvedValue(d); vi.mocked(billingApi.pagar).mockRejectedValue(new Error('Error de red'));
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Cita'), { target: { value: 'cita' } });
  fireEvent.change(screen.getByLabelText('Importe del pago'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar pago' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  await waitFor(() => expect(billingApi.pagar).toHaveBeenCalledTimes(2));
  expect(vi.mocked(billingApi.pagar).mock.calls[0]).toEqual(vi.mocked(billingApi.pagar).mock.calls[1]);
  expect(screen.queryByText('Pago registrado. Consulta su constancia en los movimientos.')).not.toBeInTheDocument();
 });

 it('ordena el proceso y explica los pasos sin caja abierta, sin pedir datos adicionales', async () => {
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  await screen.findByLabelText('Cita');
  expect(screen.getAllByRole('heading', { level: 2 }).slice(4).map(h => h.textContent)).toEqual([
   '1. Abrir caja', '2. Cobrar una cita', '3. Devoluciones y anulaciones', '4. Cerrar y conciliar', 'Reporte económico', 'Historial de sesiones',
  ]);
  expect(screen.getByText('Abre tu caja para registrar cobros.')).toBeVisible();
  expect(screen.getByText(/No tienes una caja abierta para cerrar/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'Resumen de caja' })).getByText('Cerrada')).toBeVisible();
  expect(billingApi.contexto).toHaveBeenCalledTimes(1);
  expect(billingApi.cierre).not.toHaveBeenCalled();
  expect(billingApi.reporte).not.toHaveBeenCalled();
 });

 it('distingue citas sin costo, cargos por generar y saldos pagados con acciones según su estado', async () => {
  const d = contextoConSaldo();
  const sinCargo = contexto().citas[0];
  sinCargo.cita = { ...sinCargo.cita, id: 'sin-cargo', paciente: 'Particular sin cargo', importe: 60 };
  const gratuita = { ...sinCargo, cita: { ...sinCargo.cita, id: 'gratuita', paciente: 'Modalidad gratuita', importe: 0 } };
  const pagada = structuredClone(d.citas[0]);
  pagada.cita = { ...pagada.cita, id: 'pagada', paciente: 'Cita pagada' };
  Object.assign(pagada.cargos[0], { saldoPendiente: 0, totalPagado: 40 });
  pagada.cargos[0].cargo.estado = 'PAGADO';
  const anulada = structuredClone(pagada);
  anulada.cita = { ...anulada.cita, id: 'anulada', paciente: 'Cargo anulado' };
  anulada.cargos[0].cargo.estado = 'ANULADO';
  const cancelada = { ...sinCargo, cita: { ...sinCargo.cita, id: 'cancelada', paciente: 'Cita cancelada', estado: 'CANCELADA' } };
  d.citas.push(sinCargo, gratuita, pagada, anulada, cancelada);
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  const tabla = await screen.findByRole('table', { name: 'Citas de la fecha consultada · elige una para ver su saldo y movimientos' });
  const fila = (paciente: string) => within(tabla).getByRole('rowheader', { name: paciente }).closest('tr')!;
  expect(within(fila('Particular sin cargo')).getByText('Cargo por generar')).toBeVisible();
  expect(within(fila('Modalidad gratuita')).getByText('Sin costo')).toBeVisible();
  expect(within(fila('Modalidad gratuita')).getByRole('button', { name: 'Ver cita de Modalidad gratuita' })).toBeVisible();
  expect(within(fila('Cita pagada')).getByText(/Pagado · S\/\s*0\.00/)).toBeVisible();
  expect(within(fila('Cita pagada')).getByRole('button', { name: 'Ver cita de Cita pagada' })).toBeVisible();
  expect(within(fila('Cargo anulado')).getByText('Cargo por generar')).toBeVisible();
  expect(within(fila('Cargo anulado')).getByRole('button', { name: 'Generar cargo para Cargo anulado' })).toBeVisible();
  expect(within(fila('Cita cancelada')).getByRole('button', { name: 'Ver cita de Cita cancelada' })).toBeVisible();
  expect(within(fila('Paciente Sintético')).getByRole('button', { name: 'Cobrar a Paciente Sintético' })).toBeVisible();
  expect(within(tabla).getAllByRole('button', { name: /^Cobrar a/ })).toHaveLength(1);
  expect(within(tabla).getByRole('rowheader', { name: 'Particular sin cargo' })).toHaveAttribute('scope', 'row');
  const historial = screen.getByRole('table', { name: 'Sesiones de caja disponibles para tu perfil' });
  expect(within(historial).getByRole('rowheader')).toHaveAttribute('scope', 'row');
  fireEvent.click(within(fila('Particular sin cargo')).getByRole('button', { name: 'Generar cargo para Particular sin cargo' }));
  expect(screen.getByLabelText('Cita')).toHaveValue('sin-cargo');
  expect(screen.getByRole('button', { name: 'Generar cargo' })).toBeVisible();
  expect(billingApi.cargo).not.toHaveBeenCalled();
  expect(billingApi.pagar).not.toHaveBeenCalled();
 });

 it('selecciona desde la tabla, registra el pago y muestra saldo cancelado solo tras actualizar datos', async () => {
  const d = contextoConSaldo(); const pago = pagoRegistrado(d.sesiones[0]);
  const pagado = structuredClone(d);
  Object.assign(pagado.citas[0].cargos[0], { movimientos: [pago], totalPagado: 40, saldoPendiente: 0 });
  pagado.citas[0].cargos[0].cargo.estado = 'PAGADO';
  vi.mocked(billingApi.contexto).mockResolvedValueOnce(d).mockResolvedValue(pagado);
  vi.mocked(billingApi.pagar).mockResolvedValue(pago);
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cobrar a Paciente Sintético' }));
  expect(screen.getByLabelText('Cita')).toHaveValue('cita');
  const tarjeta = screen.getByRole('region', { name: 'Paciente Sintético' });
  expect(within(tarjeta).getByText('Saldo pendiente')).toBeVisible();
  expect(screen.queryByText('Saldo cancelado')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Importe del pago')).toHaveAttribute('max', '40');
  expect(screen.getByLabelText('Importe del pago')).toHaveValue(null);
  expect(screen.getByLabelText('Importe del pago')).toHaveAccessibleDescription(/Saldo por cobrar: S\/\s*40\.00/);
  expect(screen.getByLabelText('Importe del pago')).toHaveAttribute('min', '0.01');
  expect(screen.getByLabelText('Importe del pago')).toHaveAttribute('step', '0.01');
  expect(screen.getByLabelText('Importe del pago')).toBeRequired();
  fireEvent.change(screen.getByLabelText('Importe del pago'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  await screen.findByText('Saldo cancelado');
  expect(billingApi.pagar).toHaveBeenCalledWith(pago.cargoId, d.sesiones[0].id, '40', 'EFECTIVO', '', expect.any(String));
  expect(within(tarjeta).getByText('Saldo cancelado').parentElement).toHaveTextContent(/S\/\s*0\.00/);
  expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Saldo por cobrar:/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ver cita de Paciente Sintético' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Pago registrado. Consulta su constancia en los movimientos.');
 });

 it('calcula las tarjetas con movimientos disponibles de hoy y mi sesión, sin duplicar al consultar cierre', async () => {
  const d = contextoConSaldo(); const base = pagoRegistrado(d.sesiones[0]);
  const cobro = { ...base, importe: 10 };
  d.citas[0].cargos[0].movimientos = [cobro,
   { ...base, id: 'otro-cajero', sesionCajaId: 'ajena', importe: 20 },
   { ...base, id: 'ayer', fechaRegistro: new Date(Date.now() - 86400000).toISOString(), importe: 30 },
   { ...base, id: 'devolucion', tipo: 'DEVOLUCION', importe: 3 },
  ];
  const anulada = structuredClone(d.citas[0]);
  anulada.cita.id = 'anulada'; anulada.cargos[0].cargo.estado = 'ANULADO';
  d.citas.push(anulada, { ...contexto().citas[0], cita: { ...contexto().citas[0].cita, id: 'sin-cargo' } });
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  vi.mocked(billingApi.cierre).mockResolvedValue({ sesion: d.sesiones[0], movimientos: [cobro, { ...base, id: 'otra-cita', importe: 40 }], efectivoEsperado: 147, cobrosEfectivo: 50, devolucionesEfectivo: 3 });
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  const resumen = await screen.findByRole('group', { name: 'Resumen de caja' });
  const cobrado = within(resumen).getByRole('heading', { name: 'Cobrado hoy en la sesión' }).parentElement!;
  expect(cobrado).toHaveTextContent(/S\/\s*10\.00/);
  expect(cobrado).toHaveTextContent('Subtotal disponible');
  expect(within(resumen).getByRole('heading', { name: 'Fondo inicial' }).parentElement).toHaveTextContent(/S\/\s*100\.00/);
  expect(within(resumen).getByRole('heading', { name: 'Citas con saldo pendiente' }).parentElement).toHaveTextContent('1');
  expect(billingApi.cierre).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Ver resumen antes del cierre' }));
  await waitFor(() => expect(cobrado).toHaveTextContent(/S\/\s*50\.00/));
  expect(billingApi.cierre).toHaveBeenCalledWith(d.sesiones[0].id);
  expect(billingApi.cierre).toHaveBeenCalledTimes(1);
 });

 it('resuelve pacientes y etiquetas sin exponer UUID completos en cargos, solicitudes, cajeros ni constancias', async () => {
  const d = contextoConSaldo(); const pago = pagoRegistrado(d.sesiones[0]);
  d.perfil.administrador = true;
  d.citas[0].cargos[0].movimientos = [pago, { ...pago, id: '44444444-4444-4444-8444-444444444444', tipo: 'DEVOLUCION', medio: 'TARJETA' }];
  const ajeno = '55555555-5555-4555-8555-555555555555';
  d.sesiones.push({ ...d.sesiones[0], id: 'sesion-ajena', cajeroId: ajeno, estado: 'CERRADA', diferencia: 0 });
  const desconocida = '66666666-6666-4666-8666-666666666666';
  d.solicitudes = [
   { id: 'sol-pago', operacionId: pago.id, operacionTipo: 'PAGO', solicitanteId: cuenta.id, motivo: 'Revisión propia', estado: 'PENDIENTE' },
   { id: 'sol-cargo', operacionId: pago.cargoId, operacionTipo: 'CARGO', solicitanteId: cuenta.id, motivo: 'Anular', estado: 'APROBADA' },
   { id: 'sol-sin-contexto', operacionId: desconocida, operacionTipo: 'PAGO', solicitanteId: cuenta.id, motivo: 'Fuera de la fecha', estado: 'RECHAZADA' },
  ];
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  const { container } = render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cobrar a Paciente Sintético' }));
  expect(screen.getByRole('heading', { name: 'Cargo de Paciente Sintético' })).toBeVisible();
  expect(screen.getByRole('heading', { name: /Devolución de pago de Paciente Sintético · S\/\s*40\.00/ })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Anulación de cargo de Paciente Sintético' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Operación #66666666' })).toBeVisible();
  expect(screen.getByText('#22222222')).toHaveAttribute('title', pago.id);
  expect(screen.getByText('Mi cuenta')).toBeVisible(); expect(screen.getByText('Otro cajero')).toBeVisible();
  const tabla = screen.getByRole('table', { name: 'Movimientos del cargo de Paciente Sintético' });
  expect(within(tabla).getByText('Cobro')).toBeVisible(); expect(within(tabla).getByText('Devolución')).toBeVisible();
  expect(within(tabla).getByText('Efectivo')).toBeVisible(); expect(within(tabla).getByText('Tarjeta')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Aprobar reversión' })).not.toBeInTheDocument();
  for (const id of [pago.id, pago.cargoId, ajeno, desconocida, d.sesiones[0].id]) expect(container.textContent).not.toContain(id);
  for (const codigo of ['PROGRAMADA', 'PENDIENTE', 'COBRO', 'DEVOLUCION', 'EFECTIVO', 'ABIERTA', 'CERRADA', 'APROBADA', 'RECHAZADA']) expect(container.textContent).not.toContain(codigo);
  vi.mocked(billingApi.solicitar).mockResolvedValue(d.solicitudes[0]);
  fireEvent.change(screen.getByLabelText('Operación original'), { target: { value: `PAGO:${pago.id}` } });
  fireEvent.change(screen.getByLabelText('Motivo de anulación o devolución'), { target: { value: 'Devolución completa' } });
  fireEvent.click(screen.getByRole('button', { name: 'Solicitar revisión' }));
  await waitFor(() => expect(billingApi.solicitar).toHaveBeenCalledWith(pago.id, 'PAGO', 'Devolución completa'));
 });

 it('mantiene valores de API y referencia obligatoria al elegir medios traducidos', async () => {
  const d = contextoConSaldo(); vi.mocked(billingApi.contexto).mockResolvedValue(d);
  vi.mocked(billingApi.pagar).mockResolvedValue(pagoRegistrado(d.sesiones[0]));
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cobrar a Paciente Sintético' }));
  expect(screen.getByLabelText('Referencia del pago')).not.toBeRequired();
  fireEvent.change(screen.getByLabelText('Medio de pago'), { target: { value: 'TRANSFERENCIA' } });
  expect(screen.getByRole('option', { name: 'Transferencia' })).toHaveValue('TRANSFERENCIA');
  expect(screen.getByLabelText('Referencia del pago')).toBeRequired();
  fireEvent.change(screen.getByLabelText('Importe del pago'), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Referencia del pago'), { target: { value: 'REF-PRUEBA' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
  await waitFor(() => expect(billingApi.pagar).toHaveBeenCalledWith(d.citas[0].cargos[0].cargo.id, d.sesiones[0].id, '10', 'TRANSFERENCIA', 'REF-PRUEBA', expect.any(String)));
 });

 it('conserva cierre y motivo, y no anuncia éxito si falla la operación', async () => {
  const d = contextoConSaldo(); vi.mocked(billingApi.contexto).mockResolvedValue(d);
  vi.mocked(billingApi.cerrar).mockRejectedValue(new Error('El cierre no pudo completarse'));
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Efectivo contado'), { target: { value: '95' } });
  fireEvent.change(screen.getByLabelText('Motivo de diferencia (obligatorio si existe)'), { target: { value: 'Diferencia por revisar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar cierre de caja' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('El cierre no pudo completarse');
  expect(billingApi.cerrar).toHaveBeenCalledWith(d.sesiones[0].id, '95', 'Diferencia por revisar');
  expect(screen.queryByText('Caja cerrada. El resumen queda conservado.')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Efectivo contado')).toHaveValue(95);
 });

 it('muestra el código original para estados, tipos y medios no mapeados', async () => {
  const d = contextoConSaldo(); d.citas[0].cita.estado = 'ESTADO_NUEVO';
  d.citas[0].cargos[0].movimientos = [{ ...pagoRegistrado(d.sesiones[0]), tipo: 'TIPO_NUEVO', medio: 'MEDIO_NUEVO' }];
  vi.mocked(billingApi.contexto).mockResolvedValue(d);
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cobrar a Paciente Sintético' }));
  const tabla = screen.getByRole('table', { name: 'Citas de la fecha consultada · elige una para ver su saldo y movimientos' });
  expect(within(tabla).getByText('ESTADO_NUEVO')).toBeVisible();
  expect(screen.getByText('TIPO_NUEVO')).toBeVisible(); expect(screen.getByText('MEDIO_NUEVO')).toBeVisible();
 });

 it('conserva la conciliación tras cerrar y permite consultar historial y reporte con las operaciones existentes', async () => {
  const d = contextoConSaldo(); const pago = pagoRegistrado(d.sesiones[0]);
  const cerrada = { ...d.sesiones[0], estado: 'CERRADA', fechaCierre: new Date().toISOString(), efectivoDeclarado: 140, diferencia: 0 };
  const cierre = { sesion: cerrada, movimientos: [pago], efectivoEsperado: 140, cobrosEfectivo: 40, devolucionesEfectivo: 0 };
  const actualizado = structuredClone(d); actualizado.sesiones = [cerrada];
  vi.mocked(billingApi.contexto).mockResolvedValueOnce(d).mockResolvedValue(actualizado);
  vi.mocked(billingApi.cerrar).mockResolvedValue(cierre);
  vi.mocked(billingApi.cierre).mockResolvedValue(cierre);
  vi.mocked(billingApi.reporte).mockResolvedValue({ fechaInicio: '2026-10-12', fechaFin: '2026-10-12', totalCobros: 40, totalDevoluciones: 0, ingresosNetos: 40, cobros: [pago], devoluciones: [] });
  render(<BillingView cuenta={cuenta} onExpired={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('Efectivo contado'), { target: { value: '140' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar cierre de caja' }));
  await screen.findByText('Caja cerrada. El resumen queda conservado.');
  expect(billingApi.cerrar).toHaveBeenCalledWith(d.sesiones[0].id, '140', '');
  await screen.findByRole('button', { name: 'Abrir caja' });
  expect(within(screen.getByRole('group', { name: 'Resumen de caja' })).getByText(/Cerrada desde/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirmar cierre de caja' })).not.toBeInTheDocument();
  const resumen = screen.getByRole('region', { name: 'Resumen de conciliación' });
  expect(within(resumen).getByText('Efectivo esperado').parentElement).toHaveTextContent(/S\/\s*140\.00/);
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de sesión' }));
  await screen.findByText('Detalle actualizado.');
  expect(billingApi.cierre).toHaveBeenCalledWith(cerrada.id);
  fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-10-12' } });
  fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-10-12' } });
  fireEvent.click(screen.getByRole('button', { name: 'Consultar reporte' }));
  await screen.findByRole('table', { name: 'Movimientos del reporte económico' });
  expect(billingApi.reporte).toHaveBeenCalledWith('2026-10-12', '2026-10-12');
 });

 it('caja usa la sesión común y desaparece al revocar su permiso', async () => {
  const props = { onExit: vi.fn(), onRefresh: vi.fn() };
  const vista = render(<SessionView cuenta={cuenta} {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Caja y cobros' }));
  await screen.findByRole('heading', { name: 'Caja y cobros' });
  expect(screen.getAllByRole('button', { name: 'Cerrar sesión' })).toHaveLength(1);
  vista.rerender(<SessionView cuenta={{ ...cuenta, roles: ['REC'], permisos: ['CITAS_CONSULTAR', 'PACIENTES_GESTIONAR'] }} {...props} />);
  expect(screen.queryByRole('heading', { name: 'Caja y cobros' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Caja y cobros' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Hola, caja' })).toBeVisible();
 });
});

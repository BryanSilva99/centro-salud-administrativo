import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import '../appointments.css';
import { Icon } from '../../../shared/ui/Icon';
import { ApiError } from '../../../shared/api/http';
import { type Cuenta } from '../../identity/api/auth';
import { appointments, type Atencion, type Cita, type Contexto, type Dashboard, type Horario } from '../api/appointments';

const CENTRO = 'America/Lima';
const localDate = () => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: CENTRO, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const value = (type: string) => parts.find(part => part.type === type)?.value || '';
  return `${value('year')}-${value('month')}-${value('day')}`;
};
const localDateOf = (value: string) => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: CENTRO, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
const time = (value: string) => new Intl.DateTimeFormat('es-PE', { timeZone: CENTRO, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
const dateTime = (value: string | null | undefined) => value ? `${localDateOf(value)} ${time(value)}` : '—';
const readableDate = (value: string) => value ? new Intl.DateTimeFormat('es-PE', { timeZone: CENTRO, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T12:00:00-05:00`)) : 'Elige una fecha';
const money = (value: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(value);
const statusLabel: Record<string, string> = { PROGRAMADA: 'Programada', EN_ESPERA: 'En espera', EN_ATENCION: 'En atención', ATENDIDA: 'Atendida', CANCELADA: 'Cancelada', AUSENTE: 'Ausente' };
const statusKeys = ['PROGRAMADA', 'EN_ESPERA', 'EN_ATENCION', 'ATENDIDA', 'CANCELADA', 'AUSENTE'];

type Booking = { pacienteId: string; profesionalId: string; servicioId: string; consultorioId: string; modalidad: string; fecha: string; hora: string };
type View = 'agenda' | 'atencion' | 'dashboard';
const tabs: { id: View; label: string }[] = [{ id: 'agenda', label: 'Agenda' }, { id: 'atencion', label: 'Sala de espera y atención' }, { id: 'dashboard', label: 'Resumen del día' }];

type ClosureAction = 'cancelar' | 'ausencia' | 'retiro';

export function AppointmentsWorkspace({ cuenta, onExit }: { cuenta: Cuenta; onExit: (message: string) => void }) {
  const [context, setContext] = useState<Contexto | null>(null);
  const [view, setView] = useState<View>('agenda');
  const [date, setDate] = useState(localDate);
  const [filterProfessional, setFilterProfessional] = useState('');
  const [filterService, setFilterService] = useState('');
  const [filterRoom, setFilterRoom] = useState('');
  const [agenda, setAgenda] = useState<Cita[]>([]);
  const [attention, setAttention] = useState<Atencion | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [slots, setSlots] = useState<Horario[]>([]);
  const [booking, setBooking] = useState<Booking>({ pacienteId: '', profesionalId: '', servicioId: '', consultorioId: '', modalidad: '', fecha: localDate(), hora: '' });
  const [reprogramming, setReprogramming] = useState<Cita | null>(null);
  const [closing, setClosing] = useState<{ cita: Cita; action: ClosureAction } | null>(null);
  const [reprogramDate, setReprogramDate] = useState('');
  const [reprogramTime, setReprogramTime] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [loadingAttention, setLoadingAttention] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [loadedScope, setLoadedScope] = useState({ agenda: '', atencion: '', dashboard: '' });
  const scope = JSON.stringify([date, filterProfessional, filterService, filterRoom, reload]);
  const attentionScope = JSON.stringify([date, filterProfessional, reload]);
  const [now, setNow] = useState(() => Date.now());
  const title = useRef<HTMLHeadingElement>(null);
  const dialogTitle = useRef<HTMLHeadingElement>(null);
  const dialogReturnFocus = useRef<HTMLElement | null>(null);
  const expired = useCallback(() => onExit('Tu sesión terminó. Vuelve a ingresar para continuar.'), [onExit]);

  const can = useCallback((operation: string) => context?.capacidades ? context.capacidades.includes(operation) : false, [context]);

  useEffect(() => {
    title.current?.focus();
    const controller = new AbortController();
    appointments.contexto(controller.signal).then(value => {
      if (!Array.isArray(value?.pacientes) || !Array.isArray(value?.servicios)) throw new Error('El catálogo no tiene el formato esperado.');
      if (!controller.signal.aborted) setContext(value);
    }).catch(failure => {
      if (!controller.signal.aborted) {
        if (failure instanceof ApiError && failure.status === 401) expired();
        else setError(failure instanceof ApiError && failure.status === 403
          ? 'La cuenta no tiene permisos para consultar citas.'
          : 'No pudimos cargar el catálogo de citas. Revisa la configuración local e inténtalo de nuevo.');
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [expired]);

  useEffect(() => {
    if (!context) return;
    setBooking(current => ({
      ...current,
      pacienteId: current.pacienteId || context.pacientes[0]?.id || '',
      profesionalId: current.profesionalId || context.profesionales[0]?.id || '',
      servicioId: current.servicioId || context.servicios[0]?.id || '',
      consultorioId: current.consultorioId || context.consultorios[0]?.id || '',
      modalidad: current.modalidad || context.servicios[0]?.modalidades[0]?.codigo || '',
    }));
  }, [context]);

  useEffect(() => {
    if (!context) return;
    const controller = new AbortController();
    setLoadingAgenda(true);
    appointments.agenda({ fecha: date, profesionalId: filterProfessional || undefined, servicioId: filterService || undefined, consultorioId: filterRoom || undefined }, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setAgenda(Array.isArray(value) ? value : []); setLoadedScope(current => ({ ...current, agenda: scope })); } })
      .catch(failure => { if (!controller.signal.aborted) handleFailure(failure, expired, setError, 'No pudimos actualizar la agenda.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingAgenda(false); });
    return () => controller.abort();
  }, [context, date, filterProfessional, filterService, filterRoom, reload, expired]);

  useEffect(() => {
    if (!context || view !== 'atencion') return;
    const controller = new AbortController();
    setLoadingAttention(true);
    appointments.atencion({ fecha: date, profesionalId: filterProfessional || undefined }, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setAttention(value); setLoadedScope(current => ({ ...current, atencion: attentionScope })); } })
      .catch(failure => { if (!controller.signal.aborted) handleFailure(failure, expired, setError, 'No pudimos cargar la sala de espera.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingAttention(false); });
    return () => controller.abort();
  }, [context, view, date, filterProfessional, reload, expired]);

  useEffect(() => {
    if (!context || view !== 'dashboard') return;
    const controller = new AbortController();
    setLoadingDashboard(true);
    appointments.dashboard({ fecha: date, profesionalId: filterProfessional || undefined, servicioId: filterService || undefined, consultorioId: filterRoom || undefined }, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setDashboard(value); setLoadedScope(current => ({ ...current, dashboard: scope })); } })
      .catch(failure => { if (!controller.signal.aborted) handleFailure(failure, expired, setError, 'No pudimos cargar el dashboard.'); })
      .finally(() => { if (!controller.signal.aborted) setLoadingDashboard(false); });
    return () => controller.abort();
  }, [context, view, date, filterProfessional, filterService, filterRoom, reload, expired]);

  useEffect(() => {
    if (!context || !can('PROGRAMAR') || !booking.pacienteId || !booking.profesionalId || !booking.servicioId || !booking.consultorioId || !booking.fecha) return;
    const controller = new AbortController();
    appointments.disponibilidad({ fecha: booking.fecha, pacienteId: booking.pacienteId, profesionalId: booking.profesionalId, servicioId: booking.servicioId, consultorioId: booking.consultorioId }, controller.signal)
      .then(value => { if (!controller.signal.aborted) setSlots(Array.isArray(value) ? value : []); })
      .catch(() => { if (!controller.signal.aborted) setSlots([]); });
    return () => controller.abort();
  }, [context, booking.pacienteId, booking.profesionalId, booking.servicioId, booking.consultorioId, booking.fecha, reload]);

  useEffect(() => { if (reprogramming || closing) dialogTitle.current?.focus(); }, [reprogramming, closing]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedService = useMemo(() => context?.servicios.find(service => service.id === booking.servicioId), [context, booking.servicioId]);
  const updateBooking = (key: keyof Booking, value: string) => setBooking(current => ({ ...current, [key]: value, ...(key === 'servicioId' ? { modalidad: context?.servicios.find(service => service.id === value)?.modalidades[0]?.codigo || '' } : {}) }));
  const refresh = () => setReload(value => value + 1);



  async function submitBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!booking.hora) { setError('Selecciona un horario disponible.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await appointments.programar(booking);
      setNotice('La cita se programó correctamente.');
      setBooking(current => ({ ...current, hora: '' }));
      refresh();
    } catch (failure) { handleFailure(failure, expired, setError, 'No pudimos programar la cita.'); }
    finally { setBusy(false); }
  }

  function openReprogram(cita: Cita) {
    dialogReturnFocus.current = document.activeElement as HTMLElement;
    setReprogramming(cita); setReprogramDate(localDateOf(cita.inicio)); setReprogramTime(''); setReason(''); setError(''); setNotice('');
  }

  function closeReprogram() {
    setReprogramming(null);
    window.requestAnimationFrame(() => dialogReturnFocus.current?.focus());
  }

  function openClosure(cita: Cita, action: ClosureAction) {
    dialogReturnFocus.current = document.activeElement as HTMLElement;
    setClosing({ cita, action }); setReason(''); setError(''); setNotice('');
  }

  function closeClosure() {
    setClosing(null);
    window.requestAnimationFrame(() => dialogReturnFocus.current?.focus());
  }

  async function submitReprogram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reprogramming || !reprogramDate || !reprogramTime || !reason.trim()) { setError('Completa la nueva fecha, hora y motivo.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await appointments.reprogramar(reprogramming.id, { fecha: reprogramDate, hora: reprogramTime, motivo: reason.trim(), version: reprogramming.version });
      setNotice('La cita se reprogramó correctamente.'); closeReprogram(); refresh();
    } catch (failure) { handleFailure(failure, expired, setError, 'No pudimos reprogramar la cita.'); }
    finally { setBusy(false); }
  }

  async function submitClosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!closing) return;
    if (closing.action !== 'ausencia' && !reason.trim()) {
      setError('El motivo es obligatorio.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      let economicPending = false;
      if (closing.action === 'cancelar') {
        const result = await appointments.cancelar(closing.cita.id, { motivo: reason.trim(), version: closing.cita.version });
        economicPending = result.gestionEconomicaPendiente;
      } else if (closing.action === 'retiro') {
        const result = await appointments.retirarEspera(closing.cita.id, { motivo: reason.trim(), version: closing.cita.version });
        economicPending = result.gestionEconomicaPendiente;
      } else {
        await appointments.ausencia(closing.cita.id, closing.cita.version);
      }
      const success = closing.action === 'cancelar'
        ? 'La cita se canceló correctamente.'
        : closing.action === 'retiro'
          ? 'El retiro de la espera se registró correctamente.'
          : 'La ausencia se registró correctamente.';
      setNotice(economicPending ? `${success} Queda una gestión económica pendiente.` : success);
      closeClosure();
      refresh();
    } catch (failure) {
      handleFailure(failure, expired, setError, 'No pudimos cerrar la cita.');
    } finally { setBusy(false); }
  }

  async function transition(cita: Cita, action: 'llegada' | 'iniciarAtencion' | 'finalizarAtencion', confirmation: string, success: string) {
    if (!window.confirm(confirmation)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await appointments[action](cita.id, cita.version);
      setNotice(success);
      refresh();
    } catch (failure) { handleFailure(failure, expired, setError, 'No pudimos confirmar la operación.'); }
    finally { setBusy(false); }
  }

  const renderFilters = () => <div className="filter-row">
    <label>Profesional<select value={filterProfessional} onChange={event => setFilterProfessional(event.target.value)}><option value="">Todos</option>{context?.profesionales.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
    <label>Servicio<select value={filterService} onChange={event => setFilterService(event.target.value)}><option value="">Todos</option>{context?.servicios.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
    <label>Consultorio<select value={filterRoom} onChange={event => setFilterRoom(event.target.value)}><option value="">Todos</option>{context?.consultorios.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
  </div>;
  const renderAttentionFilters = () => <div className="filter-row">
    <label>Profesional<select value={filterProfessional} onChange={event => setFilterProfessional(event.target.value)}><option value="">Todos</option>{context?.profesionales.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
  </div>;

  const renderAppointment = (cita: Cita) => {
    const isToday = date === localDate() && localDateOf(cita.inicio) === date;
    return <tr key={cita.id}>
      <td className="appointment-hours">{time(cita.inicio)}–{time(cita.fin)}</td>
      <th scope="row">{cita.paciente}{cita.llegadaEn && <small className="event-time">Llegada: {dateTime(cita.llegadaEn)}</small>}</th>
      <td>{cita.servicio}<small className="event-time">{cita.profesional}</small></td>
      <td>{cita.consultorio}</td><td>{cita.modalidadNombre}</td><td className="amount">{money(cita.importe)}</td>
      <td><span className={`state-badge state-${cita.estado.toLowerCase()}`}>{statusLabel[cita.estado] || cita.estado}</span>{cita.tipoCierre && <small className="event-time">{closureLabel(cita.tipoCierre)}{cita.cerradaEn ? ` · ${dateTime(cita.cerradaEn)}` : ''}{cita.motivoCierre ? ` · ${cita.motivoCierre}` : ''}</small>}</td>
      <td><div className="appointment-actions">
        {cita.estado === 'PROGRAMADA' && can('REPROGRAMAR') && <button type="button" className="secondary-button" disabled={busy} onClick={() => openReprogram(cita)}>Reprogramar</button>}
        {cita.estado === 'PROGRAMADA' && isToday && can('REGISTRAR_LLEGADA') && <button type="button" className="secondary-button" disabled={busy} onClick={() => transition(cita, 'llegada', `¿Registrar la llegada de ${cita.paciente}?`, 'La llegada se registró correctamente.')}>Registrar llegada</button>}
        {cita.estado === 'PROGRAMADA' && can('CANCELAR') && <button type="button" className="danger-button" disabled={busy} onClick={() => openClosure(cita, 'cancelar')}>Cancelar cita</button>}
        {cita.estado === 'PROGRAMADA' && hasEnded(cita, now) && can('REGISTRAR_AUSENCIA') && <button type="button" className="danger-button" disabled={busy} onClick={() => openClosure(cita, 'ausencia')}>Registrar ausencia</button>}
      </div></td>
    </tr>;
  };

  // La sala filtra por profesional; la agenda y el resumen también por servicio y consultorio.
  const agendaReady = !loading && !loadingAgenda && loadedScope.agenda === scope;
  const attentionReady = !loadingAttention && loadedScope.atencion === attentionScope;
  const dashboardReady = !loadingDashboard && loadedScope.dashboard === scope;
  const counts: Record<string, number | null | undefined> = {
    TOTAL: agendaReady ? agenda.length : null,
    ...Object.fromEntries(statusKeys.map(status => [status, agendaReady ? agenda.filter(cita => cita.estado === status).length : null])),
  };
  let summaryContext = 'Agenda · según filtros aplicados';
  if (view === 'dashboard') {
    summaryContext = 'Resumen · según filtros aplicados';
    counts.TOTAL = dashboardReady ? dashboard?.total : null;
    statusKeys.forEach(status => { counts[status] = dashboardReady ? dashboard?.porEstado[status] || 0 : null; });
  } else if (view === 'atencion') {
    summaryContext = 'según filtros aplicados: total y atendidas de agenda; espera y atención según profesional';
    counts.EN_ESPERA = attentionReady ? attention?.enEspera.length : null;
    counts.EN_ATENCION = attentionReady ? attention?.enAtencion.length : null;
  }
  const summary = [
    { key: 'TOTAL', label: 'Citas del día' },
    { key: 'EN_ESPERA', label: 'En espera' },
    { key: 'EN_ATENCION', label: 'En atención' },
    { key: 'ATENDIDA', label: 'Atendidas' },
  ].map(item => ({
    ...item,
    value: counts[item.key],
  }));
  const selectedMode = selectedService?.modalidades.find(item => item.codigo === booking.modalidad);
  const subtitle = cuenta.roles.includes('REC')
    ? 'Programa citas, registra llegadas y organiza la espera del centro.'
    : cuenta.roles.includes('PRO') ? 'Consulta tu agenda y gestiona la atención de tus citas asignadas.'
      : cuenta.roles.includes('ADM') ? 'Supervisa la agenda, la espera y los estados de las citas del centro.'
        : 'Consulta la agenda y las acciones disponibles para tu cuenta.';

  return <section className="appointments-workspace" aria-labelledby="citas-title">
    <header className="appointments-heading"><h1 id="citas-title" tabIndex={-1} ref={title}>Agenda y citas</h1><p className="intro">{subtitle}</p></header>
    {notice && <p className="notice" role="status">{notice}</p>}
    {error && <p className="error" role="alert" tabIndex={-1}>{error}</p>}
    <div className="appointments-summary" role="group" aria-label="Resumen de citas" aria-describedby="citas-summary-context">
      <p id="citas-summary-context" className="appointments-summary-context"><time dateTime={date}>{readableDate(date)}</time> · {summaryContext}</p>
      <div className="appointments-summary-cards">
        {summary.map(item => <div className="appointments-summary-card" key={item.key}><h2>{item.label}</h2><p className="appointments-metric">{item.value ?? '—'}</p></div>)}
      </div>
    </div>
    <section className="appointment-cycle" aria-labelledby="cycle-title"><h2 id="cycle-title">Ciclo de la cita</h2>
      <ol>{statusKeys.slice(0, 4).map((status, index) => <li key={status}><span className={`state-badge state-${status.toLowerCase()}`}>{statusLabel[status]}</span>{index < 3 && <span aria-hidden="true">→</span>}</li>)}</ol>
      <p>Cierres: <span className="state-badge state-cancelada">Cancelada</span> / <span className="state-badge state-ausente">Ausente</span> / <span className="state-badge state-cancelada">Retiro</span></p>
      <small className="sr-only">Admisión → Llegada y espera → Atención → Caja. El retiro cierra una cita en espera.</small>
    </section>
    <div className="workspace-tabs" role="tablist" aria-label="Secciones de citas">
      {tabs.map((tab, index) => <button key={tab.id} id={`citas-tab-${tab.id}`} role="tab" type="button" className={view === tab.id ? 'active' : ''} aria-selected={view === tab.id} aria-controls={`citas-panel-${tab.id}`} tabIndex={view === tab.id ? 0 : -1} onClick={() => setView(tab.id)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
        if (next === null) return;
        event.preventDefault(); setView(tabs[next].id); document.getElementById(`citas-tab-${tabs[next].id}`)?.focus();
      }}>{tab.label}</button>)}
    </div>

    <div id="citas-panel-agenda" role="tabpanel" aria-labelledby="citas-tab-agenda" tabIndex={0} hidden={view !== 'agenda'}>
    {view === 'agenda' && <div className="workspace-grid">
      <section className="agenda-panel" aria-labelledby="agenda-title"><div className="section-heading"><div><h2 id="agenda-title">Agenda del día</h2></div><label className="compact-field">Fecha<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label></div>{renderFilters()}
        {loading || loadingAgenda ? <p className="empty-state" role="status">Cargando agenda…</p> : !agendaReady ? <EmptyState title="La agenda de esta selección no está disponible." suggestion="Elige otra fecha o revisa los filtros." /> : agenda.length === 0 ? <EmptyState title="No hay citas para los filtros seleccionados." suggestion="Elige otra fecha o programa una nueva cita." /> : <div className="table-scroll" role="region" aria-label="Agenda del día" tabIndex={0}><table className="appointments-table"><caption>Citas del {date} · {agenda.length} resultados con los filtros aplicados</caption><thead><tr>{['Hora', 'Paciente', 'Servicio · profesional', 'Consultorio', 'Modalidad', 'Importe', 'Estado', 'Acciones'].map(label => <th scope="col" key={label} className={label === 'Importe' ? 'amount' : undefined}>{label}</th>)}</tr></thead><tbody>{agenda.map(cita => renderAppointment(cita))}</tbody></table></div>}
      </section>
      {can('PROGRAMAR') && <section className="booking-panel" aria-labelledby="booking-title">
        <h2 id="booking-title">Nueva cita</h2>
        <p className="section-copy">Elige los recursos y confirma un horario libre.</p>
        {loading ? <p role="status">Cargando catálogo…</p> : !context ? <p className="empty-state">El catálogo de citas no está disponible en este entorno.</p> : <form onSubmit={submitBooking} aria-busy={busy}>
          <fieldset className="booking-step">
            <legend>1. Paciente y servicio</legend>
            <div className="two-fields">
              <label>Paciente<select required value={booking.pacienteId} onChange={event => updateBooking('pacienteId', event.target.value)}>
                {context.pacientes.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
              </select></label>
              <label>Servicio<select required value={booking.servicioId} onChange={event => updateBooking('servicioId', event.target.value)}>
                {context.servicios.map(item => <option key={item.id} value={item.id}>{item.nombre} ({item.duracionMinutos} min)</option>)}
              </select></label>
            </div>
          </fieldset>
          <fieldset className="booking-step">
            <legend>2. Profesional y consultorio</legend>
            <div className="two-fields">
              <label>Profesional<select required value={booking.profesionalId} onChange={event => updateBooking('profesionalId', event.target.value)}>
                {context.profesionales.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
              </select></label>
              <label>Consultorio<select required value={booking.consultorioId} onChange={event => updateBooking('consultorioId', event.target.value)}>
                {context.consultorios.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
              </select></label>
            </div>
            <label>Modalidad<select required value={booking.modalidad} onChange={event => updateBooking('modalidad', event.target.value)}>
              {selectedService?.modalidades.map(item => <option key={item.codigo} value={item.codigo}>{item.nombre} · {money(item.importe)}</option>)}
            </select></label>
          </fieldset>
          <fieldset className="booking-step">
            <legend>3. Fecha y horario</legend>
            <label>Fecha<input required type="date" value={booking.fecha} onChange={event => { updateBooking('fecha', event.target.value); setBooking(current => ({ ...current, hora: '' })); }} /></label>
            <fieldset className="slot-field">
              <legend>Horarios disponibles</legend>
              {slots.length === 0 ? <p className="field-help">No hay horarios libres para esta selección.</p> : <div className="slot-grid">
                {slots.map(slot => <label className="slot-option" key={slot.inicio}>
                  <input type="radio" name="booking-slot" value={time(slot.inicio)} checked={booking.hora === time(slot.inicio)} onChange={event => updateBooking('hora', event.target.value)} />
                  <span>{time(slot.inicio)}</span>
                </label>)}
              </div>}
            </fieldset>
          </fieldset>
          <section className="booking-summary" aria-labelledby="reservation-summary-title">
            <h3 id="reservation-summary-title">Resumen de la reserva</h3>
            <dl>
              <div><dt>Paciente</dt><dd>{context.pacientes.find(item => item.id === booking.pacienteId)?.nombre || 'Por elegir'}</dd></div>
              <div><dt>Servicio</dt><dd>{selectedService?.nombre || 'Por elegir'}</dd></div>
              <div><dt>Profesional</dt><dd>{context.profesionales.find(item => item.id === booking.profesionalId)?.nombre || 'Por elegir'}</dd></div>
              <div><dt>Consultorio</dt><dd>{context.consultorios.find(item => item.id === booking.consultorioId)?.nombre || 'Por elegir'}</dd></div>
              <div><dt>Modalidad e importe</dt><dd>{selectedMode ? `${selectedMode.nombre} · ${money(selectedMode.importe)}` : 'Por elegir'}</dd></div>
              <div><dt>Fecha y hora</dt><dd>{readableDate(booking.fecha)} · {booking.hora || 'Elige un horario'}</dd></div>
            </dl>
          </section>
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Programar cita'}<span aria-hidden="true">→</span></button>
        </form>}
      </section>}
    </div>}
    </div>

    <div id="citas-panel-atencion" role="tabpanel" aria-labelledby="citas-tab-atencion" tabIndex={0} hidden={view !== 'atencion'}>
    {view === 'atencion' && <section className="operation-panel" aria-labelledby="attention-title"><div className="section-heading"><div><h2 id="attention-title">Sala de espera y atención</h2><p className="section-copy">Registra llegadas y sigue las atenciones activas.</p></div><label className="compact-field">Fecha<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label></div>{renderAttentionFilters()}
      {loadingAttention ? <p className="empty-state" role="status">Cargando sala de espera…</p> : !attentionReady ? <EmptyState title="La sala de esta selección no está disponible." suggestion="Elige otra fecha o revisa el filtro de profesional." /> : <div className="attention-columns">
        <section aria-labelledby="waiting-title"><h3 id="waiting-title">En espera <span className="count-pill">{attention?.enEspera.length || 0}</span></h3>{!attention?.enEspera.length ? <EmptyState title="No hay pacientes en espera." suggestion="Registra una llegada desde la agenda del día." /> : <div className="appointment-list">
          {attention.enEspera.map(cita => <article className="appointment-card" key={cita.id}><div className="appointment-time"><strong>{time(cita.inicio)}</strong><span className="waiting-time"><Icon name="clock" />{wait(cita.llegadaEn, now)}</span></div>
            <div className="appointment-info"><div className="appointment-topline"><strong>{cita.paciente}</strong><span className="state-badge state-en_espera">En espera</span></div><p>{cita.profesional} · {cita.servicio}</p><small>Llegó {dateTime(cita.llegadaEn)}</small></div>
            <div className="appointment-actions">{can('INICIAR_ATENCION') && (!context?.profesionalAsignadoId || context.profesionalAsignadoId === cita.profesionalId) && <button type="button" className="secondary-button" disabled={busy} onClick={() => transition(cita, 'iniciarAtencion', `¿Iniciar la atención de ${cita.paciente}?`, 'La atención inició correctamente.')}>Iniciar atención</button>}{can('REGISTRAR_RETIRO') && <button type="button" className="danger-button" disabled={busy} onClick={() => openClosure(cita, 'retiro')}>Registrar retiro</button>}</div></article>)}</div>}</section>
        <section aria-labelledby="active-title"><h3 id="active-title">En atención <span className="count-pill">{attention?.enAtencion.length || 0}</span></h3>{!attention?.enAtencion.length ? <EmptyState title="No hay atenciones en curso." suggestion="Inicia una atención desde la columna En espera." /> : <div className="appointment-list">
          {attention.enAtencion.map(cita => <article className="appointment-card" key={cita.id}><div className="appointment-time"><strong>{time(cita.inicio)}</strong><span>En curso</span></div>
            <div className="appointment-info"><div className="appointment-topline"><strong>{cita.paciente}</strong><span className="state-badge state-en_atencion">En atención</span></div><p>{cita.profesional} · {cita.servicio}</p><small>Inició {dateTime(cita.atencionIniciadaEn)}</small></div>{can('FINALIZAR_ATENCION') && (!context?.profesionalAsignadoId || context.profesionalAsignadoId === cita.profesionalId) && <button type="button" className="secondary-button" disabled={busy} onClick={() => transition(cita, 'finalizarAtencion', `¿Finalizar la atención de ${cita.paciente}?`, 'La atención finalizó correctamente.')}>Finalizar atención</button>}</article>)}</div>}</section></div>}
    </section>}
    </div>

    <div id="citas-panel-dashboard" role="tabpanel" aria-labelledby="citas-tab-dashboard" tabIndex={0} hidden={view !== 'dashboard'}>
    {view === 'dashboard' && <section className="dashboard-panel" aria-labelledby="dashboard-title"><div className="section-heading"><div><h2 id="dashboard-title">Resumen del día</h2><p className="section-copy">Resumen de las citas del día según sus estados confirmados.</p></div><label className="compact-field">Fecha<input type="date" value={date} onChange={event => setDate(event.target.value)} /></label></div>{renderFilters()}{loadingDashboard ? <p className="empty-state" role="status">Cargando resumen del día…</p> : !dashboard || !dashboardReady ? <EmptyState title="No hay datos para mostrar." suggestion="Elige otra fecha o actualiza el resumen." /> : <><div className="dashboard-cards"><article><span>Total de citas</span><strong>{dashboard.total}</strong></article><article><span>En espera</span><strong>{dashboard.enEspera}</strong></article><article><span>Atendidas</span><strong>{dashboard.atendidas}</strong></article><article><span>Ausentes</span><strong>{dashboard.ausentes}</strong></article></div><div className="dashboard-states">{statusKeys.map(status => <div key={status}><span className={`state-badge state-${status.toLowerCase()}`}>{statusLabel[status]}</span><span className="state-bar" aria-hidden="true"><span style={{ width: `${dashboard.total ? Math.min(100, (dashboard.porEstado[status] || 0) / dashboard.total * 100) : 0}%` }} /></span><strong>{dashboard.porEstado[status] || 0}</strong></div>)}</div><p className="updated-at">Actualizado {dateTime(dashboard.actualizadoEn)} · filtros aplicados para {dashboard.fecha}</p><button type="button" className="secondary-button" onClick={refresh}>Actualizar resumen</button></>}</section>}

    </div>

    {reprogramming && <div className="dialog-backdrop"><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="reprogram-title"><div className="section-heading"><div><h2 id="reprogram-title" tabIndex={-1} ref={dialogTitle}>Reprogramar cita</h2></div><button type="button" className="dialog-close" aria-label="Cerrar" onClick={closeReprogram}>×</button></div><p className="section-copy">{reprogramming.paciente} · {reprogramming.servicio}. La duración y el importe se conservarán.</p><form onSubmit={submitReprogram}><label>Nueva fecha<input required type="date" value={reprogramDate} onChange={event => setReprogramDate(event.target.value)} /></label><label>Nueva hora<input required type="time" step="900" value={reprogramTime} onChange={event => setReprogramTime(event.target.value)} /></label><label>Motivo<textarea required minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label><div className="dialog-actions"><button type="button" className="secondary-button" onClick={closeReprogram}>Cancelar</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Confirmar cambio'}</button></div></form></section></div>}
    {closing && <div className="dialog-backdrop"><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="closure-title"><div className="section-heading"><div><p className="eyebrow">Cierre de cita</p><h2 id="closure-title" tabIndex={-1} ref={dialogTitle}>{closing.action === 'cancelar' ? 'Cancelar cita' : closing.action === 'retiro' ? 'Registrar retiro' : 'Registrar ausencia'}</h2></div><button type="button" className="dialog-close" aria-label="Cerrar" onClick={closeClosure}>×</button></div><p className="section-copy">{closing.cita.paciente} · {closing.cita.servicio}.</p><form onSubmit={submitClosure}>{closing.action !== 'ausencia' && <label>Motivo<textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>}{closing.action === 'ausencia' && <p className="section-copy">Confirma que terminó el intervalo programado y no se registró una llegada.</p>}<div className="dialog-actions"><button type="button" className="secondary-button" onClick={closeClosure}>Cancelar</button><button type="submit" className="danger-button" disabled={busy}>{busy ? 'Guardando…' : closing.action === 'ausencia' ? 'Confirmar ausencia' : 'Confirmar cierre'}</button></div></form></section></div>}
  </section>;
}

function EmptyState({ title, suggestion }: { title: string; suggestion: string }) {
  return <div className="empty-state appointment-empty"><Icon name="calendar" /><p>{title}</p><small>{suggestion}</small></div>;
}

function wait(arrival: string | null | undefined, now: number) {
  if (!arrival) return '—';
  const seconds = Math.max(0, Math.floor((now - new Date(arrival).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min de espera` : `${Math.floor(minutes / 60)} h ${minutes % 60} min de espera`;
}

function hasEnded(cita: Cita, now: number) {
  return now >= new Date(cita.fin).getTime();
}

function closureLabel(value: string) {
  return value === 'CANCELACION' ? 'Cancelación' : value === 'RETIRO_ESPERA' ? 'Retiro de espera' : 'Ausencia';
}

function handleFailure(failure: unknown, expired: () => void, setError: (value: string) => void, fallback: string) {
  if (failure instanceof ApiError && failure.status === 401) { expired(); return; }
  setError(messageFor(failure, fallback));
}

function messageFor(failure: unknown, fallback: string) {
  if (failure instanceof ApiError) {
    if (failure.status === 409) return 'La cita cambió o el recurso ya está ocupado. Actualiza la vista e inténtalo de nuevo.';
    if (failure.status === 422) return 'La operación no es válida para el estado o momento actual de la cita.';
    if (failure.status === 403) return 'La cuenta no tiene permisos para esta operación.';
    if (failure.status === 404) return 'La cita ya no existe o no está disponible.';
    if (failure.status === 401) return 'Tu sesión terminó. Vuelve a ingresar.';
  }
  return failure instanceof Error ? failure.message : fallback;
}

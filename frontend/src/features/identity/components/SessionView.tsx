import { Icon, type IconName } from '../../../shared/ui/Icon';
import { Logo } from '../../../shared/ui/Logo';
import { BillingView } from '../../billing/components/BillingView';
import { AppointmentsWorkspace } from '../../appointments/components/AppointmentsWorkspace';
import { RolesPanel } from './RolesPanel';
import { RegistrarPacienteForm } from '../../administration/components/RegistrarPacienteForm';
import { BuscarPacientesPanel } from '../../administration/components/BuscarPacientesPanel';
import { ServiciosPanel } from '../../administration/components/ServiciosPanel';
import { ConsultoriosPanel } from '../../administration/components/ConsultoriosPanel';
import { ProfesionalesPanel } from '../../administration/components/ProfesionalesPanel';
import { DisponibilidadPanel } from '../../administration/components/DisponibilidadPanel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, type Cuenta, type Permiso, type Rol } from '../api/auth';
import { ApiError } from '../../../shared/api/http';
import { useSessionActivity } from '../hooks/useSessionActivity';

import { nombresRoles } from '../lib/roleLabels';

type Acceso = { id: string; nombre: string; permiso: Permiso; icono: IconName; descripcion: string };
const grupos: { id: string; nombre: string; accesos: Acceso[] }[] = [
  { id: 'admision', nombre: 'Admisión', accesos: [
    { id: 'registro', nombre: 'Registrar paciente', permiso: 'PACIENTES_GESTIONAR', icono: 'patient', descripcion: 'Registra los datos de un nuevo paciente.' },
    { id: 'pacientes', nombre: 'Buscar pacientes', permiso: 'PACIENTES_GESTIONAR', icono: 'search', descripcion: 'Encuentra y actualiza los datos del paciente.' },
  ] },
  { id: 'atencion', nombre: 'Atención', accesos: [
    { id: 'citas', nombre: 'Agenda y citas', permiso: 'CITAS_CONSULTAR', icono: 'calendar', descripcion: 'Consulta la agenda y las acciones disponibles para tu rol.' },
  ] },
  { id: 'caja', nombre: 'Caja', accesos: [
    { id: 'caja', nombre: 'Caja y cobros', permiso: 'CAJA_CONSULTAR', icono: 'wallet', descripcion: 'Accede a caja y a las operaciones permitidas para tu rol.' },
  ] },
  { id: 'administracion', nombre: 'Administración', accesos: [
    { id: 'servicios', nombre: 'Gestionar servicios', permiso: 'SERVICIOS_GESTIONAR', icono: 'service', descripcion: 'Organiza el catálogo de servicios y sus modalidades.' },
    { id: 'consultorios', nombre: 'Gestionar consultorios', permiso: 'CONSULTORIOS_GESTIONAR', icono: 'room', descripcion: 'Configura los espacios y sus servicios compatibles.' },
    { id: 'profesionales', nombre: 'Gestionar profesionales', permiso: 'PROFESIONALES_GESTIONAR', icono: 'professional', descripcion: 'Administra las fichas y los servicios de profesionales.' },
    { id: 'disponibilidad', nombre: 'Gestionar disponibilidad', permiso: 'DISPONIBILIDAD_GESTIONAR', icono: 'clock', descripcion: 'Organiza los turnos de profesionales y consultorios.' },
    { id: 'roles', nombre: 'Usuarios y roles', permiso: 'ROLES_GESTIONAR', icono: 'users', descripcion: 'Administra las cuentas y sus roles de acceso.' },
  ] },
];

const fechaLima = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'full' });
const contextoPorRol: Record<Rol, string> = { REC: 'Admisión y coordinación de citas', CAJ: 'Gestión de caja y cobros', ADM: 'Organización y supervisión del centro', PRO: 'Agenda y atención profesional' };

export function SessionView({ cuenta, onExit, onRefresh }: { cuenta: Cuenta; onExit: (message: string) => void; onRefresh: (cuenta: Cuenta) => void }) {
  const [vista, setVista] = useState('inicio');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(true);
  const [hoy, setHoy] = useState(() => new Date());
  const title = useRef<HTMLHeadingElement>(null);
  const expired = useCallback(() => onExit('Tu sesión terminó. Vuelve a ingresar para continuar.'), [onExit]);
  useSessionActivity(cuenta.id, expired, setConnected, onRefresh);
  const gruposPermitidos = grupos.map(grupo => ({ ...grupo, accesos: grupo.accesos.filter(acceso => cuenta.permisos.includes(acceso.permiso)) })).filter(grupo => grupo.accesos.length > 0);
  const accesos = gruposPermitidos.flatMap(grupo => grupo.accesos);
  // La sesión solo expone permisos de consulta de citas/caja. El rol distingue
  // operación de supervisión; las capacidades y el vínculo se validan en cada área.
  const recepcion = cuenta.permisos.includes('CITAS_CONSULTAR') && cuenta.roles.includes('REC');
  const supervisaCitas = cuenta.roles.includes('ADM') && cuenta.permisos.includes('CITAS_CONSULTAR');
  const supervisaCaja = cuenta.roles.includes('ADM') && cuenta.permisos.includes('CAJA_CONSULTAR');
  const pasos = [
    { nombre: 'Admisión', descripcion: 'Registrar paciente y programar cita', activo: cuenta.permisos.includes('PACIENTES_GESTIONAR') || recepcion, supervisa: supervisaCitas },
    { nombre: 'Llegada y espera', descripcion: 'Registrar llegada y gestionar espera', activo: recepcion, supervisa: supervisaCitas },
    { nombre: 'Atención', descripcion: 'Profesional: iniciar y finalizar atención', activo: cuenta.permisos.includes('CITAS_CONSULTAR') && cuenta.roles.includes('PRO'), supervisa: supervisaCitas },
    { nombre: 'Caja', descripcion: 'Cobro y cierre', activo: cuenta.permisos.includes('CAJA_CONSULTAR') && cuenta.roles.includes('CAJ'), supervisa: supervisaCaja },
  ];
  const accesoActual = accesos.find(acceso => acceso.id === vista);
  const vistaActual = accesoActual?.id ?? 'inicio';
  useEffect(() => { if (vistaActual === 'inicio') title.current?.focus(); }, [vistaActual]);
  useEffect(() => { if (vista !== vistaActual) setVista(vistaActual); }, [vista, vistaActual]);
  useEffect(() => {
    const timer = window.setInterval(() => setHoy(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  async function logout() {
    setBusy(true); setError('');
    try { await auth.logout(); onExit('Cerraste sesión correctamente.'); }
    catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) expired();
      else setError(failure instanceof Error ? failure.message : 'No pudimos cerrar sesión. Vuelve a intentarlo.');
    } finally { setBusy(false); }
  }
  return <div className="workspace">
    <a className="skip-link" href="#main-content">Saltar al contenido</a>
    <aside className="sidebar" aria-label="Área del personal">
      <a className="brand" href="/"><span className="brand-mark"><Logo decorative /></span><span>Centro de Salud<small>Sistema administrativo</small></span></a>
      <nav aria-label="Navegación principal">
        <ul className="nav-list"><li><button type="button" aria-current={vistaActual === 'inicio' ? 'page' : undefined} onClick={() => setVista('inicio')}><Icon name="home" />Inicio</button></li></ul>
        {gruposPermitidos.map(grupo => <div key={grupo.id} role="group" aria-labelledby={`nav-${grupo.id}`}>
          <p id={`nav-${grupo.id}`} className="nav-caption">{grupo.nombre}</p>
          <ul className="nav-list">{grupo.accesos.map(acceso => <li key={acceso.id}><button type="button" aria-current={vistaActual === acceso.id ? 'page' : undefined} onClick={() => setVista(acceso.id)}><Icon name={acceso.icono} />{acceso.nombre}</button></li>)}</ul>
        </div>)}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-profile"><span className="avatar" aria-hidden="true">{cuenta.identificador.slice(0, 2).toUpperCase()}</span><div><strong>{cuenta.identificador}</strong><small>Sesión interna</small></div></div>
        <button className="logout-button" type="button" data-no-activity disabled={busy} onClick={logout}><Icon name="logout" />{busy ? 'Cerrando sesión…' : 'Cerrar sesión'}</button>
      </div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-header session-header">
        <div className="workspace-location"><p aria-label="Ubicación actual">Inicio{accesoActual && <><span aria-hidden="true"> / </span><strong>{accesoActual.nombre}</strong></>}</p>{vistaActual !== 'inicio' && <time dateTime={hoy.toISOString()}>{fechaLima.format(hoy)}</time>}</div>
        <div className="workspace-account"><ul aria-label="Roles de la cuenta" className="role-list">{cuenta.roles.map(rol => <li key={rol}>{nombresRoles[rol]}</li>)}</ul><span className="avatar" role="img" aria-label={`Cuenta: ${cuenta.identificador}`}>{cuenta.identificador.slice(0, 2).toUpperCase()}</span></div>
      </header>
      <main id="main-content" className={`workspace-content${vistaActual === 'inicio' ? ' home-content' : ''}`} tabIndex={-1}>
        {!connected && <p className="warning" role="status">No pudimos comprobar la sesión. Revisa tu conexión; volveremos a comprobarla.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {vistaActual === 'caja' && <BillingView key={cuenta.roles.join(',')} cuenta={cuenta} onExpired={expired} />}
        {vistaActual === 'citas' && <AppointmentsWorkspace key={cuenta.roles.join(',') + cuenta.permisos.join(',')} cuenta={cuenta} onExit={onExit} />}
        {vistaActual === 'roles' && <RolesPanel gestionarCuentas={cuenta.permisos.includes('CUENTAS_GESTIONAR')} onRefresh={onRefresh} onExpired={expired} />}
        {vistaActual === 'registro' && <RegistrarPacienteForm onExpired={expired} />}
        {vistaActual === 'pacientes' && <BuscarPacientesPanel onExpired={expired} />}
        {vistaActual === 'servicios' && <ServiciosPanel onExpired={expired} />}
        {vistaActual === 'consultorios' && <ConsultoriosPanel onExpired={expired} />}
        {vistaActual === 'profesionales' && <ProfesionalesPanel onExpired={expired} />}
        {vistaActual === 'disponibilidad' && <DisponibilidadPanel onExpired={expired} />}
        {vistaActual === 'inicio' && <section className="home-panel" aria-labelledby="session-title">
          <div className="home-heading">
            <div className="home-watermark" aria-hidden="true"><Logo decorative /></div>
            <div className="home-heading-copy"><time dateTime={hoy.toISOString()}>{fechaLima.format(hoy)}</time><h1 id="session-title" tabIndex={-1} ref={title}>Hola, {cuenta.identificador}</h1><p className="intro">{cuenta.roles.length > 0 ? cuenta.roles.map(rol => contextoPorRol[rol]).join(' · ') : 'Cada paso conecta el trabajo del centro. Estos son tus accesos disponibles.'}</p></div>
            <span className="status-badge"><span aria-hidden="true">●</span> Sesión iniciada</span>
          </div>
          {cuenta.roles.length === 0 && <p className="info">Tu cuenta todavía no tiene roles asignados. Comunícate con la administración.</p>}
          <section className="process-panel" aria-labelledby="process-title">
            <h2 id="process-title">El recorrido del paciente</h2>
            <ol className="process-map">{pasos.map((paso, index) => <li key={paso.nombre} className={`process-step${paso.activo ? ' is-active' : paso.supervisa ? ' is-supervised' : ''}`}>
              <div><h3>{index + 1}. {paso.nombre}</h3><p>{paso.descripcion}</p><span className="process-state">{paso.activo ? 'Tu rol participa' : paso.supervisa ? 'Supervisa' : 'Otro rol'}</span></div>
              {index < pasos.length - 1 && <span className="process-arrow" aria-hidden="true">→</span>}
            </li>)}</ol>
            {cuenta.roles.includes('PRO') && cuenta.permisos.includes('CITAS_CONSULTAR') && <p className="access-help">La atención requiere una ficha profesional activa vinculada y citas asignadas.</p>}
          </section>
          <section className="quick-access" aria-labelledby="work-title">
            <h2 id="work-title">Tu trabajo</h2>
            {accesos.length > 0 ? <ul className="quick-access-grid">{accesos.map(acceso => <li key={acceso.id}>
              <button type="button" className="quick-access-card" aria-label={`Ir a ${acceso.nombre}`} aria-describedby={`quick-${acceso.id}`} onClick={() => setVista(acceso.id)}>
                <span className="quick-access-icon"><Icon name={acceso.icono} /></span><span><span className="quick-access-title">{acceso.nombre}</span><span id={`quick-${acceso.id}`} className="quick-access-description">{acceso.descripcion}</span></span><span aria-hidden="true">→</span>
              </button>
            </li>)}</ul> : <p className="info">No tienes secciones disponibles con los permisos actuales de tu cuenta.</p>}
          </section>
          <div className="home-notes">
            {cuenta.permisos.includes('CUENTAS_CONSULTAR') && <p className="permission-note">Tu cuenta tiene permiso para consultar cuentas de acceso.</p>}
            <p className="access-help">Cierra tu sesión cuando termines, especialmente en equipos compartidos.</p>
          </div>
        </section>}
      </main>
    </div>
  </div>;
}

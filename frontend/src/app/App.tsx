import { useCallback, useEffect, useState } from 'react';
import { auth, type Cuenta } from '../features/identity/api/auth';
import { LoginForm } from '../features/identity/components/LoginForm';
import { SessionView } from '../features/identity/components/SessionView';
import { Logo } from '../shared/ui/Logo';
import { Icon } from '../shared/ui/Icon';
import './styles.css';

type State = { kind: 'loading' } | { kind: 'unavailable' } | { kind: 'anonymous'; notice: string } | { kind: 'authenticated'; cuenta: Cuenta };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: 'loading' });
    auth.me(controller.signal).then(cuenta => {
      if (!controller.signal.aborted) setState(cuenta ? { kind: 'authenticated', cuenta } : { kind: 'anonymous', notice: '' });
    }).catch(() => { if (!controller.signal.aborted) setState({ kind: 'unavailable' }); });
    return () => controller.abort();
  }, [retry]);
  const refresh = useCallback((cuenta: Cuenta) => setState({ kind: 'authenticated', cuenta }), []);
  const exit = useCallback((notice: string) => setState({ kind: 'anonymous', notice }), []);

  if (state.kind === 'authenticated') return <SessionView cuenta={state.cuenta} onExit={exit} onRefresh={refresh} />;

  return <div className="app-shell">
    <header className="site-header"><a className="brand" href="/"><span className="brand-mark"><Logo decorative /></span><span>Centro de Salud<small>Sistema Administrativo</small></span></a><span className="header-caption">Portal del personal</span></header>
    <main id="main-content" className="main-layout">
      <aside className="welcome-panel" aria-label="Presentación del sistema">
        <h2>Operación clara para cuidar mejor.</h2>
        <p>Una plataforma interna para coordinar admisión, agenda y gestión administrativa del centro.</p>
        <div className="illustration" aria-hidden="true">
          <div className="brand-orbit" />
          <Logo decorative className="illustration-logo" />
          <svg className="journey-line" viewBox="0 0 510 304" fill="none" preserveAspectRatio="none" focusable="false">
            <path d="M80 202C160 202 175 252 255 252S350 202 430 202" />
            <path d="m168 220 3 9-9-1m183-1 9-1-3 9" />
          </svg>
          <div className="journey-card journey-admission"><span className="journey-icon"><Icon name="patient" /></span><strong>Admisión</strong><span className="journey-card-lines" /></div>
          <div className="journey-card journey-care"><span className="journey-icon"><Icon name="professional" /></span><strong>Atención</strong><span className="journey-card-lines" /></div>
          <div className="journey-card journey-billing"><span className="journey-icon"><Icon name="wallet" /></span><strong>Caja</strong><span className="journey-card-lines" /></div>
        </div>
        <p className="panel-footnote">Hecho para equipos de recepción, caja, administración y profesionales.</p>
      </aside>
      <div className="form-panel">
        {state.kind === 'loading' && <section className="access-card"><h1>Comprobando sesión</h1><p className="info" role="status">Un momento, por favor…</p></section>}
        {state.kind === 'unavailable' && <section className="access-card"><h1>No pudimos conectar</h1><p className="error" role="alert">Comprueba tu conexión e inténtalo nuevamente.</p><button className="primary-button" onClick={() => setRetry(value => value + 1)}>Volver a intentar</button></section>}
        {state.kind === 'anonymous' && <LoginForm notice={state.notice} onLogin={cuenta => setState({ kind: 'authenticated', cuenta })} />}
      </div>
    </main>
    <footer>Privacidad y acceso · Sesión protegida</footer>
  </div>;
}

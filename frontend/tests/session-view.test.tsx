import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import axe from 'axe-core';
import { SessionView } from '../src/features/identity/components/SessionView';
import type { Cuenta, Permiso, Rol } from '../src/features/identity/api/auth';

// La actividad de sesión se prueba en login.test.tsx; aquí no debe haber red.
vi.mock('../src/features/identity/hooks/useSessionActivity', () => ({ useSessionActivity: vi.fn() }));

const props = { onRefresh: vi.fn(), onExit: vi.fn() };
const cuenta: Cuenta = { id: 'prueba', identificador: 'equipo', activa: true, roles: ['REC'], permisos: ['PACIENTES_GESTIONAR', 'CITAS_CONSULTAR'] };
const navigation = () => screen.getByRole('navigation', { name: 'Navegación principal' });
const proceso = () => within(screen.getByRole('region', { name: 'El recorrido del paciente' })).getAllByRole('listitem');

afterEach(() => vi.useRealTimers());

describe('Estructura e Inicio por rol', () => {
  it('agrupa los accesos permitidos, conserva sus nombres y omite grupos vacíos', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<SessionView cuenta={cuenta} {...props} />);
    const nav = within(navigation());
    expect(nav.getAllByRole('group').map(group => group.getAttribute('aria-labelledby'))).toEqual(['nav-admision', 'nav-atencion']);
    expect(nav.getAllByRole('button').map(button => button.textContent)).toEqual(['Inicio', 'Registrar paciente', 'Buscar pacientes', 'Agenda y citas']);
    expect(nav.queryByRole('group', { name: 'Caja' })).not.toBeInTheDocument();
    expect(nav.queryByRole('group', { name: 'Administración' })).not.toBeInTheDocument();
    expect(nav.getByRole('button', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
    expect(within(screen.getByRole('region', { name: 'Tu trabajo' })).getAllByRole('button')).toHaveLength(3);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('respeta el orden completo del menú y cada permiso individual', () => {
    const permisos: Permiso[] = ['PACIENTES_GESTIONAR', 'CITAS_CONSULTAR', 'CAJA_CONSULTAR', 'SERVICIOS_GESTIONAR', 'CONSULTORIOS_GESTIONAR', 'PROFESIONALES_GESTIONAR', 'DISPONIBILIDAD_GESTIONAR', 'ROLES_GESTIONAR'];
    const { rerender } = render(<SessionView cuenta={{ ...cuenta, permisos }} {...props} />);
    expect(within(navigation()).getAllByRole('button').map(button => button.textContent)).toEqual(['Inicio', 'Registrar paciente', 'Buscar pacientes', 'Agenda y citas', 'Caja y cobros', 'Gestionar servicios', 'Gestionar consultorios', 'Gestionar profesionales', 'Gestionar disponibilidad', 'Usuarios y roles']);
    rerender(<SessionView cuenta={{ ...cuenta, permisos: ['SERVICIOS_GESTIONAR'] }} {...props} />);
    expect(within(navigation()).getAllByRole('button').map(button => button.textContent)).toEqual(['Inicio', 'Gestionar servicios']);
    expect(within(screen.getByRole('region', { name: 'Tu trabajo' })).getAllByRole('button')).toHaveLength(1);
  });

  it('las tarjetas navegan como el menú y vuelve al saludo con foco; la revocación retira ambos accesos', () => {
    const { rerender } = render(<SessionView cuenta={cuenta} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ir a Registrar paciente/ }));
    expect(screen.getByRole('form', { name: 'Registrar paciente' })).toBeVisible();
    expect(within(navigation()).getByRole('button', { name: 'Registrar paciente' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('Ubicación actual')).toHaveTextContent('Inicio / Registrar paciente');
    fireEvent.click(within(navigation()).getByRole('button', { name: 'Inicio' }));
    expect(screen.getByRole('heading', { name: 'Hola, equipo' })).toHaveFocus();
    rerender(<SessionView cuenta={{ ...cuenta, roles: [], permisos: [] }} {...props} />);
    expect(screen.queryByRole('button', { name: /Registrar paciente/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Tu cuenta todavía no tiene roles asignados/)).toBeVisible();
    expect(screen.getByText(/No tienes secciones disponibles/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveAttribute('href', '#main-content');
    expect(screen.getByText(/Cierra tu sesión cuando termines/)).toBeVisible();
  });

  it.each<{ roles: Rol[]; permisos: Permiso[]; estados: string[] }>([
    { roles: ['REC'], permisos: ['PACIENTES_GESTIONAR', 'CITAS_CONSULTAR'], estados: ['Tu rol participa', 'Tu rol participa', 'Otro rol', 'Otro rol'] },
    { roles: ['PRO'], permisos: ['CITAS_CONSULTAR'], estados: ['Otro rol', 'Otro rol', 'Tu rol participa', 'Otro rol'] },
    { roles: ['CAJ'], permisos: ['CAJA_CONSULTAR'], estados: ['Otro rol', 'Otro rol', 'Otro rol', 'Tu rol participa'] },
    { roles: ['ADM'], permisos: ['CITAS_CONSULTAR', 'CAJA_CONSULTAR'], estados: ['Supervisa', 'Supervisa', 'Supervisa', 'Supervisa'] },
    { roles: ['ADM'], permisos: ['CITAS_CONSULTAR'], estados: ['Supervisa', 'Supervisa', 'Supervisa', 'Otro rol'] },
    { roles: ['ADM'], permisos: ['CAJA_CONSULTAR'], estados: ['Otro rol', 'Otro rol', 'Otro rol', 'Supervisa'] },
    { roles: ['ADM'], permisos: [], estados: ['Otro rol', 'Otro rol', 'Otro rol', 'Otro rol'] },
    { roles: ['ADM', 'REC'], permisos: ['PACIENTES_GESTIONAR', 'CITAS_CONSULTAR', 'CAJA_CONSULTAR'], estados: ['Tu rol participa', 'Tu rol participa', 'Supervisa', 'Supervisa'] },
    { roles: ['ADM', 'PRO', 'CAJ'], permisos: ['CITAS_CONSULTAR', 'CAJA_CONSULTAR'], estados: ['Supervisa', 'Supervisa', 'Tu rol participa', 'Tu rol participa'] },
    { roles: ['REC', 'PRO', 'CAJ'], permisos: ['PACIENTES_GESTIONAR', 'CITAS_CONSULTAR', 'CAJA_CONSULTAR'], estados: ['Tu rol participa', 'Tu rol participa', 'Tu rol participa', 'Tu rol participa'] },
    { roles: ['REC', 'PRO', 'CAJ'], permisos: [], estados: ['Otro rol', 'Otro rol', 'Otro rol', 'Otro rol'] },
  ])('distingue operación, supervisión y otro rol para $roles / $permisos', ({ roles, permisos, estados }) => {
    render(<SessionView cuenta={{ ...cuenta, roles, permisos }} {...props} />);
    expect(proceso()).toHaveLength(4);
    proceso().forEach((paso, index) => {
      expect(within(paso).getByText(estados[index])).toBeVisible();
      expect(within(paso).queryAllByText(/^(Tu rol participa|Supervisa|Otro rol)$/)).toHaveLength(1);
    });
  });

  it('actualiza la supervisión al retirar permisos sin conservar estados anteriores', () => {
    const admin: Cuenta = { ...cuenta, roles: ['ADM'], permisos: ['CITAS_CONSULTAR', 'CAJA_CONSULTAR'] };
    const { rerender } = render(<SessionView cuenta={admin} {...props} />);
    expect(screen.getAllByText('Supervisa')).toHaveLength(4);
    rerender(<SessionView cuenta={{ ...admin, permisos: ['CAJA_CONSULTAR'] }} {...props} />);
    expect(screen.getAllByText('Supervisa')).toHaveLength(1);
    expect(screen.getAllByText('Otro rol')).toHaveLength(3);
    expect(within(proceso()[3]).getByText('Supervisa')).toBeVisible();
  });

  it('adapta el contexto de bienvenida a los roles actuales sin cambiar los accesos', () => {
    const { rerender } = render(<SessionView cuenta={cuenta} {...props} />);
    const inicio = within(screen.getByRole('region', { name: 'Hola, equipo' }));
    expect(inicio.getByText('Admisión y coordinación de citas')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Centro de SaludSistema administrativo' })).toBeVisible();
    expect(inicio.queryByRole('img')).not.toBeInTheDocument();
    rerender(<SessionView cuenta={{ ...cuenta, roles: ['ADM', 'CAJ', 'PRO'] }} {...props} />);
    expect(inicio.getByText('Organización y supervisión del centro · Gestión de caja y cobros · Agenda y atención profesional')).toBeVisible();
    expect(inicio.getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Hola, equipo' })).toHaveAttribute('id', 'session-title');
    expect(screen.getByRole('heading', { name: 'Hola, equipo' })).toHaveFocus();
  });

  it('presenta la fecha de Lima en español y la renueva al cambiar de día', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T04:59:30Z'));
    render(<SessionView cuenta={{ ...cuenta, roles: ['REC', 'CAJ', 'ADM', 'PRO'] }} {...props} />);
    expect(screen.getByText('sábado, 5 de diciembre de 2026')).toBeVisible();
    const roles = within(screen.getByRole('list', { name: 'Roles de la cuenta' }));
    expect(roles.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Recepción / admisión', 'Caja', 'Administrador del centro', 'Profesional de salud']);
    expect(screen.getByRole('img', { name: 'Cuenta: equipo' })).toBeVisible();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('domingo, 6 de diciembre de 2026')).toBeVisible();
  });

  it('no presenta infracciones Axe en Inicio (contraste requiere navegador)', async () => {
    const { container } = render(<SessionView cuenta={cuenta} {...props} />);
    expect((await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
  });
});

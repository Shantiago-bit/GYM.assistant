// Accesibilidad de todo /admin. Las páginas de secciones se revisan con axe en (panel)/paginas.test.tsx; aquí van
// las que faltan (el Resumen, la verificación en dos pasos y el marco del panel: menú, barra superior y <main>) y
// un inventario que obliga a revisar con axe cualquier página nueva de /admin.
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hoyBogota } from '@/lib/reglas/fechas';
import { revisarBasico, revisarConAxe } from '@/test/accesibilidad';

const mocks = vi.hoisted(() => ({
  admin: { id: '00000000-0000-4000-8000-0000000000aa', email: 'admin@example.com', aal: 'aal2', rol: 'admin' as 'admin' | 'lectura' },
  obtenerEstadisticasResumen: vi.fn(),
  obtenerMetaActivasMes: vi.fn(),
  obtenerPerfil: vi.fn(),
  obtenerContadoresMenu: vi.fn(),
  listFactors: vi.fn(),
  redirigir: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin',
  redirect: (ruta: string) => {
    mocks.redirigir(ruta);
    throw new Error('NEXT_REDIRECT');
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/auth/admin', () => ({
  exigirAdminDePagina: async () => mocks.admin,
  puedeActuar: (admin: { rol: string }) => admin.rol === 'admin',
}));
vi.mock('@/lib/dataService', () => ({
  obtenerEstadisticasResumen: mocks.obtenerEstadisticasResumen,
  obtenerMetaActivasMes: mocks.obtenerMetaActivasMes,
  obtenerPerfil: mocks.obtenerPerfil,
  obtenerContadoresMenu: mocks.obtenerContadoresMenu,
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signOut: vi.fn(), mfa: { listFactors: mocks.listFactors, unenroll: vi.fn(), enroll: vi.fn(), challengeAndVerify: vi.fn() } } },
}));

import PanelLayout from './(panel)/layout';
import ResumenAdminPage from './(panel)/page';
import SeguridadAdminPage from './seguridad/page';

async function sinProblemas(contenedor: HTMLElement) {
  expect(revisarBasico(contenedor)).toEqual([]);
  expect(await revisarConAxe(contenedor)).toEqual([]);
}

afterEach(cleanup);

beforeEach(() => {
  mocks.admin.aal = 'aal2';
  mocks.admin.rol = 'admin';
  mocks.redirigir.mockReset();
  mocks.obtenerEstadisticasResumen.mockResolvedValue({
    meses: [{ mes: hoyBogota().slice(0, 7), registros: 4, activas: 20, sesiones: 50, series: 150, mensajes: 9 }],
    totalCuentas: 40,
    activasHoy: 3,
    activasPeriodo: { 3: 25, 6: 30, 12: 35 },
    pendientes: { correosConError24h: 2, tutoresPorVencer48h: 1, sinConfirmarMas48h: 0 },
  });
  mocks.obtenerMetaActivasMes.mockResolvedValue(50);
  mocks.obtenerPerfil.mockResolvedValue({ nombre: 'Persona de prueba', apodo: 'Santi' });
  mocks.obtenerContadoresMenu.mockResolvedValue({ personasPendientes: 3, correosConError24h: 2, activasMes: 20, totalCuentas: 40 });
  mocks.listFactors.mockResolvedValue({ data: { totp: [{ id: 'factor-1' }], all: [] }, error: null });
});

describe('axe en el resto de /admin', () => {
  it('Resumen (/admin) dentro del marco del panel: menú, barra superior y un solo <main>', async () => {
    const { container } = render(await PanelLayout({ children: await ResumenAdminPage() }));
    await sinProblemas(container);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Santi/);
    const [menu] = screen.getAllByRole('navigation', { name: 'Panel de administración' });
    expect(within(menu!).getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu!).getByRole('link', { name: 'Sistema' })).toHaveAttribute('href', '/admin/sistema');
  });

  it('Resumen con rol de solo lectura', async () => {
    mocks.admin.rol = 'lectura';
    const { container } = render(await PanelLayout({ children: await ResumenAdminPage() }));
    await sinProblemas(container);
  });

  it('verificación en dos pasos (/admin/seguridad), con el campo del código', async () => {
    mocks.admin.aal = 'aal1';
    const { container } = render(await SeguridadAdminPage());
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
    await sinProblemas(container);
    expect(screen.getByRole('heading', { level: 1, name: 'Verificación en dos pasos' })).toBeInTheDocument();
  });

  it('/admin/seguridad con la sesión ya verificada lleva al panel', async () => {
    await expect(SeguridadAdminPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.redirigir).toHaveBeenCalledWith('/admin');
  });
});

describe('inventario de páginas de /admin', () => {
  it('cada page.tsx de /admin se revisa con axe aquí o en (panel)/paginas.test.tsx', () => {
    const raiz = path.join(process.cwd(), 'src', 'app', 'admin');
    const paginas: string[] = [];
    const recorrer = (carpeta: string) => {
      for (const entrada of fs.readdirSync(carpeta, { withFileTypes: true })) {
        const ruta = path.join(carpeta, entrada.name);
        if (entrada.isDirectory()) recorrer(ruta);
        else if (entrada.name === 'page.tsx') paginas.push(path.relative(raiz, ruta).split(path.sep).join('/'));
      }
    };
    recorrer(raiz);

    const esta = fs.readFileSync(path.join(raiz, 'accesibilidad.test.tsx'), 'utf8');
    const deSecciones = fs.readFileSync(path.join(raiz, '(panel)', 'paginas.test.tsx'), 'utf8');
    const revisadas = new Set([
      ...[...esta.matchAll(/from '\.\/(.+?)'/g)].map((m) => `${m[1]}.tsx`),
      ...[...deSecciones.matchAll(/from '\.\/(.+?\/page)'/g)].map((m) => `(panel)/${m[1]}.tsx`),
    ]);
    expect(paginas.length).toBeGreaterThanOrEqual(11);
    for (const pagina of paginas) expect(revisadas.has(pagina), pagina).toBe(true);
  });
});

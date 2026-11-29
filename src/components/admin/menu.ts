// Opciones del menú del panel, agrupadas. Cada opción es una página que existe en src/app/admin/(panel) (lo
// comprueba Admin.test.tsx). `contador` muestra una insignia con una cifra de obtenerContadoresMenu cuando es mayor
// que 0.
import type { ContadoresMenu } from '@/lib/datos/admin';

export interface OpcionMenu {
  texto: string;
  href: string;
  contador?: { clave: keyof Pick<ContadoresMenu, 'personasPendientes' | 'correosConError24h'>; descripcion: string };
}

export interface SeccionMenu {
  titulo: string;
  opciones: OpcionMenu[];
}

export const SECCIONES_MENU: SeccionMenu[] = [
  {
    titulo: 'Plataforma',
    opciones: [
      { texto: 'Resumen', href: '/admin' },
      {
        texto: 'Personas',
        href: '/admin/personas',
        contador: { clave: 'personasPendientes', descripcion: 'cuentas pendientes (sin confirmar o esperando al tutor)' },
      },
      { texto: 'Entrenamiento', href: '/admin/entrenamiento' },
    ],
  },
  {
    titulo: 'Crecimiento',
    opciones: [
      { texto: 'Analítica', href: '/admin/analitica' },
      { texto: 'CHRONO', href: '/admin/chrono' },
      { texto: 'Metas', href: '/admin/metas' },
    ],
  },
  {
    titulo: 'Operación',
    opciones: [
      {
        texto: 'Correos',
        href: '/admin/correos',
        contador: { clave: 'correosConError24h', descripcion: 'correos con error en las últimas 24 horas' },
      },
      { texto: 'Auditoría', href: '/admin/auditoria' },
      { texto: 'Sistema', href: '/admin/sistema' },
    ],
  },
];

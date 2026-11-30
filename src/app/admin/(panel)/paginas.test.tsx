import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { construirCohortes, construirEmbudo, conversion, retencionPromedio } from '@/lib/reglas/analiticaAdmin';
import { completarDiasChrono, completarMesesChrono, resumirChrono } from '@/lib/reglas/chronoAdmin';
import { agruparCorreos, completarDias } from '@/lib/reglas/correosAdmin';
import { completarDiasSemana, completarHoras, repartirEjercicios } from '@/lib/reglas/entrenamientoAdmin';
import { hoyBogota } from '@/lib/reglas/fechas';
import {
  compararMigraciones,
  evaluarEntorno,
  evaluarTarea,
  ordenarTamanos,
  TAREAS_PROGRAMADAS,
  type EjecucionTarea,
} from '@/lib/reglas/sistemaAdmin';
import { revisarBasico, revisarConAxe } from '@/test/accesibilidad';

const mocks = vi.hoisted(() => ({
  admin: { id: '00000000-0000-4000-8000-0000000000aa', email: 'admin@example.com', aal: 'aal2', rol: 'admin' as 'admin' | 'lectura' },
  listarPersonas: vi.fn(),
  obtenerDetallePersona: vi.fn(),
  registrarAuditoria: vi.fn(),
  listarAuditoria: vi.fn(),
  administradoresDeAuditoria: vi.fn(),
  obtenerMetaDetallada: vi.fn(),
  obtenerEstadisticasResumen: vi.fn(),
  historialMeta: vi.fn(),
  estadisticasCorreos: vi.fn(),
  listarCorreos: vi.fn(),
  obtenerContadoresMenu: vi.fn(),
  estadisticasEntrenamiento: vi.fn(),
  estadisticasAnalitica: vi.fn(),
  estadisticasChrono: vi.fn(),
  estadoSistema: vi.fn(),
  refrescar: vi.fn(),
  limiteChat: 40,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: mocks.refrescar, replace: vi.fn() }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/auth/admin', () => ({
  exigirAdminDePagina: async () => mocks.admin,
  puedeActuar: (admin: { rol: string }) => admin.rol === 'admin',
}));
vi.mock('@/lib/dataService', () => ({
  listarPersonas: mocks.listarPersonas,
  obtenerDetallePersona: mocks.obtenerDetallePersona,
  registrarAuditoria: mocks.registrarAuditoria,
  listarAuditoria: mocks.listarAuditoria,
  administradoresDeAuditoria: mocks.administradoresDeAuditoria,
  obtenerMetaDetallada: mocks.obtenerMetaDetallada,
  obtenerEstadisticasResumen: mocks.obtenerEstadisticasResumen,
  historialMeta: mocks.historialMeta,
  estadisticasCorreos: mocks.estadisticasCorreos,
  listarCorreos: mocks.listarCorreos,
  obtenerContadoresMenu: mocks.obtenerContadoresMenu,
  estadisticasEntrenamiento: mocks.estadisticasEntrenamiento,
  estadisticasAnalitica: mocks.estadisticasAnalitica,
  estadisticasChrono: mocks.estadisticasChrono,
  estadoSistema: mocks.estadoSistema,
}));
vi.mock('@/lib/chat/limite', () => ({ limiteDiarioChat: () => mocks.limiteChat }));

import AnaliticaAdminPage from './analitica/page';
import AuditoriaAdminPage from './auditoria/page';
import ChronoAdminPage from './chrono/page';
import CorreosAdminPage from './correos/page';
import EntrenamientoAdminPage from './entrenamiento/page';
import MetasAdminPage from './metas/page';
import DetallePersonaPage from './personas/[id]/page';
import PersonasAdminPage from './personas/page';
import SistemaAdminPage from './sistema/page';

const PERSONA = '00000000-0000-4000-8000-0000000000bb';

const DETALLE = {
  id: PERSONA,
  correo: 'menor@example.com',
  apodo: 'Pecas',
  nombre: 'Persona de prueba',
  fechaNacimiento: '2011-03-10',
  genero: 'otro',
  registro: '2026-11-01 14:00:00+00',
  confirmada: null,
  estado: 'menor_pendiente',
  esAdmin: false,
  modoAvanzado: false,
  nivelAnimacion: 'suaves',
  autorizacion: 'pendiente',
  solicitudTutor: { creada: '2026-11-01 14:00:00+00', vence: '2026-11-08 14:00:00+00', respondida: null, decision: null },
  dias: [1, 3, 5],
  fechasSesiones: ['2026-11-17', '2026-11-19', '2026-11-23'],
  racha: { actual: 2, mejor: 3 },
  records: 1,
  ejerciciosActivos: 3,
  ejerciciosArchivados: 1,
  correos: [{ tipo: 'autorizacion_tutor', resultado: 'enviado', fecha: '2026-11-01 14:00:01+00' }],
  auditoria: [{ accion: 'ver_usuario', fecha: '2026-11-20 15:00:00+00', admin: 'Santi', detalle: { origen: 'panel' } }],
};

async function sinProblemas(contenedor: HTMLElement) {
  expect(revisarBasico(contenedor)).toEqual([]);
  expect(await revisarConAxe(contenedor)).toEqual([]);
}

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.rol = 'admin';
  mocks.listarPersonas.mockResolvedValue({
    total: 26,
    filas: [
      {
        id: PERSONA,
        correoMascara: 'm•••r@example.com',
        apodo: 'Pecas',
        registro: '2026-11-01',
        estado: 'menor_pendiente',
        ultimaActividad: '2026-11-23',
        ejercicios: 3,
        sesiones: 3,
        racha: 2,
        modoAvanzado: false,
        esAdmin: false,
      },
    ],
  });
  mocks.obtenerDetallePersona.mockResolvedValue(DETALLE);
  mocks.listarAuditoria.mockResolvedValue({
    total: 1,
    filas: [{ id: '1', fecha: '2026-11-20 15:00:00+00', admin: 'Santi', accion: 'suspender', objetivoId: PERSONA, objetivoMascara: 'm•••r@example.com', detalle: {} }],
  });
  mocks.administradoresDeAuditoria.mockResolvedValue([{ id: mocks.admin.id, nombre: 'Santi' }]);
  mocks.obtenerMetaDetallada.mockResolvedValue({ valor: 80, guardada: true, actualizadoEn: '2026-11-20 15:00:00+00', actualizadoPor: 'Santi' });
  mocks.obtenerEstadisticasResumen.mockResolvedValue({
    meses: [{ mes: hoyBogota().slice(0, 7), registros: 4, activas: 20, sesiones: 50, series: 150, mensajes: 9 }],
    totalCuentas: 40,
    activasHoy: 3,
    activasPeriodo: { 3: 25, 6: 30, 12: 35 },
    pendientes: { correosConError24h: 0, tutoresPorVencer48h: 0, sinConfirmarMas48h: 0 },
  });
  mocks.historialMeta.mockResolvedValue([
    { fecha: '2026-11-20 15:00:00+00', admin: 'Santi', anterior: 50, nuevo: 80 },
    { fecha: '2026-11-01 13:00:00+00', admin: null, anterior: 40, nuevo: 50 },
  ]);
});

describe('/admin/personas', () => {
  it('tabla con correos enmascarados, orden accesible, paginación y CSV con los filtros', async () => {
    const { container } = render(await PersonasAdminPage({ searchParams: Promise.resolve({ estado: 'menor_pendiente', orden: 'sesiones' }) }));
    await sinProblemas(container);
    const tabla = screen.getByRole('table');
    expect(within(tabla).getByRole('link', { name: 'm•••r@example.com' })).toHaveAttribute('href', `/admin/personas/${PERSONA}`);
    expect(tabla).not.toHaveTextContent('menor@example.com');
    expect(within(tabla).getByRole('columnheader', { name: /Sesiones/ })).toHaveAttribute('aria-sort', 'descending');
    expect(within(tabla).getByRole('link', { name: /Sesiones/ })).toHaveAttribute('href', '/admin/personas?estado=menor_pendiente&orden=sesiones&dir=asc');
    expect(screen.getByRole('link', { name: 'Siguiente' })).toHaveAttribute('href', '/admin/personas?estado=menor_pendiente&orden=sesiones&pagina=2');
    expect(screen.getByRole('link', { name: /Exportar CSV/ })).toHaveAttribute('href', '/api/admin/personas/csv?estado=menor_pendiente&orden=sesiones');
  });
});

describe('/admin/personas/[id]', () => {
  it('detalle con aviso de menor, edad (no la fecha), acciones y registro en la auditoría', async () => {
    const { container } = render(await DetallePersonaPage({ params: Promise.resolve({ id: PERSONA }) }));
    await sinProblemas(container);
    expect(screen.getByRole('note')).toHaveTextContent('Cuenta de menor de edad: accede solo si es necesario para soporte.');
    expect(container).toHaveTextContent('menor@example.com');
    expect(container).not.toHaveTextContent('2011');
    expect(screen.getByText('Edad').nextElementSibling).toHaveTextContent(/^\d+ años$/);
    expect(screen.getByRole('button', { name: 'Reenviar al tutor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeInTheDocument();
    expect(mocks.registrarAuditoria).toHaveBeenCalledWith({ adminId: mocks.admin.id, accion: 'ver_usuario', objetivoUsuarioId: PERSONA, detalle: { origen: 'panel' } });
  });

  it('con el rol de solo lectura no hay acciones', async () => {
    mocks.admin.rol = 'lectura';
    render(await DetallePersonaPage({ params: Promise.resolve({ id: PERSONA }) }));
    expect(screen.queryByRole('button', { name: 'Suspender' })).not.toBeInTheDocument();
    expect(screen.getByText(/solo lectura/)).toBeInTheDocument();
  });

  it('sobre otra cuenta de administración tampoco', async () => {
    mocks.obtenerDetallePersona.mockResolvedValue({ ...DETALLE, esAdmin: true, estado: 'confirmada', fechaNacimiento: '1990-01-01' });
    render(await DetallePersonaPage({ params: Promise.resolve({ id: PERSONA }) }));
    expect(screen.queryByRole('button', { name: 'Suspender' })).not.toBeInTheDocument();
    expect(screen.getByText(/solo se gestionan con los scripts/)).toBeInTheDocument();
  });

  it('id inválido o inexistente: 404 y sin auditoría', async () => {
    await expect(DetallePersonaPage({ params: Promise.resolve({ id: 'x' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    mocks.obtenerDetallePersona.mockResolvedValue(null);
    await expect(DetallePersonaPage({ params: Promise.resolve({ id: PERSONA }) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.registrarAuditoria).not.toHaveBeenCalled();
  });
});

describe('/admin/auditoria', () => {
  it('solo lectura: tabla con la acción en palabras y la cuenta enmascarada, sin botones de editar ni borrar', async () => {
    const { container } = render(await AuditoriaAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    const tabla = screen.getByRole('table');
    expect(tabla).toHaveTextContent('Suspendió una cuenta');
    expect(within(tabla).getByRole('link', { name: 'm•••r@example.com' })).toHaveAttribute('href', `/admin/personas/${PERSONA}`);
    expect(screen.queryByRole('button', { name: /editar|borrar|eliminar/i })).not.toBeInTheDocument();
  });
});

describe('/admin/metas', () => {
  it('meta vigente con quién y cuándo, medidor del mes, formulario e historial de cambios', async () => {
    const { container } = render(await MetasAdminPage());
    await sinProblemas(container);
    expect(screen.getByRole('heading', { level: 1, name: 'Metas' })).toBeInTheDocument();
    expect(container).toHaveTextContent('80 personas activas por mes');
    expect(container).toHaveTextContent(/Última actualización: .+ \(hora de Bogotá\) por Santi/);
    // El medidor usa la meta guardada y las personas activas del mes actual.
    expect(screen.getByRole('figure', { name: /20 de 80/ })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Nueva meta/ })).toHaveValue(80);
    expect(screen.getByRole('button', { name: 'Guardar meta' })).toBeInTheDocument();

    const tabla = screen.getByRole('table', { name: /Cambios de la meta/ });
    const filas = within(tabla).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent(/Santi\s*50\s*80/);
    expect(filas[2]).toHaveTextContent('—');
  });

  it('con el rol de solo lectura se ve la meta pero no el formulario', async () => {
    mocks.admin.rol = 'lectura';
    render(await MetasAdminPage());
    expect(screen.queryByRole('button', { name: 'Guardar meta' })).not.toBeInTheDocument();
    expect(screen.getByText(/solo lectura/)).toBeInTheDocument();
  });

  it('sin meta guardada ni historial: lo dice en palabras', async () => {
    mocks.obtenerMetaDetallada.mockResolvedValue({ valor: 50, guardada: false, actualizadoEn: null, actualizadoPor: null });
    mocks.historialMeta.mockResolvedValue([]);
    const { container } = render(await MetasAdminPage());
    await sinProblemas(container);
    expect(container).toHaveTextContent('Es la meta por defecto: nadie la ha cambiado todavía.');
    expect(container).toHaveTextContent('La meta no se ha cambiado desde el panel.');
    expect(screen.queryByRole('table', { name: /Cambios de la meta/ })).not.toBeInTheDocument();
  });
});

describe('/admin/correos', () => {
  const ESTADISTICAS = {
    periodo: 30,
    resumen: agruparCorreos([
      { tipo: 'confirmacion', resultado: 'aceptado', motivo: null, total: 9 },
      { tipo: 'confirmacion', resultado: 'error', motivo: null, total: 3 },
      { tipo: 'reenvio_confirmacion', resultado: 'omitido', motivo: 'reenvio_reciente', total: 2 },
    ]),
    dias: completarDias([{ dia: '2026-11-27', aceptados: 9, fallidos: 3, omitidos: 2 }], '2026-11-28', 30),
    duracionPorProveedor: [{ proveedor: 'gmail', envios: 12, mediaMs: 840 }],
  };
  const FILAS_CORREOS = [
    {
      id: 'c1',
      fecha: '2026-11-27 15:00:00+00',
      tipo: 'confirmacion',
      destinatarioMascara: 'm•••r@example.com',
      usuarioId: PERSONA,
      resultado: 'error',
      motivo: null,
      proveedor: 'gmail',
      error: 'Timeout al conectar con el servidor',
      duracionMs: 1200,
    },
    {
      id: 'c2',
      fecha: '2026-11-27 14:00:00+00',
      tipo: 'reenvio_confirmacion',
      destinatarioMascara: 'b•••s@example.com',
      usuarioId: null,
      resultado: 'omitido',
      motivo: 'reenvio_reciente',
      proveedor: null,
      error: null,
      duracionMs: null,
    },
  ];

  beforeEach(() => {
    mocks.estadisticasCorreos.mockResolvedValue(ESTADISTICAS);
    mocks.listarCorreos.mockResolvedValue({ total: 30, filas: FILAS_CORREOS });
    mocks.obtenerContadoresMenu.mockResolvedValue({ personasPendientes: 0, correosConError24h: 3, activasMes: 5, totalCuentas: 9 });
  });

  it('tarjetas, gráfico con tabla alternativa, tabla enmascarada con enlace a la persona y paginación con los filtros', async () => {
    const { container } = render(await CorreosAdminPage({ searchParams: Promise.resolve({ periodo: '30', resultado: 'error' }) }));
    await sinProblemas(container);
    expect(mocks.estadisticasCorreos).toHaveBeenCalledWith(hoyBogota(), 30);
    expect(mocks.listarCorreos).toHaveBeenCalledWith(expect.objectContaining({ periodo: 30, resultado: 'error', pagina: 1 }));

    const tarjeta = (titulo: string) => screen.getByRole('heading', { level: 3, name: titulo }).closest('article')!;
    expect(tarjeta('Enviados')).toHaveTextContent('12');
    expect(tarjeta('Tasa de entrega')).toHaveTextContent('75 %');
    expect(tarjeta('Errores en 24 h')).toHaveTextContent('3');
    expect(tarjeta('No se enviaron')).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: 'Últimos 30 días' })).toHaveAttribute('aria-current', 'page');

    const figura = screen.getByRole('figure', { name: /Correos enviados por día/ });
    expect(within(figura).getByRole('img', { name: /Correos enviados por día/ })).toBeInTheDocument();
    expect(within(figura).getAllByRole('row', { hidden: true })).toHaveLength(31);
    expect(screen.getByRole('table', { name: 'Correos por día y resultado', hidden: true })).toHaveTextContent('Rechazados o con error');

    const tabla = screen.getByRole('table', { name: /Correos, del más reciente/ });
    expect(within(tabla).getByRole('link', { name: 'm•••r@example.com' })).toHaveAttribute('href', `/admin/personas/${PERSONA}`);
    // Sin cuenta asociada: la máscara sin enlace.
    expect(within(tabla).queryByRole('link', { name: 'b•••s@example.com' })).not.toBeInTheDocument();
    expect(tabla).toHaveTextContent('b•••s@example.com');
    expect(tabla).toHaveTextContent('Confirmación de cuenta');
    expect(tabla).toHaveTextContent('Timeout al conectar con el servidor');
    expect(tabla).toHaveTextContent('Se envió uno hace menos de un minuto');
    expect(tabla).not.toHaveTextContent('menor@example.com');

    expect(screen.getByRole('link', { name: 'Siguiente' })).toHaveAttribute('href', '/admin/correos?periodo=30&resultado=error&pagina=2');
    expect(screen.getByRole('link', { name: 'Quitar filtros' })).toHaveAttribute('href', '/admin/correos?periodo=30');
    expect(screen.getByRole('combobox', { name: 'Resultado' })).toHaveValue('error');
  });

  it('con rol admin está el botón del correo de prueba; con lectura, no', async () => {
    render(await CorreosAdminPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('button', { name: 'Enviar correo de prueba' })).toBeInTheDocument();
    cleanup();
    mocks.admin.rol = 'lectura';
    render(await CorreosAdminPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole('button', { name: 'Enviar correo de prueba' })).not.toBeInTheDocument();
  });

  it('sin correos: lo dice en palabras y la tasa es "Sin envíos"', async () => {
    mocks.estadisticasCorreos.mockResolvedValue({ ...ESTADISTICAS, resumen: agruparCorreos([]), duracionPorProveedor: [] });
    mocks.listarCorreos.mockResolvedValue({ total: 0, filas: [] });
    const { container } = render(await CorreosAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    expect(container).toHaveTextContent('Sin envíos');
    expect(container).toHaveTextContent('No hay correos con estos filtros.');
    expect(container).toHaveTextContent('No hay correos en este periodo.');
    expect(screen.queryByRole('link', { name: 'Siguiente' })).not.toBeInTheDocument();
  });
});

describe('/admin/entrenamiento', () => {
  const ESTADISTICAS = {
    periodo: 90,
    populares: [
      { nombre: 'press de banca', cuentas: 5, sesiones: 40 },
      { nombre: 'sentadilla bulgara', cuentas: 3, sesiones: 12 },
    ],
    reparto: repartirEjercicios([
      { tipo: 'peso', archivado: false, ejercicios: 6 },
      { tipo: 'peso', archivado: true, ejercicios: 2 },
      { tipo: 'calistenia', archivado: false, ejercicios: 2 },
    ]),
    porDiaSemana: completarDiasSemana([{ dia: 1, sesiones: 9 }, { dia: 4, sesiones: 3 }]),
    porHora: completarHoras([{ hora: 18, sesiones: 7 }, { hora: 7, sesiones: 5 }]),
    sesiones: 12,
    series: 40,
    promedioSeries: 3.3,
  };

  beforeEach(() => {
    mocks.estadisticasEntrenamiento.mockResolvedValue(ESTADISTICAS);
  });

  it('tarjetas, ranking con la nota del umbral y gráficos con su tabla alternativa', async () => {
    const { container } = render(await EntrenamientoAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    expect(mocks.estadisticasEntrenamiento).toHaveBeenCalledWith(hoyBogota(), 90);
    expect(screen.getByRole('link', { name: 'Últimos 90 días' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Último año' })).toHaveAttribute('href', '/admin/entrenamiento?periodo=365');

    const tarjeta = (titulo: string) => screen.getByRole('heading', { level: 3, name: titulo }).closest('article')!;
    expect(tarjeta('Sesiones registradas')).toHaveTextContent('12');
    expect(tarjeta('Series por sesión')).toHaveTextContent('3,3');
    expect(tarjeta('Ejercicios activos')).toHaveTextContent(/8.*2 archivados · 10 en total/);
    expect(tarjeta('Día con más sesiones')).toHaveTextContent('Lunes');

    expect(screen.getByText(/Solo se muestran ejercicios que usan al menos 3 cuentas/)).toBeInTheDocument();
    const ranking = screen.getByRole('table', { name: /Ejercicios más usados/ });
    expect(ranking).toHaveAccessibleDescription(/al menos 3 cuentas/);
    const filas = within(ranking).getAllByRole('row');
    expect(filas).toHaveLength(3);
    expect(filas[1]).toHaveTextContent(/1\s*Press de banca\s*5\s*40/);

    for (const nombre of ['Sesiones por día de la semana', 'Sesiones por hora de registro', 'Ejercicios por tipo']) {
      const figura = screen.getByRole('figure', { name: nombre });
      expect(within(figura).getByRole('img', { name: nombre })).toBeInTheDocument();
      expect(within(figura).getByRole('table', { name: nombre, hidden: true })).toBeInTheDocument();
    }
    expect(within(screen.getByRole('figure', { name: 'Sesiones por día de la semana' })).getAllByRole('row', { hidden: true })).toHaveLength(8);
    expect(screen.getByRole('figure', { name: 'Sesiones por día de la semana' })).toHaveAccessibleDescription('El día con más sesiones es el lunes, con 9.');
    expect(screen.getByRole('table', { name: 'Ejercicios por tipo y estado', hidden: true })).toHaveTextContent(/Peso libre o máquina\s*8\s*6\s*2\s*80 %/);
  });

  it('el periodo de la URL llega a los datos; uno inválido vuelve a 90', async () => {
    render(await EntrenamientoAdminPage({ searchParams: Promise.resolve({ periodo: '30' }) }));
    expect(mocks.estadisticasEntrenamiento).toHaveBeenCalledWith(hoyBogota(), 30);
    cleanup();
    render(await EntrenamientoAdminPage({ searchParams: Promise.resolve({ periodo: '9999' }) }));
    expect(mocks.estadisticasEntrenamiento).toHaveBeenLastCalledWith(hoyBogota(), 90);
  });

  it('sin ejercicios sobre el umbral ni sesiones: lo dice en palabras', async () => {
    mocks.estadisticasEntrenamiento.mockResolvedValue({
      ...ESTADISTICAS,
      populares: [],
      porDiaSemana: completarDiasSemana([]),
      porHora: completarHoras([]),
      sesiones: 0,
      series: 0,
      promedioSeries: 0,
    });
    const { container } = render(await EntrenamientoAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    expect(container).toHaveTextContent('Todavía ningún ejercicio lo usan 3 cuentas o más en este periodo.');
    expect(container).toHaveTextContent('Sin sesiones en el periodo');
    expect(screen.queryByRole('table', { name: /Ejercicios más usados/ })).not.toBeInTheDocument();
  });
});

describe('/admin/analitica', () => {
  // Las cohortes dependen de "hoy": el simulador las arma con la fecha que recibe, como la capa de datos.
  const conDatos = (datosEmbudo: Parameters<typeof construirEmbudo>[0], filas: Parameters<typeof construirCohortes>[0] = []) =>
    mocks.estadisticasAnalitica.mockImplementation(async (hoy: string, semanas: number) => {
      const cohortes = construirCohortes(filas, hoy, semanas);
      return {
        semanas,
        desde: cohortes[0]!.cohorte,
        embudo: construirEmbudo(datosEmbudo),
        conversion: conversion(datosEmbudo.registradas, datosEmbudo.primeraSesion),
        cohortes,
        retencionPromedio: retencionPromedio(cohortes),
      };
    });

  // La primera cohorte de 8 semanas (siete lunes antes del lunes actual): siempre tiene semanas cerradas.
  const primeraCohorte8 = () => construirCohortes([], hoyBogota(), 8)[0]!.cohorte;

  beforeEach(() => {
    conDatos(
      { registradas: 20, confirmadas: 16, conPerfil: 12, primeraSesion: 6, dosSemanas: 3 },
      [
        { cohorte: primeraCohorte8(), registradas: 10, semana: 1, activas: 6 },
        { cohorte: primeraCohorte8(), registradas: 10, semana: 2, activas: 3 },
      ],
    );
  });

  it('periodo en la URL, CSV con el periodo, tarjetas, embudo con % y mapa de calor accesible', async () => {
    const { container } = render(await AnaliticaAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    expect(mocks.estadisticasAnalitica).toHaveBeenCalledWith(hoyBogota(), 8);
    expect(screen.getByRole('link', { name: 'Últimas 8 semanas' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Últimas 12 semanas' })).toHaveAttribute('href', '/admin/analitica?semanas=12');
    expect(screen.getByRole('link', { name: 'Exportar CSV' })).toHaveAttribute('href', '/api/admin/analitica/csv?semanas=8');

    const tarjeta = (titulo: string) => screen.getByRole('heading', { level: 3, name: titulo }).closest('article')!;
    expect(tarjeta('Personas registradas')).toHaveTextContent('20');
    expect(tarjeta('Conversión')).toHaveTextContent('30 %');
    expect(tarjeta('Vuelven a la semana siguiente')).toHaveTextContent('60 %');
    expect(tarjeta('Entrenaron 2 semanas o más')).toHaveTextContent(/3.*15 % de las registradas/);

    // Embudo: lista ordenada con los cinco pasos y sus porcentajes en texto (la barra es decorativa).
    const embudo = screen.getByRole('list', { name: 'Pasos del embudo de activación' });
    const pasos = within(embudo).getAllByRole('listitem');
    expect(pasos).toHaveLength(5);
    expect(pasos[0]).toHaveTextContent('1. Se registraron20 · 100 % del total');
    expect(pasos[3]).toHaveTextContent('4. Registraron su primera sesión6 · 30 % del total · 50 % del paso anterior');
    expect(container).toHaveTextContent('La mayor caída está en «Registraron su primera sesión»: 6 personas no llegaron a ese paso.');

    // Mapa de calor: tabla con encabezados de fila y de columna; color por token (color-mix de la variable), nunca hex.
    const mapa = screen.getByRole('table', { name: /Retención por cohortes semanales/ });
    expect(within(mapa).getAllByRole('columnheader')).toHaveLength(10);
    expect(within(mapa).getByRole('columnheader', { name: 'Semana 1 después' })).toBeInTheDocument();
    const filas = within(mapa).getAllByRole('row');
    expect(filas).toHaveLength(1 + 8 + 1);
    const primera = filas[1]!;
    expect(within(primera).getByRole('rowheader')).toHaveTextContent(/Semana del/);
    const celdas = within(primera).getAllByRole('cell');
    expect(celdas[0]).toHaveTextContent('10');
    expect(celdas[1]).toHaveTextContent('60 %');
    expect(celdas[1]!.getAttribute('style')).toContain('color-mix(in srgb, var(--color-primario) 60%, transparent)');
    expect(celdas[2]).toHaveTextContent('30 %');
    expect(mapa.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    // La semana en curso lleva asterisco y texto para lectores; las futuras, "Todavía no".
    expect(within(primera).getByText('(semana en curso)')).toBeInTheDocument();
    expect(within(filas[8]!).getAllByText('Todavía no')).toHaveLength(8);
    expect(within(filas[9]!).getByRole('rowheader')).toHaveTextContent('Promedio (semanas cerradas)');
  });

  it('el periodo de 12 semanas llega a los datos; uno inválido vuelve a 8', async () => {
    render(await AnaliticaAdminPage({ searchParams: Promise.resolve({ semanas: '12' }) }));
    expect(mocks.estadisticasAnalitica).toHaveBeenLastCalledWith(hoyBogota(), 12);
    expect(screen.getByRole('link', { name: 'Exportar CSV' })).toHaveAttribute('href', '/api/admin/analitica/csv?semanas=12');
    cleanup();
    render(await AnaliticaAdminPage({ searchParams: Promise.resolve({ semanas: '99' }) }));
    expect(mocks.estadisticasAnalitica).toHaveBeenLastCalledWith(hoyBogota(), 8);
  });

  it('sin registros: "Sin registros", sin caída y el mapa sin porcentajes', async () => {
    conDatos({ registradas: 0, confirmadas: 0, conPerfil: 0, primeraSesion: 0, dosSemanas: 0 });
    const { container } = render(await AnaliticaAdminPage({ searchParams: Promise.resolve({}) }));
    await sinProblemas(container);
    expect(container).toHaveTextContent('Sin registros');
    expect(container).toHaveTextContent('Nadie se registró en este periodo.');
    expect(screen.getByRole('table', { name: /Retención por cohortes/ })).not.toHaveTextContent('%');
  });
});

describe('/admin/chrono', () => {
  const conDatos = (totales: Parameters<typeof resumirChrono>[0]) =>
    mocks.estadisticasChrono.mockImplementation(async (hoy: string, limite: number) => ({
      limite,
      dias: completarDiasChrono([{ dia: hoy, mensajes: 50, personas: 2, enLimite: 1 }], hoy),
      meses: completarMesesChrono([{ mes: hoy.slice(0, 7), mensajes: 50, personas: 2, activas: 4, activasConChrono: 1 }], hoy),
      resumen: resumirChrono(totales),
    }));

  beforeEach(() => {
    mocks.limiteChat = 40;
    conDatos({ registradas: 20, usaronAlgunaVez: 5, personas30: 2, mensajes30: 50, personasEnLimite30: 1, diasEnLimite30: 1 });
  });

  it('nota de privacidad, tarjetas, área por día, límite como referencia y barras por mes con sus tablas', async () => {
    const { container } = render(await ChronoAdminPage());
    await sinProblemas(container);
    expect(mocks.estadisticasChrono).toHaveBeenCalledWith(hoyBogota(), 40);
    expect(screen.getByRole('note')).toHaveTextContent('No se guardan ni se muestran las conversaciones');

    const tarjeta = (titulo: string) => screen.getByRole('heading', { level: 3, name: titulo }).closest('article')!;
    expect(tarjeta('Mensajes')).toHaveTextContent(/50.*2 personas lo usaron/);
    expect(tarjeta('Mensajes por persona')).toHaveTextContent('25');
    expect(tarjeta('Llegaron al límite diario')).toHaveTextContent(/1.*50 % de quienes lo usaron · límite de 40 mensajes por día · 1 vez/);
    expect(tarjeta('Adopción')).toHaveTextContent(/25 %.*5 de 20 cuentas/);

    const area = screen.getByRole('figure', { name: /Mensajes de CHRONO por día/ });
    expect(within(area).getByRole('img', { name: /Mensajes de CHRONO por día/ })).toBeInTheDocument();
    expect(within(area).getAllByRole('row', { hidden: true })).toHaveLength(31);

    const limite = screen.getByRole('figure', { name: 'Mensajes por persona y día frente al límite diario' });
    expect(limite).toHaveTextContent('Límite diario: 40');
    expect(limite.querySelector('[data-referencia]')).not.toBeNull();
    expect(limite).toHaveAccessibleDescription(/El límite es de 40 mensajes por cuenta y día/);
    expect(screen.getByRole('table', { name: 'Uso de CHRONO por día', hidden: true })).toHaveTextContent('Llegaron al límite');

    const barras = screen.getByRole('figure', { name: /Mensajes de CHRONO por mes/ });
    expect(within(barras).getAllByRole('row', { hidden: true })).toHaveLength(13);
    expect(screen.getByRole('table', { name: 'Uso de CHRONO por mes', hidden: true })).toHaveTextContent('25 %');
    expect(container).toHaveTextContent('Este mes, 25 % de las personas que entrenaron usaron CHRONO.');
  });

  it('usa el límite vigente (la variable CHAT_LIMITE_DIARIO) y con límite 0 no dibuja la referencia', async () => {
    mocks.limiteChat = 0;
    const { container } = render(await ChronoAdminPage());
    expect(mocks.estadisticasChrono).toHaveBeenCalledWith(hoyBogota(), 0);
    expect(container).toHaveTextContent('El límite diario está en 0: CHRONO está apagado');
    expect(container.querySelector('[data-referencia]')).toBeNull();
  });

  it('sin uso ni cuentas: lo dice en palabras, sin NaN', async () => {
    mocks.estadisticasChrono.mockImplementation(async (hoy: string, limite: number) => ({
      limite,
      dias: completarDiasChrono([], hoy),
      meses: completarMesesChrono([], hoy),
      resumen: resumirChrono({ registradas: 0, usaronAlgunaVez: 0, personas30: 0, mensajes30: 0, personasEnLimite30: 0, diasEnLimite30: 0 }),
    }));
    const { container } = render(await ChronoAdminPage());
    await sinProblemas(container);
    expect(container).toHaveTextContent('Sin cuentas');
    expect(container).toHaveTextContent('Nadie lo usó');
    expect(container).toHaveTextContent('sin personas activas');
    expect(container).not.toHaveTextContent('NaN');
  });
});

describe('/admin/sistema', () => {
  const AHORA = new Date('2026-11-28T12:00:00Z');
  const OBLIGATORIAS = [
    'GYMLEAD_POSTGRES_URL',
    'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL',
    'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_PUBLISHABLE_KEY',
    'GYMLEAD_SUPABASE_SERVICE_ROLE_KEY',
    'GMAIL_USER',
    'GMAIL_APP_PASSWORD',
    'GROQ_API_KEY',
    'CRON_SECRET',
  ];
  const ejecucion = (cambios: Partial<EjecucionTarea> = {}): EjecucionTarea => ({
    tarea: 'limpiar-autorizaciones',
    iniciadaEn: '2026-11-28 08:00:01+00',
    terminadaEn: '2026-11-28 08:00:03.5+00',
    ok: true,
    resultado: { eliminadas: 2, fallidas: 0, registrosCorreo: 4, registrosAuditoria: 0, ejecucionesBorradas: 0 },
    ...cambios,
  });

  // El estado se arma con las reglas reales, como lo haría estadoSistema().
  function estado(
    opciones: {
      variables?: string[];
      ejecucion?: EjecucionTarea | null;
      pendientes?: boolean;
      conectada?: boolean;
      entornoVercel?: 'production' | 'preview';
      baseEnUso?: 'produccion' | 'pruebas';
    } = {},
  ) {
    const conectada = opciones.conectada ?? true;
    const repositorio = ['a.sql', 'b.sql'];
    const aplicadas = (opciones.pendientes ? ['a.sql'] : repositorio).map((nombre) => ({ nombre, aplicadaEn: '2026-11-20 10:00:00+00' }));
    const ultima = opciones.ejecucion === undefined ? ejecucion() : opciones.ejecucion;
    return {
      generadoEn: AHORA.toISOString(),
      base: conectada
        ? { conectada: true, latenciaMs: 42.5, nivelLatencia: 'buena', version: '17.11' }
        : { conectada: false, error: 'No responde (ENOTFOUND).' },
      migraciones: conectada ? compararMigraciones(repositorio, aplicadas) : null,
      migracionesError: conectada ? null : 'Sin conexión con la base.',
      tareas: TAREAS_PROGRAMADAS.map((tarea) => evaluarTarea(tarea, conectada ? ultima : null, AHORA)),
      tareasRegistradas: conectada,
      entorno: evaluarEntorno((nombre) => (opciones.variables ?? OBLIGATORIAS).includes(nombre)),
      despliegue: { commit: '0123456789abcdef0123456789abcdef01234567', commitCorto: '0123456', entorno: opciones.entornoVercel ?? 'production' },
      proyecto: { base: opciones.baseEnUso ?? 'produccion', referencia: 'aaaaaaaaaaaaaaaaaaaa' },
      tamanos: conectada
        ? ordenarTamanos(
            [
              { tabla: 'auth.users', bytes: 262_144, filasAprox: 11 },
              { tabla: 'public.series', bytes: 98_304, filasAprox: 9 },
              { tabla: 'public.auditoria_admin', bytes: 65_536, filasAprox: -1 },
            ],
            12_345_678,
          )
        : null,
    };
  }

  const tarjeta = (titulo: string) => screen.getByRole('heading', { level: 2, name: titulo }).closest('section')!;
  const semaforo = (contenedor: HTMLElement) => contenedor.querySelector('[data-semaforo]')!.getAttribute('data-semaforo');
  const general = () => screen.getByText('Estado general:', { exact: false }).closest('p')!;

  beforeEach(() => {
    mocks.estadoSistema.mockResolvedValue(estado());
    mocks.refrescar.mockReset();
  });

  it('todo bien: indicadores verdes con su palabra, datos de cada tarjeta y tabla de tamaños', async () => {
    const { container } = render(await SistemaAdminPage());
    await sinProblemas(container);
    expect(screen.getByRole('heading', { level: 1, name: 'Sistema' })).toBeInTheDocument();
    expect(general()).toHaveTextContent('Estado general: Bien');
    const indicadores = [...container.querySelectorAll('[data-semaforo]')];
    expect(indicadores.length).toBeGreaterThanOrEqual(6);
    expect(indicadores.every((el) => el.getAttribute('data-semaforo') === 'verde')).toBe(true);

    expect(tarjeta('Base de datos')).toHaveTextContent(/Latencia \(SELECT 1\)42,5 ms/);
    expect(tarjeta('Base de datos')).toHaveTextContent('17.11');
    expect(tarjeta('Base de datos')).toHaveTextContent('11,8 MB');
    expect(tarjeta('Migraciones')).toHaveTextContent('Bien · al día');
    expect(tarjeta('Migraciones')).toHaveTextContent('2 de 2 del repositorio');
    const tareas = tarjeta('Tareas programadas');
    expect(tareas).toHaveTextContent('/api/tareas/limpiar-autorizaciones');
    expect(tareas).toHaveTextContent('Todos los días a las 3:00 (hora de Bogotá)');
    expect(tareas).toHaveTextContent('Terminó bien');
    expect(tareas).toHaveTextContent(/Duración2,5 s/);
    expect(tareas).toHaveTextContent(/Cuentas eliminadas2/);
    expect(tarjeta('Despliegue')).toHaveTextContent(/EntornoProducción/);
    expect(tarjeta('Despliegue')).toHaveTextContent(/Base de datosProducción/);
    expect(tarjeta('Despliegue')).toHaveTextContent('0123456');

    const tabla = screen.getByRole('table', { name: 'Tamaño de las tablas principales, de mayor a menor' });
    const filas = within(tabla).getAllByRole('row');
    expect(filas[1]).toHaveTextContent('auth.users256 kB11');
    expect(filas[3]).toHaveTextContent('public.auditoria_admin64 kB—');
    expect(filas.at(-1)).toHaveTextContent('Total de estas tablas416 kB');
  });

  it('variables: ✓ o ✗ con su texto para lectores de pantalla, sin ningún valor', async () => {
    mocks.estadoSistema.mockResolvedValue(estado({ variables: OBLIGATORIAS.filter((n) => n !== 'CRON_SECRET') }));
    const { container } = render(await SistemaAdminPage());
    await sinProblemas(container);
    const variables = tarjeta('Variables de entorno');
    expect(semaforo(variables)).toBe('rojo');
    expect(variables).toHaveTextContent('Falla · falta 1 obligatoria');
    const fila = (nombre: string) => within(variables).getByText(nombre).closest('li')!;
    expect(fila('GYMLEAD_POSTGRES_URL')).toHaveTextContent('✓Configurada');
    expect(fila('CRON_SECRET')).toHaveTextContent('✗Falta');
    expect(fila('RESEND_API_KEY')).toHaveTextContent('✗Falta');
    expect(within(fila('CRON_SECRET')).getByText('✗')).toHaveAttribute('aria-hidden', 'true');
    expect(variables).toHaveTextContent('Secreto de las tareas programadas · obligatoria · Falta');
    expect(variables).toHaveTextContent('basta Gmail (usuario y contraseña) o Resend');
    expect(general()).toHaveTextContent('Falla');
    // Nada parecido a un valor: ni URLs ni asignaciones.
    expect(variables).not.toHaveTextContent(/postgres:\/\/|https?:\/\/|=/);
  });

  it('ámbar: tarea sin ejecuciones; rojo: migración pendiente y tarea que falló, con el código', async () => {
    mocks.estadoSistema.mockResolvedValue(estado({ ejecucion: null }));
    const { container, unmount } = render(await SistemaAdminPage());
    await sinProblemas(container);
    expect(semaforo(tarjeta('Tareas programadas'))).toBe('ambar');
    expect(tarjeta('Tareas programadas')).toHaveTextContent('Todavía no hay ninguna ejecución registrada.');
    expect(general()).toHaveTextContent('Revisar');
    unmount();

    mocks.estadoSistema.mockResolvedValue(estado({ pendientes: true, ejecucion: ejecucion({ ok: false, resultado: { error: '57P01' } }) }));
    render(await SistemaAdminPage());
    expect(semaforo(tarjeta('Migraciones'))).toBe('rojo');
    expect(tarjeta('Migraciones')).toHaveTextContent('Falla · 1 pendiente');
    expect(tarjeta('Migraciones')).toHaveTextContent('b.sql');
    expect(tarjeta('Tareas programadas')).toHaveTextContent(/Falló.*Código del error57P01/);
    expect(general()).toHaveTextContent('Falla');
  });

  it('vista previa: verde con la base de pruebas; rojo si apunta a la de producción', async () => {
    mocks.estadoSistema.mockResolvedValue(estado({ entornoVercel: 'preview', baseEnUso: 'pruebas' }));
    const { container, unmount } = render(await SistemaAdminPage());
    await sinProblemas(container);
    expect(semaforo(tarjeta('Despliegue'))).toBe('verde');
    expect(tarjeta('Despliegue')).toHaveTextContent(/Vista previa.*Pruebas \(datos inventados\)/);
    unmount();

    mocks.estadoSistema.mockResolvedValue(estado({ entornoVercel: 'preview', baseEnUso: 'produccion' }));
    render(await SistemaAdminPage());
    expect(semaforo(tarjeta('Despliegue'))).toBe('rojo');
    expect(tarjeta('Despliegue')).toHaveTextContent('Falla · la vista previa usa la base de producción');
    expect(general()).toHaveTextContent('Falla');
  });

  it('sin base: rojo, el error con su código y el resto de la página igual', async () => {
    mocks.estadoSistema.mockResolvedValue(estado({ conectada: false }));
    const { container } = render(await SistemaAdminPage());
    await sinProblemas(container);
    expect(semaforo(tarjeta('Base de datos'))).toBe('rojo');
    expect(tarjeta('Base de datos')).toHaveTextContent('La base no respondió: No responde (ENOTFOUND).');
    expect(tarjeta('Migraciones')).toHaveTextContent('Sin conexión con la base.');
    expect(tarjeta('Tamaño de las tablas')).toHaveTextContent('Sin conexión con la base.');
    expect(tarjeta('Variables de entorno')).toHaveTextContent('GYMLEAD_POSTGRES_URL');
  });

  it('"Volver a comprobar" pide la página otra vez al servidor y anuncia cuando llega la nueva', async () => {
    const { rerender } = render(await SistemaAdminPage());
    fireEvent.click(screen.getByRole('button', { name: 'Volver a comprobar' }));
    expect(mocks.refrescar).toHaveBeenCalledTimes(1);
    mocks.estadoSistema.mockResolvedValue({ ...estado(), generadoEn: '2026-11-28T12:05:00.000Z' });
    rerender(await SistemaAdminPage());
    expect(await screen.findByText(/Comprobado de nuevo a las/)).toHaveAttribute('role', 'status');
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listarCuentasParaLimpiar: vi.fn(),
  eliminarCuentaConDatos: vi.fn(),
  borrarRegistrosDeCorreoAntiguos: vi.fn(),
  borrarAuditoriaAntigua: vi.fn(),
  borrarEjecucionesAntiguas: vi.fn(),
  registrarEjecucionTarea: vi.fn(),
}));

vi.mock('@/lib/dataService', () => ({
  listarCuentasParaLimpiar: mocks.listarCuentasParaLimpiar,
  eliminarCuentaConDatos: mocks.eliminarCuentaConDatos,
  borrarRegistrosDeCorreoAntiguos: mocks.borrarRegistrosDeCorreoAntiguos,
  borrarAuditoriaAntigua: mocks.borrarAuditoriaAntigua,
  borrarEjecucionesAntiguas: mocks.borrarEjecucionesAntiguas,
  registrarEjecucionTarea: mocks.registrarEjecucionTarea,
}));

import { GET } from './route';

const llamar = (autorizacion?: string) =>
  GET(new Request('http://localhost/api/tareas/limpiar-autorizaciones', autorizacion ? { headers: { authorization: autorizacion } } : {}));

describe('GET /api/tareas/limpiar-autorizaciones', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CRON_SECRET', 'secreto-de-prueba');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    mocks.listarCuentasParaLimpiar.mockResolvedValue(['c1', 'c2', 'c3']);
    mocks.borrarRegistrosDeCorreoAntiguos.mockResolvedValue(4);
    mocks.borrarAuditoriaAntigua.mockResolvedValue(2);
    mocks.borrarEjecucionesAntiguas.mockResolvedValue(1);
    mocks.registrarEjecucionTarea.mockResolvedValue(undefined);
    mocks.eliminarCuentaConDatos.mockImplementation(async (id: string) => {
      if (id === 'c2') throw new Error('fallo');
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sin el secreto correcto responde 401 y no borra nada', async () => {
    expect((await llamar()).status).toBe(401);
    expect((await llamar('Bearer otro')).status).toBe(401);
    expect(mocks.listarCuentasParaLimpiar).not.toHaveBeenCalled();
    expect(mocks.borrarRegistrosDeCorreoAntiguos).not.toHaveBeenCalled();
    expect(mocks.registrarEjecucionTarea).not.toHaveBeenCalled();
  });

  it('sin CRON_SECRET configurado no se ejecuta', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await llamar('Bearer ')).status).toBe(503);
    expect(mocks.listarCuentasParaLimpiar).not.toHaveBeenCalled();
  });

  it('con el secreto elimina las cuentas rechazadas o vencidas y los registros de correo de más de 30 días y la auditoría de más de un año', async () => {
    const respuesta = await llamar('Bearer secreto-de-prueba');

    expect(respuesta.status).toBe(200);
    const datos = { eliminadas: 2, fallidas: 1, registrosCorreo: 4, registrosAuditoria: 2, ejecucionesBorradas: 1 };
    expect((await respuesta.json()).datos).toEqual(datos);
    expect(mocks.borrarRegistrosDeCorreoAntiguos).toHaveBeenCalledWith(30);
    expect(mocks.borrarAuditoriaAntigua).toHaveBeenCalledWith(365);
    expect(mocks.borrarEjecucionesAntiguas).toHaveBeenCalledWith(90);
    expect(mocks.eliminarCuentaConDatos).toHaveBeenCalledTimes(3);
  });

  it('registra la ejecución con sus cifras, sin ids de cuentas ni datos personales', async () => {
    await llamar('Bearer secreto-de-prueba');
    expect(mocks.registrarEjecucionTarea).toHaveBeenCalledTimes(1);
    const [registro] = mocks.registrarEjecucionTarea.mock.calls[0]!;
    expect(registro).toMatchObject({
      tarea: 'limpiar-autorizaciones',
      ok: true,
      resultado: { eliminadas: 2, fallidas: 1, registrosCorreo: 4, registrosAuditoria: 2, ejecucionesBorradas: 1 },
    });
    expect(registro.iniciadaEn).toBeInstanceOf(Date);
    expect(registro.terminadaEn.getTime()).toBeGreaterThanOrEqual(registro.iniciadaEn.getTime());
    expect(JSON.stringify(registro.resultado)).not.toMatch(/c1|c2|c3|@/);
  });

  it('si la limpieza falla, responde 500 y registra solo el código del error, no su mensaje', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.listarCuentasParaLimpiar.mockRejectedValue(Object.assign(new Error('fallo con persona@example.com'), { code: '57P01' }));
    const respuesta = await llamar('Bearer secreto-de-prueba');
    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({ ok: false, error: 'La limpieza falló.' });
    const [registro] = mocks.registrarEjecucionTarea.mock.calls[0]!;
    expect(registro).toMatchObject({ tarea: 'limpiar-autorizaciones', ok: false, resultado: { error: '57P01' } });
    expect(JSON.stringify(mocks.registrarEjecucionTarea.mock.calls)).not.toContain('example.com');
  });

  it('si no se puede guardar el registro, la tarea responde igual', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.registrarEjecucionTarea.mockRejectedValue(Object.assign(new Error('no existe'), { code: '42P01' }));
    const respuesta = await llamar('Bearer secreto-de-prueba');
    expect(respuesta.status).toBe(200);
    expect(console.error).toHaveBeenCalledWith('Limpieza: no se pudo registrar la ejecución (42P01).');
  });
});

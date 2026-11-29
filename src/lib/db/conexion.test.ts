// @vitest-environment node
// conTransaccion: BEGIN normal o BEGIN READ ONLY (para leer sin escribir por el pooler, nunca SET de sesión).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cliente = { query: vi.fn(), release: vi.fn() };
vi.mock('pg', () => ({
  Pool: class {
    connect = async () => cliente;
    query = vi.fn();
  },
  types: { setTypeParser: vi.fn() },
}));

import { conTransaccion } from '@/lib/db/conexion';

const sqls = () => cliente.query.mock.calls.map(([sql]) => sql);

beforeEach(() => {
  cliente.query.mockReset().mockResolvedValue({ rows: [] });
  cliente.release.mockReset();
});

describe('conTransaccion', () => {
  it('por defecto abre con BEGIN y confirma con COMMIT', async () => {
    expect(await conTransaccion(async (tx) => (await tx.query('SELECT 1'), 'listo'))).toBe('listo');
    expect(sqls()).toEqual(['BEGIN', 'SELECT 1', 'COMMIT']);
    expect(cliente.release).toHaveBeenCalledTimes(1);
  });

  it('con soloLectura abre con BEGIN READ ONLY y nunca usa SET', async () => {
    await conTransaccion(async (tx) => tx.query('SELECT 1'), { soloLectura: true });
    expect(sqls()).toEqual(['BEGIN READ ONLY', 'SELECT 1', 'COMMIT']);
    expect(sqls().some((sql) => /\bSET\b/i.test(sql))).toBe(false);
  });

  it('si el trabajo falla, ROLLBACK y suelta la conexión', async () => {
    await expect(conTransaccion(async () => Promise.reject(new Error('fallo')), { soloLectura: true })).rejects.toThrow('fallo');
    expect(sqls()).toEqual(['BEGIN READ ONLY', 'ROLLBACK']);
    expect(cliente.release).toHaveBeenCalledTimes(1);
  });
});

// @vitest-environment node
// Sistema del panel: todo lo que se lee de la base va en BEGIN READ ONLY (nunca SET de sesión), las variables de
// entorno solo dicen sí o no y, si la base no responde, el resto del estado se devuelve igual.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const consultar = vi.fn();
const query = vi.fn();
const conTransaccion = vi.fn();
vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/db/conexion', () => ({
  consultar: (...args: unknown[]) => consultar(...args),
  conTransaccion: (...args: unknown[]) => conTransaccion(...args),
}));

import {
  borrarEjecucionesAntiguas,
  estadoSistema,
  migracionesDelRepositorio,
  registrarEjecucionTarea,
} from '@/lib/datos/admin';
import { TABLAS_PRINCIPALES } from '@/lib/reglas/sistemaAdmin';

const AHORA = new Date('2026-11-28T12:00:00Z');
const ARCHIVOS = fs.readdirSync(path.join(process.cwd(), 'supabase', 'migrations')).filter((a) => a.endsWith('.sql')).sort();
const SECRETO = 'valor-secreto-que-no-debe-salir';

interface Base {
  migraciones?: boolean;
  ejecuciones?: boolean;
  aplicadas?: { nombre: string; aplicadaEn: string }[];
  filasEjecuciones?: unknown[];
  tamanos?: unknown[];
}

// Base simulada: responde según el SQL. La transacción simulada registra con qué opciones se abrió.
function simularBase(datos: Base = {}) {
  query.mockImplementation(async (sql: string) => {
    if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
    if (sql.includes("current_setting('server_version')"))
      return { rows: [{ version: '17.4', migraciones: datos.migraciones ?? true, ejecuciones: datos.ejecuciones ?? true, baseCompleta: 12_345_678 }] };
    if (sql.includes('FROM _migrations')) return { rows: datos.aplicadas ?? ARCHIVOS.map((nombre) => ({ nombre, aplicadaEn: '2026-11-20 10:00:00+00' })) };
    if (sql.includes('FROM tareas_ejecuciones')) return { rows: datos.filasEjecuciones ?? [] };
    if (sql.includes('pg_total_relation_size')) return { rows: datos.tamanos ?? [] };
    throw new Error(`Consulta inesperada: ${sql}`);
  });
  conTransaccion.mockImplementation(async (trabajo: (tx: { query: typeof query }) => unknown) => trabajo({ query }));
}

const sqls = () => query.mock.calls.map(([sql]) => sql as string);

beforeEach(() => {
  consultar.mockReset();
  query.mockReset();
  conTransaccion.mockReset();
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '0123456789abcdef0123456789abcdef01234567');
  vi.stubEnv('VERCEL_ENV', 'preview');
  vi.stubEnv('GYMLEAD_POSTGRES_URL', `postgres://usuario:${SECRETO}@db.example.com:6543/postgres`);
  vi.stubEnv('CRON_SECRET', SECRETO);
  vi.stubEnv('GROQ_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('estadoSistema', () => {
  it('una sola transacción BEGIN READ ONLY; ninguna escritura ni SET de sesión', async () => {
    simularBase();
    await estadoSistema(AHORA);
    expect(conTransaccion).toHaveBeenCalledTimes(1);
    expect(conTransaccion.mock.calls[0]![1]).toEqual({ soloLectura: true });
    expect(consultar).not.toHaveBeenCalled();
    for (const sql of sqls()) {
      expect(sql).not.toMatch(/\b(SET|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT)\b/i);
    }
  });

  it('latencia con SELECT 1, versión de Postgres y tamaños con pg_total_relation_size de las tablas principales', async () => {
    simularBase({
      tamanos: [
        { tabla: 'public.series', bytes: 8192, filasAprox: 40 },
        { tabla: 'auth.users', bytes: 65536, filasAprox: 3 },
      ],
    });
    const estado = await estadoSistema(AHORA);
    expect(sqls()[0]).toBe('SELECT 1');
    expect(estado.base).toMatchObject({ conectada: true, version: '17.4', nivelLatencia: 'buena' });
    if (!estado.base.conectada) throw new Error('debía estar conectada');
    expect(estado.base.latenciaMs).toBeGreaterThanOrEqual(0);
    const llamadaTamanos = query.mock.calls.find(([sql]) => String(sql).includes('pg_total_relation_size'))!;
    expect(llamadaTamanos[0]).toContain('LEFT JOIN pg_class c ON c.oid = to_regclass(t.nombre)');
    expect(llamadaTamanos[1]).toEqual([[...TABLAS_PRINCIPALES]]);
    expect(estado.tamanos).toEqual({
      tablas: [
        { tabla: 'auth.users', bytes: 65536, filasAprox: 3 },
        { tabla: 'public.series', bytes: 8192, filasAprox: 40 },
      ],
      totalTablas: 73728,
      baseCompleta: 12_345_678,
    });
  });

  it('compara supabase/migrations del repositorio con _migrations', async () => {
    simularBase({ aplicadas: ARCHIVOS.slice(0, -1).map((nombre) => ({ nombre, aplicadaEn: '2026-11-20 10:00:00+00' })) });
    const estado = await estadoSistema(AHORA);
    expect(estado.migracionesError).toBeNull();
    expect(estado.migraciones).toMatchObject({
      enRepositorio: ARCHIVOS.length,
      aplicadas: ARCHIVOS.length - 1,
      pendientes: [ARCHIVOS.at(-1)],
      alDia: false,
    });
  });

  it('sin la tabla _migrations no la consulta (la transacción no se anula) y lo dice', async () => {
    simularBase({ migraciones: false });
    const estado = await estadoSistema(AHORA);
    expect(sqls().some((sql) => sql.includes('FROM _migrations'))).toBe(false);
    expect(estado.migraciones).toBeNull();
    expect(estado.migracionesError).toBe('La base no tiene la tabla _migrations.');
  });

  it('última ejecución de cada tarea con DISTINCT ON y su salud', async () => {
    simularBase({
      filasEjecuciones: [
        {
          tarea: 'limpiar-autorizaciones',
          iniciadaEn: '2026-11-28 08:00:01+00',
          terminadaEn: '2026-11-28 08:00:02+00',
          ok: true,
          resultado: { eliminadas: 1, fallidas: 0 },
        },
      ],
    });
    const estado = await estadoSistema(AHORA);
    expect(sqls().find((sql) => sql.includes('FROM tareas_ejecuciones'))).toContain('SELECT DISTINCT ON (tarea)');
    expect(estado.tareasRegistradas).toBe(true);
    expect(estado.tareas).toHaveLength(1);
    expect(estado.tareas[0]!).toMatchObject({ tarea: 'limpiar-autorizaciones', salud: 'ok', duracionMs: 1000 });
  });

  it('sin la tabla tareas_ejecuciones (migración pendiente): tareas sin registro', async () => {
    simularBase({ ejecuciones: false });
    const estado = await estadoSistema(AHORA);
    expect(sqls().some((sql) => sql.includes('FROM tareas_ejecuciones'))).toBe(false);
    expect(estado.tareasRegistradas).toBe(false);
    expect(estado.tareas[0]!.salud).toBe('sin-registro');
  });

  it('variables: solo sí o no; ningún valor sale en el resultado', async () => {
    simularBase();
    const estado = await estadoSistema(AHORA);
    const variables = estado.entorno.requisitos.flatMap((r) => r.variables);
    expect(variables.find((v) => v.nombre === 'GYMLEAD_POSTGRES_URL')).toEqual({ nombre: 'GYMLEAD_POSTGRES_URL', configurada: true });
    expect(variables.find((v) => v.nombre === 'GROQ_API_KEY')?.configurada).toBe(false);
    expect(estado.entorno.faltanRequeridos).toContain('groq');
    const texto = JSON.stringify(estado);
    expect(texto).not.toContain(SECRETO);
    expect(texto).not.toContain('db.example.com');
  });

  it('qué proyecto de Supabase usa: compara la referencia de la conexión con PRODUCCION_SUPABASE_REF', async () => {
    simularBase();
    vi.stubEnv('GYMLEAD_POSTGRES_URL', `postgresql://postgres.bbbbbbbbbbbbbbbbbbbb:${SECRETO}@aws-0-us-east-1.pooler.supabase.com:6543/postgres`);
    vi.stubEnv('NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL', 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co');
    vi.stubEnv('PRODUCCION_SUPABASE_REF', 'aaaaaaaaaaaaaaaaaaaa');
    const estado = await estadoSistema(AHORA);
    expect(estado.proyecto).toEqual({ base: 'pruebas', referencia: 'bbbbbbbbbbbbbbbbbbbb' });
    expect(JSON.stringify(estado)).not.toContain(SECRETO);
  });

  it('commit y entorno de Vercel; generado en la fecha recibida', async () => {
    simularBase();
    const estado = await estadoSistema(AHORA);
    expect(estado.despliegue).toEqual({
      commit: '0123456789abcdef0123456789abcdef01234567',
      commitCorto: '0123456',
      entorno: 'preview',
    });
    expect(estado.generadoEn).toBe('2026-11-28T12:00:00.000Z');
  });

  it('si la base no responde: conectada false con el código (sin mensaje ni host) y el resto igual', async () => {
    conTransaccion.mockRejectedValue(
      Object.assign(new Error(`getaddrinfo ENOTFOUND db.example.com ${SECRETO}`), { code: 'ENOTFOUND' }),
    );
    const estado = await estadoSistema(AHORA);
    expect(estado.base).toEqual({ conectada: false, error: 'No responde (ENOTFOUND).' });
    expect(estado.migraciones).toBeNull();
    expect(estado.migracionesError).toBe('Sin conexión con la base.');
    expect(estado.tamanos).toBeNull();
    expect(estado.tareasRegistradas).toBe(false);
    expect(estado.tareas[0]!.salud).toBe('sin-registro');
    expect(estado.despliegue.entorno).toBe('preview');
    expect(estado.entorno.requisitos.length).toBeGreaterThan(0);
    expect(JSON.stringify(estado)).not.toMatch(new RegExp(`${SECRETO}|db\\.example\\.com|getaddrinfo`));
  });

  it('un error sin código usable da el texto genérico', async () => {
    conTransaccion.mockRejectedValue(Object.assign(new Error('x'), { code: 'código con espacios y mucho texto' }));
    expect((await estadoSistema(AHORA)).base).toEqual({ conectada: false, error: 'No responde.' });
  });
});

describe('migracionesDelRepositorio', () => {
  it('lee supabase/migrations y devuelve null si la carpeta no existe', () => {
    expect(migracionesDelRepositorio()?.filter((a) => a.endsWith('.sql')).sort()).toEqual(ARCHIVOS);
    expect(migracionesDelRepositorio(path.join(process.cwd(), 'no-existe'))).toBeNull();
  });
});

describe('registro de tareas', () => {
  it('registrarEjecucionTarea inserta fechas ISO y el resultado como JSON', async () => {
    consultar.mockResolvedValue([]);
    await registrarEjecucionTarea({
      tarea: 'limpiar-autorizaciones',
      iniciadaEn: new Date('2026-11-28T08:00:00Z'),
      terminadaEn: new Date('2026-11-28T08:00:02Z'),
      ok: true,
      resultado: { eliminadas: 1 },
    });
    const [sql, valores] = consultar.mock.calls[0]!;
    expect(sql).toContain('INSERT INTO tareas_ejecuciones (tarea, iniciada_en, terminada_en, ok, resultado)');
    expect(valores).toEqual(['limpiar-autorizaciones', '2026-11-28T08:00:00.000Z', '2026-11-28T08:00:02.000Z', true, '{"eliminadas":1}']);
  });

  it('borrarEjecucionesAntiguas borra por antigüedad con los días como parámetro', async () => {
    consultar.mockResolvedValue([{ id: '1' }, { id: '2' }]);
    expect(await borrarEjecucionesAntiguas(90)).toBe(2);
    const [sql, valores] = consultar.mock.calls[0]!;
    expect(sql).toContain('DELETE FROM tareas_ejecuciones WHERE iniciada_en < now() - make_interval(days => $1)');
    expect(valores).toEqual([90]);
  });
});

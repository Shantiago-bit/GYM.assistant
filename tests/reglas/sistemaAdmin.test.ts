// Reglas de la sección Sistema del panel: funciones puras, sin base ni entorno reales.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cifrasResultado,
  codigoDeError,
  compararMigraciones,
  datosDespliegue,
  evaluarEntorno,
  evaluarTarea,
  formatearBytes,
  formatearDuracion,
  nivelLatencia,
  ordenarTamanos,
  peorSemaforo,
  proyectoEnUso,
  referenciaSupabase,
  REQUISITOS_ENTORNO,
  semaforoBase,
  semaforoDespliegue,
  semaforoEntorno,
  semaforoMigraciones,
  semaforoTarea,
  TABLAS_PRINCIPALES,
  TAREAS_PROGRAMADAS,
  TEXTO_GRUPO_ENTORNO,
  TEXTO_SALUD_TAREA,
  TEXTO_SEMAFORO,
  textoHorario,
  tieneValor,
  type EjecucionTarea,
} from '@/lib/reglas/sistemaAdmin';

const raiz = path.resolve(__dirname, '..', '..');

describe('compararMigraciones', () => {
  const aplicada = (nombre: string, aplicadaEn = '2026-11-20 10:00:00+00') => ({ nombre, aplicadaEn });

  it('al día cuando el repositorio y la base tienen las mismas', () => {
    const estado = compararMigraciones(['b.sql', 'a.sql'], [aplicada('a.sql'), aplicada('b.sql')]);
    expect(estado).toEqual({
      enRepositorio: 2,
      aplicadas: 2,
      pendientes: [],
      desconocidas: [],
      ultima: aplicada('b.sql'),
      alDia: true,
    });
  });

  it('pendientes en orden y desconocidas (aplicadas que no están en el repositorio)', () => {
    const estado = compararMigraciones(['c.sql', 'a.sql', 'b.sql'], [aplicada('a.sql'), aplicada('z_otra_rama.sql')]);
    expect(estado.pendientes).toEqual(['b.sql', 'c.sql']);
    expect(estado.desconocidas).toEqual(['z_otra_rama.sql']);
    expect(estado.alDia).toBe(false);
    expect(estado.ultima?.nombre).toBe('z_otra_rama.sql');
  });

  it('ignora lo que no es .sql (como scripts/migrar.mjs) y los repetidos', () => {
    const estado = compararMigraciones(['a.sql', 'LEEME.md', 'a.sql', '.gitkeep'], [aplicada('a.sql')]);
    expect(estado).toMatchObject({ enRepositorio: 1, pendientes: [], alDia: true });
  });

  it('base vacía: todo pendiente y sin última', () => {
    expect(compararMigraciones(['a.sql'], [])).toMatchObject({ aplicadas: 0, pendientes: ['a.sql'], ultima: null, alDia: false });
  });
});

describe('evaluarEntorno', () => {
  const con = (...nombres: string[]) => (nombre: string) => nombres.includes(nombre);
  const BASE = [
    'GYMLEAD_POSTGRES_URL',
    'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL',
    'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_PUBLISHABLE_KEY',
    'GYMLEAD_SUPABASE_SERVICE_ROLE_KEY',
    'GROQ_API_KEY',
    'CRON_SECRET',
  ];

  it('completo con lo obligatorio; los opcionales faltantes no cuentan', () => {
    const estado = evaluarEntorno(con(...BASE, 'RESEND_API_KEY'));
    expect(estado.completo).toBe(true);
    expect(estado.faltanRequeridos).toEqual([]);
    expect(estado.requisitos.find((r) => r.id === 'groq-modelo')).toMatchObject({ requerido: false, cumplido: false });
  });

  it('correo: basta Resend, o Gmail con usuario Y contraseña', () => {
    const correo = (...extra: string[]) => evaluarEntorno(con(...BASE, ...extra)).requisitos.find((r) => r.id === 'correo')!;
    expect(correo('RESEND_API_KEY').cumplido).toBe(true);
    expect(correo('GMAIL_USER', 'GMAIL_APP_PASSWORD').cumplido).toBe(true);
    expect(correo('GMAIL_USER').cumplido).toBe(false);
    expect(correo('GMAIL_USER').variables).toEqual([
      { nombre: 'GMAIL_USER', configurada: true },
      { nombre: 'GMAIL_APP_PASSWORD', configurada: false },
      { nombre: 'RESEND_API_KEY', configurada: false },
    ]);
  });

  it('la clave pública de Supabase vale con PUBLISHABLE_KEY o con ANON_KEY', () => {
    const sinPublica = BASE.filter((n) => !n.endsWith('PUBLISHABLE_KEY'));
    expect(evaluarEntorno(con(...sinPublica, 'RESEND_API_KEY')).faltanRequeridos).toEqual(['supabase-publica']);
    expect(evaluarEntorno(con(...sinPublica, 'RESEND_API_KEY', 'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_ANON_KEY')).completo).toBe(true);
  });

  it('sin nada: faltan todos los obligatorios, en orden', () => {
    const estado = evaluarEntorno(() => false);
    expect(estado.faltanRequeridos).toEqual(REQUISITOS_ENTORNO.filter((r) => r.requerido).map((r) => r.id));
    expect(estado.completo).toBe(false);
  });

  it('el resultado solo dice sí o no: no tiene ningún campo de valor', () => {
    const estado = evaluarEntorno(() => true);
    for (const requisito of estado.requisitos) {
      for (const variable of requisito.variables) expect(Object.keys(variable).sort()).toEqual(['configurada', 'nombre']);
    }
  });

  it('cada variable de la lista la lee el código de src', () => {
    const codigo = leerCodigo(path.join(raiz, 'src'));
    for (const nombre of new Set(REQUISITOS_ENTORNO.flatMap((r) => r.opciones.flat()))) {
      expect(codigo, nombre).toContain(`process.env.${nombre}`);
    }
  });

  it('tieneValor: vacío o solo espacios cuenta como no configurada', () => {
    expect(tieneValor(undefined)).toBe(false);
    expect(tieneValor('   ')).toBe(false);
    expect(tieneValor('x')).toBe(true);
  });
});

function leerCodigo(carpeta: string): string {
  return fs
    .readdirSync(carpeta, { withFileTypes: true })
    .map((entrada) => {
      const ruta = path.join(carpeta, entrada.name);
      if (entrada.isDirectory()) return leerCodigo(ruta);
      return /\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name) ? fs.readFileSync(ruta, 'utf8') : '';
    })
    .join('\n');
}

describe('datosDespliegue', () => {
  it('commit completo y corto, y el entorno de Vercel', () => {
    expect(datosDespliegue('ABCDEF1234567890abcdef1234567890abcdef12', 'production')).toEqual({
      commit: 'abcdef1234567890abcdef1234567890abcdef12',
      commitCorto: 'abcdef1',
      entorno: 'production',
    });
    expect(datosDespliegue(undefined, 'preview').entorno).toBe('preview');
  });

  it('fuera de Vercel o con valores raros: local y sin commit', () => {
    expect(datosDespliegue(undefined, undefined)).toEqual({ commit: null, commitCorto: null, entorno: 'local' });
    expect(datosDespliegue('no-es-un-sha', 'otro')).toEqual({ commit: null, commitCorto: null, entorno: 'local' });
  });
});

describe('tareas programadas', () => {
  it('TAREAS_PROGRAMADAS coincide con los crons de vercel.json', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8')) as { crons: { path: string; schedule: string }[] };
    expect(TAREAS_PROGRAMADAS.map((t) => ({ path: t.ruta, schedule: t.horario }))).toEqual(vercel.crons);
  });

  it('cada tarea tiene su ruta en src/app/api/tareas y figura en el CHECK de la migración', () => {
    const migracion = fs.readFileSync(path.join(raiz, 'supabase', 'migrations', '20261128000000_tareas_ejecuciones.sql'), 'utf8');
    for (const tarea of TAREAS_PROGRAMADAS) {
      expect(fs.existsSync(path.join(raiz, 'src', 'app', tarea.ruta, 'route.ts'))).toBe(true);
      expect(migracion).toContain(`'${tarea.tarea}'`);
    }
  });

  const tarea = TAREAS_PROGRAMADAS[0]!;
  const AHORA = new Date('2026-11-28T12:00:00Z');
  const ejecucion = (cambios: Partial<EjecucionTarea> = {}): EjecucionTarea => ({
    tarea: tarea.tarea,
    iniciadaEn: '2026-11-28T08:00:01Z',
    terminadaEn: '2026-11-28T08:00:03.5Z',
    ok: true,
    resultado: { eliminadas: 0, fallidas: 0 },
    ...cambios,
  });

  it('sin registro', () => {
    expect(evaluarTarea(tarea, null, AHORA)).toMatchObject({ salud: 'sin-registro', ultima: null, duracionMs: null });
  });

  it('ok, con su duración', () => {
    expect(evaluarTarea(tarea, ejecucion(), AHORA)).toMatchObject({ salud: 'ok', duracionMs: 2500, horario: '0 8 * * *' });
  });

  it('con avisos si quedaron cuentas para reintentar', () => {
    expect(evaluarTarea(tarea, ejecucion({ resultado: { fallidas: 2 } }), AHORA).salud).toBe('con-avisos');
  });

  it('fallo gana a todo, aunque sea vieja', () => {
    expect(evaluarTarea(tarea, ejecucion({ ok: false, iniciadaEn: '2026-11-01T08:00:00Z' }), AHORA).salud).toBe('fallo');
  });

  it('atrasada pasadas 24 h + 2 h de margen', () => {
    expect(evaluarTarea(tarea, ejecucion({ iniciadaEn: '2026-11-27T10:00:01Z', terminadaEn: '2026-11-27T10:00:02Z' }), AHORA).salud).toBe('ok');
    expect(evaluarTarea(tarea, ejecucion({ iniciadaEn: '2026-11-27T09:59:00Z', terminadaEn: '2026-11-27T10:00:00Z' }), AHORA).salud).toBe(
      'atrasada',
    );
  });

  it('fechas ilegibles: sin duración y atrasada', () => {
    expect(evaluarTarea(tarea, ejecucion({ iniciadaEn: 'x', terminadaEn: 'y' }), AHORA)).toMatchObject({ duracionMs: null, salud: 'atrasada' });
  });
});

describe('codigoDeError', () => {
  it('usa el código de Postgres o el nombre, nunca el mensaje', () => {
    expect(codigoDeError(Object.assign(new Error('persona@example.com'), { code: '23505' }))).toBe('23505');
    expect(codigoDeError(new TypeError('persona@example.com'))).toBe('TypeError');
  });

  it('recorta, limpia caracteres raros y tiene valor por defecto', () => {
    expect(codigoDeError({ code: 'a b<script>'.repeat(10) }).length).toBeLessThanOrEqual(40);
    expect(codigoDeError({ code: 'a b<c>' })).toBe('abc');
    expect(codigoDeError(null)).toBe('Error');
    expect(codigoDeError('texto')).toBe('Error');
  });
});

describe('nivelLatencia', () => {
  it('buena < 100 ms ≤ aceptable < 300 ms ≤ lenta', () => {
    expect(nivelLatencia(4.2)).toBe('buena');
    expect(nivelLatencia(100)).toBe('aceptable');
    expect(nivelLatencia(299.9)).toBe('aceptable');
    expect(nivelLatencia(300)).toBe('lenta');
  });
});

describe('ordenarTamanos', () => {
  it('de mayor a menor, las inexistentes al final, total de las listadas', () => {
    const tamanos = ordenarTamanos(
      [
        { tabla: 'public.series', bytes: 8192, filasAprox: 120.4 },
        { tabla: 'public.tareas_ejecuciones', bytes: null, filasAprox: null },
        { tabla: 'auth.users', bytes: 65536, filasAprox: -1 },
      ],
      9_000_000,
    );
    expect(tamanos).toEqual({
      tablas: [
        { tabla: 'auth.users', bytes: 65536, filasAprox: null },
        { tabla: 'public.series', bytes: 8192, filasAprox: 120 },
        { tabla: 'public.tareas_ejecuciones', bytes: null, filasAprox: null },
      ],
      totalTablas: 73728,
      baseCompleta: 9_000_000,
    });
  });

  it('las tablas principales incluyen todas las tablas del servidor que comprueba db:verificar', () => {
    const verificar = fs.readFileSync(path.join(raiz, 'scripts', 'verificar-bd.mjs'), 'utf8');
    const lista = verificar.slice(verificar.indexOf('TABLAS_DE_CUENTA = ['), verificar.indexOf('];', verificar.indexOf('TABLAS_DE_CUENTA')));
    const deCuenta = [...lista.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(deCuenta.length).toBeGreaterThan(5);
    for (const tabla of [...deCuenta, 'ejercicios', 'sesiones', 'series']) {
      expect(TABLAS_PRINCIPALES).toContain(`public.${tabla}`);
    }
  });
});

describe('semáforo', () => {
  it('peorSemaforo: rojo > ámbar > verde; sin indicadores, verde', () => {
    expect(peorSemaforo([])).toBe('verde');
    expect(peorSemaforo(['verde', 'ambar', 'verde'])).toBe('ambar');
    expect(peorSemaforo(['ambar', 'rojo', 'verde'])).toBe('rojo');
  });

  it('base: sin conexión rojo; latencia buena verde, aceptable ámbar, lenta rojo', () => {
    expect(semaforoBase({ conectada: false })).toBe('rojo');
    expect(semaforoBase({ conectada: true, nivelLatencia: 'buena' })).toBe('verde');
    expect(semaforoBase({ conectada: true, nivelLatencia: 'aceptable' })).toBe('ambar');
    expect(semaforoBase({ conectada: true, nivelLatencia: 'lenta' })).toBe('rojo');
  });

  it('migraciones: pendientes rojo, solo desconocidas ámbar, sin comparar ámbar, al día verde', () => {
    const al = (pendientes: string[], desconocidas: string[]) =>
      semaforoMigraciones({ enRepositorio: 1, aplicadas: 1, pendientes, desconocidas, ultima: null, alDia: !pendientes.length && !desconocidas.length });
    expect(al([], [])).toBe('verde');
    expect(al([], ['x.sql'])).toBe('ambar');
    expect(al(['y.sql'], ['x.sql'])).toBe('rojo');
    expect(semaforoMigraciones(null)).toBe('ambar');
  });

  it('tareas: ok verde; con avisos y sin registro ámbar; fallo y atrasada rojo', () => {
    expect(semaforoTarea('ok')).toBe('verde');
    expect(semaforoTarea('con-avisos')).toBe('ambar');
    expect(semaforoTarea('sin-registro')).toBe('ambar');
    expect(semaforoTarea('fallo')).toBe('rojo');
    expect(semaforoTarea('atrasada')).toBe('rojo');
  });

  it('entorno: completo verde; falta una obligatoria rojo', () => {
    expect(semaforoEntorno({ completo: true })).toBe('verde');
    expect(semaforoEntorno({ completo: false })).toBe('rojo');
  });

  it('cada color tiene su palabra, cada salud y cada grupo su texto', () => {
    expect(TEXTO_SEMAFORO).toEqual({ verde: 'Bien', ambar: 'Revisar', rojo: 'Falla' });
    expect(Object.keys(TEXTO_SALUD_TAREA).sort()).toEqual(['atrasada', 'con-avisos', 'fallo', 'ok', 'sin-registro']);
    for (const requisito of REQUISITOS_ENTORNO) expect(TEXTO_GRUPO_ENTORNO[requisito.grupo]).toBeTruthy();
  });
});

describe('formatos', () => {
  it('formatearBytes: múltiplos de 1024 como pg_size_pretty', () => {
    expect(formatearBytes(0)).toBe('0 B');
    expect(formatearBytes(512)).toBe('512 B');
    expect(formatearBytes(98_304)).toBe('96 kB');
    expect(formatearBytes(1_572_864)).toBe('1,5 MB');
    expect(formatearBytes(null)).toBe('—');
    expect(formatearBytes(-1)).toBe('—');
  });

  it('textoHorario: el cron diario de vercel.json en hora de Bogotá; lo demás, tal cual', () => {
    expect(textoHorario('0 8 * * *')).toBe('Todos los días a las 3:00 (hora de Bogotá)');
    expect(textoHorario('30 2 * * *')).toBe('Todos los días a las 21:30 (hora de Bogotá)');
    expect(textoHorario('0 8 * * 1')).toBe('Horario cron 0 8 * * 1 (UTC)');
    expect(textoHorario('*/5 * * * *')).toBe('Horario cron */5 * * * * (UTC)');
  });

  it('formatearDuracion', () => {
    expect(formatearDuracion(850)).toBe('850 ms');
    expect(formatearDuracion(2500)).toBe('2,5 s');
    expect(formatearDuracion(65_000)).toBe('1 min 5 s');
    expect(formatearDuracion(120_000)).toBe('2 min');
    expect(formatearDuracion(null)).toBe('—');
  });

  it('cifrasResultado: solo claves conocidas, en palabras', () => {
    expect(cifrasResultado({ eliminadas: 2, fallidas: 0, otra: 9, registrosCorreo: 15000 })).toEqual([
      { texto: 'Cuentas eliminadas', valor: '2' },
      { texto: 'Pendientes de reintento', valor: '0' },
      { texto: 'Registros de correo borrados', valor: '15.000' },
    ]);
    expect(cifrasResultado({ error: '57P01' })).toEqual([{ texto: 'Código del error', valor: '57P01' }]);
    expect(cifrasResultado({ error: '', eliminadas: 'x' as unknown as number })).toEqual([]);
  });
});

describe('proyecto de Supabase en uso', () => {
  const PROD = 'aaaaaaaaaaaaaaaaaaaa';
  const PRUEBAS = 'bbbbbbbbbbbbbbbbbbbb';
  const pooler = (ref: string) => `postgresql://postgres.${ref}:x@aws-0-us-east-1.pooler.supabase.com:6543/postgres`;
  const api = (ref: string) => `https://${ref}.supabase.co`;

  it('referenciaSupabase: pooler, conexión directa y API; nada si no es de Supabase', () => {
    expect(referenciaSupabase(pooler(PROD))).toBe(PROD);
    expect(referenciaSupabase(`postgresql://postgres:x@db.${PRUEBAS}.supabase.co:5432/postgres`)).toBe(PRUEBAS);
    expect(referenciaSupabase(api(PRUEBAS))).toBe(PRUEBAS);
    expect(referenciaSupabase('postgresql://postgres:x@localhost:5432/postgres')).toBeNull();
    expect(referenciaSupabase('no es una url')).toBeNull();
    expect(referenciaSupabase(undefined)).toBeNull();
  });

  it('proyectoEnUso: producción, pruebas, mezclada o desconocida', () => {
    expect(proyectoEnUso(pooler(PROD), api(PROD), PROD)).toEqual({ base: 'produccion', referencia: PROD });
    expect(proyectoEnUso(pooler(PRUEBAS), api(PRUEBAS), PROD)).toEqual({ base: 'pruebas', referencia: PRUEBAS });
    expect(proyectoEnUso(pooler(PRUEBAS), api(PROD), PROD)).toEqual({ base: 'mezclada', referencia: PRUEBAS });
    expect(proyectoEnUso(pooler(PRUEBAS), api(PRUEBAS), undefined)).toEqual({ base: 'desconocida', referencia: PRUEBAS });
    expect(proyectoEnUso(undefined, undefined, PROD)).toEqual({ base: 'desconocida', referencia: null });
  });

  it('semaforoDespliegue: una vista previa con la base de producción es rojo; producción con otra base, también', () => {
    expect(semaforoDespliegue('preview', 'pruebas')).toBe('verde');
    expect(semaforoDespliegue('preview', 'produccion')).toBe('rojo');
    expect(semaforoDespliegue('production', 'produccion')).toBe('verde');
    expect(semaforoDespliegue('production', 'pruebas')).toBe('rojo');
    expect(semaforoDespliegue('local', 'produccion')).toBe('verde');
    expect(semaforoDespliegue('local', 'mezclada')).toBe('rojo');
    expect(semaforoDespliegue('preview', 'desconocida')).toBe('ambar');
  });

  it('la referencia de Supabase se lee igual que en scripts/respaldo/comun.mjs', async () => {
    const { referenciaDeProyecto } = await import('../../scripts/respaldo/comun.mjs');
    for (const url of [pooler(PROD), api(PRUEBAS), `postgresql://postgres:x@db.${PRUEBAS}.supabase.co:5432/postgres`, 'postgresql://u:x@localhost/db']) {
      expect(referenciaSupabase(url)).toBe(referenciaDeProyecto(url));
    }
  });
});

// Reglas de la sección Sistema del panel de administración (Parte 3F): migraciones del repositorio frente a las
// aplicadas, variables de entorno (solo si están o no, nunca su valor), despliegue de Vercel, tareas programadas,
// latencia de la base y tamaño de las tablas. Funciones puras: "ahora" y lo que hay en el entorno llegan por
// parámetro. Pruebas en tests/reglas/sistemaAdmin.test.ts.

// ---------- Migraciones ----------

export interface MigracionAplicada {
  nombre: string;
  aplicadaEn: string; // TIMESTAMPTZ como texto
}

export interface EstadoMigraciones {
  enRepositorio: number;
  aplicadas: number;
  pendientes: string[]; // en el repositorio y sin aplicar: falta correr npm run db:migrar
  desconocidas: string[]; // aplicadas en la base y que no están en el repositorio (otra rama, archivo renombrado…)
  ultima: MigracionAplicada | null; // la última por nombre (el nombre empieza por la fecha)
  alDia: boolean;
}

// Solo cuentan los .sql, igual que scripts/migrar.mjs, que es quien llena _migrations.
export const esArchivoMigracion = (archivo: string) => archivo.endsWith('.sql');

export function compararMigraciones(repositorio: string[], aplicadas: MigracionAplicada[]): EstadoMigraciones {
  const archivos = [...new Set(repositorio.filter(esArchivoMigracion))].sort();
  const enBase = new Set(aplicadas.map((m) => m.nombre));
  const enRepositorio = new Set(archivos);
  const pendientes = archivos.filter((archivo) => !enBase.has(archivo));
  const desconocidas = [...enBase].filter((nombre) => !enRepositorio.has(nombre)).sort();
  const ultima = [...aplicadas].sort((a, b) => a.nombre.localeCompare(b.nombre)).at(-1) ?? null;
  return {
    enRepositorio: archivos.length,
    aplicadas: enBase.size,
    pendientes,
    desconocidas,
    ultima,
    alDia: pendientes.length === 0 && desconocidas.length === 0,
  };
}

// ---------- Variables de entorno ----------

export type GrupoEntorno = 'base' | 'correo' | 'chrono' | 'tareas';

export interface RequisitoEntorno {
  id: string;
  grupo: GrupoEntorno;
  descripcion: string;
  requerido: boolean; // si falta, una parte de la app no funciona; si no, hay un valor por defecto
  // Basta con que UNA opción tenga todas sus variables: por ejemplo, Gmail (usuario y contraseña) o Resend.
  opciones: string[][];
}

const URL_SUPABASE = 'NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL';

// Las variables que lee la app en Vercel. No están las de los scripts locales ni las de GitHub Actions
// (RESPALDO_CLAVE, PG_BIN…): esas no existen en el servidor.
export const REQUISITOS_ENTORNO: RequisitoEntorno[] = [
  { id: 'postgres', grupo: 'base', descripcion: 'Conexión a Postgres', requerido: true, opciones: [['GYMLEAD_POSTGRES_URL']] },
  { id: 'supabase-url', grupo: 'base', descripcion: 'URL de Supabase', requerido: true, opciones: [[URL_SUPABASE]] },
  {
    id: 'supabase-publica',
    grupo: 'base',
    descripcion: 'Clave pública de Supabase',
    requerido: true,
    opciones: [['NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_PUBLISHABLE_KEY'], ['NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_ANON_KEY']],
  },
  {
    id: 'supabase-servicio',
    grupo: 'base',
    descripcion: 'Clave de servicio de Supabase',
    requerido: true,
    opciones: [['GYMLEAD_SUPABASE_SERVICE_ROLE_KEY']],
  },
  {
    id: 'correo',
    grupo: 'correo',
    descripcion: 'Envío de correos (Gmail o Resend)',
    requerido: true,
    opciones: [['GMAIL_USER', 'GMAIL_APP_PASSWORD'], ['RESEND_API_KEY']],
  },
  { id: 'resend-remitente', grupo: 'correo', descripcion: 'Remitente de Resend', requerido: false, opciones: [['RESEND_FROM']] },
  { id: 'contacto', grupo: 'correo', descripcion: 'Correo de contacto', requerido: false, opciones: [['CORREO_CONTACTO']] },
  { id: 'groq', grupo: 'chrono', descripcion: 'Clave de Groq (CHRONO)', requerido: true, opciones: [['GROQ_API_KEY']] },
  { id: 'groq-modelo', grupo: 'chrono', descripcion: 'Modelo de Groq', requerido: false, opciones: [['GROQ_MODELO']] },
  { id: 'chat-limite', grupo: 'chrono', descripcion: 'Límite diario de mensajes', requerido: false, opciones: [['CHAT_LIMITE_DIARIO']] },
  { id: 'cron', grupo: 'tareas', descripcion: 'Secreto de las tareas programadas', requerido: true, opciones: [['CRON_SECRET']] },
  {
    id: 'secreto-ip',
    grupo: 'tareas',
    descripcion: 'Secreto de los hashes del registro',
    requerido: false,
    opciones: [['REGISTRO_SECRETO_IP']],
  },
  { id: 'app-url', grupo: 'tareas', descripcion: 'URL pública de la app', requerido: false, opciones: [['APP_URL']] },
];

export interface VariableEntorno {
  nombre: string;
  configurada: boolean;
}

export interface RequisitoEvaluado {
  id: string;
  grupo: GrupoEntorno;
  descripcion: string;
  requerido: boolean;
  cumplido: boolean;
  variables: VariableEntorno[];
}

export interface EstadoEntorno {
  requisitos: RequisitoEvaluado[];
  faltanRequeridos: string[]; // ids de los requisitos obligatorios sin cumplir
  completo: boolean;
}

// `configurada` responde solo sí o no por nombre: el valor nunca entra a esta función.
export function evaluarEntorno(
  configurada: (nombre: string) => boolean,
  requisitos: RequisitoEntorno[] = REQUISITOS_ENTORNO,
): EstadoEntorno {
  const evaluados = requisitos.map((requisito) => {
    const nombres = [...new Set(requisito.opciones.flat())];
    const variables = nombres.map((nombre) => ({ nombre, configurada: configurada(nombre) }));
    const presente = new Set(variables.filter((v) => v.configurada).map((v) => v.nombre));
    return {
      id: requisito.id,
      grupo: requisito.grupo,
      descripcion: requisito.descripcion,
      requerido: requisito.requerido,
      cumplido: requisito.opciones.some((opcion) => opcion.every((nombre) => presente.has(nombre))),
      variables,
    };
  });
  const faltanRequeridos = evaluados.filter((r) => r.requerido && !r.cumplido).map((r) => r.id);
  return { requisitos: evaluados, faltanRequeridos, completo: faltanRequeridos.length === 0 };
}

// Una variable cuenta como configurada si tiene algo más que espacios.
export const tieneValor = (valor: string | undefined) => Boolean(valor?.trim());

// ---------- Despliegue ----------

export type EntornoVercel = 'production' | 'preview' | 'development';

export interface Despliegue {
  commit: string | null; // SHA completo
  commitCorto: string | null; // 7 caracteres, como en GitHub
  entorno: EntornoVercel | 'local'; // 'local' cuando no corre en Vercel
}

const ENTORNOS_VERCEL: readonly string[] = ['production', 'preview', 'development'];

export function datosDespliegue(sha: string | undefined, entorno: string | undefined): Despliegue {
  const commit = sha?.trim() && /^[0-9a-f]{7,40}$/i.test(sha.trim()) ? sha.trim().toLowerCase() : null;
  const valor = entorno?.trim() ?? '';
  return {
    commit,
    commitCorto: commit ? commit.slice(0, 7) : null,
    entorno: ENTORNOS_VERCEL.includes(valor) ? (valor as EntornoVercel) : 'local',
  };
}

// ---------- Tareas programadas ----------

export type NombreTarea = 'limpiar-autorizaciones';

export interface TareaProgramada {
  tarea: NombreTarea;
  ruta: string; // la de vercel.json
  horario: string; // cron en UTC, el mismo de vercel.json
  descripcion: string;
  cadaHoras: number; // cada cuánto debería correr
}

// Una prueba compara esta lista con vercel.json, así que no pueden separarse.
export const TAREAS_PROGRAMADAS: TareaProgramada[] = [
  {
    tarea: 'limpiar-autorizaciones',
    ruta: '/api/tareas/limpiar-autorizaciones',
    horario: '0 8 * * *',
    descripcion: 'Cuentas de menores sin autorización, registros de correo y auditoría antiguos',
    cadaHoras: 24,
  },
];

// Margen sobre la frecuencia antes de dar una tarea por atrasada (Vercel puede demorar la llamada unos minutos).
export const MARGEN_ATRASO_HORAS = 2;

export interface EjecucionTarea {
  tarea: string;
  iniciadaEn: string;
  terminadaEn: string;
  ok: boolean;
  resultado: Record<string, unknown>;
}

export type SaludTarea = 'ok' | 'con-avisos' | 'fallo' | 'atrasada' | 'sin-registro';

export interface EstadoTarea extends TareaProgramada {
  ultima: EjecucionTarea | null;
  duracionMs: number | null;
  salud: SaludTarea;
}

// 'fallo': la última ejecución terminó con error. 'atrasada': terminó bien pero hace más de cadaHoras + margen.
// 'con-avisos': terminó, pero algo quedó para reintentar (resultado.fallidas > 0).
export function evaluarTarea(tarea: TareaProgramada, ultima: EjecucionTarea | null, ahora: Date): EstadoTarea {
  if (!ultima) return { ...tarea, ultima: null, duracionMs: null, salud: 'sin-registro' };
  const inicio = Date.parse(ultima.iniciadaEn);
  const fin = Date.parse(ultima.terminadaEn);
  const duracionMs = Number.isFinite(inicio) && Number.isFinite(fin) ? Math.max(0, fin - inicio) : null;
  const horasDesde = Number.isFinite(inicio) ? (ahora.getTime() - inicio) / 3_600_000 : Infinity;
  let salud: SaludTarea;
  if (!ultima.ok) salud = 'fallo';
  else if (horasDesde > tarea.cadaHoras + MARGEN_ATRASO_HORAS) salud = 'atrasada';
  else if (Number(ultima.resultado.fallidas ?? 0) > 0) salud = 'con-avisos';
  else salud = 'ok';
  return { ...tarea, ultima, duracionMs, salud };
}

// Lo que se guarda si la tarea falla: solo el código o el nombre del error, recortado. Nunca el mensaje, que
// puede traer valores de la consulta.
export const LARGO_CODIGO_ERROR = 40;

export function codigoDeError(error: unknown): string {
  const objeto = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; name?: unknown };
  const candidato = typeof objeto.code === 'string' && objeto.code ? objeto.code : typeof objeto.name === 'string' ? objeto.name : '';
  const limpio = candidato.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, LARGO_CODIGO_ERROR);
  return limpio || 'Error';
}

// ---------- Base de datos ----------

export type NivelLatencia = 'buena' | 'aceptable' | 'lenta';

// SELECT 1 con la conexión ya abierta: mide el viaje de ida y vuelta, no el apretón de manos TLS.
export const LATENCIA_BUENA_MS = 100;
export const LATENCIA_ACEPTABLE_MS = 300;

export function nivelLatencia(ms: number): NivelLatencia {
  if (ms < LATENCIA_BUENA_MS) return 'buena';
  if (ms < LATENCIA_ACEPTABLE_MS) return 'aceptable';
  return 'lenta';
}

// Tablas cuyo tamaño se muestra: las de entrenamiento, las de cuenta y las del panel, más las cuentas de Auth.
export const TABLAS_PRINCIPALES = [
  'auth.users',
  'public.ejercicios',
  'public.sesiones',
  'public.series',
  'public.perfiles',
  'public.dias_entrenamiento',
  'public.chat_uso',
  'public.guia_usuario',
  'public.autorizaciones_tutor',
  'public.registro_intentos',
  'public.registro_correos',
  'public.limites_reenvio',
  'public.administradores',
  'public.auditoria_admin',
  'public.metas_admin',
  'public.tareas_ejecuciones',
  'public._migrations',
] as const;

export interface FilaTamanoTabla {
  tabla: string;
  bytes: number | null; // null si la tabla no existe en esa base
  filasAprox: number | null; // pg_class.reltuples: estimación de Postgres; -1 (nunca analizada) pasa a null
}

export interface TamanosTablas {
  tablas: FilaTamanoTabla[]; // de mayor a menor; las que no existen, al final
  totalTablas: number; // suma de las tablas listadas
  baseCompleta: number | null; // pg_database_size de toda la base
}

export function ordenarTamanos(filas: FilaTamanoTabla[], baseCompleta: number | null): TamanosTablas {
  const tablas = filas
    .map((fila) => ({
      tabla: fila.tabla,
      bytes: fila.bytes === null ? null : Math.max(0, Math.round(Number(fila.bytes))),
      filasAprox: fila.filasAprox === null || Number(fila.filasAprox) < 0 ? null : Math.round(Number(fila.filasAprox)),
    }))
    .sort((a, b) => (b.bytes ?? -1) - (a.bytes ?? -1) || a.tabla.localeCompare(b.tabla));
  const totalTablas = tablas.reduce((suma, fila) => suma + (fila.bytes ?? 0), 0);
  return { tablas, totalTablas, baseCompleta: baseCompleta === null ? null : Math.max(0, Math.round(Number(baseCompleta))) };
}

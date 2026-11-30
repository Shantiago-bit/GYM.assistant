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
  {
    id: 'ref-produccion',
    grupo: 'base',
    descripcion: 'Referencia del proyecto de producción (para saber qué base usa este despliegue)',
    requerido: false,
    opciones: [['PRODUCCION_SUPABASE_REF']],
  },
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

// ---------- Proyecto de Supabase en uso ----------

// Las vistas previas usan el proyecto de pruebas y producción el suyo. 'mezclada': la conexión a Postgres y la
// API (Auth, Storage) son de proyectos distintos. 'desconocida': falta PRODUCCION_SUPABASE_REF o no se pudo leer
// la referencia de las URLs.
export type BaseEnUso = 'produccion' | 'pruebas' | 'mezclada' | 'desconocida';

export interface ProyectoEnUso {
  base: BaseEnUso;
  referencia: string | null; // la de la conexión (o de la API); no es secreta: va en la URL pública de la app
}

// Referencia del proyecto de Supabase en una URL de Postgres (usuario "postgres.<ref>" del pooler o host
// "db.<ref>.supabase.co") o de la API ("https://<ref>.supabase.co"). La misma regla que scripts/respaldo/comun.mjs.
export function referenciaSupabase(texto: string | undefined): string | null {
  if (!texto) return null;
  try {
    const url = new URL(texto);
    const delUsuario = /^[^.]+\.([a-z0-9]{15,})$/.exec(decodeURIComponent(url.username))?.[1];
    if (delUsuario) return delUsuario;
    return /^(?:db\.)?([a-z0-9]{15,})\.supabase\.(?:co|com)$/.exec(url.hostname)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function proyectoEnUso(urlBase: string | undefined, urlApi: string | undefined, refProduccion: string | undefined): ProyectoEnUso {
  const deBase = referenciaSupabase(urlBase);
  const deApi = referenciaSupabase(urlApi);
  const referencia = deBase ?? deApi;
  const produccion = refProduccion?.trim() || null;
  if (deBase && deApi && deBase !== deApi) return { base: 'mezclada', referencia };
  if (!referencia || !produccion) return { base: 'desconocida', referencia };
  return { base: referencia === produccion ? 'produccion' : 'pruebas', referencia };
}

export const TEXTO_BASE_EN_USO: Record<BaseEnUso, string> = {
  produccion: 'Producción',
  pruebas: 'Pruebas (datos inventados)',
  mezclada: 'Mezclada: la base y la API son de proyectos distintos',
  desconocida: 'No se sabe (falta PRODUCCION_SUPABASE_REF)',
};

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

// ---------- Semáforo de la página /admin/sistema ----------

// verde: todo bien; ámbar: hay que mirarlo, pero la app funciona; rojo: algo no funciona o va a fallar.
export type Semaforo = 'verde' | 'ambar' | 'rojo';

const GRAVEDAD: Record<Semaforo, number> = { verde: 0, ambar: 1, rojo: 2 };

// El peor de los indicadores (sin indicadores, verde).
export const peorSemaforo = (estados: Semaforo[]): Semaforo =>
  estados.reduce<Semaforo>((peor, estado) => (GRAVEDAD[estado] > GRAVEDAD[peor] ? estado : peor), 'verde');

// Base: sin conexión, rojo; si responde, según la latencia (buena verde, aceptable ámbar, lenta rojo).
export function semaforoBase(base: { conectada: false } | { conectada: true; nivelLatencia: NivelLatencia }): Semaforo {
  if (!base.conectada) return 'rojo';
  return base.nivelLatencia === 'buena' ? 'verde' : base.nivelLatencia === 'aceptable' ? 'ambar' : 'rojo';
}

// Migraciones: pendientes es rojo (el código espera un esquema que la base no tiene); solo desconocidas, ámbar;
// si no se pudo comparar (sin base, sin carpeta o sin _migrations), ámbar.
export function semaforoMigraciones(migraciones: EstadoMigraciones | null): Semaforo {
  if (!migraciones) return 'ambar';
  if (migraciones.pendientes.length > 0) return 'rojo';
  return migraciones.desconocidas.length > 0 ? 'ambar' : 'verde';
}

// Tareas: fallo o atrasada, rojo; con avisos o sin registro, ámbar.
export function semaforoTarea(salud: SaludTarea): Semaforo {
  if (salud === 'ok') return 'verde';
  return salud === 'fallo' || salud === 'atrasada' ? 'rojo' : 'ambar';
}

// Despliegue: rojo si producción no usa la base de producción, si una vista previa usa la de producción (las
// pruebas tocarían datos reales) o si la base y la API son de proyectos distintos; ámbar si no se sabe.
export function semaforoDespliegue(entorno: Despliegue['entorno'], base: BaseEnUso): Semaforo {
  if (base === 'mezclada') return 'rojo';
  if (base === 'desconocida') return 'ambar';
  if (entorno === 'production') return base === 'produccion' ? 'verde' : 'rojo';
  if (entorno === 'preview') return base === 'pruebas' ? 'verde' : 'rojo';
  return 'verde';
}

// Variables: falta una obligatoria, rojo. Las opcionales tienen valor por defecto y no cambian el color.
export const semaforoEntorno = (entorno: Pick<EstadoEntorno, 'completo'>): Semaforo => (entorno.completo ? 'verde' : 'rojo');

// El color nunca va solo: cada indicador lleva también esta palabra.
export const TEXTO_SEMAFORO: Record<Semaforo, string> = { verde: 'Bien', ambar: 'Revisar', rojo: 'Falla' };

export const TEXTO_SALUD_TAREA: Record<SaludTarea, string> = {
  ok: 'Terminó bien',
  'con-avisos': 'Terminó con avisos',
  fallo: 'Falló',
  atrasada: 'Atrasada',
  'sin-registro': 'Sin ejecuciones registradas',
};

export const TEXTO_GRUPO_ENTORNO: Record<GrupoEntorno, string> = {
  base: 'Base de datos y Supabase',
  correo: 'Correo',
  chrono: 'CHRONO',
  tareas: 'Tareas y seguridad',
};

export const TEXTO_ENTORNO_VERCEL: Record<Despliegue['entorno'], string> = {
  production: 'Producción',
  preview: 'Vista previa',
  development: 'Desarrollo (Vercel)',
  local: 'Local (fuera de Vercel)',
};

// ---------- Formatos ----------

const UNIDADES_BYTES = ['B', 'kB', 'MB', 'GB', 'TB'];

// Como pg_size_pretty: múltiplos de 1024, con un decimal desde kB ("96 kB", "1,5 MB"). null → "—".
export function formatearBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  let valor = bytes;
  let unidad = 0;
  while (valor >= 1024 && unidad < UNIDADES_BYTES.length - 1) {
    valor /= 1024;
    unidad += 1;
  }
  const texto = unidad === 0 ? String(Math.round(valor)) : valor.toLocaleString('es-CO', { maximumFractionDigits: 1 });
  return `${texto} ${UNIDADES_BYTES[unidad]}`;
}

// Bogotá es UTC−5 todo el año (sin horario de verano).
const DESFASE_BOGOTA_HORAS = -5;

// "0 8 * * *" (UTC) → "Todos los días a las 3:00 (hora de Bogotá)". Solo entiende el caso diario de minuto y
// hora fijos; cualquier otro horario se muestra tal cual, en UTC.
export function textoHorario(cron: string): string {
  const partes = cron.trim().split(/\s+/);
  const [minuto, hora, dia, mes, semana] = partes;
  const fijo = (valor: string | undefined, maximo: number) => valor !== undefined && /^\d{1,2}$/.test(valor) && Number(valor) <= maximo;
  if (partes.length !== 5 || !fijo(minuto, 59) || !fijo(hora, 23) || dia !== '*' || mes !== '*' || semana !== '*') {
    return `Horario cron ${cron} (UTC)`;
  }
  const horaBogota = (Number(hora) + DESFASE_BOGOTA_HORAS + 24) % 24;
  return `Todos los días a las ${horaBogota}:${String(Number(minuto)).padStart(2, '0')} (hora de Bogotá)`;
}

// Duración legible: "850 ms", "2,5 s", "1 min 5 s".
export function formatearDuracion(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} s`;
  const minutos = Math.floor(ms / 60_000);
  const segundos = Math.round((ms % 60_000) / 1000);
  return segundos ? `${minutos} min ${segundos} s` : `${minutos} min`;
}

// Cifras del resultado de una tarea en palabras. Las claves conocidas tienen texto; las demás se omiten (el
// resultado solo guarda conteos, pero la página no muestra nada que no conozca).
export const TEXTO_RESULTADO_TAREA: Record<string, string> = {
  eliminadas: 'Cuentas eliminadas',
  fallidas: 'Pendientes de reintento',
  registrosCorreo: 'Registros de correo borrados',
  registrosAuditoria: 'Registros de auditoría borrados',
  ejecucionesBorradas: 'Ejecuciones antiguas borradas',
  error: 'Código del error',
};

export function cifrasResultado(resultado: Record<string, unknown>): { texto: string; valor: string }[] {
  return Object.entries(TEXTO_RESULTADO_TAREA)
    .filter(([clave]) => {
      // Los conteos tienen que ser números; solo el código del error es texto.
      const valor = resultado[clave];
      return clave === 'error' ? typeof valor === 'string' && valor !== '' : typeof valor === 'number' && Number.isFinite(valor);
    })
    .map(([clave, texto]) => {
      const valor = resultado[clave] as number | string;
      return { texto, valor: typeof valor === 'number' ? valor.toLocaleString('es-CO') : valor };
    });
}

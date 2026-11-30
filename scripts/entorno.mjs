// Qué proyecto de Supabase usa un script y freno para no escribir en PRODUCCIÓN por accidente.
//
// .env.local apunta al proyecto de pruebas (datos inventados). Producción está en .env.produccion.local y solo la
// cargan los comandos que terminan en ":produccion" (package.json), que además pasan --si-es-produccion. Así,
// un `npm run probar:flujo` o `npm run db:demo` nunca toca datos reales sin que se pida.
//
// La base de producción se reconoce por PRODUCCION_SUPABASE_REF (en .env.local): la referencia del proyecto, que
// no es secreta (va en la URL pública de la app).
import { referenciaDeProyecto } from './respaldo/comun.mjs';

export const BANDERA_PRODUCCION = '--si-es-produccion';

/** @param {Record<string, string | undefined>} [entorno] */
export const referenciaProduccion = (entorno = process.env) => entorno.PRODUCCION_SUPABASE_REF?.trim() || null;

/**
 * Proyectos de la conexión a Postgres y de la API de Supabase (Auth y Storage).
 * @param {Record<string, string | undefined>} [entorno]
 */
export const proyectosEnUso = (entorno = process.env) => ({
  base: referenciaDeProyecto(entorno.GYMLEAD_POSTGRES_URL),
  api: referenciaDeProyecto(entorno.NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL),
});

/**
 * Decide si el script puede seguir. Lanza un error si no se sabe cuál es producción, si la base y la API son de
 * proyectos distintos o si es producción sin la bandera.
 * @param {{ entorno?: Record<string, string | undefined>, argumentos?: string[], usaApi?: boolean }} [opciones]
 * @returns {{ esProduccion: boolean, referencia: string | null, argumentos: string[] }}
 */
export function revisarDestino({ entorno = process.env, argumentos = process.argv.slice(2), usaApi = false } = {}) {
  const produccion = referenciaProduccion(entorno);
  if (!produccion) {
    throw new Error(
      'Falta PRODUCCION_SUPABASE_REF en .env.local (la referencia del proyecto de producción, la parte de su URL antes de .supabase.co). Sin ella no se puede saber si esta base es la de producción.',
    );
  }
  const { base, api } = proyectosEnUso(entorno);
  if (usaApi && base && api && base !== api) {
    throw new Error(`La base (${base}) y la API de Supabase (${api}) son de proyectos distintos: revisa .env.local.`);
  }
  const esProduccion = base === produccion || (usaApi && api === produccion);
  const confirmado = argumentos.includes(BANDERA_PRODUCCION);
  if (esProduccion && !confirmado) {
    throw new Error(
      `Este comando escribe en la base de PRODUCCIÓN (${produccion}). Usa el proyecto de pruebas (.env.local) o, si de verdad es lo que quieres, el comando ":produccion" o la bandera ${BANDERA_PRODUCCION}.`,
    );
  }
  return {
    esProduccion,
    referencia: base ?? api,
    argumentos: argumentos.filter((argumento) => argumento !== BANDERA_PRODUCCION),
  };
}

/**
 * Para los scripts: revisa el destino, avisa en qué base va a trabajar y termina con código 1 si no puede seguir.
 * Devuelve los argumentos sin la bandera.
 * @param {string} nombre
 * @param {{ usaApi?: boolean }} [opciones]
 */
export function exigirDestinoSeguro(nombre, opciones = {}) {
  try {
    const { esProduccion, referencia, argumentos } = revisarDestino(opciones);
    console.log(`${nombre}: base ${esProduccion ? 'de PRODUCCIÓN' : 'de pruebas'} (${referencia ?? 'sin referencia de Supabase'}).`);
    return argumentos;
  } catch (error) {
    console.error(`${nombre}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

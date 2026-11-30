import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BotonComprobar } from '@/components/admin/BotonComprobar';
import { IndicadorSemaforo } from '@/components/admin/IndicadorSemaforo';
import { exigirAdminDePagina } from '@/lib/auth/admin';
import { estadoSistema } from '@/lib/dataService';
import {
  cifrasResultado,
  formatearBytes,
  formatearDuracion,
  peorSemaforo,
  semaforoBase,
  semaforoDespliegue,
  semaforoEntorno,
  semaforoMigraciones,
  semaforoTarea,
  TEXTO_BASE_EN_USO,
  TEXTO_ENTORNO_VERCEL,
  TEXTO_GRUPO_ENTORNO,
  TEXTO_SALUD_TAREA,
  textoHorario,
  type GrupoEntorno,
  type RequisitoEvaluado,
} from '@/lib/reglas/sistemaAdmin';

export const metadata: Metadata = { title: 'Sistema · Administración' };
// estadoSistema() no tiene caché: cada visita (y cada "Volver a comprobar") mide otra vez.
export const dynamic = 'force-dynamic';

const FECHA_HORA = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });
const HORA = new Intl.DateTimeFormat('es-CO', { timeStyle: 'medium', timeZone: 'America/Bogota' });
// Los TIMESTAMPTZ llegan como texto de Postgres ("2026-11-28 08:00:01+00"): se pasan a ISO para Date.
const fecha = (texto: string) => new Date(texto.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
const numero = (valor: number) => valor.toLocaleString('es-CO', { maximumFractionDigits: 1 });
const GRUPOS: GrupoEntorno[] = ['base', 'correo', 'chrono', 'tareas'];

function Tarjeta({ id, titulo, estado, children }: { id: string; titulo: string; estado?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="vidrio space-y-3 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="text-titulo-2 font-bold text-texto">
          {titulo}
        </h2>
        {estado}
      </div>
      {children}
    </section>
  );
}

function Dato({ termino, children }: { termino: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-borde py-1.5 last:border-b-0">
      <dt className="text-sm text-texto-suave">{termino}</dt>
      <dd className="text-sm font-semibold tabular-nums text-texto">{children}</dd>
    </div>
  );
}

// ✓ o ✗ de una variable: el símbolo es decorativo y el texto oculto dice lo mismo en palabras. Nunca el valor.
function MarcaVariable({ configurada }: { configurada: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={`inline-block w-5 text-center font-bold ${configurada ? 'text-exito' : 'text-peligro'}`}>
        {configurada ? '✓' : '✗'}
      </span>
      <span className="sr-only">{configurada ? 'Configurada' : 'Falta'}</span>
    </>
  );
}

function Requisito({ requisito }: { requisito: RequisitoEvaluado }) {
  const alternativas = requisito.variables.length > 1 && requisito.id !== 'correo';
  return (
    <li className="space-y-1 py-2">
      <p className="text-sm font-semibold text-texto">
        {requisito.descripcion}{' '}
        <span className="font-normal text-texto-suave">
          · {requisito.requerido ? 'obligatoria' : 'opcional'}
          {requisito.id === 'correo' ? ' · basta Gmail (usuario y contraseña) o Resend' : alternativas ? ' · basta una' : ''}
        </span>
        {requisito.requerido && !requisito.cumplido ? <span className="font-semibold text-peligro"> · Falta</span> : null}
      </p>
      <ul className="space-y-0.5">
        {requisito.variables.map((variable) => (
          <li key={variable.nombre} className="flex items-center gap-1 text-sm text-texto">
            <MarcaVariable configurada={variable.configurada} />
            <code className="break-all font-mono text-[0.8125rem]">{variable.nombre}</code>
          </li>
        ))}
      </ul>
    </li>
  );
}

// Estado técnico de la plataforma: base de datos, migraciones, tareas programadas, variables de entorno (solo si
// están o no, nunca su valor), despliegue y tamaño de las tablas. Lo ven los dos roles; no tiene acciones.
export default async function SistemaAdminPage() {
  await exigirAdminDePagina();
  const estado = await estadoSistema();
  const generado = new Date(estado.generadoEn);

  const semaforos = {
    base: semaforoBase(estado.base),
    migraciones: semaforoMigraciones(estado.migraciones),
    tareas: peorSemaforo(estado.tareas.map((tarea) => semaforoTarea(tarea.salud))),
    entorno: semaforoEntorno(estado.entorno),
    despliegue: semaforoDespliegue(estado.despliegue.entorno, estado.proyecto.base),
  };
  const general = peorSemaforo(Object.values(semaforos));
  const { base, migraciones, despliegue, proyecto, tamanos } = estado;

  return (
    <>
      <section aria-labelledby="titulo-sistema" className="space-y-3">
        <h1 id="titulo-sistema" className="text-titulo-1 font-bold">
          Sistema
        </h1>
        <p className="text-base text-[color:var(--admin-texto-claro-suave)]">
          Estado técnico de la plataforma: base de datos, migraciones, tareas programadas, variables de entorno y
          despliegue. Las variables solo muestran si están configuradas, nunca su valor.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
            Estado general: <IndicadorSemaforo estado={general} />
          </p>
          <p className="text-sm text-[color:var(--admin-texto-claro-suave)]">
            Comprobado el <time dateTime={estado.generadoEn}>{FECHA_HORA.format(generado)}</time> (hora de Bogotá).
          </p>
        </div>
        <BotonComprobar generadoEn={estado.generadoEn} horaTexto={HORA.format(generado)} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Tarjeta
          id="titulo-base"
          titulo="Base de datos"
          estado={<IndicadorSemaforo estado={semaforos.base} detalle={base.conectada ? `latencia ${base.nivelLatencia}` : 'sin conexión'} />}
        >
          {base.conectada ? (
            <dl>
              <Dato termino="Latencia (SELECT 1)">{numero(base.latenciaMs)} ms</Dato>
              <Dato termino="Versión de Postgres">{base.version}</Dato>
              {tamanos?.baseCompleta != null ? <Dato termino="Tamaño de la base">{formatearBytes(tamanos.baseCompleta)}</Dato> : null}
            </dl>
          ) : (
            <p className="text-sm text-texto">La base no respondió: {base.error}</p>
          )}
          <p className="text-sm text-texto-suave">Latencia buena: menos de 100 ms; aceptable: menos de 300 ms.</p>
        </Tarjeta>

        <Tarjeta
          id="titulo-migraciones"
          titulo="Migraciones"
          estado={
            <IndicadorSemaforo
              estado={semaforos.migraciones}
              detalle={
                !migraciones
                  ? 'no se pudo comprobar'
                  : migraciones.alDia
                    ? 'al día'
                    : migraciones.pendientes.length > 0
                      ? `${migraciones.pendientes.length} pendiente${migraciones.pendientes.length === 1 ? '' : 's'}`
                      : 'hay migraciones que no están en el repositorio'
              }
            />
          }
        >
          {migraciones ? (
            <>
              <dl>
                <Dato termino="Aplicadas">
                  {migraciones.aplicadas} de {migraciones.enRepositorio} del repositorio
                </Dato>
                {migraciones.ultima ? (
                  <Dato termino="Última aplicada">
                    <code className="break-all font-mono text-[0.8125rem]">{migraciones.ultima.nombre}</code>
                    <span className="block font-normal text-texto-suave">{FECHA_HORA.format(fecha(migraciones.ultima.aplicadaEn))}</span>
                  </Dato>
                ) : null}
              </dl>
              {migraciones.pendientes.length > 0 ? (
                <div>
                  <h3 className="text-sm font-semibold text-texto">Pendientes (falta correr npm run db:migrar)</h3>
                  <ul className="mt-1 list-disc pl-5 text-sm text-texto">
                    {migraciones.pendientes.map((nombre) => (
                      <li key={nombre}>
                        <code className="break-all font-mono text-[0.8125rem]">{nombre}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {migraciones.desconocidas.length > 0 ? (
                <div>
                  <h3 className="text-sm font-semibold text-texto">Aplicadas que no están en este despliegue</h3>
                  <ul className="mt-1 list-disc pl-5 text-sm text-texto">
                    {migraciones.desconocidas.map((nombre) => (
                      <li key={nombre}>
                        <code className="break-all font-mono text-[0.8125rem]">{nombre}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-texto">{estado.migracionesError}</p>
          )}
        </Tarjeta>

        <Tarjeta id="titulo-tareas" titulo="Tareas programadas" estado={<IndicadorSemaforo estado={semaforos.tareas} />}>
          {!estado.tareasRegistradas && base.conectada ? (
            <p className="text-sm text-texto">La tabla tareas_ejecuciones no existe todavía: falta aplicar la migración M18.</p>
          ) : null}
          <ul className="space-y-4">
            {estado.tareas.map((tarea) => {
              const cifras = tarea.ultima ? cifrasResultado(tarea.ultima.resultado) : [];
              return (
                <li key={tarea.tarea} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-texto">
                      <code className="font-mono text-[0.9375rem]">{tarea.ruta}</code>
                    </h3>
                    <IndicadorSemaforo estado={semaforoTarea(tarea.salud)} detalle={TEXTO_SALUD_TAREA[tarea.salud]} />
                  </div>
                  <p className="text-sm text-texto-suave">
                    {tarea.descripcion}. {textoHorario(tarea.horario)}.
                  </p>
                  {tarea.ultima ? (
                    <dl>
                      <Dato termino="Última ejecución">{FECHA_HORA.format(fecha(tarea.ultima.iniciadaEn))}</Dato>
                      <Dato termino="Duración">{formatearDuracion(tarea.duracionMs)}</Dato>
                      {cifras.map((cifra) => (
                        <Dato key={cifra.texto} termino={cifra.texto}>
                          {cifra.valor}
                        </Dato>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-sm text-texto">Todavía no hay ninguna ejecución registrada.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </Tarjeta>

        <Tarjeta
          id="titulo-despliegue"
          titulo="Despliegue"
          estado={
            <IndicadorSemaforo
              estado={semaforos.despliegue}
              detalle={
                semaforos.despliegue === 'rojo'
                  ? despliegue.entorno === 'preview' && proyecto.base === 'produccion'
                    ? 'la vista previa usa la base de producción'
                    : 'la base no corresponde a este entorno'
                  : undefined
              }
            />
          }
        >
          <dl>
            <Dato termino="Entorno">{TEXTO_ENTORNO_VERCEL[despliegue.entorno]}</Dato>
            <Dato termino="Base de datos">
              {TEXTO_BASE_EN_USO[proyecto.base]}
              {proyecto.referencia ? (
                <code className="block font-mono text-[0.8125rem] font-normal text-texto-suave">{proyecto.referencia}</code>
              ) : null}
            </Dato>
            <Dato termino="Commit">
              {despliegue.commitCorto ? (
                <code className="font-mono" title={despliegue.commit ?? undefined}>
                  {despliegue.commitCorto}
                </code>
              ) : (
                'Sin datos (fuera de Vercel)'
              )}
            </Dato>
          </dl>
        </Tarjeta>
      </div>

      <section aria-labelledby="titulo-variables" className="vidrio space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="titulo-variables" className="text-titulo-2 font-bold text-texto">
            Variables de entorno
          </h2>
          <IndicadorSemaforo
            estado={semaforos.entorno}
            detalle={
              estado.entorno.completo
                ? 'las obligatorias están configuradas'
                : `falta${estado.entorno.faltanRequeridos.length === 1 ? '' : 'n'} ${estado.entorno.faltanRequeridos.length} obligatoria${estado.entorno.faltanRequeridos.length === 1 ? '' : 's'}`
            }
          />
        </div>
        <p className="text-sm text-texto-suave">
          <span aria-hidden="true">✓</span> configurada · <span aria-hidden="true">✗</span> falta. Solo se comprueba si existe en este
          despliegue; el valor nunca se lee ni se muestra. Las opcionales tienen un valor por defecto.
        </p>
        <div className="grid gap-6 lg:grid-cols-2">
          {GRUPOS.map((grupo) => (
            <div key={grupo}>
              <h3 className="text-base font-semibold text-texto">{TEXTO_GRUPO_ENTORNO[grupo]}</h3>
              <ul className="divide-y divide-borde">
                {estado.entorno.requisitos
                  .filter((requisito) => requisito.grupo === grupo)
                  .map((requisito) => (
                    <Requisito key={requisito.id} requisito={requisito} />
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="titulo-tamanos" className="vidrio space-y-3 p-5 sm:p-6">
        <h2 id="titulo-tamanos" className="text-titulo-2 font-bold text-texto">
          Tamaño de las tablas
        </h2>
        {tamanos ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-left text-sm">
              <caption className="sr-only">Tamaño de las tablas principales, de mayor a menor</caption>
              <thead>
                <tr className="border-b border-borde">
                  <th scope="col" className="px-3 py-2 font-semibold text-texto">Tabla</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold text-texto">Tamaño (con índices)</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold text-texto">Filas (estimadas)</th>
                </tr>
              </thead>
              <tbody>
                {tamanos.tablas.map((fila) => (
                  <tr key={fila.tabla} className="border-b border-borde">
                    <th scope="row" className="px-3 py-2 font-normal text-texto">
                      <code className="font-mono text-[0.8125rem]">{fila.tabla}</code>
                    </th>
                    <td className="px-3 py-2 text-right tabular-nums text-texto">{fila.bytes === null ? 'No existe' : formatearBytes(fila.bytes)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-texto">{fila.filasAprox === null ? '—' : numero(fila.filasAprox)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className="px-3 py-2 font-semibold text-texto">
                    Total de estas tablas
                  </th>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-texto">{formatearBytes(tamanos.totalTablas)}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-sm text-texto">Sin conexión con la base.</p>
        )}
        <p className="text-sm text-texto-suave">
          Las filas son la estimación de Postgres (se actualiza al analizar la tabla): «—» si aún no la ha calculado.
        </p>
      </section>
    </>
  );
}

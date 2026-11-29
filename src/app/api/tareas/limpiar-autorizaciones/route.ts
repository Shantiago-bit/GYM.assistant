import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { DIAS_RETENCION_AUDITORIA, DIAS_RETENCION_REGISTRO_CORREOS, DIAS_RETENCION_TAREAS } from '@/lib/config/gym';
import {
  borrarAuditoriaAntigua,
  borrarEjecucionesAntiguas,
  borrarRegistrosDeCorreoAntiguos,
  eliminarCuentaConDatos,
  listarCuentasParaLimpiar,
  registrarEjecucionTarea,
} from '@/lib/dataService';
import { codigoDeError } from '@/lib/reglas/sistemaAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TAREA = 'limpiar-autorizaciones';

const huella = (texto: string) => createHash('sha256').update(texto).digest();

// Vercel Cron llama con "Authorization: Bearer <CRON_SECRET>". Se comparan huellas de igual largo en tiempo
// constante.
function autorizado(request: Request, secreto: string): boolean {
  const recibido = request.headers.get('authorization') ?? '';
  return timingSafeEqual(huella(recibido), huella(`Bearer ${secreto}`));
}

// Guarda la ejecución en tareas_ejecuciones (sección Sistema del panel). Si no se puede guardar, la tarea no
// falla por eso: solo queda el aviso en los logs.
async function registrar(iniciadaEn: Date, ok: boolean, resultado: Record<string, string | number | boolean | null>) {
  try {
    await registrarEjecucionTarea({ tarea: TAREA, iniciadaEn, terminadaEn: new Date(), ok, resultado });
  } catch (error) {
    console.error(`Limpieza: no se pudo registrar la ejecución (${codigoDeError(error)}).`);
  }
}

// Tarea programada diaria (vercel.json): elimina las cuentas de menores cuyo tutor rechazó la solicitud o no
// respondió a tiempo (con su perfil, sus solicitudes y su foto) y borra los registros de correos con más de
// DIAS_RETENCION_REGISTRO_CORREOS días, la auditoría del panel con más de DIAS_RETENCION_AUDITORIA días y su
// propio registro de ejecuciones con más de DIAS_RETENCION_TAREAS días. En los logs y en el registro solo quedan
// los conteos (o, si falla, el código del error).
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET?.trim();
  if (!secreto) {
    return NextResponse.json({ ok: false, error: 'CRON_SECRET no está configurado.' }, { status: 503 });
  }
  if (!autorizado(request, secreto)) {
    return NextResponse.json({ ok: false, error: 'No autorizado.' }, { status: 401 });
  }

  const iniciadaEn = new Date();
  try {
    const cuentas = await listarCuentasParaLimpiar();
    let eliminadas = 0;
    for (const cuenta of cuentas) {
      try {
        await eliminarCuentaConDatos(cuenta);
        eliminadas += 1;
      } catch {
        // Se reintenta en la próxima ejecución.
      }
    }
    const fallidas = cuentas.length - eliminadas;
    const registrosCorreo = await borrarRegistrosDeCorreoAntiguos(DIAS_RETENCION_REGISTRO_CORREOS);
    const registrosAuditoria = await borrarAuditoriaAntigua(DIAS_RETENCION_AUDITORIA);
    const ejecucionesBorradas = await borrarEjecucionesAntiguas(DIAS_RETENCION_TAREAS);
    const datos = { eliminadas, fallidas, registrosCorreo, registrosAuditoria, ejecucionesBorradas };
    console.log(
      `Limpieza: ${eliminadas} cuentas eliminadas, ${fallidas} pendientes de reintento, ${registrosCorreo} registros de correo, ${registrosAuditoria} de auditoría y ${ejecucionesBorradas} ejecuciones antiguas borrados.`,
    );
    await registrar(iniciadaEn, true, datos);
    return NextResponse.json({ ok: true, datos }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const codigo = codigoDeError(error);
    console.error(`Limpieza: falló (${codigo}).`);
    await registrar(iniciadaEn, false, { error: codigo });
    return NextResponse.json({ ok: false, error: 'La limpieza falló.' }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}

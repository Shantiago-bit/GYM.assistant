import { crearCliente } from './conexion.mjs';

const TABLAS = ['ejercicios', 'sesiones', 'series'];
// Tablas por cuenta que solo usa el servidor: deben existir, con RLS y sin permisos públicos.
const TABLAS_DE_CUENTA = [
  'chat_uso',
  'guia_usuario',
  'perfiles',
  'autorizaciones_tutor',
  'registro_intentos',
  'registro_correos',
  'limites_reenvio',
  'dias_entrenamiento',
  'administradores',
  'auditoria_admin',
  'metas_admin',
  'tareas_ejecuciones',
];
const RESTRICCIONES = [
  'ejercicios_nombre_minimo',
  'ejercicios_tipo_valido',
  'ejercicios_rango_valido',
  'ejercicios_meta_valida',
  'ejercicios_peso_segun_tipo',
  'sesiones_fecha_no_futura',
  'series_numero_positivo',
  'series_reps_no_neg',
  'series_peso_no_neg',
  'series_unica_por_sesion',
];
const INDICES_UNICOS = [
  'ux_ejercicios_nombre',
  'ux_sesiones_prueba_por_ejercicio',
  'series_unica_por_sesion',
];

const INSERTAR_EJERCICIO = `
  INSERT INTO ejercicios (usuario_id, nombre, tipo, rango_min, rango_max, peso_ref_gramos, meta_reps)
  VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`;
const INSERTAR_SESION = `
  INSERT INTO sesiones (ejercicio_id, fecha, es_prueba)
  VALUES ($1, CURRENT_DATE, $2) RETURNING id`;
const INSERTAR_SERIE = `
  INSERT INTO series (sesion_id, numero, reps, peso_gramos) VALUES ($1, $2, $3, $4)`;

// VERIFICAR_BD_URL apunta a otra base (por ejemplo, una restaurada desde un respaldo); si falta, la de .env.local.
const cliente = crearCliente(process.env.VERIFICAR_BD_URL || undefined);
let fallas = 0;

function reportar(correcto, descripcion) {
  console.log(`${correcto ? 'OK   ' : 'FALLA'} ${descripcion}`);
  if (!correcto) {
    fallas += 1;
  }
}

async function debeFallar(descripcion, codigo, restriccion, sql, valores) {
  await cliente.query('SAVEPOINT caso');
  try {
    await cliente.query(sql, valores);
    reportar(false, `${descripcion}: se aceptó y debía rechazarse`);
  } catch (error) {
    const correcto = error.code === codigo && (!restriccion || error.constraint === restriccion);
    reportar(correcto, `${descripcion}: ${error.code} (${error.constraint ?? 'sin restricción'})`);
  }
  await cliente.query('ROLLBACK TO SAVEPOINT caso');
}

try {
  await cliente.connect();

  console.log('1. Objetos');
  const objetos = await cliente.query(
    `SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND relname = ANY($1)`,
    [[...TABLAS, 'v_ejercicios']],
  );
  const existentes = new Set(objetos.rows.map((fila) => fila.relname));
  for (const nombre of [...TABLAS, 'v_ejercicios']) {
    reportar(existentes.has(nombre), `existe ${nombre}`);
  }

  console.log('2. Filas');
  for (const tabla of TABLAS) {
    const { rows } = await cliente.query(`SELECT COUNT(*)::int AS total FROM ${tabla}`);
    console.log(`     ${tabla}: ${rows[0].total}`);
  }

  console.log('3. Restricciones e índices únicos');
  const restricciones = await cliente.query(
    'SELECT conname FROM pg_constraint WHERE conname = ANY($1)',
    [RESTRICCIONES],
  );
  const hallados = new Set(restricciones.rows.map((fila) => fila.conname));
  for (const nombre of RESTRICCIONES) {
    reportar(hallados.has(nombre), `restricción ${nombre}`);
  }
  const indices = await cliente.query(
    `SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
     WHERE i.indisunique AND c.relname = ANY($1)`,
    [INDICES_UNICOS],
  );
  const indicesHallados = new Set(indices.rows.map((fila) => fila.relname));
  for (const nombre of INDICES_UNICOS) {
    reportar(indicesHallados.has(nombre), `índice único ${nombre}`);
  }

  console.log('4. Seguridad');
  const rls = await cliente.query(
    `SELECT relname, relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND relname = ANY($1)`,
    [[...TABLAS, ...TABLAS_DE_CUENTA]],
  );
  const conRls = new Map(rls.rows.map((fila) => [fila.relname, fila.relrowsecurity]));
  for (const tabla of [...TABLAS, ...TABLAS_DE_CUENTA]) {
    reportar(conRls.has(tabla), `tabla ${tabla} existe`);
    reportar(conRls.get(tabla) === true, `RLS activo en ${tabla}`);
  }
  // La guía interactiva guarda su estado por recorrido en un objeto JSON.
  const columnasGuia = await cliente.query(
    `SELECT column_name, data_type FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'guia_usuario'`,
  );
  const tipos = new Map(columnasGuia.rows.map((fila) => [fila.column_name, fila.data_type]));
  reportar(tipos.get('recorridos') === 'jsonb', 'guia_usuario.recorridos es JSONB');
  reportar(tipos.has('oferta_vista_en') && tipos.has('actualizado_en'), 'guia_usuario tiene oferta_vista_en y actualizado_en');
  // "Tu semana": el lunes de la semana cuya tarjeta cerró la persona (M16).
  const semanaCerrada = await cliente.query(
    `SELECT data_type, is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'perfiles' AND column_name = 'semana_cerrada'`,
  );
  reportar(
    semanaCerrada.rows[0]?.data_type === 'date' && semanaCerrada.rows[0]?.is_nullable === 'YES',
    'perfiles.semana_cerrada es DATE y admite nulos',
  );
  // Preferencia "Animaciones" (M17): nivel con CHECK y vibración, los dos con valor por defecto.
  const animacion = await cliente.query(
    `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'perfiles' AND column_name IN ('nivel_animacion', 'vibracion')`,
  );
  const columnaAnimacion = new Map(animacion.rows.map((fila) => [fila.column_name, fila]));
  reportar(
    columnaAnimacion.get('nivel_animacion')?.is_nullable === 'NO' &&
      String(columnaAnimacion.get('nivel_animacion')?.column_default).includes('completas') &&
      columnaAnimacion.get('vibracion')?.data_type === 'boolean',
    'perfiles.nivel_animacion (por defecto completas) y perfiles.vibracion existen',
  );
  const checkAnimacion = await cliente.query(
    `SELECT 1 FROM pg_constraint WHERE conname = 'perfiles_nivel_animacion_valido' AND conrelid = 'public.perfiles'::regclass`,
  );
  reportar(checkAnimacion.rowCount === 1, 'perfiles.nivel_animacion solo admite completas, suaves o minimas');
  const permisos = await cliente.query(
    `SELECT grantee, table_name FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated') AND table_name = ANY($1)`,
    [[...TABLAS, ...TABLAS_DE_CUENTA, 'v_ejercicios', '_migrations']],
  );
  reportar(permisos.rowCount === 0, `sin permisos para anon ni authenticated (${permisos.rowCount})`);

  console.log('5. Integridad (transacción con ROLLBACK)');
  await cliente.query('BEGIN');
  try {
    const { rows: cuentas } = await cliente.query(
      'SELECT id FROM auth.users ORDER BY created_at LIMIT 2',
    );
    const [cuenta, otraCuenta] = cuentas.map((fila) => fila.id);

    if (!cuenta) {
      throw new Error('Se necesita al menos una cuenta en auth.users.');
    }

    const { rows: creado } = await cliente.query(INSERTAR_EJERCICIO, [
      cuenta, 'Verif Press', 'peso', 8, 12, 50000, 12,
    ]);
    const ejercicioId = creado[0].id;
    reportar(Boolean(ejercicioId), 'a) crear ejercicio Verif Press');

    await debeFallar('b) nombre repetido en la misma cuenta', '23505', 'ux_ejercicios_nombre', INSERTAR_EJERCICIO, [
      cuenta, 'verif press', 'peso', 8, 12, 50000, 12,
    ]);
    if (otraCuenta) {
      await cliente.query('SAVEPOINT otra_cuenta');
      await cliente.query(INSERTAR_EJERCICIO, [otraCuenta, 'verif press', 'peso', 8, 12, 50000, 12]);
      await cliente.query('ROLLBACK TO SAVEPOINT otra_cuenta');
      reportar(true, 'b) mismo nombre en otra cuenta');
    }
    await debeFallar('b) ejercicio sin dueño', '23502', null, INSERTAR_EJERCICIO, [
      null, 'Verif B', 'peso', 8, 12, 50000, 12,
    ]);
    await debeFallar('c) peso sin referencia', '23514', 'ejercicios_peso_segun_tipo', INSERTAR_EJERCICIO, [
      cuenta, 'Verif C', 'peso', 8, 12, null, 12,
    ]);
    await debeFallar('d) calistenia con peso', '23514', 'ejercicios_peso_segun_tipo', INSERTAR_EJERCICIO, [
      cuenta, 'Verif D', 'calistenia', 8, 15, 50000, 15,
    ]);
    // Con el rango invertido ninguna meta es válida, y Postgres evalúa los CHECK en orden alfabético:
    // salta primero ejercicios_meta_valida. ejercicios_rango_valido se aísla con rango_min 0.
    await debeFallar('e) rango invertido', '23514', 'ejercicios_meta_valida', INSERTAR_EJERCICIO, [
      cuenta, 'Verif E', 'peso', 12, 8, 50000, 12,
    ]);
    await debeFallar('e) rango con mínimo 0', '23514', 'ejercicios_rango_valido', INSERTAR_EJERCICIO, [
      cuenta, 'Verif E2', 'peso', 0, 8, 50000, 8,
    ]);

    const { rows: sesion } = await cliente.query(INSERTAR_SESION, [ejercicioId, true]);
    const sesionId = sesion[0].id;
    await debeFallar(
      'f) segunda prueba inicial',
      '23505',
      'ux_sesiones_prueba_por_ejercicio',
      INSERTAR_SESION,
      [ejercicioId, true],
    );

    await debeFallar('g) serie con reps -1', '23514', 'series_reps_no_neg', INSERTAR_SERIE, [
      sesionId, 1, -1, 50000,
    ]);
    await cliente.query(INSERTAR_SERIE, [sesionId, 1, 10, 50000]);
    await debeFallar('g) serie con número repetido', '23505', 'series_unica_por_sesion', INSERTAR_SERIE, [
      sesionId, 1, 10, 50000,
    ]);

    // La auditoría del panel es solo de inserción: ni se edita ni se borra lo reciente (P0001 = RAISE EXCEPTION).
    const { rows: auditoria } = await cliente.query(
      `INSERT INTO auditoria_admin (admin_id, accion, detalle) VALUES (NULL, 'exportar_csv', '{"prueba": true}') RETURNING id`,
    );
    await debeFallar('h) auditoría: no se puede editar', 'P0001', null,
      `UPDATE auditoria_admin SET accion = 'ver_usuario' WHERE id = $1`, [auditoria[0].id]);
    await debeFallar('h) auditoría: no se borra lo de menos de un año', 'P0001', null,
      'DELETE FROM auditoria_admin WHERE id = $1', [auditoria[0].id]);

    // Registro de las tareas programadas (M18): solo tareas conocidas y el fin nunca antes del inicio.
    const INSERTAR_EJECUCION =
      'INSERT INTO tareas_ejecuciones (tarea, iniciada_en, terminada_en, ok, resultado) VALUES ($1, $2, $3, $4, $5)';
    await cliente.query('SAVEPOINT ejecucion');
    await cliente.query(INSERTAR_EJECUCION, ['limpiar-autorizaciones', '2026-11-28T08:00:00Z', '2026-11-28T08:00:02Z', true, '{"eliminadas": 0}']);
    await cliente.query('ROLLBACK TO SAVEPOINT ejecucion');
    reportar(true, 'i) registrar una ejecución de limpiar-autorizaciones');
    await debeFallar('i) tarea desconocida', '23514', 'tareas_ejecuciones_tarea_check', INSERTAR_EJECUCION,
      ['otra-tarea', '2026-11-28T08:00:00Z', '2026-11-28T08:00:02Z', true, '{}']);
    await debeFallar('i) termina antes de empezar', '23514', 'tareas_ejecuciones_orden', INSERTAR_EJECUCION,
      ['limpiar-autorizaciones', '2026-11-28T08:00:02Z', '2026-11-28T08:00:00Z', true, '{}']);
  } finally {
    await cliente.query('ROLLBACK');
  }
} catch (error) {
  console.error('FALLA de ejecución:', error.message);
  fallas += 1;
} finally {
  await cliente.end().catch(() => {});
}

// Correo: solo si están definidas (sin mostrar su valor). En local suelen faltar: el envío real usa las de Vercel.
console.log('6. Variables de correo (informativo)');
for (const nombre of ['GMAIL_USER', 'GMAIL_APP_PASSWORD']) {
  console.log(`INFO  ${nombre} ${process.env[nombre]?.trim() ? 'definida' : 'no definida en este entorno'}`);
}

console.log(`Total de fallas: ${fallas}`);
process.exitCode = fallas > 0 ? 1 : 0;

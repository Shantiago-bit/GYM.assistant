export const RANGO_PESO: [number, number] = [8, 12];        // rango objetivo por defecto, peso (RN-05)
export const RANGO_CALISTENIA: [number, number] = [8, 15];  // rango objetivo por defecto, calistenia

// Rango sugerido según el enfoque; hipertrofia coincide con los rangos por defecto.
export const RANGOS_POR_ENFOQUE = {
  fuerza: { peso: [3, 5], calistenia: [3, 6] },
  hipertrofia: { peso: RANGO_PESO, calistenia: RANGO_CALISTENIA },
  resistencia: { peso: [15, 20], calistenia: [15, 25] },
} as const satisfies Record<string, Record<string, readonly [number, number]>>;

export const RIR_SALTO_DOBLE = 3;      // RIR mínimo en todas las series para duplicar el incremento
export const REDUCCION_DESCARGA = 0.1; // bajar 10 % tras dos sesiones seguidas bajo el mínimo
export const INCREMENTO_PESO_GRAMOS = 2500;                 // 2,5 kg (RN-06)
export const INCREMENTO_PESO_ALTO_GRAMOS = 5000;            // 5 kg desde el umbral (RN-06)
export const UMBRAL_PESO_ALTO_GRAMOS = 50000;               // 50 kg
export const ZONA_HORARIA = 'America/Bogota';
export const LIMITE_LISTADO = 500;

// Chat con CHRONO (Groq, plan gratuito): el plan limita los tokens por minuto de toda la app, así que se
// acota lo que se envía en cada pedido además de los mensajes por cuenta y día.
export const CHAT_MODELO = 'openai/gpt-oss-120b'; // GROQ_MODELO lo cambia si Groq lo retira
export const CHAT_LIMITE_DIARIO = 40;          // mensajes por cuenta y día (CHAT_LIMITE_DIARIO lo cambia)
export const CHAT_MAX_MENSAJES = 12;           // historial que se envía en cada pedido
export const CHAT_MAX_CARACTERES = 2000;       // largo máximo de un mensaje de la persona
export const CHAT_MAX_VUELTAS = 6;             // consultas a herramientas por respuesta
export const CHAT_MAX_SESIONES = 5;            // sesiones por ejercicio que ve el asistente

// Perfil y registro.
// La Ley 1581 de 2012 de Colombia exige la autorización del representante legal para tratar datos de
// menores de 18 años. Por debajo de esta edad se pide la autorización de la mamá, el papá o el tutor;
// se puede subir a 18 sin tocar nada más.
export const EDAD_MINIMA_SIN_AUTORIZACION = 12;
export const EDAD_MINIMA_REGISTRO = 8;          // por debajo no se crea la cuenta, ni con autorización
export const MAX_INTENTOS_NOMBRE_OFENSIVO = 5;  // al llegar aquí se cancela el registro
export const BLOQUEO_REGISTRO_MINUTOS = 30;
export const VIGENCIA_AUTORIZACION_DIAS = 7;
export const MAX_REENVIOS_TUTOR_DIA = 3;
export const FOTO_MAX_BYTES = 2 * 1024 * 1024;  // 2 MB
export const FOTO_LADO_PX = 512;
export const DIAS_PR_NUEVO = 7;                 // un récord de los últimos 7 días se marca "Nuevo"

// Opciones de género del perfil (los valores coinciden con la columna perfiles.genero).
export const OPCIONES_GENERO = [
  { valor: 'hombre', texto: 'Hombre' },
  { valor: 'mujer', texto: 'Mujer' },
  { valor: 'otro', texto: 'Otro' },
  { valor: 'prefiero_no_decir', texto: 'Prefiero no decirlo' },
] as const;

// Correo: retención del registro de envíos y reenvíos de la confirmación.
export const DIAS_RETENCION_REGISTRO_CORREOS = 30;
export const MAX_REENVIOS_CONFIRMACION_HORA = 5; // por conexión (hash de la IP)
export const ESPERA_REENVIO_SEGUNDOS = 60;       // entre dos reenvíos a una misma cuenta

// Días de entrenamiento y racha (ISO: 1 = lunes … 7 = domingo).
export const DIAS_ENTRENAMIENTO_POR_DEFECTO = [1, 2, 3, 4, 5, 6]; // lunes a sábado, lo que contaba la racha antes
export const RACHA_CUENTA_DIAS_EXTRA = true;      // entrenar un día de descanso suma 1 a la racha
// Los días extra cuentan desde esta fecha (cuando empezó la regla): así ninguna racha existente cambió al
// desplegarla (antes, un domingo con sesión no sumaba).
export const RACHA_DIAS_EXTRA_DESDE = '2026-11-12';

// Panel de administración (/admin).
export const ADMIN_INACTIVIDAD_MINUTOS = 30;       // cierre de sesión por inactividad en /admin
export const ADMIN_AVISO_INACTIVIDAD_SEGUNDOS = 60; // aviso antes de cerrar (WCAG 2.2.1: tiempo ajustable)
export const ADMIN_META_ACTIVAS_POR_DEFECTO = 50;  // meta mensual de personas activas si no hay una guardada
export const ADMIN_CACHE_SEGUNDOS = 300;           // las estadísticas del panel se recalculan cada 5 minutos
export const DIAS_RETENCION_TAREAS = 90;           // la tarea Cron borra su propio registro (tareas_ejecuciones)
export const DIAS_RETENCION_AUDITORIA = 365;       // la tarea Cron borra la auditoría más antigua
export const ADMIN_ESPERA_CORREO_PRUEBA_SEGUNDOS = 60; // un correo de prueba por minuto y por cuenta de administración
// Umbral de anonimato: un nombre de ejercicio solo aparece en el panel si lo usan al menos estas cuentas distintas.
export const UMBRAL_ANONIMATO = 3;
export const ADMIN_TOP_EJERCICIOS = 10;            // cuántos ejercicios muestra el ranking de /admin/entrenamiento

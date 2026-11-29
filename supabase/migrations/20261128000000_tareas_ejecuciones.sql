-- M18: registro de las tareas programadas (Vercel Cron), para la sección Sistema del panel (Parte 3F).
-- Una fila por ejecución autorizada: cuándo empezó y terminó, si terminó bien y sus cifras (cuántas cuentas se
-- eliminaron, cuántos registros se borraron…). resultado nunca lleva datos personales ni mensajes de error
-- completos: solo conteos y, si falló, un código corto. La propia tarea borra las filas de más de 90 días.
-- Como las demás tablas del servidor: RLS activo, sin políticas y sin permisos para anon ni authenticated.

CREATE TABLE tareas_ejecuciones (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tarea         TEXT NOT NULL CHECK (tarea IN ('limpiar-autorizaciones')),
  iniciada_en   TIMESTAMPTZ NOT NULL,
  terminada_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ok            BOOLEAN NOT NULL,
  resultado     JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT tareas_ejecuciones_orden CHECK (terminada_en >= iniciada_en)
);

-- La última ejecución de cada tarea (DISTINCT ON … ORDER BY iniciada_en DESC) y la limpieza por antigüedad.
CREATE INDEX idx_tareas_ejecuciones_tarea ON tareas_ejecuciones (tarea, iniciada_en DESC);

ALTER TABLE tareas_ejecuciones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON tareas_ejecuciones FROM anon, authenticated;

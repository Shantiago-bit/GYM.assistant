// Aviso fijo en las vistas previas de Vercel: usan el proyecto de pruebas de Supabase (datos inventados), así que
// lo que se cree ahí no llega a producción. Solo aparece con VERCEL_ENV=preview; en producción y en local, nada.
export function AvisoVistaPrevia({ entorno = process.env.VERCEL_ENV }: { entorno?: string | undefined }) {
  if (entorno !== 'preview') return null;
  return (
    <p
      role="note"
      className="pointer-events-none fixed left-1/2 top-2 z-[60] -translate-x-1/2 rounded-full lg:bottom-3 lg:left-3 lg:top-auto lg:translate-x-0 border border-aviso bg-aviso-suave px-3 py-1 text-sm font-semibold text-aviso shadow-suave"
    >
      Vista previa · datos de prueba
    </p>
  );
}

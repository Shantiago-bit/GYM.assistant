import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typedRoutes: true,
  // src/lib/db/conexion.ts lo lee con fs, así que Vercel no lo incluye por sí solo.
  // La sección Sistema del panel lista supabase/migrations para compararla con las aplicadas.
  outputFileTracingIncludes: {
    '/**': ['./supabase/ca.crt'],
    '/admin/sistema': ['./supabase/migrations/*.sql'],
    '/api/admin/sistema': ['./supabase/migrations/*.sql'],
  },
  // "Mi progreso" pasó a ser el Museo: los enlaces viejos (marcadores, guía, CHRONO) siguen funcionando. La
  // consulta (?desde=&hasta=) se conserva.
  async redirects() {
    return [{ source: '/gym/resumen', destination: '/gym/museo', permanent: true }];
  },
};

export default nextConfig;

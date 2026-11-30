// Freno de los scripts: el proyecto de pruebas es lo normal y producción solo con --si-es-produccion.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BANDERA_PRODUCCION, proyectosEnUso, revisarDestino } from '../../scripts/entorno.mjs';

const PROD = 'aaaaaaaaaaaaaaaaaaaa';
const PRUEBAS = 'bbbbbbbbbbbbbbbbbbbb';
const pooler = (ref: string, puerto = 6543) => `postgresql://postgres.${ref}:clave@aws-0-us-east-1.pooler.supabase.com:${puerto}/postgres`;
const entorno = (base: string, api: string, extra: Record<string, string | undefined> = {}) => ({
  PRODUCCION_SUPABASE_REF: PROD,
  GYMLEAD_POSTGRES_URL: pooler(base),
  NEXT_PUBLIC_GYMLEAD_GYMLEADSUPABASE_URL: `https://${api}.supabase.co`,
  ...extra,
});

describe('revisarDestino', () => {
  it('en el proyecto de pruebas sigue sin pedir nada', () => {
    expect(revisarDestino({ entorno: entorno(PRUEBAS, PRUEBAS), argumentos: ['--correo', 'a@example.com'], usaApi: true })).toEqual({
      esProduccion: false,
      referencia: PRUEBAS,
      argumentos: ['--correo', 'a@example.com'],
    });
  });

  it('en producción se niega sin la bandera', () => {
    expect(() => revisarDestino({ entorno: entorno(PROD, PROD), argumentos: [] })).toThrow(/PRODUCCIÓN/);
  });

  it('con la bandera sigue y la quita de los argumentos', () => {
    expect(revisarDestino({ entorno: entorno(PROD, PROD), argumentos: ['asignar', BANDERA_PRODUCCION, 'a@example.com'] })).toEqual({
      esProduccion: true,
      referencia: PROD,
      argumentos: ['asignar', 'a@example.com'],
    });
  });

  it('los scripts que usan la API (Auth) también frenan si solo la API es de producción, y si base y API no coinciden', () => {
    expect(() => revisarDestino({ entorno: entorno(PRUEBAS, PROD), argumentos: [], usaApi: true })).toThrow(/proyectos distintos/);
    // Sin usar la API, solo cuenta la base.
    expect(revisarDestino({ entorno: entorno(PRUEBAS, PROD), argumentos: [] }).esProduccion).toBe(false);
  });

  it('sin PRODUCCION_SUPABASE_REF no se arriesga', () => {
    expect(() => revisarDestino({ entorno: entorno(PRUEBAS, PRUEBAS, { PRODUCCION_SUPABASE_REF: undefined }), argumentos: [] })).toThrow(
      /Falta PRODUCCION_SUPABASE_REF/,
    );
  });

  it('proyectosEnUso lee la base y la API', () => {
    expect(proyectosEnUso(entorno(PRUEBAS, PROD))).toEqual({ base: PRUEBAS, api: PROD });
  });
});

describe('los comandos', () => {
  const raiz = path.resolve(__dirname, '..', '..');
  const paquete = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')) as { scripts: Record<string, string> };

  it('los scripts que escriben pasan por el freno', () => {
    for (const archivo of ['migrar.mjs', 'admin.mjs', 'limpiar-prueba.mjs', 'cargar-demo.ts', 'probar-flujo.ts']) {
      expect(fs.readFileSync(path.join(raiz, 'scripts', archivo), 'utf8'), archivo).toContain('exigirDestinoSeguro(');
    }
  });

  it('solo los comandos ":produccion" (y los de solo lectura de producción) cargan .env.produccion.local', () => {
    for (const [nombre, comando] of Object.entries(paquete.scripts)) {
      if (!comando.includes('.env.produccion.local')) continue;
      const permitido = nombre.endsWith(':produccion') || ['db:respaldar', 'correo:historial'].includes(nombre);
      expect(permitido, nombre).toBe(true);
      // Producción va después de .env.local, para que sus valores ganen.
      expect(comando.indexOf('.env.local'), nombre).toBeLessThan(comando.indexOf('.env.produccion.local'));
    }
    for (const nombre of ['db:migrar:produccion', 'admin:asignar:produccion', 'admin:quitar:produccion']) {
      expect(paquete.scripts[nombre], nombre).toContain(BANDERA_PRODUCCION);
    }
    for (const nombre of ['dev', 'db:migrar', 'probar:flujo', 'db:demo', 'db:limpiar', 'admin:asignar']) {
      expect(paquete.scripts[nombre], nombre).not.toContain('produccion');
    }
  });
});

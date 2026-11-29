'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Boton } from '@/components/ui/Boton';

// "Volver a comprobar" de /admin/sistema: estadoSistema() no tiene caché, así que basta con volver a pedir la
// página al servidor (router.refresh) para medir otra vez la base, las migraciones y las tareas. Cuando llega la
// respuesta nueva (cambia `generadoEn`), lo anuncia en una región viva.
export function BotonComprobar({ generadoEn, horaTexto }: { generadoEn: string; horaTexto: string }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [anuncio, setAnuncio] = useState('');
  const pedido = useRef<string | null>(null);

  useEffect(() => {
    if (pedido.current !== null && pedido.current !== generadoEn) {
      setAnuncio(`Comprobado de nuevo a las ${horaTexto}.`);
      pedido.current = null;
    }
  }, [generadoEn, horaTexto]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* aria-disabled y no disabled: el botón conserva el foco mientras comprueba. */}
      <Boton
        variante="secundario"
        aria-disabled={pendiente}
        aria-busy={pendiente}
        onClick={() => {
          if (pendiente) return;
          pedido.current = generadoEn;
          setAnuncio('');
          iniciar(() => router.refresh());
        }}
      >
        {pendiente ? 'Comprobando…' : 'Volver a comprobar'}
      </Boton>
      <p role="status" className="text-sm text-texto-suave">
        {anuncio}
      </p>
    </div>
  );
}

import { TEXTO_SEMAFORO, type Semaforo } from '@/lib/reglas/sistemaAdmin';

// Indicador verde, ámbar o rojo de /admin/sistema. El color nunca va solo (WCAG 1.4.1): lleva un punto con otra
// forma en cada estado y la palabra ("Bien", "Revisar", "Falla"). Solo tokens de color.
const ESTILOS: Record<Semaforo, { caja: string; punto: string; forma: string }> = {
  verde: { caja: 'bg-exito-suave text-exito', punto: 'bg-exito', forma: 'rounded-full' },
  ambar: { caja: 'bg-aviso-suave text-aviso', punto: 'bg-aviso', forma: 'rotate-45 rounded-[1px]' },
  rojo: { caja: 'bg-peligro-suave text-peligro', punto: 'bg-peligro', forma: 'rounded-[1px]' },
};

export function IndicadorSemaforo({ estado, detalle }: { estado: Semaforo; detalle?: string | undefined }) {
  const estilo = ESTILOS[estado];
  return (
    <span
      data-semaforo={estado}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${estilo.caja}`}
    >
      <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 ${estilo.punto} ${estilo.forma}`} />
      <span>
        {TEXTO_SEMAFORO[estado]}
        {detalle ? <span className="font-normal">{` · ${detalle}`}</span> : null}
      </span>
    </span>
  );
}

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { revisarBasico, revisarConAxe } from '@/test/accesibilidad';
import { AvisoVistaPrevia } from './AvisoVistaPrevia';

describe('AvisoVistaPrevia', () => {
  it('en una vista previa avisa que los datos son de prueba, sin bloquear clics', async () => {
    const { container } = render(<AvisoVistaPrevia entorno="preview" />);
    const aviso = screen.getByRole('note');
    expect(aviso).toHaveTextContent('Vista previa · datos de prueba');
    expect(aviso.className).toContain('pointer-events-none');
    expect(revisarBasico(container)).toEqual([]);
    expect(await revisarConAxe(container)).toEqual([]);
  });

  it('en producción, en desarrollo y en local no aparece', () => {
    for (const entorno of ['production', 'development', undefined]) {
      const { container, unmount } = render(<AvisoVistaPrevia entorno={entorno} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

import { useState } from 'react';

/** Recolhe textos longos para o que está dentro do conjunto aparecer sem rolar muito. */
export function Synopsis({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 320;
  return (
    <div className="synopsis">
      <p className={long && !open ? 'clamped' : ''}>{text || 'Sem sinopse.'}</p>
      {long && (
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Mostrar menos' : 'Ler a sinopse toda'}
        </button>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Botão que abre uma caixinha de ações; fecha com Esc, clique fora ou escolha. */
export function Menu({ label, button, className, children }: { label: string; button: ReactNode; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="menu" ref={box}>
      <button type="button" className={className} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>{button}</button>
      {open && <div className="menu-box" onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}

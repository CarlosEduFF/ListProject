import type { PointerEvent as ReactPointerEvent } from 'react';

export type Drop = (dragged: number, target: number, after: boolean) => void;

/** No toque, é preciso segurar um instante: sem isso não daria para rolar a página. */
const HOLD = 300;
/** Com o mouse, até aqui ainda é um clique. */
const SLACK = 6;
/** Faixa no topo e no fim da tela que faz a página rolar durante o arrasto. */
const EDGE = 80;

let dragging = false;
// registrado desde o começo: acrescentado no meio do gesto, o navegador rolaria a página assim mesmo
if (typeof window !== 'undefined') window.addEventListener('touchmove', (e) => dragging && e.preventDefault(), { passive: false });

/** Clicar, segurar e arrastar um card até outro do mesmo quadro; os cards precisam de data-id. */
export function startDrag(down: ReactPointerEvent<HTMLElement>, onDrop: Drop) {
  if (dragging || !down.isPrimary || down.button !== 0 || (down.target as Element).closest('.badges')) return;
  const card = down.currentTarget;
  const touch = down.pointerType !== 'mouse';
  const start = { x: down.clientX, y: down.clientY, scroll: window.scrollY };
  let { x, y } = start;
  let active = false;
  let over: { el: HTMLElement; after: boolean } | null = null;
  let frame = 0;

  const mark = (next: typeof over) => {
    over?.el.classList.remove('drop-before', 'drop-after');
    over = next;
    over?.el.classList.add(over.after ? 'drop-after' : 'drop-before');
  };

  const follow = () => {
    card.style.translate = `${x - start.x}px ${y - start.y + window.scrollY - start.scroll}px`;
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('li.card[data-id]');
    if (!el || el === card) return mark(null);
    const box = el.getBoundingClientRect();
    mark({ el, after: x > box.left + box.width / 2 });
  };

  const scroll = () => {
    const step = y < EDGE ? -12 : y > window.innerHeight - EDGE ? 12 : 0;
    if (step) {
      window.scrollBy(0, step);
      follow();
    }
    frame = requestAnimationFrame(scroll);
  };

  const begin = () => {
    active = dragging = true;
    card.classList.add('dragging');
    window.getSelection()?.removeAllRanges();
    follow();
    frame = requestAnimationFrame(scroll);
  };
  const timer = touch ? window.setTimeout(begin, HOLD) : 0;

  const move = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return;
    x = e.clientX;
    y = e.clientY;
    if (active) return follow();
    if (Math.hypot(x - start.x, y - start.y) <= SLACK) return;
    // mexeu antes de completar a espera: a pessoa está rolando a página
    if (touch) end();
    else begin();
  };

  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const end = (drop = false) => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key);
    window.removeEventListener('contextmenu', menu, true);
    if (!active) return;
    const target = over;
    mark(null);
    dragging = false;
    card.classList.remove('dragging');
    card.style.translate = '';
    // soltar não pode valer como clique e abrir a obra
    window.addEventListener('click', swallow, true);
    window.setTimeout(() => window.removeEventListener('click', swallow, true));
    if (drop && target) onDrop(Number(card.dataset.id), Number(target.el.dataset.id), target.after);
  };
  const up = (e: PointerEvent) => e.pointerId === down.pointerId && end(true);
  const cancel = (e: PointerEvent) => e.pointerId === down.pointerId && end();
  const key = (e: KeyboardEvent) => e.key === 'Escape' && end();
  // o menu do toque demorado atrapalharia o arrasto
  const menu = (e: Event) => touch && swallow(e);

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key);
  window.addEventListener('contextmenu', menu, true);
}

import { Icon } from './Icons.tsx';

/** Seta para subir um nível; o rótulo diz para onde vai. */
export function BackButton({ to, onClick }: { to: string; onClick: () => void }) {
  return (
    <button type="button" className="back" aria-label={`Voltar para ${to}`} title={`Voltar para ${to}`} onClick={onClick}>
      <Icon name="back" />
    </button>
  );
}

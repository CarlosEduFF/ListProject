import { useState } from 'react';

const INSIDE_SET = ['Temporadas', 'Filmes', 'OVAs', 'Especiais', 'Subséries'];

interface Props {
  value: string;
  onChange: (section: string) => void;
  /** grupos que já existem no lugar onde a obra vai ficar */
  existing: string[];
  insideSet: boolean;
}

/** Barra de grupos: um toque escolhe; "Novo grupo" deixa criar o seu. */
export function SectionPicker({ value, onChange, existing, insideSet }: Props) {
  const [creating, setCreating] = useState(false);
  const options = [...new Set([...existing, ...(insideSet ? INSIDE_SET : []), value])].filter(Boolean);
  const pick = (section: string) => {
    setCreating(false);
    onChange(section);
  };

  return (
    <fieldset>
      <legend>Grupo</legend>
      <div className="chips" role="group" aria-label="Grupo">
        {['', ...options].map((s) => (
          <button type="button" key={s} aria-pressed={!creating && value === s} onClick={() => pick(s)}>{s || 'Nenhum'}</button>
        ))}
        <button type="button" aria-pressed={creating} onClick={() => { setCreating(true); onChange(''); }}>+ Novo grupo</button>
      </div>
      {creating && (
        <input autoFocus maxLength={60} aria-label="Nome do novo grupo" placeholder="Nome do grupo" value={value}
          onChange={(e) => onChange(e.target.value)} />
      )}
    </fieldset>
  );
}

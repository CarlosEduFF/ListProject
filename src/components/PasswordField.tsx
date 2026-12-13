import { useId, useState } from 'react';
import { Icon } from './Icons.tsx';

interface Props {
  label: string;
  name: string;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
  required?: boolean;
}

export function PasswordField({ label, name, autoComplete, minLength, required = true }: Props) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="password">
        <input id={id} name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} maxLength={200} required={required} />
        <button type="button" aria-label="Mostrar senha" aria-pressed={visible} title={visible ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => setVisible(!visible)}>
          <Icon name={visible ? 'eyeOff' : 'eye'} />
        </button>
      </span>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { PasswordField } from '../components/PasswordField.tsx';
import type { User } from '../types.ts';

type Mode = 'login' | 'register' | 'forgot';

const TITLE: Record<Mode, string> = { login: 'Entrar', register: 'Criar conta', forgot: 'Recuperar senha' };

// lombadas de uma estante: as acesas são o que já foi visto
const SPINES = [78, 92, 64, 100, 84, 70, 96, 60, 88, 74, 98, 66, 82, 90];

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <section className="pitch">
        <h1>O que você já viu, e o que ainda falta.</h1>
        <p>Listas de animes, filmes, séries e livros, com temporadas agrupadas e um link para compartilhar.</p>
        <div className="spines" aria-hidden="true">
          {SPINES.map((height, i) => <i key={i} className={i < 9 ? 'lit' : ''} style={{ height: `${height}%` }} />)}
        </div>
      </section>
      <section className="panel">{children}</section>
    </main>
  );
}

export function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  function go(next: Mode) {
    setMode(next);
    setError('');
    setDone(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget);
    if (mode === 'forgot' && data.get('password') !== data.get('repeat')) return setError('As duas senhas não são iguais.');
    setBusy(true);
    const body = Object.fromEntries(data);
    try {
      if (mode === 'forgot') {
        await api('POST', '/auth/reset', body);
        go('login');
        setDone(true);
      } else onUser(await api<User>('POST', `/auth/${mode}`, body));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <form key={mode} onSubmit={submit}>
        <h2>{TITLE[mode]}</h2>
        {mode === 'forgot' && <p className="muted">Informe o e-mail da conta, a sua palavra secreta e a senha nova.</p>}
        {mode === 'register' && <label>Nome<input name="name" required maxLength={60} autoComplete="name" /></label>}
        <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
        {mode === 'forgot' ? (
          <>
            <PasswordField label="Palavra secreta" name="word" autoComplete="current-password" />
            <PasswordField label="Senha nova" name="password" minLength={8} autoComplete="new-password" />
            <PasswordField label="Repita a senha" name="repeat" minLength={8} autoComplete="new-password" />
          </>
        ) : (
          <PasswordField label="Senha" name="password" minLength={mode === 'register' ? 8 : 1}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
        )}
        {mode === 'register' && (
          <>
            <PasswordField label="Palavra secreta" name="word" minLength={6} autoComplete="new-password" />
            <p className="muted">É com ela que você cria uma senha nova se esquecer a atual. Escolha algo que só você saiba.</p>
          </>
        )}
        {mode === 'login' && <button type="button" className="link start" onClick={() => go('forgot')}>Esqueci minha senha</button>}
        {done && <p className="success" role="status">Senha redefinida. Entre com a senha nova.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{mode === 'forgot' ? 'Redefinir senha' : TITLE[mode]}</button>
        <button type="button" className="link" onClick={() => go(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Criar uma conta' : mode === 'register' ? 'Já tenho conta' : 'Voltar para entrar'}
        </button>
      </form>
    </AuthLayout>
  );
}

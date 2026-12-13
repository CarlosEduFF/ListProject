import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { User } from '../types.ts';

export function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      onUser(await api<User>('POST', register ? '/auth/register' : '/auth/login', body));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="auth">
      <h1>O que você já viu, e o que ainda falta.</h1>
      <p>Monte listas de animes, filmes, séries ou livros, agrupe temporadas e compartilhe com quem quiser.</p>
      <form onSubmit={submit}>
        {register && <label>Nome<input name="name" required maxLength={60} autoComplete="name" /></label>}
        <label>E-mail<input name="email" type="email" required autoComplete="email" /></label>
        <label>
          Senha
          <input name="password" type="password" required minLength={register ? 8 : 1} autoComplete={register ? 'new-password' : 'current-password'} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary">{register ? 'Criar conta' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setRegister(!register); setError(''); }}>
          {register ? 'Já tenho conta' : 'Criar uma conta'}
        </button>
      </form>
    </main>
  );
}

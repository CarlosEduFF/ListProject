import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from '../components/BackButton.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { Icon } from '../components/Icons.tsx';
import { PasswordField } from '../components/PasswordField.tsx';
import type { User } from '../types.ts';

interface Stats { lists: number; hasWord: boolean; total: number; done: number }

export function Account({ user, onUser, onLogout }: { user: User; onUser: (u: User) => void; onLogout: () => void }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [email, setEmail] = useState(user.email);
  const [profile, setProfile] = useState({ error: '', ok: '' });
  const [password, setPassword] = useState({ error: '', ok: '' });

  useEffect(() => {
    api<Stats>('GET', '/me/stats').then(setStats).catch(() => {});
  }, []);

  const [word, setWord] = useState({ error: '', ok: '' });

  async function saveWord(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await api('POST', '/me/word', Object.fromEntries(new FormData(form)));
      form.reset();
      setWord({ error: '', ok: 'Palavra secreta salva.' });
      setStats((s) => s && { ...s, hasWord: true });
    } catch (e) {
      setWord({ error: (e as Error).message, ok: '' });
    }
  }

  async function saveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      onUser(await api<User>('PATCH', '/me', Object.fromEntries(new FormData(e.currentTarget))));
      setProfile({ error: '', ok: 'Dados salvos.' });
    } catch (e) {
      setProfile({ error: (e as Error).message, ok: '' });
    }
  }

  async function savePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (data.next !== data.repeat) return setPassword({ error: 'As duas senhas novas não são iguais.', ok: '' });
    try {
      await api('POST', '/me/password', data);
      form.reset();
      setPassword({ error: '', ok: 'Senha alterada. Os outros aparelhos foram desconectados.' });
    } catch (e) {
      setPassword({ error: (e as Error).message, ok: '' });
    }
  }

  return (
    <main className="account">
      <header className="who">
        <BackButton to="Minhas listas" onClick={() => navigate('/')} />
        <Avatar name={user.name} large />
        <div>
          <h1>{user.name}</h1>
          <p className="muted">{user.email}</p>
        </div>
      </header>

      {stats && (
        <dl className="stats">
          <div><dt>Listas</dt><dd>{stats.lists}</dd></div>
          <div><dt>Itens</dt><dd>{stats.total}</dd></div>
          <div><dt>Concluídos</dt><dd>{stats.done}</dd></div>
        </dl>
      )}

      <form className="box" onSubmit={saveProfile}>
        <h2>Seus dados</h2>
        <label>Nome<input name="name" required maxLength={60} autoComplete="name" defaultValue={user.name} /></label>
        <label>E-mail<input name="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {email.trim().toLowerCase() !== user.email && <PasswordField label="Senha atual, para trocar o e-mail" name="password" autoComplete="current-password" />}
        {profile.error && <p className="error" role="alert">{profile.error}</p>}
        {profile.ok && <p className="success" role="status">{profile.ok}</p>}
        <button className="primary start">Salvar dados</button>
      </form>

      <form className="box" onSubmit={savePassword}>
        <h2>Trocar senha</h2>
        <PasswordField label="Senha atual" name="current" autoComplete="current-password" />
        <PasswordField label="Senha nova" name="next" autoComplete="new-password" minLength={8} />
        <PasswordField label="Repita a senha nova" name="repeat" autoComplete="new-password" minLength={8} />
        {password.error && <p className="error" role="alert">{password.error}</p>}
        {password.ok && <p className="success" role="status">{password.ok}</p>}
        <button className="primary start">Salvar senha</button>
      </form>

      <form className="box" onSubmit={saveWord}>
        <h2>Palavra secreta</h2>
        <p className={stats && !stats.hasWord ? 'error' : 'muted'}>
          {stats && !stats.hasWord
            ? 'Você ainda não definiu a sua. Sem ela não dá para recuperar a senha se você esquecer.'
            : 'Usada para criar uma senha nova se você esquecer a atual.'}
        </p>
        <PasswordField label="Nova palavra secreta" name="word" minLength={6} autoComplete="new-password" />
        <PasswordField label="Senha atual" name="password" autoComplete="current-password" />
        {word.error && <p className="error" role="alert">{word.error}</p>}
        {word.ok && <p className="success" role="status">{word.ok}</p>}
        <button className="primary start">Salvar palavra</button>
      </form>

      <button onClick={onLogout}><Icon name="logout" />Sair da conta</button>
    </main>
  );
}

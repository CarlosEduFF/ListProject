import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from '../components/BackButton.tsx';
import { Browser } from '../components/Browser.tsx';
import { Icon } from '../components/Icons.tsx';
import { Menu } from '../components/Menu.tsx';
import { PasswordField } from '../components/PasswordField.tsx';
import { createKeys, lock, newRecoveryCode, seal, unlock, type Header } from '../vault/crypto.ts';
import { openSession, TITLE, type Session, type Stored } from '../vault/session.ts';
import type { ListDetail } from '../types.ts';

type Step =
  | { name: 'loading' | 'create' | 'locked' | 'recover' | 'delete' }
  | { name: 'password'; first: boolean }
  /** mostra o código novo; só grava depois que a pessoa diz que guardou */
  | { name: 'code'; code: string; save: () => Promise<void> };

export function Secret() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [step, setStep] = useState<Step>({ name: 'loading' });
  const [stored, setStored] = useState<Stored | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [list, setList] = useState<ListDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<Stored | null>('GET', '/me/vault')
      .then((found) => { setStored(found); setStep({ name: found ? 'locked' : 'create' }); })
      .catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  // sair da página tranca a lista
  useEffect(() => session?.close, [session]);

  async function run(task: () => Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function open(key: CryptoKey, vault: Stored) {
    const next = await openSession(key, vault);
    setSession(next);
    setList(next.detail());
  }

  function close() {
    setSession(null);
    setList(null);
    setError('');
    setParams({});
    load();
  }

  const value = (e: FormEvent<HTMLFormElement>, name: string) => String(new FormData(e.currentTarget).get(name) ?? '');
  function newPassword(e: FormEvent<HTMLFormElement>) {
    const password = value(e, 'password');
    if (password !== value(e, 'again')) throw new Error('As duas senhas não são iguais.');
    return password;
  }

  function submit(task: (e: FormEvent<HTMLFormElement>) => () => Promise<unknown>) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      // os campos são lidos agora: depois de uma espera o formulário já não está no evento
      run(async () => task(e)());
    };
  }

  const create = submit((e) => {
    const password = newPassword(e);
    return async () => {
      const { key, header, code } = await createKeys(password);
      const data = await seal(key, { topics: [], works: [] });
      setStep({
        name: 'code', code,
        save: async () => {
          const { version } = await api<{ version: number }>('PUT', '/me/vault', { version: 0, header, data });
          await open(key, { version, header, data });
          setStep({ name: 'locked' });
        },
      });
    };
  });

  const enter = submit((e) => {
    const password = value(e, 'password');
    return async () => open(await unlock(stored!.header, password, 'password'), stored!);
  });

  const recover = submit((e) => {
    const code = value(e, 'code');
    return async () => {
      await open(await unlock(stored!.header, code, 'recovery'), stored!);
      setStep({ name: 'password', first: true });
    };
  });

  const changePassword = submit((e) => {
    const password = newPassword(e);
    return async () => {
      const header: Header = { ...session!.header(), password: await lock(session!.key, password, 'password') };
      await session!.rekey(header);
      setStep({ name: 'locked' });
    };
  });

  const changeCode = () =>
    run(async () => {
      const code = newRecoveryCode();
      const recovery = await lock(session!.key, code, 'recovery');
      setStep({
        name: 'code', code,
        save: async () => {
          await session!.rekey({ ...session!.header(), recovery });
          setStep({ name: 'locked' });
        },
      });
    });

  const destroy = submit((e) => {
    const password = value(e, 'password');
    return async () => {
      await api('DELETE', '/me/vault', { password });
      setStep({ name: 'loading' });
      close();
    };
  });

  const alert = error && <p className="error" role="alert">{error}</p>;
  const back = <BackButton to="Minhas listas" onClick={() => navigate('/')} />;
  const twice = (
    <>
      <PasswordField label="Senha da lista secreta" name="password" autoComplete="new-password" minLength={8} />
      <PasswordField label="Repita a senha" name="again" autoComplete="new-password" minLength={8} />
    </>
  );

  if (!window.isSecureContext)
    return <main>{back}<p className="error" role="alert">A lista secreta só funciona num endereço seguro (https ou localhost).</p></main>;

  if (step.name === 'code')
    return (
      <main className="vault">
        <h1>Guarde o código de recuperação</h1>
        <p>Ele é a única forma de abrir a lista se você esquecer a senha, e não será mostrado de novo. Quem tiver o código consegue abrir.</p>
        <p className="vault-code">{step.code}</p>
        <button type="button" onClick={() => run(() => navigator.clipboard.writeText(step.code))}>Copiar código</button>
        <form onSubmit={submit(() => step.save)}>
          <label className="inline"><input type="checkbox" required />Guardei o código em um lugar seguro</label>
          {alert}
          <button className="primary" disabled={busy}>Continuar</button>
          <button type="button" onClick={() => (session ? setStep({ name: 'locked' }) : load())}>Cancelar</button>
        </form>
      </main>
    );

  if (session && step.name === 'password')
    return (
      <main className="vault">
        <h1>Nova senha da lista secreta</h1>
        {step.first && <p>O código abriu a lista. Defina uma senha nova.</p>}
        <form key="password" onSubmit={changePassword}>
          {twice}
          {alert}
          <button className="primary" disabled={busy}>Salvar senha</button>
          <button type="button" onClick={() => setStep({ name: 'locked' })}>{step.first ? 'Agora não' : 'Cancelar'}</button>
        </form>
      </main>
    );

  if (step.name === 'delete')
    return (
      <main className="vault">
        <h1>Excluir a lista secreta</h1>
        <p>Tudo o que está nela será apagado, sem volta. Para confirmar, digite a senha da sua <strong>conta</strong>.</p>
        <form key="delete" onSubmit={destroy}>
          <PasswordField label="Senha da conta" name="password" autoComplete="current-password" />
          {alert}
          <button className="danger" disabled={busy}>Excluir para sempre</button>
          <button type="button" onClick={() => { setError(''); setStep({ name: 'locked' }); }}>Cancelar</button>
        </form>
      </main>
    );

  if (session && list)
    return (
      <main>
        <div className="row title">
          {!params.has('obra') && back}
          <h1>{TITLE}</h1>
          <button className="push" onClick={close}><Icon name="eyeOff" />Trancar</button>
          <Menu label="Opções da lista secreta" className="icon" button={<Icon name="more" />}>
            <button onClick={() => setStep({ name: 'password', first: false })}>Trocar a senha</button>
            <button onClick={changeCode}>Gerar novo código de recuperação</button>
            <button className="danger" onClick={() => setStep({ name: 'delete' })}>Excluir lista secreta</button>
          </Menu>
        </div>
        {alert}
        <Browser list={list} reload={async () => setList(session.detail())} />
      </main>
    );

  return (
    <main className="vault">
      {back}
      <h1>{TITLE}</h1>
      {step.name === 'loading' && !error && <p className="muted">Carregando...</p>}
      {step.name === 'loading' && alert}
      {step.name === 'create' && (
        <>
          <p>Tudo o que você puser aqui é criptografado no seu aparelho antes de ser salvo. Use uma senha diferente da senha da conta.</p>
          <form key="create" onSubmit={create}>
            {twice}
            {alert}
            <button className="primary" disabled={busy}>Criar lista secreta</button>
          </form>
        </>
      )}
      {step.name === 'locked' && (
        <form key="locked" onSubmit={enter}>
          <PasswordField label="Senha da lista secreta" name="password" autoComplete="current-password" />
          {alert}
          <button className="primary" disabled={busy}>{busy ? 'Abrindo...' : 'Abrir'}</button>
          <button type="button" className="link" onClick={() => { setError(''); setStep({ name: 'recover' }); }}>Esqueci a senha</button>
        </form>
      )}
      {step.name === 'recover' && (
        <form key="recover" onSubmit={recover}>
          <label>Código de recuperação<input name="code" required autoFocus autoComplete="off" spellCheck={false} /></label>
          {alert}
          <button className="primary" disabled={busy}>Abrir com o código</button>
          <button type="button" onClick={() => { setError(''); setStep({ name: 'locked' }); }}>Voltar</button>
          <button type="button" className="link" onClick={() => { setError(''); setStep({ name: 'delete' }); }}>Perdi o código também: apagar e recomeçar</button>
        </form>
      )}
    </main>
  );
}

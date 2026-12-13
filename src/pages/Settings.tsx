import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from '../components/BackButton.tsx';
import { PhotoPreview } from '../components/PhotoPreview.tsx';
import { applyTheme, NO_THEME, shrinkImage, type Theme } from '../theme.ts';

const COLORS: [string, string][] = [
  ['#10141f', 'Noite'], ['#000000', 'Preto'], ['#1d1430', 'Roxo'], ['#0f2a24', 'Verde-escuro'],
  ['#2b1216', 'Vinho'], ['#eef1f6', 'Claro'], ['#f7efe2', 'Creme'], ['#e3f1ea', 'Menta'],
];

export function Settings({ theme, onSaved }: { theme: Theme; onSaved: (theme: Theme) => void }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(theme);
  const [link, setLink] = useState(theme.image.startsWith('data:') ? '' : theme.image);
  const [message, setMessage] = useState({ error: '', ok: '' });
  const saved = useRef(theme);

  // mostra a escolha na hora; saindo sem salvar, volta ao que estava
  useEffect(() => applyTheme(draft), [draft]);
  useEffect(() => () => applyTheme(saved.current), []);
  // a aparência salva pode chegar depois de a tela abrir
  useEffect(() => {
    saved.current = theme;
    setDraft(theme);
    setLink(theme.image.startsWith('data:') ? '' : theme.image);
  }, [theme]);

  const change = (part: Partial<Theme>) => {
    setDraft((d) => ({ ...d, ...part }));
    setMessage({ error: '', ok: '' });
  };

  async function chooseFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      change({ image: await shrinkImage(file) });
      setLink('');
    } catch (e) {
      setMessage({ error: (e as Error).message, ok: '' });
    }
  }

  function useLink(url: string) {
    setLink(url);
    const image = url.trim();
    if (!image || /^(https?:\/\/[^/]+\/.|\/capas\/.)/i.test(image)) change({ image });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api('PUT', '/me/theme', draft);
      saved.current = draft;
      onSaved(draft);
      setMessage({ error: '', ok: 'Aparência salva.' });
    } catch (e) {
      setMessage({ error: (e as Error).message, ok: '' });
    }
  }

  return (
    <main className="account">
      <header className="who">
        <BackButton to="Minhas listas" onClick={() => navigate('/')} />
        <h1>Configurações</h1>
      </header>

      <form className="box" onSubmit={save}>
        <h2>Cor do fundo</h2>
        <div className="swatches" role="group" aria-label="Cor do fundo">
          <button type="button" className="swatch-default" aria-pressed={!draft.color} onClick={() => change({ color: '' })}>Padrão</button>
          {COLORS.map(([color, name]) => (
            <button type="button" key={color} className="swatch" style={{ background: color }} aria-label={name} title={name}
              aria-pressed={draft.color === color} onClick={() => change({ color })} />
          ))}
        </div>
        <label className="inline">
          <input type="color" value={draft.color || '#10141f'} onChange={(e) => change({ color: e.target.value })} />
          Escolher outra cor
        </label>

        <h2>Imagem de fundo</h2>
        <label>Do seu computador ou celular<input type="file" accept="image/*" onChange={chooseFile} /></label>
        <label>Ou o link de uma imagem<input inputMode="url" placeholder="https://..." value={link} onChange={(e) => useLink(e.target.value)} /></label>
        <PhotoPreview src={link.trim()} onFound={(page, image) => {
          setLink((l) => (l.trim() === page ? image : l));
          setDraft((d) => (d.image === page ? { ...d, image } : d));
        }} />
        {draft.image && (
          <>
            <label>
              Quanto a imagem aparece
              <input type="range" min={10} max={100} step={5} value={draft.strength} onChange={(e) => change({ strength: Number(e.target.value) })} />
            </label>
            <button type="button" className="start" onClick={() => { change({ image: '' }); setLink(''); }}>Remover imagem</button>
          </>
        )}

        {message.error && <p className="error" role="alert">{message.error}</p>}
        {message.ok && <p className="success" role="status">{message.ok}</p>}
        <div className="row end">
          <button type="button" onClick={() => { change(NO_THEME); setLink(''); }}>Voltar ao padrão</button>
          <button className="primary">Salvar aparência</button>
        </div>
      </form>
    </main>
  );
}

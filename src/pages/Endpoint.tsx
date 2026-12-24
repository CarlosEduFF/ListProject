import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from '../components/BackButton.tsx';

interface Token { id: number; name: string; createdAt: number; lastUsed: number | null }

const date = (ms: number) => new Date(ms).toLocaleDateString('pt-BR');

function Code({ children, label }: { children: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <button type="button" onClick={() => navigator.clipboard.writeText(children).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); })}>
        {copied ? 'Copiado' : 'Copiar'}<span className="sr"> {label}</span>
      </button>
      <pre tabIndex={0}>{children}</pre>
    </div>
  );
}

export function Endpoint() {
  const navigate = useNavigate();
  const origin = location.origin;
  const [tokens, setTokens] = useState<Token[]>([]);
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState('');
  const [test, setTest] = useState({ list: 'Meus animes', topic: 'Séries', title: '', status: 'want' });
  const [result, setResult] = useState('');

  const load = () => api<Token[]>('GET', '/me/tokens').then(setTokens).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    try {
      const made = await api<{ token: string }>('POST', '/me/tokens', { name });
      setFresh(made.token);
      setName('');
      setError('');
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove(t: Token) {
    if (!confirm(`Apagar a chave "${t.name}"? Quem a usa perde o acesso na hora.`)) return;
    await api('DELETE', `/me/tokens/${t.id}`).then(load).catch((e) => setError(e.message));
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    try {
      setResult(JSON.stringify(await api('POST', '/works', test), null, 2));
    } catch (err) {
      setResult(JSON.stringify({ error: (err as Error).message }, null, 2));
    }
  }

  const key = fresh || 'SUA_CHAVE';
  const curl = `curl -X POST ${origin}/api/works \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{"list":"Meus animes","topic":"Séries","title":"Naruto","year":2002,"status":"want","tags":["Dublado"]}'`;
  const fetchJs = `await fetch('${origin}/api/works', {
  method: 'POST',
  headers: { Authorization: 'Bearer ${key}', 'Content-Type': 'application/json' },
  body: JSON.stringify({ list: 'Meus animes', topic: 'Séries', title: 'Naruto', status: 'want' }),
}).then((r) => r.json());`;
  const prompt = `Você pode adicionar obras (animes, filmes, séries, livros) na minha lista da Estante usando esta API.

Base: ${origin}
Autenticação: cabeçalho "Authorization: Bearer ${key}"

Para adicionar ou atualizar uma obra: POST ${origin}/api/works com JSON:
- list (obrigatório): nome da lista. Criada se não existir.
- topic: nome do tópico, ex. "Animes", "Mangás" ou "Jogos" (padrão "Geral"). Criado se não existir.
- title (obrigatório): nome da obra.
- status: "done" (assistido/lido), "doing" (em andamento), "want" (quero ver) ou "none".
- year, synopsis, imageUrl (link http da capa), tags (lista de textos), fav (true/false), ongoing (true se ainda está saindo).
- epFirst e epLast: faixa de episódios/capítulos (informe os dois).
- parent: título de uma obra do mesmo tópico que vai conter esta (ex.: a série de uma temporada). Adicione o conjunto antes.
Se a obra já existir com o mesmo título, ela é atualizada.

Outras rotas: GET /api/lists (minhas listas), GET /api/lists/{id} (obras da lista), PATCH /api/works/{id}, GET /api/lists/{id}/export.json.
Descrição completa (OpenAPI): ${origin}/api/openapi.json

Quando eu disser o nome de uma obra, pesquise o ano e a sinopse e adicione-a com status "want", a menos que eu diga outro.`;

  return (
    <main className="account endpoint">
      <header className="who">
        <BackButton to="Minhas listas" onClick={() => navigate('/')} />
        <h1>Endpoint</h1>
      </header>
      <p className="muted">Adicione obras sem abrir o site: o seu script, o Zapier ou uma IA (ChatGPT, Claude, Gemini) chama a API com uma chave sua e a obra aparece na lista.</p>

      <section className="box">
        <h2>1. Crie uma chave</h2>
        <p className="muted">A chave dá acesso às suas listas. Guarde-a como uma senha; ela aparece inteira só uma vez.</p>
        <form className="row" onSubmit={create}>
          <input aria-label="Nome da chave" placeholder="Para que é? Ex.: Meu ChatGPT" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required />
          <button className="primary">Criar chave</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {fresh && (
          <div role="status">
            <p className="success">Chave criada. Copie agora, ela não será mostrada de novo:</p>
            <Code label="a chave">{fresh}</Code>
          </div>
        )}
        {tokens.length > 0 && (
          <ul className="tokens">
            {tokens.map((t) => (
              <li key={t.id}>
                <span><strong>{t.name}</strong><small>criada em {date(t.createdAt)} · {t.lastUsed ? `usada em ${date(t.lastUsed)}` : 'nunca usada'}</small></span>
                <button className="danger" onClick={() => remove(t)}>Apagar</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="box">
        <h2>2. Peça para uma IA usar</h2>
        <p className="muted">Cole este texto na conversa (ou nas instruções do seu GPT/projeto). Depois basta dizer “adiciona Naruto na minha lista”. {!fresh && 'Troque SUA_CHAVE pela chave criada acima.'}</p>
        <Code label="o texto para a IA">{prompt}</Code>
        <p className="muted">Ferramentas que aceitam OpenAPI (como GPT Actions) podem importar <a href="/api/openapi.json" target="_blank" rel="noreferrer">/api/openapi.json</a>.</p>
      </section>

      <section className="box">
        <h2>3. Ou chame direto</h2>
        <h3>curl</h3>
        <Code label="o exemplo de curl">{curl}</Code>
        <h3>JavaScript</h3>
        <Code label="o exemplo de JavaScript">{fetchJs}</Code>
        <p className="muted">Respostas: <code>201</code> obra criada, <code>200</code> obra que já existia foi atualizada, <code>400</code> dado inválido, <code>401</code> chave errada.</p>
      </section>

      <section className="box">
        <h2>Rotas</h2>
        <table className="routes">
          <tbody>
            <tr><td><code>POST /api/works</code></td><td>Adiciona ou atualiza uma obra pelo nome da lista e do tópico</td></tr>
            <tr><td><code>GET /api/lists</code></td><td>Suas listas</td></tr>
            <tr><td><code>GET /api/lists/&#123;id&#125;</code></td><td>Tópicos e obras de uma lista</td></tr>
            <tr><td><code>PATCH /api/works/&#123;id&#125;</code></td><td>Muda campos de uma obra (<code>status</code>, <code>fav</code>…)</td></tr>
            <tr><td><code>GET /api/lists/&#123;id&#125;/export.json</code></td><td>Baixa a lista em JSON</td></tr>
            <tr><td><code>GET /api/lists/&#123;id&#125;/export.docx</code></td><td>Baixa a lista em Word, com capa</td></tr>
          </tbody>
        </table>
      </section>

      <section className="box">
        <h2>Testar agora</h2>
        <p className="muted">Envia uma obra de verdade para a sua conta, como a IA faria.</p>
        <form className="grid-form" onSubmit={send}>
          <label>Lista<input value={test.list} onChange={(e) => setTest({ ...test, list: e.target.value })} required /></label>
          <label>Tópico<input value={test.topic} onChange={(e) => setTest({ ...test, topic: e.target.value })} required /></label>
          <label>Título<input value={test.title} onChange={(e) => setTest({ ...test, title: e.target.value })} required /></label>
          <label>Status
            <select value={test.status} onChange={(e) => setTest({ ...test, status: e.target.value })}>
              <option value="want">Quero ver</option><option value="doing">Em andamento</option><option value="done">Concluído</option><option value="none">Sem marca</option>
            </select>
          </label>
          <button className="primary">Enviar</button>
        </form>
        {result && <Code label="a resposta">{result}</Code>}
      </section>
    </main>
  );
}

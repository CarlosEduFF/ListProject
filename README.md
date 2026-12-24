# Estante

Listas de animes, filmes, séries, livros ou o que você quiser, com conjuntos (série > temporadas, filmes, OVAs), episódios marcados um a um, favoritos e compartilhamento por link. Dá para duplicar uma lista e mover um tópico para outra.

## Rodar no computador

Precisa do Node 24 ou mais novo.

```
npm install
npm run dev      # site em http://localhost:5173, API em http://localhost:3333
```

Ou num servidor só, em http://localhost:3333: `npm run build` e `npm start`.

Sem `DATABASE_URL`, o app usa um Postgres embutido em `data/pg` (não rode dois processos nele ao mesmo tempo). Com `DATABASE_URL` no arquivo `.env`, usa o banco remoto. `npm test` testa a API num banco só de memória.

## Publicar de graça (Neon + Render)

1. **Banco:** crie um projeto em https://neon.com, região US East. Em *Connect*, copie o endereço de conexão.
2. Copie `.env.example` para `.env` e cole o endereço em `DATABASE_URL`.
3. **Levar os dados atuais:** `npm run migrar` (copia contas, listas e obras de `data/estante.db`; só funciona com o banco remoto vazio).
4. **Código:** crie um repositório privado no GitHub e envie esta pasta.
5. **Site:** em https://render.com, *New > Blueprint*, escolha o repositório (o `render.yaml` já configura tudo) e informe `DATABASE_URL` quando pedir.

O plano grátis do Render hiberna quando fica sem acesso; a primeira visita depois disso demora.

## Exportar e API

- Na lista, menu **⋯ > Exportar em Word** (com capa e as capas das obras) ou **Exportar em JSON**.
- Aba **Endpoint**: cria chaves de API e mostra como uma IA ou script adiciona obras (`POST /api/works`, tudo pelo nome da lista e do tópico). A descrição OpenAPI fica em `/api/openapi.json`.

## Lista secreta

Cada conta pode ter uma, em *Minhas listas > Lista secreta*. O conteúdo é cifrado no navegador (AES-256) e o banco guarda só o bloco cifrado. Ela tem senha própria e um código de recuperação mostrado uma única vez; sem os dois, não há como recuperar. Não tem compartilhamento, publicação, API nem exportação.

## Recuperação de senha

Sem e-mail: cada pessoa define uma palavra secreta ao criar a conta (ou em *Minha conta*). Em *Esqueci minha senha* ela informa o e-mail, a palavra e a senha nova. Quem perder a senha e a palavra não recupera a conta sozinho.

## Importar a Minha Estante

Crie a conta no app e rode `npm run importar -- seu@email.com` (aceita o caminho do backup exportado pela estante antiga; sem ele, usa o mais novo da pasta Downloads).

## Limites

- Qualquer pessoa com o endereço pode criar uma conta.
- Não há confirmação de e-mail no cadastro.

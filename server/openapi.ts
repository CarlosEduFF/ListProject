/** Descrição da API para IAs e ferramentas (GPT Actions, Postman, etc.). */
const workProps = {
  title: { type: 'string', description: 'Nome da obra (obrigatório).' },
  section: { type: 'string', description: 'Grupo dentro do tópico, ex.: "Temporadas".' },
  year: { type: 'integer', nullable: true },
  synopsis: { type: 'string' },
  imageUrl: { type: 'string', description: 'Link http(s) da capa.' },
  status: { type: 'string', enum: ['done', 'doing', 'want', 'none'], description: 'done = assistido/lido, doing = em andamento, want = quero ver, none = não marcado.' },
  tags: { type: 'array', items: { type: 'string' } },
  fav: { type: 'boolean' },
  ongoing: { type: 'boolean', description: 'Ainda está sendo lançada.' },
  epFirst: { type: 'integer', nullable: true },
  epLast: { type: 'integer', nullable: true },
};

export const openapi = (origin: string) => ({
  openapi: '3.0.3',
  info: {
    title: 'Estante API',
    version: '1.0.0',
    description: 'Cria e consulta listas de animes, filmes, séries e livros. Use uma chave criada na aba Endpoint: Authorization: Bearer est_...',
  },
  servers: [{ url: origin }],
  components: { securitySchemes: { key: { type: 'http', scheme: 'bearer' } } },
  security: [{ key: [] }],
  paths: {
    '/api/works': {
      post: {
        operationId: 'addWork',
        summary: 'Adiciona uma obra à lista. Cria a lista e o tópico pelo nome se ainda não existirem; se a obra já existir, atualiza.',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: {
            type: 'object',
            required: ['list', 'title'],
            properties: {
              list: { type: 'string', description: 'Nome da lista, ex.: "Meus animes".' },
              topic: { type: 'string', description: 'Nome do tópico dentro da lista. Padrão: "Geral".' },
              parent: { type: 'string', description: 'Título de uma obra do mesmo tópico que vai conter esta (ex.: a série de uma temporada).' },
              ...workProps,
            },
          } } },
        },
        responses: { '200': { description: 'A obra já existia e foi atualizada.' }, '201': { description: 'Obra criada.' }, '400': { description: 'Dados inválidos.' }, '401': { description: 'Chave ausente ou inválida.' } },
      },
    },
    '/api/lists': { get: { operationId: 'listLists', summary: 'Lista as suas listas.', responses: { '200': { description: 'OK' } } } },
    '/api/lists/{id}': {
      get: {
        operationId: 'getList', summary: 'Tópicos e obras de uma lista.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'OK' }, '404': { description: 'Lista não encontrada.' } },
      },
    },
    '/api/lists/{id}/export.json': {
      get: {
        operationId: 'exportJson', summary: 'Exporta a lista em JSON.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: { '200': { description: 'Arquivo JSON.' } },
      },
    },
    '/api/works/{id}': {
      patch: {
        operationId: 'updateWork', summary: 'Altera campos de uma obra (envie só o que mudou).',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: workProps } } } },
        responses: { '204': { description: 'Alterada.' } },
      },
    },
  },
});

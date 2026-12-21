export type Status = 'done' | 'doing' | 'want' | 'none';

export const STATUS_LABEL: Record<Status, string> = {
  done: 'Assistido',
  doing: 'Assistindo',
  want: 'Quero ver',
  none: 'Não assistido',
};

/** Palavras da tela conforme o tópico: jogo se joga, mangá e livro se lê, o resto se assiste. */
export function wording(topic = '') {
  if (/jogo|game|play ?station|\bps[1-5]\b|xbox|nintendo|switch|steam/i.test(topic))
    return {
      status: { done: 'Joguei', doing: 'Jogando', want: 'Vou jogar', none: 'Não joguei' } as Record<Status, string>,
      done: 'jogados', seen: 'jogado', unseen: 'não jogado', episode: 'Fase', episodes: 'Fases', short: 'fases',
    };
  return /mang[aá]|manhwa|manhua|livro|novel|quadrinho|\bhqs?\b|comic/i.test(topic)
    ? {
        status: { done: 'Lido', doing: 'Lendo', want: 'Vou ler', none: 'Não lido' } as Record<Status, string>,
        done: 'lidos', seen: 'lido', unseen: 'não lido', episode: 'Capítulo', episodes: 'Capítulos', short: 'caps',
      }
    : { status: STATUS_LABEL, done: 'assistidos', seen: 'visto', unseen: 'não visto', episode: 'Episódio', episodes: 'Episódios', short: 'eps' };
}

export type Wording = ReturnType<typeof wording>;

export interface Work {
  id: number;
  topicId: number;
  parentId: number | null;
  section: string;
  title: string;
  year: number | null;
  imageUrl: string;
  synopsis: string;
  status: Status;
  tags: string[];
  fav: boolean;
  epFirst: number | null;
  epLast: number | null;
  epSeen: number[];
  showEps: boolean;
  isPublic: boolean;
  /** ainda está sendo lançada */
  ongoing: boolean;
}

/** Obra que outra pessoa deixou pública. */
export interface PublicWork {
  id: number;
  title: string;
  year: number | null;
  imageUrl: string;
  synopsis: string;
  tags: string[];
  topic: string;
  owner: string;
  /** títulos do que está direto dentro dela */
  inside: string[];
}

export interface Topic { id: number; name: string }

export interface ListDetail {
  id: number;
  title: string;
  shareToken: string | null;
  isPublic?: boolean;
  owner?: string;
  topics: Topic[];
  works: Work[];
}

export interface ListSummary { id: number; title: string; shareToken: string | null; isPublic: boolean; works: number; total: number; done: number; covers: string[] }

export interface PublicListSummary { id: number; title: string; owner: string; works: number; covers: string[] }

export interface User { id: number; name: string; email: string }

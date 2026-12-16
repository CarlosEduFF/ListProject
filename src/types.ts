export type Status = 'done' | 'doing' | 'want' | 'none';

export const STATUS_LABEL: Record<Status, string> = {
  done: 'Assistido',
  doing: 'Assistindo',
  want: 'Quero ver',
  none: 'Não assistido',
};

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

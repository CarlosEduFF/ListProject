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
}

export interface Topic { id: number; name: string }

export interface ListDetail {
  id: number;
  title: string;
  shareToken: string | null;
  owner?: string;
  topics: Topic[];
  works: Work[];
}

export interface ListSummary { id: number; title: string; shareToken: string | null; works: number; total: number; done: number; covers: string[] }

export interface User { id: number; name: string; email: string }

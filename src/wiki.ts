export interface WikiResult { title: string; year: number | null; imageUrl: string; synopsis: string }

interface Page { index: number; title: string; extract?: string; description?: string; thumbnail?: { source: string } }

/** Busca páginas na Wikipédia e devolve o que dá para preencher no cadastro. */
export async function searchWiki(query: string, lang: 'pt' | 'en'): Promise<WikiResult[]> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: query, gsrlimit: '8',
    prop: 'pageimages|extracts|description',
    piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any', pilimit: '8',
    exintro: '1', explaintext: '1', exlimit: '8',
  });
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error('A Wikipédia não respondeu. Tente de novo em alguns segundos.');
  const pages: Page[] = (await res.json()).query?.pages ?? [];
  return pages
    .sort((a, b) => a.index - b.index)
    .map((p) => {
      const year = `${p.description ?? ''} ${p.extract ?? ''}`.match(/\b(19|20)\d{2}\b/);
      return {
        title: p.title,
        year: year ? Number(year[0]) : null,
        imageUrl: p.thumbnail?.source ?? '',
        synopsis: (p.extract ?? '').trim().slice(0, 4000),
      };
    });
}

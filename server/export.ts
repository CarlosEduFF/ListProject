import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  AlignmentType, BorderStyle, Document, Footer, HeightRule, ImageRun, Packer, PageNumber, Paragraph, SectionType,
  ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType,
} from 'docx';
import { wording, type Status, type Work } from '../src/types.ts';
import { fetchImage } from './find-image.ts';

export interface ExportList {
  title: string;
  owner: string;
  topics: { id: number; name: string }[];
  works: Work[];
}

/* ---------- JSON ---------- */

interface Node {
  title: string; year: number | null; section: string; status: Status; favorite: boolean; ongoing: boolean;
  tags: string[]; synopsis: string; imageUrl: string;
  episodes: { first: number; last: number; seen: number[] } | null;
  inside: Node[];
}

function childrenOf(list: ExportList) {
  const byParent = new Map<number | null, Work[]>();
  for (const w of list.works) byParent.set(w.parentId, [...(byParent.get(w.parentId) ?? []), w]);
  return byParent;
}

export function exportJson(list: ExportList) {
  const byParent = childrenOf(list);
  const node = (w: Work): Node => ({
    title: w.title, year: w.year, section: w.section, status: w.status, favorite: w.fav, ongoing: w.ongoing,
    tags: w.tags, synopsis: w.synopsis, imageUrl: w.imageUrl,
    episodes: w.epFirst !== null && w.epLast !== null ? { first: w.epFirst, last: w.epLast, seen: w.epSeen } : null,
    inside: (byParent.get(w.id) ?? []).map(node),
  });
  return {
    app: 'Estante',
    format: 1,
    exportedAt: new Date().toISOString(),
    list: {
      title: list.title,
      owner: list.owner,
      topics: list.topics.map((t) => ({
        name: t.name,
        works: (byParent.get(null) ?? []).filter((w) => w.topicId === t.id).map(node),
      })),
    },
  };
}

/* ---------- Word ---------- */

const NAVY = '10141F';
const ACCENT = '2846C8';
const INK = '172033';
const MUTED = '56607A';
const STATUS_COLOR: Record<Status, string> = { done: '0C7A57', doing: ACCENT, want: '9A6200', none: '7A8499' };
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const FONT = 'Segoe UI';

type Img = { data: Buffer; type: 'jpg' | 'png' | 'gif'; width: number; height: number };

/** Tipo e tamanho lidos do próprio arquivo; WebP e outros formatos ficam de fora (o Word não os aceita). */
function inspect(data: Buffer): Img | null {
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) return { data, type: 'png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data.length > 10 && data.toString('latin1', 0, 3) === 'GIF') return { data, type: 'gif', width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
  if (data[0] === 0xff && data[1] === 0xd8) {
    for (let i = 2; i + 9 < data.length; ) {
      if (data[i] !== 0xff) { i++; continue; }
      const marker = data[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { data, type: 'jpg', width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) };
      i += 2 + data.readUInt16BE(i + 2);
    }
  }
  return null;
}

async function loadImage(url: string, capasDirs: string[]) {
  if (url.startsWith('/capas/')) {
    const name = basename(url);
    for (const dir of capasDirs) {
      const file = await readFile(join(dir, name)).catch(() => null);
      if (file) return inspect(file);
    }
    return null;
  }
  const data = /^https?:\/\//i.test(url) ? await fetchImage(url) : null;
  return data && inspect(data);
}

/** Baixa as capas, poucas por vez, para não travar a resposta nem o servidor de origem. */
async function loadCovers(urls: string[], capasDirs: string[]) {
  const found = new Map<string, Img>();
  const queue = [...new Set(urls)].slice(0, 150);
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      const img = await loadImage(url, capasDirs);
      if (img && img.width > 0 && img.height > 0) found.set(url, img);
    }
  }));
  return found;
}

function picture(img: Img, box: { width: number; height: number }) {
  const scale = Math.min(box.width / img.width, box.height / img.height);
  return new ImageRun({ type: img.type, data: img.data, transformation: { width: Math.round(img.width * scale), height: Math.round(img.height * scale) } });
}

const run = (text: string, o: { size?: number; bold?: boolean; color?: string; italics?: boolean; caps?: boolean } = {}) =>
  new TextRun({ text, font: FONT, size: (o.size ?? 10) * 2, bold: o.bold, color: o.color ?? INK, italics: o.italics, allCaps: o.caps });

const cell = (children: Paragraph[], o: { width: number; fill?: string; align?: 'top' | 'center' | 'bottom'; margin?: number } = { width: 100 }) =>
  new TableCell({
    children,
    width: { size: o.width, type: WidthType.DXA },
    verticalAlign: o.align,
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE },
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
    margins: { top: o.margin ?? 0, bottom: o.margin ?? 0, left: o.margin ?? 0, right: o.margin ?? 0 },
  });

const PAGE_WIDTH = 9360; // A4 com margens de 2,2 cm, em twips

function cover(list: ExportList, covers: Map<string, Img>, stats: { total: number; done: number }) {
  const date = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  const posters = list.works.filter((w) => w.parentId === null && covers.has(w.imageUrl)).slice(0, 4);
  const p = (children: TextRun[], o: { before?: number; after?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) =>
    new Paragraph({ children, spacing: { before: o.before ?? 0, after: o.after ?? 0 }, alignment: o.align });
  const content: (Paragraph | Table)[] = [
    p([run('ESTANTE', { size: 11, bold: true, color: '8FA4FF' })], { before: 900, after: 200 }),
    new Paragraph({ border: { top: { style: BorderStyle.SINGLE, size: 24, color: '8FA4FF', space: 1 } }, spacing: { after: 500 }, children: [] }),
    p([run(list.title, { size: 40, bold: true, color: 'FFFFFF' })], { after: 160 }),
    p([run(`Lista de ${list.owner}`, { size: 16, color: 'C9D1E6' })], { after: 700 }),
  ];
  if (posters.length) {
    content.push(new Table({
      layout: TableLayoutType.FIXED,
      width: { size: PAGE_WIDTH - 1600, type: WidthType.DXA },
      columnWidths: posters.map(() => Math.floor((PAGE_WIDTH - 1600) / posters.length)),
      borders: NO_BORDERS,
      rows: [new TableRow({
        children: posters.map((w) => cell([new Paragraph({ children: [picture(covers.get(w.imageUrl)!, { width: 120, height: 175 })] })],
          { width: Math.floor((PAGE_WIDTH - 1600) / posters.length), fill: NAVY })),
      })],
    }));
  }
  content.push(
    p([run(`${stats.total} ${stats.total === 1 ? 'obra' : 'obras'}  ·  ${stats.done} ${stats.done === 1 ? 'concluída' : 'concluídas'}`, { size: 14, bold: true, color: 'FFFFFF' })], { before: 700, after: 100 }),
    p([run(`Exportada em ${date}`, { size: 11, color: 'C9D1E6' })]),
  );
  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: PAGE_WIDTH, type: WidthType.DXA },
    columnWidths: [PAGE_WIDTH],
    borders: NO_BORDERS,
    rows: [new TableRow({
      height: { value: 14300, rule: HeightRule.EXACT },
      children: [cell(content as Paragraph[], { width: PAGE_WIDTH, fill: NAVY, margin: 800 })],
    })],
  });
}

function episodesLine(w: Work, label: ReturnType<typeof wording>) {
  if (w.epFirst === null || w.epLast === null) return '';
  const total = w.epLast - w.epFirst + 1;
  const seen = w.status === 'done' ? total : w.epSeen.length;
  return `${label.short} ${w.epFirst}–${w.epLast} (${seen}/${total} ${label.seen}s)`;
}

function details(w: Work, label: ReturnType<typeof wording>) {
  const meta = [w.year, w.ongoing ? 'em lançamento' : '', episodesLine(w, label)].filter(Boolean).join('  ·  ');
  const out = [
    new Paragraph({
      spacing: { after: 40 },
      children: [run(w.fav ? '★ ' : '', { size: 13, color: 'C98A00', bold: true }), run(w.title, { size: 13, bold: true })],
    }),
    new Paragraph({
      spacing: { after: 60 },
      children: [run(`● ${label.status[w.status]}`, { size: 9.5, bold: true, color: STATUS_COLOR[w.status] }), ...(meta ? [run(`   ${meta}`, { size: 9.5, color: MUTED })] : [])],
    }),
  ];
  if (w.tags.length) out.push(new Paragraph({ spacing: { after: 60 }, children: [run(w.tags.map((t) => `#${t.replace(/\s+/g, '')}`).join('  '), { size: 9, color: ACCENT })] }));
  if (w.synopsis) {
    const text = w.synopsis.length > 600 ? w.synopsis.slice(0, 597).trimEnd() + '…' : w.synopsis;
    out.push(new Paragraph({ spacing: { after: 40 }, children: [run(text, { size: 9.5, color: MUTED })] }));
  }
  return out;
}

export async function exportDocx(list: ExportList, capasDirs: string[]) {
  const byParent = childrenOf(list);
  const leaves = list.works.filter((w) => !byParent.has(w.id));
  const stats = { total: leaves.length, done: leaves.filter((w) => w.status === 'done').length };
  const roots = list.works.filter((w) => w.parentId === null);
  const covers = await loadCovers(roots.map((w) => w.imageUrl).filter(Boolean), capasDirs);

  const inside = (parent: Work, depth: number, label: ReturnType<typeof wording>): Paragraph[] =>
    (byParent.get(parent.id) ?? []).flatMap((c) => [
      new Paragraph({
        indent: { left: 360 * depth },
        spacing: { after: 30 },
        children: [
          run('▸ ', { size: 9.5, color: MUTED }),
          run(c.title, { size: 10, bold: byParent.has(c.id) }),
          run(`   ${label.status[c.status]}${episodesLine(c, label) ? '  ·  ' + episodesLine(c, label) : ''}`, { size: 9, color: STATUS_COLOR[c.status] }),
        ],
      }),
      ...inside(c, depth + 1, label),
    ]);

  const body: (Paragraph | Table)[] = [];
  for (const topic of list.topics) {
    const works = roots.filter((w) => w.topicId === topic.id);
    if (!works.length) continue;
    const label = wording(topic.name);
    body.push(new Paragraph({
      spacing: { before: 360, after: 200 },
      keepNext: true,
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 4 } },
      children: [run(topic.name, { size: 20, bold: true, color: NAVY }), run(`   ${works.length}`, { size: 11, color: MUTED })],
    }));
    let section: string | null = null;
    for (const w of works) {
      if (w.section !== section && w.section) {
        section = w.section;
        body.push(new Paragraph({ spacing: { before: 200, after: 100 }, keepNext: true, children: [run(w.section, { size: 12, bold: true, color: ACCENT, caps: true })] }));
      }
      const img = covers.get(w.imageUrl);
      body.push(new Table({
        layout: TableLayoutType.FIXED,
        width: { size: PAGE_WIDTH, type: WidthType.DXA },
        columnWidths: [1700, PAGE_WIDTH - 1700],
        borders: NO_BORDERS,
        rows: [new TableRow({
          cantSplit: true,
          children: [
            cell([new Paragraph({ children: img ? [picture(img, { width: 78, height: 112 })] : [] })], { width: 1700 }),
            cell([...details(w, label), ...inside(w, 1, label)], { width: PAGE_WIDTH - 1700, align: 'top' }),
          ],
        })],
      }));
      body.push(new Paragraph({
        spacing: { before: 120, after: 120 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'D3DAE6', space: 1 } },
        children: [],
      }));
    }
  }
  if (!body.length) body.push(new Paragraph({ children: [run('Esta lista ainda não tem obras.', { color: MUTED })] }));

  const page = { size: { width: 11906, height: 16838 }, margin: { top: 1100, bottom: 1100, left: 1273, right: 1273 } };
  const doc = new Document({
    creator: 'Estante',
    title: list.title,
    styles: { default: { document: { run: { font: FONT, size: 20 } } } },
    sections: [
      { properties: { page: { size: page.size, margin: { top: 567, bottom: 567, left: 1273, right: 1273 } } }, children: [cover(list, covers, stats), new Paragraph({ spacing: { after: 0, line: 20 }, children: [new TextRun({ text: '', size: 2 })] })] },
      {
        properties: { type: SectionType.NEXT_PAGE, page },
        footers: {
          default: new Footer({
            children: [new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [run(`${list.title}  ·  `, { size: 8.5, color: MUTED }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 17, color: MUTED })],
            })],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

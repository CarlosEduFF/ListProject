export interface Theme {
  /** '' = cor padrão, que segue o claro/escuro do aparelho */
  color: string;
  image: string;
  /** quanto a imagem aparece por trás da cor, de 10 a 100 */
  strength: number;
}

export const NO_THEME: Theme = { color: '', image: '', strength: 35 };

/** Cor clara pede letras escuras, e o contrário. */
export function schemeFor(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? 'light' : 'dark';
}

export function applyTheme({ color, image, strength }: Theme) {
  const root = document.documentElement;
  if (color) {
    root.style.setProperty('--bg', color);
    root.dataset.scheme = schemeFor(color);
  } else {
    root.style.removeProperty('--bg');
    delete root.dataset.scheme;
  }
  if (image) {
    root.style.setProperty('--bg-image', `url(${JSON.stringify(image)})`);
    root.style.setProperty('--veil', `${100 - strength}%`);
    root.dataset.image = '';
  } else {
    delete root.dataset.image;
  }
}

/** Reduz a foto escolhida no aparelho: o fundo não precisa de mais que isso, e o banco agradece. */
export async function shrinkImage(file: File) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('Esse arquivo não é uma imagem que o navegador abre. Use JPG, PNG ou WebP.');
  });
  const canvas = document.createElement('canvas');
  for (let width = 1920; ; width -= 320) {
    const scale = Math.min(1, width / picture.width);
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.8);
    if (data.length <= 900_000 || width <= 640) return data;
  }
}

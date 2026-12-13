import { useEffect, useState } from 'react';
import { api } from '../api.ts';

interface Props {
  src: string;
  /** o link era de uma página e a foto dela foi encontrada */
  onFound: (page: string, image: string) => void;
}

/** Mostra a foto do link; se for o link de uma página, tenta achar a foto dela. */
export function PhotoPreview({ src, onFound }: Props) {
  const [typed, setTyped] = useState(src);
  const [failed, setFailed] = useState({ src: '', searching: false });

  // espera parar de digitar antes de tentar abrir
  useEffect(() => {
    const timer = setTimeout(() => setTyped(src), 500);
    return () => clearTimeout(timer);
  }, [src]);

  async function lookForImage() {
    setFailed({ src, searching: /^https?:/i.test(src) });
    if (!/^https?:/i.test(src)) return;
    const found = await api<{ imageUrl: string | null }>('GET', `/image-from-page?url=${encodeURIComponent(src)}`)
      .then((r) => r.imageUrl, () => null);
    if (found && found !== src) onFound(src, found);
    else setFailed((f) => (f.src === src ? { src, searching: false } : f));
  }

  if (typed !== src || !/^(https?:\/\/[^/]+\/.|\/capas\/.)/i.test(src)) return null;
  if (failed.src !== src) return <img className="photo-preview" src={src} alt="Prévia da foto" onError={lookForImage} />;
  return failed.searching ? (
    <p role="status">Procurando a foto nessa página...</p>
  ) : (
    <p className="error" role="alert">
      Não deu para pegar a foto desse link. Alguns sites, como o IMDb, não deixam. Abra a página, clique na foto com o
      botão direito, escolha "Copiar endereço da imagem" e cole aqui.
    </p>
  );
}

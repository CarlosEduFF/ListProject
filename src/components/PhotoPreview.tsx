import { useState } from 'react';

/** Mostra a foto do link digitado, ou explica por que ela não vai aparecer. */
export function PhotoPreview({ src }: { src: string }) {
  const [broken, setBroken] = useState('');
  if (!/^(https?:\/\/[^/]+\/.|\/capas\/.)/i.test(src)) return null;
  return broken === src ? (
    <p className="error" role="alert">
      Esse link não abre como imagem. O endereço de uma página (IMDb, Google, etc.) não serve: clique na foto com o botão
      direito, escolha "Copiar endereço da imagem" e cole aqui.
    </p>
  ) : (
    <img className="photo-preview" src={src} alt="Prévia da foto" onError={() => setBroken(src)} />
  );
}

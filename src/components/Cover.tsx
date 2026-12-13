import { useState } from 'react';

export function Cover({ src, title }: { src: string; title: string }) {
  const [broken, setBroken] = useState('');
  return src && broken !== src ? (
    <img className="cover" src={src} alt="" loading="lazy" onError={() => setBroken(src)} />
  ) : (
    <span className="cover cover-empty" aria-hidden="true">{title}</span>
  );
}

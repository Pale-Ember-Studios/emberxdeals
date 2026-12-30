import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';
import { getSizedCoverUrl } from '../utils/covers';

interface GameCoverProps {
  src: string | null;
  title: string;
  publisher: string;
  /** Ancho en píxeles que se le pide a Xbox. */
  width: number;
  className?: string;
}

const FALLBACK_GRADIENTS = [
  'from-[#46372F] via-[#242A2F] to-[#161517]',
  'from-[#2A3A4A] via-[#242A2F] to-[#161517]',
  'from-[#25212C] via-[#242A2F] to-[#161517]',
  'from-[#2A241C] via-[#242A2F] to-[#161517]',
];

function pickGradient(title: string): string {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) % FALLBACK_GRADIENTS.length;
  }
  return FALLBACK_GRADIENTS[Math.abs(hash) % FALLBACK_GRADIENTS.length];
}

export function GameCover({
  src,
  title,
  publisher,
  width,
  className = '',
}: GameCoverProps) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  // Si Xbox rechaza el tamaño pedido, se usa la portada original
  const coverUrl = src
    ? [getSizedCoverUrl(src, width), src].find((url) => !failedUrls.includes(url))
    : undefined;

  if (!coverUrl) {
    return (
      <div
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br p-5 text-center ${pickGradient(
          title
        )} ${className}`}
        aria-label={`Portada alternativa de ${title}`}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-12"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #A5A9AA 1px, transparent 0)',
            backgroundSize: '20px 20px',
          }}
        />
        <Gamepad2
          className="relative mb-2.5 h-8 w-8 text-[#E0A27A]/70"
          aria-hidden="true"
        />
        <p className="relative line-clamp-2 font-display text-sm font-bold text-[#F7F6F3]">
          {title}
        </p>
        <p className="relative mt-1 max-w-full truncate text-[11px] text-[#ACAFAF]">
          {publisher}
        </p>
      </div>
    );
  }

  return (
    <img
      src={coverUrl}
      alt={`Portada de ${title}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailedUrls((prev) => [...prev, coverUrl])}
      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${className}`}
    />
  );
}

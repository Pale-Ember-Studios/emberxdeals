// Símbolos de marca. Son decorativos: el nombre siempre va escrito al lado.

// Etiqueta de precio con los cortes y la grieta del ascua de Pale Ember.
const TAG_FACES: ReadonlyArray<readonly [fill: string, d: string]> = [
  ['#F7F6F3', 'M17.7 83.0 51.5 86.9 65.3 49.4 40.9 58.9 35.1 64.9 33.8 75.2 24.6 75.9Z'],
  ['#ACAFAF', 'M51.5 86.9 98.3 42.1 81.2 24.5 65.3 49.4Z'],
  ['#D7D6D3', 'M17.7 83.0 16.3 44.8 52.6 33.1 40.9 58.9 35.1 64.9 25.9 66.4 24.6 75.9Z'],
  ['#83898C', 'M16.3 44.8 62.1 4.8 81.2 24.5 52.6 33.1Z'],
  ['#B06B3C', 'M40.9 58.9 52.6 33.1 81.2 24.5 65.3 49.4Z'],
  ['#DCC1AD', 'M49.4 50.8 56.7 36.9 73.6 30.8 62.7 45.7Z'],
];

const EMBER_FACES: ReadonlyArray<readonly [fill: string, d: string]> = [
  ['#F7F6F3', 'M46 22 22 47 40 53Z'],
  ['#ACAFAF', 'M22 47 28 78 44 92 40 53Z'],
  ['#D7D6D3', 'M46 22 68 36 78 60 58 54Z'],
  ['#83898C', 'M78 60 66 84 44 92 58 54Z'],
  ['#B06B3C', 'M46 22 58 54 44 92 40 53Z'],
  ['#DCC1AD', 'M47.5 42 53 55 45.5 76 44 54Z'],
  ['#D7D6D3', 'M66 14 71 19 66 25 61 19Z'],
  ['#B06B3C', 'M77 4 80 7.500 77 11 74 7.500Z'],
];

function Mark({
  faces,
  className,
}: {
  faces: typeof TAG_FACES;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      {faces.map(([fill, d]) => (
        <path key={d} fill={fill} d={d} />
      ))}
    </svg>
  );
}

export function EmberXDealsMark({ className }: { className?: string }) {
  return <Mark faces={TAG_FACES} className={className} />;
}

export function PaleEmberMark({ className }: { className?: string }) {
  return <Mark faces={EMBER_FACES} className={className} />;
}

// Símbolos de marca. Son decorativos: el nombre siempre va escrito al lado.

// Etiqueta de precio con los cortes y la grieta del ascua de Pale Ember.
const TAG_FACES: ReadonlyArray<readonly [fill: string, d: string]> = [
  ['#F7F6F3', 'M82.3 17.0 48.5 13.1 34.7 50.6 59.1 41.1 64.9 35.1 66.2 24.8 75.4 24.1Z'],
  ['#ACAFAF', 'M48.5 13.1 1.7 57.9 18.8 75.5 34.7 50.6Z'],
  ['#D7D6D3', 'M82.3 17.0 83.7 55.2 47.4 66.9 59.1 41.1 64.9 35.1 74.1 33.6 75.4 24.1Z'],
  ['#83898C', 'M83.7 55.2 37.9 95.2 18.8 75.5 47.4 66.9Z'],
  ['#B06B3C', 'M59.1 41.1 47.4 66.9 18.8 75.5 34.7 50.6Z'],
  ['#DCC1AD', 'M50.6 49.2 43.3 63.1 26.4 69.2 37.3 54.3Z'],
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

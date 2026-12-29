/**
 * Cross-sections of aluminium profiles, in the organisation's colours: what the app is about, without any figures.
 * Each one is drawn in a square of 100.
 */
const SHAPES = [
  // Slotted profile
  [
    'fill-brand-blue',
    'M10 10H42V20H30V26L44 40H56L70 26V20H58V10H90V42H80V30H74L60 44V56L74 70H80V58H90V90H58V80H70V74L56 60H44L30 74V80H42V90H10V58H20V70H26L40 56V44L26 30H20V42H10Z',
  ],
  // Channel
  ['fill-brand-lavender', 'M10 10H28V72H72V10H90V90H10Z'],
  // I-beam
  ['fill-brand-yellow', 'M10 10H90V27H59V73H90V90H10V73H41V27H10Z'],
  // Box with two chambers
  ['fill-brand-fuchsia', 'M4 24H96V76H4ZM17 37V63H43V37ZM56 37V63H83V37Z'],
  // Square tube
  ['fill-brand-grey', 'M10 10H90V90H10ZM25 25V75H75V25Z'],
  // Hat
  ['fill-brand-purple', 'M4 74H24V18H76V74H96V90H60V34H40V90H4Z'],
  // Angle
  ['fill-brand-green', 'M12 10H30V72H90V90H12Z'],
  // Z
  ['fill-brand-yellow', 'M10 10H60V72H90V90H42V28H10Z'],
] as const;

export function Profiles({ className }: { className?: string }) {
  return (
    <svg viewBox="10 10 525 225" preserveAspectRatio="xMinYMid" className={className} aria-hidden>
      {SHAPES.map(([fill, path], index) => (
        <path
          key={path}
          className={fill}
          fillRule="evenodd"
          // eslint-disable-next-line app/no-figures -- pixels
          transform={`translate(${String((index % 4) * 145)} ${String(Math.floor(index / 4) * 145)})`}
          d={path}
        />
      ))}
    </svg>
  );
}

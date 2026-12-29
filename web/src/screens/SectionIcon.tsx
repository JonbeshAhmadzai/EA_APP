import { SECTIONS } from './sections';

/** Before the title of a page: the same sign as in the menu. */
export function SectionIcon({ to }: { to: (typeof SECTIONS)[number]['to'] }) {
  const Icon = SECTIONS.find((section) => section.to === to)?.icon;
  return (
    <span
      aria-hidden
      className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"
    >
      {Icon && <Icon className="size-5" />}
    </span>
  );
}

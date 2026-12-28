import type { ComponentProps } from 'react';
import { cx } from './cx';

const LOOKS = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover border-transparent',
  secondary: 'bg-surface text-ink border-control hover:bg-sunken',
  quiet: 'border-transparent text-ink hover:bg-sunken',
  danger: 'border-transparent bg-danger text-surface hover:opacity-90',
};

interface Props extends ComponentProps<'button'> {
  look?: keyof typeof LOOKS;
  /** Only an icon: give it an aria-label. */
  square?: boolean;
}

export function Button({ look = 'secondary', square, className, ...rest }: Props) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border font-medium',
        'whitespace-nowrap disabled:opacity-50 [&_svg]:size-4',
        square ? 'w-8' : 'px-3',
        LOOKS[look],
        className,
      )}
      {...rest}
    />
  );
}

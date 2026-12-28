import { Tooltip as Base } from 'radix-ui';
import type { ReactNode } from 'react';

/** Extra words for a button or a mark. Never the only place for something that people need. */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <Base.Provider delayDuration={300}>
      <Base.Root>
        <Base.Trigger asChild>{children}</Base.Trigger>
        <Base.Portal>
          <Base.Content
            sideOffset={5}
            className="z-50 max-w-72 rounded-md bg-ink px-2.5 py-1.5 text-sm text-surface"
          >
            {text}
          </Base.Content>
        </Base.Portal>
      </Base.Root>
    </Base.Provider>
  );
}

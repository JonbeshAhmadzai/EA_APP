import { useEffect, useRef, useState } from 'react';

interface Props {
  tabs: { id: string; title: string }[];
}

/** Links to the blocks of a long report. The block that is in view is marked. */
export function Tabs({ tabs }: Props) {
  const [current, setCurrent] = useState(tabs[0]?.id);
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    const follow = () => {
      // eslint-disable-next-line app/no-figures -- pixels
      const under = (list.current?.getBoundingClientRect().bottom ?? 0) + 40;
      const { scrollHeight } = document.documentElement;
      // eslint-disable-next-line app/no-figures -- pixels
      const end = window.scrollY > 0 && window.scrollY + window.innerHeight >= scrollHeight - 2;
      const passed = tabs.filter(({ id }) => {
        const block = document.getElementById(id);
        return block && block.getBoundingClientRect().top <= under;
      });
      setCurrent((end ? tabs : passed).at(-1)?.id ?? tabs[0]?.id);
    };
    follow();
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      window.removeEventListener('scroll', follow);
    };
  }, [tabs]);

  useEffect(() => {
    const row = list.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current]');
    // eslint-disable-next-line app/no-figures -- pixels
    if (row && tab) row.scrollLeft = tab.offsetLeft - row.clientWidth / 2;
  }, [current]);

  return (
    <nav ref={list} aria-label="Blocks" className="relative -mx-2.5 flex overflow-x-auto">
      {tabs.map(({ id, title }) => (
        <a
          key={id}
          href={`#${id}`}
          aria-current={id === current ? 'location' : undefined}
          className="border-b-3 border-transparent px-2.5 py-1.5 text-sm whitespace-nowrap text-muted hover:text-ink focus-visible:-outline-offset-2 aria-[current]:border-accent aria-[current]:font-semibold aria-[current]:text-ink"
        >
          {title}
        </a>
      ))}
    </nav>
  );
}

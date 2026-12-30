import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useRight } from '../accounts/account';
import { monthLabel } from '../analysis/labels';
import { FIRST } from '../data/codes';
import { reports, type Letter } from '../reports/reports';
import { ReportSketch } from './ReportSketch';

const CARD =
  'flex h-full flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs hover:border-accent hover:shadow-md';

function Content({
  letter,
  title,
  question,
  children,
}: {
  letter?: Letter;
  title: string;
  question: string;
  children?: ReactNode;
}) {
  return (
    <>
      <span className="border-b border-line bg-page px-2 py-2.5">
        <ReportSketch letter={letter} />
      </span>
      <span className="flex flex-1 flex-col px-3.5 py-3">
        <span className="font-semibold">{title}</span>
        <span className="mt-0.5 text-sm text-muted">{question}</span>
        {children}
      </span>
    </>
  );
}

/** All reports, and Data explorer for everything else. */
export function ReportCards({ details }: { details?: Record<Letter, string> }) {
  const works = useRight('work');
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {reports.map(({ id, letter, title, question }) => (
        <li key={id}>
          <Link to="/analysis/$report" params={{ report: id }} className={CARD}>
            <Content letter={letter} title={title} question={question}>
              {details && (
                <span className="mt-auto pt-3 text-sm">
                  <span className="block border-t border-line pt-2">{details[letter]}</span>
                </span>
              )}
            </Content>
          </Link>
        </li>
      ))}
      {works && (
        <li>
          <Link to="/explorer" className={CARD}>
            <Content title="Data explorer" question="Something else: choose products and countries">
              {details && (
                <span className="mt-auto pt-3 text-sm">
                  <span className="block border-t border-line pt-2">
                    Every month since {monthLabel(FIRST)}, or straight from Eurostat
                  </span>
                </span>
              )}
            </Content>
          </Link>
        </li>
      )}
    </ul>
  );
}

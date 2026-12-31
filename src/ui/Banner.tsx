import type { ReactNode } from 'react';

interface Props {
  tone?: 'good' | 'bad' | 'even';
  title: string;
  children: ReactNode;
  matchup?: string;
  actions?: ReactNode;
}

/** One strip above the field: what to do before the snap, the breakdown after it. */
export function Banner({ tone, title, children, matchup, actions }: Props) {
  return (
    <section className={`banner ${tone ?? ''}`} aria-live="polite">
      <h2>{title}</h2>
      <div className="banner-text">
        {matchup && <p className="matchup">{matchup}</p>}
        <p>{children}</p>
      </div>
      {actions && <div className="banner-actions">{actions}</div>}
    </section>
  );
}

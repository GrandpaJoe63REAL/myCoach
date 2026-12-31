import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { QUARTER_CHOICES, type Settings } from './storage';

export interface MenuItem {
  label: string;
  detail?: string;
  onPick: () => void;
}

/** A list of choices. The arrow keys move through it, and Enter picks. */
export function MenuList({ items }: { items: MenuItem[] }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => list.current?.querySelector('button')?.focus({ preventScroll: true }), []);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length].focus();
  };
  return (
    <ul className="menu-list" ref={list} onKeyDown={onKeyDown}>
      {items.map(({ label, detail, onPick }) => (
        <li key={label}>
          {/* The highlight follows the mouse as well as the keys, so only one row is ever lit. */}
          <button type="button" onClick={onPick} onPointerMove={(e) => e.currentTarget.focus({ preventScroll: true })}>
            <strong>{label}</strong>
            {detail && <span>{detail}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A page inside a menu, with a way back. */
export function MenuPage({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <section className="menu-page">
      <h2>{title}</h2>
      {children}
      <button type="button" ref={back} onClick={onBack}>Back</button>
    </section>
  );
}

export function HowToPlay() {
  return (
    <ol className="how-to">
      <li><b>Read the defense.</b> Count the deep safeties before you pick a play. The AI often lines up in one coverage and plays another.</li>
      <li><b>Call or draw a play.</b> Choose a formation and a play from the playbook, or open Draw play to set your own players and routes.</li>
      <li><b>Set the QB’s reads.</b> He looks at receivers in the order on the board and throws to the first one open. An alert, marked A, goes first when the defense shows the right look.</li>
      <li><b>Build a playbook.</b> In the playbook creator, draw plays one after another and see how each does against every coverage. Call them in a game from My plays.</li>
      <li><b>Snap the ball.</b> The play runs in 3D. Afterward, the breakdown tells you why it worked or didn't.</li>
      <li><b>Mix it up.</b> The AI tracks your last 8 calls. Repeat a type of play and it will be waiting.</li>
      <li><b>Stop the AI.</b> When it has the ball, call the coverages yourself or skip to your next drive.</li>
    </ol>
  );
}

const minutes = (seconds: number) => `${seconds / 60} min`;

export function SettingsForm({ settings, onChange, inGame }: { settings: Settings; onChange: (s: Settings) => void; inGame?: boolean }) {
  return (
    <div className="settings">
      <fieldset>
        <legend>Watch plays</legend>
        <div className="tabs">
          <button type="button" aria-pressed={settings.view === '3d'} onClick={() => onChange({ ...settings, view: '3d' })}>In 3D</button>
          <button type="button" aria-pressed={settings.view === 'board'} onClick={() => onChange({ ...settings, view: 'board' })}>On the board</button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Quarter length</legend>
        <div className="tabs">
          {QUARTER_CHOICES.map((n) => (
            <button key={n} type="button" aria-pressed={settings.quarterSeconds === n} onClick={() => onChange({ ...settings, quarterSeconds: n })}>{minutes(n)}</button>
          ))}
        </div>
        {inGame && <p>This starts with your next game.</p>}
      </fieldset>
    </div>
  );
}

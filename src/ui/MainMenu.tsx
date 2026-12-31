import { useState } from 'react';
import { clockText } from '../game/gameState';
import { MenuBackdrop } from './MenuBackdrop';
import { HowToPlay, MenuList, MenuPage, SettingsForm, type MenuItem } from './MenuParts';
import type { SavedGame, Settings } from './storage';

interface Props {
  saved: SavedGame | null;
  /** How many plays you have made. */
  playCount: number;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onContinue: (saved: SavedGame) => void;
  onNew: () => void;
  onCreate: () => void;
}

/** What you see when the game opens. */
export function MainMenu({ saved, playCount, settings, onSettings, onContinue, onNew, onCreate }: Props) {
  const [page, setPage] = useState<'home' | 'new' | 'how' | 'settings'>('home');
  const home = () => setPage('home');

  const items: MenuItem[] = [
    { label: 'New game', detail: saved ? undefined : 'You get the ball first', onPick: () => (saved ? setPage('new') : onNew()) },
    {
      label: 'Playbook creator', onPick: onCreate,
      detail: playCount ? `${playCount} ${playCount === 1 ? 'play' : 'plays'} saved` : 'Draw, rate and save your own plays',
    },
    { label: 'How to play', onPick: () => setPage('how') },
    { label: 'Settings', onPick: () => setPage('settings') },
  ];
  if (saved) {
    const { score, quarter, clock } = saved.game;
    items.unshift({ label: 'Continue', detail: `You ${score.you}, AI ${score.ai}. Quarter ${quarter}, ${clockText(clock)}`, onPick: () => onContinue(saved) });
  }

  return (
    <div className={page === 'home' ? 'main-menu' : 'main-menu inner'} onKeyDown={(e) => { if (e.key === 'Escape') home(); }}>
      <MenuBackdrop />
      <main>
        <header>
          <h1>myCoach</h1>
          {page === 'home' && <p>Chess with a football playbook.</p>}
        </header>
        {page === 'home' && <MenuList items={items} />}
        {page === 'new' && (
          <section className="menu-page">
            <h2>Start over?</h2>
            <p>Your unfinished game will be lost.</p>
            <MenuList items={[{ label: 'Keep my game', onPick: home }, { label: 'Start a new game', onPick: onNew }]} />
          </section>
        )}
        {page === 'how' && <MenuPage title="How to play" onBack={home}><HowToPlay /></MenuPage>}
        {page === 'settings' && <MenuPage title="Settings" onBack={home}><SettingsForm settings={settings} onChange={onSettings} /></MenuPage>}
      </main>
    </div>
  );
}

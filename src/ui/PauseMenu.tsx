import { useEffect, useRef, useState } from 'react';
import { HowToPlay, MenuList, MenuPage, SettingsForm } from './MenuParts';
import type { Settings } from './storage';

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
  onClose: () => void;
  onNewDrive: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

/** The menu during a game. The play on screen waits while it is open. */
export function PauseMenu({ settings, onSettings, onClose, onNewDrive, onRestart, onQuit }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<'home' | 'restart' | 'how' | 'settings'>('home');
  const home = () => setPage('home');
  useEffect(() => {
    const dialog = box.current!;
    if (!dialog.open) dialog.showModal();
    // Opening moves focus to the dialog's first button, which is the first row.
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={box} className="pause" aria-label="Game menu"
      onCancel={(e) => { e.preventDefault(); if (page === 'home') onClose(); else home(); }}
      onClick={(e) => { if (e.target === box.current) onClose(); }}
    >
      <div>
        {page === 'home' && (
          <>
            <h2>Paused</h2>
            <MenuList items={[
              { label: 'Resume', onPick: onClose },
              { label: 'New drive', detail: 'Your ball at the 25. The score and clock stay.', onPick: onNewDrive },
              { label: 'Restart game', onPick: () => setPage('restart') },
              { label: 'How to play', onPick: () => setPage('how') },
              { label: 'Settings', onPick: () => setPage('settings') },
              { label: 'Main menu', detail: 'Your game is saved.', onPick: onQuit },
            ]} />
          </>
        )}
        {page === 'restart' && (
          <>
            <h2>Start over?</h2>
            <p>The score and the clock go back to the start.</p>
            <MenuList items={[{ label: 'Keep playing', onPick: onClose }, { label: 'Restart game', onPick: onRestart }]} />
          </>
        )}
        {page === 'how' && <MenuPage title="How to play" onBack={home}><HowToPlay /></MenuPage>}
        {page === 'settings' && <MenuPage title="Settings" onBack={home}><SettingsForm settings={settings} onChange={onSettings} inGame /></MenuPage>}
      </div>
    </dialog>
  );
}

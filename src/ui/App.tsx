import { useState } from 'react';
import { Game } from './Game';
import { MainMenu } from './MainMenu';
import { PlaybookCreator } from './PlaybookCreator';
import { loadGame, loadPlays, loadSettings, saveSettings, startGame, type SavedGame, type Settings } from './storage';

/** Switches between the main menu and the two modes: a game, and the playbook creator. */
export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [playing, setPlaying] = useState<SavedGame | null>(null);

  const [creating, setCreating] = useState(false);

  const change = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  if (playing) return <Game start={playing} settings={settings} onSettings={change} onQuit={() => setPlaying(null)} />;
  if (creating) return <PlaybookCreator onQuit={() => setCreating(false)} />;
  return (
    <MainMenu
      saved={loadGame()} playCount={loadPlays().length} settings={settings} onSettings={change}
      onCreate={() => setCreating(true)} onContinue={setPlaying} onNew={() => setPlaying(startGame(Math.random, settings.quarterSeconds))}
    />
  );
}

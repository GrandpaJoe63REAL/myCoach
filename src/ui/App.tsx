import { useState } from 'react';
import { Game } from './Game';
import { MainMenu } from './MainMenu';
import { loadGame, loadSettings, saveSettings, startGame, type SavedGame, type Settings } from './storage';

/** Switches between the main menu and a game. */
export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [playing, setPlaying] = useState<SavedGame | null>(null);

  const change = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  if (playing) return <Game start={playing} settings={settings} onSettings={change} onQuit={() => setPlaying(null)} />;
  return (
    <MainMenu
      saved={loadGame()} settings={settings} onSettings={change}
      onContinue={setPlaying} onNew={() => setPlaying(startGame(Math.random, settings.quarterSeconds))}
    />
  );
}

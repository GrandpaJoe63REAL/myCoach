import { useState } from 'react';
import type { Drawing } from '../game/customPlay';
import { loadPlays, newPlayId, playName, savePlays, type SavedPlay } from './storage';

/** Keeps a play you drew during a game, so you can call it again. */
export function SaveDrawn({ drawing, disabled, onSaved }: { drawing: Drawing; disabled: boolean; onSaved: (plays: SavedPlay[]) => void }) {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const save = () => {
    const plays = loadPlays();
    const saved = { id: newPlayId(), name: playName(name, plays), drawing };
    const all = [...plays, saved];
    setMessage(savePlays(all) ? `${saved.name} is in My plays.` : `${saved.name} is in My plays until you close the page.`);
    setName('');
    onSaved(all);
  };
  return (
    <div className="save-drawn">
      <input type="text" aria-label="Play name" placeholder="Name this play" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" disabled={disabled} onClick={save}>Save to My plays</button>
      <p role="status">{message}</p>
    </div>
  );
}

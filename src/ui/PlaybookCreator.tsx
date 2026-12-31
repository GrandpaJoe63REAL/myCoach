import { useEffect, useMemo, useState } from 'react';
import { makeCall } from '../game/alignment';
import { buildCustomPlay, clearRoutes, drawingProblem, hasDrawing, mirror, type Drawing } from '../game/customPlay';
import { COVERAGES } from '../game/defense';
import type { Spot } from '../game/gameState';
import { readsText } from '../game/progression';
import { RATED_FROM, SITUATIONS, type SituationId } from '../game/rating';
import type { CoverageId } from '../game/types';
import { PlayLines, ReadBadges } from './diagram';
import { DrawControls, type DrawTool } from './DrawControls';
import { FieldView } from './FieldView';
import { PlayCard } from './PlayCard';
import { percent, RatingPanel, verdict } from './RatingPanel';
import { loadDraft, loadPlays, newPlayId, playFrom, playName, saveDraft, savePlays, type SavedPlay } from './storage';
import { useRating } from './useRating';

const same = (a: Drawing, b: Drawing) => JSON.stringify(a) === JSON.stringify(b);

/** Where you draw and rate plays outside a game, one after another. The real game can call every one of them. */
export function PlaybookCreator({ onQuit }: { onQuit: () => void }) {
  const [first] = useState(loadDraft);
  const [plays, setPlays] = useState<SavedPlay[]>(loadPlays);
  const [drawing, setDrawing] = useState(first.drawing);
  const [name, setName] = useState(first.name);
  const [editing, setEditing] = useState<string | null>(() => (plays.some((p) => p.id === first.editing) ? first.editing : null));
  const [tool, setTool] = useState<DrawTool>('routes');
  const [situation, setSituation] = useState<SituationId>('first');
  const [coverage, setCoverage] = useState<CoverageId | null>(null);
  const [kept, setKept] = useState(true);
  const [message, setMessage] = useState('');
  const [deleted, setDeleted] = useState<{ play: SavedPlay; at: number } | null>(null);
  /** What to do once you decide about the changes on the board. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  useEffect(() => void saveDraft({ drawing, name, editing }), [drawing, name, editing]);

  const change = (next: SavedPlay[]) => {
    setPlays(next);
    setKept(savePlays(next));
  };

  const play = useMemo(() => (hasDrawing(drawing) ? buildCustomPlay(drawing) : null), [drawing]);
  const problem = drawingProblem(drawing);
  const { rating, progress } = useRating(problem ? null : play);

  const original = plays.find((p) => p.id === editing);
  const unsaved = original ? !same(original.drawing, drawing) || original.name !== name : hasDrawing(drawing);

  // Saved plays that have no rating yet get one in turn, once the play on the board is done.
  const waiting = plays.find((p) => !p.rating);
  const next = useMemo(() => (waiting ? playFrom(waiting) : null), [waiting]);
  const { rating: nextRating } = useRating(rating || problem ? next : null, 50);
  useEffect(() => {
    if (waiting && nextRating) change(plays.map((p) => (p === waiting ? { ...p, rating: nextRating.overall } : p)));
  }, [waiting, nextRating]);

  const show = (d: Drawing, called: string, id: string | null) => {
    setDrawing(d);
    setName(called);
    setEditing(id);
    setLeaving(null);
  };
  /** Runs right away when nothing would be lost, and asks first when something would. */
  const leaveFor = (act: () => void) => {
    setMessage('');
    if (!unsaved) return act();
    setLeaving(() => act);
    // The question is in the bar above the field.
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = () => {
    const saved: SavedPlay = { id: original?.id ?? newPlayId(), name: playName(name, plays, original?.id), drawing, rating: rating?.overall };
    change(original ? plays.map((p) => (p.id === saved.id ? saved : p)) : [...plays, saved]);
    setMessage(`${saved.name} is saved.`);
    setDeleted(null);
    return saved;
  };
  const saveAndStay = () => {
    const saved = save();
    show(drawing, saved.name, saved.id);
  };
  const startNew = () => show(clearRoutes(drawing), '', null);
  const saveAndNext = () => {
    save();
    startNew();
  };
  const open = (p: SavedPlay) => {
    show(p.drawing, p.name, p.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const copy = (p: SavedPlay, d: Drawing, called: string) => {
    const twin: SavedPlay = { id: newPlayId(), name: playName(called, plays), drawing: d, rating: d === p.drawing ? p.rating : undefined };
    const at = plays.indexOf(p) + 1;
    change([...plays.slice(0, at), twin, ...plays.slice(at)]);
    setMessage(`${twin.name} is saved.`);
    setDeleted(null);
  };
  const remove = (p: SavedPlay) => {
    setDeleted({ play: p, at: plays.indexOf(p) });
    setMessage(`${p.name} is deleted.`);
    change(plays.filter((o) => o !== p));
    // Its drawing stays on the board as a new play.
    if (editing === p.id) setEditing(null);
  };
  const restore = () => {
    if (!deleted) return;
    change([...plays.slice(0, deleted.at), deleted.play, ...plays.slice(deleted.at)]);
    setMessage(`${deleted.play.name} is back.`);
    setDeleted(null);
  };

  const { formation } = drawing;
  const { down, toGo } = SITUATIONS.find((s) => s.id === situation)!;
  const spot: Spot = { possession: 'you', ballOn: RATED_FROM, down, toGo };
  const defense = useMemo(() => (coverage ? makeCall(coverage, 100 - RATED_FROM, {}, formation) : null), [coverage, formation]);
  const hint = problem ?? (play && readsText(play)) ?? '';

  return (
    <div className="app creator">
      <header className="hud">
        <h1>Playbook creator</h1>
        <button type="button" className="menu-button" onClick={onQuit}>Main menu</button>
      </header>
      <main>
        <div className="board">
          <div className="save-bar">
            {leaving ? (
              <>
                <p><b>{original ? `Save your changes to ${original.name}?` : 'Save this play first?'}</b></p>
                <button type="button" onClick={() => setLeaving(null)}>Go back</button>
                <button type="button" onClick={leaving}>{original ? 'Discard changes' : 'Discard it'}</button>
                <button type="button" className="primary" disabled={!!problem} onClick={() => { save(); leaving(); }}>Save</button>
              </>
            ) : (
              <>
                <input
                  type="text" aria-label="Play name" placeholder={`Name it, or leave blank for ${playName('', plays)}`} maxLength={40}
                  value={name} onChange={(e) => setName(e.target.value)}
                />
                {original && <button type="button" onClick={() => leaveFor(startNew)}>New play</button>}
                <button type="button" disabled={!!problem || (!!original && !unsaved)} onClick={saveAndStay}>{original ? 'Save changes' : 'Save'}</button>
                {!original && <button type="button" className="primary" disabled={!!problem} onClick={saveAndNext}>Save and draw next</button>}
              </>
            )}
          </div>
          <div className="picture">
            <FieldView
              spot={spot} players={{ ...formation.spots, ...defense?.look }} ball={formation.spots.QB} formation={formation} defense={defense}
              tool={tool} drawing={drawing} onDraw={setDrawing} label="Football field for drawing a play."
            >
              {play && <PlayLines play={play} against={defense} />}
              {play && <ReadBadges play={play} />}
            </FieldView>
          </div>
          <div className="actions">
            <p>{hint}</p>
            {coverage && <button type="button" onClick={() => setCoverage(null)}>Hide {COVERAGES[coverage].name}</button>}
          </div>
          <RatingPanel
            rating={problem ? null : rating} progress={progress} problem={problem} situation={situation} onSituation={setSituation}
            coverage={coverage} onCoverage={setCoverage}
          />
        </div>
        <aside>
          <DrawControls drawing={drawing} onChange={setDrawing} tool={tool} onTool={setTool} disabled={false} />
        </aside>
      </main>
      <section className="saved" aria-label="Your plays">
        <header>
          <h2>Your plays{plays.length > 0 && ` (${plays.length})`}</h2>
          <p role="status">{message}</p>
          {deleted && <button type="button" onClick={restore}>Undo</button>}
        </header>
        {!kept && <p className="note">This browser isn’t letting the game store plays, so they will be gone when you close the page.</p>}
        {plays.length === 0 ? <p className="empty">Plays you save show up here, and under My plays in a real game.</p> : (
          <ul>
            {plays.map((p) => (
              <li key={p.id}>
                <PlayCard play={playFrom(p)} selected={p.id === editing} onSelect={() => p.id !== editing && leaveFor(() => open(p))}>
                  <p>
                    {p.rating
                      ? <><b className={verdict(p.rating[situation], situation).toLowerCase()}>{percent(p.rating[situation])}</b> on {SITUATIONS.find((s) => s.id === situation)!.name}</>
                      : 'Rating…'}
                  </p>
                </PlayCard>
                <div>
                  <button type="button" aria-label={`Copy ${p.name}`} onClick={() => copy(p, p.drawing, p.name)}>Copy</button>
                  <button type="button" aria-label={`Make a flipped copy of ${p.name}`} onClick={() => copy(p, mirror(p.drawing), `${p.name} flipped`)}>Flip copy</button>
                  <button type="button" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

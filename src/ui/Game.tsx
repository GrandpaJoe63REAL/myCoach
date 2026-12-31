import { useEffect, useMemo, useState } from 'react';
import { buildCustomPlay, drawingProblem, hasDrawing, type Drawing } from '../game/customPlay';
import { COVERAGES } from '../game/defense';
import {
  canKickFieldGoal, canPunt, describeSpot, downText, finishSnap, kick, newDrive, nextDown, resolveAiKick,
  simulateDrive, snapDefense, snapOffense, takeOverDefense, yardsToGoal, yourDefense, type GameState,
} from '../game/gameState';
import { fieldGoalDistance } from '../game/offenseAI';
import { BASE_FORMATION } from '../game/formations';
import { lineUp } from '../game/alignment';
import { FRONT_NAME, planFor, SCHEME_NAME, withBlocking } from '../game/line';
import { readsText } from '../game/progression';
import type { SchemeFamily } from '../game/line/types';
import type { CoverageId, DefenseCall, Formation, Play, PlayerId, Shell, Vec } from '../game/types';
import { Banner } from './Banner';
import { BlockingSelect } from './BlockingSelect';
import { CoverageBook, Playbook, SavedPlays } from './Cards';
import { CoverageLines, PlayLines, ReadBadges } from './diagram';
import { DrawControls, type DrawTool } from './DrawControls';
import { Field3D } from './Field3D';
import { FieldView } from './FieldView';
import { Hud } from './Hud';
import { TendencyPanel } from './TendencyPanel';
import { PauseMenu } from './PauseMenu';
import { Splash } from './Splash';
import { SaveDrawn } from './SaveDrawn';
import { loadPlays, saveGame, startGame, type CallMode, type SavedGame, type Settings } from './storage';
import { sampleFrame, usePlayback, type Speed } from './usePlayback';

const rng = Math.random;

const LOOK_TEXT: Record<Shell, string> = {
  'none-high': 'No safety is deep. It looks like a blitz.',
  'one-high': 'One safety is deep. It looks like Cover 1, Cover 3 or a zone blitz.',
  'two-high': 'Two safeties are deep. It looks like Cover 2, Tampa 2, 2-Man, Quarters or Cover 6.',
  prevent: 'Everyone is backed up. It looks like Prevent.',
};

function readLook({ look, lookShell }: DefenseCall): string {
  if (lookShell === 'two-high' && look.SS.y < 9) return 'A safety came down to match your extra blockers, so it is harder to tell what is coming.';
  return `${LOOK_TEXT[lookShell]} It could also be a disguise.`;
}

/** Names the blocking, and the front the line sees. */
function blockingText(play: Play, call: DefenseCall | null): string {
  if (!call) return '';
  const { scheme, read } = planFor(play, call);
  return `Blocking: ${SCHEME_NAME[scheme]} against ${FRONT_NAME[read.front]}.`;
}

interface Props {
  /** A new game, or one picked back up. */
  start: SavedGame;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onQuit: () => void;
}

export function Game({ start, settings, onSettings, onQuit }: Props) {
  const [game, setGame] = useState<GameState>(start.game);
  const [play, setPlay] = useState<Play | null>(null);
  const [blocking, setBlocking] = useState<SchemeFamily | null>(null);
  const [coverage, setCoverage] = useState<CoverageId | null>(null);
  const [mode, setMode] = useState(start.mode);
  const [plays, setPlays] = useState(loadPlays);
  const [formation, setFormation] = useState<Formation>(start.formation);
  const [tool, setTool] = useState<DrawTool>('routes');
  const [drawing, setDrawing] = useState<Drawing>(start.drawing);
  const [run, setRun] = useState(0);
  const [speed, setSpeed] = useState<Speed>('live');
  const [replaying, setReplaying] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [can3d, setCan3d] = useState(true);

  const { view } = settings;
  const setView = (next: Settings['view']) => onSettings({ ...settings, view: next });

  useEffect(() => saveGame({ game, mode, formation, drawing }), [game, mode, formation, drawing]);

  const { phase, report } = game;
  const showing = phase === 'live' || phase === 'result' ? report : null;
  const { frame, skip } = usePlayback(showing?.result, run, speed, can3d ? view : 'board', menuOpen, () => {
    setReplaying(false);
    setGame(finishSnap);
  });

  /** Each new play starts with its own blocking. */
  const pickPlay = (next: Play | null) => {
    setPlay(next);
    setBlocking(null);
  };
  const pickMode = (next: CallMode) => {
    if (next === mode) return;
    setMode(next);
    pickPlay(null);
  };
  const update = (next: GameState) => {
    setGame(next);
    pickPlay(null);
    setReplaying(false);
  };
  const snap = (next: GameState) => {
    if (next === game) return;
    setSpeed('live');
    setRun(run + 1);
    setGame(next);
  };

  const restart = () => {
    const fresh = startGame(rng, settings.quarterSeconds);
    setMode(fresh.mode);
    setFormation(fresh.formation);
    setDrawing(fresh.drawing);
    setCoverage(null);
    update(fresh.game);
  };
  const fromMenu = (act: () => void) => () => {
    setMenuOpen(false);
    act();
  };

  const spot = showing?.spot ?? game;
  const yourBall = spot.possession === 'you';
  const calling = phase === 'call';
  // Plays are called on the flat board, and run in 3D.
  const in3d = can3d && view === '3d' && !!showing?.result;
  const drawMode = mode === 'draw' && yourBall;
  const custom = useMemo(() => (hasDrawing(drawing) ? buildCustomPlay(drawing) : null), [drawing]);
  const called = drawMode ? custom : play;
  const chosen = called && withBlocking(called, blocking);
  const problem = drawMode ? drawingProblem(drawing) : null;
  const aiKick = calling && game.offense && game.offense.type !== 'play' ? game.offense.type : null;

  // What is standing on the field right now.
  let players: Partial<Record<PlayerId, Vec>>;
  // The AI shows its formation before you pick a coverage, just as you show yours.
  const lined = showing?.play?.formation
    ?? (!yourBall ? (game.offense?.type === 'play' ? game.offense.play.formation : BASE_FORMATION) : drawMode ? drawing.formation : mode === 'mine' && play ? play.formation : formation);
  const defense = showing?.call
    ?? (!calling ? null : yourBall ? game.defense && lineUp(game.defense, lined, yardsToGoal(game)) : coverage && !aiKick ? yourDefense(coverage, yardsToGoal(game), lined) : null);
  let ball: Vec = lined.spots.QB;
  if (showing?.result) {
    ({ players, ball } = sampleFrame(showing.result, frame));
  } else {
    players = phase === 'final' ? {} : { ...lined.spots, ...defense?.look };
  }

  // The big words wait for the whistle. A play that was already over when the game was picked back up gets none.
  const over = showing && showing !== start.game.report && (!showing.result || frame >= showing.result.ball.length - 1);
  const splash = over ? showing : null;

  const snapBall = () => {
    if (yourBall && chosen && !problem) snap(snapOffense(game, chosen, rng));
    if (!yourBall && coverage) snap(snapDefense(game, coverage, rng));
  };

  return (
    <div className="app">
      <Hud game={game} spot={spot} onMenu={() => setMenuOpen(true)} />
      {menuOpen && (
        <PauseMenu
          settings={settings} onSettings={onSettings} onClose={() => setMenuOpen(false)} onQuit={onQuit}
          onNewDrive={fromMenu(() => update(newDrive(game, rng)))} onRestart={fromMenu(restart)}
        />
      )}
      <main>
        <div className="board">
          {renderBanner()}
          <div className="picture">
            <Field3D
              result={showing?.result} spot={spot} frame={frame} run={run} hidden={!in3d} onUnsupported={() => setCan3d(false)}
              label={`The play in 3D from behind the quarterback. ${downText(spot)}, ball on ${describeSpot(spot)}.`}
            />
            {!in3d && <FieldView
              spot={spot} players={players} ball={ball} formation={lined} defense={defense} tool={tool}
              drawing={calling && drawMode ? drawing : undefined} onDraw={setDrawing}
              label={`Football field. ${downText(spot)}, ball on ${describeSpot(spot)}.`}
            >
              {showing?.play && <PlayLines play={showing.play} against={showing.call} faded />}
              {calling && yourBall && chosen && <PlayLines key={chosen.id} play={chosen} against={defense} />}
              {calling && yourBall && chosen && <ReadBadges play={chosen} />}
              {calling && !yourBall && defense && <CoverageLines call={defense} against={lined} />}
            </FieldView>}
            {splash && <Splash report={splash} />}
          </div>
          {renderActions()}
        </div>
        <aside>
          {yourBall ? (
            <>
              <div className="tabs" role="group" aria-label="How to call the play">
                <button type="button" aria-pressed={mode === 'playbook'} onClick={() => pickMode('playbook')}>Playbook</button>
                <button type="button" aria-pressed={mode === 'mine'} onClick={() => pickMode('mine')}>My plays</button>
                <button type="button" aria-pressed={drawMode} onClick={() => pickMode('draw')}>Draw play</button>
              </div>
              {drawMode
                ? (
                  <>
                    <DrawControls drawing={drawing} onChange={setDrawing} tool={tool} onTool={setTool} disabled={!calling} />
                    <SaveDrawn drawing={drawing} disabled={!!problem} onSaved={setPlays} />
                  </>
                )
                : mode === 'mine' ? <SavedPlays plays={plays} selected={play?.id} onSelect={pickPlay} disabled={!calling} />
                : <Playbook
                    formation={formation} onFormation={(f) => { setFormation(f); pickPlay(null); }}
                    selected={play?.id} onSelect={pickPlay} disabled={!calling}
                  />}
            </>
          ) : (
            <>
              <h2 className="panel-title">Call your defense</h2>
              <CoverageBook selected={coverage ?? undefined} onSelect={setCoverage} disabled={!calling || !!aiKick} />
            </>
          )}
          <TendencyPanel calls={yourBall ? game.yourCalls : game.aiCalls} yours={yourBall} />
        </aside>
      </main>
    </div>
  );

  function renderBanner() {
    if (phase === 'final') {
      const { you, ai } = game.score;
      return (
        <Banner tone={you > ai ? 'good' : you < ai ? 'bad' : 'even'} title={you > ai ? 'You win' : you < ai ? 'The AI wins' : 'Tie game'}
          actions={<><button type="button" onClick={onQuit}>Main menu</button><button type="button" className="primary" onClick={restart}>Play again</button></>}>
          Final score: you {you}, AI {ai}.
        </Banner>
      );
    }
    if (phase === 'live') return <Banner title={yourBall ? showing!.play!.name : 'The AI snaps it'}>The ball is live.</Banner>;
    if (phase === 'result' && report) {
      const matchup = report.play && report.call ? `${report.play.name} vs. ${COVERAGES[report.call.coverage].name}` : undefined;
      return (
        <Banner tone={report.tone} title={report.headline} matchup={matchup}
          actions={
            <>
              {report.result && (
                <button type="button" disabled={replaying} onClick={() => { setSpeed('slow'); setReplaying(true); setRun(run + 1); }}>Slow replay</button>
              )}
              <button type="button" className="primary" onClick={() => update(nextDown(game, rng))}>Continue</button>
            </>
          }>
          {report.detail} {report.note && <b>{report.note}</b>}
        </Banner>
      );
    }
    if (phase === 'choice') {
      return (
        <Banner title="The AI has the ball"
          actions={
            <>
              <button type="button" onClick={() => update(simulateDrive(game, rng))}>Simulate to my next drive</button>
              <button type="button" className="primary" onClick={() => update(takeOverDefense(game))}>Call the defense</button>
            </>
          }>
          It starts at {describeSpot(game)}. Do you want to call the defense, or skip to your next drive?
        </Banner>
      );
    }
    if (aiKick) {
      return (
        <Banner title={aiKick === 'punt' ? 'The AI is punting' : 'The AI is trying a field goal'}
          actions={<button type="button" className="primary" onClick={() => update(resolveAiKick(game, rng))}>Watch the kick</button>}>
          {aiKick === 'punt' ? 'You held it. You get the ball next.' : `It's a ${fieldGoalDistance(yardsToGoal(game))}-yd attempt.`}
        </Banner>
      );
    }
    if (yourBall) return <Banner title={downText(game)}>{readLook(defense!)}</Banner>;
    return <Banner title={downText(game)}>The AI lines up in {lined.name}. Choose a coverage to stop it.</Banner>;
  }

  function renderActions() {
    if (showing?.result) {
      return (
        <div className="actions">
          <p>{in3d ? 'Drag the field to look around.' : can3d ? '' : 'This browser could not start 3D, so plays run on the board.'}</p>
          {can3d && (
            <div className="tabs" role="group" aria-label="How to watch the play">
              <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>3D</button>
              <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}>Board</button>
            </div>
          )}
          {(phase === 'live' || replaying) && <button type="button" onClick={skip}>Skip</button>}
        </div>
      );
    }
    if (!calling || aiKick) return <div className="actions" />;
    const hint = yourBall
      ? problem && drawMode ? problem : chosen ? `${chosen.name} is ready. ${readsText(chosen)} ${blockingText(chosen, defense)}` : 'Pick a play to preview it on the field.'
      : coverage ? `${COVERAGES[coverage].name} is ready.` : 'Pick a coverage to preview it on the field.';
    return (
      <div className="actions">
        <p>{hint}</p>
        {yourBall && called && defense && (
          <BlockingSelect play={called} own={planFor(called, defense).scheme} called={blocking} onCall={setBlocking} />
        )}
        {canPunt(game) && yourBall && <button type="button" onClick={() => update(kick(game, 'punt', rng))}>Punt</button>}
        {canKickFieldGoal(game) && yourBall && (
          <button type="button" onClick={() => update(kick(game, 'fieldGoal', rng))}>Kick {fieldGoalDistance(yardsToGoal(game))}-yd field goal</button>
        )}
        {!yourBall && <button type="button" onClick={() => update(simulateDrive(game, rng))}>Simulate the rest</button>}
        <button type="button" className="primary snap" disabled={yourBall ? !chosen || !!problem : !coverage} onClick={snapBall}>Snap ball</button>
      </div>
    );
  }
}

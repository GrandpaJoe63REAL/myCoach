import {
  DRIVE_START, FIELD_GOAL_POINTS, FIELD_LENGTH, QUARTERS, QUARTER_SECONDS, SAFETY_POINTS, TOUCHBACK, TOUCHDOWN_POINTS,
} from './constants';
import { lineUp, makeCall } from './alignment';
import { callDefense, type Situation } from './defenseAI';
import { explain, headline } from './explain';
import { clamp } from './geometry';
import { fieldGoalChance, puntYards } from './kicking';
import { callOffense, fieldGoalDistance, MAX_FIELD_GOAL, type OffenseCall } from './offenseAI';
import { resolvePlay } from './resolvePlay';
import { between, type Rng } from './rng';
import type { CallRecord, CoverageId, DefenseCall, Formation, Play, PlayResult } from './types';

export type Team = 'you' | 'ai';
export const other = (t: Team): Team => (t === 'you' ? 'ai' : 'you');

/**
 * call: pick a play (or a defense). choice: the AI just got the ball, so call the defense or simulate?
 * live: the snap is animating. result: the breakdown is showing. final: the game is over.
 */
export type Phase = 'call' | 'choice' | 'live' | 'result' | 'final';

/** The down as it stood at the snap. */
export interface Spot {
  possession: Team;
  /** Yards from the offense's own goal line, 0 to 100. */
  ballOn: number;
  down: number;
  toGo: number;
}

export interface Report {
  tone: 'good' | 'bad' | 'even'; // from your side
  headline: string;
  detail: string;
  /** What it means for the drive: first down, turnover, score. */
  note: string;
  spot: Spot;
  /** Missing for kicks and simulated drives, which have nothing to animate. */
  play?: Play;
  call?: DefenseCall;
  result?: PlayResult;
}

export interface GameState extends Spot {
  phase: Phase;
  quarter: number;
  /** Seconds left in the quarter. */
  clock: number;
  /** How long each quarter lasts. */
  quarterSeconds: number;
  score: Record<Team, number>;
  yourCalls: CallRecord[];
  aiCalls: CallRecord[];
  yourCoverages: CoverageId[];
  /** Secret until the snap. The UI shows only `defense.look`. */
  defense: DefenseCall | null;
  offense: OffenseCall | null;
  report: Report | null;
  /** Where the game goes once the current snap has finished animating. */
  pending: GameState | null;
  /** You chose to call the defense on this AI drive. */
  callingDefense: boolean;
}

export const yardsToGoal = (s: Spot) => FIELD_LENGTH - s.ballOn;
const firstDown = (ballOn: number) => ({ ballOn, down: 1, toGo: Math.min(10, FIELD_LENGTH - ballOn) });

function situation(s: GameState): Situation {
  const lead = s.score.you - s.score.ai;
  return {
    down: s.down, toGo: s.toGo, yardsToGoal: yardsToGoal(s),
    lead: s.possession === 'you' ? lead : -lead,
    secondsLeft: (QUARTERS - s.quarter) * s.quarterSeconds + s.clock,
  };
}

/** Both sides commit before you act, so the AI never sees your call. */
function commit(s: GameState, rng: Rng): GameState {
  if (s.possession === 'you') return { ...s, defense: callDefense(situation(s), s.yourCalls, rng), offense: null };
  return { ...s, defense: null, offense: callOffense(situation(s), s.yourCoverages, rng) };
}

export function newGame(rng: Rng, quarterSeconds = QUARTER_SECONDS): GameState {
  return commit({
    phase: 'call', quarter: 1, clock: quarterSeconds, quarterSeconds, score: { you: 0, ai: 0 },
    possession: 'you', ...firstDown(DRIVE_START),
    yourCalls: [], aiCalls: [], yourCoverages: [],
    defense: null, offense: null, report: null, pending: null, callingDefense: false,
  }, rng);
}

/** A fresh set of downs for you. Keeps the score and the clock. */
export function newDrive(s: GameState, rng: Rng): GameState {
  if (s.quarter > QUARTERS || s.phase === 'final') return newGame(rng, s.quarterSeconds);
  const base = s.pending ?? s;
  if (base.phase === 'final') return newGame(rng, s.quarterSeconds);
  return commit({ ...base, phase: 'call', possession: 'you', ...firstDown(DRIVE_START), report: null, pending: null, callingDefense: false }, rng);
}

interface Change {
  state: GameState;
  note: string;
}

function giveBall(s: GameState, to: Team, ballOn: number): GameState {
  return { ...s, possession: to, ...firstDown(clamp(Math.round(ballOn), 1, 99)), callingDefense: false };
}

/** Runs the clock, and handles the ends of quarters and halves. */
function runClock({ state, note }: Change, seconds: number): Change {
  const clock = state.clock - seconds;
  if (clock > 0) return { state: { ...state, clock }, note };
  if (state.quarter >= QUARTERS) return { state: { ...state, clock: 0, phase: 'final' }, note: join(note, 'That is the end of the game.') };
  const next = { ...state, quarter: state.quarter + 1, clock: state.quarterSeconds };
  if (state.quarter === QUARTERS / 2) {
    // You took the opening kickoff, so the AI gets the ball after halftime.
    return { state: giveBall(next, 'ai', DRIVE_START), note: join(note, 'Halftime. The AI starts the second half with the ball.') };
  }
  return { state: next, note: join(note, `End of quarter ${state.quarter}.`) };
}

const join = (a: string, b: string) => (a ? `${a} ${b}` : b);
const team = (t: Team) => (t === 'you' ? 'You' : 'The AI');

/** Applies one snap to the score, the downs and the clock. */
export function applyResult(s: GameState, r: PlayResult, rng: Rng): Change {
  const offense = s.possession;
  const defense = other(offense);
  const seconds = r.outcome === 'incomplete' || r.facts.outOfBounds ? 6 : Math.round(between(rng, 22, 34));
  let change: Change;

  if (r.touchdown) {
    const score = { ...s.score, [offense]: s.score[offense] + TOUCHDOWN_POINTS };
    change = { state: giveBall({ ...s, score }, defense, DRIVE_START), note: `${TOUCHDOWN_POINTS} points with the kick.` };
  } else if (r.safety) {
    const score = { ...s.score, [defense]: s.score[defense] + SAFETY_POINTS };
    change = { state: giveBall({ ...s, score }, defense, 40), note: `${team(defense)} ${defense === 'you' ? 'get' : 'gets'} 2 points and the ball.` };
  } else if (r.outcome === 'interception') {
    const end = s.ballOn + (r.returnSpot ?? 0);
    const spot = end >= FIELD_LENGTH ? TOUCHBACK : FIELD_LENGTH - end;
    change = { state: giveBall(s, defense, spot), note: `${team(defense)} ${defense === 'you' ? 'take' : 'takes'} over.` };
  } else {
    const ballOn = s.ballOn + r.yards;
    if (r.yards >= s.toGo) {
      change = { state: { ...s, ...firstDown(ballOn) }, note: 'First down.' };
    } else if (s.down >= 4) {
      change = { state: giveBall(s, defense, FIELD_LENGTH - ballOn), note: 'Turnover on downs.' };
    } else {
      change = { state: { ...s, ballOn, down: s.down + 1, toGo: s.toGo - r.yards }, note: '' };
    }
  }
  return runClock(change, seconds);
}

/** Decides which screen comes after the breakdown. */
function nextPhase(s: GameState): Phase {
  if (s.phase === 'final') return 'final';
  return s.possession === 'ai' && !s.callingDefense ? 'choice' : 'call';
}

function toneOf(s: GameState, r: PlayResult): Report['tone'] {
  const gain = r.touchdown || (r.yards >= s.toGo && r.outcome !== 'interception') || (r.yards >= 4 && s.down < 3);
  const loss = r.outcome !== 'complete' && r.outcome !== 'run' ? true : r.yards < 2 || (s.down >= 3 && r.yards < s.toGo);
  if (!gain && !loss) return 'even';
  return gain === (s.possession === 'you') ? 'good' : 'bad';
}

function snap(s: GameState, play: Play, base: DefenseCall, rng: Rng): GameState {
  const call = lineUp(base, play.formation, yardsToGoal(s));
  const result = resolvePlay(play, call, yardsToGoal(s), rng);
  const { state, note } = applyResult(s, result, rng);
  const record: CallRecord = { playId: play.id, kind: play.kind, yards: result.yards };
  const yours = s.possession === 'you';
  const report: Report = {
    tone: toneOf(s, result), headline: headline(result), detail: explain(play, call, result, yours), note,
    spot: spotOf(s), play, call, result,
  };
  const after: GameState = {
    ...state, report, defense: null, offense: null, pending: null,
    yourCalls: yours ? [...s.yourCalls, record] : s.yourCalls,
    aiCalls: yours ? s.aiCalls : [...s.aiCalls, record],
    yourCoverages: yours ? s.yourCoverages : [...s.yourCoverages, call.coverage],
  };
  return { ...s, phase: 'live', report, pending: after };
}

const spotOf = ({ possession, ballOn, down, toGo }: Spot): Spot => ({ possession, ballOn, down, toGo });

/** You call a play on offense. */
export function snapOffense(s: GameState, play: Play, rng: Rng): GameState {
  if (s.phase !== 'call' || !s.defense) return s;
  return snap(s, play, s.defense, rng);
}

/** You call a coverage on defense. */
export function snapDefense(s: GameState, coverage: CoverageId, rng: Rng): GameState {
  if (s.phase !== 'call' || s.offense?.type !== 'play') return s;
  return snap(s, s.offense.play, yourDefense(coverage, yardsToGoal(s)), rng);
}

/** Your coverage, lined up against what the AI is showing. */
export const yourDefense = (coverage: CoverageId, toGoal: number, against?: Formation): DefenseCall => makeCall(coverage, toGoal, {}, against);

/** The animation is over: show the breakdown and the updated score. */
export function finishSnap(s: GameState): GameState {
  if (s.phase !== 'live' || !s.pending) return s;
  // Remember whether the game ended, because `phase` is about to say "result".
  return { ...s.pending, phase: 'result', pending: s.pending.phase === 'final' ? s.pending : null };
}

/** Leave the breakdown and set up the next down. */
export function nextDown(s: GameState, rng: Rng): GameState {
  if (s.phase !== 'result') return s;
  if (s.pending?.phase === 'final') return { ...s, phase: 'final', pending: null };
  return commit({ ...s, phase: nextPhase({ ...s, phase: 'call' }), report: null, pending: null }, rng);
}

const inHurry = (s: GameState) => s.quarter % 2 === 0 && s.clock <= 35;
export const canPunt = (s: GameState) => s.phase === 'call' && s.down === 4;
export const canKickFieldGoal = (s: GameState) =>
  s.phase === 'call' && (s.down === 4 || inHurry(s)) && fieldGoalDistance(yardsToGoal(s)) <= MAX_FIELD_GOAL;

export function kick(s: GameState, type: 'punt' | 'fieldGoal', rng: Rng): GameState {
  if (type === 'punt' ? !canPunt(s) : !canKickFieldGoal(s)) return s;
  const { change, report } = resolveKick(s, type, rng);
  return showReport(change, report);
}

function showReport(change: Change, report: Report): GameState {
  const after = { ...change.state, report: { ...report, note: change.note }, defense: null, offense: null, pending: null };
  return { ...after, phase: 'result', pending: after.phase === 'final' ? after : null };
}

function resolveKick(s: GameState, type: 'punt' | 'fieldGoal', rng: Rng): { change: Change; report: Report } {
  const kicker = s.possession;
  const receiver = other(kicker);
  const yours = kicker === 'you';
  const base = { spot: spotOf(s), note: '' };

  if (type === 'punt') {
    const yards = puntYards(rng);
    const land = s.ballOn + yards;
    const start = land >= FIELD_LENGTH ? TOUCHBACK : FIELD_LENGTH - land;
    return {
      change: runClock({ state: giveBall(s, receiver, start), note: '' }, 10),
      report: {
        ...base, tone: 'even', headline: land >= FIELD_LENGTH ? 'Punt, touchback' : `Punt, ${yards} yds`,
        detail: `${team(receiver)} ${yours ? 'starts' : 'start'} at ${yours ? 'its' : 'your'} own ${start}.`,
      },
    };
  }

  const distance = fieldGoalDistance(yardsToGoal(s));
  const chance = fieldGoalChance(distance);
  const good = rng() < chance;
  const score = good ? { ...s.score, [kicker]: s.score[kicker] + FIELD_GOAL_POINTS } : s.score;
  const start = good ? DRIVE_START : Math.max(TOUCHBACK, FIELD_LENGTH - (s.ballOn - 7));
  return {
    change: runClock({ state: giveBall({ ...s, score }, receiver, start), note: '' }, 6),
    report: {
      ...base, tone: good === yours ? 'good' : 'bad',
      headline: `${distance}-yd field goal ${good ? 'is good' : 'missed'}`,
      detail: `A kick from there goes in about ${Math.round(chance * 100)}% of the time.`,
    },
  };
}

/** On the "AI has the ball" screen: play this drive yourself. */
export function takeOverDefense(s: GameState): GameState {
  return s.phase === 'choice' ? { ...s, phase: 'call', callingDefense: true } : s;
}

/** Watch the AI's kick, once you are calling the defense. */
export function resolveAiKick(s: GameState, rng: Rng): GameState {
  if (s.phase !== 'call' || !s.offense || s.offense.type === 'play') return s;
  const { change, report } = resolveKick(s, s.offense.type, rng);
  return showReport(change, report);
}

/**
 * Plays out the rest of the AI's drive with the same engine you play with,
 * using the AI's own defense in your place.
 */
export function simulateDrive(s: GameState, rng: Rng): GameState {
  if (s.possession !== 'ai' || (s.phase !== 'choice' && s.phase !== 'call')) return s;
  const start = spotOf(s);
  const before = s.score;
  let state: GameState = { ...s, phase: 'call', callingDefense: true };
  let plays = 0;
  let last = '';
  let note = '';

  for (let guard = 0; guard < 60; guard++) {
    const half = state.quarter <= 2 ? 1 : 2;
    const call = state.offense ?? callOffense(situation(state), state.yourCoverages, rng);
    let change: Change;
    if (call.type === 'play') {
      const defense = lineUp(callDefense(situation(state), state.aiCalls, rng), call.play.formation, yardsToGoal(state));
      const result = resolvePlay(call.play, defense, yardsToGoal(state), rng);
      change = applyResult(state, result, rng);
      plays++;
      last = result.touchdown ? 'Touchdown' : result.safety ? 'Safety' : result.outcome === 'interception' ? 'Interception' : 'Turnover on downs';
      change.state = { ...change.state, aiCalls: [...state.aiCalls, { playId: call.play.id, kind: call.play.kind, yards: result.yards }] };
    } else {
      const kicked = resolveKick(state, call.type, rng);
      change = kicked.change;
      last = kicked.report.headline;
    }
    state = { ...change.state, offense: null };
    // The headline already says how the drive ended, so keep only news about the clock.
    note = change.note.replace(/^(First down\.|Turnover on downs\.|\d points[^.]*\.|You take over\.)\s*/, '');
    const newHalf = half === 1 && state.quarter > 2;
    if (state.phase === 'final' || newHalf || state.possession === 'you') {
      const scored = state.score.ai !== before.ai || state.score.you !== before.you;
      const ranOut = (state.phase === 'final' || newHalf) && !scored && !/yd|Inter|Punt/.test(last);
      if (ranOut) last = 'The clock ran out';
      break;
    }
  }

  const points = state.score.ai - before.ai;
  return showReport(
    { state: { ...state, callingDefense: false }, note: state.possession === 'you' && state.phase !== 'final' ? join(note, `Your ball at ${describeSpot(state)}.`) : note },
    {
      tone: points > 0 ? 'bad' : 'good',
      headline: points > 0 ? `The AI scored ${points}` : 'You held the AI',
      detail: `Its drive lasted ${plays} ${plays === 1 ? 'play' : 'plays'}. How it ended: ${last}.`,
      note: '', spot: start,
    },
  );
}

/** "your 25", "midfield" or "the AI's 40". */
export function describeSpot(s: Spot): string {
  if (s.ballOn === 50) return 'midfield';
  const ownSide = s.ballOn < 50;
  const line = ownSide ? s.ballOn : FIELD_LENGTH - s.ballOn;
  return `${(s.possession === 'you') === ownSide ? 'your' : "the AI's"} ${line}`;
}

export const downText = (s: Spot) =>
  `${['1st', '2nd', '3rd', '4th'][s.down - 1]} & ${s.toGo >= yardsToGoal(s) ? 'Goal' : s.toGo}`;
export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

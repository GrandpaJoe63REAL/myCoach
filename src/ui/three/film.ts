import { FRAME_DT } from '../../game/constants';
import { DEFENSE_IDS } from '../../game/defense';
import { clamp, dist, lerp, mix } from '../../game/geometry';
import { LINE_IDS, OFFENSE_IDS } from '../../game/formations';
import { HANDOFF_TIME } from '../../game/runPlay';
import type { PlayerId, PlayResult, Vec } from '../../game/types';

/**
 * Turns a play result into everything the 3D view needs, worked out once per play.
 * It only adds looks (facing, strides, ball height). Where people are always comes from the result.
 */
export interface Actor {
  /** Facing in radians. 0 looks upfield, positive turns left. */
  yaw: number[];
  speed: number[];
  /** Total stride angle so far. Runs backward when the player backpedals. */
  stride: number[];
  /** 0 to 1: how much the player is hand-fighting with an opponent. */
  block: number[];
}

export interface Film {
  result: PlayResult;
  last: number;
  actors: Record<PlayerId, Actor>;
  /** What the camera follows, smoothed. */
  focus: Vec[];
  /** Who goes to the ground when the play ends. */
  fallers: PlayerId[];
}

export const PLAYER_IDS: PlayerId[] = [...OFFENSE_IDS, ...DEFENSE_IDS];
const LINE = new Set<PlayerId>(LINE_IDS);
const DEFENSE = new Set<PlayerId>(DEFENSE_IDS);
export const isLineman = (id: PlayerId) => LINE.has(id);
export const isDefender = (id: PlayerId) => DEFENSE.has(id);

const HANDOFF_FRAME = Math.round(HANDOFF_TIME / FRAME_DT);
/** An interception shows the defender reaching the ball for this many frames. */
const STEAL_FRAMES = 4;
const STRIDE_YARDS = 2.6;
const TURN_RATE = 9;
const SHOTGUN_DEPTH = -5;

/** Who has the ball at a frame. Nobody does while it is in the air or on the ground. */
export function holderAt(result: PlayResult, frame: number): PlayerId | null {
  const { flight, facts, outcome } = result;
  if (flight) {
    if (frame <= flight.release) return 'QB';
    if (outcome === 'complete' && frame >= flight.arrive) return facts.target!;
    if (outcome === 'interception' && frame >= flight.arrive + STEAL_FRAMES) return facts.nearest!;
    return null;
  }
  if (outcome !== 'run') return 'QB';
  return frame >= HANDOFF_FRAME ? carrierOf(result) : 'QB';
}

/** On a run, the ball ends up exactly where the carrier does. */
function carrierOf(result: PlayResult): PlayerId {
  const last = result.ball.length - 1;
  const gap = (id: PlayerId) => dist(result.tracks[id][last], result.ball[last]);
  return OFFENSE_IDS.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}

const GRAVITY = 10.7; // yards per second squared
const HAND_HEIGHT = 1.9;
const CATCH_HEIGHT = 1.7;

/** Height of a ball nobody is holding. */
export function looseBallHeight(result: PlayResult, frame: number): number {
  const { flight } = result;
  if (!flight) return 1.3;
  const t = (frame - flight.release) / (flight.arrive - flight.release);
  if (t <= 1) {
    const seconds = (flight.arrive - flight.release) * FRAME_DT;
    return lerp(HAND_HEIGHT, CATCH_HEIGHT, t) + ((GRAVITY * seconds ** 2) / 2) * t * (1 - t);
  }
  if (result.outcome === 'interception') return CATCH_HEIGHT;
  // An incompletion drops, then bounces a little.
  const down = (frame - flight.arrive) / 6;
  if (down < 1) return lerp(CATCH_HEIGHT, 0.12, down ** 2);
  return 0.12 + 0.5 * Math.abs(Math.sin((down - 1) * 2.2)) * Math.exp(-(down - 1) * 1.3);
}

/** A position at any frame. After the last one, players coast to a stop instead of freezing. */
export function trackAt(track: Vec[], frame: number): Vec {
  const last = track.length - 1;
  if (frame > last) {
    const from = track[Math.max(0, last - 2)];
    const seconds = (frame - last) * FRAME_DT;
    const glide = (0.22 * (1 - Math.exp(-seconds / 0.22))) / (2 * FRAME_DT);
    return { x: track[last].x + (track[last].x - from.x) * glide, y: track[last].y + (track[last].y - from.y) * glide };
  }
  return sample(track, frame, mix);
}

/** Reads a per-frame list between frames. */
export function sample<T>(list: T[], frame: number, blend: (a: T, b: T, t: number) => T): T {
  const f = clamp(frame, 0, list.length - 1);
  const i = Math.floor(f);
  return blend(list[i], list[Math.min(i + 1, list.length - 1)], f - i);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (from: Vec, to: Vec) => Math.atan2(from.x - to.x, to.y - from.y);

export function makeFilm(result: PlayResult): Film {
  const last = result.ball.length - 1;
  const actors = {} as Record<PlayerId, Actor>;
  for (const id of PLAYER_IDS) actors[id] = makeActor(result, id, last);
  return { result, last, actors, focus: cameraFocus(result, last), fallers: fallersOf(result, last) };
}

function makeActor(result: PlayResult, id: PlayerId, last: number): Actor {
  const track = result.tracks[id];
  const defender = isDefender(id);
  const rivals = defender ? OFFENSE_IDS : DEFENSE_IDS;
  const actor: Actor = { yaw: [defender ? Math.PI : 0], speed: [0], stride: [0], block: [0] };
  let yaw = actor.yaw[0];
  let speed = 0;
  let stride = 0;
  let block = 0;

  for (let f = 1; f <= last; f++) {
    const from = track[Math.max(0, f - 2)];
    const at = track[f];
    const ball = result.ball[f];
    const pace = dist(from, at) / (Math.min(f, 2) * FRAME_DT);
    speed = lerp(speed, Math.min(pace, 11), 0.4);
    const holds = holderAt(result, f) === id;

    const near = rivals.reduce((a, b) => (dist(result.tracks[b][f], at) < dist(result.tracks[a][f], at) ? b : a));
    const rival = result.tracks[near][f];
    // The ball carrier runs, and the QB throws. Everyone else fights off anyone close enough to touch.
    const engaged = !holds && id !== 'QB' && (isLineman(id) || isLineman(near as PlayerId) || speed < 5) && dist(rival, at) < 1.8;
    block = lerp(block, engaged ? 1 : 0, 0.3);

    const moving = yawTo(from, at);
    let want: number;
    if (id === 'QB' && (!holds || result.outcome !== 'run')) {
      want = at.y < 0 && Math.abs(at.x - from.x) < 0.3 ? 0 : clamp(wrap(moving), -1.1, 1.1);
    } else if (holds) want = speed > 0.6 ? moving : yaw;
    else if (engaged) want = yawTo(at, rival);
    else if (isLineman(id)) want = speed > 3 && at.y > -1 ? moving : 0;
    else if (defender) {
      // Defenders drop with their eyes on the ball, and turn to run once they are at full speed.
      const away = Math.cos(moving - yawTo(at, ball)) < 0;
      want = speed > (away ? 5.5 : 1.5) ? moving : yawTo(at, ball);
    } else want = speed > 1.5 ? moving : yawTo(at, ball);

    yaw += clamp(wrap(want - yaw), -TURN_RATE * FRAME_DT, TURN_RATE * FRAME_DT);
    const forward = Math.cos(moving - yaw) >= -0.2 ? 1 : -1;
    stride += (forward * speed * FRAME_DT * Math.PI * 2) / (speed < 3 ? STRIDE_YARDS * 0.6 : STRIDE_YARDS);

    actor.yaw.push(yaw);
    actor.speed.push(speed);
    actor.stride.push(stride);
    actor.block.push(block);
  }
  return actor;
}

/** The camera drifts back a little with the QB's drop, then goes with the ball. */
function cameraFocus(result: PlayResult, last: number): Vec[] {
  const snap = result.ball[0].y;
  // The camera always starts as far back as it does for a shotgun snap, or a deep back would block the view.
  const start = Math.min(snap, SHOTGUN_DEPTH);
  let at = { x: result.ball[0].x, y: start };
  const out = [at];
  for (let f = 1; f <= last; f++) {
    const ball = result.ball[f];
    // That head start fades out by the time the ball is a few yards past the line.
    const y = ball.y - (snap - start) * clamp((4 - ball.y) / (4 - snap), 0, 1);
    const goal = { x: ball.x, y: y < start ? lerp(start, y, 0.7) : y };
    at = mix(at, goal, 1 - Math.exp(-3.2 * FRAME_DT));
    out.push(at);
  }
  return out;
}

function fallersOf(result: PlayResult, last: number): PlayerId[] {
  const holder = holderAt(result, last);
  if (!holder || result.touchdown || result.facts.outOfBounds) return [];
  const spot = result.tracks[holder][last];
  const rivals: PlayerId[] = isDefender(holder) ? OFFENSE_IDS : DEFENSE_IDS;
  const [tackler] = [...rivals].sort((a, b) => dist(result.tracks[a][last], spot) - dist(result.tracks[b][last], spot));
  return dist(result.tracks[tackler][last], spot) < 2.5 ? [holder, tackler] : [];
}

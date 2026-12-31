import { clamp, lerp } from '../../game/geometry';
import { isBack, isInside, isSkill, underCenter } from '../../game/formations';
import type { Formation, PlayerId } from '../../game/types';
import { holderAt, isDefender, isLineman, sample, type Film } from './film';

/** Joint angles in radians. For limbs, positive swings forward. `lean` and `fall` tip the body forward. */
export interface Pose {
  lean: number; twist: number; fall: number;
  armL: number; armR: number; spreadL: number; spreadR: number; elbowL: number; elbowR: number;
  thighL: number; thighR: number; kneeL: number; kneeR: number;
}

const STAND: Pose = {
  lean: 0.08, twist: 0, fall: 0, armL: 0.1, armR: 0.1, spreadL: 0.15, spreadR: 0.15, elbowL: 0.35, elbowR: 0.35,
  thighL: 0.12, thighR: 0.12, kneeL: 0.2, kneeR: 0.2,
};
const THREE_POINT: Pose = {
  ...STAND, lean: 1.15, armL: 0.5, armR: 1.15, spreadL: 0.05, spreadR: 0, elbowL: 1.3, elbowR: 0.05,
  thighL: 1.5, thighR: 1.1, kneeL: 1.75, kneeR: 1.75,
};
const READY: Pose = { ...STAND, lean: 0.55, armL: 0.6, armR: 0.6, elbowL: 0.5, elbowR: 0.5, thighL: 0.75, thighR: 0.75, kneeL: 1.05, kneeR: 1.05 };
const SPLIT: Pose = { ...STAND, lean: 0.4, thighL: 0.65, kneeL: 0.6, thighR: -0.25, kneeR: 0.5, elbowL: 0.7, elbowR: 0.7 };
const SHOTGUN: Pose = { ...STAND, lean: 0.25, armL: 0.75, armR: 0.75, spreadL: -0.15, spreadR: -0.15, elbowL: 0.7, elbowR: 0.7, thighL: 0.35, thighR: 0.35, kneeL: 0.5, kneeR: 0.5 };
const UNDER_CENTER: Pose = { ...STAND, lean: 0.6, armL: 0.95, armR: 0.95, spreadL: -0.15, spreadR: -0.15, elbowL: 0.35, elbowR: 0.35, thighL: 0.6, thighR: 0.6, kneeL: 0.85, kneeR: 0.85 };
const BLOCK: Pose = { ...READY, lean: 0.4, armL: 1.25, armR: 1.25, spreadL: 0, spreadR: 0, elbowL: 0.35, elbowR: 0.35, thighL: 0.6, thighR: 0.2, kneeL: 0.8, kneeR: 0.6 };
const CHEER: Pose = { ...STAND, lean: -0.08, armL: 2.9, armR: 2.9, spreadL: 0.3, spreadR: 0.3, elbowL: 0.1, elbowR: 0.1 };

const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };

export function blendPose(a: Pose, b: Pose, t: number): Pose {
  const out = {} as Pose;
  for (const key of Object.keys(a) as (keyof Pose)[]) out[key] = lerp(a[key], b[key], t);
  return out;
}

function stanceOf(f: Formation, id: PlayerId): Pose {
  if (isLineman(id) || id.startsWith('D')) return THREE_POINT;
  if (id === 'QB') return underCenter(f) ? UNDER_CENTER : SHOTGUN;
  if (!isSkill(id) || isBack(f, id)) return READY;
  return isInside(f, id) ? THREE_POINT : SPLIT;
}

function runPose(speed: number, stride: number): Pose {
  const pace = clamp(speed / 7.5, 0, 1);
  const swing = Math.sin(stride) * lerp(0.35, 0.95, pace);
  const drive = Math.cos(stride);
  const bend = lerp(0.5, 1.6, pace);
  return {
    ...STAND, lean: lerp(0.1, 0.32, pace), twist: -swing * 0.2,
    armL: -swing * 0.9, armR: swing * 0.9, elbowL: 1.45, elbowR: 1.45,
    thighL: swing + 0.15, thighR: -swing + 0.15,
    kneeL: 0.2 + bend * Math.max(0, drive), kneeR: 0.2 + bend * Math.max(0, -drive),
  };
}

/** How a player holds their body at a frame. Negative frames are before the snap. */
export function poseAt(film: Film, id: PlayerId, frame: number): Pose {
  const { result, last } = film;
  const actor = film.actors[id];
  const after = Math.max(0, frame - last);
  const speed = sample(actor.speed, frame, lerp) * Math.exp(-after / 5);
  const stride = sample(actor.stride, frame, lerp) + (speed * Math.min(after, 6)) / 9;

  let pose = blendPose(STAND, runPose(speed, stride), smooth(speed / 2.5));
  pose = blendPose(pose, { ...BLOCK, thighL: pose.thighL * 0.4 + 0.4, thighR: pose.thighR * 0.4 + 0.4 }, sample(actor.block, frame, lerp));

  const holder = holderAt(result, frame);
  if (holder === id && (id !== 'QB' || result.outcome === 'run')) {
    pose = { ...pose, armR: 0.35, elbowR: 1.75, spreadR: 0.1 }; // ball tucked in the right arm
  } else if (holder === id) {
    pose = { ...pose, armL: 0.75, armR: 0.75, spreadL: -0.25, spreadR: -0.25, elbowL: 1.5, elbowR: 1.5 };
  }

  const { flight, facts } = result;
  if (flight && id === 'QB') {
    // Wind up, then follow through.
    const t = frame - flight.release;
    if (t > -7 && t <= 0) {
      const cock = smooth((t + 7) / 5);
      const whip = smooth((t + 2) / 2);
      pose = blendPose(pose, { ...pose, armR: lerp(2.0, 2.7, whip), elbowR: lerp(1.7, 0.2, whip), armL: 1.1, elbowL: 0.4, spreadL: 0.3, twist: lerp(-0.6, 0.2, whip) }, cock);
    } else if (t > 0) {
      pose = blendPose({ ...pose, armR: 2.7, elbowR: 0.2, armL: 0.2, twist: 0.2 }, { ...pose, armR: 0.5, twist: 0.35 }, smooth(t / 5));
      pose = blendPose(pose, STAND, smooth((t - 6) / 8));
    }
  }
  if (flight && (id === facts.target || (id === facts.nearest && result.outcome === 'interception'))) {
    const catches = result.outcome === 'interception' ? id === facts.nearest : true;
    const reach = smooth((frame - flight.arrive + 7) / 5) * (1 - smooth((frame - flight.arrive - (catches ? 3 : 1)) / 5));
    pose = blendPose(pose, { ...pose, armL: 1.75, armR: 1.75, spreadL: -0.12, spreadR: -0.12, elbowL: 0.4, elbowR: 0.4 }, reach);
  }

  pose = blendPose(stanceOf(result.formation, id), pose, smooth((frame + 2) / 6));

  if (film.fallers.includes(id)) {
    const down = smooth((frame - last + 3) / 9);
    const back = id === 'QB' && result.outcome === 'sack';
    pose = blendPose(pose, { ...pose, fall: back ? -1.45 : 1.42, lean: 0.05, thighL: 0.35, thighR: 0, kneeL: 0.5, kneeR: 0.2 }, down);
    if (holder !== id) pose = blendPose(pose, { ...pose, armL: 1.9, armR: 1.9, elbowL: 0.6, elbowR: 0.6 }, down);
  } else if (result.touchdown && !isDefender(id)) {
    pose = blendPose(pose, CHEER, smooth((after - (holder === id ? 3 : 6)) / 7));
  }
  return pose;
}

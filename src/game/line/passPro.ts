import { FRAME_DT } from '../constants';
import { DEFENSE_IDS } from '../defense';
import { BALL_X } from '../formations';
import { clamp, dist } from '../geometry';
import type { DefenseCall, DefenseId, OffenseId, Play, Vec } from '../types';
import { planBlocks } from './schemes';
import { CHIP_SECONDS, Trench, type SnapLuck } from './trench';
import { SchemeFamily, type Protection } from './types';

const PASS_SHED = 0.36;
/** A rusher this close makes the QB move or throw. */
const PRESSURE = 1.35;
const CROWD = 1;
const RUSH_SPEED: Partial<Record<DefenseId, number>> = { DE1: 5.6, DE2: 5.6, DT1: 5, DT2: 5 };

export interface PassProtection {
  protection: Protection;
  /** Where blockers and rushers are at each frame. */
  frames: { blockers: Partial<Record<OffenseId, Vec>>; rushers: Partial<Record<DefenseId, Vec>> }[];
  rushers: DefenseId[];
  /** Seconds until someone gets to the QB. Infinity if nobody does. */
  pressureTime: number;
  by: DefenseId | null;
  /** The blocker he beat. Missing when nobody blocked him. */
  beat: OffenseId | null;
  stunt: boolean;
}

export function planPass(play: Play, call: DefenseCall): Protection {
  const { QB, RB } = play.formation.spots;
  const routes = Object.entries(play.routes);
  const end = play.routes.QB?.at(-1)?.x ?? (play.kind === 'screen' ? (routes.length === 1 ? routes[0][1].at(-1)!.x : play.routes.RB?.at(-1)?.x ?? RB.x) : QB.x);
  return planBlocks(play, call.look, { x: BALL_X, y: 0 }, end);
}

/** Plays out the rush against the protection. The QB's path is already known. */
export function protect(play: Play, call: DefenseCall, qb: Vec[], luck: SnapLuck, protection = planPass(play, call)): PassProtection {
  const rushers = DEFENSE_IDS.filter((d) => call.jobs[d].type === 'rush');
  const trench = new Trench(play.formation, call, protection, luck, true, rushers, PASS_SHED);
  const out: PassProtection = { protection, frames: [], rushers, pressureTime: Infinity, by: null, beat: null, stunt: !!luck.stunt };
  const record = () => out.frames.push({
    blockers: Object.fromEntries([...trench.agents].map(([id, a]) => [id, { ...a.at }])),
    rushers: Object.fromEntries([...trench.foes].map(([id, f]) => [id, { ...f.at }])),
  });
  record();
  const screen = protection.scheme === SchemeFamily.ScreenPass;

  for (let frame = 1; frame < qb.length; frame++) {
    const at = qb[frame];
    const before = qb[frame - 1];
    const t = frame * FRAME_DT;
    for (const foe of trench.foes.values()) {
      foe.speed = (RUSH_SPEED[foe.id] ?? 6.4) * Math.min(1, 0.5 + t * 1.2);
      if (screen) foe.speed *= t < CHIP_SECONDS ? 0.7 : 0.8;
      foe.goal = rushGoal(foe.id, call, luck, t, at);
      if (dist(foe.at, at) < CROWD) foe.goal = foe.at;
    }
    trench.step({ at, v: { x: (at.x - before.x) / FRAME_DT, y: (at.y - before.y) / FRAME_DT } });
    record();
    if (out.by) continue;
    for (const foe of trench.foes.values()) {
      if (dist(foe.at, at) > PRESSURE) continue;
      out.pressureTime = t;
      out.by = foe.id;
      out.beat = foe.blockers[0] ?? foe.shedFrom;
      break;
    }
  }
  return out;
}

function rushGoal(id: DefenseId, call: DefenseCall, luck: SnapLuck, t: number, qb: Vec): Vec {
  const from = call.look[id];
  if (luck.stunt) {
    const [crash, loop] = luck.stunt;
    // The first man crosses his neighbor's face. The second hangs back out of reach, then comes around behind him.
    const across = Math.sign(call.look[loop].x - call.look[crash].x);
    if (id === crash && t < 0.8) return { x: call.look[loop].x + across * 0.9, y: -1.4 };
    if (id === loop && t < 0.4) return { x: from.x, y: 1 };
    if (id === loop && t < 1) return { x: call.look[crash].x, y: 0.2 };
  }
  // Edge rushers get upfield before they turn the corner.
  const wide = Math.abs(from.x - qb.x) > 4;
  if (wide && t < 0.5) return { x: from.x + clamp(qb.x - from.x, -1, 1), y: -2.5 };
  return qb;
}

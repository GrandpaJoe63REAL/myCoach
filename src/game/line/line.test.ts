import { describe, expect, it } from 'vitest';
import { lineUp, makeCall } from '../alignment';
import { FRAME_DT } from '../constants';
import { COVERAGE_IDS, DEFENSE_IDS } from '../defense';
import { BASE_FORMATION, LINE_IDS, OFFENSE_IDS } from '../formations';
import { dist } from '../geometry';
import { PLAYBOOK } from '../playbook';
import { resolvePlay } from '../resolvePlay';
import { seededRng } from '../rng';
import { runPath } from '../runPlay';
import type { DefenseCall, DefenseId, OffenseId, Play } from '../types';
import { planFor, SCHEME_ABOUT, SCHEME_NAME, schemesFor, withBlocking } from './index';
import { protect } from './passPro';
import { simulateRun } from './runGame';
import { scanFront, techniqueOf } from './scan';
import { blockersFor } from './schemes';
import { rollSnap, Trench, type SnapLuck } from './trench';
import { BlockState, FirstStep, Front, PlayDirection, SchemeFamily, type BlockPlan } from './types';

const play = (id: string): Play => PLAYBOOK.find((p) => p.id === id)!;
const against = (p: Play, front = Front.Even, coverage: Parameters<typeof makeCall>[0] = 'cover3') => makeCall(coverage, 65, { front }, p.formation);
const planOf = (p: Play, call: DefenseCall) => {
  const protection = planFor(p, call);
  return { ...protection, by: Object.fromEntries(protection.plans.map((x) => [x.id, x])) as Record<OffenseId, BlockPlan> };
};
/** Everyone plays exactly average, and nobody misses. */
const EVEN: SnapLuck = {
  block: Object.fromEntries(OFFENSE_IDS.map((id) => [id, 1])) as SnapLuck['block'],
  shed: Object.fromEntries(DEFENSE_IDS.map((id) => [id, 1])) as SnapLuck['shed'],
  read: Object.fromEntries(DEFENSE_IDS.map((id) => [id, 0])) as SnapLuck['read'],
  tackle: Object.fromEntries(DEFENSE_IDS.map((id) => [id, 1])) as SnapLuck['tackle'],
  runner: 1, stunt: null,
};

describe('reading the front', () => {
  it('names techniques from the nearest blocker', () => {
    expect([26.7, 27.4, 24.2, 24.9, 23.9, 23.1, 22.2, 32.3, 33.2].map((x) => techniqueOf(BASE_FORMATION, x)))
      .toEqual(['0', '1', '3', '2', '4i', '4', '5', '6', '9']);
  });

  it('tells odd, even and Bear fronts apart', () => {
    for (const front of [Front.Odd, Front.Even, Front.Bear]) {
      const p = play('gun-doubles:inside-zone');
      expect(planFor(p, against(p, front)).read.front).toBe(front);
    }
  });

  it('calls a lineman covered by a man on him or in his play side gap', () => {
    const p = play('gun-doubles:inside-zone');
    const look = { ...against(p).look, DT1: { x: 25.7, y: 1 } }; // between the left guard and the center
    const covered = (direction: PlayDirection) => scanFront(p.formation, look, direction, blockersFor(p)).slots.filter((s) => s.covered === 'DT1').map((s) => s.id);
    expect(covered(PlayDirection.Right)).toEqual(['LG']);
    expect(covered(PlayDirection.Left)).toEqual(['C']);
  });

  it('only uses what the defense shows, so a disguise fools the line', () => {
    const p = play('gun-doubles:inside-zone');
    const honest = makeCall('cover2', 65, {}, p.formation);
    const fake = makeCall('manBlitz', 65, { shown: 'cover2' }, p.formation);
    expect(planFor(p, fake)).toEqual(planFor(p, honest));
  });
});

describe('blocking schemes', () => {
  it('sends uncovered linemen to double-team and then climb in inside zone', () => {
    const p = play('gun-doubles:inside-zone');
    const { plans, scheme } = planOf(p, against(p));
    expect(scheme).toBe(SchemeFamily.InsideZone);
    const combos = plans.filter((x) => x.job === 'combo');
    expect(combos.length).toBeGreaterThan(0);
    for (const c of combos) {
      expect(c.covered).toBe(false);
      expect(plans.find((x) => x.id === c.partner)!.target).toBe(c.target);
    }
    expect(combos.some((c) => c.climbTo?.endsWith('LB'))).toBe(true);
  });

  it('reaches to the play side in outside zone', () => {
    const { by, scheme } = planOf(play('pistol:outside-zone'), against(play('pistol:outside-zone')));
    expect(scheme).toBe(SchemeFamily.OutsideZone);
    expect([by.RG, by.RT, by.TE].some((x) => x!.job === 'reach' && x!.step === FirstStep.ZoneReach && x!.push.x > 0)).toBe(true);
  });

  it('pulls the backside guard and kicks out the edge with the fullback in Power', () => {
    const p = play('i-form:lead');
    const { by, scheme, read } = planOf(p, against(p));
    expect(scheme).toBe(SchemeFamily.Power);
    expect(by.LG).toMatchObject({ job: 'pull', step: FirstStep.SkipPull });
    expect(by.LG!.path.at(-1)!.x).toBeGreaterThan(28.5);
    expect(by.H).toMatchObject({ job: 'kick', target: read.edge.playside });
    expect(by.RG!.job).toBe('down');
  });

  it('kicks out with the guard and wraps the tackle in Counter, and only pulls the tackle in Track', () => {
    const counter = planOf(play('gun-doubles:counter'), against(play('gun-doubles:counter')));
    expect(counter.by.LG).toMatchObject({ job: 'kick', target: counter.read.edge.playside });
    expect(counter.by.LT!.job).toBe('pull');
    const track = planOf(play('singleback:track'), against(play('singleback:track')));
    expect(track.read.direction).toBe(PlayDirection.Left);
    expect(track.plans.filter((x) => x.job === 'pull').map((x) => x.id)).toEqual(['RT']);
  });

  it('never pulls anyone in Duo', () => {
    const { plans } = planOf(play('ace:duo'), against(play('ace:duo')));
    expect(plans.some((x) => x.job === 'pull' || x.job === 'kick')).toBe(false);
    expect(plans.filter((x) => x.job === 'combo').length).toBeGreaterThanOrEqual(2);
  });

  it('slides the line one way and leaves the back the open edge', () => {
    const p = { ...play('gun-doubles:quick-slants') };
    const { by, scheme, read } = planOf(p, against(p));
    expect(scheme).toBe(SchemeFamily.SlidePass);
    for (const id of LINE_IDS) expect(by[id]!.job).toBe('slide');
    expect(by.RB).toMatchObject({ job: 'scan', target: read.edge.backside });
  });

  it('uses the other pass protections where they belong', () => {
    const scheme = (id: string) => planFor(play(id), against(play(id))).scheme;
    expect(scheme('gun-doubles:deep-post')).toBe(SchemeFamily.DropbackPass);
    expect(scheme('singleback:bootleg')).toBe(SchemeFamily.RolloutPass);
    expect(scheme('gun-doubles:rb-screen')).toBe(SchemeFamily.ScreenPass);
    const roll = planOf(play('singleback:bootleg'), against(play('singleback:bootleg')));
    expect(roll.by.RT!.job).toBe('pin');
    expect(roll.by.LT!.job).toBe('hinge');
  });

  it('gives every blocker one job, and blocks everyone on the line it has the people for', () => {
    for (const p of PLAYBOOK) for (const front of [Front.Odd, Front.Even, Front.Bear]) for (const c of COVERAGE_IDS) {
      const { plans, read, scheme } = planFor(p, against(p, front, c));
      expect(plans.map((x) => x.id).sort()).toEqual(blockersFor(p).sort());
      if (scheme === SchemeFamily.ScreenPass) continue;
      const left = read.down.filter((d) => !plans.some((x) => x.target === d || x.climbTo === d));
      // Pullers can leave a backside end alone on purpose.
      expect(left.length, `${p.id} ${front} ${c}`).toBeLessThanOrEqual(p.carrier ? 2 : Math.max(1, read.down.length - plans.length));
    }
  });
});

describe('the fight at the line', () => {
  const trenchFor = (id: string, luck: Partial<SnapLuck> = {}) => {
    const p = play(id);
    const call = against(p);
    return { p, call, luck: { ...EVEN, ...luck }, plan: planFor(p, call) };
  };

  it('is deterministic: the same snap always plays out the same way', () => {
    for (const id of ['i-form:lead', 'gun-doubles:counter', 'gun-doubles:deep-post']) {
      const p = play(id);
      const call = against(p);
      expect(resolvePlay(p, call, 65, seededRng(8))).toEqual(resolvePlay(p, call, 65, seededRng(8)));
    }
    const { p, call, luck } = trenchFor('ace:duo');
    const path = runPath(p, 65);
    expect(simulateRun(p, call, path, 65, luck)).toEqual(simulateRun(p, call, path, 65, luck));
  });

  it('goes from first step to block, and from a double team up to a linebacker', () => {
    const { p, call, luck, plan } = trenchFor('ace:duo');
    const trench = new Trench(p.formation, call, plan, luck, false, DEFENSE_IDS, 0.5);
    const helper = plan.plans.find((x) => x.job === 'combo' && x.climbTo)!;
    const seen: BlockState[] = [];
    for (let f = 0; f < 50; f++) {
      trench.step({ at: { x: 26.7, y: -4 }, v: { x: 0, y: 0 } });
      const { state } = trench.agents.get(helper.id)!;
      if (seen.at(-1) !== state) seen.push(state);
    }
    expect(seen.slice(0, 3)).toEqual([BlockState.FirstStep, BlockState.Engage, BlockState.ClimbTrigger]);
  });

  it('moves a double-teamed defender further than a single block does', () => {
    const drive = (ids: OffenseId[]) => {
      const { p, call, luck, plan } = trenchFor('ace:duo');
      const plans = ids.map((id) => ({ ...plan.plans.find((x) => x.id === id)!, job: 'drive' as const, target: 'DT1' as const, partner: null, climbTo: null, push: { x: 0, y: 1 } }));
      const trench = new Trench(p.formation, call, { ...plan, plans }, luck, false, ['DT1'], 0);
      const foe = trench.foes.get('DT1')!;
      for (let f = 0; f < 24; f++) {
        foe.goal = { x: foe.at.x, y: -5 };
        foe.speed = 5;
        trench.step({ at: { x: 26.7, y: -5 }, v: { x: 0, y: 0 } });
      }
      return foe.at.y;
    };
    expect(drive(['LG', 'C'])).toBeGreaterThan(drive(['LG']) + 0.8);
  });

  it('trades rushers when they cross, instead of chasing them', () => {
    const { p, call, luck, plan } = trenchFor('gun-doubles:deep-post');
    const trench = new Trench(p.formation, call, plan, luck, true, ['DT2', 'DE2'], 0.3);
    const on = (d: DefenseId) => [...trench.agents.values()].filter((a) => a.target === d).map((a) => a.plan.id);
    expect([on('DT2'), on('DE2')]).toEqual([['RG'], ['RT']]);
    for (let f = 1; f <= 24; f++) {
      const [crash, loop] = [trench.foes.get('DT2')!, trench.foes.get('DE2')!];
      Object.assign(crash, { goal: { x: 33.3, y: -1.4 }, speed: 5 });
      Object.assign(loop, { goal: f < 8 ? { x: 32.4, y: 1 } : { x: 28.6, y: 0.2 }, speed: 5 });
      trench.step({ at: { x: 26.7, y: -7 }, v: { x: 0, y: 0 } });
    }
    const traded = trench.events.filter((e) => e.state === BlockState.StuntSwitch);
    expect(traded.slice(0, 2).map((e) => [e.id, e.on]).sort()).toEqual([['RG', 'DE2'], ['RT', 'DT2']]);
    expect(trench.agents.get('RT')!.target).toBe('DT2');
  });

  it('gets to the QB sooner with more rushers than blockers', () => {
    const p = play('empty:five-out');
    const time = (c: 'cover3' | 'manBlitz') => {
      const rng = seededRng(2);
      let total = 0;
      for (let i = 0; i < 40; i++) {
        const call = against(p, Front.Even, c);
        total += Math.min(5, protect(p, call, Array(100).fill({ x: 26.7, y: -7.4 }), rollSnap(call, rng)).pressureTime);
      }
      return total / 40;
    };
    expect(time('manBlitz')).toBeLessThan(time('cover3') - 0.5);
  });

  it('never moves anyone faster than a person can run', () => {
    const rng = seededRng(6);
    for (const p of PLAYBOOK) for (const front of [Front.Odd, Front.Even, Front.Bear]) {
      const call = lineUp(makeCall(front === Front.Bear ? 'manBlitz' : 'cover3', 65, { front }), p.formation, 65);
      const r = resolvePlay(p, call, 65, rng);
      const end = r.flight ? r.flight.release : r.ball.length - 1;
      for (const id of [...LINE_IDS, 'DE1', 'DT1', 'DT2', 'DE2'] as const) for (let f = 1; f <= end; f++) {
        // Sacks end with a lunge.
        if (r.outcome === 'sack' && f > end - 14) break;
        const speed = dist(r.tracks[id][f - 1], r.tracks[id][f]) / FRAME_DT;
        expect(speed, `${p.id} ${front} ${id} frame ${f}`).toBeLessThan(11);
      }
    }
  });

  it('scores a safety when the carrier goes down behind his own goal line', () => {
    const p = play('i-form:toss-sweep');
    const rng = seededRng(3);
    const results = Array.from({ length: 200 }, () => resolvePlay(p, makeCall('manBlitz', 99, { focus: 'run', front: Front.Bear }, p.formation), 99, rng));
    for (const r of results) expect(r.safety).toBe(1 + r.yards <= 0);
  });
});

describe('calling the blocking', () => {
  it('has a plan for every play with every scheme it can be called with', () => {
    for (const p of PLAYBOOK) {
      for (const scheme of schemesFor(p)) {
        const called = withBlocking(p, scheme);
        for (const front of [Front.Odd, Front.Even, Front.Bear]) {
          const { plans, scheme: used } = planFor(called, against(called, front));
          expect(used).toBe(scheme);
          expect(plans.map((x) => x.id).sort()).toEqual(blockersFor(p).sort());
        }
        expect(SCHEME_NAME[scheme] && SCHEME_ABOUT[scheme]).toBeTruthy();
      }
    }
  });

  it("keeps the play's own blocking when nothing is called, or the call doesn't fit", () => {
    const run = play('gun-doubles:inside-zone');
    const pass = PLAYBOOK.find((p) => p.kind === 'deep')!;
    const screen = PLAYBOOK.find((p) => p.kind === 'screen')!;
    expect(withBlocking(run, null)).toBe(run);
    expect(withBlocking(run, SchemeFamily.SlidePass)).toBe(run);
    expect(withBlocking(pass, SchemeFamily.Power)).toBe(pass);
    expect(withBlocking(screen, SchemeFamily.SlidePass)).toBe(screen);
  });

  it('changes who blocks whom', () => {
    const p = play('gun-doubles:inside-zone');
    const power = planOf(withBlocking(p, SchemeFamily.Power), against(p));
    expect(power.plans.some((x) => x.job === 'pull')).toBe(true);
    expect(planOf(p, against(p)).plans.some((x) => x.job === 'pull')).toBe(false);
  });

  it('makes no run a sure thing, whatever blocking is called', () => {
    for (const id of ['heavy-i:power', 'singleback:track', 'i-form:toss-sweep']) {
      for (const scheme of schemesFor(play(id))) {
        const rng = seededRng(5);
        const p = withBlocking(play(id), scheme);
        let yards = 0;
        for (let i = 0; i < 80; i++) yards += resolvePlay(p, lineUp(makeCall(COVERAGE_IDS[i % COVERAGE_IDS.length], 65), p.formation, 65), 65, rng).yards;
        expect(yards / 80, `${id} with ${scheme}`).toBeLessThan(8);
      }
    }
  }, 30_000);
});

import { defenderName } from './alignment';
import { COVERAGES } from './defense';
import { isSkill, playerName } from './formations';
import { LINE_NAME } from './line';
import type { DefenseCall, Play, PlayKind, PlayResult } from './types';

export const KIND_NAME: Record<PlayKind, string> = {
  run: 'runs', quick: 'quick passes', deep: 'deep shots', screen: 'screens',
};

/** "Quarters" rather than "Quarters (Cover 4)", which reads badly mid-sentence. */
const shortName = (call: DefenseCall) => COVERAGES[call.coverage].name.replace(/ \(.*/, '');

export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const yds = (n: number) => `${signed(n)} ${Math.abs(n) === 1 ? 'yd' : 'yds'}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function headline(result: PlayResult): string {
  if (result.touchdown) return `Touchdown, ${yds(result.yards)}`;
  if (result.safety) return 'Safety';
  switch (result.outcome) {
    case 'incomplete': return 'Incomplete';
    case 'interception': return 'Intercepted';
    case 'sack': return `Sacked, ${yds(result.yards)}`;
    default: return result.yards === 0 ? 'No gain' : yds(result.yards);
  }
}

/** Says why the play worked or failed, using the numbers that decided it. */
export function explain(play: Play, call: DefenseCall, result: PlayResult, yourBall: boolean): string {
  const main = result.outcome === 'run' ? explainRun(play, call, result) : `${explainPass(play, call, result)}${explainRead(result)}`;
  const bad = result.outcome !== 'run' && result.outcome !== 'complete' ? true : result.yards < 4;
  if (!yourBall || !bad) return main;
  if (call.focus === play.kind && play.kind !== 'run') {
    return `${main} The AI was waiting for it, because you've called a lot of ${KIND_NAME[play.kind]}.`;
  }
  return call.disguised ? `${main} It lined up in a different look before the snap, then rotated.` : main;
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth'];

/** How the QB got to his receiver. The first read needs no explaining. */
function explainRead({ facts }: PlayResult): string {
  if (!facts.target) return '';
  if (facts.alert) return ' The defense showed the look for the alert, so the QB went there first.';
  return (facts.read ?? 1) > 1 ? ` That was the QB’s ${ORDINAL[facts.read! - 1]} read.` : '';
}

const blockerName = (r: PlayResult) => {
  const id = r.facts.beat;
  return !id ? 'his block' : LINE_NAME[id] ?? `the ${isSkill(id) ? playerName(r.formation, id) : 'lineman'}`;
};

/** Who made the stop, and how the blocking let him. */
function stop(call: DefenseCall, r: PlayResult): string | null {
  const { tackler, freed } = r.facts;
  if (!tackler || !freed) return null;
  const who = cap(defenderName(call, tackler));
  if (freed === 'unblocked') return `${who} came free and made the stop`;
  if (freed === 'beat') return `${who} beat ${blockerName(r)} and made the stop`;
  return `${who} reached out from ${blockerName(r)}’s block and made the stop`;
}

function explainRun(play: Play, call: DefenseCall, r: PlayResult): string {
  const cov = shortName(call);
  const { blockers = 0, box = 0, breakaway, slowDeveloping } = r.facts;
  const count = `${blockers} ${blockers === 1 ? 'blocker' : 'blockers'} against ${box} in the box`;
  const why = stop(call, r);
  if (breakaway) {
    return call.coverage === 'manBlitz'
      ? `${play.name} slipped past the Man Blitz, and nobody was left behind it.`
      : `${play.name} broke through the first wave of ${cov} and into open field.`;
  }
  if (r.yards >= 4) {
    if (r.facts.climbs && blockers >= box) return `The double teams got blockers up to the linebackers. ${play.name} had the numbers against ${cov}: ${count}.`;
    if (blockers >= box) return `${play.name} had the numbers against ${cov}: ${count}.`;
    return `The line won its blocks. ${play.name} gained ground on ${cov} even with ${count}.`;
  }
  if (call.focus === 'run') return `The defense was keying on the run and brought a safety down: ${count}.${why ? ` ${why}.` : ''}`;
  if (why) return `${why}. ${cov} had ${box} in the box against ${blockers} ${blockers === 1 ? 'blocker' : 'blockers'}.`;
  if (slowDeveloping) return `The run took too long to reach the line, so ${cov} had time to close in.`;
  if (call.coverage === 'manBlitz') return `Man Blitz sent linebackers through the gaps before ${play.name} got going.`;
  return `${cov} clogged the hole: ${count}.`;
}

function explainPass(play: Play, call: DefenseCall, r: PlayResult): string {
  const cov = shortName(call);
  const f = r.facts;
  const who = f.target ? playerName(play.formation, f.target) : 'receiver';
  const gap = (f.separation ?? 0).toFixed(1);
  const defender = f.nearest ? defenderName(call, f.nearest) : 'the coverage';
  const rushMath = `${f.rushers} rushers against ${f.protectors} blockers`;

  if (r.outcome === 'sack') {
    if (f.tackler && f.freed) {
      const rusher = cap(defenderName(call, f.tackler));
      const how = f.stunt && f.tackler.startsWith('D') ? ' on a twist' : '';
      return f.freed === 'unblocked'
        ? `${rusher} got to the QB unblocked${how}: ${rushMath}.`
        : `${rusher} beat ${blockerName(r)}${how} before a route came open.`;
    }
    return (f.rushers ?? 0) >= (f.protectors ?? 0)
      ? `${cov} pressured the QB before a route came open: ${rushMath}.`
      : `${cov} covered every route, and the QB held the ball too long.`;
  }
  if (r.outcome === 'interception') {
    return f.hurried
      ? `Pressure from ${cov} forced a bad throw, and ${defender} picked it off.`
      : `${cap(defender)} jumped the throw to the ${who}${(f.separation ?? 0) < 0.6 ? '. There was no space at all' : `, who had only ${gap} yds of space`}.`;
  }
  if (r.outcome === 'incomplete') {
    if (f.hurried) return `${cov} rushed the throw to the ${who} before the route developed.`;
    if ((f.separation ?? 0) < 0.6) return `${cap(defender)} was step for step with the ${who} in ${cov}.`;
    if ((f.separation ?? 0) < 2.2) return `${cap(defender)} stayed tight on the ${who} in ${cov}, only ${gap} yds away.`;
    return `The ${who} was open by ${gap} yds against ${cov}, but the throw missed.`;
  }

  const extra = (f.yardsAfterCatch ?? 0) >= 6 ? ` and ran for ${f.yardsAfterCatch} after the catch` : '';
  if (r.yards < 3) return `${cov} let the ${who} catch it short, then closed fast.`;
  return `${play.name} ${leverage(call, f.throwDepth ?? 0)}. The ${who} had ${gap} yds of space${extra}.`;
}

function leverage(call: DefenseCall, depth: number): string {
  const { family } = COVERAGES[call.coverage];
  const name = shortName(call);
  const deep = depth >= 10;
  if (call.coverage === 'cover3') return deep ? 'split the Cover 3 seam' : 'beat the soft Cover 3 cushion underneath';
  if (call.coverage === 'prevent') return deep ? 'found a hole in Prevent' : 'took the short yards Prevent gives up';
  if (family === 'blitz') return depth < 0 ? `went right over the ${name}` : `beat the ${name} before the rush got home`;
  if (family === 'man') return depth < 0 ? `left ${name} chasing` : `won its matchup against ${name}`;
  return deep ? `got behind the linebackers in ${name}` : `found a gap underneath ${name}`;
}

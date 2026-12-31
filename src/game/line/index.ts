import { runPath } from '../runPlay';
import type { DefenseCall, OffenseId, Play } from '../types';
import { planPass } from './passPro';
import { planRun } from './runGame';
import { Front, SchemeFamily, type Protection } from './types';

/** Who blocks whom on this play, from what the defense shows. The board draws this before the snap. */
export const planFor = (play: Play, call: DefenseCall): Protection =>
  (play.carrier ? planRun(play, call, runPath(play, 100)) : planPass(play, call));

export const SCHEME_NAME: Record<SchemeFamily, string> = {
  InsideZone: 'Inside zone', OutsideZone: 'Outside zone', Power: 'Power', Duo: 'Duo', Counter: 'Counter', Track: 'Track', Base: 'Man blocking',
  DropbackPass: 'Dropback protection', SlidePass: 'Slide protection', RolloutPass: 'Rollout protection', ScreenPass: 'Screen',
};
export const SCHEME_ABOUT: Record<SchemeFamily, string> = {
  InsideZone: 'Everyone steps the same way. Double team, then climb to a linebacker.',
  OutsideZone: 'The line reaches for the outside shoulder and runs for the edge.',
  Power: 'Block down on the play side, and the far guard pulls through the hole.',
  Duo: 'As many double teams as possible, straight ahead.',
  Counter: 'The far guard kicks out the edge and the far tackle leads through.',
  Track: 'Block down, and the far tackle pulls around to lead. Built for the outside.',
  Base: 'Everyone blocks the man in front of him. Simple, with little help.',
  DropbackPass: 'Linemen take linemen, then sort out the blitz from the inside.',
  SlidePass: 'The whole line slides one way, and the back takes the open edge.',
  RolloutPass: 'Pin the edge on one side and turn back on the other. Built for a moving quarterback.',
  ScreenPass: 'Let the rush through and get out in front of the catch.',
};

const RUN_SCHEMES = [
  SchemeFamily.InsideZone, SchemeFamily.OutsideZone, SchemeFamily.Power, SchemeFamily.Duo, SchemeFamily.Counter, SchemeFamily.Track, SchemeFamily.Base,
];
const PASS_SCHEMES = [SchemeFamily.DropbackPass, SchemeFamily.SlidePass, SchemeFamily.RolloutPass];

/** The blocking a play can be called with. Screens only work one way, because three linemen have to leave. */
export const schemesFor = (play: Play): SchemeFamily[] =>
  (play.carrier ? RUN_SCHEMES : play.kind === 'screen' ? [SchemeFamily.ScreenPass] : PASS_SCHEMES);

/** The play with the blocking you called. Null, or blocking that doesn't fit the play, leaves it alone. */
export const withBlocking = (play: Play, scheme: SchemeFamily | null): Play =>
  (scheme && schemesFor(play).includes(scheme) ? { ...play, scheme } : play);

export const FRONT_NAME: Record<Front, string> = { Odd: 'an odd front', Even: 'an even front', Bear: 'a Bear front' };

export const LINE_NAME: Partial<Record<OffenseId, string>> = {
  LT: 'the left tackle', LG: 'the left guard', C: 'the center', RG: 'the right guard', RT: 'the right tackle',
};

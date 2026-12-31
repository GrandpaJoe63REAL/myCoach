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
export const FRONT_NAME: Record<Front, string> = { Odd: 'an odd front', Even: 'an even front', Bear: 'a Bear front' };

export const LINE_NAME: Partial<Record<OffenseId, string>> = {
  LT: 'the left tackle', LG: 'the left guard', C: 'the center', RG: 'the right guard', RT: 'the right tackle',
};

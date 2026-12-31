import type { Alert, AlertLook } from './progression';
import type { SkillId } from './types';

/**
 * The QB's progression on every pass in the playbook: his reads in order, and an alert after the "!".
 * "X H TE !Z none-high" means X, then H, then TE, but Z first when no safety is deep.
 */
const READS: Record<string, string> = {
  'gun-doubles:quick-slants': 'H X TE !Z press',
  'gun-doubles:mesh': 'H TE X Z RB',
  'gun-doubles:play-action-seam': 'TE H X !Z none-high',
  'gun-doubles:rb-screen': 'RB H X Z',
  'gun-doubles:deep-post': 'Z H TE !X none-high',

  'gun-trips:trips-slants': 'H Z TE !X soft',
  'gun-trips:levels': 'TE H X Z RB',
  'gun-trips:flood': 'TE H X !Z none-high',
  'gun-trips:weak-side-screen': 'RB X H Z',

  'gun-bunch:spot': 'H Z TE !X soft',
  'gun-bunch:bunch-mesh': 'H TE X Z',
  'gun-bunch:bunch-post': 'H X TE !Z none-high',

  'pistol:slant-and-flat': 'TE Z H X',
  'pistol:pistol-play-action': 'TE H X !Z none-high',

  'singleback:curls-and-flats': 'TE Z H X',
  'singleback:play-action-crossers': 'TE H X !Z none-high',
  'singleback:bootleg': 'H TE Z !X none-high',
  'singleback:post-and-dig': 'H Z TE !X none-high',

  'ace:stick': 'TE H X Z',
  'ace:tight-end-cross': 'TE H X Z',
  'ace:twin-seams': 'TE H X !Z none-high',

  'i-form:i-slants': 'X Z TE',
  'i-form:play-action-post': 'TE Z !X one-high',

  'split-backs:texas': 'RB TE X Z H',
  'split-backs:backs-out': 'X Z RB H',
  'split-backs:halfback-screen': 'RB X TE Z',
  'split-backs:wheel': 'Z X !RB one-high',

  'heavy-i:lone-slant': 'X TE Z',
  'heavy-i:heavy-play-action': 'TE Z !X one-high',

  'goal-line:goal-line-flats': 'X Z TE',
  'goal-line:goal-line-play-action': 'X TE Z',

  'four-wide:all-slants': 'H TE X !Z press',
  'four-wide:four-wide-mesh': 'TE H X Z RB',
  'four-wide:four-verticals': 'H TE X !Z none-high',
  'four-wide:rb-screen': 'RB TE H X Z',

  'empty:empty-slants': 'H TE X RB !Z soft',
  'empty:empty-mesh': 'TE RB X Z H',
  'empty:five-out': 'RB Z H TE !X none-high',
};

export function playbookReads(playId: string): { reads?: SkillId[]; alert?: Alert } {
  if (!READS[playId]) return {};
  const [order, alert] = READS[playId].split('!');
  const reads = order.trim().split(' ') as SkillId[];
  if (!alert) return { reads };
  const [id, look] = alert.split(' ') as [SkillId, AlertLook];
  return { reads, alert: { id, look } };
}

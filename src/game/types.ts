import type { Front, SchemeFamily } from './line/types';
import type { Alert } from './progression';

/**
 * Coordinates: x runs 0..53.33 yards across the field (left to right).
 * y is yards past the line of scrimmage, so the backfield is negative.
 */
export interface Vec {
  x: number;
  y: number;
}

export type SkillId = 'QB' | 'RB' | 'X' | 'H' | 'Z' | 'TE';
export type LineId = 'LT' | 'LG' | 'C' | 'RG' | 'RT';
export type OffenseId = SkillId | LineId;
export type DefenseId =
  | 'DE1' | 'DT1' | 'DT2' | 'DE2'
  | 'WLB' | 'MLB' | 'SLB'
  | 'CB1' | 'CB2' | 'FS' | 'SS';
export type PlayerId = OffenseId | DefenseId;

export type Position = 'QB' | 'RB' | 'FB' | 'TE' | 'WR';
/** Running backs, then tight ends, as in "12 personnel". */
export type PackageId = '11' | '12' | '13' | '21' | '22' | '23' | '20' | '10' | '00';

/** Where all eleven line up, and who they are. */
export interface Formation {
  id: string;
  name: string;
  package: PackageId;
  about: string;
  spots: Record<OffenseId, Vec>;
}

/** The categories the AI tracks when it looks for your tendencies. */
export type PlayKind = 'run' | 'quick' | 'deep' | 'screen';

/** Plays that attack the same thing. The AI weighs families, then picks a formation. */
export type Family = 'inside-zone' | 'quick-slants' | 'mesh' | 'pa-seam' | 'screen' | 'deep-post';

export interface Play {
  id: string;
  formation: Formation;
  /** Missing on plays you draw. */
  family?: Family;
  name: string;
  kind: PlayKind;
  tagline: string;
  /** Waypoints after the player's starting spot. No entry means the player blocks. */
  routes: Partial<Record<SkillId, Vec[]>>;
  /** Set on runs. 'QB' means a keeper. */
  carrier?: SkillId;
  playAction?: boolean;
  /** How the line blocks it. Missing means the line works it out from the play. */
  scheme?: SchemeFamily;
  custom?: boolean;
  /** The order the QB looks at his receivers. Anyone with a route who is missing comes after these. */
  reads?: SkillId[];
  alert?: Alert;
}

export type CoverageId =
  | 'manBlitz' | 'baseMan' | 'cover2' | 'tampa2' | 'twoMan'
  | 'cover3' | 'fireZone' | 'quarters' | 'cover6' | 'prevent';
/** How many safeties are deep before the snap. */
export type Shell = 'none-high' | 'one-high' | 'two-high' | 'prevent';

export type Assignment =
  | { type: 'rush' }
  | { type: 'man'; on: SkillId }
  | { type: 'zone'; x: number; y: number; x0: number; x1: number; deep: boolean };

export interface Coverage {
  id: CoverageId;
  name: string;
  family: 'man' | 'zone' | 'blitz';
  shell: Shell;
  summary: string;
  beatenBy: string;
  align: Record<DefenseId, Vec>;
  jobs: Record<DefenseId, Assignment>;
}

/** The AI's secret decision for one down. */
export interface DefenseCall {
  coverage: CoverageId;
  /** The play type the AI is sitting on, if you have become predictable. */
  focus: PlayKind | null;
  disguised: boolean;
  /** The coverage it is pretending to be. The same as `coverage` when it is not disguised. */
  shown: CoverageId;
  /** What each defender really does, matched to the formation. */
  jobs: Record<DefenseId, Assignment>;
  /** Linebackers swapped for extra defensive backs against four or five receivers. */
  subs: DefenseId[];
  /** Where defenders line up before the snap. This is all the player gets to see. */
  look: Record<DefenseId, Vec>;
  lookShell: Shell;
  /** How many defenders are down on the line. */
  front: Front;
}

export type OutcomeType = 'run' | 'complete' | 'incomplete' | 'interception' | 'sack';

/** The numbers behind a result. explain.ts turns these into words. */
export interface PlayFacts {
  blockers?: number;
  box?: number;
  breakaway?: boolean;
  slowDeveloping?: boolean;
  scheme?: SchemeFamily;
  front?: Front;
  /** Who made the tackle or got to the QB, and how he got free. */
  tackler?: DefenseId;
  freed?: 'unblocked' | 'beat' | 'reached';
  /** The blocker he got away from. */
  beat?: OffenseId;
  brokenTackles?: number;
  /** Double teams that sent a blocker up to a linebacker. */
  climbs?: number;
  stunt?: boolean;
  target?: SkillId;
  /** Which read the ball went to, counting from 1, and how many there were. */
  read?: number;
  reads?: number;
  /** The throw went to the alert, because the defense showed its look. */
  alert?: boolean;
  separation?: number;
  nearest?: DefenseId;
  throwDepth?: number;
  throwTime?: number;
  pressureTime?: number;
  rushers?: number;
  protectors?: number;
  hurried?: boolean;
  outOfBounds?: boolean;
  yardsAfterCatch?: number;
}

export interface PlayResult {
  formation: Formation;
  outcome: OutcomeType;
  yards: number;
  touchdown: boolean;
  safety: boolean;
  /** After an interception, where the return ends, in yards past the line. */
  returnSpot?: number;
  facts: PlayFacts;
  /** Frames when a pass leaves the QB's hand and when it arrives. */
  flight?: { release: number; arrive: number };
  /** One position per player per frame, `FRAME_DT` seconds apart. */
  tracks: Record<PlayerId, Vec[]>;
  ball: Vec[];
}

export interface CallRecord {
  playId: string;
  kind: PlayKind;
  yards: number;
}

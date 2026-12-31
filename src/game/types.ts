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

/** The categories the AI tracks when it looks for your tendencies. */
export type PlayKind = 'run' | 'quick' | 'deep' | 'screen';

export interface Play {
  id: string;
  name: string;
  kind: PlayKind;
  tagline: string;
  /** Waypoints after the player's starting spot. No entry means the player blocks. */
  routes: Partial<Record<SkillId, Vec[]>>;
  /** Set on runs. 'QB' means a keeper. */
  carrier?: SkillId;
  playAction?: boolean;
  custom?: boolean;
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
  /** Where defenders line up before the snap. This is all the player gets to see. */
  look: Record<DefenseId, Vec>;
  lookShell: Shell;
}

export type OutcomeType = 'run' | 'complete' | 'incomplete' | 'interception' | 'sack';

/** The numbers behind a result. explain.ts turns these into words. */
export interface PlayFacts {
  blockers?: number;
  box?: number;
  breakaway?: boolean;
  slowDeveloping?: boolean;
  target?: SkillId;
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

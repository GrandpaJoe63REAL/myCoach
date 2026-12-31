import type { DefenseId, OffenseId, Vec } from '../types';

export enum PlayType { Run = 'Run', Pass = 'Pass' }
export enum PlayDirection { Left = 'Left', Right = 'Right' }

export enum SchemeFamily {
  InsideZone = 'InsideZone',
  OutsideZone = 'OutsideZone',
  Power = 'Power',
  Duo = 'Duo',
  Counter = 'Counter',
  Track = 'Track',
  Base = 'Base',
  DropbackPass = 'DropbackPass',
  SlidePass = 'SlidePass',
  RolloutPass = 'RolloutPass',
  ScreenPass = 'ScreenPass',
}

/** Three, four or five defenders down on the line. */
export enum Front { Odd = 'Odd', Even = 'Even', Bear = 'Bear' }

/** Who a blocker is, seen from the side the play is going to. */
export type LineRole = 'LT' | 'LG' | 'C' | 'RG' | 'RT' | 'TE_Playside' | 'TE_Backside' | 'FB' | 'WR';

/** Where a defensive lineman lines up. Even numbers are head up, "i" is an inside shade. */
export type Technique = '0' | '1' | '2i' | '2' | '3' | '4i' | '4' | '5' | '7' | '6' | '9';

export enum FirstStep {
  ZoneReach = 'ZoneReach',
  DriveStep = 'DriveStep',
  DownBlock = 'DownBlock',
  SkipPull = 'SkipPull',
  PassSet = 'PassSet',
}

export enum BlockState {
  FirstStep = 'STATE_FIRST_STEP',
  Engage = 'STATE_ENGAGE',
  ClimbTrigger = 'STATE_CLIMB_TRIGGER',
  StuntSwitch = 'STATE_STUNT_SWITCH',
}

export type BlockJob =
  | 'drive' | 'reach' | 'cutoff' | 'combo' | 'climb' | 'down' | 'pull' | 'kick' | 'lead' | 'lock' // runs
  | 'slide' | 'sort' | 'scan' | 'pin' | 'hinge' | 'release' // passes
  | 'stalk'; // receivers

/** One blocker's orders, decided before the snap from what the defense shows. */
export interface BlockPlan {
  id: OffenseId;
  role: LineRole;
  /** Whether a defensive lineman is on him or in his playside gap. */
  covered: boolean;
  step: FirstStep;
  job: BlockJob;
  target: DefenseId | null;
  /** The teammate he double-teams with. */
  partner: OffenseId | null;
  /** The linebacker he leaves the double team for. */
  climbTo: DefenseId | null;
  /** The way to go before looking for the target: a pull, a lead or a screen release. */
  path: Vec[];
  /** Which way he drives a defender. */
  push: Vec;
}

export interface LineSlot {
  id: OffenseId;
  role: LineRole;
  x: number;
  covered: DefenseId | null;
}

/** Everything the line knows at the snap. */
export interface LineRead {
  direction: PlayDirection;
  /** +1 when the play goes right, and -1 when it goes left. */
  side: 1 | -1;
  front: Front;
  /** The line and anyone tight to it, from left to right. */
  slots: LineSlot[];
  /** Defenders on the line, from left to right. Includes anyone standing up on the edge. */
  down: DefenseId[];
  techniques: Partial<Record<DefenseId, Technique>>;
  /** Standing defenders near the ball, from left to right. */
  backers: DefenseId[];
  /** The last defender on the line on each side. */
  edge: { playside: DefenseId | null; backside: DefenseId | null };
}

export interface Protection {
  type: PlayType;
  scheme: SchemeFamily;
  read: LineRead;
  plans: BlockPlan[];
}

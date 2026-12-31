import {
  BoxGeometry, CapsuleGeometry, CanvasTexture, Group, Mesh, MeshLambertMaterial, MeshStandardMaterial, PlaneGeometry,
  SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, type Material,
} from 'three';
import type { Team } from '../../game/gameState';
import type { PlayerId } from '../../game/types';
import { isLineman } from './film';
import type { Pose } from './pose';

const HIP = 1.0;
const THIGH = 0.5;
const SHIN = 0.5;

const NUMBERS: Record<PlayerId, number> = {
  QB: 12, RB: 28, X: 81, H: 11, Z: 84, TE: 87, LT: 72, LG: 66, C: 55, RG: 64, RT: 77,
  DE1: 91, DT1: 98, DT2: 95, DE2: 99, WLB: 54, MLB: 52, SLB: 58, CB1: 21, CB2: 24, FS: 32, SS: 36,
};

/** Shapes are shared by all 22 players. */
const shapes = {
  thigh: new CapsuleGeometry(0.12, THIGH - 0.12, 3, 8).translate(0, -THIGH / 2, 0),
  shin: new CapsuleGeometry(0.085, SHIN - 0.12, 3, 8).translate(0, -SHIN / 2, 0),
  foot: new BoxGeometry(0.14, 0.09, 0.32).translate(0, -SHIN + 0.03, -0.07),
  hips: new SphereGeometry(0.22, 12, 8).scale(1.05, 0.75, 0.8),
  chest: new CapsuleGeometry(0.22, 0.3, 4, 12).scale(1.15, 1, 0.8).translate(0, 0.32, 0),
  pads: new CapsuleGeometry(0.17, 0.42, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.85, 1.05).translate(0, 0.56, 0),
  upperArm: new CapsuleGeometry(0.085, 0.22, 3, 8).translate(0, -0.16, 0),
  foreArm: new CapsuleGeometry(0.065, 0.24, 3, 8).translate(0, -0.17, 0),
  hand: new SphereGeometry(0.075, 8, 6).translate(0, -0.35, 0),
  helmet: new SphereGeometry(0.19, 16, 12).scale(1, 1.02, 1.12),
  stripe: new TorusGeometry(0.192, 0.018, 6, 20, Math.PI).rotateY(Math.PI / 2).scale(1, 1.02, 1.12),
  mask: new TorusGeometry(0.12, 0.016, 6, 12).rotateX(0.25).translate(0, -0.07, -0.16),
  number: new PlaneGeometry(0.4, 0.34),
};

export interface Kit {
  jersey: Material; pants: Material; helmet: Material; stripe: Material; skin: Material; dark: Material; ink: string;
}

export function makeKits(): Record<Team, Kit> {
  const cloth = (color: string) => new MeshLambertMaterial({ color });
  const shell = (color: string) => new MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15 });
  const skin = cloth('#8d6248');
  const dark = cloth('#1a2220');
  return {
    you: { jersey: cloth('#f2c230'), pants: cloth('#26302e'), helmet: shell('#20292a'), stripe: cloth('#f6d365'), skin, dark, ink: '#1d1a0c' },
    ai: { jersey: cloth('#d9503c'), pants: cloth('#e9e6dc'), helmet: shell('#e9e6dc'), stripe: cloth('#d9503c'), skin, dark, ink: '#ffffff' },
  };
}

/** Text on a transparent square, for jersey numbers and name tags. */
export function textTexture(text: string, color: string, size = 128, background?: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  if (background) {
    g.fillStyle = background;
    g.beginPath();
    g.arc(size / 2, size / 2, size * 0.46, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${size * (background ? (text.length > 2 ? 0.42 : 0.52) : 0.86)}px 'Barlow Condensed', 'Arial Narrow', sans-serif`;
  g.fillText(text, size / 2, size * 0.54);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A simple jointed player. `apply` bends it into a pose and keeps the lower foot on the grass. */
export class PlayerModel {
  root = new Group();
  private body = new Group();
  private hips = new Group();
  private torso = new Group();
  private head = new Group();
  private arms: { shoulder: Group; elbow: Group }[] = [];
  private legs: { hip: Group; knee: Group }[] = [];
  private jersey: Mesh[] = [];
  private pants: Mesh[] = [];
  private helmet: Mesh;
  private stripe: Mesh;
  private numbers: Mesh[] = [];
  private inks: Record<Team, MeshLambertMaterial>;
  private tag?: Sprite;
  private tagText = '';

  constructor(id: PlayerId, private kits: Record<Team, Kit>) {
    const kit = kits.you;
    const add = (parent: Group, shape: keyof typeof shapes, material: Material, list?: Mesh[]) => {
      const mesh = new Mesh(shapes[shape], material);
      mesh.castShadow = shape !== 'number' && shape !== 'mask' && shape !== 'stripe';
      parent.add(mesh);
      list?.push(mesh);
      return mesh;
    };
    const ink = (team: Team) => new MeshLambertMaterial({ map: textTexture(String(NUMBERS[id]), kits[team].ink), transparent: true, depthWrite: false });
    this.inks = { you: ink('you'), ai: ink('ai') };

    add(this.hips, 'hips', kit.pants, this.pants);
    add(this.torso, 'chest', kit.jersey, this.jersey);
    add(this.torso, 'pads', kit.jersey, this.jersey);
    const back = add(this.torso, 'number', this.inks.you, this.numbers);
    back.position.set(0, 0.36, 0.215);
    const front = add(this.torso, 'number', this.inks.you, this.numbers);
    front.position.set(0, 0.36, -0.215);
    front.rotation.y = Math.PI;

    this.helmet = add(this.head, 'helmet', kit.helmet);
    this.stripe = add(this.head, 'stripe', kit.stripe);
    add(this.head, 'mask', kit.dark);
    this.head.position.y = 0.86;
    this.torso.add(this.head);

    for (const side of [-1, 1]) {
      const shoulder = new Group();
      const elbow = new Group();
      shoulder.position.set(side * 0.35, 0.54, 0);
      elbow.position.y = -0.31;
      add(shoulder, 'upperArm', kit.jersey, this.jersey);
      add(elbow, 'foreArm', kit.skin);
      add(elbow, 'hand', kit.dark);
      shoulder.add(elbow);
      this.torso.add(shoulder);
      this.arms.push({ shoulder, elbow });

      const hip = new Group();
      const knee = new Group();
      hip.position.x = side * 0.13;
      knee.position.y = -THIGH;
      add(hip, 'thigh', kit.pants, this.pants);
      add(knee, 'shin', kit.stripe);
      add(knee, 'foot', kit.dark);
      hip.add(knee);
      this.hips.add(hip);
      this.legs.push({ hip, knee });
    }
    this.hips.add(this.torso);
    this.body.add(this.hips);
    this.root.add(this.body);

    const big = isLineman(id) || /^D[ET]/.test(id);
    this.body.scale.set(big ? 1.32 : 1.12, big ? 1.12 : 1.1, big ? 1.32 : 1.12);
  }

  /** The letters floating over a receiver. They change with the personnel package. */
  setTag(text: string) {
    if (text === this.tagText) return;
    this.tagText = text;
    if (!this.tag) {
      this.tag = new Sprite(new SpriteMaterial({ depthTest: false, transparent: true, sizeAttenuation: false }));
      this.tag.scale.setScalar(0.044);
      this.tag.position.y = 2.9;
      this.tag.renderOrder = 10;
      this.root.add(this.tag);
    }
    this.tag.material.map?.dispose();
    this.tag.material.map = textTexture(text, '#f1f2ea', 128, '#161c1bd9');
    this.tag.material.needsUpdate = true;
  }

  hideTag() {
    if (this.tag) this.tag.visible = false;
  }

  dress(team: Team) {
    const kit = this.kits[team];
    for (const m of this.jersey) m.material = kit.jersey;
    for (const m of this.pants) m.material = kit.pants;
    for (const m of this.numbers) m.material = this.inks[team];
    for (const { knee } of this.legs) (knee.children[0] as Mesh).material = kit.stripe;
    this.helmet.material = kit.helmet;
    this.stripe.material = kit.stripe;
  }

  apply(p: Pose) {
    this.torso.rotation.set(-p.lean, p.twist, 0);
    this.head.rotation.x = p.lean * 0.75; // eyes stay up
    const limbs = [[p.armL, p.spreadL, p.elbowL, p.thighL, p.kneeL], [p.armR, p.spreadR, p.elbowR, p.thighR, p.kneeR]];
    let reach = 0;
    limbs.forEach(([arm, spread, elbow, thigh, knee], i) => {
      const side = i ? 1 : -1;
      this.arms[i].shoulder.rotation.set(arm + p.lean * 0.6, 0, side * spread);
      this.arms[i].elbow.rotation.x = elbow;
      this.legs[i].hip.rotation.x = thigh;
      this.legs[i].knee.rotation.x = -knee;
      reach = Math.max(reach, THIGH * Math.cos(thigh) + SHIN * Math.cos(thigh - knee));
    });
    this.hips.position.y = Math.min(HIP, reach) + 0.02;
    this.body.rotation.x = -p.fall;
    this.body.position.y = Math.abs(Math.sin(p.fall)) * 0.24;
    if (this.tag) this.tag.visible = Math.abs(p.fall) < 0.3;
  }
}

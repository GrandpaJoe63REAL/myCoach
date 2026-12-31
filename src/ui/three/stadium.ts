import {
  AdditiveBlending, BackSide, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
} from 'three';
import { END_ZONE, FIELD_LENGTH, FIELD_WIDTH } from '../../game/constants';
import { other, type Team } from '../../game/gameState';
import { Flashes, glowTexture } from './effects';
import { textTexture } from './player';

type Rect = [x0: number, x1: number, y0: number, y1: number];
const END = FIELD_LENGTH + END_ZONE;
/** The color of the night air. Far things fade into it. */
export const HAZE = '#1d2b33';

/** Flat rectangles on the grass, as one mesh. `y` is yards from the offense's own goal line. */
function flat(rects: Rect[], height: number): BufferGeometry {
  const at: number[] = [];
  for (const [x0, x1, y0, y1] of rects) {
    at.push(x0, height, -y0, x1, height, -y0, x1, height, -y1, x0, height, -y0, x1, height, -y1, x0, height, -y1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Speckled dots, for grass grain. */
function speckle(size: number, base: string, colors: string[], count: number, dot: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(Math.random() * size, Math.random() * size, dot, dot);
  }
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The field, goal posts and stands. Its origin is the left end of the offense's own goal line. */
export class Stadium {
  root = new Group();
  private zones: Record<'own' | 'far', { floor: Mesh; names: Record<Team, Mesh> }>;
  private ownPost: Group;
  private scrimmage: Mesh;
  private firstDown: Mesh;
  private flashes = new Flashes(randomSeat);

  constructor() {
    const paint = (rects: Rect[], color: string, height: number) => {
      const mesh = new Mesh(flat(rects, height), new MeshLambertMaterial({ color }));
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };

    const grain = speckle(256, '#ffffff', ['#e2e8e2', '#d3ddd3', '#f4f6f2'], 5000, 2);
    grain.repeat.set(24, 44);
    const ground = new Mesh(new PlaneGeometry(140, 240).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: '#20462d', map: grain }));
    ground.position.set(FIELD_WIDTH / 2, 0, -50);
    ground.receiveShadow = true;
    this.root.add(ground);

    // Mowed stripes: every other five yards is lighter.
    const stripes = (from: number) => Array.from({ length: 10 }, (_, i): Rect => [0, FIELD_WIDTH, from + i * 10, from + i * 10 + 5]);
    paint(stripes(0), '#35703f', 0.012);
    paint(stripes(5), '#295d35', 0.012);

    const line = (y: number, half: number): Rect => [0, FIELD_WIDTH, y - half, y + half];
    const lines: Rect[] = [];
    for (let y = 0; y <= FIELD_LENGTH; y += 5) lines.push(line(y, y % FIELD_LENGTH ? 0.06 : 0.14));
    for (let y = 1; y < FIELD_LENGTH; y++) {
      if (y % 5 === 0) continue;
      for (const x of [0.3, 23.2, 29.45, FIELD_WIDTH - 1]) lines.push([x, x + 0.7, y - 0.05, y + 0.05]);
    }
    // The white border.
    lines.push([-2, 0, -END_ZONE - 2, END + 2], [FIELD_WIDTH, FIELD_WIDTH + 2, -END_ZONE - 2, END + 2]);
    lines.push([0, FIELD_WIDTH, -END_ZONE - 2, -END_ZONE], [0, FIELD_WIDTH, END, END + 2]);
    paint(lines, '#e8ebe2', 0.03);

    for (let y = 10; y < FIELD_LENGTH; y += 10) {
      const texture = textTexture(String(y > 50 ? FIELD_LENGTH - y : y).split('').join('\u2009'), '#e8ebe2', 256);
      const material = new MeshLambertMaterial({ map: texture, transparent: true, depthWrite: false });
      for (const [x, turn] of [[10, -Math.PI / 2], [FIELD_WIDTH - 10, Math.PI / 2]]) {
        const mesh = new Mesh(new PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2).rotateY(turn), material);
        mesh.position.set(x, 0.035, -y);
        this.root.add(mesh);
      }
    }

    const zone = (y0: number) => {
      const floor = paint([[0, FIELD_WIDTH, y0, y0 + END_ZONE]], '#ffffff', 0.02);
      const name = (team: Team) => {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 192;
        const g = canvas.getContext('2d')!;
        g.fillStyle = '#ffffff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = "700 190px 'Barlow Condensed', 'Arial Narrow', sans-serif";
        g.letterSpacing = '60px';
        g.fillText(team === 'you' ? 'YOU' : 'AI', 542, 104);
        const map = new CanvasTexture(canvas);
        map.colorSpace = SRGBColorSpace;
        const mesh = new Mesh(new PlaneGeometry(40, 7.5).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map, transparent: true, opacity: 0.85, depthWrite: false }));
        mesh.position.set(FIELD_WIDTH / 2, 0.035, -(y0 + END_ZONE / 2));
        this.root.add(mesh);
        return mesh;
      };
      return { floor, names: { you: name('you'), ai: name('ai') } };
    };
    const logo = new Mesh(new PlaneGeometry(26, 9.75).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: wordmark(), transparent: true, opacity: 0.8, depthWrite: false }));
    logo.position.set(FIELD_WIDTH / 2, 0.034, -FIELD_LENGTH / 2);
    this.root.add(logo);

    this.zones = { own: zone(-END_ZONE), far: zone(FIELD_LENGTH) };

    const glow = (color: string) => {
      const mesh = new Mesh(flat([[0, FIELD_WIDTH, -0.13, 0.13]], 0.04), new MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
      this.root.add(mesh);
      return mesh;
    };
    this.scrimmage = glow('#4aa3ea');
    this.firstDown = glow('#ffd52e');

    this.ownPost = goalPost();
    this.ownPost.position.set(FIELD_WIDTH / 2, 0, END_ZONE);
    const farPost = goalPost();
    farPost.position.set(FIELD_WIDTH / 2, 0, -END);
    this.root.add(this.ownPost, farPost, stands(), floodlights(), sky(), this.flashes.points);
  }

  twinkle() {
    this.flashes.twinkle();
  }

  /** Sets the paint for this down. */
  setSpot(offense: Team, ballOn: number, toGo: number) {
    for (const [end, team] of [['own', offense], ['far', other(offense)]] as const) {
      const { floor, names } = this.zones[end];
      (floor.material as MeshLambertMaterial).color.set(team === 'you' ? '#8a6d14' : '#8c3527');
      names.you.visible = team === 'you';
      names.ai.visible = team === 'ai';
    }
    this.scrimmage.position.z = -ballOn;
    this.firstDown.position.z = -(ballOn + toGo);
    this.firstDown.visible = ballOn + toGo < FIELD_LENGTH;
    this.root.position.z = ballOn;
  }

  /** Hides the near goal post when it would stand between the camera and the play. */
  hidePostFrom(cameraYard: number) {
    this.ownPost.visible = cameraYard > -END_ZONE + 1;
  }
}

function goalPost(): Group {
  const post = new Group();
  const material = new MeshLambertMaterial({ color: '#f4cf3a', emissive: '#4a3c08' });
  const bar = (length: number, x: number, y: number, flatBar = false) => {
    const mesh = new Mesh(new CylinderGeometry(0.1, 0.1, length, 8), material);
    if (flatBar) mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, 0);
    post.add(mesh);
  };
  bar(3.33, 0, 1.67);
  bar(6.17, 0, 3.33, true);
  bar(8, -3.08, 7.33);
  bar(8, 3.08, 7.33);
  return post;
}

/** The name painted at midfield. */
function wordmark(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 384;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = "700 300px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  g.lineJoin = 'round';
  g.lineWidth = 34;
  g.strokeStyle = '#15201c';
  g.strokeText('myCoach', 512, 200);
  g.fillStyle = '#f6d365';
  g.fillText('myCoach', 512, 200);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

const ROWS = 16;
const SHIRTS = ['#c9a02c', '#c9a02c', '#39433f', '#2b3431', '#9aa39b', '#6d7a74', '#a8432f', '#4f5f6b', '#7b6a48'];
const SKINS = ['#8d6248', '#c69a7c', '#5d3f2e', '#dcb596'];

/** Rows of people in their seats, with stairs down one edge. It repeats along the stands. */
function crowdTexture(): CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const row = size / ROWS;
  const any = (list: string[]) => list[Math.floor(Math.random() * list.length)];
  g.fillStyle = '#10171a';
  g.fillRect(0, 0, size, size);
  for (let r = 0; r < ROWS; r++) {
    const y = r * row;
    g.fillStyle = '#1b2528';
    g.fillRect(0, y + row * 0.86, size, row * 0.14);
    for (let x = 74; x < size - 12; x += 38) {
      if (Math.random() < 0.07) continue;
      const lean = (Math.random() - 0.5) * 8;
      const tall = Math.random() * 8;
      g.fillStyle = any(SHIRTS);
      g.beginPath();
      g.roundRect(x + lean - 14, y + 26 - tall, 28, row - 28 + tall, 9);
      g.fill();
      g.fillStyle = any(SKINS);
      g.beginPath();
      g.arc(x + lean, y + 18 - tall, 9, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = r % 2 ? '#3a4547' : '#465254';
    g.fillRect(0, y, 48, row);
  }
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** The lit sign that runs along the front of the upper deck. */
function ribbonTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0a0f10';
  g.fillRect(0, 0, 1024, 64);
  g.font = "700 50px 'Barlow Condensed', 'Arial Narrow', sans-serif";
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  ['myCoach', 'Make some noise', 'myCoach', 'Defense'].forEach((text, i) => {
    g.fillStyle = i % 2 ? '#e8f1f4' : '#f6d365';
    g.fillText(text, 128 + i * 256, 34);
  });
  const map = new CanvasTexture(canvas);
  map.wrapS = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** A sloped or upright panel, `length` wide, between two edges given as [height, depth]. */
function panel(length: number, [y0, z0]: [number, number], [y1, z1]: [number, number], repeat: [number, number]): BufferGeometry {
  const half = length / 2;
  const [u, v] = repeat;
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-half, y0, -z0, half, y0, -z0, half, y1, -z1, -half, y0, -z0, half, y1, -z1, -half, y1, -z1], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}

/** Edges of the two decks, as [height, depth behind the front wall]. */
const LOWER: [number, number][] = [[1.8, 0], [10.5, 15]];
const UPPER: [number, number][] = [[14, 12], [29, 31]];
const BANKS = [
  { length: 212, x: -11, z: -50, turn: Math.PI / 2 },
  { length: 212, x: FIELD_WIDTH + 11, z: -50, turn: -Math.PI / 2 },
  { length: 140, x: FIELD_WIDTH / 2, z: -END - 14, turn: 0 },
  { length: 140, x: FIELD_WIDTH / 2, z: END_ZONE + 16, turn: Math.PI },
];

/** Two decks of fans on every side of the field. */
function stands(): Group {
  const group = new Group();
  const map = crowdTexture();
  // The crowd has its own light, so it stays dim behind the bright field.
  const near = new MeshBasicMaterial({ map, color: '#8d979b', side: DoubleSide });
  const high = new MeshBasicMaterial({ map, color: '#5f6a70', side: DoubleSide });
  const wall = new MeshBasicMaterial({ color: '#16211f', side: DoubleSide });
  const trim = new MeshBasicMaterial({ color: '#c9a63c', side: DoubleSide });
  const under = new MeshBasicMaterial({ color: '#0a0f11', side: DoubleSide });
  const ribbon = new MeshBasicMaterial({ map: ribbonTexture(), side: DoubleSide, toneMapped: false, color: '#c8c8c8' });
  for (const { length, x, z, turn } of BANKS) {
    const bank = new Group();
    const seats = length / 18;
    bank.add(
      new Mesh(panel(length, [0, 0], [1.65, 0], [1, 1]), wall),
      new Mesh(panel(length, [1.65, 0], [1.8, 0], [1, 1]), trim),
      new Mesh(panel(length, LOWER[0], LOWER[1], [seats, 1]), near),
      new Mesh(panel(length, LOWER[1], [14, 15.5], [1, 1]), under),
      new Mesh(panel(length, [12.2, 12], UPPER[0], [Math.round(length / 28), 1]), ribbon),
      new Mesh(panel(length, UPPER[0], UPPER[1], [seats, 1.5]), high),
    );
    bank.position.set(x, 0, z);
    bank.rotation.y = turn;
    group.add(bank);
  }
  return group;
}

/** Somewhere in the stands, for a camera flash. */
function randomSeat(): [number, number, number] {
  const { length, x, z, turn } = BANKS[Math.floor(Math.random() * 3)];
  const [[y0, z0], [y1, z1]] = Math.random() < 0.5 ? LOWER : UPPER;
  const up = Math.random();
  const along = (Math.random() - 0.5) * length * 0.9;
  const back = -(z0 + (z1 - z0) * up);
  return [x + along * Math.cos(turn) + back * Math.sin(turn), y0 + (y1 - y0) * up + 0.6, z - along * Math.sin(turn) + back * Math.cos(turn)];
}

/** Banks of lamps on tall poles behind the upper deck. */
function floodlights(): Group {
  const group = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#141b1e';
  g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 24; i++) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(22 + (i % 8) * 30, 24 + Math.floor(i / 8) * 40, 12, 0, Math.PI * 2);
    g.fill();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const lamps = new MeshBasicMaterial({ map, side: DoubleSide, fog: false, toneMapped: false });
  const steel = new MeshBasicMaterial({ color: '#1b2529' });
  const glow = new SpriteMaterial({ map: glowTexture(), color: '#dcebff', transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const spots: [number, number][] = [];
  for (const x of [-46, FIELD_WIDTH + 46]) for (const y of [-6, 50, 106]) spots.push([x, y]);
  spots.push([-8, 160], [FIELD_WIDTH + 8, 160]);
  for (const [x, y] of spots) {
    const pole = new Mesh(new CylinderGeometry(0.5, 0.7, 39.5, 6), steel);
    pole.position.set(x, 19.75, -y);
    const head = new Mesh(new PlaneGeometry(13, 6.5), lamps);
    head.position.set(x, 43, -y);
    head.lookAt(FIELD_WIDTH / 2, 0, -50);
    const halo = new Sprite(glow);
    halo.position.copy(head.position);
    halo.scale.setScalar(44);
    group.add(pole, head, halo);
  }
  return group;
}

/** A night sky that is lighter where the stadium lights hit the air. */
function sky(): Mesh {
  const g = new SphereGeometry(300, 24, 24);
  const low = new Color(HAZE).lerp(new Color('#5d8494'), 0.35);
  const high = new Color('#070b10');
  const at = g.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const c = low.clone().lerp(high, Math.min(1, Math.max(0, at.getY(i) / 150)) ** 0.7);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false }));
  mesh.position.set(FIELD_WIDTH / 2, 0, -50);
  return mesh;
}

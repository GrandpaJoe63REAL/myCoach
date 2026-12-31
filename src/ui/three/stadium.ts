import {
  BackSide, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
} from 'three';
import { END_ZONE, FIELD_LENGTH, FIELD_WIDTH } from '../../game/constants';
import { other, type Team } from '../../game/gameState';
import { textTexture } from './player';

type Rect = [x0: number, x1: number, y0: number, y1: number];
const END = FIELD_LENGTH + END_ZONE;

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

/** Speckled dots, for grass grain and the crowd. */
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

  constructor() {
    const paint = (rects: Rect[], color: string, height: number) => {
      const mesh = new Mesh(flat(rects, height), new MeshLambertMaterial({ color }));
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };

    const grain = speckle(256, '#ffffff', ['#e2e8e2', '#d3ddd3', '#f4f6f2'], 5000, 2);
    grain.repeat.set(24, 44);
    const ground = new Mesh(new PlaneGeometry(120, 220).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: '#2f6b43', map: grain }));
    ground.position.set(FIELD_WIDTH / 2, 0, -50);
    ground.receiveShadow = true;
    this.root.add(ground);

    const bands: Rect[] = [];
    for (let y = 0; y < FIELD_LENGTH; y += 10) bands.push([0, FIELD_WIDTH, y, y + 5]);
    paint(bands, '#367a4c', 0.012);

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
    this.root.add(this.ownPost, farPost, stands(), sky());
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

/** Four banks of seats with a speckled crowd. */
function stands(): Group {
  const group = new Group();
  const crowd = (repeat: number) => {
    const map = speckle(256, '#1b2422', ['#3b4745', '#8b8468', '#75503f', '#59655f', '#b9b9ab', '#2c3634'], 2600, 4);
    map.repeat.set(repeat, 3);
    return new MeshLambertMaterial({ map, side: DoubleSide, emissive: '#0c100f' });
  };
  const wall = new MeshLambertMaterial({ color: '#1f2726', side: DoubleSide });
  const bank = (length: number, x: number, z: number, turn: number) => {
    const side = new Group();
    const seats = new Mesh(new PlaneGeometry(length, 30), crowd(length / 12));
    seats.rotation.x = -0.98;
    seats.position.set(0, 10, -12.5);
    const front = new Mesh(new PlaneGeometry(length, 1.8), wall);
    front.position.y = 0.9;
    side.add(seats, front);
    side.position.set(x, 0, z);
    side.rotation.y = turn;
    group.add(side);
  };
  bank(160, -11, -50, Math.PI / 2);
  bank(160, FIELD_WIDTH + 11, -50, -Math.PI / 2);
  bank(96, FIELD_WIDTH / 2, -END - 14, 0);
  bank(96, FIELD_WIDTH / 2, END_ZONE + 16, Math.PI);
  return group;
}

/** A night sky that is lighter near the stadium lights. */
function sky(): Mesh {
  const g = new SphereGeometry(230, 24, 16);
  const low = new Color('#35504f');
  const high = new Color('#0c1213');
  const at = g.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const c = low.clone().lerp(high, Math.min(1, Math.max(0, at.getY(i) / 110)));
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false }));
  mesh.position.set(FIELD_WIDTH / 2, 0, -50);
  return mesh;
}

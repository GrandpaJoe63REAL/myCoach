import {
  DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, RingGeometry,
  Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer, type Material, type Texture,
} from 'three';
import { FRAME_DT } from '../../game/constants';
import { clamp, lerp, mix } from '../../game/geometry';
import type { Spot } from '../../game/gameState';
import { isSkill, labelOf } from '../../game/formations';
import type { PlayerId, Vec } from '../../game/types';
import { holderAt, isDefender, looseBallHeight, PLAYER_IDS, sample, trackAt, type Film } from './film';
import { PlayerModel, makeKits } from './player';
import { poseAt } from './pose';
import { Stadium } from './stadium';

/** The ball leaves the center this many frames before the play clock starts. */
const SNAP_FRAMES = 7;
const CAMERA_BACK = 9.6;
const CAMERA_HEIGHT = 4.9;
const LOOK_AHEAD = 8;

/** Draws a play from behind the QB. World x is across the field, and -z is upfield from the line. */
export class PlayScene {
  readonly canvas: HTMLCanvasElement;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(50, 1.5, 0.5, 500);
  private stadium = new Stadium();
  private players = {} as Record<PlayerId, PlayerModel>;
  private ball: Mesh;
  private ring: Mesh;
  private sun = new DirectionalLight('#fff6e0', 2.3);
  private film: Film | null = null;
  private spot: Spot | null = null;
  private frame = 0;

  /** Throws if the browser has no WebGL. */
  constructor() {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.canvas = this.renderer.domElement;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 110 });
    this.sun.shadow.bias = -0.0006;
    this.scene.add(new HemisphereLight('#dfeee8', '#2c4a38', 1.7), this.sun, this.sun.target, this.stadium.root);

    const kits = makeKits();
    for (const id of PLAYER_IDS) {
      const model = new PlayerModel(id, kits);
      this.players[id] = model;
      this.scene.add(model.root);
    }
    this.ball = new Mesh(new SphereGeometry(0.13, 12, 8).scale(1, 1, 1.75), new MeshLambertMaterial({ color: '#a0592c', emissive: '#2a1206' }));
    this.ball.castShadow = true;
    this.ring = new Mesh(
      new RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#ffd52e', transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.scene.add(this.ball, this.ring);
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Narrow screens get a taller view, so the pocket still fits across.
    this.camera.fov = clamp((2 * Math.atan(0.72 / this.camera.aspect) * 180) / Math.PI, 48, 78);
    this.camera.updateProjectionMatrix();
  }

  load(film: Film, spot: Spot) {
    this.film = film;
    this.spot = spot;
    this.stadium.setSpot(spot.possession, spot.ballOn, spot.toGo);
    const defense = spot.possession === 'you' ? 'ai' : 'you';
    const { formation } = film.result;
    for (const id of PLAYER_IDS) {
      this.players[id].dress(isDefender(id) ? defense : spot.possession);
      if (id !== 'QB' && isSkill(id)) this.players[id].setTag(labelOf(formation, id));
    }
  }

  /** Draws one moment. `turn` and `tilt` are how far the viewer has dragged the camera. */
  draw(frame: number, turn: number, tilt: number) {
    const { film, spot } = this;
    if (!film || !spot) return;
    this.frame = frame;
    for (const id of PLAYER_IDS) {
      const at = this.spotOf(id);
      const { root } = this.players[id];
      root.position.set(at.x, 0, -at.y);
      root.rotation.y = sample(film.actors[id].yaw, frame, lerp);
      this.players[id].apply(poseAt(film, id, frame));
    }
    this.placeBall();
    this.placeCamera(turn, tilt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Everyone coasts to a stop after the play, except players who were tackled. */
  private spotOf(id: PlayerId): Vec {
    const { fallers, last, result } = this.film!;
    return trackAt(result.tracks[id], fallers.includes(id) ? Math.min(this.frame, last) : this.frame);
  }

  private placeBall() {
    const { result, last, fallers } = this.film!;
    const frame = this.frame;
    const { position, rotation } = this.ball;
    const holder = holderAt(result, frame);
    rotation.set(0, 0, 0);
    this.ring.visible = !!holder && frame >= 0;

    if (frame < 0) {
      // The snap: from the center's hands back to the QB.
      const t = clamp(1 + frame / SNAP_FRAMES, 0, 1);
      const { C, QB } = result.formation.spots;
      const from = { x: C.x, y: C.y + 0.75 };
      const to = { x: QB.x, y: QB.y + 0.5 };
      const at = mix(from, to, t);
      position.set(at.x, lerp(0.15, 1.3, t) + 0.8 * t * (1 - t), -at.y);
      return;
    }
    if (!holder) {
      const at = trackAt(result.ball, frame);
      const next = trackAt(result.ball, frame + 0.5);
      position.set(at.x, looseBallHeight(result, frame), -at.y);
      const ahead = new Vector3(next.x, looseBallHeight(result, frame + 0.5), -next.y);
      if (ahead.distanceTo(position) > 0.01) this.ball.lookAt(ahead);
      return;
    }

    const at = this.spotOf(holder);
    const yaw = this.players[holder].root.rotation.y;
    this.ring.position.set(at.x, 0.05, -at.y);
    const passer = holder === 'QB' && result.outcome !== 'run';
    const winding = passer && result.flight ? clamp((frame - result.flight.release + 6) / 5, 0, 1) : 0;
    let side = passer ? lerp(0, 0.4, winding) : 0.3;
    let ahead = passer ? lerp(0.45, -0.15, winding) : 0.3;
    let height = passer ? lerp(1.35, 1.95, winding) : 1.2;
    if (fallers.includes(holder)) {
      const down = clamp((frame - last + 3) / 9, 0, 1);
      ahead = lerp(ahead, result.outcome === 'sack' ? -1.1 : 1.3, down);
      height = lerp(height, 0.3, down);
      side = lerp(side, 0.35, down);
    }
    let x = at.x + Math.cos(yaw) * side - Math.sin(yaw) * ahead;
    let z = -at.y - Math.sin(yaw) * side - Math.cos(yaw) * ahead;
    // During a handoff the result moves the ball between the two players, so follow that instead.
    if (holder === 'QB' && result.outcome === 'run' && holderAt(result, last) !== 'QB') {
      const loose = trackAt(result.ball, frame);
      x = loose.x;
      z = -loose.y - 0.3;
    }
    position.set(x, height, z);
    rotation.y = yaw;
  }

  private placeCamera(turn: number, tilt: number) {
    const { film, spot, frame } = this;
    const focus = sample(film!.focus, frame, mix);
    // Before the snap the camera drops into place from a little higher and farther back.
    const settle = clamp(-frame * FRAME_DT, 0, 1) ** 2;
    const pivot = new Vector3(focus.x, 1.1, -(focus.y + LOOK_AHEAD));
    const away = CAMERA_BACK + LOOK_AHEAD + settle * 5;
    const rise = Math.atan2(CAMERA_HEIGHT - 1.1 + settle * 3, away) + tilt;
    const reach = Math.hypot(CAMERA_HEIGHT - 1.1, away);
    this.camera.position.set(
      pivot.x + Math.sin(turn) * Math.cos(rise) * reach,
      Math.max(0.6, pivot.y + Math.sin(rise) * reach),
      pivot.z + Math.cos(turn) * Math.cos(rise) * reach,
    );
    this.camera.lookAt(pivot);
    this.stadium.hidePostFrom(spot!.ballOn - this.camera.position.z);

    // The shadow area follows the play.
    this.sun.target.position.set(focus.x, 0, -focus.y - 6);
    this.sun.position.set(focus.x - 22, 46, -focus.y + 14);
  }

  dispose() {
    this.scene.traverse((o) => {
      const { material, geometry } = o as Mesh;
      if (!material) return;
      geometry?.dispose();
      const m = material as Material & { map?: Texture };
      m.map?.dispose();
      m.dispose();
    });
    this.renderer.dispose();
    this.canvas.remove();
  }
}

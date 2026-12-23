import {
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Raycaster,
  Spherical,
  Vector2,
  Vector3,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { coloursAt } from "./colours";
import { DroneModel, type Pack } from "./drone";
import { metres, sheet } from "./shape";
import { calm, Stage } from "./stage";
import { nearer } from "./time";

export type Shown = { motors: string[]; batteries: string[]; packs: Pack[] };
type Told = {
  /** The place of a part in the picture has changed. */
  pin: (code: string, at: { x: number; y: number } | null) => void;
  choose: (code: string | null) => void;
};

const fov = 28;
/** From here, straight above, the model covers the drawing exactly. */
const above = (sheet.height * metres) / 2 / Math.tan((fov / 2) * MathUtils.DEG2RAD);
/** The view that everybody sees at the beginning: from the left behind, half way up. */
const first = new Spherical(5.6, 50 * MathUtils.DEG2RAD, 31 * MathUtils.DEG2RAD);

/** A drone on a dial, to walk around it and to lift a part out of it. */
export class Inspect {
  private readonly stage: Stage;
  private readonly drone: DroneModel;
  private readonly controls: OrbitControls;
  private readonly lifts = new Map<string, number>();
  private readonly batteries: string[];
  private packs: Pack[];
  private chosen: string | null = null;
  /** From the drawing (0) to the view from the side (1). */
  private opened = calm() ? 1 : 0;
  private touched = false;
  /** How far the picture has moved up, to make room for the words about a part. */
  private room = 0;
  private down: { x: number; y: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    shown: Shown,
    private readonly told: Told,
  ) {
    this.stage = new Stage(canvas, { reach: 2.2, fov, far: 30, step: this.step, drawn: this.pins });
    const colours = coloursAt(canvas.parentElement!);
    this.drone = new DroneModel(colours, shown);
    this.drone.fill(shown.packs);
    [this.batteries, this.packs] = [shown.batteries, shown.packs];
    this.drone.group.position.y = -0.1;
    this.stage.scene.add(this.drone.group);
    this.stage.floor(-0.1 - DroneModel.standing, 9);
    this.dial(colours.line);
    this.controls = new OrbitControls(this.stage.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // the wheel belongs to the page
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.7;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = 86 * MathUtils.DEG2RAD;
    // One finger scrolls the page up and down, and turns the drone to the side.
    canvas.style.touchAction = "pan-y";
    this.controls.addEventListener("start", () => {
      this.touched = true;
      this.stage.wake();
    });
    this.controls.addEventListener("change", this.stage.wake);
    canvas.addEventListener("pointerdown", this.press);
    canvas.addEventListener("pointerup", this.release);
    this.look();
    this.stage.wake();
  }

  /** Fine marks around the drone, like on a measuring table: long ones every 45 degrees, and the longest in front. */
  private dial(colour: import("three").Color) {
    const points: number[] = [];
    const height = -0.1 - DroneModel.standing + 0.002;
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const long = i === 0 ? 0.2 : i % 15 === 0 ? 0.13 : i % 5 === 0 ? 0.08 : 0.04;
      for (const r of [1.58, 1.58 + long]) points.push(Math.sin(a) * r, height, -Math.cos(a) * r);
    }
    const lines = new LineSegments(
      new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)),
      new LineBasicMaterial({ color: colour }),
    );
    this.stage.scene.add(lines);
  }

  /** The camera on its way from above to the side. On a narrow screen it stands farther away. */
  private look() {
    const t = MathUtils.smootherstep(this.opened, 0, 1);
    const narrow = Math.max(1, sheet.width / sheet.height / this.stage.camera.aspect);
    const view = new Spherical(
      MathUtils.lerp(above, first.radius, t) * narrow,
      MathUtils.lerp(0.0001, first.phi, t),
      first.theta * t,
    );
    this.stage.camera.position.setFromSpherical(view);
    this.stage.camera.lookAt(0, 0, 0);
  }

  private step = (seconds: number): boolean => {
    let moves = false;
    if (this.opened < 1 && !this.touched) {
      this.opened = Math.min(1, this.opened + seconds / 1.5);
      this.look();
      moves = true;
    } else if (!this.touched) this.look();
    if (this.controls.update()) moves = true;
    const room = this.chosen ? 1 : 0;
    this.room = Math.abs(room - this.room) < 0.002 || calm() ? room : nearer(this.room, room, seconds, 0.13);
    if (this.room !== room) moves = true;
    const { camera, width, height } = this.stage;
    camera.setViewOffset(width, height, 0, this.room * 62, width, height);
    for (const part of this.drone.parts) {
      const goal = part.code === this.chosen ? 1 : 0;
      const before = this.lifts.get(part.code) ?? 0;
      const lift = Math.abs(goal - before) < 0.002 || calm() ? goal : nearer(before, goal, seconds, 0.13);
      if (lift !== goal) moves = true;
      if (lift === before) continue;
      this.lifts.set(part.code, lift);
      part.group.position.copy(part.rest).setY(part.rest.y + part.high * lift);
    }
    return moves;
  };

  private pins = () => {
    for (const part of this.drone.parts) {
      const at = part.group.localToWorld(part.top.clone());
      this.told.pin(part.code, this.stage.onScreen(at));
    }
  };

  /** Lifts one part out of its place. */
  choose(code: string | null) {
    this.chosen = code;
    this.stage.wake();
  }
  /** What lies in the places now. A battery that somebody has just put in comes down from above. */
  fill(packs: Pack[]) {
    packs.forEach((pack, i) => {
      const place = this.batteries[i];
      if (pack && this.packs[i]?.code !== pack.code && !calm()) this.lifts.set(place, 1.6);
    });
    this.packs = packs;
    this.drone.fill(packs);
    this.stage.wake();
  }

  private press = (event: PointerEvent) => {
    this.down = { x: event.clientX, y: event.clientY };
  };
  /** A press without a drag chooses the part under the finger. */
  private release = (event: PointerEvent) => {
    const { down } = this;
    this.down = null;
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
    const box = this.stage.canvas.getBoundingClientRect();
    const ray = new Raycaster();
    const x = ((event.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((event.clientY - box.top) / box.height) * 2;
    ray.setFromCamera(new Vector2(x, y), this.stage.camera);
    const hit = this.drone.parts
      .filter((part) => part.group.visible)
      .map((part) => ({ part, at: ray.intersectObject(part.group, true)[0]?.distance }))
      .filter((one): one is { part: (typeof one)["part"]; at: number } => one.at !== undefined)
      .sort((a, b) => a.at - b.at)[0];
    this.told.choose(hit?.part.code ?? null);
  };

  /** Only for tests: how much is drawn, and whether it still draws. */
  get facts() {
    return {
      triangles: this.stage.renderer.info.render.triangles,
      at: new Vector3().copy(this.stage.camera.position),
    };
  }

  end() {
    this.controls.dispose();
    this.stage.canvas.removeEventListener("pointerdown", this.press);
    this.stage.canvas.removeEventListener("pointerup", this.release);
    this.drone.end();
    this.stage.end();
  }
}

import {
  BufferGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  Line,
  LineBasicMaterial,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
} from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { Leg } from "@/api/types";
import { type Colours, coloursAt } from "./colours";
import { DroneModel, type Pack } from "./drone";
import { farm } from "./farm";
import type { Shown } from "./inspect";
import { placeAt, pointsOf } from "./leg";
import { Stage } from "./stage";
import { nearer } from "./time";

const rad = MathUtils.DEG2RAD;
/** The shortest way from one direction to another, in radians. */
const turnBetween = (from: number, to: number) =>
  MathUtils.euclideanModulo(to - from + Math.PI, 2 * Math.PI) - Math.PI;

/** The drone over its field, seen by somebody who flies behind it. */
export class Field {
  private readonly stage: Stage;
  private readonly model: DroneModel;
  /** The drone with its direction, and inside it the model, which leans into its way. */
  private readonly craft = new Group();
  private readonly spot: Mesh;
  private readonly plumb: Line;
  private readonly way: Line2;
  private readonly tail: Line2;
  private readonly below: Line;
  private path: Leg[] = [];
  /** How many legs are drawn already, and the points of the way so far. */
  private drawn = 0;
  private flight = "";
  private points: number[] = [];

  private readonly at = new Vector3();
  private heading = 0;
  private lean = { x: 0, z: 0 };
  /** Where the camera looks from: behind the drone, and as far around it as somebody has turned it. */
  private look = { heading: 0, around: -0.5, up: 0.36, far: 6.4, high: 0 };
  /** The drone stands in the middle of the part that no words cover. */
  private free: { top: number; bottom: number } | null = null;
  private started = false;
  private drag: { x: number; y: number } | null = null;
  /** Somebody has looked around. The next order brings the camera back behind the drone. */
  private turned = false;

  constructor(
    canvas: HTMLCanvasElement,
    shown: Shown,
    private readonly clock: () => number,
  ) {
    this.stage = new Stage(canvas, { reach: 7, fov: 42, far: 260, step: this.step });
    const colours = coloursAt(canvas.parentElement!);
    const { scene } = this.stage;
    scene.fog = new Fog(colours.field, 34, 92);
    scene.add(farm(colours));
    this.model = new DroneModel(colours, shown);
    this.model.fill(shown.packs);
    this.model.group.position.y = DroneModel.standing;
    this.craft.add(this.model.group);
    scene.add(this.craft);

    [this.way, this.tail] = [this.line(colours), this.line(colours)];
    this.below = new Line(
      new BufferGeometry(),
      new LineBasicMaterial({ color: colours.sim, transparent: true, opacity: 0.4 }),
    );
    this.below.frustumCulled = false;
    this.plumb = new Line(
      new BufferGeometry().setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3)),
      new LineBasicMaterial({ color: colours.onField, transparent: true, opacity: 0.55 }),
    );
    this.spot = new Mesh(
      new RingGeometry(0.34, 0.4, 48).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: colours.onField, transparent: true, opacity: 0.8 }),
    );
    scene.add(this.way, this.tail, this.below, this.plumb, this.spot);

    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", this.press);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerup", this.release);
    canvas.addEventListener("pointercancel", this.release);
    this.stage.wake();
  }

  private line(colours: Colours) {
    const line = new Line2(
      new LineGeometry(),
      new LineMaterial({ color: colours.sim, linewidth: 3, transparent: true, opacity: 0.95, fog: true }),
    );
    line.frustumCulled = false;
    line.visible = false;
    return line;
  }

  /** The legs of the flight, as they are known now. */
  show(flight: string | null, path: Leg[]) {
    if (flight !== this.flight || path.length < this.drawn) {
      this.flight = flight ?? "";
      this.drawn = 0;
      this.points = [];
      this.way.visible = false;
      this.below.geometry.setFromPoints([]);
    }
    this.path = path;
    this.finish();
    this.stage.wake();
  }
  fill(packs: Pack[]) {
    this.model.fill(packs);
    this.stage.wake();
  }
  /** The words leave this part of the picture free, in CSS pixels from its top. */
  leave(top: number, bottom: number) {
    this.free = { top, bottom };
    this.stage.wake();
  }
  /** So far the picture has to move up for that, as a part of its height. */
  private get high() {
    return this.free ? 0.5 - (this.free.top + this.free.bottom) / 2 / this.stage.height : 0;
  }

  /** Draws the legs that are over. Only the last one still grows. */
  private finish() {
    const until = this.path.length - 1;
    if (this.drawn >= until) return;
    for (; this.drawn < until; this.drawn++) {
      const end = Date.parse(this.path[this.drawn + 1].since);
      for (const place of pointsOf(this.path[this.drawn], end).slice(this.points.length ? 1 : 0))
        this.points.push(place.east, place.height + DroneModel.standing, -place.north);
    }
    this.draw(this.way, this.points);
    const floor = this.points.map((value, i) => (i % 3 === 1 ? 0.03 : value));
    this.below.geometry.dispose();
    this.below.geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(floor, 3));
  }
  private draw(line: Line2, points: number[]) {
    line.visible = points.length > 3;
    if (!line.visible) return;
    line.geometry.dispose();
    line.geometry = new LineGeometry();
    line.geometry.setPositions(points);
  }

  private step = (seconds: number): boolean => {
    const leg = this.path.at(-1);
    const now = this.clock();
    const place = leg ? placeAt(leg, now) : { east: 0, north: 0, height: 0, heading: 0 };
    const flies = leg !== undefined && leg.doing !== "LANDED";
    const goal = new Vector3(place.east, place.height, -place.north);
    // The orders arrive in steps. An eye sees one movement when the drone follows them with a little inertia.
    const jump = !this.started || goal.distanceTo(this.at) > 6;
    const pace = jump ? 0 : 0.11;
    const ease = (value: number, aim: number, slow: number) =>
      jump || !slow ? aim : nearer(value, aim, seconds, slow);
    this.at.set(ease(this.at.x, goal.x, pace), ease(this.at.y, goal.y, pace), ease(this.at.z, goal.z, pace));
    const turned = turnBetween(this.heading, place.heading * rad);
    this.heading = ease(this.heading, this.heading + turned, pace);

    const { forward, sideways } = flies ? leg.motion : { forward: 0, sideways: 0 };
    this.lean.x = ease(this.lean.x, forward * -3 * rad, 0.16);
    this.lean.z = ease(this.lean.z, sideways * -3 * rad, 0.16);
    this.craft.position.copy(this.at);
    this.craft.rotation.set(0, -this.heading, 0);
    this.model.group.rotation.set(this.lean.x, 0, this.lean.z);
    this.model.spin = ease(this.model.spin, flies ? 1 : 0, 0.4);
    this.model.turn(seconds);

    this.plumb.position.set(this.at.x, 0.02, this.at.z);
    this.plumb.scale.y = Math.max(0.001, this.at.y);
    this.spot.position.set(this.at.x, 0.03, this.at.z);
    this.spot.visible = this.plumb.visible = this.at.y > 0.05;
    this.grow(leg, flies);
    // On the ground the way so far steps back, so everybody sees the drone.
    for (const line of [this.way, this.tail]) line.material.opacity = 0.35 + 0.6 * this.model.spin;
    this.follow(seconds, flies, leg?.doing === "STEERED", jump);
    this.started = true;
    const settled =
      Math.abs(this.look.far - (flies ? 8.6 : 6.4)) < 0.01 &&
      Math.abs(this.look.high - this.high) < 0.001 &&
      this.model.spin < 0.01 &&
      goal.distanceTo(this.at) < 0.001;
    return flies || !settled;
  };

  /** The end of the way goes to the drone as it is drawn, and not to where it is already. */
  private grow(leg: Leg | undefined, flies: boolean) {
    if (!leg || (!flies && this.tail.visible === false && this.drawn === 0)) return;
    const points = pointsOf(leg, this.clock())
      .slice(0, -1)
      .flatMap((p) => [p.east, p.height + DroneModel.standing, -p.north]);
    points.push(this.at.x, this.at.y + DroneModel.standing, this.at.z);
    this.draw(this.tail, points);
  }

  private follow(seconds: number, flies: boolean, steered: boolean, jump: boolean) {
    const { look, stage, at } = this;
    const slow = jump ? 0 : 0.38;
    look.heading = slow
      ? look.heading + turnBetween(look.heading, this.heading) * (1 - Math.exp(-seconds / slow))
      : this.heading;
    const ease = (value: number, aim: number, slow: number) =>
      jump ? aim : nearer(value, aim, seconds, slow);
    look.far = ease(look.far, flies ? 8.6 : 6.4, 0.7);
    if (steered && !this.drag) this.turned = false;
    if (!this.turned) look.around = ease(look.around, flies ? 0 : -0.5, 0.9);
    const { camera, width, height } = stage;
    look.high = ease(look.high, this.high, 0.4);
    const far = look.far * Math.max(1, 1.15 / camera.aspect);
    const from = look.heading + look.around;
    const middle = new Vector3(at.x, at.y + 0.45, at.z);
    camera.position.set(
      middle.x - Math.sin(from) * far * Math.cos(look.up),
      Math.max(0.35, middle.y + far * Math.sin(look.up)),
      middle.z + Math.cos(from) * far * Math.cos(look.up),
    );
    camera.lookAt(middle);
    camera.setViewOffset(width, height, 0, height * look.high, width, height);
    stage.shine(at);
  }

  private press = (event: PointerEvent) => {
    this.drag = { x: event.clientX, y: event.clientY };
    this.stage.canvas.setPointerCapture(event.pointerId);
  };
  private move = (event: PointerEvent) => {
    if (!this.drag) return;
    this.turned = true;
    this.look.around += (event.clientX - this.drag.x) * -0.006;
    this.look.up = MathUtils.clamp(this.look.up + (event.clientY - this.drag.y) * 0.004, 0.05, 1.45);
    this.drag = { x: event.clientX, y: event.clientY };
    this.stage.wake();
  };
  private release = () => {
    this.drag = null;
  };
  end() {
    const { canvas } = this.stage;
    canvas.removeEventListener("pointerdown", this.press);
    canvas.removeEventListener("pointermove", this.move);
    canvas.removeEventListener("pointerup", this.release);
    canvas.removeEventListener("pointercancel", this.release);
    this.model.end();
    this.stage.end();
  }
}

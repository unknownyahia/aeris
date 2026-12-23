import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Line,
  LineDashedMaterial,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  Path,
  Shape,
  SphereGeometry,
  Vector3,
} from "three";
import type { Colours } from "./colours";
import { around, inside, metres, middle, outline } from "./shape";

/** What lies in a place for a battery. `null`: nothing. `left: null`: nobody has tested it. */
export type Pack = { code: string; left: number | null; tone: "good" | "worn" | "weak" | "none" } | null;
/** A part that can be looked at. `lift` goes from 0 (in its place) to 1 (taken out, to look at it). */
export type Part = { code: string; group: Group; top: Vector3; rest: Vector3; high: number };

// The nose points to the north, away from whoever looks at the map: that is -z here. The drawing has its y downwards, so
// its points fit without turning anything round.
const at = (x: number, y: number): [number, number] => [(x - middle.x) * metres, (y - middle.y) * metres];

const deck = 0.1; // how high the upper side of the lower half is
const shell = 0.15; // how thick the upper half is

/** A drone in space, on the points of the drawing: as many arms as motors, and the batteries where they lie. */
export class DroneModel {
  readonly group = new Group();
  readonly parts: Part[] = [];
  private readonly rotors: { group: Group; blades: Mesh; disc: Mesh; ring: Line; way: number }[] = [];
  private readonly packs: {
    fill: Mesh;
    caliper: Group;
    length: number;
    dashed: Object3D;
    empty: Object3D;
  }[] = [];
  private readonly used: (BufferGeometry | Material)[] = [];
  /** How fast the propellers turn, from 0 to 1. */
  spin = 0;
  private angle = 0;

  constructor(
    private readonly colours: Colours,
    { motors, batteries }: { motors: string[]; batteries: string[] },
  ) {
    const white = this.keep(
      new MeshPhysicalMaterial({
        color: colours.shell,
        roughness: 0.46,
        clearcoat: 0.5,
        clearcoatRoughness: 0.35,
      }),
    );
    const frame = this.keep(
      new MeshStandardMaterial({ color: colours.frame, roughness: 0.5, metalness: 0.25 }),
    );
    const metal = this.keep(
      new MeshStandardMaterial({ color: colours.metal, roughness: 0.3, metalness: 0.85 }),
    );
    this.body(batteries, white, frame);
    this.arms(motors, white, frame, metal);
    this.skids(frame);
  }

  private keep<T extends BufferGeometry | Material>(thing: T): T {
    this.used.push(thing);
    return thing;
  }
  private mesh(geometry: BufferGeometry, material: Material, parent: Object3D = this.group): Mesh {
    const mesh = new Mesh(this.keep(geometry), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  private body(batteries: string[], white: Material, frame: Material) {
    const shape = () => {
      const hull = new Shape();
      outline(batteries.length).forEach(([x, y], i) => {
        const [px, py] = at(x, y);
        if (i) hull.lineTo(px, -py);
        else hull.moveTo(px, -py);
      });
      hull.closePath();
      return hull;
    };
    const flat = (hull: Shape, depth: number, bevel: number) => {
      const geometry = new ExtrudeGeometry(hull, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelOffset: -bevel,
        bevelSegments: 4,
      });
      // A shape stands upright. Here it lies on the ground, with its front upwards.
      return geometry.rotateX(-Math.PI / 2);
    };
    this.mesh(flat(shape(), 0.05, 0.02), frame).position.y = deck - 0.09;
    // The upper half has one opening, and the batteries stand in it side by side.
    const upper = shape();
    const { cell, at: placeOf, ...bay } = inside(batteries.length);
    const [left, ahead] = at(bay.left - 2.4, bay.top - 2.4);
    const [right, back] = at(bay.right + 2.4, bay.bottom + 2.4);
    if (batteries.length) {
      const hole = new Path();
      hole.moveTo(left, -ahead);
      hole.lineTo(left, -back);
      hole.lineTo(right, -back);
      hole.lineTo(right, -ahead);
      hole.closePath();
      upper.holes.push(hole);
    }
    const wide = cell.width * metres;
    const long = cell.height * metres;
    this.mesh(flat(upper, shell - 0.05, 0.025), white).position.y = deck + 0.025;
    // The floor of the places for batteries.
    const tray = this.mesh(flat(shape(), 0.06, 0.005), frame);
    tray.scale.set(0.95, 1, 0.95);
    tray.position.y = deck + 0.01;
    // The nose, so everybody sees where the front is.
    const front = at(middle.x, inside(batteries.length).top - 32)[1];
    const nose = new Shape();
    nose.moveTo(-0.075, 0);
    nose.lineTo(0, 0.1);
    nose.lineTo(0.075, 0);
    nose.closePath();
    const tip = this.mesh(flat(nose, 0.05, 0.008), white);
    tip.position.set(0, deck + 0.03, front + 0.004);
    // Under the nose hangs the camera, and on the tail lies the receiver that knows where the drone is.
    const eye = this.mesh(new SphereGeometry(0.052, 32, 20), frame);
    eye.position.set(0, deck - 0.075, front + 0.05);
    const lens = this.mesh(new CylinderGeometry(0.024, 0.028, 0.03, 28), white);
    lens.rotation.x = -Math.PI / 2.6;
    lens.position.set(0, deck - 0.09, front + 0.002);
    const tail = at(middle.x, inside(batteries.length).bottom + 14)[1];
    const receiver = this.mesh(new CylinderGeometry(0.042, 0.048, 0.022, 36), frame);
    receiver.position.set(0, deck + shell + 0.032, tail);

    batteries.forEach((code, i) => {
      const { x, y } = placeOf(i);
      const [px, py] = at(x + cell.width / 2, y + cell.height / 2);
      const empty = this.dashes(wide, long);
      empty.position.set(px, deck + shell + 0.027, py);
      this.group.add(empty);
      this.pack(code, new Vector3(px, deck + 0.012, py), wide, long, empty);
    });
  }

  /** A battery is a dark block with a window. The window is filled to what is left, and a caliper stands there. */
  private pack(code: string, place: Vector3, wide: number, long: number, empty: Object3D) {
    const group = new Group();
    group.position.copy(place);
    this.group.add(group);
    const high = shell + 0.03;
    const material = this.keep(
      new MeshStandardMaterial({ color: this.colours.frame, roughness: 0.42, metalness: 0.2 }),
    );
    const block = this.mesh(new BoxGeometry(wide, high, long), material, group);
    block.position.y = high / 2;
    const rim = 0.022;
    const window = { wide: wide - 2 * rim, long: long - 2 * rim };
    const fill = this.mesh(
      new BoxGeometry(window.wide, 0.012, 1),
      this.keep(new MeshStandardMaterial({ roughness: 0.5, emissiveIntensity: 0.35 })),
      group,
    );
    fill.castShadow = false;
    fill.position.y = high + 0.004;
    // The caliper: a bar over the window and two jaws that hold the battery.
    const amber = this.keep(
      new MeshStandardMaterial({
        color: this.colours.mark,
        emissive: this.colours.mark,
        emissiveIntensity: 0.35,
        roughness: 0.45,
      }),
    );
    const caliper = new Group();
    const bar = this.mesh(new BoxGeometry(wide + 0.075, 0.016, 0.02), amber, caliper);
    bar.position.y = high + 0.018;
    for (const side of [-1, 1]) {
      const jaw = this.mesh(new BoxGeometry(0.02, 0.085, 0.05), amber, caliper);
      jaw.position.set(side * (wide / 2 + 0.0275), high - 0.016, 0);
    }
    group.add(caliper);
    const dashed = this.dashes(window.wide, window.long);
    dashed.position.y = high + 0.004;
    group.add(dashed);
    this.packs.push({ fill, caliper, length: window.long, dashed, empty });
    this.parts.push({
      code,
      group,
      top: new Vector3(0, high + 0.03, 0),
      rest: place.clone(),
      high: 0.42,
    });
  }

  /** A dashed frame, as on the drawing: nothing is known here, or nothing is here. */
  private dashes(wide: number, long: number) {
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ].map(([a, b]) => new Vector3((a * wide) / 2, 0, (b * long) / 2));
    const line = new Line(
      this.keep(new BufferGeometry().setFromPoints(corners)),
      this.keep(new LineDashedMaterial({ color: this.colours.onField, dashSize: 0.03, gapSize: 0.025 })),
    );
    return line.computeLineDistances();
  }

  /** Shows what lies in the places for batteries, and how much each one still holds. */
  fill(batteries: Pack[]) {
    batteries.forEach((pack, i) => {
      const own = this.packs[i];
      if (!own) return;
      const known = pack?.left ?? null;
      const part = this.parts[i];
      part.group.visible = pack !== null;
      own.empty.visible = pack === null;
      own.fill.visible = known !== null && known > 0;
      own.caliper.visible = known !== null;
      own.dashed.visible = known === null;
      part.top.z = 0;
      if (known === null) return;
      const colour = this.colours[pack!.tone];
      const material = own.fill.material as MeshStandardMaterial;
      material.color.copy(colour);
      material.emissive.copy(colour);
      const share = MathUtils.clamp(known / 100, 0, 1);
      own.fill.scale.z = Math.max(0.001, share * own.length);
      // It fills from the tail to the nose, like the drawing from the bottom to the top.
      own.fill.position.z = (own.length * (1 - share)) / 2;
      own.caliper.position.z = own.length / 2 - share * own.length;
      part.top.z = own.caliper.position.z;
    });
  }

  private arms(motors: string[], white: Material, frame: Material, metal: Material) {
    const { reach, spots } = around(motors.length || 4);
    const scale = reach / 92;
    const carbon = this.keep(
      new MeshStandardMaterial({ color: this.colours.arm, roughness: 0.55, metalness: 0.15 }),
    );
    const blade = this.keep(this.propeller(scale));
    const glass = this.keep(
      new MeshBasicMaterial({
        color: this.colours.blade,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const plastic = this.keep(
      new MeshStandardMaterial({
        color: this.colours.blade,
        roughness: 0.4,
        metalness: 0.1,
        transparent: true,
      }),
    );
    const dashes = this.keep(
      new LineDashedMaterial({
        color: this.colours.line,
        dashSize: 0.02,
        gapSize: 0.035,
        transparent: true,
        opacity: 0.9,
      }),
    );
    spots.forEach(([x, y], i) => {
      const [px, pz] = at(x, y);
      const out = new Vector3(px, 0, pz);
      const end = new Vector3(px, deck + 0.05, pz);
      const start = out
        .clone()
        .normalize()
        .multiplyScalar(0.2)
        .setY(deck + 0.02);
      const way = end.clone().sub(start);
      const arm = this.mesh(new CylinderGeometry(0.034 * scale + 0.004, 0.05, way.length(), 20), carbon);
      arm.position.copy(start).addScaledVector(way, 0.5);
      arm.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize());
      // The joint where the arm folds.
      const joint = this.mesh(new CylinderGeometry(0.058, 0.058, 0.075, 28), white);
      joint.quaternion.copy(arm.quaternion);
      joint.position.copy(start).addScaledVector(way, 0.3 / way.length());

      const group = new Group();
      group.position.set(px, deck + 0.05, pz);
      this.group.add(group);
      const r = 0.105 * scale;
      this.mesh(new CylinderGeometry(r * 0.92, r, 0.05, 40), frame, group).position.y = -0.005;
      this.mesh(new CylinderGeometry(r, r, 0.05, 48), metal, group).position.y = 0.05;
      this.mesh(new CylinderGeometry(r * 0.94, r, 0.022, 48), white, group).position.y = 0.086;
      this.mesh(new CylinderGeometry(r * 0.32, r * 0.32, 0.04, 24), frame, group).position.y = 0.106;

      const rotor = new Group();
      rotor.position.y = 0.118;
      const blades = this.mesh(blade, plastic, rotor);
      const way2 = i % 2 ? -1 : 1;
      blades.scale.z = way2;
      const disc = new Mesh(this.keep(new CircleGeometry(reach * metres, 64)), glass);
      disc.rotation.x = -Math.PI / 2;
      disc.renderOrder = 2;
      group.add(rotor, disc);
      disc.position.y = 0.12;
      const ring = new Line(
        this.keep(
          new BufferGeometry().setFromPoints(
            Array.from({ length: 97 }, (_, n) => {
              const a = (n / 96) * Math.PI * 2;
              return new Vector3(Math.cos(a) * reach * metres, 0.118, Math.sin(a) * reach * metres);
            }),
          ),
        ),
        dashes,
      );
      ring.computeLineDistances();
      group.add(ring);
      this.rotors.push({ group: rotor, blades, disc, ring, way: way2 });
      if (motors.length)
        this.parts.push({
          code: motors[i],
          group,
          top: new Vector3(0, 0.16, 0),
          rest: group.position.clone(),
          high: 0.28,
        });
    });
    if (!motors.length) for (const { group } of this.rotors) group.visible = false;
  }

  /** Two blades, thick at the hub and thin at the tips, and turned a little against the air. */
  private propeller(scale: number): BufferGeometry {
    const s = metres * scale;
    const shape = new Shape();
    const p = (x: number, y: number): [number, number] => [x * s, -y * s];
    shape.moveTo(...p(-88, -10));
    shape.quadraticCurveTo(...p(-40, -20), ...p(0, 0));
    shape.quadraticCurveTo(...p(40, 20), ...p(88, 10));
    shape.quadraticCurveTo(...p(40, 2), ...p(0, 0));
    shape.quadraticCurveTo(...p(-40, -2), ...p(-88, -10));
    const geometry = new ExtrudeGeometry(shape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
      curveSegments: 20,
    }).rotateX(-Math.PI / 2);
    const points = geometry.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const [x, y, z] = [points.getX(i), points.getY(i), points.getZ(i)];
      const out = Math.abs(x) / (88 * s);
      points.setY(i, y + out * 0.012 + (x > 0 ? 1 : -1) * z * 0.35 * out);
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  private skids(frame: Material) {
    const ground = -0.2;
    for (const side of [-1, 1]) {
      const rail = this.mesh(new CylinderGeometry(0.014, 0.014, 0.86, 14), frame);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(side * 0.34, ground, 0);
      for (const z of [-0.2, 0.2]) {
        const from = new Vector3(side * 0.2, deck - 0.06, z * 0.8);
        const to = new Vector3(side * 0.34, ground, z);
        const way = to.clone().sub(from);
        const leg = this.mesh(new CylinderGeometry(0.012, 0.015, way.length(), 12), frame);
        leg.position.copy(from).addScaledVector(way, 0.5);
        leg.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way.normalize());
      }
    }
  }
  /** How high the middle of the drone is above the ground when it stands there. */
  static readonly standing = 0.214;

  /** Turns the propellers on. Fast ones are a pale disc, as an eye sees them. */
  turn(seconds: number) {
    this.angle += seconds * (4 + this.spin * 46) * (this.spin > 0.002 ? 1 : 0);
    const fast = MathUtils.smoothstep(this.spin, 0.35, 0.95);
    for (const { group, blades, disc, ring, way } of this.rotors) {
      ring.visible = fast < 0.5;
      group.rotation.y = -way * this.angle;
      (blades.material as MeshStandardMaterial).opacity = 1 - 0.72 * fast;
      (disc.material as MeshBasicMaterial).opacity = 0.2 * fast;
    }
  }

  end() {
    for (const thing of this.used) thing.dispose();
  }
}

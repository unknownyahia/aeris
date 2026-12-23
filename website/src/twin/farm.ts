import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  type Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Colours } from "./colours";
import { edge } from "./leg";

type Spot = { x: number; z: number; size?: number; turn?: number };

/** Numbers that look like chance and are the same every time, so the farm looks the same for everybody. */
function chance(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * The land under the drone: a farm from which only the plan is left. In the middle lies the pad, a mark as surveyors use
 * it, with rings every five metres. Around it stand rows of plants, and posts where the simulation ends.
 */
export function farm(colours: Colours): Group {
  const land = new Group();
  const solid = (color: Color, roughness = 0.95) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0, vertexColors: false });

  const beyond = colours.field.clone().lerp(colours.ground, 0.45);
  const wide = new Mesh(new PlaneGeometry(320, 320), new MeshBasicMaterial({ color: beyond }));
  wide.rotation.x = -Math.PI / 2;
  wide.position.y = -0.06;
  const field = new Mesh(new PlaneGeometry(2 * edge + 4, 2 * edge + 4), solid(colours.ground));
  field.rotation.x = -Math.PI / 2;
  field.position.y = -0.02;
  field.receiveShadow = true;
  land.add(wide, field);

  land.add(...rings(colours), ...pad(colours));
  const random = chance(7);
  const plants = (spots: Spot[], color: Color) => {
    const plant = darkBelow(new IcosahedronGeometry(0.46, 1).scale(1, 0.72, 1).translate(0, 0.2, 0));
    const material = new MeshStandardMaterial({ color, roughness: 1, flatShading: true, vertexColors: true });
    land.add(many(plant, material, spots));
  };
  // West of the pad the rows go to the north, and east of it across.
  const west: Spot[] = [];
  for (let x = -23; x <= -8; x += 1.9)
    for (let z = -23.4; z <= 23.4; z += 0.95)
      west.push({ x, z: z + random() * 0.2, size: 0.8 + random() * 0.45, turn: random() * 6 });
  plants(west, colours.crop);
  const east: Spot[] = [];
  for (let z = -23; z <= 23; z += 2.2)
    if (Math.abs(z) > 3)
      for (let x = 8.6; x <= 23.4; x += 1.05)
        east.push({ x: x + random() * 0.2, z, size: 0.62 + random() * 0.4, turn: random() * 6 });
  plants(east, colours.crop2);

  land.add(...posts(colours), ...palms(colours, random), shed(colours));
  return land;
}

/** The same thing in many places. Each one costs next to nothing. */
function many(thing: BufferGeometry, material: MeshStandardMaterial, spots: Spot[]) {
  const all = new InstancedMesh(thing, material, spots.length);
  const up = new Vector3(0, 1, 0);
  spots.forEach(({ x, z, size = 1, turn = 0 }, i) =>
    all.setMatrixAt(
      i,
      new Matrix4().compose(
        new Vector3(x, 0, z),
        new Quaternion().setFromAxisAngle(up, turn),
        new Vector3(size, size, size),
      ),
    ),
  );
  all.receiveShadow = true;
  return all;
}

/** Plants are darker near the ground. So they stand on it, also without a shadow of their own. */
function darkBelow(thing: BufferGeometry): BufferGeometry {
  thing.computeBoundingBox();
  const { min, max } = thing.boundingBox!;
  const at = thing.attributes.position;
  const shade = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++)
    shade.fill(0.42 + (0.58 * (at.getY(i) - min.y)) / (max.y - min.y), i * 3, i * 3 + 3);
  return thing.setAttribute("color", new BufferAttribute(shade, 3));
}

function rings(colours: Colours) {
  const points: number[] = [];
  for (const r of [5, 10, 15, 20]) {
    const dashes = r * 12;
    for (let i = 0; i < dashes; i++)
      for (const a of [i, i + 0.45])
        points.push(
          Math.sin((a / dashes) * 2 * Math.PI) * r,
          0.01,
          -Math.cos((a / dashes) * 2 * Math.PI) * r,
        );
  }
  const lines = new LineSegments(
    new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)),
    new LineBasicMaterial({ color: colours.onField2, transparent: true, opacity: 0.32 }),
  );
  const end = [
    [-edge, -edge],
    [edge, -edge],
    [edge, edge],
    [-edge, edge],
  ];
  const border = new LineSegments(
    new BufferGeometry().setAttribute(
      "position",
      new Float32BufferAttribute(
        end.flatMap(([x, z], i) => [x, 0.02, z, end[(i + 1) % 4][0], 0.02, end[(i + 1) % 4][1]]),
        3,
      ),
    ),
    new LineBasicMaterial({ color: colours.onField2 }),
  );
  return [lines, border];
}

/** The mark that surveyors lay on the ground, so a camera in the air finds the point: four quarters in a ring. */
function pad(colours: Colours) {
  const flat = (thing: BufferGeometry, color: Color, height: number) => {
    const mesh = new Mesh(
      thing.rotateX(-Math.PI / 2),
      new MeshStandardMaterial({ color, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    mesh.position.y = height;
    mesh.receiveShadow = true;
    return mesh;
  };
  const quarters = [0, 1, 2, 3].map((i) =>
    flat(
      new CircleGeometry(1.75, 24, (i * Math.PI) / 2, Math.PI / 2),
      i % 2 ? colours.shell : colours.frame,
      0.004,
    ),
  );
  const north = new CylinderGeometry(0, 0.24, 0.01, 3).scale(1, 1, 1.35).rotateX(-Math.PI / 2);
  const mark = flat(north, colours.onField, 0.012);
  mark.position.z = -2.62;
  return [
    ...quarters,
    flat(new RingGeometry(1.75, 1.86, 64), colours.shell, 0.006),
    flat(new RingGeometry(2.16, 2.2, 64), colours.onField2, 0.006),
    mark,
  ];
}

function posts(colours: Colours) {
  const spots: Spot[] = [];
  for (let at = -edge; at < edge; at += 5)
    spots.push({ x: at, z: -edge }, { x: edge, z: at }, { x: -at, z: edge }, { x: -edge, z: -at });
  const post = new CylinderGeometry(0.045, 0.06, 1.1, 8).translate(0, 0.55, 0);
  const cap = new CylinderGeometry(0.085, 0.085, 0.16, 12).translate(0, 1.16, 0);
  return [
    many(post, new MeshStandardMaterial({ color: colours.line, roughness: 0.8 }), spots),
    many(cap, new MeshStandardMaterial({ color: colours.shell, roughness: 0.5 }), spots),
  ];
}

/** A leaf of a palm: it goes up, bends over and hangs down. `rise` says how steep it begins. */
function leaf(rise: number): BufferGeometry {
  const points: number[] = [];
  const corners: number[] = [];
  const parts = 5;
  for (let i = 0; i <= parts; i++) {
    const far = i / parts;
    const out = 1.9 * Math.sin(far * 1.45);
    const high = rise * Math.sin(far * 2.4) - 1.25 * far ** 2.4;
    const half = 0.24 * Math.sin(Math.PI * (0.12 + 0.86 * far));
    points.push(-half, high - half * 0.55, out, 0, high, out, half, high - half * 0.55, out);
    if (i < parts)
      for (const side of [0, 1]) {
        const at = i * 3 + side;
        corners.push(at, at + 1, at + 3, at + 1, at + 4, at + 3);
      }
  }
  const strip = new BufferGeometry();
  strip.setAttribute("position", new Float32BufferAttribute(points, 3));
  strip.setIndex(corners);
  return strip;
}

/** Palms along the fields, as they break the wind on a farm in the desert. */
function palms(colours: Colours, random: () => number) {
  const spots: Spot[] = [];
  const one = (x: number, z: number) =>
    spots.push({
      x: x + random() * 1.4,
      z: z + random() * 1.4,
      size: 0.85 + random() * 0.4,
      turn: random() * 6,
    });
  for (let x = -38; x <= 38; x += 6) one(x, -37);
  for (let z = -31; z <= 38; z += 6) one(38, z);
  for (let z = 8; z <= 38; z += 6) one(-37, z);
  const trunk = new CylinderGeometry(0.1, 0.17, 4.1, 7).translate(0, 2.05, 0);
  const leaves = Array.from({ length: 11 }, (_, i) =>
    leaf(i % 2 ? 0.75 : 0.35)
      .rotateY((i / 11) * Math.PI * 2)
      .translate(0, 4.1, 0),
  );
  const crown = mergeGeometries(leaves);
  crown.computeVertexNormals();
  return [
    many(trunk, new MeshStandardMaterial({ color: colours.line, roughness: 1 }), spots),
    many(
      crown,
      new MeshStandardMaterial({ color: colours.tree, roughness: 0.9, flatShading: true, side: DoubleSide }),
      spots,
    ),
  ];
}

/** Where the drones stand at night. It shows from far away where home is. */
function shed(colours: Colours) {
  const group = new Group();
  const part = (thing: BufferGeometry, color: Color) => {
    const mesh = new Mesh(thing, new MeshStandardMaterial({ color, roughness: 0.85, flatShading: true }));
    group.add(mesh);
    return mesh;
  };
  part(new BoxGeometry(5, 2.6, 8).translate(0, 1.3, 0), colours.wall);
  part(
    new CylinderGeometry(2.62, 2.62, 8.3, 3, 1)
      .rotateX(Math.PI / 2)
      .rotateZ(Math.PI)
      .scale(1.12, 0.52, 1)
      .translate(0, 3.25, 0),
    colours.frame,
  );
  part(new BoxGeometry(0.06, 2, 3.4).translate(2.52, 1, 0), colours.frame);
  for (const z of [-3, 3]) part(new BoxGeometry(0.06, 0.7, 0.9).translate(2.52, 1.6, z), colours.onField2);
  part(new CylinderGeometry(1.15, 1.15, 2.4, 20).translate(0.6, 1.2, 6.6), colours.wall);
  part(new CylinderGeometry(0.2, 1.22, 0.4, 20).translate(0.6, 2.6, 6.6), colours.frame);
  group.position.set(-30, 0, -5);
  return group;
}

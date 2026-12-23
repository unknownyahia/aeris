import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { stepTo } from "./time";

/** Whoever has asked the computer for less movement gets none that nobody asked for. */
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Options = {
  /** How far the light has to reach around its target, in metres. */
  reach: number;
  fov: number;
  far: number;
  /** One step in time, in seconds. Gives back whether something still moves. */
  step: (seconds: number) => boolean;
  /** After each picture, for the words that stand over it. */
  drawn?: () => void;
};

/**
 * A place for things in space: light, a camera and a floor that takes the shadows. The colour behind it is that of the
 * page. It draws only while something moves and somebody can see it, so an open page costs no battery of its own.
 */
export class Stage {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly sun = new DirectionalLight(0xffffff, 2.6);
  private readonly watch: { disconnect(): void }[] = [];
  private frame = 0;
  private last: number | null = null;
  private seen = true;
  private slow = 0;
  private tired = false;
  width = 1;
  height = 1;

  /** Throws when this browser has no WebGL. */
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly options: Options,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.camera = new PerspectiveCamera(options.fov, 1, 0.1, options.far);

    const room = new PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    room.dispose();
    this.scene.add(new HemisphereLight(0xffffff, 0x0b4450, 0.75));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.012;
    const eye = this.sun.shadow.camera;
    [eye.left, eye.right, eye.top, eye.bottom] = [-1, 1, 1, -1].map((side) => side * options.reach);
    this.scene.add(this.sun, this.sun.target);
    this.shine(new Vector3());

    const size = new ResizeObserver(() => this.fit());
    size.observe(canvas.parentElement ?? canvas);
    const sight = new IntersectionObserver(([entry]) => {
      this.seen = entry.isIntersecting;
      this.wake();
    });
    sight.observe(canvas);
    document.addEventListener("visibilitychange", this.wake);
    this.watch.push(size, sight);
    this.fit();
  }

  /** The sun stands over a point, a little behind the left shoulder of whoever looks north. */
  shine(over: Vector3) {
    this.sun.target.position.copy(over);
    this.sun.position.copy(over).add(new Vector3(-0.42, 1, 0.34).multiplyScalar(this.options.reach * 2.2));
    this.sun.shadow.camera.far = this.options.reach * 6;
  }

  /** A floor that shows nothing but shadows. */
  floor(height: number, size: number): Mesh {
    const floor = new Mesh(new PlaneGeometry(size, size), new ShadowMaterial({ opacity: 0.34 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = height;
    floor.receiveShadow = true;
    this.scene.add(floor);
    return floor;
  }

  private fit() {
    const { clientWidth, clientHeight } = this.canvas.parentElement ?? this.canvas;
    if (!clientWidth || !clientHeight) return;
    [this.width, this.height] = [clientWidth, clientHeight];
    this.renderer.setPixelRatio(this.tired ? 1 : Math.min(devicePixelRatio, 2));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.wake();
  }

  /** Something has changed: draw until nothing moves any more. */
  wake = () => {
    if (!this.frame && this.seen && document.visibilityState === "visible")
      this.frame = requestAnimationFrame(this.next);
  };
  private next = (time: number) => {
    this.frame = 0;
    const seconds = stepTo(time, this.last);
    this.ease(seconds);
    const moves = this.options.step(seconds);
    this.renderer.render(this.scene, this.camera);
    this.options.drawn?.();
    this.last = moves ? time : null;
    if (moves) this.wake();
  };

  /** A computer that cannot follow gets fewer points to draw. */
  private ease(seconds: number) {
    if (this.tired) return;
    this.slow = seconds > 0.045 ? this.slow + 1 : 0;
    this.tired = this.slow >= 12;
    if (!this.tired) return;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.width, this.height, false);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.sun.shadow.mapSize.set(1024, 1024);
  }

  /** Where a point in space lies in the picture, in CSS pixels. `null` when it is behind the camera. */
  onScreen(point: Vector3): { x: number; y: number } | null {
    const p = point.clone().project(this.camera);
    if (p.z > 1) return null;
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  end() {
    cancelAnimationFrame(this.frame);
    this.frame = -1;
    for (const one of this.watch) one.disconnect();
    document.removeEventListener("visibilitychange", this.wake);
    this.scene.environment?.dispose();
    this.scene.traverse((thing) => {
      const { geometry, material } = thing as Partial<Mesh>;
      geometry?.dispose();
      for (const one of [material ?? []].flat()) one.dispose();
    });
    this.renderer.dispose();
    // A browser keeps only a few of these, and it takes its time to notice that nobody needs one any more.
    this.renderer.forceContextLoss();
  }
}

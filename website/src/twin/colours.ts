import { Color, SRGBColorSpace } from "three";

const names = {
  field: "--field",
  raised: "--field-raised",
  line: "--field-line",
  onField: "--on-field",
  onField2: "--on-field-2",
  mark: "--mark-on-field",
  good: "--good-fill",
  worn: "--worn-fill",
  weak: "--weak-fill",
  none: "--none-fill",
  shell: "--twin-shell",
  frame: "--twin-frame",
  metal: "--twin-metal",
  blade: "--twin-blade",
  arm: "--twin-arm",
  sim: "--sim-on-field",
  ground: "--twin-ground",
  crop: "--twin-crop",
  crop2: "--twin-crop-2",
  tree: "--twin-tree",
  wall: "--twin-wall",
} as const;
export type Colours = Record<keyof typeof names, Color>;

/** The colours of tokens.css, as they are at this place of the page: also those with one value for day and one for night. */
export function coloursAt(place: HTMLElement): Colours {
  const probe = document.createElement("span");
  place.append(probe);
  try {
    return Object.fromEntries(
      Object.entries(names).map(([name, token]) => {
        probe.style.color = `var(${token})`;
        const [r, g, b] = (getComputedStyle(probe).color.match(/[\d.]+/g) ?? ["0", "0", "0"]).map(Number);
        return [name, new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace)];
      }),
    ) as Colours;
  } finally {
    probe.remove();
  }
}

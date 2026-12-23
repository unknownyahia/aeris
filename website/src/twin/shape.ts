// The shape of a drone, seen from above, in the points of the drawing (screens/DroneDrawing.tsx). The model in space is
// built on the same points, so the one turns into the other without a jump.

export const sheet = { width: 600, height: 500 };
export const middle = { x: 300, y: 250 };
/** Metres for one point of the drawing. Such a drone is about 2.7 metres wide. */
export const metres = 1 / 200;

/** Where the motors sit, and how far their propellers reach without touching each other. */
export function around(count: number): { reach: number; spots: [number, number][] } {
  const square = count === 4;
  for (let reach = 92; ; reach -= 2) {
    const [wide, tall] = square ? [254.6, 205] : [294 - reach, 244 - reach];
    const spots = Array.from({ length: count }, (_, i): [number, number] => {
      const angle = ((square ? 225 : 270) + (i * 360) / count) * (Math.PI / 180);
      return [Math.round(middle.x + wide * Math.cos(angle)), Math.round(middle.y + tall * Math.sin(angle))];
    });
    const room = spots.map(([x, y], i) => {
      const [nextX, nextY] = spots[(i + 1) % count];
      return Math.hypot(nextX - x, nextY - y);
    });
    if (count < 2 || Math.min(...room) >= 2.08 * reach) return { reach, spots };
  }
}

/** Where the batteries lie: up to four side by side, and more in two rows. */
export function inside(count: number) {
  const rows = count > 4 ? 2 : 1;
  const across = Math.ceil(count / rows);
  const cell = { width: [76, 62, 50, 42][across - 1], height: rows === 1 ? 140 : 84 };
  const gap = 8;
  const width = across * cell.width + (across - 1) * gap;
  const height = rows * cell.height + (rows - 1) * gap;
  const left = middle.x - width / 2;
  const top = middle.y - height / 2;
  return {
    cell,
    ...{ left, top, right: left + width, bottom: top + height },
    at: (i: number) => ({
      x: left + (i % across) * (cell.width + gap),
      y: top + Math.floor(i / across) * (cell.height + gap),
    }),
  };
}

/** The outline of the body around the batteries, clockwise from the nose on the left. */
export function outline(count: number): [number, number][] {
  const { left, right, top, bottom } = inside(count);
  return [
    [left, top - 32],
    [right, top - 32],
    [right + 22, top + 2],
    [right + 22, bottom - 2],
    [right, bottom + 32],
    [left, bottom + 32],
    [left - 22, bottom - 2],
    [left - 22, top + 2],
  ];
}
/** One propeller with two blades. */
export const blades = "M-88 -10Q-40 -20 0 0Q40 20 88 10Q40 2 0 0Q-40 -2 -88 -10Z";

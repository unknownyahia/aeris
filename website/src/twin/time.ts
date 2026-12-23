/**
 * How much time a new picture shows, in seconds. `last` is the time of the one before, in milliseconds, and empty when
 * nothing has moved until now. A slow computer makes larger steps and is finished at the same moment. Only after a real
 * pause, when the page was away, does everything go on where it stopped.
 */
export const stepTo = (time: number, last: number | null) =>
  last === null ? 1 / 60 : Math.min((time - last) / 1000, 0.25);

/** Comes closer to a goal, always the same way however many pictures a second there are. `pace` in seconds. */
export const nearer = (value: number, goal: number, seconds: number, pace: number) =>
  goal + (value - goal) * Math.exp(-seconds / pace);

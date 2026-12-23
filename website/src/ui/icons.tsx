const paths = {
  queue: "M4 6h10M4 12h7M4 18h5M14 16.5l2.5 2.5L21 13.5",
  drone:
    "M9 9l6 6M15 9l-6 6M9 9h6v6H9zM5 5a2.5 2.5 0 1 0 .01 0M19 5a2.5 2.5 0 1 0 .01 0M5 19a2.5 2.5 0 1 0 .01 0M19 19a2.5 2.5 0 1 0 .01 0M6.8 6.8L9 9M17.2 6.8L15 9M6.8 17.2L9 15M17.2 17.2L15 15",
  battery: "M7 6h10v14H7zM10 3.5h4V6h-4zM7 13h10",
  report: "M5 20V10M12 20V4M19 20v-7",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4",
  scan: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10",
  plus: "M12 5v14M5 12h14",
  share: "M8 12h11M15 8l4 4-4 4M12 5H5v14h7",
  print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 7v5l3.5 2M12 4a8 8 0 1 0 .01 0",
  seal: "M12 3.5l7 2.6v5.6c0 4.2-2.9 7.3-7 8.8-4.1-1.5-7-4.6-7-8.8V6.1zM8.8 12l2.3 2.3 4.2-4.6",
  alert: "M12 8v5M12 16.4v.1M12 3.8l9 16H3z",
  ask: "M9.2 9.2a2.9 2.9 0 1 1 4.2 2.6c-.9.5-1.4 1-1.4 2.1M12 17v.1M12 3.5a8.5 8.5 0 1 0 .01 0",
  upload: "M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14",
  swap: "M5 9h13M14.5 5.5L18 9l-3.5 3.5M19 15H6M9.5 11.5L6 15l3.5 3.5",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 10a3.5 3.5 0 1 0 .01 0",
  search: "M10.5 5a5.5 5.5 0 1 0 .01 0M14.7 14.7L20 20",
  file: "M7 3.5h7l4 4v13H7zM14 3.5v4h4",
  next: "M9 5.5l6.5 6.5L9 18.5",
  back: "M15 5.5L8.5 12l6.5 6.5",
  down: "M5.5 9l6.5 6.5L18.5 9",
  person: "M12 4a4 4 0 1 0 .01 0M4.5 20c.8-3.8 3.7-5.5 7.5-5.5s6.7 1.7 7.5 5.5",
  light: "M13 3L6 13.5h5L10 21l7.5-10.5H12z",
  bench: "M4 5h16v9H4zM7 14v5M17 14v5M8 11l2.5-3 2.5 2 3-3.5",
  close: "M6 6l12 12M18 6L6 18",
  signal: "M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.3a3 3 0 0 1 4 0M12 19.2v.1",
  edit: "M5 19l1-4L16.5 4.5l3 3L9 18z",
  leave: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9.5",
  lock: "M6.5 11h11v9h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  more: "M5 12v.1M12 12v.1M19 12v.1",
  language:
    "M12 3.5a8.5 8.5 0 1 0 .01 0M3.7 12h16.6M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5s1.2-6.1 3.8-8.5",
};
export type IconName = keyof typeof paths;
/** Arrows point the other way in Arabic. */
const turning: IconName[] = ["next", "back", "share", "leave"];

/** Always decoration. The words next to it say what it means. */
export function Icon({ name, size = 20, weight = 1.8 }: { name: IconName; size?: number; weight?: number }) {
  return (
    <svg
      aria-hidden="true"
      className={turning.includes(name) ? "a-icon a-icon-turning" : "a-icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

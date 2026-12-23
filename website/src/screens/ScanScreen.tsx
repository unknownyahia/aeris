import type { ReactNode } from "react";
import { text } from "@/text";
import { ButtonLink, Icon } from "@/ui";
import { Link } from "@/ui/link";

const t = text.scan;
export type ScanState = "starting" | "looking" | "found" | keyof typeof t.says;
export type ScanData = {
  /** "out" and "in" are for a swap. */
  title: string;
  state: ScanState;
  /** The code of the battery, as soon as it is known. */
  code?: string;
  /** The video of the camera. */
  children?: ReactNode;
  closeHref: string;
  typeHref: string;
  /** One more way on, for example to what the maker says about a battery of somebody else. */
  other?: { label: string; href: string };
  light?: { on: boolean; turn: () => void };
};
/** The camera with a frame, and one sheet that says what it sees. The phone holds the camera, the sheet the way on. */
export function ScanScreen({ title, state, code, children, closeHref, typeHref, other, light }: ScanData) {
  const [says, about] =
    state === "found"
      ? [t.found(code ?? ""), null]
      : state === "looking"
        ? [title, t.looking]
        : state === "starting"
          ? [title, t.starting]
          : t.says[state];
  return (
    <main className="a-phone s-scan" id="content">
      <div className="s-camera">
        {children}
        <div className="s-scan-top">
          <Link href={closeHref} aria-label={text.frame.close}>
            <Icon name="close" size={24} weight={2.2} />
          </Link>
          {light && (
            <button
              type="button"
              aria-label={light.on ? t.dark : t.light}
              aria-pressed={light.on}
              onClick={light.turn}
            >
              <Icon name="light" size={23} />
            </button>
          )}
        </div>
        <div className={state === "found" ? "s-aim s-aim-found" : "s-aim"} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="a-phone-sheet">
        <div role="status">
          <h1 className="a-subtitle">{says}</h1>
          {about && <p className="a-lead">{about}</p>}
        </div>
        <div className="s-scan-ways">
          {other && (
            <ButtonLink kind="main" large wide href={other.href}>
              {other.label}
            </ButtonLink>
          )}
          <ButtonLink large wide href={typeHref}>
            {t.type}
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}

import type { ReactNode } from "react";
import { text } from "@/text";
import { Icon, type IconName } from "./icons";

const signs: Record<"good" | "worn" | "weak", IconName> = { good: "check", worn: "clock", weak: "alert" };

/** Tells what happened. Bad news is read out at once, good news when there is a pause. */
export function Message({
  tone,
  title,
  children,
  action,
}: {
  tone: "good" | "worn" | "weak";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={`a-message a-${tone}`} role={tone === "weak" ? "alert" : "status"}>
      <Icon name={signs[tone]} size={22} weight={2.2} />
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
        {action}
      </div>
    </div>
  );
}

/* Every list has four states: loading, empty, failed and filled. */

/** A heading below the title of its panel. Without such a title it is level 2. */
type Level = { level?: 2 | 3 };
function Title({ level = 3, children }: Level & { children: ReactNode }) {
  const Heading = level === 2 ? "h2" : "h3";
  return <Heading className="a-heading">{children}</Heading>;
}

/** Appears after half a second, so a fast page never flickers. */
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status">
      <span className="a-only-read">{text.states.loading}</span>
      <div className="a-bones" aria-hidden="true">
        {Array.from({ length: rows * 2 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </div>
  );
}
/** Nothing here yet: say so, and say what to do next. */
export function Empty({
  title,
  children,
  actions,
  level,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
} & Level) {
  return (
    <div className="a-empty">
      <Title level={level}>{title}</Title>
      {children && <p className="a-lead">{children}</p>}
      {actions && <div className="a-actions">{actions}</div>}
    </div>
  );
}
/** `number` is the requestId of the answer, so support can find it. */
export function Failed({
  title,
  children,
  number,
  retry,
}: {
  title?: string;
  children?: ReactNode;
  number?: string;
  retry?: ReactNode;
}) {
  return (
    <div className="a-empty" role="alert">
      <Title>{title ?? text.states.failed}</Title>
      <p className="a-lead">
        {children ?? text.states.failedWhy} {number && <span className="a-code">{number}</span>}
      </p>
      {retry && <div className="a-actions">{retry}</div>}
    </div>
  );
}
export function Done({ title, children, level }: { title: string; children?: ReactNode } & Level) {
  return (
    <div className="a-empty">
      <span className="a-done">
        <Icon name="check" size={44} weight={2.2} />
      </span>
      <Title level={level}>{title}</Title>
      {children && <p className="a-lead">{children}</p>}
    </div>
  );
}

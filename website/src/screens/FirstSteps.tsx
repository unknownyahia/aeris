import { text } from "@/text";
import { ButtonLink, Icon, Panel } from "@/ui";
import { Link } from "@/ui/link";

/** What a new customer does before the first result, in this order. `true` is done. A workshop without drones leaves two out. */
export type FirstStepsDone = Partial<Record<keyof typeof text.first.steps, boolean>>;
const t = text.first;
const leads: Record<keyof typeof t.steps, string> = {
  drones: "/drones/new",
  batteries: "/parts/new",
  inside: "/fleet",
  tester: "/settings/devices",
  protocol: "/settings/protocols",
  test: "/parts",
};
export const stepsLeft = (done: FirstStepsDone) => Object.values(done).filter((step) => !step).length;

/** An empty AERIS says what to do, and not only that nothing is due. */
export function FirstSteps({
  done,
  main,
  invites,
}: {
  done: FirstStepsDone;
  main: boolean;
  invites: boolean;
}) {
  const steps = (Object.keys(t.steps) as (keyof typeof t.steps)[]).filter((step) => step in done);
  const next = steps.find((step) => !done[step]);
  return (
    <Panel title={t.title}>
      <ol className="a-lines s-first-steps">
        {steps.map((step, i) => {
          const [title, what, action] = t.steps[step];
          return (
            <li key={step} className={done[step] ? "s-first-done" : undefined}>
              <span className="s-first-sign" aria-hidden="true">
                {done[step] ? <Icon name="check" size={24} weight={2.6} /> : i + 1}
              </span>
              <div>
                <h3 className="a-strong">
                  {title}
                  {done[step] && <span className="a-only-read">: {t.done}</span>}
                </h3>
                <p className="a-soft">{what}</p>
              </div>
              {!done[step] && (
                <ButtonLink kind={main && step === next ? "main" : "plain"} href={leads[step]}>
                  {action}
                </ButtonLink>
              )}
            </li>
          );
        })}
      </ol>
      {invites && (
        <p className="a-note s-after-lines">
          {t.together} <Link href="/settings/people">{t.invite}</Link>
        </p>
      )}
    </Panel>
  );
}

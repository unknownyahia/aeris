import type { Lesson, LessonAnswer } from "@/api/types";
import { text } from "@/text";
import { Code, Columns, Frame, Head, Line, Message, Panel, TopBar, type Save, type Who } from "@/ui";
import { daysBetween, longDay } from "@/ui/format";
import { LessonForm } from "./LessonForm";

export type LessonData = {
  who: Who;
  now: string;
  lesson: Lesson;
  mayAnswer: boolean;
  /** POST /lessons/{id}/answer */
  save: Save<[LessonAnswer], Lesson>;
};
const t = text.lesson;

/** The same slip several times. Not who did it, but what lets it happen, and what changes. */
export function LessonScreen({ who, now, lesson, mayAnswer, save }: LessonData) {
  const { tests, earlier } = lesson;
  return (
    <Frame active="work" who={who}>
      <TopBar path={[{ label: text.places.work, href: "/" }, { label: t.crumb }]} />
      <Head
        title={earlier ? t.titleBack : t.title(tests.length)}
        lead={t.lead(lesson.slip, t.with(lesson.device?.name ?? null, lesson.person?.name ?? null))}
      />
      <Columns main={1.35}>
        <div>
          {earlier && (
            <Message tone="worn" title={t.earlier}>
              {t.earlierWhat(longDay(earlier.answeredAt, now), earlier.change)}
            </Message>
          )}
          <Panel>
            {lesson.answeredAt ? (
              <>
                <h2 className="a-heading">{t.causeWas}</h2>
                <p className="s-why s-why-small">{text.quoted(lesson.cause!)}</p>
                <h2 className="a-heading">{t.changeWas}</h2>
                <p className="s-why s-why-small">{text.quoted(lesson.change!)}</p>
                <p className="a-note">
                  {t.answered(lesson.answeredBy!.name, longDay(lesson.answeredAt, now))}
                </p>
              </>
            ) : mayAnswer ? (
              <LessonForm save={save} />
            ) : (
              <ul className="a-lines">
                <Line icon="clock" title={t.open}>
                  {t.openWhat}
                </Line>
              </ul>
            )}
          </Panel>
        </div>
        <aside>
          <Panel title={t.tests}>
            <ul className="a-lines">
              {tests.map((test) => (
                <li key={test.evidenceId} className="s-wrong-test">
                  <Code href={`/parts/${test.partId}#tests`}>{test.partCode}</Code>
                  <p className="a-note">
                    {daysBetween(test.observedAt, test.correctedAt) === 0
                      ? t.sameDay(longDay(test.observedAt, now))
                      : t.testedAndLater(longDay(test.observedAt, now), longDay(test.correctedAt, now))}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}

import { LessonScreen } from "@/screens/LessonScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { answerLesson } from "../actions";

export const generateMetadata = titled(() => text.lesson.crumb);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const lesson = await need(api.GET("/lessons/{lessonId}", { params: { path: { lessonId: id } } }));
  return (
    <LessonScreen
      {...{ who, now, lesson }}
      mayAnswer={may.includes("EVIDENCE_CORRECT") || lesson.person?.id === who.personId}
      save={answerLesson.bind(null, who.organisationId, lesson.id)}
    />
  );
}

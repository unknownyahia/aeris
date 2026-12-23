"use server";
import type { Result } from "@/api/result";
import type { Lesson, LessonAnswer } from "@/api/types";
import { act } from "@/server/here";

// The first word is always the organisation of the page that shows the form. The backend decides everything.
export async function answerLesson(
  organisation: string,
  lessonId: string,
  key: string,
  answer: LessonAnswer,
): Promise<Result<Lesson>> {
  return act(organisation, (api) =>
    api.POST("/lessons/{lessonId}/answer", {
      params: { path: { lessonId }, header: { "Idempotency-Key": key } },
      body: answer,
    }),
  );
}

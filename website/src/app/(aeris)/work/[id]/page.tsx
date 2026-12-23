import { ToDoScreen } from "@/screens/ToDoScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { changeToDo } from "../actions";

export const generateMetadata = titled(() => text.toDo.crumb);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, now } = await here();
  const path = { workItemId: id };
  const [item, people] = await Promise.all([
    need(api.GET("/work-items/{workItemId}", { params: { path } })),
    need(api.GET("/work-items/{workItemId}/people", { params: { path } })),
  ]);
  return (
    <ToDoScreen
      {...{ who, now, item }}
      solvers={people.items}
      mayChange={people.items.some((s) => s.person.id === who.personId)}
      change={changeToDo.bind(null, who.organisationId, item.id)}
    />
  );
}

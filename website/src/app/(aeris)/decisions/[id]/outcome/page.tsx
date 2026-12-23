import { notFound, redirect } from "next/navigation";
import { OutcomeScreen } from "@/screens/OutcomeScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { recordOutcome } from "../../actions";

export const generateMetadata = titled(() => text.decision.tell);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  if (!may.includes("DECIDE")) notFound();
  const decision = await need(api.GET("/decisions/{decisionId}", { params: { path: { decisionId: id } } }));
  // Whoever bought the battery reads the decision of the seller, and does not judge it.
  if (decision.organisation.id !== who.organisationId) notFound();
  if (decision.replacedBy) redirect(`/decisions/${decision.id}`);
  return (
    <OutcomeScreen
      {...{ who, now, decision }}
      save={recordOutcome.bind(null, who.organisationId, decision.id)}
    />
  );
}

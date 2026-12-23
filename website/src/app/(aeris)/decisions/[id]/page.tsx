import { DecisionScreen } from "@/screens/DecisionScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { writeOpinion } from "../actions";

export const generateMetadata = titled(() => text.decision.crumb);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const decision = await need(api.GET("/decisions/{decisionId}", { params: { path: { decisionId: id } } }));
  return (
    <DecisionScreen
      {...{ who, now, decision }}
      mayDecide={may.includes("DECIDE")}
      maySpeak={may.includes("EVIDENCE_ADD")}
      write={writeOpinion.bind(null, who.organisationId, decision.id)}
    />
  );
}

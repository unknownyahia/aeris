import { ModelScreen } from "@/screens/ModelScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addDocument, removeDocument } from "../actions";

export const generateMetadata = titled(() => text.model.models);

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const which = { params: { path: { typeId: id } } };
  const [type, documents] = await Promise.all([
    need(api.GET("/part-types/{typeId}", which)),
    need(api.GET("/part-types/{typeId}/documents", which)),
  ]);
  return (
    <ModelScreen
      {...{ who, may, now, type }}
      documents={documents.items}
      addDocument={addDocument.bind(null, who.organisationId, id)}
      removeDocument={removeDocument.bind(null, who.organisationId, id)}
    />
  );
}

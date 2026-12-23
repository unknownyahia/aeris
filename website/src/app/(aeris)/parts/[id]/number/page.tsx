import { NumbersScreen } from "@/screens/NumbersScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addNumber, changeNumber, changePart, replaceElectronics } from "../actions";

export const generateMetadata = titled(() => text.battery.numbers);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  const organisation = who.organisationId;
  return (
    <NumbersScreen
      {...{ who, may, now, part }}
      add={addNumber.bind(null, organisation, part.id)}
      change={changeNumber.bind(null, organisation, part.id)}
      replace={replaceElectronics.bind(null, organisation, part.id)}
      save={changePart.bind(null, organisation, part.id, part.version)}
    />
  );
}

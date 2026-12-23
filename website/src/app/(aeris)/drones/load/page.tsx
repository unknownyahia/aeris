import type { Metadata } from "next";
import { ManyDronesScreen } from "@/screens/ManyDronesScreen";
import { forNewDrones } from "@/server/new-drones";
import { text } from "@/text";
import { addDrones } from "../actions";

export const metadata: Metadata = { title: text.manyDrones.title };

type Props = { searchParams: Promise<{ model?: string; fleet?: string }> };

export default async function Page({ searchParams }: Props) {
  const data = await forNewDrones(searchParams);
  return <ManyDronesScreen {...data} save={addDrones.bind(null, data.who.organisationId)} />;
}

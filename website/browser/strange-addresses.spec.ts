import { expect, pages, test } from "./aeris";

const words = [
  "",
  "x",
  "-1",
  "99999999999999999999",
  "%00",
  "%FF",
  "%F0%9F%98%80%27%22%3Cb%3E",
  "x".repeat(2_000),
];
/** Every word that a page of AERIS reads behind the question mark. A page that does not know one takes no notice. */
const names =
  "about after category code drone fleet from health in model news row search show slot then todo where year";

test("no address makes a page stumble, whatever somebody types into it", async ({
  as,
  addresses,
  complaints,
}) => {
  test.setTimeout(300_000);
  const { request } = (await as("khalid")).context();
  const stumbled: string[] = [];
  const ask = async (address: string) => {
    const answer = await request.get(address, { maxRedirects: 0 });
    if (answer.status() >= 500) stumbled.push(`${answer.status()} ${address.slice(0, 120)}`);
  };
  for (const page of pages) {
    const address = await addresses(page);
    for (const word of words) await ask(`${address}?${names.replaceAll(" ", `=${word}&`)}=${word}`);
    // In the place of every id. The web server itself refuses %00.
    for (const [id] of address.matchAll(/[0-9a-f-]{36}/g))
      for (const word of ["x", "%27", "%0A", "00000000-0000-0000-0000-000000000000"])
        await ask(address.replace(id, word));
  }
  expect(stumbled).toEqual([]);
  complaints.length = 0;
});

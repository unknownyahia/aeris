import type { Label, PartLabel } from "@/api/types";
import { text } from "@/text";
import { QrCode } from "@/ui";

/** What stands on one label. */
export type Sticker = Pick<PartLabel, "part" | "type" | "token" | "url">;
export const stickerOf = (
  part: { id: string; code: string; serialNumber: string | null; type: PartLabel["type"] },
  label: Label,
): Sticker => ({
  part: {
    id: part.id,
    code: part.code,
    serialNumber: part.serialNumber,
    typeName: part.type.name,
    category: part.type.category,
  },
  type: part.type,
  token: label.token,
  url: label.url,
});

/**
 * The sticker, 50 x 30 mm, black on white, whatever the colours of the screen are. The number of the maker stands on it, so
 * nobody puts it on the battery next to the right one. The 16 letters are for the day when a scratch goes through the code.
 */
export function LabelSticker({ part, type, token, url }: Sticker) {
  const { number, one } = text.label;
  return (
    <div className="s-sticker" lang="en" dir="ltr">
      <QrCode value={url} size="25mm" label={one(part.code)} color="#000000" />
      <div>
        <div>
          <strong>{text.product}</strong>
          <span>{type.name}</span>
          {part.serialNumber && <span>{number(part.serialNumber)}</span>}
        </div>
        <div>
          <b>{part.code}</b>
          <code>
            {token.slice(0, 8)}
            <br />
            {token.slice(8, 16)}
          </code>
        </div>
      </div>
    </div>
  );
}

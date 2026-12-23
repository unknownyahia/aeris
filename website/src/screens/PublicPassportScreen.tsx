import type { PublicPassport } from "@/api/types";
import { product } from "@/text/product";
import { text } from "@/text";
import { Button, ButtonLink, Icon, type IconName, TypePlate } from "@/ui";
import { amount, withUnit } from "@/ui/format";
import { OtherLanguage } from "@/ui/other-language";
import { chemistry } from "./battery-facts";

export type PublicPassportData = {
  /** Empty for a label that is unknown or cancelled: always the same answer. */
  passport: PublicPassport | null;
  /** AERIS itself does not answer. */
  trouble?: boolean;
  /** The address of this label. Its documents and its form lie below it. */
  here: string;
  /** Somebody is signed in and may not see this one. */
  you?: {
    organisation: string;
    partnerCode?: string;
    /** The person works for another organisation too, and it belongs to that one. */
    elsewhere?: { id: string; name: string };
  };
};
const t = text.stranger;
const icons: Record<keyof typeof t.documents, IconName> = {
  DECLARATION_OF_CONFORMITY: "seal",
  DUE_DILIGENCE: "search",
  WASTE_INFORMATION: "swap",
};
/** What anyone sees after scanning a label. No program runs on this page. */
export function PublicPassportScreen({ passport, trouble, here, you }: PublicPassportData) {
  const latin = (value: string) => (
    <bdi dir="ltr" lang="en">
      {value}
    </bdi>
  );
  const unit = (value: number | undefined, name: string) =>
    value == null ? null : withUnit(amount(value), name);
  const isBattery = passport?.category === "BATTERY";
  const facts = passport
    ? [
        { label: t.fields.partNumber, value: latin(passport.partNumber || passport.type) },
        {
          label: t.fields.chemistry,
          value:
            passport.chemistry &&
            latin(chemistry[passport.chemistry as keyof typeof chemistry] ?? passport.chemistry),
        },
        { label: t.fields.ratedCapacityAh, value: unit(passport.ratedCapacityAh, "Ah") },
        { label: t.fields.ratedEnergyWh, value: unit(passport.ratedEnergyWh, "Wh") },
        { label: t.fields.nominalVoltageV, value: unit(passport.nominalVoltageV, "V") },
        { label: t.fields.massKg, value: unit(passport.massKg, "kg") },
      ].filter((f) => f.value)
    : [];
  const documents = (passport?.documents ?? []).flatMap((d) =>
    d.kind in icons ? [{ ...d, kind: d.kind as keyof typeof icons }] : [],
  );
  return (
    <main className="a-phone s-public">
      <div className="a-phone-head">
        <div className="s-public-top">
          <span className="a-logo" lang="en" dir="ltr">
            {product}
          </span>
          <OtherLanguage />
        </div>
        {passport && (
          <TypePlate
            small
            maker={passport.maker ?? passport.type}
            what={t.whats[passport.category as keyof typeof t.whats] ?? t.whats.OTHER}
            facts={facts}
          />
        )}
      </div>
      <div className="a-phone-body">
        {passport ? (
          <>
            <div>
              <h1 className="a-subtitle">{t.says}</h1>
              <p className="a-lead">
                {passport.retired ? (isBattery ? t.retired : t.retiredPart) : isBattery ? t.more : t.morePart}
              </p>
              {you && (
                <div className="s-public-you">
                  {you.elsewhere ? (
                    <p>{t.elsewhere(you.elsewhere.name, you.organisation)}</p>
                  ) : (
                    <>
                      <p>{t.noAccess(you.organisation)}</p>
                      {you.partnerCode && (
                        <p>
                          {t.code} <strong className="a-code">{latin(you.partnerCode)}</strong>
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
            {documents.length > 0 && (
              <ul className="s-links">
                {documents.map(({ kind, fileId, name }) => (
                  <li key={fileId}>
                    <a href={`${here}/${fileId}`} title={name}>
                      <Icon name={icons[kind]} size={22} />
                      <span>{t.documents[kind]}</span>
                      <Icon name="next" size={20} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div>
            <h1 className="a-subtitle">{trouble ? t.trouble : t.unknown}</h1>
            <p className="a-lead">{trouble ? t.troubleWhat : t.unknownWhat}</p>
          </div>
        )}
      </div>
      {passport && !you && (
        <div className="a-phone-end">
          <ButtonLink
            direct
            kind="main"
            icon="lock"
            wide
            href={`/sign-in?return=${encodeURIComponent(here)}`}
          >
            {t.signIn}
          </ButtonLink>
        </div>
      )}
      {passport && you?.elsewhere && (
        <form className="a-phone-end" method="post" action={`${here}/open`}>
          <input type="hidden" name="organisation" value={you.elsewhere.id} />
          <Button type="submit" kind="main" wide>
            {t.open(you.elsewhere.name)}
          </Button>
        </form>
      )}
    </main>
  );
}

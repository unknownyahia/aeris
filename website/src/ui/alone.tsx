import type { ReactNode } from "react";
import { text } from "@/text";
import { ButtonLink } from "./controls";
import { Sign } from "./layout";

/** A page with one message, for the moments when there is nothing else to show. */
export function Alone({
  title,
  lead,
  number,
  children,
}: {
  title: string;
  lead: string;
  number?: string;
  children?: ReactNode;
}) {
  return (
    <main className="a-alone">
      <span className="a-logo">
        <Sign size={28} body="var(--ink)" />
        <span lang="en">{text.product}</span>
      </span>
      <div>
        <h1 className="a-title">{title}</h1>
        <p className="a-lead">{lead}</p>
        {number && (
          <p className="a-note">
            {text.broken.number} <span className="a-code">{number}</span>
          </p>
        )}
      </div>
      <div className="a-actions">
        {children}
        <ButtonLink large href="/">
          {text.lost.home}
        </ButtonLink>
      </div>
    </main>
  );
}

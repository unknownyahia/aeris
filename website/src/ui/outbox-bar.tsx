"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { text } from "@/text";
import { Icon } from "./icons";
import { Link } from "./link";
import { outbox } from "./outbox";
import { useOutbox } from "./use-outbox";
import { sessionChannel, sessionLost } from "./still-there";

const t = text.waiting;

/**
 * Stands on every page. It sends what could not go out before, as soon as there is a signal again, and says what became
 * of it. Mostly it shows nothing.
 */
export function OutboxBar({ person }: { person: string }) {
  const { mine, sent, shown, why } = useOutbox();
  const page = usePathname();
  useEffect(() => {
    const go = () => void outbox().go();
    const look = () => document.visibilityState === "visible" && go();
    const news = new BroadcastChannel(sessionChannel);
    void outbox().start(person);
    addEventListener("online", go);
    document.addEventListener("visibilitychange", look);
    news.onmessage = ({ data }) => data.is === "back" && go();
    return () => {
      removeEventListener("online", go);
      document.removeEventListener("visibilitychange", look);
      news.close();
    };
  }, [person]);
  // The page asks to sign in again, and everything goes out after that.
  useEffect(() => {
    if (why === "signIn") window.dispatchEvent(new Event(sessionLost));
  }, [why]);

  if (shown || page === "/waiting") return null;
  const no = mine.filter((one) => one.no).length;
  const says = no ? t.barNo(no) : mine.length ? t.bar(mine.length) : sent ? t.sent(sent.title) : null;
  if (!says) return null;
  return (
    <div className={mine.length ? "a-outbox" : "a-outbox a-outbox-sent"} role="status">
      <Icon name={no ? "alert" : mine.length ? "signal" : "check"} size={20} weight={2.2} />
      <span>{says}</span>
      {mine.length > 0 && <Link href="/waiting">{t.see}</Link>}
    </div>
  );
}

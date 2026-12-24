"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type KeyboardEvent } from "react";
import type { Health } from "@/api/types";
import type { Found } from "@/server/find";
import { text } from "@/text";
import { ButtonLink, Code, Dialog, HealthBar, Icon, type IconName } from "@/ui";
import { Link } from "@/ui/link";
import { whereText } from "./battery-facts";

const t = text.search;
type Hit = {
  href: string;
  icon: IconName;
  code: string;
  more: (string | null | undefined)[];
  /** Only for what is a battery, or has one in it. */
  health?: Health | null;
};
type Find = (words: string, organisation: string, stop: AbortSignal) => Promise<Found | null>;

const ask: Find = async (words, organisation, signal) => {
  const answer = await fetch(`/find?${new URLSearchParams({ words, organisation })}`, { signal });
  return answer.ok ? ((await answer.json()) as Found) : null;
};
const plain = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();

/**
 * What it found, the most likely first: whoever types the code of a battery means the battery. The drone that it is in comes
 * after it.
 */
export function inOrder({ drones, parts }: Found, words: string): Hit[] {
  const wanted = plain(words);
  const carries = (code: string | null | undefined) => !!code && plain(code).includes(wanted);
  const drone = (d: Found["drones"][number]): Hit => ({
    ...{ href: `/drones/${d.id}`, icon: "drone", code: d.code, health: d.battery?.health },
    more: [d.model, d.fleet?.name, !carries(d.code) && d.battery ? t.withBattery(d.battery.code) : null],
  });
  const part = (p: Found["parts"][number]): Hit => ({
    ...{ href: `/parts/${p.id}`, code: p.code, more: [p.serialNumber, whereText(p.where)] },
    ...(p.category === "BATTERY" ? { icon: "battery", health: p.health } : { icon: "settings" }),
  });
  return [
    ...drones.filter((d) => carries(d.code)).map(drone),
    ...parts.map(part),
    ...drones.filter((d) => !carries(d.code)).map(drone),
  ];
}
const isTyping = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest("input, textarea, select, [contenteditable]");

/** Opens with the button of the frame, or with the key "/". Every page that has a frame has it. */
export function Search() {
  const [organisation, setOrganisation] = useState<string | null>(null);
  useEffect(() => {
    const open = (button: HTMLElement | null) => button && setOrganisation(button.dataset.search!);
    const onClick = (event: MouseEvent) =>
      open((event.target as Element).closest<HTMLElement>("[data-search]"));
    const onKey = (event: globalThis.KeyboardEvent) => {
      const { key, ctrlKey, metaKey, altKey, target } = event;
      if (key !== "/" || ctrlKey || metaKey || altKey || isTyping(target)) return;
      const button = document.querySelector<HTMLElement>("[data-search]");
      if (!button || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      open(button);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    // A page can be read before its programs run. It shows the key only from now on (ui.css).
    const page = document.documentElement;
    page.dataset.listens = "";
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      delete page.dataset.listens;
    };
  }, []);
  return organisation && <SearchDialog organisation={organisation} onClose={() => setOrganisation(null)} />;
}

/** Drones and batteries by anything that stands on them, while somebody types. */
export function SearchDialog({
  organisation,
  onClose,
  find = ask,
  begin = "",
}: {
  organisation: string;
  onClose: () => void;
  find?: Find;
  begin?: string;
}) {
  const [words, setWords] = useState(begin);
  const [found, setFound] = useState<{ to: string; value: Found | null } | null>(null);
  /** Somebody pressed Enter before the answer was there. */
  const [inHurry, setInHurry] = useState(false);
  const router = useRouter();
  const wanted = words.trim();
  const hits = wanted && found?.value ? inOrder(found.value, found.to) : [];
  const first = hits[0]?.href;
  const ready = found?.to === wanted;

  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      const value = await find(wanted, organisation, stop.signal).catch(() => null);
      if (!stop.signal.aborted) setFound({ to: wanted, value });
    }, 180);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [wanted, organisation, find]);
  useEffect(() => {
    if (!inHurry || !ready || !first) return;
    router.push(first);
    onClose();
  }, [inHurry, ready, first, router, onClose]);

  /** The arrows go from the field to the answers and back. */
  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      // Otherwise the browser only empties the field, and it takes a second try to get out.
      event.preventDefault();
      return onClose();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>("input, .s-hit")];
    const next = all[all.indexOf(document.activeElement as HTMLElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
  }
  return (
    <Dialog
      open
      title={t.title}
      onClose={onClose}
      actions={
        <>
          <ButtonLink kind="quiet" href={listOf("/fleet", wanted)} onClick={onClose}>
            {t.allDrones}
          </ButtonLink>
          <ButtonLink kind="quiet" href={listOf("/parts/all", wanted)} onClick={onClose}>
            {t.allParts}
          </ButtonLink>
        </>
      }
    >
      <div onKeyDown={move}>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setInHurry(true);
          }}
        >
          <label className="a-search s-search">
            <Icon name="search" size={22} />
            <span className="a-only-read">{t.hint}</span>
            <input
              type="search"
              value={words}
              onChange={(event) => {
                setWords(event.target.value);
                setInHurry(false);
              }}
              placeholder={t.hint}
              maxLength={100}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
            />
          </label>
        </form>
        <p role="status" className={hits.length ? "a-only-read" : "s-search-says"}>
          {hits.length
            ? t.found(hits.length)
            : !wanted || !found
              ? t.begin
              : found.value
                ? t.nothing(found.to)
                : t.trouble}
        </p>
        {hits.length > 0 && (
          <ul className="s-hits">
            {hits.map(({ href, icon, code, more, health }) => (
              <li key={href}>
                <Link className="s-hit" href={href} onClick={onClose}>
                  <Icon name={icon} size={22} />
                  <span>
                    <Code plain>{code}</Code>
                    <span className="a-note s-hit-more">
                      {more.map((words) => words && <span key={words}>{words}</span>)}
                    </span>
                  </span>
                  {health !== undefined && <HealthBar health={health} width={64} />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
const listOf = (page: string, search: string) =>
  search ? `${page}?${new URLSearchParams({ search })}` : page;

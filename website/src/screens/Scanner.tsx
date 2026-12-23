"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Result } from "@/api/result";
import type { PartSummary } from "@/api/types";
import { text } from "@/text";
import { reader, type Reader } from "@/ui/read-code";
import { addressFor, closeOf, goingOut, labelIn, nextOf, type Purpose } from "./scan-facts";
import { ScanScreen, type ScanState } from "./ScanScreen";

export type ScannerData = {
  purpose: Purpose;
  /** GET /parts?search= with what the camera has read */
  find: (label: string) => Promise<Result<PartSummary[]>>;
};
const t = text.scan;
/** A phone reads its camera about eight times a second. More only warms it up. */
const pause = 120;
/** So long a label that did not help is not read again, and the sentence about it stays. */
const patience = 4000;

/** Opens the camera, reads a label and goes on. The first thing that it reads counts, so there is nothing to press. */
export function Scanner({ purpose, find }: ScannerData) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<ScanState>("starting");
  const [code, setCode] = useState<string>();
  const [label, setLabel] = useState<string | null>(null);
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [bright, setBright] = useState(false);
  const [round, setRound] = useState(0);

  // The camera goes off when nobody looks, and comes back with the page.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gone = false;
    const camera = navigator.mediaDevices;
    const begin = async () => {
      if (!camera?.getUserMedia) return setState("unsafe");
      try {
        const wanted = { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } };
        stream = await camera.getUserMedia({ video: wanted, audio: false });
        if (gone || !video.current) return stream.getTracks().forEach((one) => one.stop());
        video.current.srcObject = stream;
        await video.current.play();
        setTrack(stream.getVideoTracks()[0]);
        setState("looking");
      } catch (problem) {
        if (!gone) setState((problem as Error).name === "NotAllowedError" ? "blocked" : "none");
      }
    };
    void begin();
    const look = () => document.visibilityState === "visible" && setRound((n) => n + 1);
    document.addEventListener("visibilitychange", look);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", look);
      stream?.getTracks().forEach((one) => one.stop());
      setTrack(null);
      setBright(false);
    };
  }, [round]);

  useEffect(() => {
    if (!track) return;
    let [stopped, before, until] = [false, "", 0];
    let timer: ReturnType<typeof setTimeout>;
    const show = (now: ScanState, seen: string, about: string | null = null) => {
      [before, until] = [seen, Date.now() + patience];
      setState(now);
      setLabel(about);
    };
    /** True when there is a way on. */
    const goOn = async (seen: string) => {
      const token = labelIn(seen);
      if (!token) return show("foreign", seen);
      const answer = await find(token).catch((): Result<PartSummary[]> => ({
        ok: false,
        code: "UNEXPECTED",
      }));
      if (stopped) return true;
      if (!answer.ok) return show("signal", ""); // the next look at the same label tries again
      const [part] = answer.value;
      const next = part && nextOf(part, purpose);
      if (!next) return part ? show("loose", seen) : show("unknown", seen, token);
      setCode(part.code);
      setState("found");
      // A browser refuses it, with a complaint, as long as nobody has touched the page.
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(40);
      router.push(next);
      return true;
    };
    const look = async (read: Reader) => {
      const seen = video.current && (await read(video.current).catch(() => null));
      if (stopped) return;
      if (seen && !(seen === before && Date.now() < until)) if (await goOn(seen)) return;
      if (until && Date.now() > until) {
        until = 0;
        setState("looking");
        setLabel(null);
      }
      timer = setTimeout(() => void look(read), pause);
    };
    void reader().then((read) => (stopped ? undefined : look(read)));
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [track, purpose, find, router]);

  const lamp = track && "torch" in (track.getCapabilities?.() ?? {});
  return (
    <ScanScreen
      {...{ state, code }}
      title={purpose.drone ? t.in : goingOut(purpose) ? t.out : t.title}
      closeHref={closeOf(purpose)}
      typeHref={addressFor("/scan/type", purpose)}
      other={
        state === "unknown" && label
          ? { label: t.maker, href: `/p/${label}` }
          : state === "loose"
            ? { label: t.drones, href: closeOf(purpose) }
            : undefined
      }
      light={
        lamp
          ? {
              on: bright,
              turn: () =>
                void track
                  .applyConstraints({ advanced: [{ torch: !bright } as MediaTrackConstraintSet] })
                  .then(() => setBright(!bright)),
            }
          : undefined
      }
    >
      <video ref={video} muted playsInline aria-hidden="true" />
    </ScanScreen>
  );
}

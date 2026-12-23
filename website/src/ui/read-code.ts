/** Reads the code in a picture of the camera, or gives nothing. */
export type Reader = (video: HTMLVideoElement) => Promise<string | null>;

type Found = { rawValue: string; boundingBox: DOMRectReadOnly };
type Detector = { detect(from: CanvasImageSource): Promise<Found[]> };
type DetectorKind = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

/** With several labels side by side, the one in the middle of the frame is meant. */
const nearest = (found: Found[], x: number, y: number) =>
  found
    .map((one) => {
      const { left, width, top, height } = one.boundingBox;
      return { one, away: Math.hypot(left + width / 2 - x, top + height / 2 - y) };
    })
    .sort((a, b) => a.away - b.away)[0]?.one.rawValue ?? null;

/** The reader of the phone itself where there is one, and otherwise a small one of ours (docs/decisions/0044). */
export async function reader(): Promise<Reader> {
  const { BarcodeDetector: Kind } = globalThis as { BarcodeDetector?: DetectorKind };
  if (Kind && (await Kind.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const detector = new Kind({ formats: ["qr_code"] });
    return async (video) =>
      nearest(await detector.detect(video), video.videoWidth / 2, video.videoHeight / 2);
  }
  const { default: decode } = await import("qr/decode.js");
  const canvas = document.createElement("canvas");
  const picture = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (video) => {
    const [width, height] = [video.videoWidth, video.videoHeight];
    const side = Math.min(width, height);
    if (!side) return null;
    // The square that a person sees inside the frame, and not larger than the reader needs.
    canvas.width = canvas.height = Math.min(side, 720);
    picture.drawImage(
      video,
      (width - side) / 2,
      (height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.width,
    );
    try {
      return decode(picture.getImageData(0, 0, canvas.width, canvas.width));
    } catch {
      return null; // no code in this picture
    }
  };
}

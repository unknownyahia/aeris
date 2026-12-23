import localFont from "next/font/local";

// The files lie in this repository, so no visitor's address ever reaches a font server. They hold only the letters, widths
// and weights that AERIS uses (how they are cut: fonts/LICENCES.md), so the page behind a label stays small on a weak signal.
// Archivo comes in two pieces: what almost every page needs, and letters with accents and rare signs, which a browser
// fetches only when a page has one.
const archivo = localFont({
  src: "./fonts/archivo.woff2",
  weight: "300 800",
  declarations: [
    { prop: "font-stretch", value: "100% 125%" },
    {
      prop: "unicode-range",
      value:
        "U+20-7E, U+A0, U+B0-B1, U+B7, U+D7, U+3A9, U+2009, U+2013-2014, U+2018-2019, U+201C-201D, U+2026, U+202F, U+2212",
    },
  ],
  variable: "--font-archivo",
  display: "swap",
  // The stand-in until the font is there comes with the second piece. Here it would take the accents away from it.
  adjustFontFallback: false,
});
const archivoMore = localFont({
  src: "./fonts/archivo-more.woff2",
  weight: "300 800",
  declarations: [
    { prop: "font-stretch", value: "100% 125%" },
    {
      prop: "unicode-range",
      value:
        "U+A1-AF, U+B2-B6, U+B8-D6, U+D8-FF, U+102, U+131, U+152-153, U+2BC, U+2C6, U+2DA, U+2DC, U+300-301, U+303-304, U+308-309, U+323, U+201A, U+201E, U+2022, U+2032-2033, U+2039-203A, U+2044, U+20AC, U+2122, U+2191, U+2193, U+2215",
    },
  ],
  variable: "--font-archivo-more",
  display: "swap",
  preload: false,
});
const b612 = localFont({
  src: [
    { path: "./fonts/b612-mono-400.woff2", weight: "400" },
    { path: "./fonts/b612-mono-700.woff2", weight: "700" },
  ],
  variable: "--font-b612",
  display: "swap",
  preload: false,
});
const plexArabic = localFont({
  src: [
    { path: "./fonts/plex-arabic-400.woff2", weight: "400" },
    { path: "./fonts/plex-arabic-700.woff2", weight: "700" },
  ],
  variable: "--font-plex-arabic",
  display: "swap",
  preload: false,
});

export const fonts = [archivo, archivoMore, b612, plexArabic].map((font) => font.variable).join(" ");

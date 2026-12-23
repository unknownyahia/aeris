// Loads the real TypeScript and TSX files of the website into a test, without a build and without a browser.
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToString } from "react-dom/server";
import ts from "typescript";

export const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const speaker = path.join(frontend, "tests/stand-ins/speaker.cjs");
/** Everything that follows is said in this language. */
export const { speak } = require(speaker);
const { whileLoading } = require(speaker);

/** `load("ui/health")` gives what src/ui/health.ts exports. */
export function load(file) {
  const [resolve, saved] = [Module._resolveFilename, {}];
  Module._resolveFilename = function (request, ...rest) {
    if (request === "next/navigation") return path.join(frontend, "tests/fixtures/navigation.cjs");
    if (request === "next/headers") return path.join(frontend, "tests/stand-ins/next.cjs");
    if (["#speaker", "@/text/speaker.server"].includes(request)) return speaker;
    return resolve.call(
      this,
      request.startsWith("@/") ? path.join(frontend, "src", request.slice(2)) : request,
      ...rest,
    );
  };
  for (const extension of [".ts", ".tsx"]) {
    saved[extension] = Module._extensions[extension];
    Module._extensions[extension] = (module, name) =>
      module._compile(
        ts.transpileModule(fs.readFileSync(name, "utf8"), {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            jsx: ts.JsxEmit.ReactJSX,
            esModuleInterop: true,
            target: ts.ScriptTarget.ES2022,
          },
          fileName: name,
        }).outputText,
        name,
      );
  }
  try {
    return whileLoading(() => require(path.join(frontend, "src", file)));
  } finally {
    Module._resolveFilename = resolve;
    for (const extension of [".ts", ".tsx"])
      if (saved[extension]) Module._extensions[extension] = saved[extension];
      else delete Module._extensions[extension];
  }
}
/** The HTML of a component, and its text without tags. */
export function show(component, props = {}) {
  const html = renderToString(React.createElement(component, props));
  const text = html
    .replace(/<!-- -->/g, "")
    .replace(/<span class="a-whole">([^<]*)<\/span>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { html, text };
}

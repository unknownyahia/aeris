"use client";
import type { ReactNode } from "react";
import { Spoken } from "@/text/speaker.client";
import type { Language } from "@/text/language";

/** Tells everything inside which language it speaks. */
export const Speaks = ({ language, children }: { language: Language; children: ReactNode }) => (
  <Spoken value={language}>{children}</Spoken>
);

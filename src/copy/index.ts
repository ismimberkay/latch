import type { Language } from "../types/models";
import { enCopy } from "./en";
import { trCopy } from "./tr";
import type { UiCopy } from "./types";

export function getCopy(language: Language): UiCopy {
  return language === "en" ? enCopy : trCopy;
}

export type { UiCopy };

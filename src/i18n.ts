import { messages } from "./messages.ts";

export type Language = "zh" | "en";
export type Preference = Language | "system";
type Key = keyof typeof messages;

const storageKey = "quotapilot.language";

export function preference(input: string | null): Preference {
  return input === "zh" || input === "en" ? input : "system";
}

export function resolveLanguage(
  option: Preference,
  system: string,
  selfCheck = false,
): Language {
  if (selfCheck) return "zh";
  if (option !== "system") return option;
  return /^zh(?:-|$)/i.test(system) ? "zh" : "en";
}

function initialPreference() {
  if (typeof window === "undefined") return "system";
  const requested = preference(
    new URLSearchParams(window.location.search).get("lang"),
  );
  if (requested !== "system") return requested;
  try {
    return preference(window.localStorage.getItem(storageKey));
  } catch {
    return "system";
  }
}
let option: Preference = initialPreference();
let system = typeof window === "undefined" ? "zh" : window.navigator.language;
let testing = false;
const listeners = new Set<() => void>();
export const language = () => resolveLanguage(option, system, testing);
export const currentPreference = () => option;
export const isEnglish = () => language() === "en";
export const locale = () => (isEnglish() ? "en-US" : "zh-CN");
export function t(key: Key): string {
  return isEnglish() ? messages[key] : key;
}

// Provider responses and unknown errors should retain their original detail.
export function message(text?: string | null): string {
  if (!text) return "";
  return Object.hasOwn(messages, text) ? t(text as Key) : text;
}

function changed() {
  for (const update of listeners) update();
}
export function setLanguage(next: Preference) {
  if (testing) return;
  option = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      /* A file preview may have no persistent storage. */
    }
  }
  changed();
}
export function setSelfCheck(active: boolean) {
  if (testing === active) return;
  testing = active;
  changed();
}
export const languageSnapshot = () => option + "-" + language();
export function subscribeLanguage(update: () => void) {
  listeners.add(update);
  function onStorage(e: StorageEvent) {
    if (e.key !== storageKey || testing) return;
    option = preference(e.newValue);
    changed();
  }
  function onSystem() {
    system = window.navigator.language;
    changed();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener("languagechange", onSystem);
  return () => {
    listeners.delete(update);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("languagechange", onSystem);
  };
}

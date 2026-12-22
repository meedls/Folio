import type { Card } from "./core";

type InstallEvent = Event & {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
};

let installEvent: InstallEvent | undefined;
let installed =
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function installState() {
  return { installed, prompt: installEvent };
}

function updateInstall(event?: InstallEvent) {
  installEvent = event;
  window.dispatchEvent(new Event("folio-install"));
}

export async function install() {
  const prompt = installEvent;
  if (!prompt) return;
  updateInstall();
  const result = await prompt.prompt();
  if (result.outcome === "accepted") {
    installed = true;
    updateInstall();
  }
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  updateInstall(event as InstallEvent);
});
window.addEventListener("appinstalled", () => {
  installed = true;
  updateInstall();
});

export const offlineReady =
  import.meta.env.PROD && "serviceWorker" in navigator
    ? navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => true)
        .catch(() => false)
    : Promise.resolve(false);

// Keep a single deck for this sign-in. Never store an authenticated API
// response, credentials, or the user's courses/answers in the service worker.
const storageKey = "folio-deck-v1";
type Word = Pick<Card, "term" | "translation" | "example">;
type Deck = { session: string; words: Word[] };

export function clearDeck() {
  localStorage.removeItem(storageKey);
}

export function saveDeck(token: string, cards: Card[]) {
  const deck: Deck = {
    session: token.split(".")[1],
    words: cards.map(({ term, translation, example }) => ({
      term,
      translation,
      example,
    })),
  };
  try {
    localStorage.setItem(storageKey, JSON.stringify(deck));
  } catch {
    // A full browser store must not leave a stale or deleted word behind.
    clearDeck();
  }
}

export function readDeck(): Word[] | null {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return null;
  try {
    const deck: Deck = JSON.parse(raw);
    const session = localStorage.getItem("folio-token")?.split(".")[1];
    if (session && session === deck.session) {
      const { exp } = JSON.parse(
        atob(session.replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (
        Number.isFinite(exp) &&
        exp * 1000 > Date.now() &&
        Array.isArray(deck.words) &&
        deck.words.every((w) =>
          [w.term, w.translation, w.example].every(
            (v) => typeof v === "string",
          ),
        )
      )
        return deck.words;
    }
  } catch {
    // Fall through when the local copy cannot be read.
  }
  clearDeck();
  return null;
}

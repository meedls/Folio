import { useEffect, useId, useSyncExternalStore } from "react";
import {
  AudioLines,
  ChevronDown,
  LoaderCircle,
  Square,
  Volume2,
} from "lucide-react";
import { useApp } from "./core";

const voices = {
  heart: "Heart · США",
  michael: "Michael · США",
  emma: "Emma · Британия",
  daniel: "Daniel · Британия",
};
type Voice = keyof typeof voices;
type Preferences = { voice: Voice; slow: boolean };
type Status = "idle" | "loading" | "playing" | "paused";
type Listener = () => void;
const saved = localStorage.getItem("folio-voice");
let state: { owner: string; status: Status; prefs: Preferences } = {
  owner: "",
  status: "idle",
  prefs: {
    voice: saved && Object.hasOwn(voices, saved) ? (saved as Voice) : "heart",
    slow: localStorage.getItem("folio-slow") === "true",
  },
};
const listeners = new Set<Listener>();
function subscribe(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function snapshot() {
  return state;
}
function update(fields: Partial<typeof state>) {
  state = { ...state, ...fields };
  listeners.forEach((fn) => fn());
}
export const useVoice = () => useSyncExternalStore(subscribe, snapshot);

let context: AudioContext | undefined;
let source: AudioBufferSourceNode | undefined;
let fallback: SpeechSynthesisUtterance | undefined;
let current = 0;
let armed: number | undefined;
const cache = new Map<string, Promise<AudioBuffer>>();
const getContext = () => (context ??= new AudioContext());
export function armReader(id: number) {
  armed = id;
  if ("AudioContext" in window)
    void getContext()
      .resume()
      .catch(() => {});
}
export function takeAutoplay(id: number) {
  const valid = armed === id;
  armed = undefined;
  return valid;
}
export function stopVoice(owner?: string) {
  if (owner && state.owner !== owner) return;
  current++;
  if (source) {
    source.onended = null;
    source.stop();
    source.disconnect();
    source = undefined;
  }
  if (fallback) {
    fallback = undefined;
    window.speechSynthesis?.cancel();
  }
  if (state.status !== "idle") update({ owner: "", status: "idle" });
}
export function clearSpeechCache() {
  stopVoice();
  cache.clear();
}
function configure(prefs: Preferences) {
  stopVoice();
  localStorage.setItem("folio-voice", prefs.voice);
  localStorage.setItem("folio-slow", String(prefs.slow));
  update({ prefs });
}

class MissingVoice extends Error {}
function sample(text: string, prefs: Preferences) {
  const key = JSON.stringify({ text, ...prefs });
  const existing = cache.get(key);
  if (existing) return existing;
  const task = (async () => {
    const token = localStorage.getItem("folio-token");
    const r = await fetch("/api/voice", {
      method: "POST",
      body: key,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
    });
    if (r.status === 401 && token === localStorage.getItem("folio-token"))
      window.dispatchEvent(new Event("signed-out"));
    if (r.status === 503) throw new MissingVoice();
    if (!r.ok) {
      const err = await r.json().catch(() => null);
      throw Error(
        typeof err?.detail === "string"
          ? err.detail
          : "Не удалось озвучить этот фрагмент.",
      );
    }
    return getContext().decodeAudioData(await r.arrayBuffer());
  })();
  if (cache.size >= 20) cache.delete(cache.keys().next().value!);
  cache.set(key, task);
  void task.catch(() => {
    if (cache.get(key) === task) cache.delete(key);
  });
  return task;
}

function browserVoice(
  text: string,
  prefs: Preferences,
  done: Listener,
  fail: Listener,
) {
  const synth = window.speechSynthesis;
  const accent = ["emma", "daniel"].includes(prefs.voice) ? "en-GB" : "en-US";
  const local = synth
    ?.getVoices()
    .filter((v) => v.localService && /^en([-_]|$)/i.test(v.lang));
  const chosen = local?.find((v) => v.lang === accent) || local?.[0];
  if (!chosen) {
    fail();
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  u.voice = chosen;
  u.lang = chosen.lang;
  u.rate = prefs.slow ? 0.76 : 0.94;
  u.onend = () => {
    if (fallback === u) {
      fallback = undefined;
      done();
    }
  };
  u.onerror = () => {
    if (fallback === u) {
      fallback = undefined;
      fail();
    }
  };
  fallback = u;
  update({ status: "playing" });
  synth.speak(u);
}
export function pauseVoice() {
  if (state.status === "playing") {
    if (fallback) window.speechSynthesis.pause();
    else void context?.suspend();
    update({ status: "paused" });
  } else if (state.status === "paused") {
    if (fallback) window.speechSynthesis.resume();
    else void context?.resume();
    update({ status: "playing" });
  }
}

// Keep reader highlights and long dictionary examples on the same boundaries.
export function sentences(paragraph: string) {
  const pieces: string[] = [];
  for (let sentence of paragraph.split(/(?<=[.!?])\s+|(?<=[.!?]”)\s+/)) {
    while (sentence.length > 220) {
      const end = sentence.lastIndexOf(" ", 220);
      const at = end > 0 ? end : 220;
      pieces.push(sentence.slice(0, at));
      sentence = sentence.slice(at).trimStart();
    }
    if (sentence) pieces.push(sentence);
  }
  return pieces;
}

export function playVoice(
  owner: string,
  input: string | string[] | AudioBuffer,
  notify: (s: string) => void,
  {
    start = 0,
    onLine,
    onFinish,
    slow,
  }: {
    start?: number;
    onLine?: (index: number) => void;
    onFinish?: Listener;
    slow?: boolean;
  } = {},
) {
  stopVoice();
  const run = current;
  const prefs = { ...state.prefs, slow: slow ?? state.prefs.slow };
  const parts = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? sentences(input)
      : [input];
  const valid = () => current === run;
  const fail = (message: string) => {
    if (valid()) {
      stopVoice();
      notify(message);
    }
  };
  const ready =
    "AudioContext" in window ? getContext().resume() : Promise.resolve();
  let useSystem = !("AudioContext" in window);
  update({ owner, status: "loading" });
  async function next(i: number) {
    if (!valid()) return;
    if (i === parts.length) {
      stopVoice();
      onFinish?.();
      return;
    }
    const part = parts[i];
    onLine?.(i);
    update({ status: "loading" });
    const done = () => void next(i + 1);
    if (!useSystem) {
      try {
        await ready;
        if (!valid()) return;
        const buffer =
          typeof part === "string" ? await sample(part, prefs) : part;
        if (!valid()) return;
        const ctx = getContext();
        const node = ctx.createBufferSource();
        source = node;
        node.buffer = buffer;
        node.connect(ctx.destination);
        node.onended = () => {
          node.disconnect();
          if (valid()) {
            source = undefined;
            done();
          }
        };
        node.start();
        update({ status: "playing" });
        // Prepare just one upcoming sentence. Never request the entire book.
        const upcoming = parts[i + 1];
        if (typeof upcoming === "string")
          void sample(upcoming, prefs).catch(() => {});
        return;
      } catch (e) {
        if (!valid()) return;
        if (!(e instanceof MissingVoice)) {
          fail(
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : "Не удалось загрузить звук. Попробуйте ещё раз.",
          );
          return;
        }
        useSystem = true;
      }
    }
    if (typeof part !== "string") {
      fail("Браузер не может проиграть запись.");
      return;
    }
    if (i === start)
      notify(
        "Нейроголос недоступен. Используется английский голос устройства.",
      );
    browserVoice(part, prefs, done, () =>
      fail("Нет английского голоса. Установите голосовой пакет Folio."),
    );
  }
  void next(start);
}

export function Speak({
  text,
  label,
  name,
  slow,
  variant,
  disabled,
}: {
  text: string;
  label?: string;
  name?: string;
  slow?: boolean;
  variant?: string;
  disabled?: boolean;
}) {
  const { toast } = useApp();
  const id = useId();
  const { owner, status } = useVoice();
  useEffect(() => () => stopVoice(id), [id, text]);
  const active = owner === id;
  const title = active
    ? "Остановить озвучку"
    : name || label || "Прослушать «" + text + "»";
  const Icon = active
    ? status === "loading"
      ? LoaderCircle
      : Square
    : Volume2;
  return (
    <button
      type="button"
      className={
        (variant || (label ? "outline" : "icon")) +
        " say" +
        (active ? " sounding" : "")
      }
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={() =>
        active ? stopVoice() : playVoice(id, text, toast, { slow })
      }
    >
      <Icon
        size={label ? 18 : 20}
        className={active && status === "loading" ? "spin" : ""}
      />
      {label &&
        (active
          ? status === "loading"
            ? "Готовим звук…"
            : "Остановить"
          : label)}
    </button>
  );
}

export function VoiceControls({ disabled = false }: { disabled?: boolean }) {
  const { prefs } = useVoice();
  return (
    <div className="voice-controls">
      <label className="voice-select">
        <AudioLines size={17} />
        <span>{voices[prefs.voice]}</span>
        <ChevronDown size={14} />
        <select
          aria-label="Голос диктора"
          value={prefs.voice}
          disabled={disabled}
          onChange={(e) =>
            configure({ ...prefs, voice: e.target.value as Voice })
          }
        >
          {Object.entries(voices).map(([v, n]) => (
            <option key={v} value={v}>
              {n} {v === "heart" || v === "emma" ? "(женский)" : "(мужской)"}
            </option>
          ))}
        </select>
      </label>
      <div className="tempo" role="group" aria-label="Темп речи">
        {["1×", "0,8×"].map((n, i) => (
          <button
            type="button"
            title={i ? "Медленно" : "Обычный темп"}
            disabled={disabled}
            key={n}
            aria-pressed={Number(prefs.slow) === i}
            onClick={() => configure({ ...prefs, slow: !!i })}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  Mic,
  Square,
  Lightbulb,
  Play,
  BookA,
} from "lucide-react";
import { api, error, Title, useApp, Empty } from "./core";
import { playVoice, Speak, stopVoice, useVoice, VoiceControls } from "./voice";
import topics from "./phrases.json";

type Drill = {
  text: string;
  ru: string;
  tip: string;
  focus: string;
  example?: string;
};
function words(text: string) {
  return (
    text
      .toLowerCase()
      .replaceAll("’", "'")
      .match(/[a-zé]+(?:['-][a-zé]+)*/g) || []
  );
}
// Match in spoken order. Inserting a word should not mark the rest as mistakes.
function compare(reference: string[], heard: string[]) {
  const lengths = Array.from({ length: reference.length + 1 }, () =>
    Array<number>(heard.length + 1).fill(0),
  );
  for (let i = 1; i <= reference.length; i++)
    for (let j = 1; j <= heard.length; j++)
      lengths[i][j] =
        reference[i - 1] === heard[j - 1]
          ? 1 + lengths[i - 1][j - 1]
          : Math.max(lengths[i - 1][j], lengths[i][j - 1]);
  const good = new Set<number>();
  let i = reference.length,
    j = heard.length;
  while (i && j) {
    if (reference[i - 1] === heard[j - 1]) {
      good.add(--i);
      j--;
    } else if (lengths[i - 1][j] >= lengths[i][j - 1]) i--;
    else j--;
  }
  return good;
}

function recordingBuffer(pcm: ArrayBuffer) {
  const input = new Int16Array(pcm);
  const buffer = new AudioBuffer({
    numberOfChannels: 1,
    sampleRate: 16000,
    length: input.length,
  });
  const floats = buffer.getChannelData(0);
  for (let i = 0; i < input.length; i++) floats[i] = input[i] / 32768;
  return buffer;
}
function Playback({ buffer }: { buffer: AudioBuffer }) {
  const { toast } = useApp();
  const playing = useVoice().owner === "mine";
  const data = buffer.getChannelData(0);
  const step = Math.ceil(data.length / 52);
  return (
    <button
      type="button"
      className="recorded"
      onClick={() => (playing ? stopVoice() : playVoice("mine", buffer, toast))}
    >
      {playing ? <Square size={16} /> : <Play size={16} />}
      {playing ? "Остановить" : "Слушать себя"}
      <span className="waveform" aria-hidden>
        {Array.from({ length: 52 }, (_, i) => {
          const peak = data
            .subarray(i * step, (i + 1) * step)
            .reduce((max, x) => Math.max(max, Math.abs(x)), 0);
          return <i key={i} style={{ height: Math.min(27, 3 + peak * 45) }} />;
        })}
      </span>
      <span>{buffer.duration.toFixed(1).replace(".", ",")} с</span>
    </button>
  );
}

function useRecording(mark: () => void) {
  const [state, status] = useState<
    "idle" | "pending" | "recording" | "recognising"
  >("idle");
  const [result, save] = useState<string | null>(null),
    [err, show] = useState("");
  const [clip, keep] = useState<AudioBuffer>();
  const [seconds, elapsed] = useState(0);
  const end = useRef<((send: boolean) => void) | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      end.current?.(false);
      stopVoice();
    };
  }, []);
  async function start() {
    stopVoice();
    status("pending");
    show("");
    save(null);
    keep(undefined);
    elapsed(0);
    let ctx: AudioContext | undefined, stream: MediaStream | undefined;
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error("Для микрофона откройте сайт через localhost или HTTPS.");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      });
      if (!alive.current) {
        stop();
        return;
      }
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.audioWorklet.addModule("/recorder.js");
      await ctx.resume();
      if (!alive.current) {
        stop();
        return;
      }
      const input = ctx.createMediaStreamSource(stream),
        rec = new AudioWorkletNode(ctx, "recorder");
      const chunks: BlobPart[] = [];
      rec.port.onmessage = (e) => chunks.push(e.data.buffer);
      input.connect(rec);
      rec.connect(ctx.destination);
      status("recording");
      const clock = window.setInterval(() => elapsed((s) => s + 1), 1000);
      const timer = window.setTimeout(() => end.current?.(true), 12000);
      end.current = async (send) => {
        end.current = null;
        clearTimeout(timer);
        clearInterval(clock);
        input.disconnect();
        rec.disconnect();
        rec.port.close();
        stop();
        if (!send) return;
        status("recognising");
        try {
          const file = new Blob(chunks).slice(0, 480000);
          if (file.size < 6400)
            throw Error("Слишком короткая запись. Произнесите фразу целиком.");
          keep(recordingBuffer(await file.arrayBuffer()));
          const r = await api<{ text: string }>("speech", file);
          if (alive.current) {
            save(r.text);
            if (r.text) mark();
          }
        } catch (e) {
          show(error(e));
        } finally {
          status("idle");
        }
      };
    } catch (e) {
      stop();
      show(
        e instanceof DOMException
          ? "Микрофон недоступен. Проверьте разрешение в браузере."
          : error(e),
      );
      status("idle");
    }
  }
  return {
    start,
    finish: () => end.current?.(true),
    state,
    seconds,
    err,
    clip,
    result,
  };
}
function Rehearse({
  item,
  mark,
  index,
  total,
  move,
  personal,
}: {
  item: Drill;
  mark: () => void;
  index: number;
  total: number;
  move: (i: number) => void;
  personal: boolean;
}) {
  const { start, finish, state, seconds, err, result, clip } =
    useRecording(mark);
  const locked = state !== "idle";
  const expected = words(item.text),
    spoken = words(result || "");
  const good = compare(expected, spoken);
  const missing = expected.filter((_, i) => !good.has(i));
  return (
    <div className="rehearse">
      <section className="panel lesson-paper">
        <div className="split top-line">
          <small>
            {personal ? "Слово" : "Фраза"} {index + 1} из {total}
          </small>
          <VoiceControls disabled={locked} />
        </div>
        <div className="center stack">
          <h2 lang="en">
            {item.text.split(/\s+/).map((w, i) => (
              <span
                key={i}
                className={result ? (good.has(i) ? "done" : "alertword") : ""}
              >
                {w}{" "}
              </span>
            ))}
          </h2>
          <p className="gloss">{item.ru}</p>
          <div className="record-actions">
            <Speak text={item.text} label="Послушать" disabled={locked} />
            {state === "recording" ? (
              <button
                className="primary danger"
                onClick={finish}
                aria-label="Остановить"
              >
                <Square size={16} />
                Остановить · {seconds} с
              </button>
            ) : (
              <button className="primary" disabled={locked} onClick={start}>
                <Mic size={18} />
                {state === "pending"
                  ? "Открываем микрофон…"
                  : state === "recognising"
                    ? "Распознаём…"
                    : clip
                      ? "Записать ещё раз"
                      : "Записать голос"}
              </button>
            )}
          </div>
          {state === "recording" && (
            <progress
              max={12}
              value={seconds}
              aria-label="Длительность записи"
            />
          )}
          {clip && <Playback buffer={clip} />}
          <div className="feedback" aria-live="polite">
            {err && <p className="alert">{err}</p>}
            {result !== null &&
              (result ? (
                <>
                  <p>Распознано «{result}»</p>
                  <strong>
                    Совпало {good.size} из {expected.length}
                  </strong>
                  {missing.length > 0 ? (
                    <div className="tricky">
                      Повторите отдельно{" "}
                      {[...new Set(missing)].map((word) => (
                        <Speak
                          key={word}
                          text={word}
                          label={word}
                          variant="link"
                        />
                      ))}
                    </div>
                  ) : spoken.length > expected.length ? (
                    <p>Слышны дополнительные слова. Сравните записи.</p>
                  ) : (
                    <p>
                      Все слова на месте. Сравните ритм и интонацию с образцом.
                    </p>
                  )}
                </>
              ) : (
                <p>Речь не распознана. Попробуйте ещё раз в тихом месте.</p>
              ))}
          </div>
        </div>
        {item.tip && (
          <div className="sound-tip">
            <Lightbulb size={20} />
            <div>
              <h3>На что обратить внимание</h3>
              <p>{item.tip}</p>
            </div>
            <Speak
              text={item.focus}
              disabled={locked}
              name={"Послушать " + item.focus}
            />
          </div>
        )}
        {item.example && (
          <div className="sound-tip">
            <BookA size={20} />
            <div>
              <h3>Пример в контексте</h3>
              <p lang="en">{item.example}</p>
            </div>
            <Speak text={item.example} disabled={locked} />
          </div>
        )}
        <div className="split stepper">
          <button
            className="link"
            disabled={index === 0 || locked}
            onClick={() => move(index - 1)}
          >
            <ArrowLeft size={17} />
            Назад
          </button>
          <button
            className="link"
            disabled={locked}
            onClick={() => move(index + 1)}
          >
            {index === total - 1
              ? "К началу"
              : personal
                ? "Следующее слово"
                : "Следующая фраза"}
            <ArrowRight size={17} />
          </button>
        </div>
      </section>
      <small className="footnote">
        Запись до 12 секунд. Сравниваем порядок слов по распознанному тексту.
        Оценивать акцент и интонацию лучше на слух.
      </small>
    </div>
  );
}

export function Practice() {
  const { d, path } = useApp();
  const [group, pick] = useState(path[1] ? topics.length : 0);
  const [index, select] = useState(() =>
    Math.max(
      0,
      d.cards.findIndex((c) => String(c.id) === path[1]),
    ),
  );
  const [done, setDone] = useState(new Set<string>());
  const personal = group === topics.length;
  const items: Drill[] = personal
    ? d.cards.map((c) => ({
        text: c.term,
        ru: c.translation,
        example: c.example,
        focus: c.term,
        tip: "",
      }))
    : topics[group].items;
  const i = index < items.length ? index : 0;
  const item = items[i];
  function move(n: number) {
    stopVoice();
    select(n % items.length);
  }
  return (
    <>
      <Title>Произношение</Title>
      <div className="tabs subnav topic-tabs">
        {[...topics.map((t) => t.title), "Мои слова"].map((n, g) => (
          <button
            key={n}
            aria-pressed={group === g}
            onClick={() => {
              stopVoice();
              pick(g);
              select(0);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {item ? (
        <div className="practice-grid">
          <Rehearse
            key={item.text}
            item={item}
            index={i}
            total={items.length}
            personal={personal}
            mark={() => setDone((old) => new Set([...old, item.text]))}
            move={move}
          />
          <aside className="panel track-list">
            <div className={"track-art scene" + group}>
              <div
                className={
                  "art " + (group === 0 || personal ? "coast" : "print")
                }
              />
            </div>
            <h3>{personal ? "Мои слова" : topics[group].title}</h3>
            <div className="playlist">
              {items.map((ex, j) => (
                <button
                  key={j}
                  className="track"
                  aria-current={i === j ? "step" : undefined}
                  onClick={() => move(j)}
                >
                  <span>
                    {i === j ? (
                      <AudioLines size={17} />
                    ) : done.has(ex.text) ? (
                      <Check size={17} />
                    ) : (
                      String(j + 1).padStart(2, "0")
                    )}
                  </span>
                  <span lang="en">{ex.text}</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      ) : (
        <Empty>
          <p>
            Добавьте слова в свой словарь, чтобы тренировать их произношение.
          </p>
          <a className="link" href="#read">
            Перейти к чтению
          </a>
        </Empty>
      )}
    </>
  );
}

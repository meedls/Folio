import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  BookOpen,
  Bookmark,
  Clock3,
  Plus,
  SlidersHorizontal,
  Upload,
  FileText,
  Check,
  Trash2,
  X,
  ChevronDown,
  Type,
  BookMarked,
  Headphones,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  RotateCcw,
  LoaderCircle,
  Languages,
} from "lucide-react";
import {
  armReader,
  pauseVoice,
  playVoice,
  sentences,
  Speak,
  stopVoice,
  takeAutoplay,
  useVoice,
  VoiceControls,
} from "./voice";
import parallel from "./parallel.json";
import {
  api,
  Back,
  Empty,
  form,
  error,
  Level,
  LevelField,
  levels,
  Modal,
  plural,
  SearchBox,
  Title,
  useApp,
  type Story,
} from "./core";

function Art({ index }: { index: number }) {
  if (index < 0)
    return (
      <div className="art paper">
        <FileText size={54} />
      </div>
    );
  if (index === 0) return <div className="art coast" />;
  return (
    <div
      className="art print"
      style={{
        backgroundPosition:
          ((index - 1) % 2 ? "99.8%" : "0.2%") +
          " " +
          [0.2, 50, 99.8][Math.floor((index - 1) / 2)] +
          "%",
      }}
    />
  );
}
function BookmarkButton({ t }: { t: Story }) {
  const { change, busy } = useApp();
  return (
    <button
      disabled={busy}
      className={"mark " + (t.favorite ? "marked" : "")}
      aria-pressed={t.favorite}
      aria-label={t.favorite ? "Убрать из избранного" : "В избранное"}
      onClick={() =>
        change("texts/" + t.id, { favorite: !t.favorite }, "PATCH")
      }
    >
      <Bookmark size={18} fill={t.favorite ? "currentColor" : "none"} />
    </button>
  );
}
function Meta({ t }: { t: Story }) {
  return (
    <div className="meta">
      <Level value={t.level} />
      <span>{t.category}</span>
      <i />
      <span className="inline-flex items-center gap-1.5">
        <Clock3 size={15} />
        {Math.ceil(t.count / 55)} мин
      </span>
    </div>
  );
}
function Banner({ t }: { t: Story }) {
  const { go } = useApp();
  const percent = Math.round((t.page / t.total) * 100),
    resume = !!t.last && percent < 100;
  return (
    <section className={"feature " + (t.cover !== 0 ? "alt" : "")}>
      <Art index={t.cover} />
      <div className="feature-copy">
        <div className="eyebrow">
          <BookOpen size={17} />
          {resume ? "Продолжить чтение" : "Выбор редакции"}
        </div>
        <h2 lang="en">{t.title}</h2>
        <Meta t={t} />
        {resume && (
          <div className="progressline">
            <progress value={percent} max={100} />
            <span>{percent}%</span>
          </div>
        )}
        <div className="feature-actions">
          <a className="primary" href={"#read/" + t.id}>
            {resume ? "Продолжить" : "Читать"}
            <ArrowRight size={18} />
          </a>
          <button
            className="link"
            onClick={() => {
              armReader(t.id);
              go("read/" + t.id);
            }}
          >
            <Headphones size={18} />
            Слушать
          </button>
        </div>
      </div>
    </section>
  );
}
function UploadStory({ close }: { close: () => void }) {
  const { change, go, busy } = useApp();
  const [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [err, setErr] = useState("");
  async function file(f?: File) {
    if (!f) return;
    if (f.size > 500000 || !/\.(txt|srt|vtt)$/i.test(f.name)) {
      setErr("Выберите файл TXT, SRT или VTT до 500 КБ");
      return;
    }
    try {
      const text = await f.text();
      if (text.includes("�") || text.length > 120000)
        throw Error(
          "Проверьте кодировку UTF-8 и размер текста. Максимум 120 000 символов.",
        );
      setBody(text);
      setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 120));
      setErr("");
    } catch (e) {
      setErr(error(e));
    }
  }
  return (
    <Modal title="Добавить текст" close={close}>
      <form
        onSubmit={async (e) => {
          const res = await change("texts", form(e));
          if (res) {
            close();
            go("read/" + res.id);
          }
        }}
      >
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void file(e.dataTransfer.files[0]);
          }}
        >
          <Upload size={23} />
          Выбрать файл или перетащить сюда<small>TXT, SRT, VTT · UTF-8</small>
          <input
            type="file"
            accept=".txt,.srt,.vtt"
            className="sr-only"
            onChange={(e) => file(e.target.files?.[0])}
          />
        </label>
        {err && <p className="alert">{err}</p>}
        <div className="flex items-end gap-3">
          <label className="flex-1">
            Название
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              name="title"
              required
              maxLength={120}
            />
          </label>
          <LevelField />
        </div>
        <label>
          Текст на английском
          <textarea
            rows={7}
            name="body"
            value={body}
            maxLength={120000}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Или вставьте текст сюда…"
            required
          />
        </label>
        <button className="primary" disabled={busy}>
          Сохранить и читать <ArrowRight size={17} />
        </button>
      </form>
    </Modal>
  );
}
export function Library() {
  const { d } = useApp();
  const [upload, setUpload] = useState(false),
    [tab, setTab] = useState(0),
    [q, setQ] = useState(""),
    [filters, setFilters] = useState(false),
    [level, setLevel] = useState(""),
    [category, setCategory] = useState("");
  const tabs = ["Все тексты", "Мои тексты", "Избранное"];
  const featured =
    d.texts
      .filter((t) => t.last && t.page < t.total)
      .sort((a, b) => b.last!.localeCompare(a.last!))[0] ||
    d.texts.find((t) => !t.mine && !t.page) ||
    d.texts[0];
  const showFeature = tab === 0 && !q && !level && !category;
  const items = d.texts
    .filter(
      (t) =>
        !(showFeature && featured === t) &&
        (!level || t.level === level) &&
        (!category || t.category === category) &&
        (!tab || (tab === 1 ? t.mine : t.favorite)) &&
        t.title.toLowerCase().includes(q.trim().toLowerCase()),
    )
    .sort(
      (a, b) => Number(b.mine) - Number(a.mine) || (a.mine ? b.id - a.id : 0),
    );
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setFilters(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilters(false);
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", key);
    };
  }, []);
  function reset() {
    setQ("");
    setLevel("");
    setCategory("");
    setFilters(false);
  }
  return (
    <>
      <Title
        action={
          <button className="primary add" onClick={() => setUpload(true)}>
            <Plus size={19} />
            Добавить текст
          </button>
        }
      >
        Библиотека
      </Title>
      {showFeature && featured && <Banner t={featured} />}
      <div className="catalog">
        <div className="tabs">
          {tabs.map((name, i) => (
            <button
              key={i}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                reset();
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="controls">
          <SearchBox value={q} set={setQ} placeholder="Поиск по названию" />
          <div className="relative" ref={ref}>
            <button
              className="outline filter"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal size={17} />
              Фильтры
              {level || category ? (
                <b className="counter">
                  {Number(!!level) + Number(!!category)}
                </b>
              ) : (
                <ChevronDown size={15} />
              )}
            </button>
            {filters && (
              <div className="popover filterbox stack">
                <label>
                  Уровень
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                  >
                    <option value="">Все уровни</option>
                    {levels.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Категория
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">Все категории</option>
                    {[...new Set(d.texts.map((t) => t.category))].map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <div className="flex justify-between">
                  <button className="link" onClick={reset}>
                    Сбросить
                  </button>
                  <button className="primary" onClick={() => setFilters(false)}>
                    Готово
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="shelf">
        {items.map((t) => (
          <article key={t.id} className="book">
            <a href={"#read/" + t.id}>
              <div className="jacket">
                <Art index={t.cover} />
              </div>
              <div className="caption">
                <Meta t={t} />
                <h3 lang="en">{t.title}</h3>
                <div className="bookfoot">
                  {t.page === t.total ? (
                    <span className="done flex gap-1">
                      <Check size={16} />
                      Прочитано
                    </span>
                  ) : t.page > 0 ? (
                    <span>
                      Прочитано {Math.round((100 * t.page) / t.total)}%
                    </span>
                  ) : (
                    <span>{plural(t.count, ["слово", "слова", "слов"])}</span>
                  )}
                  <ArrowRight size={18} />
                </div>
              </div>
            </a>
            <BookmarkButton t={t} />
          </article>
        ))}
      </div>
      {!items.length && (
        <Empty>
          {q || level || category ? (
            <>
              <p>Тексты не найдены</p>
              <button className="link" onClick={reset}>
                Сбросить поиск и фильтры
              </button>
            </>
          ) : tab === 1 ? (
            <>
              <p>Здесь появятся ваши тексты и субтитры.</p>
              <button className="link" onClick={() => setUpload(true)}>
                Добавить первый текст
              </button>
            </>
          ) : (
            <>
              <BookMarked />
              <p>Нажмите на закладку на обложке, чтобы сохранить текст.</p>
            </>
          )}
        </Empty>
      )}
      {upload && <UploadStory close={() => setUpload(false)} />}
    </>
  );
}

type Selection = { term: string; example: string; x: number; y: number };
function Translate({ item, close }: { item: Selection; close: () => void }) {
  const { d, change, translation, busy } = useApp();
  const stored = d.cards.find((c) => c.term === item.term);
  const [value, setValue] = useState(stored?.translation || ""),
    [loading, setLoading] = useState(!stored),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!stored)
      api<{ translation: string }>("translate", { term: item.term })
        .then((r) => {
          if (alive) {
            setValue(r.translation);
            setFailed(!r.translation);
          }
        })
        .catch(() => {
          if (alive) setFailed(true);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    return () => {
      alive = false;
    };
  }, [item.term, stored]);
  const left = Math.max(12, Math.min(innerWidth - 332, item.x - 160));
  return (
    <div
      className="translate panel stack"
      role="dialog"
      aria-label="Перевод"
      style={{
        left,
        top:
          item.y + 310 > innerHeight ? Math.max(10, item.y - 320) : item.y + 10,
      }}
    >
      <div className="flex items-center gap-1">
        <h3 lang="en">{item.term}</h3>
        <Speak text={item.term} />
        <button className="icon ml-auto" aria-label="Закрыть" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {loading ? (
        <p>Переводим…</p>
      ) : stored ? (
        <>
          <p>{value}</p>
          <a className="link flex gap-2" href="#words">
            <Check size={18} />В словаре
          </a>
        </>
      ) : (
        <>
          {failed && <small>Перевод недоступен. Введите свой вариант.</small>}
          <input
            aria-label="Перевод"
            placeholder="Ваш перевод"
            value={value}
            maxLength={200}
            onChange={(e) => setValue(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || !value.trim()}
            onClick={async () => {
              if (
                await change(
                  "words",
                  {
                    term: item.term,
                    translation: value,
                    example: item.example,
                  },
                  "POST",
                  "Слово добавлено в словарь",
                )
              )
                close();
            }}
          >
            <Plus size={18} />В словарь
          </button>
        </>
      )}
      <Speak text={item.example} label="Всё предложение" variant="link" />
      {translation && <small>Локальный словарь и MyMemory</small>}
    </div>
  );
}
function PageAudio({
  lines,
  storyId,
  position,
  setPosition,
}: {
  lines: string[];
  storyId: number;
  position: number;
  setPosition: (n: number) => void;
}) {
  const { toast } = useApp();
  const { owner, status } = useVoice();
  const active = owner === "reader";
  const loading = active && status === "loading";
  const playing = active && status === "playing";
  function play(start: number) {
    playVoice("reader", lines, toast, {
      start,
      onLine: setPosition,
      onFinish: () => setPosition(0),
    });
  }
  useEffect(() => {
    if (takeAutoplay(storyId)) play(0);
    return () => stopVoice("reader");
  }, []);
  return (
    <div className="listenbar">
      <div className="transport">
        <button
          className="icon"
          aria-label="Предыдущее предложение"
          disabled={!position}
          onClick={() => play(position - 1)}
        >
          <SkipBack size={17} />
        </button>
        <button
          className="primary"
          onClick={() =>
            loading ? stopVoice() : active ? pauseVoice() : play(position)
          }
        >
          {loading ? (
            <LoaderCircle className="spin" size={18} />
          ) : playing ? (
            <Pause size={17} />
          ) : (
            <Play size={17} />
          )}
          {loading
            ? "Отмена"
            : playing
              ? "Пауза"
              : active
                ? "Продолжить"
                : "Слушать"}
        </button>
        <button
          className="icon"
          aria-label="Следующее предложение"
          disabled={position >= lines.length - 1}
          onClick={() => play(position + 1)}
        >
          <SkipForward size={17} />
        </button>
        <button
          className="icon"
          title="Повторить предложение"
          aria-label="Повторить предложение"
          onClick={() => play(position)}
        >
          <RotateCcw size={17} />
        </button>
        <small title="Предложение">
          {position + 1} / {lines.length}
        </small>
      </div>
      <VoiceControls />
    </div>
  );
}
export function Reader() {
  const { d, path, change, go, busy, translation } = useApp();
  const t = d.texts.find((x) => x.id === Number(path[1]));
  const [pages, setPages] = useState<string[]>([]),
    [err, setErr] = useState(""),
    [item, select] = useState<Selection | null>(null),
    [size, setSize] = useState(1),
    [remove, ask] = useState(false);
  const [page, setPage] = useState(t && t.page < t.total ? t.page : 0);
  const [position, setPosition] = useState(0);
  const [bilingual, toggle] = useState(
    localStorage.getItem("folio-parallel") === "true",
  );
  const { owner } = useVoice();
  const highlight = owner === "reader";
  useEffect(() => {
    if (!highlight) return;
    const active = document.querySelector(".current-line");
    const rect = active?.getBoundingClientRect();
    if (rect && (rect.top < 130 || rect.bottom > window.innerHeight - 30)) {
      active?.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  }, [position, highlight]);
  useEffect(() => {
    if (!t) return;
    let alive = true;
    api<{ pages: string[] }>("texts/" + t.id)
      .then((r) => {
        if (alive) setPages(r.pages);
      })
      .catch((e) => setErr(error(e)));
    if (t.page < t.total)
      void change("texts/" + t.id, { page: t.page }, "PATCH");
    const out = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".translate,.token")) select(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") select(null);
    };
    const hide = () => {
      if (!document.activeElement?.closest(".translate input")) select(null);
    };
    window.addEventListener("pointerdown", out);
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide);
    return () => {
      alive = false;
      window.removeEventListener("pointerdown", out);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("resize", hide);
      window.removeEventListener("scroll", hide);
    };
  }, [t?.id]);
  if (!t) return <Back to="read">К библиотеке</Back>;
  async function turn(next: number) {
    stopVoice();
    if (await change("texts/" + t!.id, { page: next }, "PATCH")) {
      select(null);
      setPage(next);
      setPosition(0);
      window.scrollTo(0, 0);
    }
  }
  const content = pages[page];
  const lines: string[] = [];
  const paras = content?.split("\n\n").map((para) =>
    sentences(para).map((sentence) => {
      const index = /[a-z]/i.test(sentence) ? lines.push(sentence) - 1 : -1;
      return { sentence, index };
    }),
  );
  const ru = t.mine ? undefined : parallel[t.cover];
  return (
    <div className="reading narrow">
      <div className="split">
        <Back to="read">Библиотека</Back>
        <div className="flex gap-2 items-center">
          <button
            className="icon"
            aria-label="Размер текста"
            title="Размер текста"
            onClick={() => setSize((size + 1) % 3)}
          >
            <Type size={20} />
          </button>
          <BookmarkButton t={t} />
          {t.mine && (
            <button
              className="icon"
              title="Удалить текст"
              aria-label="Удалить текст"
              onClick={() => ask(true)}
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>
      <div className="panel sheet">
        <Meta t={t} />
        <h1 lang="en">{t.title}</h1>
        {page >= t.total ? (
          <Empty>
            <Check />
            <p>Текст прочитан</p>
            <button className="link" onClick={() => turn(0)}>
              Прочитать снова
            </button>
            <a className="primary" href="#cards">
              Повторить слова
            </a>
          </Empty>
        ) : content && paras ? (
          <>
            {lines.length > 0 && (
              <PageAudio
                key={page}
                lines={lines}
                storyId={t.id}
                position={position}
                setPosition={setPosition}
              />
            )}
            <small>
              Нажмите на слово, чтобы увидеть перевод.
              {ru && (
                <button
                  className="link inline-translate"
                  aria-pressed={bilingual}
                  onClick={() => {
                    localStorage.setItem("folio-parallel", String(!bilingual));
                    toggle(!bilingual);
                  }}
                >
                  <Languages size={16} />{" "}
                  {bilingual ? "Скрыть перевод" : "Показать перевод"}
                </button>
              )}
              {translation && t.mine
                ? " Незнакомые слова по одному отправляются в MyMemory."
                : ""}
            </small>
            <div
              className="prose"
              lang="en"
              style={{ fontSize: [19, 23, 27][size] }}
            >
              {paras.map((para, i) => (
                <p key={i}>
                  {para.map(({ sentence, index }, k) => (
                    <span
                      key={k}
                      className={
                        highlight && position === index ? "current-line" : ""
                      }
                    >
                      {k > 0 ? " " : ""}
                      {sentence
                        .split(/([a-zA-ZéÉ]+(?:['’-][a-zA-ZéÉ]+)*)/g)
                        .map((w, j) =>
                          j % 2 && w.length <= 80 ? (
                            <button
                              key={j}
                              className={
                                "token " +
                                (w.toLowerCase() === item?.term
                                  ? "selected"
                                  : d.cards.some(
                                        (c) => c.term === w.toLowerCase(),
                                      )
                                    ? "known"
                                    : "")
                              }
                              onClick={(e) => {
                                stopVoice();
                                const rect =
                                  e.currentTarget.getBoundingClientRect();
                                select({
                                  term: w.toLowerCase(),
                                  example: sentence.trim().slice(0, 500),
                                  x: rect.left + rect.width / 2,
                                  y: rect.bottom,
                                });
                              }}
                            >
                              {w}
                            </button>
                          ) : (
                            w
                          ),
                        )}
                    </span>
                  ))}
                  {bilingual && ru && (
                    <span className="parallel" lang="ru">
                      {ru[page * 2 + i]}
                    </span>
                  )}
                </p>
              ))}
            </div>
            <div className="split paging">
              <button
                className="icon"
                aria-label="Предыдущая страница"
                disabled={busy || page === 0}
                onClick={() => turn(page - 1)}
              >
                <ArrowLeft size={20} />
              </button>
              <span>
                {page + 1} из {t.total}
              </span>
              <button
                className="primary"
                disabled={busy}
                onClick={() => turn(page + 1)}
              >
                {page + 1 === t.total ? "Завершить" : "Дальше"}
                <ArrowRight size={18} />
              </button>
            </div>
          </>
        ) : (
          <p>{err || "Загрузка…"}</p>
        )}
      </div>
      {item && (
        <Translate key={item.term} item={item} close={() => select(null)} />
      )}
      {remove && (
        <Modal title="Удалить текст?" close={() => ask(false)}>
          <p>Слова из текста останутся в вашем словаре.</p>
          <button
            className="danger primary"
            onClick={async () => {
              if (await change("texts/" + t.id, undefined, "DELETE"))
                go("read");
            }}
          >
            Удалить
          </button>
        </Modal>
      )}
    </div>
  );
}

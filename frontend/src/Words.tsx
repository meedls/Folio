import { Speak, VoiceControls } from "./voice";
import { useState } from "react";
import {
  ArrowRight,
  Check,
  Mic,
  Pencil,
  Plus,
  Headphones,
  Trash2,
} from "lucide-react";
import {
  api,
  date,
  Empty,
  error,
  form,
  Modal,
  plural,
  SearchBox,
  Title,
  useApp,
  type Card,
} from "./core";

function Editor({ card, close }: { card?: Card; close: () => void }) {
  const { change, busy, toast } = useApp();
  const [term, set] = useState(card?.term || ""),
    [meaning, update] = useState(card?.translation || ""),
    [loading, wait] = useState(false);
  const [message, setMessage] = useState("");
  async function lookup() {
    wait(true);
    setMessage("");
    try {
      const res = await api<{ translation: string }>("translate", { term });
      update(res.translation);
      if (!res.translation)
        setMessage("Перевод не найден. Введите свой вариант.");
    } catch (e) {
      setMessage(error(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={card ? "Изменить слово" : "Добавить слово"} close={close}>
      <form
        onSubmit={async (e) => {
          const res = await change("words", form(e));
          if (res) {
            close();
            toast("Слово сохранено");
          }
        }}
      >
        <label>
          Слово на английском
          <input
            name="term"
            placeholder="lighthouse"
            readOnly={!!card || loading}
            required
            maxLength={80}
            value={term}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="split">
          <span>Перевод</span>
          <button
            type="button"
            className="link"
            disabled={!term || loading}
            onClick={lookup}
          >
            {loading ? "Переводим…" : "Перевести"}
          </button>
        </div>
        <input
          aria-label="Перевод"
          name="translation"
          placeholder="маяк"
          value={meaning}
          onChange={(e) => update(e.target.value)}
          required
          maxLength={200}
        />
        {message && <small>{message}</small>}
        <label>
          Пример употребления
          <textarea
            name="example"
            rows={3}
            maxLength={500}
            defaultValue={card?.example}
          />
        </label>
        <button className="primary" disabled={busy || loading}>
          Сохранить
        </button>
      </form>
    </Modal>
  );
}
export function Dictionary() {
  const { d, change } = useApp();
  const [q, setQ] = useState(""),
    [edit, setEdit] = useState<Card | null | false>(false),
    [remove, ask] = useState<Card | null>(null);
  const items = d.cards.filter((c) =>
    (c.term + " " + c.translation)
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  const due = d.cards.filter((c) => c.due).length;
  return (
    <>
      <Title
        action={
          <button className="primary add" onClick={() => setEdit(null)}>
            <Plus size={18} />
            Добавить слово
          </button>
        }
      >
        Словарь
      </Title>
      <div className="split wrap mb-5">
        <SearchBox value={q} set={setQ} placeholder="Слово или перевод" />
        <VoiceControls />
        <div className="flex items-center flex-wrap gap-5">
          <a className="link" href="#cards/listen">
            <Headphones size={17} />
            Диктант
          </a>
          {due > 0 && (
            <a className="link" href="#cards">
              Повторить {plural(due, ["слово", "слова", "слов"])}
              <ArrowRight size={17} />
            </a>
          )}
        </div>
      </div>
      {items.length ? (
        <div className="panel rows">
          {items.map((c) => (
            <div key={c.id} className="wordrow">
              <div className="flex items-center gap-1">
                <h3 lang="en">{c.term}</h3>
                <Speak text={c.term} />
              </div>
              <div>
                <p>{c.translation}</p>
                {c.example && (
                  <div className="example-row">
                    <small lang="en">{c.example}</small>
                    <Speak text={c.example} name="Прослушать пример" />
                  </div>
                )}
              </div>
              <small>{c.due ? "На сегодня" : date(c.next)}</small>
              <div>
                <a
                  className="icon"
                  title="Тренировать произношение"
                  aria-label={"Тренировать произношение " + c.term}
                  href={"#practice/" + c.id}
                >
                  <Mic size={17} />
                </a>
                <button
                  className="icon"
                  aria-label="Изменить"
                  onClick={() => setEdit(c)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="icon"
                  aria-label="Удалить"
                  onClick={() => ask(c)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty>
          {q
            ? "Ничего не найдено"
            : "Нажмите на слово в тексте и сохраните его перевод."}
          <a className="link" href="#read">
            Перейти в библиотеку
          </a>
        </Empty>
      )}
      {edit !== false && (
        <Editor card={edit || undefined} close={() => setEdit(false)} />
      )}
      {remove && (
        <Modal title={"Удалить «" + remove.term + "»?"} close={() => ask(null)}>
          <p>История повторений этой карточки будет сброшена.</p>
          <button
            className="danger primary"
            onClick={async () => {
              if (await change("words/" + remove.id, undefined, "DELETE"))
                ask(null);
            }}
          >
            Удалить из словаря
          </button>
        </Modal>
      )}
    </>
  );
}
const grades = ["Не помню", "Узнал", "Почти", "С трудом", "Помню", "Легко"];
export function Cards() {
  const { d, change, busy, path } = useApp();
  const listening = path[1] === "listen";
  const [shown, show] = useState(false);
  const due = d.cards.filter((c) => c.due);
  const next = d.cards.map((c) => c.next).sort()[0];
  const card = due[0];
  async function rate(quality: number) {
    if (await change("words/" + card.id + "/grade", { quality })) {
      show(false);
    }
  }
  return (
    <div className="narrow">
      <Title
        action={
          <a className="link" href="#words">
            Мой словарь <ArrowRight size={17} />
          </a>
        }
      >
        Карточки
      </Title>
      <div className="split wrap study-bar">
        <div className="tabs">
          <a href="#cards" aria-current={!listening ? "page" : undefined}>
            Повторение
          </a>
          <a href="#cards/listen" aria-current={listening ? "page" : undefined}>
            <Headphones size={17} />
            Диктант
          </a>
        </div>
        <VoiceControls />
      </div>
      {listening ? (
        <Dictation />
      ) : !card ? (
        <Empty>
          <Check />
          <h2>{next ? "На сегодня всё" : "Пока нет карточек"}</h2>
          <p>
            {next
              ? "Следующее повторение — " + date(next)
              : "Добавьте слова из библиотеки или словаря."}
          </p>
          <a className="primary" href="#read">
            К чтению
          </a>
        </Empty>
      ) : (
        <div className="panel flash stack">
          <div className="split">
            <small>
              {card.retry
                ? "Ещё раз"
                : card.repetitions
                  ? "Повторение"
                  : "Новое слово"}
            </small>
            <small>Осталось {due.length}</small>
          </div>
          <div className="center stack">
            <h1 lang="en">{card.term}</h1>
            <Speak text={card.term} />
            {card.example && (
              <blockquote lang="en">
                {card.example}
                <Speak text={card.example} name="Прослушать пример" />
              </blockquote>
            )}
            {shown && <h2>{card.translation}</h2>}
          </div>
          {!shown ? (
            <button className="primary self-center" onClick={() => show(true)}>
              Показать перевод
            </button>
          ) : (
            <>
              <p className="text-center">Насколько легко вы вспомнили слово?</p>
              <div className="ratings">
                {grades.map((label, i) => (
                  <button
                    key={i}
                    className="outline"
                    disabled={busy}
                    onClick={() => rate(i)}
                  >
                    <b>{i}</b>
                    {label}
                  </button>
                ))}
              </div>
              <small className="text-center">
                При оценке от 0 до 3 карточка вернётся в конце занятия.
              </small>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function shuffle(cards: Card[]) {
  const all = [...cards];
  for (let i = all.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [all[i], all[k]] = [all[k], all[i]];
  }
  return all.slice(0, 10);
}
function Dictation() {
  const { d, busy, change } = useApp();
  const [round, deal] = useState(() => shuffle(d.cards));
  const [index, step] = useState(0);
  const [guess, type] = useState("");
  const [correct, mark] = useState<boolean | null>(null);
  const [missed, miss] = useState<Card[]>([]);
  const card = round[index];
  function next() {
    type("");
    mark(null);
    step(index + 1);
  }
  function reset(items: Card[]) {
    deal(shuffle(items));
    step(0);
    type("");
    mark(null);
    miss([]);
  }
  async function check(value: string) {
    const res = await change("words/" + card.id + "/dictation", {
      guess: value,
    });
    if (res?.correct === undefined) return;
    mark(res.correct);
    if (!res.correct) miss((old) => [...old, card]);
  }
  if (!round.length)
    return (
      <Empty>
        Для диктанта нужны слова в словаре.
        <a className="link" href="#read">
          Перейти к чтению
        </a>
      </Empty>
    );
  if (!card)
    return (
      <div className="panel stack">
        <h2>
          Верно {round.length - missed.length} из {round.length}
        </h2>
        {!missed.length ? (
          <p>Все слова записаны без ошибок.</p>
        ) : (
          <>
            <p>Стоит потренировать</p>
            {missed.map((c) => (
              <div className="split" key={c.id}>
                <strong lang="en">{c.term}</strong>
                <span>{c.translation}</span>
                <Speak text={c.term} />
              </div>
            ))}
          </>
        )}
        <div className="flex flex-wrap gap-3">
          {missed.length > 0 && (
            <button className="primary" onClick={() => reset(missed)}>
              Повторить ошибки
            </button>
          )}
          <button className="outline" onClick={() => reset(d.cards)}>
            Новый диктант
          </button>
        </div>
      </div>
    );
  return (
    <section className="panel flash stack">
      <div className="split wrap">
        <strong>
          Слово {index + 1} из {round.length}
        </strong>
        <small>Без изменения интервалов SM-2</small>
      </div>
      <div className="stack center spell" key={card.id}>
        <h2>Какое слово вы слышите?</h2>
        <Speak text={card.term} label="Прослушать слово" variant="primary" />
        {correct === null ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void check(guess);
            }}
          >
            <input
              aria-label="Слово на слух"
              autoCapitalize="none"
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              value={guess}
              onChange={(e) => type(e.target.value)}
              placeholder="Напишите по-английски"
              maxLength={100}
            />
            <button className="outline" disabled={!guess.trim() || busy}>
              Проверить
            </button>
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                type("");
                void check("");
              }}
            >
              Не знаю
            </button>
          </form>
        ) : (
          <>
            <div role="status">
              <strong className={correct ? "done" : "alert"}>
                {correct
                  ? "Верно"
                  : guess
                    ? "Ваш ответ — " + guess
                    : "Запомните написание"}
              </strong>
              <h2 lang="en">{card.term}</h2>
              <p>{card.translation}</p>
            </div>
            {card.example && (
              <blockquote>
                {card.example}
                <Speak text={card.example} name="Прослушать пример" />
              </blockquote>
            )}
            <button className="primary" onClick={next}>
              {index + 1 === round.length ? "Итоги" : "Дальше"}
              <ArrowRight size={17} />
            </button>
          </>
        )}
      </div>
    </section>
  );
}

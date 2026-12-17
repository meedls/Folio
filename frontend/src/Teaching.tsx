import { useState, useRef, useEffect } from "react";
import { Speak } from "./voice";
import {
  ArrowRight,
  Plus,
  ChevronRight,
  ChartNoAxesColumn,
  Check,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import {
  Back,
  date,
  Empty,
  form,
  Level,
  LevelField,
  Modal,
  plural,
  roles,
  Title,
  useApp,
  type Attempt,
  type Course,
  type Lesson,
  type Role,
  type Task,
} from "./core";

const kinds = {
  choice: "Выбор ответа",
  fill: "Пропуск",
  writing: "Письменный ответ",
};
type Build = "course" | "lesson" | "task";
type Material =
  | { mode: "course"; item?: Course }
  | { mode: "lesson"; item?: Lesson }
  | { mode: "task"; item?: Task };
function Builder({ mode, item, close }: Material & { close: () => void }) {
  const { path, change, go, busy } = useApp();
  const [, cid, lid] = path;
  const task = mode === "task" ? item : undefined;
  const locked = !!task?.attempts.length;
  const [kind, pick] = useState<Task["kind"]>(task?.kind ?? "choice"),
    [opts, options] = useState(task?.options.length ? task.options : ["", ""]),
    [index, right] = useState(
      Math.max(0, task?.options.indexOf(task.answer ?? "") ?? 0),
    );
  const title = item
    ? locked
      ? "Пояснение к заданию"
      : {
          course: "Изменить курс",
          lesson: "Изменить урок",
          task: "Изменить задание",
        }[mode]
    : {
        course: "Новый курс",
        lesson: "Новый урок",
        task: "Новое задание",
      }[mode];
  const url = item
    ? mode + "s/" + item.id
    : {
        course: "courses",
        lesson: "courses/" + cid + "/lessons",
        task: "lessons/" + lid + "/tasks",
      }[mode];
  return (
    <Modal title={title} close={close}>
      <form
        className="material-editor"
        onSubmit={async (e) => {
          const raw = form(e);
          const body =
            locked && task
              ? {
                  kind: task.kind,
                  prompt: task.prompt,
                  options: task.options,
                  answer: task.answer,
                  explanation: raw.explanation,
                }
              : mode !== "task"
                ? raw
                : {
                    ...raw,
                    kind,
                    options: kind === "choice" ? opts : [],
                    answer: kind === "choice" ? opts[index] : raw.answer || "",
                  };
          const res = await change(
            url,
            body,
            item ? "PUT" : "POST",
            item ? "Изменения сохранены" : undefined,
          );
          if (res) {
            close();
            if (!item && mode !== "task")
              go("courses/" + (mode === "lesson" ? cid + "/" : "") + res.id);
          }
        }}
      >
        {mode !== "task" ? (
          <>
            <label>
              Название
              <input
                name="title"
                defaultValue={item?.title}
                maxLength={120}
                required
              />
            </label>
            {mode === "course" ? (
              <>
                <label>
                  Описание
                  <textarea
                    rows={4}
                    maxLength={1000}
                    name="description"
                    defaultValue={item?.description}
                  />
                </label>
                <LevelField value={item?.level} />
              </>
            ) : (
              <label>
                Материал урока
                <textarea
                  rows={7}
                  maxLength={20000}
                  name="content"
                  defaultValue={item?.content}
                />
              </label>
            )}
          </>
        ) : (
          <>
            {locked ? (
              <small>
                Ученики уже отвечали на это задание. Условие и правильный ответ
                сохранены.
              </small>
            ) : (
              <>
                <label>
                  Тип задания
                  <select
                    value={kind}
                    onChange={(e) => pick(e.target.value as Task["kind"])}
                  >
                    {Object.entries(kinds).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Условие
                  <textarea
                    name="prompt"
                    defaultValue={task?.prompt}
                    rows={3}
                    required
                    maxLength={2000}
                  />
                </label>
                {kind === "choice" ? (
                  <>
                    <small>Отметьте верный ответ кружком слева.</small>
                    {opts.map((value, i) => (
                      <div className="flex items-center gap-3" key={i}>
                        <input
                          type="radio"
                          checked={index === i}
                          onChange={() => right(i)}
                          aria-label={"Верный ответ " + (i + 1)}
                        />
                        <input
                          className="min-w-0 flex-1"
                          aria-label={"Вариант " + (i + 1)}
                          value={value}
                          onChange={(e) =>
                            options(
                              opts.map((s, j) =>
                                j === i ? e.target.value : s,
                              ),
                            )
                          }
                          required
                          maxLength={500}
                          placeholder={"Вариант " + (i + 1)}
                        />
                        {opts.length > 2 && (
                          <button
                            className="icon"
                            type="button"
                            aria-label={"Удалить вариант " + (i + 1)}
                            onClick={() => {
                              options(opts.filter((_, k) => k !== i));
                              if (index === i) right(0);
                              else if (index > i) right(index - 1);
                            }}
                          >
                            <X size={17} />
                          </button>
                        )}
                      </div>
                    ))}
                    {opts.length < 8 && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => options([...opts, ""])}
                      >
                        Добавить вариант
                      </button>
                    )}
                  </>
                ) : kind === "fill" ? (
                  <label>
                    Верный ответ
                    <input
                      name="answer"
                      defaultValue={task?.kind === "fill" ? task.answer : ""}
                      required
                      maxLength={500}
                    />
                  </label>
                ) : (
                  <small>
                    Оценку ставит преподаватель. Ученик также может запросить
                    комментарии других учеников.
                  </small>
                )}
              </>
            )}
            {kind !== "writing" && (
              <label>
                Пояснение после ответа
                <textarea
                  name="explanation"
                  defaultValue={task?.explanation}
                  rows={3}
                  maxLength={1000}
                  placeholder="Необязательно. Объясните правило или приведите пример."
                />
              </label>
            )}
          </>
        )}
        <div className="editor-save">
          <button className="primary" disabled={busy}>
            {item
              ? "Сохранить"
              : mode === "course"
                ? "Создать черновик"
                : "Добавить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function EditControls(props: Material & { item: Course | Lesson | Task }) {
  const { mode, item } = props;
  const { change, go, busy, path } = useApp();
  const [panel, set] = useState<"edit" | "remove">();
  const close = () => set(undefined);
  const noun = { course: "курс", lesson: "урок", task: "задание" }[mode];
  const hasWork =
    "lessons" in item
      ? item.lessons.some((l) => l.tasks.some((t) => t.attempts.length))
      : "tasks" in item
        ? item.tasks.some((t) => t.attempts.length)
        : item.attempts.length > 0;
  const locked = mode === "task" && hasWork;
  const label = locked ? "Изменить пояснение" : "Изменить " + noun;
  const remove = "Удалить " + noun;
  async function confirm() {
    if (await change(mode + "s/" + item.id, undefined, "DELETE", "Удалено")) {
      close();
      if (mode !== "task")
        go(mode === "course" ? "courses" : "courses/" + path[1]);
    }
  }
  return (
    <div className="edit-controls">
      {!("kind" in item && item.kind === "writing" && hasWork) && (
        <button
          className="link"
          onClick={() => set("edit")}
          disabled={busy}
          aria-label={label}
          title={label}
        >
          <Pencil size={16} /> {locked ? "Изменить пояснение" : "Изменить"}
        </button>
      )}
      {!hasWork && (
        <button
          className="icon"
          onClick={() => set("remove")}
          disabled={busy}
          aria-label={remove}
          title={remove}
        >
          <Trash2 size={17} />
        </button>
      )}
      {panel === "edit" && <Builder {...props} close={close} />}
      {panel === "remove" && (
        <Modal title={remove + "?"} close={close}>
          <p className="removal-text">
            {"prompt" in item ? item.prompt : item.title}
          </p>
          <small>
            {
              {
                course: "Вместе с курсом удалятся все его уроки и задания.",
                lesson:
                  "Задания урока тоже удалятся. Курс без уроков вернётся в черновики.",
                task: "Восстановить задание после удаления не получится.",
              }[mode]
            }
          </small>
          <div className="flex gap-3 flex-wrap">
            <button className="outline" disabled={busy} onClick={close}>
              Отмена
            </button>
            <button
              className="danger primary"
              disabled={busy}
              onClick={confirm}
            >
              Удалить
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Result({ a }: { a: Attempt }) {
  return (
    <div className="result stack">
      <small>
        {a.student || "Ваш ответ"} · {date(a.created)}
      </small>
      <p>{a.answer}</p>
      <strong className={a.correct == null ? "" : a.correct ? "done" : "alert"}>
        {a.correct == null
          ? "Ожидает проверки"
          : a.correct
            ? "Верно"
            : "Есть ошибка"}
      </strong>
      {a.reviews.map((r, i) => (
        <p key={i}>
          <b>{r.teacher ? "Преподаватель" : "Ученик"}</b> — {r.comment}
        </p>
      ))}
    </div>
  );
}
function OptionAudio({ text }: { text: string }) {
  return /[a-z]/i.test(text) && !/[а-яё]/i.test(text) ? (
    <Speak text={text} />
  ) : null;
}
function Exercise({ t, num }: { t: Task; num: number }) {
  const { d, change, busy, path } = useApp();
  const selected = Number(path[3]) === t.id;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) {
      ref.current?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: "start" });
    }
  }, [selected]);
  const [retry, set] = useState(false);
  const a = t.attempts[0];
  const student = d.user.role === "student";
  return (
    <article
      ref={ref}
      tabIndex={-1}
      className={"panel stack" + (selected ? " selected-task" : "")}
    >
      <div className="split wrap">
        <small>
          {num}. {kinds[t.kind]}
        </small>
        {!student && <EditControls mode="task" item={t} />}
      </div>
      <strong className="whitespace-pre-line text-lg">{t.prompt}</strong>
      {!student ? (
        <>
          {t.options.map((o) => (
            <div className="choice-row" key={o}>
              <p className={o === t.answer ? "done" : ""}>
                {o === t.answer ? "✓ " : ""}
                {o}
              </p>
              <OptionAudio text={o} />
            </div>
          ))}
          {t.kind === "fill" && <p>Верный ответ — {t.answer}</p>}
          {t.explanation && <p>{t.explanation}</p>}
        </>
      ) : !a || retry ? (
        <form
          onSubmit={async (e) => {
            const data = form(e);
            if (
              await change("tasks/" + t.id + "/submit", {
                answer: data.answer,
                shared: !!data.shared,
              })
            )
              set(false);
          }}
        >
          {t.kind === "choice" ? (
            t.options.map((o) => (
              <div className="choice-row" key={o}>
                <label className="choice">
                  <input type="radio" name="answer" value={o} required />
                  {o}
                </label>
                <OptionAudio text={o} />
              </div>
            ))
          ) : t.kind === "fill" ? (
            <input
              placeholder="Ваш ответ"
              name="answer"
              required
              maxLength={500}
            />
          ) : (
            <>
              <textarea
                name="answer"
                rows={4}
                placeholder="Ответ на английском"
                required
                maxLength={4000}
              />
              <label className="choice">
                <input type="checkbox" name="shared" />
                Показать ответ другим ученикам для взаимопроверки без имени
              </label>
            </>
          )}
          <button disabled={busy} className="primary self-start">
            {t.kind === "writing" ? "Отправить" : "Проверить ответ"}
          </button>
        </form>
      ) : (
        <>
          <Result a={a} />
          {t.explanation && (
            <div className="explanation">
              <strong>Разбор ответа</strong>
              <p>{t.explanation}</p>
            </div>
          )}
          {a.correct !== null && (
            <button className="link self-start" onClick={() => set(true)}>
              Ответить ещё раз
            </button>
          )}
        </>
      )}
      {t.attempts.length > (student ? 1 : 0) && (
        <details>
          <summary>
            {student ? "Предыдущие попытки" : "Ответы учеников"} (
            {t.attempts.length - (student ? 1 : 0)})
          </summary>
          {t.attempts.slice(student ? 1 : 0).map((a) => (
            <Result key={a.id} a={a} />
          ))}
        </details>
      )}
    </article>
  );
}
export function Courses() {
  const { d, path, change, busy } = useApp();
  const [mode, build] = useState<Build>();
  const edit = d.user.role !== "student";
  const course = d.courses.find((c) => c.id === Number(path[1]));
  const lesson = course?.lessons.find((l) => l.id === Number(path[2]));
  const type = lesson ? "task" : course ? "lesson" : "course";
  const add = edit ? (
    <button className="primary add" onClick={() => build(type)}>
      <Plus size={18} />
      {lesson ? "Задание" : course ? "Урок" : "Создать курс"}
    </button>
  ) : null;
  const complete = (t: Task) => t.attempts[0]?.correct === true;
  const next =
    course && lesson
      ? course.lessons[course.lessons.indexOf(lesson) + 1]
      : undefined;
  return (
    <>
      {mode && <Builder mode={mode} close={() => build(undefined)} />}
      {!course ? (
        <>
          <Title action={add}>Курсы</Title>
          {edit && (
            <div className="mb-6">
              <a href="#progress" className="link">
                <ChartNoAxesColumn size={18} />
                Результаты учеников
              </a>
            </div>
          )}
          <div className="coursegrid">
            {d.courses.map((c) => {
              const tasks = c.lessons.flatMap((l) => l.tasks);
              return (
                <a className="panel stack" href={"#courses/" + c.id} key={c.id}>
                  <div className="flex items-center gap-3">
                    <Level value={c.level} />
                    <small>
                      {plural(c.lessons.length, ["урок", "урока", "уроков"])}
                      {edit && (c.published ? " · Опубликован" : " · Черновик")}
                    </small>
                  </div>
                  <h2>{c.title}</h2>
                  <p>{c.description}</p>
                  <div className="split mt-auto">
                    <small>
                      {edit
                        ? plural(tasks.length, [
                            "задание",
                            "задания",
                            "заданий",
                          ])
                        : "Выполнено " +
                          tasks.filter(complete).length +
                          " из " +
                          tasks.length}
                    </small>
                    <ArrowRight size={20} />
                  </div>
                </a>
              );
            })}
          </div>
          {!d.courses.length && (
            <Empty>
              {edit
                ? "Создайте первый курс и добавьте урок."
                : "Пока нет опубликованных курсов."}
            </Empty>
          )}
        </>
      ) : (
        <div className="narrow">
          <Back to={lesson ? "courses/" + course.id : "courses"}>
            {lesson ? course.title : "Курсы"}
          </Back>
          <div className="mt-4">
            <Title action={add}>{lesson?.title || course.title}</Title>
          </div>
          {lesson ? (
            <div className="stack">
              {edit && (
                <div className="split wrap lesson-tools">
                  <small>
                    {plural(lesson.tasks.length, [
                      "задание",
                      "задания",
                      "заданий",
                    ])}
                  </small>
                  <EditControls mode="lesson" item={lesson} />
                </div>
              )}
              {lesson.content && (
                <p className="material whitespace-pre-line">{lesson.content}</p>
              )}
              {lesson.tasks.map((t, i) => (
                <Exercise key={t.id} t={t} num={i + 1} />
              ))}
              {!lesson.tasks.length && <Empty>В уроке пока нет заданий.</Empty>}
              <div className="split wrap">
                <Back to={"courses/" + course.id}>К списку уроков</Back>
                {next && (
                  <a
                    className="link"
                    href={"#courses/" + course.id + "/" + next.id}
                  >
                    Следующий урок <ArrowRight size={17} />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="stack">
              <p>{course.description}</p>
              {edit && (
                <div className="split wrap">
                  <div className="flex items-center gap-4 flex-wrap">
                    <strong>
                      {course.published ? "Опубликован" : "Черновик"}
                    </strong>
                    <EditControls mode="course" item={course} />
                  </div>
                  <button
                    className="outline"
                    disabled={busy || !course.lessons.length}
                    onClick={() =>
                      change(
                        "courses/" +
                          course.id +
                          "?published=" +
                          !course.published,
                        {},
                        "PATCH",
                      )
                    }
                  >
                    {course.published ? "Снять с публикации" : "Опубликовать"}
                  </button>
                </div>
              )}
              {!course.lessons.length && (
                <Empty>Добавьте первый урок, чтобы опубликовать курс.</Empty>
              )}
              {course.lessons.map((l, i) => (
                <a
                  key={l.id}
                  className="panel split"
                  href={"#courses/" + course.id + "/" + l.id}
                >
                  <div>
                    <small>
                      Урок {i + 1} ·{" "}
                      {!edit && l.tasks.length
                        ? "Выполнено " +
                          l.tasks.filter(complete).length +
                          " из " +
                          l.tasks.length
                        : plural(l.tasks.length, [
                            "задание",
                            "задания",
                            "заданий",
                          ])}
                    </small>
                    <h3 className="mt-2">{l.title}</h3>
                  </div>
                  {!edit && l.tasks.length > 0 && l.tasks.every(complete) ? (
                    <Check />
                  ) : (
                    <ChevronRight />
                  )}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
export function Review() {
  const { d, change, busy } = useApp();
  const student = d.user.role === "student";
  const [tab, setTab] = useState(0);
  const entries = d.queue.filter(
    (a) =>
      (student ? a.reviews.some((r) => r.mine) : a.correct !== null) === !!tab,
  );
  const own = d.courses.flatMap((c) =>
    c.lessons.flatMap((l) =>
      l.tasks
        .filter((t) => t.kind === "writing")
        .flatMap((t) => t.attempts.map((a) => ({ ...a, prompt: t.prompt }))),
    ),
  );
  return (
    <div className="narrow">
      <Title>{student ? "Взаимопроверка" : "Проверка работ"}</Title>
      <div className="tabs subnav">
        {(student
          ? ["На проверку", "Проверено", "Мои работы"]
          : ["На проверку", "Проверено"]
        ).map((s, i) => (
          <button key={i} aria-pressed={i === tab} onClick={() => setTab(i)}>
            {s}
          </button>
        ))}
      </div>
      <div className="stack">
        {tab === 2
          ? own.map((a) => (
              <div className="panel stack" key={a.id}>
                <strong>{a.prompt}</strong>
                <Result a={a} />
              </div>
            ))
          : entries.map((a) => (
              <article key={a.id} className="panel stack">
                <small>
                  {a.student || "Работа ученика"} · {a.lesson}
                </small>
                <strong>{a.prompt}</strong>
                {tab === 1 ? (
                  <Result a={a} />
                ) : (
                  <>
                    <blockquote>{a.answer}</blockquote>
                    <form
                      onSubmit={async (e) => {
                        const f = form(e);
                        await change(
                          "submissions/" + a.id + "/reviews",
                          {
                            comment: f.comment,
                            correct: student ? null : f.correct === "yes",
                          },
                          "POST",
                          "Отзыв сохранён",
                        );
                      }}
                    >
                      {!student && (
                        <label>
                          Оценка
                          <select name="correct" required defaultValue="">
                            <option disabled value="">
                              Выберите результат
                            </option>
                            <option value="yes">Верно</option>
                            <option value="no">Есть ошибка</option>
                          </select>
                        </label>
                      )}
                      <label>
                        Комментарий
                        <textarea
                          name="comment"
                          rows={3}
                          required
                          maxLength={2000}
                          placeholder="Что получилось и что можно улучшить?"
                        />
                      </label>
                      <button className="primary self-start" disabled={busy}>
                        Отправить отзыв
                      </button>
                    </form>
                  </>
                )}
              </article>
            ))}
        {!(tab === 2 ? own : entries).length && (
          <Empty>
            {tab === 2
              ? "Здесь будут ваши письменные ответы и отзывы."
              : "В этом разделе пока нет работ."}
            <a className="link" href="#courses">
              Открыть курсы
            </a>
          </Empty>
        )}
      </div>
    </div>
  );
}
export function Accounts() {
  const { d, busy, change } = useApp();
  return (
    <>
      <Title>Пользователи</Title>
      <div className="panel rows">
        {d.users.map((u) => (
          <div className="split wrap" key={u.id}>
            <div>
              <strong>
                {u.name}
                {!u.active && " · Отключён"}
              </strong>
              <p>
                <small>{u.email}</small>
              </p>
            </div>
            {u.demo || u.id === d.user.id ? (
              <small>
                {roles[u.role]}
                {u.demo && " · Демо"}
              </small>
            ) : (
              <div className="flex gap-2 flex-wrap">
                <select
                  aria-label={"Роль " + u.name}
                  value={u.role}
                  disabled={busy}
                  onChange={(e) =>
                    change(
                      "users/" + u.id,
                      { role: e.target.value, active: u.active },
                      "PATCH",
                      "Роль изменена",
                    )
                  }
                >
                  {(Object.keys(roles) as Role[]).map((r) => (
                    <option value={r} key={r}>
                      {roles[r]}
                    </option>
                  ))}
                </select>
                <button
                  className="outline"
                  disabled={busy}
                  onClick={() =>
                    change(
                      "users/" + u.id,
                      { role: u.role, active: !u.active },
                      "PATCH",
                    )
                  }
                >
                  {u.active ? "Отключить" : "Включить"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

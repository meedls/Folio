import {
  BarChart,
  CartesianGrid,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { date, Title, useApp } from "./core";
import { ArrowUpRight, Headphones, Mic } from "lucide-react";
export default function Progress() {
  const { d } = useApp();
  const tasks = d.courses.flatMap((c) =>
    c.lessons.flatMap((l) =>
      l.tasks.map((t) => ({
        ...t,
        url: "#courses/" + c.id + "/" + l.id + "/" + t.id,
      })),
    ),
  );
  const total = (key: "speech" | "dictations" | "spelled" | "reviews") =>
    d.week.reduce((sum, day) => sum + day[key], 0);
  const spoken = total("speech");
  const dictations = total("dictations");
  const attempts = tasks.flatMap((t) => t.attempts);
  const errors = tasks
    .map((t) => ({
      ...t,
      count: t.attempts.filter((a) => a.correct === false).length,
    }))
    .filter((t) => t.count)
    .sort((a, b) => b.count - a.count);
  const graded = attempts.filter((a) => a.correct !== null);
  const student = d.user.role === "student";
  const stats = [
    [d.texts.filter((t) => t.page === t.total).length, "Прочитано текстов"],
    [d.cards.length, "Слов в словаре"],
    [total("reviews"), "Повторений за неделю"],
  ];
  return (
    <div className="narrow stack">
      <Title>Мой прогресс</Title>
      <div className="panel counts">
        {stats.map(([value, name]) => (
          <div key={name}>
            <h2>{value}</h2>
            <small>{name}</small>
          </div>
        ))}
      </div>
      <div className="panel stack weekly">
        <h3>Практика за неделю</h3>
        <a href="#practice">
          <Mic size={19} />
          <div>
            Произношение
            <small>
              {spoken
                ? "Распознано записей — " + spoken
                : "Послушайте фразу и запишите свой голос"}
            </small>
          </div>
          <ArrowUpRight size={18} />
        </a>
        <a href={d.cards.length ? "#cards/listen" : "#words"}>
          <Headphones size={19} />
          <div>
            Диктант
            <small>
              {dictations
                ? "Слов без ошибок — " + total("spelled") + " из " + dictations
                : d.cards.length
                  ? "Проверьте, как вы пишете слова на слух"
                  : "Добавьте слова в словарь для первого диктанта"}
            </small>
          </div>
          <ArrowUpRight size={18} />
        </a>
      </div>
      <div className="panel stack">
        <h3>Карточки за неделю</h3>
        <div className="chart">
          <ResponsiveContainer width="100%" height={220} minWidth={0}>
            <BarChart data={d.week.map((d) => ({ ...d, day: date(d.day) }))}>
              <CartesianGrid vertical={false} stroke="#eee" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                width={30}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip cursor={{ fill: "#fafaf7" }} />
              <Bar
                dataKey="reviews"
                name="Повторения"
                fill="#287555"
                radius={[4, 4, 0, 0]}
                maxBarSize={38}
              />
              <Bar
                dataKey="errors"
                name="Ошибки"
                fill="#d8794a"
                radius={[4, 4, 0, 0]}
                maxBarSize={38}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <small>Зелёный — все повторения. Оранжевый — оценки от 0 до 2.</small>
      </div>
      <div className="panel stack">
        <h3>{student ? "Мои результаты" : "Результаты учеников"}</h3>
        <p>
          Верно {graded.filter((a) => a.correct).length} из {graded.length}{" "}
          проверенных ответов. Ожидают проверки —{" "}
          {attempts.length - graded.length}.
        </p>
        {errors.length > 0 && <strong>Ошибки по заданиям</strong>}
        {errors.map((t) => (
          <a className="split error-row" href={t.url} key={t.id}>
            <div>
              <small>{t.lesson}</small>
              <p>{t.prompt}</p>
            </div>
            <b className="alert">{t.count}</b>
            <ArrowUpRight size={18} />
          </a>
        ))}
        <a className="link" href="#courses">
          Открыть курсы
        </a>
      </div>
    </div>
  );
}

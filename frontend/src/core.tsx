import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X, Search, ChevronLeft } from "lucide-react";
export const roles = {
  student: "Ученик",
  teacher: "Преподаватель",
  admin: "Администратор",
};
export type Role = keyof typeof roles;
export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  demo: boolean;
};
export type Story = {
  id: number;
  title: string;
  level: string;
  count: number;
  cover: number;
  category: string;
  mine: boolean;
  total: number;
  page: number;
  favorite: boolean;
  last: string | null;
};
export type Card = {
  id: number;
  term: string;
  translation: string;
  example: string;
  due: boolean;
  next: string;
  retry: boolean;
  interval: number;
  repetitions: number;
};
export type Note = { comment: string; teacher: boolean; mine: boolean };
export type Attempt = {
  id: number;
  answer: string;
  correct: boolean | null;
  shared: boolean;
  student: string;
  reviews: Note[];
  created: string;
};
export type Task = {
  id: number;
  kind: "choice" | "fill" | "writing";
  prompt: string;
  answer?: string;
  explanation?: string;
  options: string[];
  attempts: Attempt[];
  lesson: string;
};
export type Lesson = {
  id: number;
  title: string;
  content: string;
  tasks: Task[];
};
export type Course = {
  id: number;
  title: string;
  description: string;
  published: boolean;
  level: string;
  lessons: Lesson[];
};
export type Data = {
  user: User;
  streak: number;
  cards: Card[];
  texts: Story[];
  week: {
    day: string;
    actions: number;
    reviews: number;
    errors: number;
    speech: number;
    dictations: number;
    spelled: number;
  }[];
  users: User[];
  courses: Course[];
  queue: (Attempt & { prompt: string; lesson: string })[];
};
export const levels = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const Context = createContext<{
  d: Data;
  go: (page: string) => void;
  path: string[];
  change: (
    path: string,
    body?: unknown,
    method?: string,
    message?: string,
  ) => Promise<{ id?: number; correct?: boolean } | null>;
  toast: (value: string) => void;
  busy: boolean;
  translation: boolean;
}>(null!);
export const useApp = () => useContext(Context);
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const token = localStorage.getItem("folio-token");
  const sound = body instanceof Blob;
  const r = await fetch("/api/" + path, {
    method,
    signal:
      path === "config" || path === "dashboard"
        ? AbortSignal.timeout(10000)
        : undefined,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      "Content-Type": sound ? "application/octet-stream" : "application/json",
    },
    body: sound ? body : JSON.stringify(body),
  }).catch((err) => {
    if (token) window.dispatchEvent(new Event("folio-unavailable"));
    throw err;
  });
  if (r.status === 401 && token === localStorage.getItem("folio-token"))
    window.dispatchEvent(new Event("signed-out"));
  const v = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      typeof v.detail === "string"
        ? v.detail
        : r.status === 422
          ? "Проверьте заполненные поля"
          : "Не удалось выполнить запрос",
    );
  return v;
}
export function error(e: unknown) {
  return e instanceof Error && !/fetch/i.test(e.message)
    ? e.message
    : "Сервер недоступен. Попробуйте ещё раз.";
}
export function form(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
}
export function date(iso: string) {
  return new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  });
}
export function plural(n: number, forms: string[]) {
  return (
    n +
    " " +
    forms[
      n % 100 > 10 && n % 100 < 20
        ? 2
        : n % 10 === 1
          ? 0
          : n % 10 >= 2 && n % 10 <= 4
            ? 1
            : 2
    ]
  );
}
export function Brand() {
  return (
    <a className="brand" href="#read">
      <img src="/folio.svg" width="38" alt="" />
      Folio
    </a>
  );
}
export function Back({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={"#" + to} className="back">
      <ChevronLeft size={17} />
      {children}
    </a>
  );
}
export function Title({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="heading">
      <h1>{children}</h1>
      {action}
    </div>
  );
}
export function Level({ value }: { value: string }) {
  return <span className={"level l" + value}>{value}</span>;
}
export function LevelField({ value = "A2" }: { value?: string }) {
  return (
    <label>
      Уровень
      <select name="level" defaultValue={value}>
        {levels.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </select>
    </label>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty panel">{children}</div>;
}
export function SearchBox({
  value,
  set,
  placeholder = "Поиск",
}: {
  value: string;
  set: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="searchbox">
      <Search size={18} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <button aria-label="Очистить" onClick={() => set("")}>
          <X size={16} />
        </button>
      )}
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const msg = useContext(Context);
  const [err, setErr] = useState("");
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    const listen = (e: Event) => {
      setErr((e as CustomEvent).detail);
      el.scrollTop = 0;
    };
    window.addEventListener("form-error", listen);
    return () => {
      window.removeEventListener("form-error", listen);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        if (msg?.busy) event.preventDefault();
        else close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !msg?.busy) close();
      }}
    >
      <div className="dialogbody">
        <div className="flex items-center justify-between gap-3">
          <h2>{title}</h2>
          <button
            className="icon"
            disabled={msg?.busy}
            aria-label="Закрыть"
            onClick={close}
          >
            <X size={21} />
          </button>
        </div>
        {err && (
          <p className="alert" role="alert">
            {err}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
}

import { createRoot } from "react-dom/client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  BookA,
  Layers,
  GraduationCap,
  MessagesSquare,
  ChevronDown,
  ChartNoAxesColumn,
  Mic,
  LogOut,
  Users,
  Menu,
  Check,
  Flame,
  Download,
  WifiOff,
} from "lucide-react";
import {
  api,
  Brand,
  Context,
  error,
  form,
  plural,
  roles,
  type Role,
  type Data,
} from "./core";
import { Library, Reader } from "./Reading";
import { Cards, Dictionary } from "./Words";
import { Practice } from "./Practice";
import { clearSpeechCache, stopVoice } from "./voice";
import { Courses, Review, Accounts } from "./Teaching";
import { InstallDialog, Offline } from "./Offline";
import { clearDeck, installState, saveDeck } from "./pwa";
import "@fontsource-variable/manrope";
import "@fontsource-variable/source-serif-4";
import "./style.css";
import "./audio.css";

const Progress = lazy(() => import("./Progress"));
const nav = [
  ["read", "Чтение", BookOpen],
  ["words", "Словарь", BookA],
  ["cards", "Карточки", Layers],
  ["practice", "Произношение", Mic],
  ["courses", "Курсы", GraduationCap],
  ["reviews", "Проверка", MessagesSquare],
] as const;
const labels: Record<string, string> = {
  ...Object.fromEntries(nav.map(([k, n]) => [k, n])),
  progress: "Прогресс",
  practice: "Произношение",
  admin: "Пользователи",
  offline: "Карточки офлайн",
};
type Config = { demo: boolean; translation: boolean };
function App() {
  const [config, setConfig] = useState<Config>();
  const [d, setData] = useState<Data>();
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState("");
  const [disconnected, setDisconnected] = useState(!navigator.onLine);
  const [signedIn, setSignedIn] = useState(
    () => !!localStorage.getItem("folio-token"),
  );
  const [installOpen, setInstallOpen] = useState(false);
  const [path, setPath] = useState(location.hash.slice(1) || "read");
  const [menu, setMenu] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const revision = useRef(0);
  const timer = useRef<number>(0);
  function toast(s: string) {
    setNotice(s);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(""), 3200);
  }
  function go(p: string) {
    location.hash = p;
    setMenu("");
  }
  function logout() {
    revision.current++;
    setInstallOpen(false);
    clearDeck();
    clearSpeechCache();
    localStorage.setItem("folio-token", "");
    setSignedIn(false);
    setData(undefined);
    setReady(true);
    go("read");
  }
  async function refresh() {
    const request = ++revision.current;
    const token = localStorage.getItem("folio-token");
    const next = await api<Data>("dashboard");
    if (
      request === revision.current &&
      token &&
      token === localStorage.getItem("folio-token")
    ) {
      saveDeck(token, next.cards);
      setDisconnected(false);
      setData(next);
    }
  }
  async function session(url: string, body: unknown = {}) {
    const res = await api<{ token: string }>(url, body);
    clearDeck();
    setData(undefined);
    clearSpeechCache();
    localStorage.setItem("folio-token", res.token);
    setSignedIn(true);
    await refresh();
    setReady(true);
    setMenu("");
    setFailure("");
  }
  async function start() {
    try {
      const c = await api<Config>("config");
      setConfig(c);
      const token = localStorage.getItem("folio-token");
      if (token) await refresh();
      else if (token === null && c.demo) await session("demo/student");
      setDisconnected(false);
      setFailure("");
      return true;
    } catch (e) {
      if (
        e instanceof TypeError ||
        (e instanceof DOMException && e.name === "TimeoutError")
      )
        setDisconnected(true);
      else {
        setDisconnected(false);
        if (localStorage.getItem("folio-token") !== "") setFailure(error(e));
      }
      return false;
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    const lost = () => setDisconnected(true);
    const sync = () => {
      if (
        !lock.current &&
        localStorage.getItem("folio-token") &&
        location.hash !== "#offline"
      )
        void refresh().catch((e) => toast(error(e)));
    };
    const accountChanged = (e: StorageEvent) => {
      if (e.key === "folio-token") location.reload();
    };
    const route = () => {
      setPath(location.hash.slice(1) || "read");
      setMenu("");
      window.scrollTo(0, 0);
      stopVoice();
      if (/^#(courses|reviews|progress|admin)/.test(location.hash)) sync();
    };
    const outside = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".popup-host")) setMenu("");
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu("");
    };
    window.addEventListener("signed-out", logout);
    window.addEventListener("offline", lost);
    window.addEventListener("folio-unavailable", lost);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("storage", accountChanged);
    window.addEventListener("hashchange", route);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", esc);
    void start();
    return () => {
      window.removeEventListener("hashchange", route);
      window.removeEventListener("signed-out", logout);
      window.removeEventListener("offline", lost);
      window.removeEventListener("folio-unavailable", lost);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", accountChanged);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  async function change(
    url: string,
    body?: unknown,
    method?: string,
    msg?: string,
  ) {
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    try {
      const r = await api<{ id?: number; correct?: boolean }>(
        url,
        body,
        method,
      );
      await refresh();
      if (msg) toast(msg);
      return r;
    } catch (e) {
      if (document.querySelector("dialog[open]"))
        window.dispatchEvent(
          new CustomEvent("form-error", { detail: error(e) }),
        );
      else toast(error(e));
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function demo(role: Role) {
    try {
      await session("demo/" + role);
      go(role === "admin" ? "admin" : role === "teacher" ? "courses" : "read");
    } catch (e) {
      toast(error(e));
    }
  }
  const parts = path.split("/");
  const current = parts[0];
  useEffect(() => {
    document.title =
      (disconnected && !d ? labels.offline : labels[current] || "Библиотека") +
      " · Folio";
  }, [current, disconnected, d]);
  if (!ready)
    return (
      <div className="loader">
        <Brand />
      </div>
    );
  if ((!d && disconnected) || (d && current === "offline"))
    return (
      <Offline
        key={signedIn ? "active" : "signed-out"}
        disconnected={disconnected}
        logout={signedIn ? logout : undefined}
        reconnect={start}
      />
    );
  if (failure)
    return (
      <div className="loader">
        <Brand />
        <p>{failure}</p>
        <button className="primary" onClick={() => location.reload()}>
          Повторить
        </button>
      </div>
    );
  if (!d) return <Login config={config} session={session} />;
  const u = d.user;
  const due = d.cards.filter((c) => c.due).length;
  const avatar = u.name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  return (
    <Context.Provider
      value={{
        d,
        go,
        path: parts,
        change,
        toast,
        busy,
        translation: !!config?.translation,
      }}
    >
      <header>
        <div className="shell bar">
          <button
            className="mobile icon popup-host"
            aria-label="Меню"
            onClick={() => setMenu(menu === "mobile" ? "" : "mobile")}
          >
            <Menu />
          </button>
          <Brand />
          <nav className={menu === "mobile" ? "popup-host expanded" : ""}>
            {nav.map(([key, label, Icon]) => (
              <a
                href={"#" + key}
                onClick={() => setMenu("")}
                key={key}
                aria-current={current === key ? "page" : undefined}
              >
                <Icon size={19} />
                {label}
                {key === "cards" && due > 0 && <b className="counter">{due}</b>}
              </a>
            ))}
          </nav>
          <div className="tools">
            <a
              href="#progress"
              className="streak"
              aria-label={
                plural(d.streak, ["день", "дня", "дней"]) + " · Прогресс"
              }
              title="Мой прогресс"
            >
              <Flame size={22} stroke="#e37c35" fill="#f5903f" />
              {plural(d.streak, ["день", "дня", "дней"])}
            </a>
            <div className="popup-host relative">
              <button
                className="profile"
                aria-expanded={menu === "profile"}
                aria-label={"Профиль " + avatar}
                onClick={() => setMenu(menu === "profile" ? "" : "profile")}
              >
                <span>{avatar}</span>
                <ChevronDown size={16} />
              </button>
              {menu === "profile" && (
                <div className="popover account">
                  <strong>{u.name}</strong>
                  <p>
                    {roles[u.role]}
                    {u.demo ? " · Демо" : ""}
                  </p>
                  <a href="#progress" onClick={() => setMenu("")}>
                    <ChartNoAxesColumn size={18} />
                    Мой прогресс
                  </a>
                  <a href="#practice" onClick={() => setMenu("")}>
                    <Mic size={18} />
                    Произношение
                  </a>
                  <button
                    onClick={() => {
                      setMenu("");
                      setInstallOpen(true);
                    }}
                  >
                    <Download size={18} />
                    {installState().installed
                      ? "Folio на устройстве"
                      : "Установить Folio"}
                  </button>
                  {u.role === "admin" && (
                    <a href="#admin" onClick={() => setMenu("")}>
                      <Users size={18} />
                      Пользователи
                    </a>
                  )}
                  {config?.demo && (
                    <>
                      <hr />
                      <small>Деморежим</small>
                      {(Object.keys(roles) as Role[]).map((r) => (
                        <button key={r} onClick={() => demo(r)}>
                          {roles[r]}
                          {u.demo && u.role === r && <Check size={16} />}
                        </button>
                      ))}
                    </>
                  )}
                  <hr />
                  <button onClick={logout}>
                    <LogOut size={17} />
                    {u.demo ? "Вход и регистрация" : "Выйти"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
      {disconnected && (
        <div role="status" className="offline-banner">
          <WifiOff size={17} /> Нет связи с сервером
          <a className="link" href="#offline">
            Карточки офлайн
          </a>
        </div>
      )}
      {installOpen && <InstallDialog close={() => setInstallOpen(false)} />}
      <main className="shell" key={u.id}>
        <Suspense fallback={<p>Загрузка…</p>}>
          {current === "read" && parts[1] ? (
            <Reader key={path} />
          ) : current === "words" ? (
            <Dictionary />
          ) : current === "cards" ? (
            <Cards />
          ) : current === "courses" ? (
            <Courses key={path} />
          ) : current === "reviews" ? (
            <Review />
          ) : current === "progress" ? (
            <Progress />
          ) : current === "practice" ? (
            <Practice key={path} />
          ) : current === "admin" && u.role === "admin" ? (
            <Accounts />
          ) : (
            <Library />
          )}
        </Suspense>
      </main>
      <footer className="shell">
        <span>Folio {u.demo ? " · Деморежим" : ""}</span>
        <a href="#practice">Произношение</a>
        <a href="#progress">Прогресс</a>
        {u.role === "admin" && <a href="#admin">Пользователи</a>}
      </footer>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </Context.Provider>
  );
}
function Login({
  config,
  session,
}: {
  config?: Config;
  session: (url: string, data?: unknown) => Promise<void>;
}) {
  const [register, set] = useState(false),
    [err, show] = useState(""),
    [loading, pending] = useState(false);
  async function submit(url: string, data?: unknown) {
    pending(true);
    try {
      await session(url, data);
    } catch (e) {
      show(error(e));
    } finally {
      pending(false);
    }
  }
  return (
    <div className="login">
      <div className="panel stack">
        <Brand />
        <h2>{register ? "Регистрация" : "Вход в аккаунт"}</h2>
        <form
          onSubmit={(e) => submit(register ? "register" : "login", form(e))}
        >
          {register && (
            <label>
              Имя
              <input name="name" required maxLength={80} />
            </label>
          )}
          <label>
            Электронная почта
            <input type="email" name="email" required />
          </label>
          <label>
            Пароль
            <input
              type="password"
              autoComplete={register ? "new-password" : "current-password"}
              name="password"
              minLength={8}
              maxLength={128}
              placeholder="Не меньше 8 символов"
              required
            />
          </label>
          {err && <div className="alert">{err}</div>}
          <button disabled={loading} className="primary">
            {register ? "Создать аккаунт" : "Войти"}
          </button>
        </form>
        <button
          className="link"
          onClick={() => {
            set(!register);
            show("");
          }}
        >
          {register ? "У меня есть аккаунт" : "Зарегистрироваться"}
        </button>
        {config?.demo && (
          <button className="outline" onClick={() => submit("demo/student")}>
            Открыть деморежим
          </button>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

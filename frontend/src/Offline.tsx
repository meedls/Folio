import { useEffect, useState } from "react";
import { Check, Download, RefreshCw, WifiOff } from "lucide-react";
import { Modal, plural } from "./core";
import { install, installState, offlineReady, readDeck } from "./pwa";

export function InstallDialog({ close }: { close: () => void }) {
  const [state, setState] = useState(installState);
  const [ready, setReady] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  const words = readDeck();
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  useEffect(() => {
    const sync = () => setState(installState());
    window.addEventListener("folio-install", sync);
    void offlineReady.then(setReady);
    return () => window.removeEventListener("folio-install", sync);
  }, []);
  return (
    <Modal title="Folio на устройстве" close={close}>
      {state.installed ? (
        <p className="flex items-center gap-2">
          <Check size={18} /> Folio установлено
        </p>
      ) : !window.isSecureContext ? (
        <p>Откройте Folio по HTTPS или на этом компьютере через localhost.</p>
      ) : state.prompt ? (
        <button
          className="primary"
          onClick={() => void install().catch(() => setFailed(true))}
        >
          <Download size={18} /> Установить приложение
        </button>
      ) : ios ? (
        <p>
          Откройте Folio в Safari, нажмите «Поделиться» и выберите «На экран
          Домой».
        </p>
      ) : (
        <p>
          В меню браузера выберите «Установить Folio» или «Добавить на главный
          экран». Если такого пункта нет, откройте сайт в Chrome или Edge.
        </p>
      )}
      {failed && (
        <p role="alert">
          Не удалось открыть окно установки. Попробуйте через меню браузера.
        </p>
      )}
      <hr />
      <h3>Карточки без интернета</h3>
      <p role="status">
        {ready === undefined
          ? "Готовим приложение для работы без сети…"
          : !ready
            ? "Для запуска без сети нужен браузер с поддержкой сервис-воркеров и собранная версия сайта."
            : !words
              ? "Не удалось сохранить слова. Проверьте свободное место в браузере."
              : !words.length
                ? "Добавьте слова в словарь. Они сохранятся на этом устройстве."
                : "На этом устройстве доступно " +
                  plural(words.length, ["слово", "слова", "слов"]) +
                  ". При выходе из аккаунта локальная копия удалится."}
      </p>
      {!!words?.length && (
        <a className="outline" href="#offline" onClick={close}>
          Открыть карточки
        </a>
      )}
    </Modal>
  );
}

export function Offline({
  disconnected,
  logout,
  reconnect,
}: {
  disconnected: boolean;
  logout?: () => void;
  reconnect: () => Promise<boolean>;
}) {
  const [words] = useState(readDeck);
  const [queue, setQueue] = useState(words ?? []);
  const [shown, show] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const word = queue[0];
  const total = words?.length ?? 0;
  async function check() {
    setChecking(true);
    setFailed(!(await reconnect()));
    setChecking(false);
  }
  function advance(repeat: boolean) {
    const rest = queue.slice(1);
    if (repeat) rest.push(word);
    setQueue(rest);
    show(false);
  }
  return (
    <>
      <header>
        <div className="shell bar">
          <a className="brand" href="/">
            <img src="/folio.svg" alt="" />
            Folio
          </a>
          {disconnected ? (
            <button className="link" disabled={checking} onClick={check}>
              <RefreshCw size={16} />{" "}
              {checking ? "Проверяем…" : "Проверить связь"}
            </button>
          ) : (
            <a className="link" href="#cards">
              К занятиям
            </a>
          )}
        </div>
      </header>
      <main className="shell">
        <div className="offline-study stack">
          <div className="flex items-center gap-2 text-sm" role="status">
            <WifiOff size={17} />
            {disconnected
              ? failed
                ? "Сервер пока недоступен"
                : "Нет связи с сервером"
              : "Свободная тренировка"}
          </div>
          <h1>Карточки офлайн</h1>
          {!words || !total ? (
            <p>
              {!words
                ? "Сохранённых карточек нет. Подключитесь к сети и войдите в Folio, чтобы загрузить словарь."
                : "Словарь пуст. Добавьте слова при подключении к сети, чтобы повторять их здесь."}
            </p>
          ) : (
            <>
              <p>
                Тренировка без изменения статистики и расписания повторений.
              </p>
              <section className="panel flash stack" aria-label="Тренировка">
                {word ? (
                  <>
                    <div className="split">
                      <progress
                        aria-label="Знакомые слова"
                        value={total - queue.length}
                        max={total}
                      />
                      <small>Осталось {queue.length}</small>
                    </div>
                    <div className="center stack" aria-live="polite">
                      <h2 lang="en">{word.term}</h2>
                      {word.example && (
                        <blockquote lang="en">{word.example}</blockquote>
                      )}
                      {shown && <strong>{word.translation}</strong>}
                    </div>
                    {shown ? (
                      <div className="flex justify-center gap-3">
                        <button
                          className="outline"
                          onClick={() => advance(true)}
                        >
                          Ещё раз
                        </button>
                        <button
                          className="primary"
                          onClick={() => advance(false)}
                        >
                          Знаю
                        </button>
                      </div>
                    ) : (
                      <button
                        className="primary self-center"
                        onClick={() => show(true)}
                      >
                        Показать перевод
                      </button>
                    )}
                  </>
                ) : (
                  <div className="stack center" role="status">
                    <h2>Все слова повторены</h2>
                    <button className="outline" onClick={() => setQueue(words)}>
                      Начать заново
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
          {logout && (
            <button className="link self-start" onClick={logout}>
              Выйти из аккаунта
            </button>
          )}
        </div>
      </main>
    </>
  );
}

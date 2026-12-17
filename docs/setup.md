# Установка и проверка Folio

[К описанию проекта](../README.md)

## Запуск в Windows

`start.cmd` создаёт окружение Python в `.venv`, проверяет версии из `backend/requirements.txt` и собирает клиент. При изменении исходников следующая загрузка обновляет сборку. При изменении зависимостей клиент устанавливается заново по `package-lock.json`. База деморежима находится в `backend/demo.db`. Локальный ключ создаётся в `backend/.local-jwt`.

Чтобы выбрать другой порт или отключить обращение к MyMemory, запустите из корня в PowerShell следующие команды.

```powershell
$env:PORT = '8010'
$env:ALLOW_TRANSLATION = '0'
.\start.cmd
```

Для первого запуска с нестандартным расположением Python укажите полный путь к python.exe версии 3.13 x64 в переменной `FOLIO_PYTHON`. Если на компьютере несколько версий Python, проверьте их командой `py -0p`. Переменная `OPEN_BROWSER=0` отключает автоматическое открытие вкладки.

### Аудио

Скрипт загружает модели в `backend/model` и сверяет SHA-256 архивов. Для первого запуска без загрузки моделей задайте `$env:FOLIO_SKIP_MODELS = '1'`. Все встроенные фразы для тренировки, рассказы голосом Heart в обычном темпе и часть слов доступны из `backend/app/voice_samples.zip`. Для новой фразы без Kokoro браузер попробует найти локальный английский голос. Для автоматической расшифровки записи нужен Vosk.

Повторить установку моделей из корня проекта можно отдельно.

```powershell
.\.venv\Scripts\python.exe backend/download_voice.py
.\.venv\Scripts\python.exe backend/download_model.py
```

<a id="accounts"></a>

## Compose с личными аккаунтами

Обычный `docker compose up --build --wait` без файла .env запускает демонстрацию. Порт приложения привязан к 127.0.0.1. PostgreSQL хранит данные на именованном томе. У Redis и PostgreSQL нет открытых портов на хосте.

1. Остановите демонстрацию командой `docker compose down` или завершите работу `start.cmd`. Скопируйте [.env.example](../.env.example) в `.env` в корне проекта. Если .env уже есть, сначала проверьте его содержимое.
2. Оставьте `DEMO_MODE=0`. Задайте `ADMIN_EMAIL` и `ADMIN_PASSWORD` для первого администратора. Пароль должен содержать от 8 до 128 символов. При повторном запуске пароль существующей записи сохраняется.
3. Сгенерируйте два разных случайных значения для `JWT_SECRET` и `POSTGRES_PASSWORD`. Выполните команду ниже дважды. Для JWT нужен секрет длиной от 32 символов. Сохраните .env только локально.

```sh
python -c "import secrets; print(secrets.token_hex(32))"
```

4. Используйте отдельное имя проекта, чтобы не смешать демоданные и личные аккаунты. Для запуска, просмотра состояния и журналов выполните следующие команды.

```sh
docker compose -p folio_accounts up --build --wait
docker compose -p folio_accounts ps
docker compose -p folio_accounts logs --tail 60 app worker
```

5. Откройте [Folio](http://127.0.0.1:8000/) и войдите под администратором. Новые пользователи регистрируются как ученики. Назначьте преподавателя в разделе «Пользователи».

Для остановки используйте `docker compose -p folio_accounts down`. Данные сохранятся. Для изменения пароля уже созданной базы потребуется изменить пароль пользователя PostgreSQL внутри базы. Смена строки в .env сама по себе этого не делает.

`UTC_OFFSET` задаёт смещение учебного дня от UTC в целых часах. Значение по умолчанию равно 4. `PORT` меняет внешний порт приложения. Файл .env читает Compose. Вне Compose задавайте переменные окружения в терминале.

## Разработка

Для локального запуска нужны Python 3.13 x64 и Node.js 24 с npm. Остановите экземпляр на порту 8000, если он запущен. Примеры ниже рассчитаны на PowerShell в корне проекта.

В первом терминале подготовьте окружение и запустите API. При наличии подходящей `.venv` пропустите первую команду.

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
$env:DEMO_MODE = '1'
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Во втором терминале запустите клиент. Vite направляет запросы `/api`, `/docs` и `/openapi.json` на 127.0.0.1:8000.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

При прямом запуске FastAPI можно передать `DATABASE_URL` для SQLAlchemy и `REDIS_URL` для очереди. Если используется Redis, запустите из backend отдельный процесс `python -m app.services` с тем же адресом Redis и установленной моделью Vosk. Без Redis распознавание выполняется в процессе API. Для постоянных сеансов между перезапусками uvicorn задайте свой `JWT_SECRET`.

## Проверки

Выполните из корня после установки зависимостей для разработки.

```powershell
.\.venv\Scripts\ruff.exe check backend
.\.venv\Scripts\ruff.exe format --check backend
Set-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Set-Location ../frontend
npm.cmd ci
npm.cmd run check
npm.cmd run build
..\.venv\Scripts\python.exe ../backend/tests/browser.py
```

- pytest по умолчанию использует временную SQLite и имитацию Redis. Для интеграционных проверок задайте `TEST_DATABASE_URL` и `TEST_REDIS_URL`. Используйте отдельную пустую базу и отдельную очередь, поскольку тесты создают записи.
- Браузерные тесты запускают временный сервер на свободном локальном порту. Нужен Chrome или Chromium. Для установки Chromium из frontend выполните `npx playwright-core install chromium`. С активированным окружением Python вместо последней команды можно выполнить `npm test`.
- Для проверки запущенного демостека из корня выполните `python backend/tests/compose_smoke.py`. Скрипт проверяет страницу, базу, вход, синтез новой фразы и распознавание короткой тишины. При изменении внешнего порта передайте тот же `PORT`.
- В [CI](../.github/workflows/ci.yml) предусмотрены проверки на SQLite и PostgreSQL с Redis, сборка интерфейса, тесты в Chromium и запуск контейнеров.

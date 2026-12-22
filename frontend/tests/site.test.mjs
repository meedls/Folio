import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { test, before, after } from "node:test";
import { chromium } from "playwright-core";

const url = process.env.FOLIO_TEST_URL;
assert.match(
  url ?? "",
  /^http:\/\/127\.0\.0\.1:\d+\/$/,
  "Use the isolated browser test server",
);
let browser;
before(async () => {
  const channel =
    process.env.FOLIO_BROWSER ||
    (existsSync(chromium.executablePath()) ? undefined : "chrome");
  browser = await chromium.launch({ channel, headless: true });
});
after(async () => browser?.close());

async function open(t, width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400)
      errors.push([response.status(), response.url()]);
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  const click = (name, scope) => button(name, scope).click();
  const text = (name) => page.getByText(name, { exact: true }).first();
  const link = (name) =>
    page.getByRole("link", { name, exact: true }).first().click();
  const role = async (name) => {
    await page.locator(".profile").click();
    await click(name, page.locator(".account"));
    await page.locator(".account").waitFor({ state: "hidden" });
    // The profile menu closes before the next account's dashboard has loaded.
    const landing = {
      Ученик: "Библиотека",
      Преподаватель: "Курсы",
      Администратор: "Пользователи",
    };
    await page
      .getByRole("heading", { name: landing[name], exact: true })
      .waitFor();
  };
  const save = async (name = "Сохранить") => {
    await click(name, page.locator("dialog"));
    await page.locator("dialog").waitFor({ state: "hidden" });
  };
  await page.goto(url);
  await text("Библиотека").waitFor();
  return { page, button, click, text, link, role, save };
}

test("Рассказ, перевод, карточка SM-2 и диктант", async (t) => {
  const { page, click, text, link } = await open(t);
  await link("Продолжить");
  await click("Показать перевод");
  assert.equal(await page.locator(".parallel").count(), 2);
  await click("Outside");
  const translation = page.locator(".translate input");
  assert.equal(await translation.inputValue(), "снаружи");
  await click("В словарь");
  await page.locator(".translate").waitFor({ state: "hidden" });
  await page.goto(url + "#cards");
  await text("outside").waitFor();
  await click("Показать перевод");
  await text("снаружи").waitFor();
  await page.locator(".ratings button").last().click();
  await text("Осталось 8").waitFor();
  await link("Диктант");
  await click("Не знаю");
  await text("Запомните написание").waitFor();
  await click("Дальше");
  await text("Слово 2 из 9").waitFor();
});

test("Черновик, редактирование теста, публикация и сохранение сданного ответа", async (t) => {
  const { page, click, link, role, save, text } = await open(t);
  const field = (name, value) =>
    page.locator('dialog [name="' + name + '"]').fill(value);
  await role("Преподаватель");
  await click("Создать курс");
  await field("title", "Grammar");
  await save("Создать черновик");
  await click("Изменить курс");
  await field("title", "English verbs");
  await save();
  await click("Урок");
  await field("title", "Present simple");
  await save("Добавить");
  await click("Задание");
  await field("prompt", "We ___ every day.");
  await page.getByLabel("Вариант 1", { exact: true }).fill("works");
  await page.getByLabel("Вариант 2", { exact: true }).fill("work");
  await click("Добавить вариант");
  await click("Удалить вариант 3");
  await page.getByLabel("Верный ответ 2", { exact: true }).check();
  await save("Добавить");
  await click("Изменить задание");
  await field("explanation", "После we используется work.");
  await save();
  await link("К списку уроков");
  await click("Опубликовать");
  await text("Снять с публикации").waitFor();
  await role("Ученик");
  await link("Курсы");
  await text("English verbs").click();
  await text("Present simple").click();
  await text("work").click();
  assert.equal(await page.locator(".explanation").count(), 0);
  await click("Проверить ответ");
  await text("Верно").waitFor();
  await text("После we используется work.").waitFor();
  await role("Преподаватель");
  await text("English verbs").click();
  await text("Present simple").click();
  await text("Ответы учеников (1)").waitFor();
  assert.equal(await page.getByRole("button", { name: /Удалить/ }).count(), 0);
  await click("Изменить пояснение");
  await field("explanation", "We work every day.");
  await save();
  await text("We work every day.").waitFor();
});

test("Письменное задание, взаимопроверка и отзыв преподавателя", async (t) => {
  const { page, click, text, role, link } = await open(t);
  await link("Курсы");
  await text("Английский в путешествии").click();
  await text("На вокзале").click();
  await page
    .locator("textarea[name=answer]")
    .fill("When is the next train to Oxford?");
  await page.locator("[name=shared]").check();
  await click("Отправить");
  await text("Ожидает проверки").waitFor();
  await link("Проверка");
  await page
    .locator("textarea[name=comment]")
    .fill("Добавьте does перед подлежащим.");
  await click("Отправить отзыв");
  await text("Отзыв сохранён").waitFor();
  await role("Преподаватель");
  await link("Проверка");
  const answer = page
    .locator("article")
    .filter({ hasText: "When is the next train to Oxford?" });
  await answer.locator("select").selectOption("yes");
  await answer.locator("textarea").fill("Вопрос построен верно.");
  await click("Отправить отзыв", answer);
  await answer.waitFor({ state: "hidden" });
  await role("Ученик");
  await link("Проверка");
  await click("Мои работы");
  await page.getByText(/Вопрос построен верно/).waitFor();
});

test("Переход между уроками и список пользователей", async (t) => {
  const { role, page, link, text } = await open(t);
  await link("Курсы");
  await text("Английский в путешествии").click();
  await text("На вокзале").click();
  await link("Следующий урок");
  await text("В гостинице").waitFor();
  await role("Администратор");
  await page.getByRole("heading", { name: "Пользователи" }).waitFor();
  await text("Анна Крылова").waitFor();
});

test("Удаление черновика требует подтверждения", async (t) => {
  const { click, role, save, page, text } = await open(t, 375);
  await role("Преподаватель");
  await click("Создать курс");
  await page.locator("dialog input[name=title]").fill("Temporary");
  await save("Создать черновик");
  await click("Удалить курс");
  await save("Отмена");
  await click("Удалить курс");
  await save("Удалить");
  await text("Создать курс").waitFor();
  assert.equal(await text("Temporary").count(), 0);
});

test("Готовая озвучка в мобильном тренажёре и автоматические проверки доступности", async (t) => {
  const { page, click, button } = await open(t, 360);
  await page.goto(url + "#practice");
  await page.getByLabel("Голос диктора").selectOption("emma");
  await click("0,8×");
  const audio = page.waitForResponse((r) => r.url().endsWith("/api/voice"));
  await click("Послушать");
  assert.equal((await audio).headers()["content-type"], "audio/mpeg");
  await button("Остановить озвучку").waitFor();
  await click("Остановить озвучку");
  await button("Послушать").waitFor();
  await page.addScriptTag({
    path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
  });
  const audit = await page.evaluate(async () => {
    await document.fonts.ready;
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return {
      width: document.body.scrollWidth,
      violations: result.violations.map((v) => [v.id, v.nodes[0].target]),
      passes: result.passes.length,
    };
  });
  assert.ok(audit.width <= 360);
  assert.ok(audit.passes > 0);
  assert.deepEqual(audit.violations, []);
});

async function waitForAppShell(page) {
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => {
    const entries = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys())
        entries.push(new URL(request.url).pathname);
    }
    return entries;
  });
  assert.ok(cached.includes("/index.html"));
  assert.ok(!cached.some((path) => path.startsWith("/api/")));
}

test("PWA — установка и запуск без сети с сохранёнными карточками", async (t) => {
  const { page, click, text, button } = await open(t, 360);
  await waitForAppShell(page);
  const manifest = await page.evaluate(async () =>
    (await fetch(document.querySelector('link[rel="manifest"]').href)).json(),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  for (const icon of manifest.icons) {
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.width + "x" + img.height;
    }, icon.src);
    assert.equal(size, icon.sizes);
  }
  await page.locator(".profile").click();
  await click("Установить Folio");
  await page.getByText(/На этом устройстве доступно/).waitFor();
  await click("Закрыть");
  await page.context().setOffline(true);
  await page.getByRole("link", { name: "Карточки офлайн" }).click();
  const term = page.locator(".offline-study h2");
  await term.waitFor();
  const first = await term.textContent();
  await page.goto(url + "#read");
  await page.reload();
  await text("Карточки офлайн").waitFor();
  assert.equal(await term.textContent(), first);
  await click("Показать перевод");
  await page.locator(".offline-study strong").waitFor();
  await click("Ещё раз");
  assert.notEqual(await term.textContent(), first);
  const second = await term.textContent();
  await click("Проверить связь");
  await text("Сервер пока недоступен").waitFor();
  assert.equal(await term.textContent(), second);
  await click("Показать перевод");
  await click("Знаю");
  await button("Показать перевод").waitFor();
  await page.context().setOffline(false);
  await text("Библиотека").waitFor();
});

test("PWA — локальные слова удаляются при смене роли и выходе", async (t) => {
  const { page, role, click, text } = await open(t);
  await waitForAppShell(page);
  const deck = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("folio-deck-v1")));
  const student = await deck();
  assert.ok(student.words.length > 0);
  assert.deepEqual(Object.keys(student.words[0]).sort(), [
    "example",
    "term",
    "translation",
  ]);
  await role("Преподаватель");
  const teacher = await deck();
  assert.notEqual(teacher.session, student.session);
  assert.equal(teacher.words.length, 0);
  await role("Ученик");
  await page.context().setOffline(true);
  await page.reload();
  await click("Выйти из аккаунта");
  assert.equal(await deck(), null);
  await page.getByText(/Сохранённых карточек нет/).waitFor();
  assert.equal(await text(student.words[0].term).count(), 0);
  await page.reload();
  await page.getByText(/Сохранённых карточек нет/).waitFor();
  assert.equal(await text(student.words[0].term).count(), 0);
});

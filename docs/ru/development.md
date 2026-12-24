# Разработка

[← Документация](../../README.ru.md) · [English](../en/development.md) · **Русский**

```bash
npm install            # установить зависимости
npm run dev            # сборка в режиме watch в хранилище для разработки (см. ниже)
npm run build          # проверка типов + продакшен-сборка, затем деплой
npm run build:test     # продакшен-сборка на пробу, только в хранилище для разработки
npm run release:test   # та же сборка релизом для BRAT в saifun0/zenith-test
npm run test:baseline  # запомнить хранилище для разработки, чтобы к нему вернуться
npm run deploy         # скопировать последнюю сборку в остальные хранилища
npm run clean          # удалить собранные main.js и styles.css
npm run typecheck      # tsc --noEmit
npm test               # прогнать юнит-тесты vitest
npm run lint           # eslint
npm run lint:obsidian  # правила самого Obsidian (с типами, медленно)
npm run format         # prettier --write
```

## Куда идёт сборка

Репозиторий лежит вне хранилищ. В его корне есть `manifest.json` — файл, который читает
каталог плагинов, и внутри `.obsidian/plugins/` Obsidian принял бы эту папку за второй Zenith.

Куда класть сборку, задаётся в `deploy.local.json` (он не в git):

```json
{
    "devVault": "E:/Projects/Obsidian/zenith-vault-testing-area",
    "vaults": ["E:/Projects/Obsidian/main"]
}
```

- **`devVault`.** esbuild пишет `main.js`, `styles.css`, `manifest.json` и `versions.json` прямо
  в его `.obsidian/plugins/zenith/`, так что `npm run dev` попадает туда, где сборку подхватывают
  Obsidian и Hot Reload.
- **`vaults`.** После этого `npm run build` копирует те же четыре файла и в каждое из этих
  хранилищ. У каждого остаются свои `data.json`, состояние синхронизации и паки
  иконок. `npm run dev` не деплоит.

- **`npm run build:test`** кладёт сборку только в `devVault` и называет её по коммиту:
  `0.9.0-500.102b789` — следующая минорная версия, число коммитов и сам коммит. `.edited` в
  конце значит, что в сборке есть незакоммиченные изменения. Версия в `manifest.json`
  репозитория остаётся той, что выпущена.
- **`npm run test:baseline`** копирует заметки хранилища для разработки и настройки Zenith в
  его `.obsidian/zenith-baseline/`. Если такая папка есть, в тестовой сборке на странице
  «О плагине» появляется кнопка, которая возвращает всё как было; добавленные с тех пор файлы
  уходят в `.trash` хранилища.

Без `deploy.local.json` сборка идёт в `dist/`.

## Линт-правила Obsidian

`npm run lint:obsidian` прогоняет рекомендованный набор `eslint-plugin-obsidianmd`: устаревшие
и неподдерживаемые API, названия команд, заголовки настроек и правила typescript-eslint с
проверкой типов, которые он включает. На нём построена проверка в каталоге плагинов. Он
проверяет типы всего проекта, поэтому идёт около полуминуты, и в `npm run build` не входит.

`npm run lint:types` — более широкий проход с типами, для чтения, а не как барьер: его находки
`require-await` — это async-методы, реализующие интерфейс, и они оставлены на виду.

## Проверки на GitHub

`.github/workflows/ci.yml` запускается на каждый пуш в `main` и на каждый pull request: `tsc`,
`npm run lint`, `npm run lint:obsidian`, `npm test` и продакшен-сборка, чьи `main.js`,
`manifest.json` и `styles.css` сохраняются как артефакт прогона. Ничего не релизит — об этом
ниже.

Большинство тестов идёт в Node. Тест, которому нужен настоящий DOM — `MutationObserver`,
рендер React, — говорит об этом первой строкой: `// @vitest-environment happy-dom`.

## Версионирование

Поднять версию везде сразу (манифест, `package.json`, `versions.json`):

```bash
npm run version-bump -- 0.2.0        # конкретная версия
npm run version-bump -- minor        # или ключевое слово semver: patch|minor|major
npm run version-bump -- 0.2.0 1.4.0  # заодно задать новый minAppVersion
```

Поднимать версию нужно только перед самым релизом. Obsidian берёт её из `manifest.json` в
`main` и ищет релиз с этим номером: ещё не вышедшую версию он предложит всем как обновление, а
каталог сообщества уберёт плагин из списка. Поэтому подъём версии — отдельный коммит
`Release <версия>`, а на любом другом коммите, который оставляет в `main` невыпущенную версию,
CI падает.

Довести этот коммит до `main` и сразу запустить workflow **Release** (Actions → Release → Run
workflow), указав версию и заметки к релизу. Он откажется от версии, которая не совпадает с
`manifest.json`, проверит типы и тесты, соберёт плагин и опубликует `main.js`, `manifest.json`,
`styles.css`, `zenith-<версия>.zip` и `zenith-demo-vault-<версия>.zip` — хранилище из
`demo-vault/` с датами, сдвинутыми на день релиза, и новой сборкой внутри.

# Полный QA- и архитектурный аудит плагина Zenith (v0.6.1)

**Объект проверки:** `e:\Projects\Obsidian\zenith-work` · **Версия:** `0.6.1`  
**Проверенная ветка:** `feedback-hardening` (`a839218`, рабочее дерево не изменялось — `0` правок в `src/`)  
**Ветка с репро-тестами:** `audit/full-qa-test` (`99b19de` — `tests/auditRepro.test.ts`, **35/35** детерминированных тестов, доказывающих баги)  
**Среда живого UI-тестирования:** изолированный реальный **Obsidian 1.15.1** (`--user-data-dir` + копия `demo-vault`, рабочие волты и `%APPDATA%\obsidian` не затрагивались)

> [!IMPORTANT]
> **Главный вывод аудита:** Базовая инженерная гигиена плагина сильная (`typecheck`, `eslint`, `lint:types` и **2873** юнит-теста проходят чисто, горячее отключение/включение плагина не течет командами и классами). Однако глубокий аудит всех **615 исходных файлов** и **140+ экранов в живом Obsidian 1.15.1** выявил **9 критических дефектов** (включая 2 бесконечных цикла с зависанием Obsidian, порчу соседних заметок, 1000-кратную потерю данных в часах задач, молчаливые удаления при синхронизации S3/WebDAV и невозможность отметить прошедшие намазы «вовремя»), а также **ряд регрессий в текущей ветке `feedback-hardening`**, заметные поломки визуала в Light-теме, Settings, Calendar и мобильной верстке (`390×844`).

---

## 0. Сводка и базовые метрики

### 0.1. Распределение найденных проблем

| Категория | Critical | High | Medium | Low / Concept | Примечание |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Ядро, безопасность, профили, `feedback-hardening`** | 2 | 12 | 9 | 3 | Бесконечный цикл SVG, утечка данных в `FeedbackModal`, поломка шаблонов онбординга |
| **UI, визуал, темы, адаптивность и доступность** | — | 13 | 10 | 4 | Проверено вживую на 140+ экранах (18 скриншотов ниже) |
| **Продуктивность (`dashboard`, `tasks`, `calendar`, `projects`, `study`)** | 2 | 17 | 12 | 3 | Бесконечный цикл пресетов, 1000× потеря часов, потеря отменённых задач |
| **Жизнь и медиа (`journal`, `content`, `prayer`, `weather`, `utilities`, `media`)** | 2 | 18 | 11 | 2 | Порча соседней заметки, сломанный `ontime` в Prayer, инверсия quit-привычек |
| **Платформа (`sync`, `search`, `navigator`, `editor`)** | 3 | 14 | 10 | 2 | Поломка S3 `+`, WebDAV, OneDrive eTag, недостижимый `mergeCanvas` |
| **Локализация (EN/RU/ZH), документация и концепция** | — | 5 | 11 | 6 | 67 пропусков в ZH, 16+ утечек «Выключено = выключено», дрейф `privacy.md` |
| **Итого (уникальных верифицированных дефектов)** | **9** | **79** | **63** | **20** | **35 багов дополнительно доказаны автотестами в `audit/full-qa-test`** |

### 0.2. Результаты базовых проверок и сборки

| Проверка | Команда / инструмент | Результат | Детали |
| :--- | :--- | :---: | :--- |
| TypeScript | `npm run typecheck` | ✅ PASS | 0 ошибок |
| ESLint (базовый) | `npm run lint` | ✅ PASS | 0 ошибок, 0 предупреждений |
| ESLint (type-aware) | `npm run lint:types` | ✅ PASS | 0 ошибок, 0 предупреждений |
| Obsidian Store Lint | `npm run lint:obsidian` | ⚠️ 1 WARN | [ZenithSettingTab.ts](file:///e:/Projects/Obsidian/zenith-work/src/settings/ZenithSettingTab.ts#L19): `prefer-setting-definitions` (настройки Zenith не индексируются поиском настроек Obsidian 1.13+) |
| Юнит-тесты | `npm test` (Vitest) | ✅ PASS | **176** файлов, **2873** теста пройдено (28.27s) |
| Репро-тесты аудита | `npx vitest run tests/auditRepro.test.ts` (`audit/full-qa-test`) | ✅ 35/35 | 35 детерминированных доказательств дефектов (включая child-process таймауты для бесконечных циклов) |
| Изолированная сборка | `esbuild` (production) | ⚠️ Вес | **`main.js` = 2 715 153 Б (~2.59 МиБ)**, **`styles.css` = 590 900 Б (~577 КиБ)**, 0 предупреждений |

<details>
<summary>Разбор веса продакшн-бандла (топ-вкладчики JS и CSS)</summary>

- **JS (`2.59 МиБ` minified):** `src/modules/editor/code/languageData.ts` (`346.4 КБ`), `src/core/i18n.ts` (`325.3 КБ`), `src/core/i18n.zh.ts` (`187.9 КБ`), `react-dom` (`127.8 КБ`), модульные `i18n.ts` (`~200+ КБ`), `DebugPanel` и все 4 галереи (`~60+ КБ`, попадают в продакшн-сборку целиком).
- **CSS (`577 КиБ` minified):** `fonts.css` (`100.0 КБ` — inline data-URI шрифты Spectral woff2), `dashboard.css` (`63.7 КБ`), `content.css` (`42.6 КБ`), `journal.css` (`41.4 КБ`), `tasks.css` (`36.1 КБ`), `tasks-ui.css` (`33.7 КБ`), `prayer.css` (`28.2 КБ`), `SettingsApp.css` (`27.9 КБ`).

</details>

### 0.3. Матрица живого UI-прогона в Obsidian 1.15.1

Проверено **140+ состояний интерфейса** через CDP против реального `Obsidian 1.15.1` (`2026-09-24 09:41`):
- Все главные виды (`Dashboard`, `Tasks`, `Tasks Calendar` [Month / Week / Day / Agenda], `Projects`, `Journal`, `Content`, `Prayer`, `Study`, `SearchModal`, `NavPanel`, `MediaBanner`, Editor Live Preview & Reading View для `ts`/`python`/`bash`/`zenith-daily`/`zenith-prayer`).
- Все **22 страницы настроек** в нативном popout-окне настроек Obsidian 1.15.1, `AboutPanel`, `FeedbackModal`, и все **10 вкладок `DebugPanel`** (`ComponentGallery`, `WidgetGallery` [доска / телефон / ⅓], `ModalGallery`, `InputGallery`, `StateInspector`, `ModuleDiagnostics`, `NotificationDebug`, `StudyClockDebug`, `CodeGallery`, `StringsAudit`).
- Все **21 модальное окно** в `ModalGallery` (превью открывалось по одному — **0 крашей**, **0 ошибок консоли**, **0 битых картинок**).
- Темы и адаптивность: **Desktop Dark (`1440×900`)**, **Desktop Light (`1440×900`)**, **Narrow Desktop (`560×900`)**, **Mobile Emulation Dark & Light (`390×844`, `app.emulateMobile(true)`)**, **Compact density + кастомный Rose accent (`#e11d48`)**, живое переключение языка **RU ↔ ZH ↔ RU**, живой CRUD (`Content +1`), горячее выключение/включение плагина.

---

## 1. Критические ошибки (Blocker / Critical — 9 шт.)

### CRIT-1. Бесконечный цикл и полное зависание Obsidian при санитизации SVG
- **Файл:** [iconSvg.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/icons/iconSvg.ts#L144-L166) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть:** В `readAttrs()` при встрече одиночного символа `/` внутри тега без последующего `>` (например, `<svg / >` или `<path / d="M0 0"/>`) парсер `readName()` возвращает пустую строку и не сдвигает индекс `i`, попадая в бесконечный цикл `while (i < len)`.
- **Влияние:** Один некорректный пользовательский SVG в папке иконок (`iconPacks` / кастомный пак) намертво вешает главный поток Obsidian при запуске или загрузке иконки.

### CRIT-2. Навечно зависающий спиннер загрузки проектов (`projectsLoading = true`)
- **Файл:** [DataService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/DataService.ts#L149-L178)
- **Суть:** Если `reloadProjects()` находится в `await`, а в это время изменение файла в волте вызывает `refreshProjects()`, инкрементируется `generation.projects` без сброса `projectsLoading`. Когда `reloadProjects()` завершается, проверка `if (gen !== this.generation.projects) return;` срабатывает **до** `projectsLoading: false` — в результате флаг `projectsLoading` остаётся `true` навсегда (до перезапуска или ручного полного `reloadProjects`).
- **Влияние:** Вид `Projects` и виджет проектов застревают в состоянии загрузки.

### CRIT-3. Бесконечный цикл и зависание UI при сохранении дубликата 60-символьного пресета дашборда
- **Файл:** [dashboardPresets.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/dashboardPresets.ts#L107-L121) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть:** `uniqueName()` в цикле пытается подобрать свободное имя через `` `${base} ${n}`.slice(0, MAX_NAME_LEN) `` (`MAX_NAME_LEN = 60`). Если `base` имеет длину `59–60` символов, `.slice(0, 60)` отрезает добавленный суффикс ` ${n}`, возвращая исходное занятое имя на каждой итерации.
- **Влияние:** Мгновенное и необратимое зависание всей вкладки Obsidian при дублировании/сохранении длинного имени пресета.

### CRIT-4. 1000-кратная потеря данных в целях по часам (`>= 1000ч`) и дрейф минут при каждом сохранении
- **Файл:** [taskHours.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskHours.ts#L109-L171) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть:**
  1. `formatHours(60000, 'en')` форматирует `1000` часов с разделителем тысяч как `"1,000"`. При открытии и сохранении редактора `parseHoursInput()` заменяет запятую на точку (`"1.000"`), превращая **`1000h` в `1h` (`60` минут)**!
  2. Строка `"1,000.5"` не проходит regex `^\d+(?:\.\d+)?$` и молча **стирает цель `🎯` целиком**.
  3. Из-за округления до 1 знака после запятой (`toFixed(1)`) цель `45m` (`0.75h`) отображается как `0.8` и при сохранении любого несвязанного поля (например, смены тега) тихо дрейфует в **`48m`**.

### CRIT-5. Порча frontmatter чужой заметки при переключении карточек в `ContentDetailModal`
- **Файл:** [ContentDetailModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ContentDetailModal.tsx#L103-L117) и [L191-L209](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ContentDetailModal.tsx#L191-L209)
- **Суть:** При переключении с карточки A на карточку B во время активного 400ms debounce-таймера прогресса React сначала запускает рендер B, где `pending.current` перезаписывается данными элемента B (либо очищается несогласованно), а cleanup эффекта элемента A вызывает `flushProgress()` с коллбэком записи в файл A, который читает уже обновлённый `pending.current`.
- **Влияние:** Прогресс, статус (`completed`/`in-progress`) и даты (`started`/`finished`) элемента B перезаписываются поверх `.md`-файла элемента A.

### CRIT-6. В модуле `Prayer` невозможно отметить Фаджр/Зухр/Аср/Магриб как «Вовремя» (`ontime`) за любой прошлый день или ранее сегодня
- **Файлы:** [PrayerApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/components/PrayerApp.tsx#L180), [PrayerRow.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/components/PrayerRow.tsx#L49-L52), [prayerActions.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerActions.ts#L55-L63) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть:** Для прошлых дней `PrayerApp` передаёт `nowMin = 1440`. `statusForTap()` для всех намазов, у которых `endMin < 1440` (все, кроме Иша), всегда возвращает `'late'`. При этом `PrayerRow` показывает только основную кнопку + `'late'` + `'missed'` (отдельной кнопки `'ontime'` и контекстного меню в `PrayerRow` нет, а `PrayerTile` не имеет long-press на мобильных).
- **Влияние:** Пользователь физически не может задним числом отметить вовремя совершённый намаз через интерфейс (только правкой YAML вручную).

### CRIT-7. S3-синхронизация ломает любые незашифрованные пути с пробелами и токены пагинации (`encoding-type=url`)
- **Файл:** [s3Remote.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/s3Remote.ts#L87), [L306-L321](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/s3Remote.ts#L306-L321), [L346-L353](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/s3Remote.ts#L346-L353) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть:** Запрос `ListObjectsV2` отправляет `encoding-type=url`, при котором S3 кодирует пробелы как `+` (`Daily+Notes/My+Note.md`). `safeDecode()` вызывает `decodeURIComponent()` без замены `+` на `%20`.
- **Влияние:** При следующей синхронизации Zenith не находит `Daily Notes/My Note.md` в удалённом списке и **отправляет локальную заметку в корзину**, а попытка скачать `Daily+Notes/My+Note.md` падает с `404`. Дополнительно `safeDecode()` повреждает `NextContinuationToken`, ломая листинг волтов на `>1000` файлов.

### CRIT-8. OneDrive отбрасывает `eTag` из ответа `PATCH` (`stampMtime`), вызывая вечные повторные скачивания и ложные конфликты
- **Файл:** [onedriveRemote.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/onedriveRemote.ts#L155), [L230-L242](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/onedriveRemote.ts#L230-L242), [L284-L293](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/onedriveRemote.ts#L284-L293)
- **Суть:** После каждой загрузки файла `<= 4 МБ` вызывается `stampMtime()` (`PATCH`), который меняет `eTag` на сервере OneDrive, но `put()` возвращает старый `eTag` от `PUT`, игнорируя ответ `PATCH`. Вдобавок в `list()` параметр `$select` не запрашивает `lastModifiedDateTime`.
- **Влияние:** На каждом последующем цикле синхронизации любой загруженный файл считается изменившимся на сервере (постоянный трафик + ложные конфликты при любых локальных правках).

### CRIT-9. Каскадные поломки WebDAV: ошибка 409 на загрузке, пустой `list()` на пробелах/кириллице и молчаливое удаление всего волта
- **Файл:** [webdavRemote.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/webdavRemote.ts#L66-L70), [L170-L201](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/webdavRemote.ts#L170-L201), [L223-L234](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/webdavRemote.ts#L223-L234), [L277-L349](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/webdavRemote.ts#L277-L349) · **Доказательство:** ✅ Автотест (`audit/full-qa-test`)
- **Суть (4 бага в одном адаптере):**
  1. `ensureParents()` никогда не создаёт корневую папку `this.root` → `PUT` на чистом сервере падает с `409 Conflict`.
  2. `basePath` хранится в percent-encoded виде (пробелы/кириллица в корневом пути), а `hrefToKey()` сравнивает его с уже декодированным `href` → несовпадение префикса, **`list()` возвращает пустой список**.
  3. `stat()` возвращает `null` (как «файл не найден») при любых ошибках `401/403/500/503`.
  4. `parsePropfind()` не проверяет `<parsererror>` в `DOMParser` → HTML-ответ captive portal или прокси парсится как пустой список файлов, запуская **массовое удаление локальных заметок**.

---

## 2. Визуальные, UI, адаптивные и тематические ошибки (живой Obsidian 1.15.1)

Все проблемы ниже воспроизведены и подтверждены визуально на реальном Obsidian 1.15.1.

### 2.1. Контрастность Light-темы, настройки и попапы (`UI-1` — `UI-4`)

````carousel
![UI-3: Чёрный заголовок «Доброе утро» и подпись даты практически нечитаемы на ночных обоях в Light-теме](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-dashboard-light-contrast.png)
<!-- slide -->
![UI-2: В Настройках -> Навигация чипсы «Скрытые кнопки» уходят за правый край карточки и обрезаются (скрыто 5 из 11 кнопок)](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-settings-chips-clipped-nav.png)
<!-- slide -->
![UI-2: В Настройках -> Уведомления чипс «Напоминания о парах» обрезан правым краем карточки](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-settings-chips-clipped-notif.png)
<!-- slide -->
![UI-4: На мобильном экране (390px) карточки AboutPanel выходят за правый край экрана, создавая горизонтальный перелив](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-mobile-about-overflow.png)
<!-- slide -->
![UI-4: На десктопе (1200px) 3 из 4 русских описаний карточек AboutPanel обрезаются троеточием](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-about-desktop-truncated.png)
````

1. **[HIGH] `UI-1` — Нажатие `Escape` при открытом `Popover` (`Dropdown`, `ColorField`, `DateField`, `TimeField`) внутри настроек закрывает ВСЁ окно настроек Obsidian:**
   - **Файл:** [Popover.tsx](file:///e:/Projects/Obsidian/zenith-work/src/components/shared/Popover.tsx#L165-L169), [L199](file:///e:/Projects/Obsidian/zenith-work/src/components/shared/Popover.tsx#L199), [L220-L226](file:///e:/Projects/Obsidian/zenith-work/src/components/shared/Popover.tsx#L220-L226)
   - **Причина:** `Popover` вешает `doc.addEventListener('keydown', onKey, true)` и вызывает `e.stopPropagation()` вместо регистрации Obsidian `Scope` (или `stopImmediatePropagation` до `Keymap`). В тесте на popout-окне настроек Obsidian 1.15.1: `popBeforeEsc: 1` → `settingsStillOpenAfterEscape: false`. Кроме того, восстановление фокуса в `Popover.tsx:220-226` — мёртвый код (портал размонтируется и обнуляет `menuRef.current` раньше, чем сработает `useEffect`).
2. **[HIGH] `UI-2` — Обрезанные и недоступные чипсы в Настройках (`Навигация → Скрытые кнопки`, `Уведомления → Только в центре`):**
   - **Файл:** [SettingsApp.css](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/SettingsApp.css#L374-L382)
   - **Причина:** `.zenith-settings__item-control { flex: 0 0 auto; }` не имеет `max-width: 100%; min-width: 0`. В результате `.zenith-settings__chips` (`flex-wrap: wrap`) распирается в одну длинную строку и жёстко режется правилом `.zenith-settings__card { overflow: hidden }`. В Навигации полностью недоступны **5 из 11** кнопок, в Уведомлениях обрезается `Напоминания о парах`.
3. **[HIGH] `UI-3` — Нечитаемый тёмный текст поверх ночных обоев и низкий контраст стеклянных карточек в Light-теме (Desktop + Mobile):**
   - **Файл:** [dashboard.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css)
   - **Причина:** В Light-теме с включёнными обоями приветствие (`«Доброе утро»`, `«Четверг | 24 сентября»` и ZH `«早上好»`) рендерится тёмным `--text-normal` прямо поверх чёрного ночного неба (контраст ~1.5:1 — текст почти неразличим). Вторичные подписи (`--text-faint`) внутри полупрозрачных карточек (Часы, Погода, Таймеры, Контент, Проекты) также теряют читаемость.
4. **[HIGH] `UI-4` — Горизонтальный перелив `AboutPanel` на мобильном (`390px`) и усечение описаний на десктопе (`feedback-hardening`):**
   - **Файлы:** [AboutPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/AboutPanel.tsx), [SettingsApp.css](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/SettingsApp.css)
   - **Причина:** Карточки действий (`Сайт автора`, `Оставить отзыв`, `Исходный код и релизы`, `Баги и обсуждения`) не сжимаются в пределах `390px` (правая граница и стрелки уезжают за экран, появляется горизонтальный скролл). На десктопе `1200px` 3 из 4 русских подзаголовков обрезаются `...`.

---

### 2.2. Мобильная вёрстка (`390×844`) и наложения элементов (`UI-5`, `UI-6`, `UI-10`, `UI-17`)

````carousel
![UI-5: На 390px кнопка «+» в заголовке Content наползает прямо на букву «а» в слове «Библиотека»](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-mobile-content-overlap.png)
<!-- slide -->
![UI-6: На 390px при переносе «Сентябрь 2026» на 2 строки стрелка «<» сталкивается с заголовком Journal](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-mobile-journal-header-overlap.png)
<!-- slide -->
![UI-3 + UI-16: В мобильной Light-теме текст погоды и дашборда теряет контраст, а подписи спарклайна остаются скрытыми из-за задержки 880ms](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-mobile-light-weather-sparkline.png)
<!-- slide -->
![UI-17: В WidgetGallery в телефонной колонке (343px) полоска недели в dashboard.clock сплющивается — буквы дней налипают на числа (пн21, ср23, сб26)](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-widgets-phone-crushed-clock.png)
````

5. **[HIGH] `UI-5` — На мобильном (`390px`) кнопка `+` наезжает на заголовок «Библиотека»:**
   - **Файлы:** [ContentApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ContentApp.tsx), [content.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/content.css)
6. **[HIGH] `UI-6` — На мобильном (`390px`) кнопка `<` переключения месяца в Journal наезжает на «Сентябрь»:**
   - **Файл:** [journal.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/journal.css)
7. **[HIGH] `UI-10` — Медиа-запрос мобильного лайтбокса перезаписывает отступы безопасной зоны (notch / Dynamic Island):**
   - **Файл:** [tasks.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks.css#L1275-L1283)
   - **Причина:** Правило для `@media (max-width: ...)` жёстко перезаписывает `var(--zenith-safe-top/bottom)` литералами `12px`/`10px`, из-за чего кнопка закрытия лайтбокса вложений уходит под чёлку iOS.
8. **[MEDIUM] `UI-17` — Сплющенная полоска дней недели в `dashboard.clock` в узком контейнере (`343px`) + обрезка Tasks Hero + дублирующие иконки:**
   - **Файл:** [dashboard.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css)
   - **Причина:** Адаптация полоски недели привязана к `@media` ширины окна, а не к `@container` ширине виджета → в узких колонках буквы слипаются с числами (`пн21`, `ср23`, `сб26`). Также на `1440px` Tasks Hero обрезает `"2 просрочены, 10 на сего..."`, а две верхние правые кнопки дашборда имеют почти идентичные иконки из 4 квадратиков.

---

### 2.3. Календарь, Задачи, Дневник и Редактор (`UI-7` — `UI-9`, `UI-11` — `UI-18`)

````carousel
![UI-7: В Week view календаря центрированные заголовки обрезают НАЧАЛО текста («ticle template We»), блок 16:00-16:30 вообще без текста, 07:00 наполовину срезано шапкой](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-calendar-week-clipped.png)
<!-- slide -->
![UI-8: В Agenda view все заголовки задач отцентрованы с огромной пустой дырой слева, у выполненных задач ДВЕ галочки, цифры счётчиков наползают на скроллбар](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-calendar-agenda-centered.png)
<!-- slide -->
![UI-11: Меню «Вид» в Tasks при клавиатурной/программной активации открывается в верхнем левом углу окна (0, 0)](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-tasks-menu-at-0-0.png)
<!-- slide -->
![UI-13: Модалка YearReview рендерит пустую коробку «< 2025 >» без empty state, а в DayPanel справа видны сырые викилинки «Website Redesign»](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-journal-yearreview-blank-and-wikilink.png)
<!-- slide -->
![UI-12: В AddWidgetSheet почти все описания встроенных виджетов на русском экране остались на английском](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-arrange-untranslated-en.png)
````

````carousel
![UI-16: Медленная каскадная анимация Journal оставляет нижние привычки и 3-ю KPI-карточку почти невидимыми (~0.05 opacity) спустя 600–900ms](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-journal-entrance-invisible.png)
<!-- slide -->
![UI-18: В Content под рядом «Продолжить» появляется толстый системный горизонтальный скроллбар Windows](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-content-native-scrollbar.png)
<!-- slide -->
![UI-18 + UI-14: В кодблоке zenith-daily обрезается трекер «Water [- 2 glasse», торчит толстый нативный скроллбар, а дата капитализирована как «Четверг, 24 Сентября»](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-editor-daily-scrollbar.png)
<!-- slide -->
![UI-15: После смены языка (ZH -> RU) заголовки открытых вкладок Obsidian остаются на старом языке («内容» над «Библиотека»)](C:/Users/saifun/.gemini/antigravity/brain/bc110f50-2b72-460f-86e1-a809a1c36584/bug-stale-tab-lang.png)
````

9. **[HIGH] `UI-7` — Calendar Week view обрезает начало заголовков тайм-блоков, прячет название короткого слота и срезает метку `07:00`:**
   - **Файл:** [tasks-calendar.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks-calendar.css)
   - **Причина:** Высокие блоки (`>= 2` слотов) выравнивают текст по центру; в узкой колонке при `overflow: hidden; white-space: nowrap` срезаются и начало, и конец строки (`"Deep work: article template Website Redesign"` → `"ticle template We"`). Блок `16:00–16:30` теряет заголовок целиком, а `07:00` накрывается липкой шапкой All-Day.
10. **[HIGH] `UI-8` — Calendar Agenda центрирует заголовки задач, рисует двойную галочку у выполненных и перекрывает счётчики скроллбаром:**
    - **Файл:** [tasks-calendar.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks-calendar.css#L1275-L1285)
    - **Причина:** `button.zenith-tcal__row-title` задаёт `text-align: left`, но базовый стиль `button` в Obsidian использует `display: inline-flex; justify-content: center` → текст улетает в середину строки. У выполненных задач отображаются одновременно `[✓]` и зелёная `✓`.
11. **[HIGH] `UI-9` — Кнопки статуса в `Prayer` теряют фон при наведении (`background: inherit`) и становятся невидимыми:**
    - **Файл:** [prayer.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/prayer.css#L1145-L1150)
    - **Причина:** При hover `.is-ontime` / `.is-missed` в Light-теме белый текст остаётся на белом фоне; `.is-late` в Dark-теме оставляет тёмный `#241a03` на тёмном фоне.
12. **[HIGH] `UI-11` — Контекстные меню Obsidian открываются в координатах `(0, 0)` при клавиатурной/программной активации:**
    - **Файлы:** [TasksApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/TasksApp.tsx), [NotificationList.tsx](file:///e:/Projects/Obsidian/zenith-work/src/core/notifications/NotificationList.tsx#L55), [ProfilesSettings.tsx](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/ProfilesSettings.tsx#L135)
    - **Причина:** Вызов `menu.showAtMouseEvent(e.nativeEvent)` без проверки координат (при Enter/Space на кнопке `clientX/Y === 0`) вместо `showAtPosition` от `getBoundingClientRect()` элемента `currentTarget`.
13. **[HIGH] `UI-12` — `AddWidgetSheet` показывает непереведённые английские описания виджетов в русском интерфейсе:**
    - **Файл:** [AddWidgetSheet.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/AddWidgetSheet.tsx)
    - **Причина:** Почти все встроенные виджеты передают захардкоженный английский `description` без `descriptionKey` (переведены только «Сегодня» и «Цели»).
14. **[HIGH] `UI-13` — `YearReview` рисует абсолютно пустую модалку `< 2025 >`, а `DayPanel` выводит сырые викилинки `[[...]]`:**
    - **Файлы:** [YearReview.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/YearReview.tsx#L214), [DayPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/DayPanel.tsx#L208)
    - **Причина:** `YearReview` проверяет `moodMonths.length === 0`, что всегда `false` при наличии трекера настроения (массив содержит 12 `null`), скрывая empty state. `DayPanel` рендерит сырой `{task.title}` вместо `<TaskTitle>`.
15. **[MEDIUM] `UI-14` — Искажённая капитализация русских дат (`text-transform: capitalize`) в 6 CSS-правилах:**
    - **Файлы:** [dashboard.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css#L421), [L857](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css#L857), [L1055](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css#L1055), [journal.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/journal.css#L863), [tasks-calendar.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks-calendar.css#L190), [L1235](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks-calendar.css#L1235)
    - **Эффект:** `"Сентябрь 2026 Г."`, `"39-Я Нед."`, `"Четверг, 24 Сентября"`, `"Вторник, 1 Сентября"`. При этом в `PrayerApp` дата наоборот строчная (`"четверг, 24 сентября"`), что нарушает единообразие.
16. **[MEDIUM] `UI-15` — Заголовки вкладок не обновляются при смене языка, а после перезагрузки плагина остаются «призрачные» вкладки:**
    - **Причина:** Открытые `ItemView` не вызывают `leaf.updateHeader()` при смене локали (вкладки показывают `内容` над русской `Библиотека` и `日记` над `Сентябрь 2026`). При выключении/включении плагина фоновые вкладки превращаются в призрачные (`👻 zenith-*`).
17. **[MEDIUM] `UI-16` — Затянутые анимации появления оставляют элементы невидимыми >1 сек и игнорируют `.zenith-no-motion`:**
    - **Файлы:** [habitEntrance.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/habitEntrance.ts), [dashboard.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard.css#L2175-L2192)
    - **Причина:** В Journal нижние строки привычек и 3-я KPI-карточка на 600–900ms всё ещё имеют `opacity ~0.05`. В виджете Погоды подписи спарклайна задержаны на `880ms` (1.4с всего) и не отключаются классом `.zenith-no-motion`.
18. **[MEDIUM] `UI-18` — Толстые нативные горизонтальные скроллбары и обрезка в `ResumeRow` и `zenith-daily`:**
    - **Файлы:** [content.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/content.css), [editor.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/editor.css)
19. **[MEDIUM] `UI-19` — Доступность (a11y) и узкий сайдбар (`NavPanel`):**
    - [SettingsApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/SettingsApp.tsx#L97-L112): корневые пункты меню — кликабельные `<div>` без `role`/`tabIndex`/`onKeyDown` (недостижимы с клавиатуры).
    - [CheckboxCard.css](file:///e:/Projects/Obsidian/zenith-work/src/components/ui/CheckboxCard.css#L43-L45): `display: none` на `<input type="checkbox">` (исключает чекбокс из Tab-порядка и скринридеров).
    - [CalendarToolbar.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/CalendarToolbar.tsx): 6 иконочных кнопок без `aria-label` (только `title`).
    - Узкая правая боковая панель (`NavPanel`) обрезает 2-колоночные кнопки команд.
20. **[MEDIUM] `UI-20` — Кастомный `accentColor` игнорируется половиной интерфейса + захардкоженный `color: #fff`:**
    - [SettingsApp.css](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/SettingsApp.css), [CheckboxCard.css](file:///e:/Projects/Obsidian/zenith-work/src/components/ui/CheckboxCard.css), [fields.css](file:///e:/Projects/Obsidian/zenith-work/src/components/ui/fields/fields.css), [sync.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/sync.css), [notifications.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/notifications.css), [tasks-calendar.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/tasks-calendar.css) используют `var(--interactive-accent)` напрямую вместо `var(--zenith-accent)`, а ссылки в `TaskTitle` остаются фиолетовыми при розовом акценте `#e11d48`.
    - [sync.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/sync.css#L365), [content.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/content.css#L379), [dashboard-grid.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/dashboard-grid.css#L360) хардкодят `color: #fff` вместо `var(--text-on-accent, #fff)` (нечитаемо на светлых акцентах).
    - CTA-кнопка «Сохранить» в `TaskEditorModal` белая, тогда как в остальных модалках — акцентная.
21. **[LOW/MEDIUM] `UI-21` — Мелкие шероховатости UI (`FeedbackModal` и `StudyApp`):**
    - В русской `FeedbackModal` 4 пилюли категорий переносятся некрасиво `3+1` (`Нашёл ошибку` одиноко на 2-й строке), а в диагностике протекает устаревший ID модуля `picture` вместо `utilities`.
    - В `StudyApp` заголовок `"Первая пара · 4 пара"` звучит противоречиво на русском.

---

## 3. Функциональные ошибки по подсистемам

### 3.1. Ядро, безопасность, приватность, профили, UI-кит и ветка `feedback-hardening`

| ID | Приоритет | Файл | Описание и влияние | Тест |
| :--- | :---: | :--- | :--- | :---: |
| **CORE-1** | **HIGH** | [iconSvg.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/icons/iconSvg.ts#L76), [L265-L361](file:///e:/Projects/Obsidian/zenith-work/src/core/icons/iconSvg.ts#L265-L361) | **Обход SVG-санитайзера:** CSS-экранирование `\75rl(...)` и `image-set()` обходят проверку `url()` (возможны сетевые маячки); вложенный `<svg>` порождает невалидный XML (`</svg></g></svg>`); не ограничены `xmlns` и DOCTYPE internal subset. | ✅ |
| **CORE-2** | **HIGH** | [secrets.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/secrets.ts#L124-L184), [main.ts](file:///e:/Projects/Obsidian/zenith-work/src/main.ts#L178-L186) | **Безвозвратная потеря учётных данных:** если `backend.setSecret()` падает, `migrateSecretsToStorage()` всё равно возвращает `migrated = true`, после чего `toDisk()` стирает секреты из `data.json`. | ✅ |
| **CORE-3** | **HIGH** | [FeedbackModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/core/feedback/FeedbackModal.tsx#L76-L171), [L246-L337](file:///e:/Projects/Obsidian/zenith-work/src/core/feedback/FeedbackModal.tsx#L246-L337) | **Регрессия `feedback-hardening` (утечка PII):** если после ошибки отправки пользователь стер свой `contact` (email) или снял галку `includeDiagnostics`, `failedState.payload` **не обновляется** → клик по «Открыть GitHub Issue» публикует удалённый email и снятую диагностику публично на GitHub! Дополнительно: `markCompleted()` вызывается до проверки `mountedRef.current`; сообщение «скопировано в буфер» показывается даже при отказе clipboard; захардкоженные ID инпутов. | — |
| **CORE-4** | **HIGH** | [templates.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/templates.ts#L30-L73), [L223-L242](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/templates.ts#L223-L242) | **Регрессия `feedback-hardening` (шаблоны онбординга):** сфокусированные шаблоны (`minimum`, `habits`, `planning`, `prayer`, `study`, `reading`) при первом запуске **выключают** `core.folderIcons`, `core.updateCheck` и **`core.feedbackPrompt`** (ломая 5-дневный запрос фидбека для большинства новых пользователей). Шаблон `"Everything"`, наоборот, включает opt-in `tasks.uriCapture`, `sync`, `editor` вопреки `TEMPLATE_UNTOUCHED`. | ✅ |
| **CORE-5** | **HIGH** | [profiles.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/profiles.ts#L110), [L142](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/profiles.ts#L142), [L398-L444](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/profiles.ts#L398-L444) | **Валидация и безопасность импорта профилей:** `parseProfile()` пропускает опасные значения вне диапазона (`calendarSlotMinutes: 0`, `dashboardLifeYears: 1000000`), а также тихо импортирует произвольные `navigatorPanelButtons` (запуск любых команд Obsidian) и `dashboardBgUrl` (внешний URL-маячок), показывая пользователю лишь `"N settings changed"`. | ✅ |
| **CORE-6** | **HIGH** | [DataService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/DataService.ts#L128-L359) | **Гонки индексации и чтение бинарников:** очистка `dirty` после асинхронной перезагрузки стирает свежие правки; параллельные `flushDirty()` не сериализованы; переименование не-Markdown бинарного файла (PNG/PDF/MP4) обходит фильтр `!isMd && !oldPath` и пытается читать бинарник как UTF-8 Markdown. | — |
| **CORE-7** | **HIGH** | [VaultScaffoldService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/VaultScaffoldService.ts#L22-L34), [L79-L89](file:///e:/Projects/Obsidian/zenith-work/src/core/VaultScaffoldService.ts#L79-L89) | **Неполная структура волта:** `VAULT_STRUCTURE` не создаёт `DEFAULT_TASKS_FOLDER` (`10 Inbox/Tasks`) и `DEFAULT_JOURNAL_FOLDER` (`15 Journal/Daily note`). Дополнительно возможна коллизия имён архива в пределах одной минуты. | ✅ |
| **CORE-8** | **HIGH** | [scheduler.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/scheduler.ts#L131-L224) | **Пропуск событий планировщика:** перевод системных часов назад молча пропускает события до совпадения со старым временем; зазор в миллисекунды между `run()` и `arm()` теряет события на границе минуты. | — |
| **CORE-9** | **HIGH** | [ModuleManager.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/ModuleManager.ts#L151-L176) | `unloadAll()` не поставлен в очередь операций (`queue`), из-за чего гоняется с активным `syncActive()`. | — |
| **CORE-10** | **HIGH** | [markdownSections.ts](file:///e:/Projects/Obsidian/zenith-work/src/services/markdownSections.ts#L52-L95) | `insertUnderHeading()` не пропускает YAML frontmatter → при наличии комментария `# Tasks` внутри frontmatter задача вставляется прямо в YAML, ломая метаданные заметки. | ✅ |
| **CORE-11** | **HIGH** | [updateCheck.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/updateCheck.ts#L38-L68) | Отсутствует проверка выгрузки плагина (показывает `Notice` уже после выгрузки) и нет таймаута запроса (кнопка в `AboutPanel` может зависнуть на «Проверка…»). | — |
| **CORE-12** | **HIGH** | [Modal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/components/shared/Modal.tsx), [SearchField.tsx](file:///e:/Projects/Obsidian/zenith-work/src/components/ui/fields/SearchField.tsx), [controls/index.tsx](file:///e:/Projects/Obsidian/zenith-work/src/settings/controls/index.tsx#L407-L412), [StarRating.tsx](file:///e:/Projects/Obsidian/zenith-work/src/components/shared/StarRating.tsx) | **Дефекты общего UI-кита:** focus-trap в `Modal.tsx` ломает `Shift+Tab` внутри портального `Popover`, оставляет вечный lock скролла `body` при перекрывающихся модалках, даёт инверсию `z-index` поверх нативных модалок и ghost-click на таче (`onMouseDown`); `SearchField` по `Escape` внутри `<Modal>` одновременно очищает поле И закрывает модалку; `NumberInput` превращает пустое поле `""` в `0` (`Number("") === 0`); `StarRating` залипает по hover на таче (нельзя сбросить), имеет невалидную ARIA-разметку и английский текст. | — |
| **CORE-13** | **MEDIUM** | [uriRequest.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/uri/uriRequest.ts), [inspect.ts](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/debug/inspect.ts) | `uriRequest.ts` переполняет 310-значное число в `Infinity`; `maskSecrets()` в `StateInspector` оставляет `syncS3AccessKey` в открытом виде. | ✅ |

---

### 3.2. Модули продуктивности (`dashboard`, `tasks`, `tasks-calendar`, `projects`, `study`)

| ID | Модуль | Приоритет | Файл | Описание и влияние | Тест |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **DASH-1** | Dashboard | **HIGH** | [DashboardGrid.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/DashboardGrid.tsx#L327-L348) | **Необратимая потеря раскладки:** временное выключение любого модуля/виджета при открытом дашборде навсегда удаляет сохранённые позиции, бандлы и копии `#2`/`#3` из настроек. | — |
| **DASH-2** | Dashboard | **HIGH** | [BundleInspector.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/BundleInspector.tsx#L46-L52), [bundleTypes.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/grid/bundleTypes.ts#L210-L219) | `renameBundle()` вызывает `.trim()` на каждом нажатии клавиши — **невозможно ввести пробел** в названии бандла. | ✅ |
| **DASH-3** | Dashboard | **HIGH** | [BundleCard.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/BundleCard.tsx#L364-L384), [GridWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/GridWidget.tsx#L322-L336) | Клавиши стрелок / `Home` / `End` внутри инпутов внутри виджетов перехватываются родителем и листают бандлы или двигают карточки по сетке. | — |
| **TASK-1** | Tasks | **HIGH** | [TaskEditorModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/TaskEditorModal.tsx#L142), [SubtaskEditorModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/SubtaskEditorModal.tsx#L66) | При выключенном `tasks.timer` редактирование любой задачи с часовой целью `🎯 Xh/w` молча конвертирует её в штучную цель `🎯 X/w`. | — |
| **TASK-2** | Tasks | **HIGH** | [timerService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/timerService.ts#L109-L159) | Записывает `⏱` без защиты `expectedTitle` (риск порчи соседней строки), затирает параллельно добавленное время, и оставляет неостанавливаемый зомби-таймер при удалении задачи/файла. | — |
| **TASK-3** | Tasks | **HIGH** | [TaskStats.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/TaskStats.tsx#L97-L105), [taskStats.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskStats.ts#L62-L148) | Главный счётчик выводит `done` **за всё время**, но подписывает выбранным периодом (`На этой неделе`); режим `range='week'` обрезает `streak` (15-дневный стрик падает до `<= 8`) и очищает 51 неделю heatmap. | ✅ |
| **TASK-4** | Tasks | **HIGH** | [TaskList.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/TaskList.tsx#L182-L195) | Перетаскивание обычной задачи на строку шага цели молча переносит задачу внутрь `Goals.md`. | — |
| **TASK-5** | Tasks | **HIGH** | [taskWriter.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskWriter.ts#L319), [L362-L376](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskWriter.ts#L362-L376) | Отмена добавления (`removeAddedTask`) бросает подзадачи «сиротами»; `addTask` пишет пустые строки `- [ ] ` для незаполненных подзадач. | — |
| **TASK-6** | Tasks | **HIGH** | [taskDetails.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskDetails.ts#L278-L289) | `detailRange()` считает сырую длину `.length` вместо ширины табов → теряет табулированные детали под 2-пробельными задачами и проглатывает 4-пробельные соседние строки. | ✅ |
| **TASK-7** | Tasks | **HIGH** | [taskReminders.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskReminders.ts#L215) | Передаёт 1-индексный `lineNumber` в 0-индексную `openFileAtLine` (прыжок со сдвигом на 1 строку); глобальная команда `quick-add-task` остаётся активной при выключенном модуле `tasks`. | — |
| **CAL-1** | Calendar | **HIGH** | [calendarTasks.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/services/calendarTasks.ts#L156-L163) | Отменённые задачи без дедлайна игнорируют дату отмены `cancelledDate` (`❌`) и полностью пропадают из календаря. | ✅ |
| **CAL-2** | Calendar | **HIGH** | [TasksCalendarApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/TasksCalendarApp.tsx#L342-L344) | При выключенном флаге `calendar.dailyNotes` клик по дате всё равно создаёт/открывает ежедневную заметку (проверяется `journalOn` вместо флага фичи). | — |
| **CAL-3** | Calendar | **HIGH** | [useScheduleDrag.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/useScheduleDrag.ts#L134-L196), [L303-L312](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/useScheduleDrag.ts#L303-L312) | Утечка 4 слушателей `window` при unmount во время перетаскивания; зависание «призрачного» блока при ошибке записи; полное отсутствие touch-жестов перемещения/ресайза на мобильных. | — |
| **CAL-4** | Calendar | **MEDIUM** | [calendarDrag.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/services/calendarDrag.ts) | Ресайз блока `23:45` вниз выдаёт `24:00`, которое `taskFormat` отклоняет при сохранении. | ✅ |
| **PROJ-1** | Projects | **HIGH** | [projectStats.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/projects/services/projectStats.ts#L17-L29) | Отменённые задачи (`- [-]`) считаются в `totalTasks` → проекты и связанные цели навечно застревают на `<100%` и ложно помечаются просроченными. | ✅ |
| **PROJ-2** | Projects | **HIGH** | [projectWriter.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/projects/services/projectWriter.ts#L101-L145) | Регистрозависимая проверка коллизии имён падает на Windows/macOS; не очищается устаревший YAML-ключ `start:`. | — |
| **PROJ-3** | Projects | **HIGH** | [ProjectForm.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/projects/components/ProjectForm.tsx#L163), [ProjectsApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/projects/components/ProjectsApp.tsx#L244-L263) | Протекает UI `projects.taskLinks` при выключенной фиче; статистика на карточке отстаёт от оптимистичного переключения задач; не перезагружаются повторяющиеся задачи. | — |
| **STUD-1** | Study | **HIGH** | [LessonForm.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/components/LessonForm.tsx#L75-L76), [L139-L152](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/components/LessonForm.tsx#L139-L152) | Переключение пары со звонков на «Своё время» сохраняет старый `lesson.n` (пара прилипает к неверной строке и прячет своё время); кастомное переопределение только `end` скрывается в форме. | — |
| **STUD-2** | Study | **HIGH** | [studyImport.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/studyImport.ts#L191-L225), [studyModel.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/studyModel.ts#L110-L162) | Инвертированное время (`end <= start`) проходит импорт с `0` ошибок, но `lessonTimes()` возвращает `null`, тихо скрывая пары во всём интерфейсе. | ✅ |
| **STUD-3** | Study | **HIGH** | [studyTime.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/studyTime.ts#L28-L34) | Пустой `anchor` после AI-импорта приводит к повторению 1-й недели на стыке 53-недельного ISO-года (`2026-12-28 → 2027-01-04`). | ✅ |
| **STUD-4** | Study | **HIGH** | [studyTime.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/studyTime.ts#L121-L234), [calendarClasses.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/study/calendarClasses.ts#L34) | Пересекающиеся пары с разным временем окончания пропадают из `NowCard`, накладываются в `DayBand` и выдают дублирующиеся React-ключи в `TimeGrid`. | — |

---

### 3.3. Модули жизни и медиа (`journal`, `content`, `prayer`, `weather`, `utilities`, `media`)

| ID | Модуль | Приоритет | Файл | Описание и влияние | Тест |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **JRNL-1** | Journal | **HIGH** | [journalParser.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/services/journalParser.ts#L104-L121) | `readTrackerValues()` молча отбрасывает любые строковые YAML-значения (`"4"`, `"yes"`) и явный `false`. | ✅ |
| **JRNL-2** | Journal | **HIGH** | [journalParser.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/services/journalParser.ts#L25-L90), [journalWriter.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/services/journalWriter.ts#L90-L96) | Заметка только с секцией Highlights по собственному дефолтному шаблону Zenith даёт **`0` слов** и обрывает стрик ведения дневника. | ✅ |
| **JRNL-3** | Journal | **HIGH** | [DayPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/DayPanel.tsx#L65), [TodayWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/TodayWidget.tsx#L91-L95) | Обрезка `PREVIEW_CHARS = 600` срезает `## Notes` и занижает счётчик Highlights; заметки без заголовка `## Notes` всегда показывают пустой промпт. | — |
| **JRNL-4** | Journal | **HIGH** | [HabitTrack.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/HabitTrack.tsx#L22-L36), [YearPixels.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/components/YearPixels.tsx#L39-L49), [summary.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/services/summary.ts#L135-L155) | **Полная инверсия quit-привычек (отказ от вредного):** удержался (`kept`) отображается как «Не выполнено»/пустой квадрат, срыв (`slip`) — как «Выполнено»/яркий акцент; будущие дни читаются как «Не выполнено»; `summary.ts` засчитывает незаполненные дни как срывы. | ✅ |
| **JRNL-5** | Journal | **MEDIUM** | [journalDates.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/journal/services/journalDates.ts) | Валидатор дат принимает невозможную дату `2026-02-30`. | ✅ |
| **CONT-1** | Content | **HIGH** | [contentFormat.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentFormat.ts#L49-L60), [contentParser.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentParser.ts#L34) | Одна заметка с YAML-массивом `creator: [Author A, Author B]` кидает `TypeError`, который валит `Promise.all` и **обрушивает загрузку всей библиотеки Content**. | ✅ |
| **CONT-2** | Content | **HIGH** | [ProgressControl.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ProgressControl.tsx#L41-L45) | Стирание цифры в поле `total` (`300 → 30`) немедленно обрезает `current` (`50 → 30`), ставит статус `completed` и записывает `finished: today`. | — |
| **CONT-3** | Content | **HIGH** | [contentImport.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentImport.ts) | **Букет багов импорта:** UTF-8 BOM ломает Anixart и превращает `watched.csv` Letterboxd в `backlog`; `watchlist.csv` Letterboxd импортирует непросмотренные фильмы как **`completed`**; коллизия дубликатов между типами (фильм `Dune` бьётся с книгой `Dune`); повторные просмотры в дневнике создают дубли файлов; баги с датами MAL `2020-00-00` и двойным XML-unescape. | ✅ |
| **CONT-4** | Content | **HIGH** | [contentWriter.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentWriter.ts#L126), [L146](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentWriter.ts#L146), [L211-L238](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/contentWriter.ts#L211-L238) | `sanitizeFileName()` пропускает скрытые dotfiles (`.hackSign.md`), зарезервированные имена Windows (`CON`, `PRN`), управляющие символы и имена длиннее лимита ФС (`ENAMETOOLONG`); баг фильтрации `genres: [""]`. | — |
| **CONT-5** | Content | **MEDIUM** | [readings.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/services/readings.ts) | Цепочка статусов `completed → in-progress → backlog → in-progress → completed` «замораживает» массив `readings[]` (повторное прочтение перестаёт добавляться). | ✅ |
| **PRAY-1** | Prayer | **HIGH** | [prayerTable.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerTable.ts#L201-L223) | Незавершённые fetch-запросы к Aladhan после выгрузки модуля запускают бесконечные таймеры ретраев при **выключенном** модуле `Prayer`. | — |
| **PRAY-2** | Prayer | **HIGH** | [prayerStats.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerStats.ts#L59-L63), [prayerProvider.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerProvider.ts#L164-L182) | `witr: missed` и `duha: no` засчитываются в статистике как выполненные (`true`); `unwrapDay()` сдвигает `midnight` на `+24ч`, когда `midnight < isha`. | ✅ |
| **PRAY-3** | Prayer | **HIGH** | [PrayerReminderService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/PrayerReminderService.ts#L55-L118) | Пропускает напоминания о вчерашнем Иша после полуночи и игнорирует `prayerHijriOffset`. | — |
| **WTHR-1** | Weather | **HIGH** | [sun.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/sun.ts#L48-L52) | `locationNowMs()` на кэшированных данных **прыгает на 60 минут назад** на границе часа (`:59 → :00`), замирает в офлайне и ошибается на 30–45 мин в дробных часовых поясах (Индия/Непал). | ✅ |
| **WTHR-2** | Weather | **HIGH** | [WeatherWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/WeatherWidget.tsx#L183-L212), [L263](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/WeatherWidget.tsx#L263), [WeatherExpanded.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/components/WeatherExpanded.tsx#L61-L133) | Гонка устаревших ответов при быстрой смене города; виджет не автообновляется по истечении 30-мин TTL; `sm`-спарклайн и `WeatherExpanded` игнорируют флаги `weather.hourly` и `weather.sun`; `weatherForecastDays = 0` показывает 10 дней. | — |
| **WTHR-3** | Weather | **HIGH** | [geocode.ts](file:///e:/Projects/Obsidian/zenith-work/src/services/geocode.ts#L347-L426) | Spread в `reverseGeocode` затирает fallback `name` значением `undefined`; точные GPS-координаты отправляются на сторонний `BigDataCloud` без явного согласия; захардкожен английский `'Current location'`. | — |
| **UTIL-1** | Utilities | **HIGH** | [TimerWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/utilities/components/TimerWidget.tsx#L47-L49), [L162-L193](file:///e:/Projects/Obsidian/zenith-work/src/modules/utilities/components/TimerWidget.tsx#L162-L193) | После завершения любого таймера компонент **бесконечно перерисовывается с частотой 1 Гц** (тратя CPU/батарею), т.к. `timerEndsAt` остаётся truthy; `TimerSettings` даёт менять `timerMinutes` на ходу. | — |
| **MEDIA-1** | Media | **HIGH** | [mediaService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/media/mediaService.ts#L15-L31) | В обход `imageSource.ts` разрешает опасные схемы `file://` и произвольные `data:text/html`. | ✅ |
| **MEDIA-2** | Media | **HIGH** | [MediaBannerService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/media/MediaBannerService.ts#L29-L134) | Утечка коллбэка `onLayoutReady` при раннем `stop()`; уничтожает и пересоздаёт DOM-элемент `<img>` на каждом `layout-change` Obsidian (баннер мигает и сбрасывает GIF при каждом переключении вкладок). | — |

---

### 3.4. Платформенные модули (`sync`, `search`, `navigator`, `editor`)

| ID | Модуль | Приоритет | Файл | Описание и влияние | Тест |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **SYNC-1** | Sync | **HIGH** | [s3Remote.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/s3Remote.ts#L135-L381), [sigv4.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/remotes/sigv4.ts) | Несоответствие кодирования символов `!'()*` в подписи SigV4 → `403 SignatureDoesNotMatch` на заметках со скобками/апострофами; `403` при path-prefix эндпоинте; пустой заголовок mtime парсится как `0`. | — |
| **SYNC-2** | Sync | **HIGH** | [SyncEngine.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/SyncEngine.ts#L418-L420), [L817-L819](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/SyncEngine.ts#L817-L819), [canvasMerge.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/canvasMerge.ts) | **`mergeCanvas` — 100% недостижимый мёртвый код:** `isMergeableKey()` проверяет только `.md`, поэтому `.canvas` никогда не попадают в умное слияние (вдобавок `mergeCanvas` теряет `preserved`-ноды). | ✅ |
| **SYNC-3** | Sync | **HIGH** | [conflictResolve.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/conflictResolve.ts#L80-L291) | `mergeMarkdown()` теряет многострочные YAML-списки (`aliases:`, `tags:`) и проваливает автослияние при разнице окончаний строк `CRLF` vs `LF` (Windows ↔ macOS/iOS). | ✅ |
| **SYNC-4** | Sync | **HIGH** | [SyncEngine.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/SyncEngine.ts#L266-L491), [syncPlan.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/syncPlan.ts#L449-L457) | Выполняет удаления даже после ошибок передачи в том же прогоне; `keep_both` не загружает конфликтную копию и игнорирует `nameLimit`; `pull() === null` затирает `prev`; `sameLocal()` с 2-секундным допуском **игнорирует одноразмерные правки** (переключение `- [ ]` ↔ `- [x]`). | ✅ |
| **SYNC-5** | Sync | **HIGH** | [SyncModule.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/SyncModule.ts#L96-L113), [L257-L265](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/SyncModule.ts#L257-L265), [RemoteAuthPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/components/RemoteAuthPanel.tsx) | `isConfigured()` не реагирует на смену пароля/токена/бакета; у `<RemoteAuthPanel>` отсутствует `key={remoteKind}` (ломает переключение провайдера в процессе авторизации); OAuth-обработчик `params.error` отменяет вход и показывает поддельный `Notice` без проверки `state`; `FileSyncService` создаёт новый `OAuthSession` на каждый вызов (гонка refresh-токенов). | — |
| **SYNC-6** | Sync | **HIGH** | [settingsSync.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/settingsSync.ts#L154-L218), [L407-L516](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/settingsSync.ts#L407-L516) | `stop()` очищает слушателей до уведомления; несериализованный `applyEnabledState()` течёт дублирующими таймерами; HLC обходит `MAX_DRIFT_MS` при перезапуске; незащищённый конкурентный `pull()` коммитит `base` до `applyIncoming()`; `trimJournal()` — мёртвый код. | — |
| **SYNC-7** | Sync | **HIGH** | [cryptoRemote.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/crypto/cryptoRemote.ts), [vaultCrypto.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/crypto/vaultCrypto.ts) | **Криптографическая гигиена:** `KEY_CACHE` хранит открытый пароль в памяти процесса глобально; имя файла в волте содержит несолёный FNV-1a хэш пароля; `vaultCrypto.ts` не проверяет минимальный порог итераций KDF и длины соли при расшифровке. | — |
| **PLAT-1** | Search | **HIGH** | [HotkeyField.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/search/components/HotkeyField.tsx#L42) | Захардкожена английская строка `'Zenith: Search'` — поиск хоткея в настройках **сломан в RU и ZH**. | — |
| **PLAT-2** | Navigator | **HIGH** | [NavPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/navigator/components/NavPanel.tsx#L275-L278) | Перестановка вкладок в боковой панели вытирает временно выключенные модули из общего массива `navigatorOrder` (ломает порядок на других устройствах при синхронизации). | — |
| **PLAT-3** | Editor | **HIGH** | [fences.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/editor/code/fences.ts), [livePreview.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/editor/code/livePreview.ts), [readingView.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/editor/code/readingView.ts), [editor.css](file:///e:/Projects/Obsidian/zenith-work/src/styles/editor.css#L215-L232) | 4-пробельный отступ перед ```` ``` ```` парсится как fence (нарушение CommonMark); горизонтальная линия `---` в начале заметки воспринимается как незакрытый frontmatter и **отключает декорирование всех кодблоков в файле**; кодблоки внутри callout не декорируются в Live Preview; регистрозависимая проверка `Mermaid`/`Dataview`; номера строк в Live Preview наползают на код внутри списков (`.HyperMD-list-line`). | ✅ |

---

## 4. Жизненный цикл, утечки памяти, производительность и Obsidian Store

1. **Утечки ресурсов при повторных открытиях / ранней выгрузке:**
   - [mobileInsets.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/mobileInsets.ts) — утечка отсоединённых DOM-поддеревьев и `ResizeObserver`.
   - [ZenithSettingTab.ts](file:///e:/Projects/Obsidian/zenith-work/src/settings/ZenithSettingTab.ts) — повторный вызов `display()` без `hide()` течёт React-корнями.
   - [iconRegistry.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/icons/iconRegistry.ts) — никогда не очищает удалённые паки/иконки из памяти.
   - Незащищённые коллбэки `workspace.onLayoutReady()` (нет проверки `unloaded`) в [main.ts](file:///e:/Projects/Obsidian/zenith-work/src/main.ts), [DataService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/DataService.ts), [FolderIconService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/FolderIconService.ts), [MediaBannerService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/media/MediaBannerService.ts), `NavigatorModule`.
   - [useScheduleDrag.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/useScheduleDrag.ts) (4 слушателя `window`), [prayerTable.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerTable.ts) (таймеры ретраев после `unload`), [TimerWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/utilities/components/TimerWidget.tsx) (вечный 1 Гц рендер), [settingsSync.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/settingsSync.ts) (дублирующие таймеры).
2. **Производительность и размер бандла:**
   - `main.js` весит **`2.59 МиБ`** (`2 715 КБ`), `styles.css` — **`577 КиБ`** (из которых `100 КБ` — inline-шрифты Spectral и `~60+ КБ` JS — отладочные галереи `DebugPanel`, попадающие в прод). На мобильных устройствах iOS/Android это напрямую замедляет холодный старт плагина.
   - Позитивный результат: горячее выключение и включение плагина в живом Obsidian 1.15.1 прошло без утечек команд, классов на `document.body`, баннеров и открытых диалогов (единственное замечание — фоновые вкладки превращаются в `👻 zenith-*` при релоаде).
3. **Соответствие требованиям Obsidian Community Plugin Store:**
   - `eslint.obsidian.mjs` выдаёт 1 предупреждение: [ZenithSettingTab.ts](file:///e:/Projects/Obsidian/zenith-work/src/settings/ZenithSettingTab.ts#L19) (`obsidianmd/settings-tab/prefer-setting-definitions` — настройки не видны в поиске настроек Obsidian 1.13+).
   - **Несоответствие декларации приватности** (см. раздел 5.2): в Store строго проверяется соответствие `privacy.md` / `README` реальным сетевым вызовам (`BigDataCloud`, `saifun.space/api/feedback`, внешние URL обоев/баннеров).

---

## 5. Локализация (EN / RU / ZH) и расхождения документации

### 5.1. Дефекты локализации
- **[HIGH] 67 отсутствующих ключей в китайской локали (`zh`):** `en: 2687`, `ru: 2755`, `zh: 2620` ([i18n.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/i18n.ts), [i18n.zh.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/i18n.zh.ts)). При этом встроенный аудит `StringsAudit` в `DebugPanel` проверяет только EN vs RU и рапортует *«Все добавленные ключи отвечают на обоих языках»*, маскируя дыры в `zh`.
- **[HIGH] Отсутствующий динамический ключ во всех 3 языках:** `inbox.unmergeable.not decodable as text` ([SyncEngine.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/services/SyncEngine.ts#L406), [FileSyncPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/sync/components/FileSyncPanel.tsx#L217)).
- **[MEDIUM] Непереведённые английские строки в RU/ZH:**
  - Описания почти всех виджетов в [AddWidgetSheet.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/components/AddWidgetSheet.tsx) (`UI-12`).
  - `RU['sync.settings.kind'] = 'Backend'` ([i18n.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/i18n.ts#L3471)).
  - Все статусы, ошибки, OAuth- и криптосообщения файловой синхронизации, подписи `canvasMerge`, `'Current location'` в [geocode.ts](file:///e:/Projects/Obsidian/zenith-work/src/services/geocode.ts), ARIA-подписи `StarRating`, метки явных блоков ```` ```text ```` / ```` ```plaintext ````.
- **[MEDIUM] Ошибка склонения множественного числа в русском:** `habits.totalDone` ([i18n.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/i18n.ts#L3244-L3246)) переключается на единственное число на `1, 21, 31...` (`"Привычка выполнена 21 раз"` вместо правильной формы).

### 5.2. Расхождения документации (`docs/*` и `README*.md`)
- [docs/en/search.md](file:///e:/Projects/Obsidian/zenith-work/docs/en/search.md), [docs/ru/search.md](file:///e:/Projects/Obsidian/zenith-work/docs/ru/search.md) и `README*.md` всё ещё утверждают, что поиск **не ищет** по заметкам и тексту волта (устарело).
- [docs/en/features.md](file:///e:/Projects/Obsidian/zenith-work/docs/en/features.md) и [docs/ru/features.md](file:///e:/Projects/Obsidian/zenith-work/docs/ru/features.md) упускают `core.feedbackPrompt`, `tasks.goals`, `content.series`, Search и Sync.
- [docs/en/privacy.md](file:///e:/Projects/Obsidian/zenith-work/docs/en/privacy.md) и [docs/ru/privacy.md](file:///e:/Projects/Obsidian/zenith-work/docs/ru/privacy.md) **противоречат коду:**
  1. Не упоминают сетевые запросы от URL обоев Dashboard, URL виджета Picture и URL Media-баннеров.
  2. Противоречат факту отправки координат в `BigDataCloud` из `PrayerNoPlace` даже в `local`-режиме расчёта намазов.
  3. Заявление в `README` *"no server of its own"* прямо противоречит добавленному в ветке `feedback-hardening` эндпоинту `saifun.space/api/feedback` (необходимо явно синхронизировать `README` и `privacy.md`).
- [docs/en/encryption.md](file:///e:/Projects/Obsidian/zenith-work/docs/en/encryption.md) и [docs/ru/encryption.md](file:///e:/Projects/Obsidian/zenith-work/docs/ru/encryption.md) утверждают, что base32 увеличивает длину на `+20%` вместо фактических **`+60%`**.

---

## 6. Концептуальный и UX-аудит

### 6.1. Матрица нарушений инварианта «Выключено = выключено» (16+ утечек)

| Выключенный модуль / фича | Что продолжает работать или показываться | Место в коде |
| :--- | :--- | :--- |
| `tasks` (модуль) | Индексация `tasksFolderPath` в `DataService` + глобальная команда `quick-add-task` | [DataService.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/DataService.ts), [taskReminders.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/services/taskReminders.ts) |
| `notifications` (или центр) | Глобальная команда `open-notifications` | `src/core/notifications` |
| `tasks.timer` | Редактирование задачи с `🎯 Xh/w` переписывает её в `🎯 X/w` | [TaskEditorModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/TaskEditorModal.tsx#L142), [SubtaskEditorModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks/components/SubtaskEditorModal.tsx#L66) |
| `tasks.attachments` | Утечка UI/обработки в `SubtaskList` | `src/modules/tasks` |
| `calendar.dailyNotes` | Клик по дате всё равно открывает/создаёт daily note | [TasksCalendarApp.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/TasksCalendarApp.tsx#L342-L344) |
| `projects.taskLinks` | Утечка UI связей в `ProjectForm`, `GoalTree`, `GoalsWidget` | [ProjectForm.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/projects/components/ProjectForm.tsx#L163) |
| `journal.*` (подфичи) | Утечки между `SummaryBlock`, `YearReview`, `DailyNoteBlock`, `TodayWidget`, `JournalApp` | `src/modules/journal` |
| `content.readings` | `ContentDetailModal` показывает/редактирует прочтения | [ContentDetailModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ContentDetailModal.tsx) |
| `content.quickIncrement` | `useContentMenu` всё равно показывает быстрый `+1` | [useContentMenu.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/useContentMenu.ts) |
| `content.genreFilter` | `ContentStats` игнорирует выключение фильтра жанров | [ContentStats.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/content/components/ContentStats.tsx) |
| `weather.hourly` / `weather.sun` | Игнорируются в `sm`-спарклайне `WeatherWidget` и в `WeatherExpanded` | [WeatherWidget.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/WeatherWidget.tsx#L263), [WeatherExpanded.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/weather/components/WeatherExpanded.tsx#L61-L133) |
| `prayer` (модуль) | Незавершённые fetch-запросы ставят бесконечные retry-таймеры | [prayerTable.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/prayer/prayerTable.ts#L201-L223) |
| `media` (модуль) | `onLayoutReady` срабатывает после раннего `stop()` | [MediaBannerService.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/media/MediaBannerService.ts#L29-L134) |
| `utilities` (виджеты) | Утечки состояния/подфич в `TimeWidget` и `CountdownWidget` | `src/modules/utilities` |

### 6.2. Пробелы мобильного паритета (Desktop vs Touch)
- **Нет `useLongPress`** в `Content` (`ContentCard`, `ContentRow`, `ResumeRow`, `ContentWidget`) и `Prayer` (`PrayerTile`) — на телефоне недоступны контекстные действия (включая отметку намаза с доп. статусами).
- **Нет touch-перетаскивания и ресайза** тайм-блоков в `TimeGrid` ([useScheduleDrag.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/tasks-calendar/components/useScheduleDrag.ts)).
- **Hover-only элементы (`opacity: 0` до наведения):** кнопка сброса `.zenith-stars__clear` и кнопка редактирования `.zenith-media-banner__edit` невидимы/необнаружимы на тач-экранах.
- **`ActionButton danger`** без hover выглядит идентично обычной кнопке (нет визуального предупреждения на мобильных).
- Автосворачивание боковой панели в [NavPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/modules/navigator/components/NavPanel.tsx) захардкожено на `rightSplit` (не работает, если панель открыта слева).

### 6.3. Информационная архитектура и UX-шероховатости
- **Расположение настроек:** `core.updateCheck` и `core.feedbackPrompt` спрятаны внутри раздела **Хранилище (Vault)**, хотя относятся к самому плагину («О плагине» / «Общие»).
- **Стартовый модуль (`defaultModuleId`):** позволяет выбрать неинтерактивный `editor` (ничего не открывает) или выключенный модуль.
- **Устаревший ID `picture`:** `UtilitiesModule` до сих пор зарегистрирован под legacy ID `picture` — это просачивается в диагностику `FeedbackModal`, `ModuleDiagnostics` и даёт «мёртвую» шестерёнку настроек в списке активных модулей.
- **Смешение контекстов в `NavPanel`:** кнопка `Выбор изображения` (выбор баннера заметки) стоит в одном ряду с основными рабочими пространствами (Дашборд, Задачи, Дневник, Библиотека).

---

## 7. Приоритизированный план исправлений и ручной чеклист

### P0 — До релиза (блокеры, потеря/порча данных, регрессии `feedback-hardening`)
1. Починить оба бесконечных цикла: [iconSvg.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/icons/iconSvg.ts) (`CRIT-1`) и [dashboardPresets.ts](file:///e:/Projects/Obsidian/zenith-work/src/modules/dashboard/dashboardPresets.ts) (`CRIT-3`).
2. Починить регрессии текущей ветки `feedback-hardening`: утечку PII в [FeedbackModal.tsx](file:///e:/Projects/Obsidian/zenith-work/src/core/feedback/FeedbackModal.tsx) (`CORE-3`), выключение `core.feedbackPrompt`/`folderIcons`/`updateCheck` в [templates.ts](file:///e:/Projects/Obsidian/zenith-work/src/core/profiles/templates.ts) (`CORE-4`), перелив [AboutPanel.tsx](file:///e:/Projects/Obsidian/zenith-work/src/settings/components/AboutPanel.tsx) на `390px` (`UI-4`) и синхронизировать `privacy.md`/`README` (`saifun.space/api/feedback`).
3. Устранить потерю и порчу данных: `taskHours` `1000h → 1h` (`CRIT-4`), кросс-запись в `ContentDetailModal` (`CRIT-5`), потерю секретов в `secrets.ts` (`CORE-2`), обвал библиотеки на YAML-массиве `creator` (`CONT-1`), вставку задач в YAML frontmatter (`CORE-10`).
4. Починить критические баги Sync: декодирование `+` в S3 (`CRIT-7`), сохранение `eTag` после `stampMtime` в OneDrive (`CRIT-8`), 4 бага WebDAV (`CRIT-9`), а также включить `.canvas` в `isMergeableKey` (`SYNC-2`).
5. Вернуть возможность отмечать прошедшие намазы `'ontime'` в `Prayer` (`CRIT-6`) и починить зависание `projectsLoading` (`CRIT-2`).

### P1 — Ближайший патч (ключевые UX/UI и функциональные поломки)
1. **UI/Визуал:** починить `Escape` в `Popover` через Obsidian `Scope` (`UI-1`), перенос чипсов в `SettingsApp.css` (`UI-2`), контрастность заголовка/карточек в Light-теме с обоями (`UI-3`), мобильные заголовки Content/Journal (`UI-5`, `UI-6`), Calendar Week/Agenda (`UI-7`, `UI-8`), hover кнопок `Prayer` (`UI-9`), безопасную зону лайтбокса (`UI-10`), `showAtPosition` для меню (`UI-11`), переводы `AddWidgetSheet` (`UI-12`) и пустой `YearReview` + викилинки `DayPanel` (`UI-13`).
2. **Функционал:** инверсия quit-привычек (`JRNL-4`), потеря `Highlights`-стриков и строковых трекеров (`JRNL-1`, `JRNL-2`), баги импорта Letterboxd/Anixart (`CONT-3`), потеря раскладки дашборда при выключении фич (`DASH-1`), ввод пробела в бандлах (`DASH-2`), отменённые задачи в Calendar/Projects (`CAL-1`, `PROJ-1`), `Study` (`STUD-1..3`), `Weather` (`WTHR-1`), `Editor` (`PLAT-3`), `Search` `HotkeyField` (`PLAT-1`), `Media` схемы URL (`MEDIA-1`) и мигание баннера (`MEDIA-2`), `TimerWidget` 1 Гц (`UTIL-1`).
3. **Безопасность:** закрыть обход SVG-санитайзера (`CORE-1`), валидацию/предупреждения в импорте профилей (`CORE-5`), OAuth `state` и KDF-пороги (`SYNC-5`, `SYNC-7`).

### P2 — Полировка UX, a11y, i18n и архитектура
- Закрыть все 16+ утечек «Выключено = выключено» и пробелы мобильного паритета (`useLongPress`, touch drag/resize, видимость danger/clear-кнопок).
- Доперевести 67 ключей `zh`, починить `StringsAudit` (проверка всех 3 языков), убрать `text-transform: capitalize` с русских дат (`UI-14`), вызывать `leaf.updateHeader()` при смене языка (`UI-15`), привязать `var(--zenith-accent)` и `var(--text-on-accent)` (`UI-20`), починить клавиатурную доступность `SettingsApp`/`CheckboxCard`/`CalendarToolbar` (`UI-19`).
- Починить `VaultScaffoldService` (`CORE-7`), `DataService` гонки (`CORE-6`), утечки `MobileInsets`/`ZenithSettingTab`/`onLayoutReady`.

### P3 — Оптимизация и бэклог
- Уменьшить вес продакшн-бандла: вырезать `DebugPanel`/галереи из прод-сборки (`-60 КБ`), вынести или оптимизировать `languageData.ts` (`346 КБ`) и lazy-загрузку словарей i18n (`513 КБ` суммарно).
- Перенести `core.updateCheck`/`core.feedbackPrompt` из Vault в «О плагине», избавиться от legacy ID `picture`, добавить поддержку `getSettingDefinitions()` для поиска в настройках Obsidian 1.13+.

---

### Короткий чеклист ручной проверки (то, что требует реальных устройств/сервисов)
1. **Реальный iPhone (Dynamic Island / notch) и Android (жестовая полоса):** проверить реальные значения `env(safe-area-inset-*)` в `MobileInsets`, лайтбоксе вложений (`UI-10`) и клавиатурный сдвиг модалок.
2. **Живые OAuth-коллбэки (`obsidian://zenith-sync`):** проверить полный цикл авторизации Dropbox и OneDrive на реальных аккаунтах.
3. **Популярные сторонние темы Obsidian (`Minimal`, `Things`, `Border`, `AnuPpuccin`):** прогнать визуальную проверку контрастности карточек, кнопок и кастомного акцента.

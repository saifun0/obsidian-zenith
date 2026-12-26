![Zenith](docs/images/logo.svg)

# Zenith

**English** · [Русский](README.ru.md)

Your days in one place, inside [Obsidian](https://obsidian.md): a **dashboard** to start
the day on, **tasks** with goals and subtasks, a **calendar** from the year down to the hour,
a **journal** with habits, **projects**, and a **library** of what you read, watch and play.
Turn on only the parts you need.

![A short film: a task written as a sentence lands in the calendar, moves to another day, takes its hour, is done and goes to the bottom of the day; then a month of habits, the dashboard, and the same on a phone](docs/images/screenshots/tour.gif)

Your data stays as plain Markdown in your vault. Zenith reads and writes ordinary `.md`
files; there is no hidden database.

The interface speaks English, Russian, Simplified Chinese and Arabic — Obsidian's language by
default, or the one set in *Settings → Zenith → General → Language*. In Arabic it is laid out
right to left. The Arabic translation is by [Majd Bokhari](https://github.com/mjdb3d).

## Install

1. In *Settings → Community plugins*, choose **Browse**, find **Zenith** and install it.
2. Turn it on. It opens from its icon on the ribbon.

[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs it too, straight from this repository: in
*Settings → BRAT*, choose **Add beta plugin**, paste `saifun0/obsidian-zenith` and add it.

---

## Screenshots

![The dashboard: the day as one line, tasks, the week's weather and countdowns](docs/images/screenshots/dashboard.png)

| Tasks, by when they are due | The journal: habits and the day |
| --- | --- |
| ![The task list: overdue, today and tomorrow, with goals and times in the margin](docs/images/screenshots/tasks.png) | ![The journal: a month of habits as dots and bars, the day's check-in and tasks](docs/images/screenshots/journal.png) |

| The calendar's month, beside the chosen day | The week as a diary spread |
| --- | --- |
| ![The month as a page, every task on its day, and the day's sheet with its classes and free stretches](docs/images/screenshots/calendar-month.png) | ![A week as seven ruled pages, today's the fullest](docs/images/screenshots/calendar-week.png) |

| The week by the hour, with a frame for deep work | The year, a day to a square |
| --- | --- |
| ![The week on an hour grid, a hatched frame for deep work each morning and the line for now](docs/images/screenshots/calendar-hours.png) | ![A year of days, coloured by what was done and planned, with projects' deadlines ringed](docs/images/screenshots/calendar-year.png) |

| Projects | The library |
| --- | --- |
| ![Projects as rows on one line of months, each with its progress, deadline and next step](docs/images/screenshots/projects.png) | ![The library: what is in progress, then a shelf of covers with a bookmark for how far each has got](docs/images/screenshots/library.png) |

On a phone:

![The dashboard, tasks, the calendar's month, the week and the journal on a phone](docs/images/screenshots/phone.png)

Everything in the pictures is made up: they are of the demo vault that comes with each
[release](https://github.com/saifun0/obsidian-zenith/releases).

### Prayer

For those who keep it, the Prayer module shows the day's times and what was prayed, and the
calendar draws the prayers across its hours — a task can be written as "after asr". The module
is off unless you turn it on.

![Today's prayers, the last thirty days and fasting, beside the calendar's day with the prayers drawn across it](docs/images/screenshots/prayer.png)

---

## Modules

| Module | What it does |
| --- | --- |
| **Dashboard** | The day as one line, with what is on now and when there is time; cards from every module; a summary in the evening. |
| **Navigation** | A side panel with the day, every Zenith view and buttons for the commands you run often; a launcher card for the dashboard. Any module can add its view. |
| **Search** | One line to find any view, action, task, project, library item or day's note, and to add a task. |
| **Editor** | Code blocks with the language's icon and name, a stripe in its colour, line numbers and a copy button. |
| **Tasks** | Tasks in Markdown, written as a sentence: date, hour, repeat and tags are read from it. Goals, subtasks, attachments, a timer, several tasks at once. |
| **Tasks Calendar** | Tasks on a year, a month, a week (a diary spread or by the hour), a day or an agenda: drag to move or to make a slot, free stretches and frames, a day rebuilt when it slips, repeats shown ahead. |
| **Projects** | Projects as notes or folders, on one line of months, with progress, deadlines and the next step. |
| **Journal** | Daily notes on a calendar, with configurable habit / scale / number tracking, rituals, reviews and the day's tasks. |
| **Content** | A library of what you read, watch and play: a shelf of covers or a list, series, favourites, half-star ratings, progress, statistics, and import from MyAnimeList / Goodreads / Letterboxd / Anixart. Works offline. |
| **Study** | Class timetable with week cycles, dashboard card, next-class tasks and reminders; importable from an AI-extracted schedule. |
| **Prayer** | Prayer times from a published calendar or computed on the device, a countdown to the next one, fasting and a record of what you prayed — kept in the daily note. |
| **Weather** | A dashboard card: now and the week ahead, with the hours, sun, wind and air quality in its window. |
| **Utilities** | Small dashboard cards you fill in yourself: a text or a note, a picture, links, recent notes, a quick note and a timer. |
| **Media Banner** | Show a GIF/image (from the vault or a URL) above the file-explorer tree, with a picker. |
| **Sync** | Per-field HLC settings merge across devices, plus optional encrypted note sync via Dropbox, OneDrive, S3 or WebDAV. |

Enable or disable modules in **Settings → Active Modules**. Modules load and unload
instantly — no Obsidian restart required.

---

## Network use

Zenith has no account, no telemetry and no server of its own. It goes online only for these,
and only while the feature is on:

- **Weather** — forecasts from `api.open-meteo.com`, and air quality from
  `air-quality-api.open-meteo.com` when that row is shown. Only the coordinates are sent.
- **Finding a place** — a city typed in settings is looked up at `geocoding-api.open-meteo.com`.
  Asked to use the device's own location, Zenith names it at `api.bigdatacloud.net`. A guess
  from your IP address, at `ipapi.co`, happens only if you switch it on.
- **Prayer times** — in calendar mode, a year of published times from `api.aladhan.com`, with
  the location rounded to about a kilometre. Calculated mode makes no requests.
- **Sync of note files** — only to the service you connect: Dropbox, OneDrive, an S3 bucket or
  a WebDAV server, and it can be end-to-end encrypted. Settings sync makes no requests of its
  own: it travels with the vault, however you already sync it — this file sync included.
- **Covers** given as a link load from that address, like any image in a note.
- **Updates** — when Obsidian starts, Zenith's `manifest.json` is read from
  `raw.githubusercontent.com` to see whether a newer version is out. Nothing is sent but the
  request itself; *Check for updates* in settings switches it off.
- **Feedback** — only when you explicitly submit the *Share feedback* form, your message (and, if
  left ticked, non-personal version/module info) is posted to `saifun.space/api/feedback`.

More in [Privacy](docs/en/privacy.md).

## Documentation

### Using Zenith

| Page | What is in it |
| --- | --- |
| [Features](docs/en/features.md) | Switching off what you don't use, module by module. |
| [Profiles](docs/en/profiles.md) | Templates, saving and undoing a setup, export and import. |
| [Notifications](docs/en/notifications.md) | Reminders, what happens to the ones you miss, quiet hours. |
| [Dashboard](docs/en/dashboard.md) | The board, its cards and arranging them; opening on startup, period progress, countdowns, life in weeks. |
| [Utilities](docs/en/utilities.md) | The text, picture, links, recent notes, quick note and timer cards. |
| [Vault helpers](docs/en/vault.md) | Folder and file icons, and the vault structure scaffold. |
| [Projects](docs/en/projects.md) | The page and its scale, the project window, which tasks belong to a project. |
| [Tasks](docs/en/tasks.md) | The task format: priorities, dates, tags, projects, and how ordering is stored. |
| [Journal](docs/en/journal.md) | Daily notes, habit / scale / number tracking, templates, and captured tasks. |
| [Prayer](docs/en/prayer.md) | Prayer times computed on the device, and what the daily note records. |
| [Search](docs/en/search.md) | Finding anything in Zenith from one line, adding from it, and the keys. |
| [Editor](docs/en/editor.md) | Code blocks: languages, line numbers, copying, and Code Styler. |
| [Side panel](docs/en/side-panel.md) | Zenith's views and your command buttons in the right sidebar, and arranging them. |
| [On a phone](docs/en/mobile.md) | Keeping views clear of the camera and of Obsidian's buttons: measured, or set by hand. |
| [Study](docs/en/study.md) | The class timetable: pasting it (an AI chat can make it from a photo), editing it, the card and reminders. |
| [Content](docs/en/content.md) | The content format, types and statuses, the library, and importing from MyAnimeList, Goodreads, Letterboxd and Anixart. |
| [Language](docs/en/language.md) | How Zenith picks a language, and how a module brings its own strings. |
| [Custom icons](docs/en/icons.md) | Icon packs, and what an SVG has to survive to be accepted. |

### Sync and privacy

| Page | What is in it |
| --- | --- |
| [Privacy](docs/en/privacy.md) | What leaves the device, and when. |
| [Setting up Dropbox](docs/en/dropbox.md) | Connecting Dropbox, and registering your own app if you would rather. |
| [Encrypted sync](docs/en/encryption.md) | The format, the key derivation, and what the server still learns. |

### Working on Zenith

| Page | What is in it |
| --- | --- |
| [Module API](docs/en/module-api.md) | Writing a module: the interface, dashboard widgets, launcher buttons and search. |
| [Public API](docs/en/api.md) | Working with Zenith from another plugin: tasks, the timetable, widgets, search and notifications. |
| [Development](docs/en/development.md) | Building, testing, linting and versioning this repository. |

---

## License

[MIT](LICENSE) © Saifun

# Journal

[← Documentation](../../README.md) · **English** · [Русский](../ru/journal.md)

A daily note is one `.md` file per day in the configured **Journal folder** (Settings →
Journal), `11 Journal/Daily note` by default, named by a **filename pattern** —
`YYYY-MM-DD`. The day's check-in lives in the note's own frontmatter, so it survives the
plugin being uninstalled:

````markdown
---
date: 2026-07-28
mood: 4          # scale   — 1 to 5
energy: 3        # scale
sport: true      # check   — a habit that was done
water: 6         # number  — a count, with its own unit and step
tags: [work]
---

```zenith-daily
```

## Highlights

- Shipped the parser rewrite

## Tasks

- [ ] Reply to the design review

## Notes

…
````

**What a day records is configurable**, in *Settings → Journal → What each day records*.
A **tracker** is one thing the day measures, and comes in three kinds:

| Kind | Value | Reads as | Counts as done when |
| --- | --- | --- | --- |
| **Check-box** | `true` | Did I exercise? | it's ticked |
| **Scale 1–5** | `1`–`5` | How was my mood? | the score reaches its goal (4 by default) |
| **Number** | any number | How many glasses of water? | it reaches its target — or, with no target set, anything above zero |

Mood and energy are not special: they are two scale trackers that ship by default and can
be renamed, re-typed or deleted like any other. Each tracker owns one frontmatter key, so a
day reads as ordinary Obsidian properties — a check-box property for habits, a number for
counts — and stays meaningful to every other plugin. Deleting every tracker is allowed and
means what it says: a journal of pure prose.

Values whose tracker was later renamed or removed are **kept** in the note and still parsed,
so re-adding a tracker finds its history rather than a blank slate.

**Goals beyond "every day"** (*Journal → Features → Weekly goals and limits*):

- **Days a week.** "Exercise, 3 days a week": a week is kept when the goal is met on that
  many of its days, whichever they are. The habit month shows this week as `2/3`, and the
  statistics count kept weeks in a row. A week not yet over is never a broken one.
- **At most.** A number or scale target can be a limit — "coffee, 2 at most". A day is kept
  by staying under it, zero included; going over is a miss, not a partial day.
- **Rest days.** Write `rest` (or `отдых`) as a tracker's value — `sport: rest` — and that day
  neither breaks a streak nor adds to it: a planned day off is not a lapse.
- **Changing a goal does not rewrite the past.** The old goal is kept for the days before
  today, so raising "3 a week" to 5 does not turn last month's good weeks into failures.

**Habits to quit** (*Journal → Features → Habits to quit*): set a check-box or number
tracker's **Habit** to *To quit*, and a day counts when it is **recorded** and the habit is
not — no tick, a count of zero. Only recorded days count at all, and the figure says so:
*12 of 15 recorded days without smoking*, never "15 days without", because a day nobody
wrote about is not a day without it.

## In the note itself

A ` ```zenith-daily ` code block renders the day's check-in inside the note: every tracker
as a control, plus **‹ ›** buttons that walk to the previous and next day (creating those
notes on demand) and a jump back to today. The built-in template starts with one; add the
block to your own template to get the same.

The date comes from the note the block sits in, not from the clock — so opening last
Tuesday and ticking a habit records it against last Tuesday.

In the block the controls **scroll sideways rather than wrap**: a block is one line of a
note, and a line that grew with the number of habits would push the note about. On the
Check-in card they wrap onto as many lines as they need, so every habit is in sight at
once; a card too small for all of them scrolls down. Either way none is ever dropped — the
controls that used to wrap were cut off when a card was resized small, which silently made
some habits un-tickable at some sizes.

Pattern tokens are `YYYY`, `YY`, `MMMM`, `MMM`, `MM`, `M`, `DD`, `D`, `dddd`, `ddd`, with
`[…]` for literals; a `/` nests notes in subfolders (`YYYY/MM/DD`). Month and weekday names
in a **filename** are always English — deriving them from the interface language would make
every note written under one language unreachable under another. The calendar's own labels
are localized.

A note belongs to a day if its frontmatter says so, or if its filename matches the pattern.
Anything else in the folder — an index note, a scratch file — is left alone rather than
shown as an undated day.

**The journal page** reads from the top down: the month, the month in three figures, the day
chosen in it.

- **At the top** is the month with its arrows, and one line about it: *27 of the last 30 days
  written, streak 4 days, best 28*. A day counts towards the streak only when it has words or a
  recorded value. Refresh, the day's note and what the dots mean are in the **⋯** menu.
- **The habit month:** one row per tracker, one column per day. A full circle is a target met, a
  pale one is something short of it, an empty one is a day that was journalled without it, a grey
  one is a day with no note. Days in a row flow into one band that lightens towards its end. The
  bars at the bottom, **a day**, are how many habits were done. A dot under the date marks a
  day with a task due.
- **Clicking a circle records that day** — any day of the month, into that day's own note. A
  check toggles where it stands, and today's dot is drawn out of yesterday's; a scale or a number
  opens a small editor. Clicking a date chooses the day, double-clicking opens its note.
- **Three figures** under the month: the best habit, the one missed most, and the average. Rates
  are over the days elapsed so far.
- **The day:** its **marks** on the left, its **note** and **tasks** on the right. Words are
  counted in the notes section only — under `## Notes`, in any language Zenith has. The line
  **Add to it…** writes a paragraph into that section without opening the file. A finished task
  goes down under **Done**.
- **A year ago** (*Journal → Features → A year ago*): what was written on the same day last year.
  If that day had no words, an earlier year is used, up to ten back. With nothing to recall there
  is no card.

**On a phone** the title is the day, with a strip of weeks under it: it swipes sideways, and the
bar under a date is the longer the more was marked. The habit month is below, open on today.

Without trackers, or with the habit month switched off, an ordinary calendar takes its place,
coloured by the first scale tracker.

**Year in pixels** (*Journal → Features → Year in pixels*, off in new vaults): a button in the
header shows the whole year — twelve rows of dots, one a day, in the colour of the tracker you
pick: the higher the value, the larger the dot. Beside it, the year's **highlights**: the fullest
month, the best runs, the most used tag. Clicking chooses the day.

A tracker you've stopped keeping can be **switched off** rather than deleted (the eye beside
it in settings). It leaves the check-in and the grid and keeps every value it ever recorded,
so switching it back on finds its history intact — deleting it would orphan the frontmatter
key those notes still carry.

**Two dashboard widgets**, split by what they are for — one records the day, one reports on
it. Keeping them apart is why neither has to compromise:

| Widget | What it is |
| --- | --- |
| **Check-in** | Today's trackers as controls — the same strip the in-note block shows. |
| **Journal stats** | Streak, entries, words and every tracker over the last 30 days. Read-only, with a button into the journal. |

The statistics card is deliberately not editable: values are set in the check-in widget, in
the note's own block, or in the journal view, and a card that both reported and edited
would blur which of the two it was. Its three sizes are three different summaries rather
than one truncated three ways — the small card drops the framing and keeps the bars, the
large one earns headline figures and a per-day strip under each tracker.

**Templates.** New notes are built from the note at **Settings → Journal → Template**,
supporting `{{date}}`, `{{date:FORMAT}}`, `{{time}}` and `{{title}}` — the same placeholders
Obsidian's own Daily Notes uses, so an existing template drops in unchanged. With no
template configured, a short built-in body is used. A template that brings its own
frontmatter is merged with, not duplicated.

**Question of the day** (*Journal → Features → Question of the day*, off by default): one
question a day, the same on every device, shown under the check-in block; the arrow beside it
writes it into the note under *Notes* as a quote to answer beneath — only when you click.
A template can carry it too, as `{{prompt}}`. The questions come from a note of your own —
one a line, set under **Questions** — or, with none set, from a small built-in set in the
interface language, kept neutral on purpose. No streaks: the point is the writing.

**Tasks land in the day.** With **Capture tasks in the daily note** on (the default), every
task created from the Tasks view or the *Quick add task* command is written into today's
note — creating it if the day hasn't been started — under the heading configured in
**File tasks under**, or at the end of the note when there isn't one. The journal folder is
then scanned for tasks as well, so those tasks still appear in the Tasks view, in the
statistics, and everywhere else tasks appear. Nothing is ever rolled over between days:
yesterday's unfinished work stays in yesterday's note, where it happened.

> **Obsidian's own Daily notes.** Zenith's journal is deliberately independent — its own
> folder, pattern and template. If the core plugin is enabled and points somewhere else,
> Settings → Journal says so: with both running you'd get two sets of daily notes and half
> your entries would land in the one you aren't looking at. Zenith never writes to the core
> plugin's settings, and never silently adopts them.

## Less to tick by hand

Three features that take the daily routine away. Each has a switch under *Journal → Features*;
**Habits tick themselves** is off until you switch it on, the other two are on.

- **A day as usual.** After six in the evening the **Today** card names what is not marked yet
  together with its usual value — *Not marked yet: Energy 4, Meditation* — and **As usual**
  writes exactly that. In the morning, until three, it asks the same about yesterday. Usual is
  what you recorded on more than half of the last four weeks' days; when the last few of the same
  weekday all agree, they decide instead: training on Tuesdays is usual on a Tuesday, not on a
  Wednesday. With fewer than five days recorded the card says nothing. Habits to quit are left
  alone. What was written can be undone from the notice, and the cross puts the question away
  until tomorrow.
- **Habits tick themselves.** Finishing a task whose tag is a tracker's key or label (`#sport`,
  `#sport/legs`) marks it for today, and progress in a book or a manga marks reading. A check is
  ticked, a plain counter gets one step. Scales, numbers with a unit (kilometres, minutes) and
  habits to quit are not filled in this way: a finished task does not say what they were. **A
  mark of yours is never changed.** Reopening the task while Obsidian is still open takes its
  mark back. The device the task was closed on does the marking; the others get it with the note.
- **Plan of the day.** The morning ritual puts the classes from Study and the tasks with an hour
  into one list by the clock, and the **Today** card says how many classes are ahead and suggests
  the day's main task — the most important of today's.

## Morning and evening rituals

*Journal → Features → Morning and evening rituals.* Two short looks at the day, opened
with the commands **Morning ritual** and **Evening review**, from the **Ritual** card on the
dashboard (it shows whichever fits the hour, and the day's main task once chosen), or from a
reminder — which is **off** until you switch it on under *Settings → Journal → Rituals*
(08:00 and 21:00 unless changed).

- **Morning:** the line of the day with its classes and tasks by the hour; what is **left from
  before**, each task **Today**, **Tomorrow** or dropped; and **the main thing today** — the
  day's tasks, one of which is picked (kept in the day's note as `focus: …`).
- **Evening:** how much of the plan got done; what did not — each can be closed, and the rest
  **moved to tomorrow** with one button; the marks still missing; and a line on **what the day
  will be remembered for**, written into the day's note.

Moving a task changes its date **in its own line**: nothing is cut out of one note and pasted
into another. The date that has come is the one that moves — the 📅 deadline or the ⏳ plan —
and a deadline still ahead stays where it is. What is overdue can also be **spread over the
days** with one button ([how it works](tasks.md#overdue-spread-over-the-days)). Every step can be switched off in the same settings, and any step can simply
be skipped. There are no streaks for rituals.

## Reviews

*Journal → Features → Reviews.* A week, a month, a quarter or a year gets a note of its own,
next to the daily ones:

- **Commands** — *Open this week's note*, *…month's*, *…quarter's*, *…year's* — and the
  **week number** in front of each row of the journal's calendar. A review note is created when
  you open it.
- **The week's review, by itself** — off until you switch it on under *Journal → Features →
  Weekly review by itself*. When a week with at least three days recorded is over, its note is
  created without you, once, and a notice offers to open it. A note you delete does not come
  back. Months, quarters and years are still created only on a click.
- **Where and what** — per period, in *Journal settings → Review notes*: a folder (empty: the
  journal's), a name pattern (`GGGG-[W]WW`, `YYYY-MM`, `YYYY-[Q]Q`, `YYYY` by default — `GGGG` and
  `WW` are the ISO week-year and week, `Q` the quarter; the daily tokens work too) and a template
  note. The settings show the path this period's note would get.
- **What is in it** — the note records what it is about in its properties, `review: week`,
  `start:` and `end:`. Not `date:`: that is how the journal recognises a daily note, and a week's
  note in the journal folder would be taken for the note of its first day. A template can use
  `{{start}}`, `{{end}}`, `{{period}}`, `{{title}}` and `{{summary}}` (the block below).

### The summary block

````markdown
```zenith-summary
period: week
date: 2026-09-21
show: tasks, habits, words
```
````

`period` is `week`, `month`, `quarter` or `year`; `date` is any day inside it. Both are optional:
in a review note they come from its properties, in a daily note from its day, elsewhere it is
this week. `show` picks from a fixed set — `tasks`, `habits`, `content`, `prayer`, `fasting`,
`words` — and defaults to every section whose module is on. There is no query language, on
purpose.

The numbers are counted live, from the notes, every time the block is drawn: tasks done, given
up and still due (and the tags of the ones done); each habit's kept days and best run; what was
finished and started in the library; prayers on time; fasts; words written. Days after today are
never counted — a week under way is reported as far as it has got.

- **Freeze** writes the numbers into the note, under the block, as a Markdown callout — so the
  week stays what it was even if its notes are edited later, and reads without the plugin.
  Nothing already in the note is changed; freezing again adds another snapshot.
- **Mark reviewed** (in a review note) sets `reviewed: true`; pressing it again removes the key.

With **Periodic Notes** also on, the settings warn that its notes and Zenith's are two separate
sets — as they already do for the core Daily notes plugin.

## Year in review

*Journal → Features → Year in review.* The command *Year in review* (or the button in a year's
summary block) reads the year back from your notes: tasks done and their tags, the habits' best
runs, the fullest month, words written, what you finished (and the reading challenge), prayers
on time, fasting. It opens from **1 December** for the year that is ending, and for any past
year — the arrows step between years.

**Save picture** draws a card with the figures you tick and saves it as a PNG attachment, in the
theme's colours — made on the device, nothing is uploaded. Prayer, fasting and the habits are
unticked by default: they are yours to add.

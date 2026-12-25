# Tasks

[← Documentation](../../README.md) · **English** · [Русский](../ru/tasks.md)

Tasks are Markdown checkboxes discovered in the configured **Tasks folder** — and, while
the Journal module is active, in the journal folder too, since that's where captured tasks
live. Both `-` and `*` bullets are supported, and each task has a
**4-state status** encoded in the checkbox character:

| Checkbox | Status |
| --- | --- |
| `- [ ]` | To do |
| `- [/]` | In progress |
| `- [x]` | Done |
| `- [-]` | Cancelled |

```markdown
- [ ] Write the quarterly report 🔼 📅 2025-01-15 #work/reports
    - [ ] Draft the intro
    - [x] Collect the numbers
- [/] Refactor the parser 🔁 every week 🛫 2025-01-02
- [x] Buy groceries #home ✅ 2025-01-08
```

Indented checkboxes become **subtasks** of the task above them. Inline markers (a subset of
the popular *Tasks* plugin convention):

| Marker | Meaning |
| --- | --- |
| `⏫` / `🔼` / `🔽` | Urgent / high / low priority (`🔺` and `⏬` read as urgent and low) |
| `📅 YYYY-MM-DD` | Due date |
| `🛫 YYYY-MM-DD` | Start date |
| `⏳ YYYY-MM-DD` | Scheduled date |
| `✅ YYYY-MM-DD` | Completion date (stamped automatically when marked done) |
| `🔁 <rule>` | Recurrence, in the Tasks plugin's words — see [below](#repeat-rules) |
| `⏰ HH:MM` / `⏰ HH:MM-HH:MM` | Time of day, optionally with an end — what puts the task on the calendar's hour grid |
| `⏱ 1h25m` | Time already spent (kept by the task timer) |
| `⏲ 45m` | Countdown the timer was last set to — also the planned length on the hour grid |
| `#tag` (incl. `#a/b`, `#работа`) | Tag — by Obsidian's rules, so `C#`, `page#anchor` and `#123` are not tags |

Zenith edits a line **only where you changed it**. Everything else stays as you wrote it —
the order, the spacing, `📆` instead of `📅`, and markers Zenith has no field for: the
*Tasks* plugin's `➕` created date, `🆔` id, `⛔` depends-on and `🏁` on-completion, a
`^block-link`, your own emoji. A marker a line didn't have yet is added where Zenith would
have written it, ahead of trailing tags.

Completing a **recurring** task stamps its ✅ date and inserts the next occurrence above it
with its dates advanced. The new occurrence keeps the line as it was, minus what belonged to
the finished one: the ✅ stamp, the time spent, the `🆔`, `⛔` and block link (a copy would
break whatever points at them); a `➕` becomes today. A task marked `🏁 delete` is removed
once done — a recurring one leaves its next occurrence, with the description under it.

<a id="repeat-rules"></a>The rules Zenith reads are the Tasks plugin's: `every day`, `every 3 days`,
`every other week`, `daily`/`weekly`/`monthly`/`yearly`, `every weekday`, `every monday`,
`every week on Tuesday, Friday`, `every 2 weeks on Monday`, `every month on the 15th`,
`every month on the last`, `every month on the 2nd Tuesday`, `every month on the last Friday`,
and any of them with `when done` to count from the day it was finished. A month without the
day comes back on its last day — the 31st of January repeats on the 28th of February. A rule
Zenith cannot read is said so in the editor, and finishing such a task says that no next
occurrence was added, rather than ending the series quietly. A
file may also declare **defaults** via YAML frontmatter (`priority`, `due`, `tags`); inline
markers on a line override them, and editing a task doesn't copy them onto the line.

The Tasks view is laid out like a page of a planner. At the top, **the day** and what it
holds: *6 tasks for today, 2 more overdue. The next is at 15:00*. Under it, the pages:
**All**, **In progress**, **Done**, **Goals**. On the right, **⌕** for search and **⋯** for the
statistics, the order, the grouping and refresh; on a phone all of that is in Obsidian's own
"…" menu.

On a wide pane, beside the list: the task being timed, the nearest goals, and the week — how
many tasks each day has, and which of the days left is the freest. On a narrow one the timer
is a line above the list.

Each task is one **line** in a grid:

| Column | What it holds |
| --- | --- |
| **Margin** | The day, in italic — under *Today* just the hour, within the week the weekday, further out the date; red once it has passed. ↻ when the task repeats. |
| **!** | An urgent task, in red. High priority sets the title heavier; low, quieter. |
| **Circle** | ○ to do, ◐ in progress, ● done, ⊘ cancelled — said by shape, not colour. |
| **Title** | Its project beside it. Under it, the next subtask (*Next: …*), or the first line of its note when there is none. |
| **Right** | Two tags, a dash for each subtask (from nine up, a count: *4/11*), a paperclip. |

In a narrow pane and on a phone there is no margin: it would be a fifth of the width, and
empty beside every task without a date. The day stands at the end of the title's line
instead; the tags and the dashes go under it. Where a wide pane has no room for the column
beside the list, the page keeps as much clear on its right as the margin takes on its left, so
the titles stand in the middle.

**A click on the circle closes the task** (a second click opens it again). The ink is drawn
through the title, and the task stays where it was for a couple of seconds with **undo** in
the margin, then goes down under *Done*, at the foot of *Today*. Undo puts the note back exactly as it was — the ✅
stamp, and the next occurrence a recurring task inserted — as long as nothing has written to
the note since. All four statuses are behind a **right-click, or a long press**, on the
circle.

**A click on the title opens the editor.** A right-click or a long press on the row opens
everything else: the statuses, *Move to today / tomorrow*, *Remove the date*, add a subtask,
the timer, open in file, delete. On a desktop the timer, **⋯** and the drag handle come up
over the right edge when you point at a row. Deleting a task takes everything under it out
of the note with it — its description, its attachments and its subtasks — and when there
are subtasks it asks first, since nothing brings them back.

**On a phone, a row swipes:** to the right to close it, to the left to move it to tomorrow.
The swipe is the row's only when it starts away from the very edge of the screen — from the
edge it still opens Obsidian's sidebars. The drag handles stay hidden there until
**⋯ → Put in order by hand**.

**Writing a task** happens on the line above the list, as on paper: type it and press
<kbd>Enter</kbd>; the line is ready for the next. With natural input on (see below), what
was read is shown under the line as you type — the date, the time, the repeat, the tags. Click
one to keep those words in the title instead. <kbd>Shift</kbd>+<kbd>Enter</kbd> opens the full editor with what you typed; on a
phone and in a narrow pane the button at the end of the line does the same, on an empty
line as well.

**Search** (⌕, or <kbd>/</kbd>) reads more than words: `#work` keeps tasks tagged so (or
under it, like `#work/zenith`), `!high` one priority and `!` / `!!` / `!!!` a priority or
above, and `overdue`, `today`, `week`, `no date` narrow by deadline — in any of the plugin's
languages (`просрочено`, `без даты`…). The tags in use and these words are offered under the
field.

**The groups** read like a diary: *Overdue*, *Today*, *Tomorrow*, *Next seven days*,
*Later*, *No date*, then *Done* and *Cancelled*, which start folded. What was closed today is
at the foot of *Today*. A group's name folds it; an empty one is not drawn. *Overdue* has two
buttons: **All to today** and [**Spread over the days**](#overdue-spread-over-the-days). On the
*Done* page the finished tasks read as a log, the latest first.

**The keyboard**, while the list has focus: <kbd>↑</kbd>/<kbd>↓</kbd> move between tasks,
<kbd>Space</kbd> closes the one in focus, <kbd>Enter</kbd> opens it, <kbd>N</kbd> goes to the
writing line, <kbd>/</kbd> to search, <kbd>Esc</kbd> clears the search.

Subtasks and attachments **fold** behind their dashes (or the paperclip) and stay as you left
them on this device. A subtask is a thinner line; a tap opens the task's window at that
subtask, and its menu is behind the same gesture.

**The task's window:** the circle and the title, and under them its properties as chips — the
due date, the project, the priority, the repeat, the tags. Those that are set are shown; the
rest are behind **…**. A click on a chip opens just that property under it. Then the note, the
subtasks — written straight into the note as you change them — and the attachments.
<kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>Enter</kbd> saves; closing with changes asks first. On a
phone, **✕** and **✓** at the top of the window close and save. A goal's step, or a subtask
met elsewhere, opens the same window at its own row.

**Subtasks** stand open first, closed last. A ticked one is struck through at once, stays in
its place for a moment with *undo* beside it, then goes down under *Done*; several ticked in
a row go together. Untick it and it is back where it was: only the view changes, the lines of
the note keep their order. A nested subtask goes down within its own, and a closed one takes
what is under it along as a single row. When everything is done, the window offers to close
the task. A tap on a name opens the subtask in its row, with its due date, timer, note and
file. A pasted list becomes one subtask per line, and *tomorrow 15:00* at the end of a line
becomes its due date.

**⋯ → Statistics**, for a week, a month, a year or all time: how many were closed, how many
days in a row, the most productive weekday and how far from the deadlines on average; the year
day by day; what was closed by tag, and the last tasks closed.

New tasks go into today's daily note
when the Journal module's task capture is on (the default — see [Journal](journal.md)), and
to `Zenith Inbox.md` otherwise.

**On the dashboard**, the tasks card is the same page, smaller: a sentence — *1 overdue,
2 for today* — the tasks in the list's own rows, grouped as *Today*, *In progress* and
*Up next*, and along the bottom the day's progress as one line of ink: what was closed today
out of what today asked for. In a wide card the tasks run in two columns — down the first,
then down the second. The card never scrolls; what does not fit is counted in its *+N more*
link.

> Dates are compared in your **local** timezone, so “Today” / “Overdue” are always correct.

<a id="natural-input"></a>**Natural input.** In quick add and on the list's writing line, the title can carry the rest: *Call mom tomorrow at 6pm !*
becomes the task *Call mom*, due tomorrow at 18:00, priority 🔼. Every piece that was
understood shows as a chip under the field, and × on a chip keeps those words in the title
instead. What is read, in English, Russian and Chinese:

| | Examples |
| --- | --- |
| Date → 📅 | `today`, `tomorrow`, `friday` / `on fri`, `+3d`, `+2w`, `15.10`, `15.10.2027` · `сегодня`, `завтра`, `послезавтра`, `в пятницу`, `пт`, `+3д`, `+2н` · `今天`, `明天`, `后天`, `周五`, `下周五`, `9月12日` |
| Time → ⏰ | `at 18`, `9:30`, `6pm`, `18:00–19:30`, `from 9 to 10` · `в 18`, `с 9 до 10:30` · `下午6点`, `7点半` |
| Priority | `!` → 🔼, `!!` → ⏫ — standing on their own; `！` too |
| Repeat → 🔁 | `every day/week/month/year`, `every 3 days`, `daily`, `weekly` · `каждый день`, `каждые 2 недели`, `ежемесячно` · `每天`, `每周五`, `每2周` |

Chinese needs no spaces: in *明天下午6点给妈妈打电话* the date and the time are read where
they stand.

It stays narrow on purpose. A bare number is never a time (*buy 2 loaves*), a weekday named
on that day means next week's, a date already past this year means next year's, and a time
or a repeat with no day is today's. Anything else stays part of the title — a phrase half
understood looks half understood, and nothing is dropped. `#tags` are the task's own
syntax and stay in the title; typing `#` offers the tags already in use. Switch it off under
**Tasks → Features → Natural input**.

**Drag and drop.** A task row has a handle in manual order, a subtask row under any order
— on a desktop when you point at the row, on a phone in *Put in order by hand*. A task
carries its whole
subtree, and lands with the indentation of whatever it's dropped next to — so dragging a
subtask beside a top-level task promotes it, and dropping a task inside another one's
children nests it. Dropping a task into its *own* subtree is refused; it would take its
children along and orphan them.

What a drop means depends on where it lands:

| Drop | Effect |
| --- | --- |
| Within a group | Reorders the lines in the file |
| Onto another **smart group** | Edits the task until it belongs there: *Today* and *Tomorrow* set the due date, *Next seven days* sets it to the last day of the week ahead, *No date* clears it, *Done* / *Cancelled* set the status. Dropping a finished task into an active group reopens it. |
| Onto another **file group** | Moves the task into that file |
| **Overdue**, **Later** | Refused — a deadline in the past isn't something you can schedule into, and no single day is what *later* means |

Empty groups appear as drop targets only while a drag they'd accept is in flight.
Reordering tasks needs **Order: Manual**, since every other order derives from the task data
and a dragged row would snap straight back. Subtasks follow the order of
the file, the closed ones below the open ones, so theirs can be changed under any order. The handle is also
focusable: press
<kbd>↑</kbd>/<kbd>↓</kbd> to move a row without a pointer.

## Many tasks at once

**"…" → Select** marks several tasks: the bar at the bottom sets their date, priority or project,
closes them or deletes them. It can be undone. With more than forty open tasks **Select** stands
in the header itself, a group shows nine rows and **"N more"**, and projects appear beside the
list to narrow it to one.

On an iPad the list and the open task stand side by side. Changes to the open task are saved with
the button at its foot; until there are any, there is no button.

If a change could not be written to the file, the task itself says so, with **Try again**.

## Goals

**Goals** are a page of their own in Tasks. A goal is a task tagged `#goal` (the tag is set in
the settings); under it are its steps: its subtasks, and the tasks and projects tied to it.

- The bar under the name shows how far along it is; clicking the figures beside it folds the goal.
- **A closed step goes down**, below the open ones. More than two gather under **Done**. The order
  of the lines in the note does not change.
- Every open goal has a **The next step…** line: what is written there becomes a step.
- On the right are **the last 8 weeks**: hours or times when the goal or its habit asks for them
  (`🎯 5h/w`), steps closed otherwise. **Add time** and the timer are there too.
- Closing a goal, tying a task or a project to it are in the **⋯** menu by its name. When every
  step is closed, the goal offers to be closed itself.

## Overdue, spread over the days

**Spread over the days** stands beside what is overdue — in the Tasks view, on the tasks card and
in the morning ritual — and is a command too. Each overdue task gets the nearest day with room:
important ones first, no more than three to a day, past the days that already hold six tasks or
all the hours set in the calendar's settings (classes count). After six in the evening it starts
from tomorrow. Only the date changes, and the notice says what went where and can put it all back.

## Tasks written again and again

When a task of the same name has been closed three times or more at even intervals — every day, on
weekdays, once a week or once a month — an offer to make it repeat appears under the writing line.
Agreeing adds `🔁` to the open task of that name, or writes a new one if there is none. A refusal
is remembered for good. Both features have a switch under *Tasks → Features*.

## Capture from links

With **Tasks → Features → Capture from links** on, `obsidian://zenith` links add a task,
log today's tracker or open a view — from a phone's home-screen shortcut, a widget, anything
that can open a URL:

| Link | Does |
| --- | --- |
| `obsidian://zenith?do=add-task&text=Call%20mom%20tomorrow%20at%206pm` | Adds a task. The text is read like [quick add](#natural-input) — date, time, priority, repeat. |
| `obsidian://zenith?do=log&tracker=water&value=%2B1` | Today's `water` + 1. `value=5` sets it, `value=-1` takes one off, `value=true` ticks a check tracker. |
| `obsidian://zenith?do=open&view=tasks` | Opens a view: `dashboard`, `tasks`, `calendar`, `projects`, `content`, `journal`, `prayer`. |

`tracker` is the tracker's id — the frontmatter key its values are written under. Add
`&vault=My%20Vault` if you have more than one vault. Write `+` as `%2B`: in a link a bare
`+` means a space (Zenith reads `value= 1` as `+1` anyway, but other apps may not pass it on
intact).

**It is off by default**, because any web page can open an `obsidian://` link. When on:
links can only add a task, set **today's** tracker value, or open a view — nothing deletes
or edits; every write shows a notice with **Undo**; more than five requests a minute are
ignored for the rest of it; and an action for a module that is off does nothing. While it
is off, a link says so in a notice — at most once every ten minutes.

**iOS (Shortcuts).** New shortcut → *Ask for Input* (Text) → *URL Encode* → *Open URLs*
with `obsidian://zenith?do=add-task&text=` followed by the *URL Encoded Text* variable. Add
it to the home screen, or say its name to Siri. For a tracker, one action is enough: *Open
URLs* `obsidian://zenith?do=log&tracker=water&value=%2B1`.

**Android.** Any launcher or automation app that opens a URL will do — for example *HTTP
Shortcuts* or *Tasker* (*Browse URL*): point a home-screen shortcut at
`obsidian://zenith?do=log&tracker=water&value=%2B1`. To type a task, use the app's text
prompt and put the (encoded) answer after `text=`.

## Reminders

With **Tasks → Reminders** on (it is off by default), tasks remind you through the
[notification center](notifications.md):

- **At a task's time.** A task with `⏰ 18:00` is announced at 18:00 — or earlier, by
  **Warn before**. From the notice it can be opened, snoozed, or marked **done** — through the
  same writer as the list, so a recurring task rolls over exactly as it would from a tick.
- **A morning summary.** At the chosen hour (08:00 unless changed), the day's tasks that have
  no time — the ones no reminder would mention — and how many are overdue: *5 tasks for
  today · 2 overdue*. Nothing when there is nothing.

Every reminder looks the task up again when it comes due: one done, moved or deleted since
says nothing. Only while Obsidian is running; one that came while it was closed waits in the
center as missed, and the morning summary read late the same day is still today's. If the
**Reminder** plugin is on too, the settings say so — it reads `⏰` as well, and a task could
be announced twice.

## The calendar

A sentence under the title says what the month or the week holds: how many tasks are open, done
and overdue. Press the overdue to see their list.

- **Month.** Weeks that are over are shorter, the current one is taller. A day shows its open tasks
  as words and a count of what is done; today and the days ahead also show the line of the day and
  how many hours are taken. The selected day is the card on the right.
- **Week.** As a diary's spread or by the hour. The switch is at the right, over the week.
- **Day.** The hours, with the tasks that have no time above them.
- **Agenda.** Everything ahead, from today to the end of next month: tasks, classes and project
  deadlines.
- **Year.** A square a day: green is done, the accent is planned, an outline is a project deadline.

**The line of the day** runs from eight to midnight: tasks in grey, classes in blue, a needle for
now. Point at it to read the hour. Press a free stretch to put a task into it.

**A closed task** stays where it was for about a second, with the word "undo", then goes down under
"Done". Several closed in a row go together.

Options, the frames of the week, the daily note and showing one kind of task are in the "…" menu.

## Moving tasks on the calendar's hour grid

In the week and day views, a task's time can be changed where it is drawn:

- **Drag a block** to another hour, or across to another day. It lands on a quarter hour.
- **Drag its foot** to stretch or shorten it. That writes the end of the `⏰` range
  (`⏰ 09:00-10:30`) — never `⏲`, which is how long you set a timer for.
- **Drop a task from the all-day band** onto an hour to give it one.
- **Tap an empty slot** — the way in on a phone, where a finger on a block scrolls instead —
  and pick which of that day's tasks without a time goes there.
- **Arrow keys** on a focused block: ↑↓ move it a quarter hour, Shift+↑↓ change its end, ←→
  move it a day. It is written a moment after the last press, or at once with Enter; Escape
  puts it back.

While a block moves it stays where it is, faded, and a dashed ghost shows where it would
land. Moving keeps whatever end the line states and writes none it did not. Moving to
another day changes the date the `⏰` belongs to — and when that is the **due date**, it
asks first: that is a deadline moving, not a meeting. Done and cancelled tasks stay where
they happened. Switch it off under **Calendar → Features → Move on the hour grid**.

## Classes on the hour grid

With the [Study](study.md) module on, the week and day views draw your timetable behind the
tasks: each class a faint block with its subject and room, so the free hours between
classes are plain to see. The blocks follow your subgroup, the current week of a two-week
cycle and the term, and two subgroups at once are one block. They are in the way of
nothing: a task sits on top, and a tap or a drag goes through to the grid — a task can be
planned next to a class, or into one. Switch them off under **Calendar → Features →
Classes on the hour grid**.

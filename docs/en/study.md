# Study

[← Documentation](../../README.md) · **English** · [Русский](../ru/study.md)

Your class timetable: a card on the dashboard for today, a view for the whole week, and
reminders before classes. Switch the module on in *Settings → Active Modules → Study*.

## Getting the timetable in

There are three ways, from the quickest:

1. **Paste it** (*Paste a timetable* — in the view, on the card, in settings or as a
   command). The box takes the timetable as JSON and shows, while you type, what it
   understood: how many bells and classes, per day, and every line it had to skip, and
   why. Nothing is saved until **Replace the timetable**. Replacing an existing timetable
   asks first.
2. **Let an AI chat write it.** **Copy the prompt** puts on the clipboard an
   explanation of the format, in your language. Send it to any chat model together with a
   photo or the text of your timetable and your bell times, then paste its answer into the
   box. The prompt covers what real timetables look like: numerator/denominator rows,
   cells split between subgroups, abbreviations like *lec.* and *lab.* It also tells the
   model not to invent a room or a teacher it cannot read. The box is forgiving about how
   models answer: a code fence around the JSON, a sentence before it, `"day": "Tuesday"`,
   `"week": "числитель"`, `"time": "08:30-10:00"`, a trailing comma.
3. **By hand** (the **Edit** button). The Timetable window shows one day: its classes as
   lines, and a line opens into fields where it stands: subject, kind, day, bell or its own
   time, week, subgroup, room, teacher, note. Subjects and teachers already in the timetable
   are offered as you type. **Copy the day** puts the day's classes on the other week of the
   cycle. The **Bells** tab lays out a whole day in one go: the first start, the length, the
   break, how many, and a longer break. Everything is edited on a copy: Cancel puts it back.
   Clashes and classes with no time are named under the list.

The **As text** tab (or *Edit as JSON* in settings and commands) shows the same timetable as
JSON. While any line cannot be read it is not saved — a typo must not quietly drop a class.
**Copy the current one** in the paste window gives the timetable back in the same format.

### The format

```json
{
  "weeks": 2,
  "bells": [ { "n": 1, "start": "08:30", "end": "10:00" } ],
  "lessons": [
    { "day": 1, "n": 1, "week": 0, "subject": "Mathematical Analysis",
      "kind": "lecture", "room": "305", "teacher": "Ivanov I. I." },
    { "day": 3, "start": "18:00", "end": "19:30", "subject": "English",
      "kind": "practice", "subgroup": 2 }
  ]
}
```

- `day` is 1–7, Monday first.
- `n` names a bell. `start`/`end` give a class its own time.
- `week` is 0 (every week), 1 or 2.
- `kind` is `lecture`, `practice`, `lab`, `seminar`, `exam`, `consultation` or `other`.
- `room`, `teacher`, `subgroup` and `note` are optional.

## Two-week timetables

*Two-week timetable* (in the editor and in settings) turns on the cycle. Classes then
belong to every week or to the first or second. How the weeks are called is up to you:
*1st / 2nd*, *numerator / denominator* or *odd / even*. Which week is current is set
with *This week is* in settings, or with *Wrong week? Swap* on the page. Every other week follows from there. Until it is set, odd ISO weeks are counted as
the first.

## Subgroups and the term

*My subgroup* shows the whole group's classes and yours. At 0 every subgroup's classes are
shown, and a slot two subgroups share lists each one's room. *Term starts / ends* is
optional: outside the term the card shows holidays instead of classes.

## The card

The day's classes, a line each: time, subject, kind and room. The card's heading says how soon
the first or the next one is, and during a class how much of it is left. Finished classes
fade. Once classes are over, or on a day without any, the card shows the next day that has
them.

## The page

At the top are the day, the week of the cycle, how many classes there are and how many tasks
lie ahead. Then the main thing: what is on now or next, how soon, where and with whom, and what
is due for it. Under it is the line of the day with the classes and a needle at now.

Below is the week. In a wide pane it is a column per day and a card per class, with today
picked out. In a narrow pane or on a phone it is a list from today on, the past days folded.
With a two-week cycle either week can be shown.

Tapping a class opens its window: when it is next, what is due for it, **Write down a task**,
edit, delete.

### Tasks for classes

**Write down a task** makes an ordinary task, "Subject: what to do", due on the day of the next
class and tagged `#study`. While it is open it is shown with that class on the page, and a tap
opens the task itself. Tasks written by hand are picked up too: they need the `#study` tag, a
due date and the subject's name with a colon in front.

## In the calendar

The week and day views of the tasks calendar draw your classes faintly behind the tasks, to
plan the hours between them: see [Classes on the hour grid](tasks.md#classes-on-the-hour-grid).
Switch them off under **Calendar → Features → Classes on the hour grid**.

## Reminders

*Study → Class reminders* (off by default): a notification a set number of minutes before
each class — the subject, how soon, and the room. There is one per time slot, even when
two subgroups share it.

## Checking the card at another time

*Settings → About → Debug → Study* sets the time the Study card and view take as
now: any date and minute, or one of the moments of that day — before classes, in a class,
a break, after classes, the next day off. The clock keeps running from there, so
countdowns still count. While it is on, the card and the view show the preview time in
orange; tapping it goes back to the real time. Reminders and the rest of Obsidian keep the
real time, and a restart returns to it.

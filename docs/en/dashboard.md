# Dashboard

[← Documentation](../../README.md) · **English** · [Русский](../ru/dashboard.md)

The dashboard is a board of cards. Most of them belong to a module — tasks, the journal,
prayer — and appear with it; this page is about the ones the dashboard brings itself, and
about how it opens.

## Opening on startup

*Dashboard → Open on startup*, on by default. When Obsidian starts, the dashboard is shown:
the tab restored from last time if there is one — never a second copy — and otherwise a new
tab, or the empty one Obsidian opened. Switching the module on later, or reloading the
plugin, is not a startup and opens nothing.

With the **Homepage** plugin on, the switch is replaced by a line saying so: that plugin
decides what opens first, and two plugins racing to open their page would each win some of
the time. To start on the dashboard, add the *Zenith: Open Dashboard* command in
Homepage's settings.

On a phone, the board first draws its cards — headers, sizes, the shape of the board — and
fills them in once the app has finished starting, so opening it does not make a slow start
slower.

## The board and its cards

At the top is the day: the date, a sentence on what is on now and when the next free time
is, and the **line of the day** with tasks and classes, filled up to the present hour. It is
switched off in *Settings → Dashboard*.

**Cards.** Each is exactly as tall as what is in it and stands right up against the one above
it. There are two widths, half the board and all of it; on a phone the cards run in one
column. At the end of a card's header is one fact about it: how much is overdue, how much is
under way. A closed task stays in its place with "undo" for about two seconds, then goes
under "Done".

**Arranging.** The grid button at the top right (on a phone, in the "…" menu):

- drag a card to move it, or use the arrow keys;
- the two marks in its header set its width, **⋯** opens its settings, **✕** takes it off;
- every widget is listed on the right, and **+** adds one to the board.

On a phone the cards are shown as a list: drag by the handle to change the order, and use the
switch to take a card off or put it back.

**A card's settings.** **⋯** in its header opens them; on a phone, a long press on the header.
They hold what belongs to this copy: what it shows, its width, and
**Remove**. Text, links, picture, countdowns and timer can be placed more than once, each copy
with its own settings and its own **Name**. A card that has not been set up says so in one
line; press it to open the settings.

**The evening.** From the hour set for the end of the day, a summary stands above the cards:
how much is done, what is left with **Move to tomorrow**, the journal's marks and a line about
the day. **Close the day** puts it away until tomorrow. It is switched off in *Settings →
Dashboard*.

The data keeps itself current. *Zenith: Refresh data* reloads it by hand.

Every widget at every size is in *Settings → About → Debug → Widgets*.

## Weather

The temperature now, and the week as columns from the night's low to the day's high on one
scale. The card's settings offer **By the hour** or **Now** instead of the week. Press the
card for the whole forecast: the days, today by the hour, the sun's way, wind, humidity, UV
and air. Pressure, pollen and the moon are under **More**.

Without a connection the card shows the last forecast and its date, with **Try again** beside it.

## Progress

*Dashboard → Period progress.* How far through the day, week, month and year you are: a bar
and a percentage each. Press the card and the percentage gives way to what is left ("98 d");
the choice is kept, and is in the card's settings as well (**Figure**). There too,
**Hijri month** adds the month by the moon under the year — in Ramadan, Ramadan's
progress. The week starts on the day set in the journal (*Week starts on*); the Hijri month
follows the prayer module's calendar and its offset.

## Countdowns

*Dashboard → Countdowns.* Days until what is coming. The soonest is the card's figure; the
rest are lines under it; the dashes are the last four weeks before it. Where the dates
come from:

- **your own dates**, added in the card’s settings — a trip, an exam; mark one **Yearly**
  and it comes round every year (a birthday on 29 February falls on the 28th in other
  years);
- **tasks** with a 📅 date and the tag `#countdown` (the tag is set in the card’s settings —
  a vault has hundreds of dated tasks, and a countdown to each would be the task list
  again);
- **projects** still under way, by their `targetDate`;
- **Ramadan and Eid** — the start of Ramadan, Eid al-Fitr, the day of Arafah and Eid
  al-Adha, by the same calendar the prayer view uses. On by default when the prayer module
  is on.

A row that comes from a note opens it. The card can be placed more than once, each copy with
its own dates and sources — work and family, say.

## Life in weeks

*Dashboard → Life in weeks.* Your life as a field of weeks, read line by line: the weeks lived
are filled in, the present one stands out. It needs your **birth date** and how many **years** the grid
spans (80 by default), both on the dashboard's settings page once the feature is on.

It is off by default and **only you can switch it on**: no template does, not even
"Everything", and applying one leaves it as you set it. The birth date stays in this
vault's settings (and on your devices, if they sync) — it is never put in a profile.

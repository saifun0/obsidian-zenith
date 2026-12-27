# Public API

[← Documentation](../../README.md) · **English** · [Русский](../ru/api.md)

Another Obsidian plugin — a *companion* — can work with Zenith through its public API: read
tasks, the journal, projects and the library; write tasks; offer a timetable; put widgets on the
dashboard, buttons in the launcher and rows in Search; and send notifications through Zenith's
notification center.

It is calls, never code. A companion's callbacks run inside the companion; Zenith evaluates
nothing it is given and loads nothing from anywhere. Everything a companion registers is taken
back when either plugin unloads.

The types are in [`types/zenith-api.d.ts`](../../types/zenith-api.d.ts): copy the file into your
plugin. The API has its own version, `api.version` (semver); a breaking change is a new major
version.

## Connecting

```ts
import { Plugin } from 'obsidian';
import type { ZenithApi, ZenithClient } from './zenith-api';

export default class MyCompanion extends Plugin {
    zenith: ZenithClient | null = null;

    async onload() {
        // Zenith loaded first: the API is already there.
        this.attach(this.app.plugins.getPlugin('zenith')?.api);
        // Zenith loads later, or is switched on again.
        this.registerEvent(
            this.app.workspace.on('zenith:api-ready', (api: ZenithApi) => this.attach(api))
        );
        this.registerEvent(
            this.app.workspace.on('zenith:api-unload', () => (this.zenith = null))
        );
    }

    attach(api: ZenithApi | undefined) {
        if (!api || this.zenith?.alive) return;
        this.zenith = api.connect(this);
        // …register widgets, buttons, sources here.
    }
}
```

`connect(this)` gives a handle tied to your plugin. Connecting again gives the same handle while
it is open. When your plugin unloads, Zenith takes back everything registered through it. When
Zenith unloads, it does the same and fires `zenith:api-unload`. After that the handle still
answers: reads come back empty, registrations do nothing, and writes reject.

## Reading and writing

```ts
const z = this.zenith!;
z.locale();                         // 'en' | 'ru' | 'zh' | 'ar'
z.isModuleActive('study');          // is a Zenith module on?

z.tasks.list({ status: 'todo', tags: ['study'], dueTo: '2026-12-31' });
await z.tasks.create({ title: 'Pay the dorm', dueDate: '2026-12-20', tags: ['money'] });
await z.tasks.setStatus(task.id, 'done');

z.journal.get('2026-12-14');
z.journal.list('2026-12-01', '2026-12-14');
z.projects.list();
z.content.list();

const off = z.on('tasks-changed', () => redraw());
```

Everything read is a copy. A task created without a target goes where one typed in Zenith would:
today's daily note when the user captures there, else the inbox. A target is a Markdown note
(`.md`); anything else is refused. It is written by Zenith's own writer in Zenith's format. Events: `tasks-changed`, `journal-changed`, `projects-changed`,
`content-changed`, `study-changed`, `locale-changed`, `modules-changed`.

## The timetable

```ts
z.study.timetable();                // bells, lessons, two-week cycle, term
const result = await z.study.propose({
    bells: [{ n: 1, start: '08:00', end: '09:30' }],
    lessons: [{ day: 1, n: 1, subject: 'Physics', kind: 'lecture', room: '401', week: 1 }],
    twoWeeks: true,
});
// 'applied' | 'declined' | 'unchanged' | 'invalid' | 'module-off'
```

A companion cannot write the timetable; it can only offer one. Zenith tells the user what would
change — how many classes come and go, whether the bells change, what it replaces — and saves it
only if they agree.

## Dashboard, launcher and Search

```ts
z.ui.registerDashboardWidget({
    id: 'today',
    title: 'Classes today',
    description: 'Today’s classes, from eCampus.',
    icon: 'graduation-cap',
    sizes: ['sm', 'md'],
    autoHeight: true,
    render(el, { size, locale }) {
        el.createDiv({ text: '…' });
        return () => { /* stop timers */ };
    },
});

z.ui.registerNavAction({ id: 'open', label: 'eCampus', icon: 'school', viewType: 'my-view' });

z.ui.registerSearchSource({
    id: 'subjects',
    label: 'Subjects',
    items: () => subjects.map((s) => ({ id: s.id, title: s.name, run: () => open(s) })),
});
```

Widgets are drawn into a plain element, not with React: a second copy of React cannot share
Zenith's tree. `render` runs again, after its cleanup, when the card's size or the language
changes. If it throws, the card shows the reason and the rest of the board goes on. The widget
gallery lists your widgets under your plugin's name. Ids are yours to choose; Zenith puts them
under `ext.<your plugin id>.`.

## Notifications

```ts
z.notifications.notify({
    key: 'grade:2026-12-14:physics',
    title: 'New grade: 5',
    body: 'Physics, lab 3',
    open: { view: 'my-view' },
});

z.notifications.registerReminders({
    events: (from, to) => checkpointsBetween(from, to).map((c) => ({
        key: `kt:${c.id}`, title: `Checkpoint: ${c.subject}`, at: c.at,
    })),
    recordMissed: false,
});
z.notifications.reschedule();       // after your data changes
```

Notifications pop up and stay in the center for three days, unless opened or removed before. Quiet hours apply to them, and the
user can keep your plugin to the center only: it is listed by name under *Settings → Zenith →
Notifications → Only in the center*. A key is one occurrence, so the same key is never told
twice. `open` can name a note (`path`), a view (`view`) or a command (`command`).

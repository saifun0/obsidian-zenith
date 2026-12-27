# Публичный API

[← Документация](../../README.ru.md) · [English](../en/api.md) · **Русский**

Другой плагин Obsidian, *спутник*, может работать с Zenith через публичный API. Он может читать
задачи, дневник, проекты и библиотеку; писать задачи; предлагать расписание; ставить виджеты на
дашборд, кнопки в лаунчер и строки в поиск; отправлять уведомления через центр уведомлений Zenith.

Это вызовы, а не код. Обработчики спутника выполняются в самом спутнике. Zenith не выполняет
ничего из того, что ему передали, и ничего ниоткуда не загружает. Всё, что спутник
зарегистрировал, снимается, когда выгружается любой из двух плагинов.

Типы лежат в [`types/zenith-api.d.ts`](../../types/zenith-api.d.ts): скопируйте файл в свой
плагин. У API своя версия, `api.version` (semver). Ломающее изменение — новая мажорная версия.

## Подключение

```ts
import { Plugin } from 'obsidian';
import type { ZenithApi, ZenithClient } from './zenith-api';

export default class MyCompanion extends Plugin {
    zenith: ZenithClient | null = null;

    async onload() {
        // Zenith загрузился раньше: API уже на месте.
        this.attach(this.app.plugins.getPlugin('zenith')?.api);
        // Zenith загрузится позже или будет включён снова.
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
        // …здесь регистрируются виджеты, кнопки и источники.
    }
}
```

`connect(this)` даёт ручку, привязанную к вашему плагину. Пока она открыта, повторный вызов
возвращает ту же ручку. Когда ваш плагин выгружается, Zenith снимает всё, что через неё
зарегистрировано. Когда выгружается Zenith, он делает то же самое и посылает `zenith:api-unload`.
После этого ручка продолжает отвечать: чтение возвращает пустое, регистрации ничего не делают, а
запись отклоняется.

## Чтение и запись

```ts
const z = this.zenith!;
z.locale();                         // 'en' | 'ru' | 'zh' | 'ar'
z.isModuleActive('study');          // включён ли модуль Zenith?

z.tasks.list({ status: 'todo', tags: ['study'], dueTo: '2026-12-31' });
await z.tasks.create({ title: 'Оплатить общежитие', dueDate: '2026-12-20', tags: ['money'] });
await z.tasks.setStatus(task.id, 'done');

z.journal.get('2026-12-14');
z.journal.list('2026-12-01', '2026-12-14');
z.projects.list();
z.content.list();

const off = z.on('tasks-changed', () => redraw());
```

Всё прочитанное — копии. Задача без цели попадает туда же, куда и набранная в Zenith: в
сегодняшнюю заметку дневника, если пользователь собирает задачи туда, иначе во «Входящие». Цель —
только заметка Markdown (`.md`), другие файлы отклоняются. Задачу пишет сам Zenith в своём формате. События: `tasks-changed`, `journal-changed`,
`projects-changed`, `content-changed`, `study-changed`, `locale-changed`, `modules-changed`.

## Расписание

```ts
z.study.timetable();                // звонки, пары, двухнедельный цикл, семестр
const result = await z.study.propose({
    bells: [{ n: 1, start: '08:00', end: '09:30' }],
    lessons: [{ day: 1, n: 1, subject: 'Физика', kind: 'lecture', room: '401', week: 1 }],
    twoWeeks: true,
});
// 'applied' | 'declined' | 'unchanged' | 'invalid' | 'module-off'
```

Записать расписание спутник не может, только предложить. Zenith показывает пользователю, что
изменится: сколько пар добавится и уйдёт, меняются ли звонки, что будет заменено. Сохраняется
расписание только с его согласия.

## Дашборд, лаунчер и поиск

```ts
z.ui.registerDashboardWidget({
    id: 'today',
    title: 'Пары сегодня',
    description: 'Сегодняшние пары из eCampus.',
    icon: 'graduation-cap',
    sizes: ['sm', 'md'],
    autoHeight: true,
    render(el, { size, locale }) {
        el.createDiv({ text: '…' });
        return () => { /* остановить таймеры */ };
    },
});

z.ui.registerNavAction({ id: 'open', label: 'eCampus', icon: 'school', viewType: 'my-view' });

z.ui.registerSearchSource({
    id: 'subjects',
    label: 'Дисциплины',
    items: () => subjects.map((s) => ({ id: s.id, title: s.name, run: () => open(s) })),
});
```

Виджет рисуется в обычный элемент, а не через React: вторая копия React не может жить в дереве
Zenith. `render` вызывается заново, после очистки, когда меняется размер карточки или язык. Если
он выбросит ошибку, карточка покажет причину, а остальной дашборд продолжит работать. В галерее
виджетов они перечислены под именем вашего плагина. Id выбираете вы, Zenith кладёт их под
`ext.<id вашего плагина>.`.

## Уведомления

```ts
z.notifications.notify({
    key: 'grade:2026-12-14:physics',
    title: 'Новая оценка: 5',
    body: 'Физика, лабораторная 3',
    open: { view: 'my-view' },
});

z.notifications.registerReminders({
    events: (from, to) => checkpointsBetween(from, to).map((c) => ({
        key: `kt:${c.id}`, title: `КТ: ${c.subject}`, at: c.at,
    })),
    recordMissed: false,
});
z.notifications.reschedule();       // после изменения ваших данных
```

Уведомления всплывают и лежат в центре три дня, если их не открыли или не убрали раньше. На них действуют
тихие часы, и пользователь может оставить ваш плагин только в центре: он указан по имени в
*Настройки → Zenith → Уведомления → Только в центре*. Ключ означает одно событие, поэтому
уведомление с тем же ключом не приходит дважды. `open` может вести на заметку (`path`), вид
(`view`) или команду (`command`).

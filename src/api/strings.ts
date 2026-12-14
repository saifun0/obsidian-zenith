/** The public API's words, merged into the dictionary in `core/i18n.ts`. */
export const API_STRINGS: { en: Record<string, string>; ru: Record<string, string> } = {
    en: {
        'api.widget.failed': 'This widget of “{plugin}” could not be drawn: {reason}',
        'api.study.title': 'Replace the timetable?',
        'api.study.offer': '“{plugin}” offers a timetable of {count} classes.',
        'api.study.change': 'Classes added: {added}, taken away: {removed}.',
        'api.study.bells': 'The bells change too.',
        'api.study.replaces': 'It replaces the timetable you have now ({count} classes).',
        'api.study.apply': 'Replace',
        'api.study.cancel': 'Keep mine',
    },
    ru: {
        'api.widget.failed': 'Виджет «{plugin}» не удалось нарисовать: {reason}',
        'api.study.title': 'Заменить расписание?',
        'api.study.offer': '«{plugin}» предлагает расписание: пар — {count}.',
        'api.study.change': 'Добавится пар: {added}, уйдёт: {removed}.',
        'api.study.bells': 'Звонки тоже изменятся.',
        'api.study.replaces': 'Оно заменит ваше нынешнее расписание (пар — {count}).',
        'api.study.apply': 'Заменить',
        'api.study.cancel': 'Оставить моё',
    },
};

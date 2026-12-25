import { Modal, type App } from 'obsidian';
import type { Translator } from '../../../core/i18n';

/** The calendar's keys, as `?` asks for them. */
const KEYS: Array<[string, string]> = [
    ['← → ↑ ↓', 'calendar.keys.days'],
    ['PgUp PgDn · [ ]', 'calendar.keys.period'],
    ['T', 'calendar.keys.today'],
    ['M W D A', 'calendar.keys.views'],
    ['1 · 3 · 5 · 7', 'calendar.keys.span'],
    ['+ −  · Ctrl + wheel', 'calendar.keys.zoom'],
    ['N · Enter', 'calendar.keys.add'],
    ['/', 'calendar.keys.lens'],
    ['Shift + click', 'calendar.keys.pick'],
    ['Esc', 'calendar.keys.escape'],
];

export class CalendarKeysModal extends Modal {
    constructor(
        app: App,
        private readonly t: Translator
    ) {
        super(app);
    }

    onOpen(): void {
        this.modalEl.addClass('zenith-window');
        this.titleEl.setText(this.t('calendar.keys.title'));
        const list = this.contentEl.createEl('dl', { cls: 'zenith-tcal-keys' });
        for (const [keys, label] of KEYS) {
            list.createEl('dt').createEl('kbd', { text: keys });
            list.createEl('dd', { text: this.t(label) });
        }
    }

    onClose(): void {
        this.contentEl.empty();
    }
}

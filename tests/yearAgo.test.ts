import { describe, expect, it } from 'vitest';
import { yearAgo } from '../src/modules/journal/services/yearAgo';
import { notesHeading, proseOf } from '../src/modules/journal/services/journalParser';
import type { JournalEntry } from '../src/store/journalSlice';

const entry = (date: string, body: string): JournalEntry => ({
    date,
    filePath: `J/${date}.md`,
    values: {},
    tags: [],
    body,
    words: 3,
    mtime: 0,
});
const byDate = (...entries: JournalEntry[]) => new Map(entries.map((e) => [e.date, e]));

describe('the same day a year ago', () => {
    it('is last year’s when something was written on it', () => {
        const found = yearAgo(
            byDate(entry('2025-09-24', '## Notes\n\nA cold evening.\n')),
            '2026-09-24'
        );
        expect(found?.years).toBe(1);
        expect(found?.prose).toBe('A cold evening.');
    });

    it('goes further back past a year that only ticked habits', () => {
        const found = yearAgo(
            byDate(
                entry('2025-09-24', '## Tasks\n\n- [ ] Parcel\n\n## Notes\n\n'),
                entry('2023-09-24', 'By the sea.')
            ),
            '2026-09-24'
        );
        expect(found?.years).toBe(3);
        expect(found?.prose).toBe('By the sea.');
    });

    it('is nothing for a leap day’s ordinary years and an empty journal', () => {
        expect(yearAgo(new Map(), '2028-02-29')).toBeNull();
    });
});

describe('what a day says about itself', () => {
    it('is its notes section, in whichever language it is headed', () => {
        expect(proseOf('## Задачи\n\n- [ ] Раз\n\n## Заметки\n\nДождь.\n')).toBe('Дождь.');
        expect(notesHeading('## Заметки:\n\nДождь.')).toBe('Заметки:');
        expect(notesHeading('Просто текст')).toBeNull();
    });

    it('is the whole of a note with no headings, and nothing of one with only others', () => {
        expect(proseOf('Just a line.')).toBe('Just a line.');
        expect(proseOf('## Tasks\n\n- [ ] One')).toBe('');
    });
});

import { describe, expect, it } from 'vitest';
import {
    byLetter,
    coverHue,
    coverLetter,
    coverLine,
    fileLetter,
    hasLongWord,
} from '../src/modules/content/services/cover';

describe('a cover without a picture', () => {
    it('gives the same title the same colour, however it is typed', () => {
        expect(coverHue('Дюна')).toBe(coverHue('  дюна '));
        expect(coverHue('Дюна')).toBeGreaterThanOrEqual(0);
    });

    it('takes the first letter or figure, past quotes and dashes', () => {
        expect(coverLetter('«Аве Мария»')).toBe('А');
        expect(coverLetter('1984')).toBe('1');
        expect(coverLetter('…')).toBe('·');
    });

    it('says who made it and when, or only what is known', () => {
        expect(coverLine({ creator: 'Энди Вейер', year: 2021 })).toBe('Энди Вейер, 2021');
        expect(coverLine({ year: 2021 })).toBe('2021');
        expect(coverLine({})).toBe('');
    });

    it('knows a word too long for the shelf', () => {
        expect(hasLongWord('Провожающая в последний путь')).toBe(true);
        expect(hasLongWord('Властелин колец')).toBe(false);
    });
});

describe('the shelf by letter', () => {
    it('files Ё under Е, É under E, and leaves Й its own letter', () => {
        expect(fileLetter('Ёлки')).toBe('Е');
        expect(fileLetter('Émile')).toBe('E');
        expect(fileLetter('Йога')).toBe('Й');
        expect(fileLetter('1984')).toBe('#');
        expect(fileLetter('')).toBe('#');
    });

    it('keeps the order it is given', () => {
        const groups = byLetter(['Бесы', 'Анафем', 'Белая гвардия'], (x) => x);
        expect(groups).toEqual([
            { letter: 'Б', entries: ['Бесы', 'Белая гвардия'] },
            { letter: 'А', entries: ['Анафем'] },
        ]);
    });
});

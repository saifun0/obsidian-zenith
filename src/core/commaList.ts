import type { Translator } from './i18n';

/** The comma between two parts of a sentence, where it is not ", ". */
const COMMA: Partial<Record<Translator['locale'], string>> = { ar: '، ', zh: '，' };

/** The parts that are there, as one sentence: "13 Rabi II 1448, Kazan, 16°/15°". */
export function commaList(
    t: Pick<Translator, 'locale'>,
    parts: ReadonlyArray<string | false | null | undefined>
): string {
    return parts.filter(Boolean).join(COMMA[t.locale] ?? ', ');
}

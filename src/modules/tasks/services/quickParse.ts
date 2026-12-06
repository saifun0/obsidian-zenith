import type { Priority } from '../../../core/constants';
import { startOfWeek, type WeekStart } from '../../../core/calendarDates';
import { shiftIsoDate } from './taskFormat';

/**
 * "Позвонить маме завтра в 18 !" → a title, a date, a time and a priority.
 *
 * A narrow grammar on purpose, in Russian, English and Chinese: a word it does not know
 * stays part of the title, and only what it did recognise is shown back as a
 * chip the user can take away. A phrase half understood therefore looks half
 * understood — nothing is dropped, and nothing is guessed at silently.
 *
 * What it knows:
 * - dates: today / tomorrow / the day after, a weekday (with or without
 *   "в" / "on"), `+3д` / `+2w`, `15.10` or `15.10.2027`, a day and a month
 *   by name — `19 октября`, `Oct 19`, `19 October 2027` — and a span from
 *   today: `через год`, `через 3 дня`, `через пару недель`, `in 2 weeks`,
 *   `3天后`; and the calendar's own marks — next week (its first day, by
 *   the week start given), the end of the week or the month, next month (its
 *   first), the weekend (its Saturday);
 * - times: `в 18`, `at 9:30`, `18:00`, `6pm`, a range `18–19` or `с 18 до 19`;
 * - priority: `!` (🔼) and `!!` (⏫), standing alone;
 * - repeats the recurrence engine can run: every day / week / month / year,
 *   every N days / weeks / months / years.
 *
 * Chinese writes no spaces between words, so its pieces — `明天`, `周五`,
 * `9月12日`, `下午6点`, `每周` — and a clock time with a colon may sit right
 * against the characters around them: "明天下午6点给妈妈打电话". The rest
 * still needs space around it, and so does a priority mark: "打电话！" is
 * punctuation, "打电话 ！" is a mark.
 *
 * `#tags` are left in the title: they are already the task's own syntax.
 *
 * Pure — text in, fields out — so the quick-add form, and anything that
 * captures a task from outside, read a phrase the same way.
 */

export type QuickPieceKind = 'date' | 'time' | 'priority' | 'recurrence' | 'duration';

export interface QuickPiece {
    kind: QuickPieceKind;
    /** The text as typed. */
    text: string;
    /** Stable across edits elsewhere in the phrase: what "ignore this" is keyed by. */
    key: string;
    start: number;
    end: number;
}

export interface QuickParse {
    /** The phrase with every recognised piece taken out. */
    title: string;
    dueDate?: string;
    dueTime?: string;
    dueEndTime?: string;
    priority?: Priority;
    /** In the recurrence engine's own words: `every day`, `every 2 weeks`. */
    recurrence?: string;
    /**
     * How long it takes, from "30 min", "1.5h", "45m". With an hour and no end
     * it becomes the end (`⏰ 15:00-15:30`); without an hour it is the
     * estimate, written as `⏲`.
     */
    durationMinutes?: number;
    /**
     * Said by a prayer — "после асра", "before maghrib" — rather than by the
     * clock: the hour it stands for, worked out once the day is known.
     */
    prayer?: { id: string; after: boolean };
    /**
     * The date was not said but is needed — a time or a repeat means nothing
     * without one — so today was assumed.
     */
    impliedDate: boolean;
    pieces: QuickPiece[];
}

/**
 * What a piece may follow: the start of the text, whitespace or an opening
 * bracket. Checked by hand rather than as a lookbehind in the pattern, which
 * iOS before 16.4 cannot compile.
 */
const STARTS_PIECE = /[\s(]/u;
/** A Chinese character. */
const HAN = /\p{Script=Han}/u;
/** Ends one: the end, whitespace, a closing bracket or punctuation. */
const E = '(?=$|[\\s),.;:!?，。；：！？）、])';

/** What a piece that may touch Chinese can also follow: a character, or its punctuation. */
const CJK_BEFORE = /[\p{Script=Han}，。；：！？、（]/u;
/** …and what it can also run into: a character, or a digit ("明天18:00"). */
const E_CJK = '(?=$|[\\s),.;:!?，。；：！？）、\\d]|\\p{Script=Han})';

interface Candidate {
    kind: QuickPieceKind;
    start: number;
    end: number;
    text: string;
    apply: (out: QuickParse, today: string, weekStart: WeekStart) => boolean;
}

type Rule = {
    kind: QuickPieceKind;
    re: RegExp;
    /** Fills the fields; false when the match turns out not to mean anything (31.02). */
    apply: (m: RegExpExecArray, out: QuickParse, today: string, weekStart: WeekStart) => boolean;
    /** May stand right against Chinese characters, with no space between. */
    cjk?: boolean;
};

/**
 * How a piece may end: as a word (`E`); against Chinese, as a Chinese word
 * that may also run into a digit ("明天18:00"); or against Chinese, as a
 * number, which must not ("12:345" is no time).
 */
type Edge = 'word' | 'zh' | 'zhNumber';
const END: Record<Edge, string> = { word: E, zh: E_CJK, zhNumber: E_CJK.replace('\\d', '') };

const rule = (
    kind: QuickPieceKind,
    body: string,
    apply: Rule['apply'],
    edge: Edge = 'word'
): Rule => ({
    kind,
    re: new RegExp(`(?:${body})${END[edge]}`, 'giu'),
    apply,
    cjk: edge !== 'word',
});

/** The same, for a Chinese word — which may touch the characters around it. */
const zhRule = (kind: QuickPieceKind, body: string, apply: Rule['apply']): Rule =>
    rule(kind, body, apply, 'zh');

/** …and for a clock time, which may touch Chinese characters but not more digits. */
const zhTimeRule = (body: string, apply: Rule['apply']): Rule =>
    rule('time', body, apply, 'zhNumber');

const pad = (n: number) => String(n).padStart(2, '0');

// ── Dates ────────────────────────────────────────────

/** Weekday names by JS day number (0 = Sunday). Short English forms that are also words need "on". */
const WEEKDAYS: Array<{ day: number; ru: string; en: string; zh: string }> = [
    { day: 1, ru: 'пн|пнд|понедельник', en: 'mon|monday', zh: '一' },
    { day: 2, ru: 'вт|втр|вторник', en: 'tue|tues|tuesday', zh: '二' },
    { day: 3, ru: 'ср|среда|среду', en: 'wed|wednesday', zh: '三' },
    { day: 4, ru: 'чт|чтв|четверг', en: 'thu|thur|thurs|thursday', zh: '四' },
    { day: 5, ru: 'пт|птн|пятница|пятницу', en: 'fri|friday', zh: '五' },
    { day: 6, ru: 'сб|суббота|субботу', en: 'saturday|on\\s+sat', zh: '六' },
    { day: 0, ru: 'вс|воскресенье', en: 'sunday|on\\s+sun', zh: '日|天' },
];

/** "周五", "星期五", "礼拜五" — the three ways Chinese names a weekday. */
const zhWeekday = (zh: string) => `(?:周|星期|礼拜)(?:${zh})`;

/** The weekday in the week after this one (weeks start on Monday): "下周五". */
function weekdayNextWeek(today: string, day: number): string {
    const now = new Date(`${today}T00:00:00`).getDay();
    const toMonday = (8 - now) % 7 || 7;
    return shiftIsoDate(today, toMonday + ((day + 6) % 7));
}

/** The next such weekday after today — a weekday named for today means next week. */
function nextWeekday(today: string, day: number): string {
    const now = new Date(`${today}T00:00:00`).getDay();
    return shiftIsoDate(today, (day - now + 7) % 7 || 7);
}

function setDate(out: QuickParse, iso: string): boolean {
    out.dueDate = iso;
    return true;
}

/**
 * A day of a month, in the year given or else the next one — only a date that
 * exists. `year` may be written with two digits.
 */
function calendarDate(
    day: number,
    month: number,
    year: string | undefined,
    today: string
): string | null {
    let y = year ? Number(year.length === 2 ? `20${year}` : year) : Number(today.slice(0, 4));
    const make = (at: number) => {
        const d = new Date(at, month - 1, day);
        return d.getMonth() === month - 1 && d.getDate() === day
            ? `${at}-${pad(month)}-${pad(day)}`
            : null;
    };
    let iso = make(y);
    // Without a year a date already past means next year's: nobody schedules
    // for last March.
    if (iso && !year && iso < today) iso = make(++y);
    return iso;
}

/** `15.10` (the next one), `15.10.26`, `15.10.2026`. */
function dotDate(m: RegExpExecArray, today: string): string | null {
    return calendarDate(Number(m[1]), Number(m[2]), m[3], today);
}

/**
 * Month names, as said with a day: Russian in the genitive — "19 октября" —
 * and short, English long and short.
 */
const MONTH_NAMES: Array<[number, string[]]> = [
    [1, ['января', 'янв', 'january', 'jan']],
    [2, ['февраля', 'февр', 'фев', 'february', 'feb']],
    [3, ['марта', 'мар', 'march', 'mar']],
    [4, ['апреля', 'апр', 'april', 'apr']],
    [5, ['мая', 'may']],
    [6, ['июня', 'июн', 'june', 'jun']],
    [7, ['июля', 'июл', 'july', 'jul']],
    [8, ['августа', 'авг', 'august', 'aug']],
    [9, ['сентября', 'сент', 'сен', 'september', 'sept', 'sep']],
    [10, ['октября', 'окт', 'october', 'oct']],
    [11, ['ноября', 'нояб', 'ноя', 'november', 'nov']],
    [12, ['декабря', 'дек', 'december', 'dec']],
];
const MONTH_OF = new Map(
    MONTH_NAMES.flatMap(([month, names]) => names.map((name) => [name, month] as const))
);
/** Longest first, so "сентября" is not read as "сен" and the rest of a word. */
const MONTH = `(${[...MONTH_OF.keys()].sort((a, b) => b.length - a.length).join('|')})`;
/** "19", "19th". */
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
/** ", 2027", " 2027 года". */
const YEAR = '(?:,?\\s+(\\d{4})(?:\\s+(?:года|г\\.?))?)?';

function namedDate(
    day: string,
    month: string,
    year: string | undefined,
    today: string
): string | null {
    const m = MONTH_OF.get(month.toLowerCase());
    return m ? calendarDate(Number(day), m, year, today) : null;
}

// ── Times ────────────────────────────────────────────

/** `18`, `9:30`, `6pm` → `HH:MM`, or null when it is not a time of day. */
function clock(h: string, min: string | undefined, meridiem?: string): string | null {
    let hours = Number(h);
    const minutes = min === undefined ? 0 : Number(min);
    if (meridiem) {
        if (hours < 1 || hours > 12) return null;
        const pm = meridiem.toLowerCase() === 'pm';
        hours = (hours % 12) + (pm ? 12 : 0);
    }
    if (hours > 23 || minutes > 59) return null;
    return `${pad(hours)}:${pad(minutes)}`;
}

/** A length of time, in minutes: more than none, and no more than a day. */
function setDuration(out: QuickParse, minutes: number): boolean {
    const whole = Math.round(minutes);
    if (!(whole > 0) || whole > 24 * 60) return false;
    out.durationMinutes = whole;
    return true;
}

function setTime(out: QuickParse, start: string | null, end?: string | null): boolean {
    if (!start || end === null) return false;
    // A range that runs backwards, or nowhere, is not a range — and the task
    // format has no way to say "until tomorrow morning".
    if (end !== undefined && end <= start) return false;
    out.dueTime = start;
    if (end) out.dueEndTime = end;
    return true;
}

const H = '(\\d{1,2})';
const HM = '(\\d{1,2})(?::(\\d{2}))?';
const DASH = '\\s*[-–—]\\s*';

// ── Repeats ──────────────────────────────────────────

type Unit = 'day' | 'week' | 'month' | 'year';

const every = (n: number, unit: Unit) => (n === 1 ? `every ${unit}` : `every ${n} ${unit}s`);

/** Russian, English and Chinese unit words, singular and plural, to the engine's unit. */
function unitOf(word: string): Unit | null {
    const w = word.toLowerCase();
    if (/^(день|дня|дней|day|days|天|日)$/.test(w)) return 'day';
    if (/^(неделю|недели|недель|week|weeks|周|星期|礼拜)$/.test(w)) return 'week';
    if (/^(месяц|месяца|месяцев|month|months|月|个月)$/.test(w)) return 'month';
    if (/^(год|года|лет|year|years|年)$/.test(w)) return 'year';
    return null;
}

/**
 * "下午6点", "早上7点半", "20点15分" → `HH:MM`. The part of the day moves an
 * afternoon or evening hour past noon; "中午12点" is noon.
 */
function zhClock(
    part: string | undefined,
    h: string,
    min: string | undefined,
    half: string | undefined
): string | null {
    let hours = Number(h);
    const minutes = half ? 30 : min === undefined ? 0 : Number(min);
    if (part && /下午|晚上|傍晚/.test(part) && hours >= 1 && hours < 12) hours += 12;
    if (part === '中午' && hours >= 1 && hours < 11) hours += 12;
    if (part === '凌晨' && hours === 12) hours = 0;
    return clock(String(hours), String(minutes));
}

/** "Every day" said in one word. */
const ADVERB: Record<string, Unit> = {
    ежедневно: 'day',
    еженедельно: 'week',
    ежемесячно: 'month',
    ежегодно: 'year',
    daily: 'day',
    weekly: 'week',
    monthly: 'month',
    yearly: 'year',
    annually: 'year',
};

function setRepeat(out: QuickParse, value: string | null): boolean {
    if (!value) return false;
    out.recurrence = value;
    return true;
}

// ── Spans from today ─────────────────────────────────

/** `n` days, weeks, months or years from `today`; the 31st a month on is that month's last day. */
function shiftBy(today: string, n: number, unit: Unit): string {
    if (unit === 'day' || unit === 'week') return shiftIsoDate(today, unit === 'week' ? n * 7 : n);
    const [y, m, d] = today.split('-').map(Number);
    const total = m - 1 + (unit === 'year' ? n * 12 : n);
    const year = y + Math.floor(total / 12);
    const month = total % 12;
    const last = new Date(year, month + 1, 0).getDate();
    return `${year}-${pad(month + 1)}-${pad(Math.min(d, last))}`;
}

/** Chinese numbers up to ten, as said before a span: "两周后". */
const ZH_COUNT: Record<string, number> = {
    一: 1,
    两: 2,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
};

/** "3", "a", "one", "пару", "a couple of", "两"; none said is one — "через год". */
function countOf(word: string | undefined): number {
    if (!word) return 1;
    if (/^\d+$/.test(word)) return Number(word);
    if (/^(a|an|one)$/i.test(word)) return 1;
    if (/^(пару|a\s+couple\s+of)$/i.test(word)) return 2;
    return ZH_COUNT[word] ?? 0;
}

/** The first day of the week after this one. */
function nextWeek(today: string, weekStart: WeekStart): string {
    return shiftIsoDate(startOfWeek(today, weekStart), 7);
}

/** The last day of this week: today, if it is that day. */
function endOfWeek(today: string, weekStart: WeekStart): string {
    return shiftIsoDate(startOfWeek(today, weekStart), 6);
}

/** The last day of this month. */
function endOfMonth(today: string): string {
    const [y, m] = today.split('-').map(Number);
    return `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`;
}

/** The first day of next month. */
function nextMonth(today: string): string {
    const [y, m] = today.split('-').map(Number);
    return m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
}

/** The nearest Saturday: today, if it is one. */
function weekend(today: string): string {
    const day = new Date(`${today}T00:00:00`).getDay();
    return shiftIsoDate(today, (6 - day + 7) % 7);
}

function setSpan(out: QuickParse, today: string, count: number, unit: Unit | null): boolean {
    return count > 0 && !!unit && setDate(out, shiftBy(today, count, unit));
}

// ── The grammar ──────────────────────────────────────

const RULES: Rule[] = [
    // Repeats first: "каждый день" must not lose "день" to anything else.
    rule('recurrence', '(?:каждый|каждую|каждое)\\s+(день|неделю|месяц|год)', (m, out) =>
        setRepeat(out, every(1, unitOf(m[1])!))
    ),
    rule(
        'recurrence',
        'каждые\\s+(\\d{1,3})\\s+(дня|дней|недели|недель|месяца|месяцев|года|лет)',
        (m, out) => setRepeat(out, Number(m[1]) > 0 ? every(Number(m[1]), unitOf(m[2])!) : null)
    ),
    rule('recurrence', 'ежедневно|еженедельно|ежемесячно|ежегодно', (m, out) =>
        setRepeat(out, every(1, ADVERB[m[0].toLowerCase()]))
    ),
    rule('recurrence', 'every\\s+(day|week|month|year)', (m, out) =>
        setRepeat(out, every(1, unitOf(m[1])!))
    ),
    rule('recurrence', 'every\\s+(\\d{1,3})\\s+(days?|weeks?|months?|years?)', (m, out) =>
        setRepeat(out, Number(m[1]) > 0 ? every(Number(m[1]), unitOf(m[2])!) : null)
    ),
    rule('recurrence', 'daily|weekly|monthly|yearly|annually', (m, out) =>
        setRepeat(out, every(1, ADVERB[m[0].toLowerCase()]))
    ),
    // "每周五": every week, from the next Friday.
    ...WEEKDAYS.map((w) =>
        zhRule('recurrence', `每${zhWeekday(w.zh)}`, (_m, out, today) => {
            out.dueDate ??= nextWeekday(today, w.day);
            return setRepeat(out, every(1, 'week'));
        })
    ),
    zhRule('recurrence', '每(?:隔)?\\s*(\\d{1,3})\\s*(天|日|周|星期|礼拜|个月|年)', (m, out) =>
        setRepeat(out, Number(m[1]) > 0 ? every(Number(m[1]), unitOf(m[2])!) : null)
    ),
    zhRule('recurrence', '每(天|日|周|星期|礼拜|个月|月|年)', (m, out) =>
        setRepeat(out, every(1, unitOf(m[1])!))
    ),

    // Dates.
    rule('date', 'послезавтра|day\\s+after\\s+tomorrow', (_m, out, today) =>
        setDate(out, shiftIsoDate(today, 2))
    ),
    rule('date', 'сегодня|today', (_m, out, today) => setDate(out, today)),
    rule('date', 'завтра|tomorrow', (_m, out, today) => setDate(out, shiftIsoDate(today, 1))),
    zhRule('date', '大后天', (_m, out, today) => setDate(out, shiftIsoDate(today, 3))),
    zhRule('date', '后天', (_m, out, today) => setDate(out, shiftIsoDate(today, 2))),
    zhRule('date', '今天|今日', (_m, out, today) => setDate(out, today)),
    zhRule('date', '明天|明日', (_m, out, today) => setDate(out, shiftIsoDate(today, 1))),
    ...WEEKDAYS.map((w) =>
        rule('date', `(?:(?:в|во|on)\\s+)?(?:${w.ru}|${w.en})`, (_m, out, today) =>
            setDate(out, nextWeekday(today, w.day))
        )
    ),
    ...WEEKDAYS.map((w) =>
        zhRule('date', `下${zhWeekday(w.zh)}`, (_m, out, today) =>
            setDate(out, weekdayNextWeek(today, w.day))
        )
    ),
    ...WEEKDAYS.map((w) =>
        zhRule('date', `(?:这|本)?${zhWeekday(w.zh)}`, (_m, out, today) =>
            setDate(out, nextWeekday(today, w.day))
        )
    ),
    // "9月12日", "2027年9月12号": the next one, as with `15.10`.
    zhRule('date', '(?:(\\d{4})年)?(\\d{1,2})月(\\d{1,2})[日号]', (m, out, today) => {
        const iso = calendarDate(Number(m[3]), Number(m[2]), m[1], today);
        return !!iso && setDate(out, iso);
    }),
    rule('date', '\\+(\\d{1,3})\\s?(д|дн|d|н|нед|w)', (m, out, today) => {
        const n = Number(m[1]);
        const weeks = /^(н|нед|w)$/i.test(m[2]);
        return n > 0 && setDate(out, shiftIsoDate(today, weeks ? n * 7 : n));
    }),
    rule('date', '(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2}))?', (m, out, today) => {
        const iso = dotDate(m, today);
        return !!iso && setDate(out, iso);
    }),
    // "19 октября", "19 October 2027"; "Oct 19", "on October 19th, 2027".
    rule('date', `${DAY}\\s+${MONTH}${YEAR}`, (m, out, today) => {
        const iso = namedDate(m[1], m[2], m[3], today);
        return !!iso && setDate(out, iso);
    }),
    rule('date', `(?:on\\s+)?${MONTH}\\s+${DAY}${YEAR}`, (m, out, today) => {
        const iso = namedDate(m[2], m[1], m[3], today);
        return !!iso && setDate(out, iso);
    }),
    // "через год", "через 3 дня", "через полгода"; "in a year", "in 2 weeks"; "3天后".
    rule(
        'date',
        'через\\s+(?:(\\d{1,3}|пару)\\s+)?(день|дня|дней|неделю|недели|недель|месяц|месяца|месяцев|год|года|лет)',
        (m, out, today) => setSpan(out, today, countOf(m[1]), unitOf(m[2]))
    ),
    rule('date', 'через\\s+полгода', (_m, out, today) => setSpan(out, today, 6, 'month')),
    rule(
        'date',
        'in\\s+(a\\s+couple\\s+of|a|an|one|\\d{1,3})\\s+(days?|weeks?|months?|years?)',
        (m, out, today) => setSpan(out, today, countOf(m[1]), unitOf(m[2]))
    ),
    // The calendar's own marks.
    rule('date', 'на\\s+следующей\\s+неделе|next\\s+week', (_m, out, today, weekStart) =>
        setDate(out, nextWeek(today, weekStart))
    ),
    rule(
        'date',
        'в\\s+конце\\s+недели|(?:by\\s+)?(?:the\\s+)?end\\s+of\\s+(?:the|this)?\\s*week',
        (_m, out, today, weekStart) => setDate(out, endOfWeek(today, weekStart))
    ),
    rule(
        'date',
        'в\\s+конце\\s+месяца|(?:by\\s+)?(?:the\\s+)?end\\s+of\\s+(?:the|this)?\\s*month',
        (_m, out, today) => setDate(out, endOfMonth(today))
    ),
    rule('date', 'в\\s+следующем\\s+месяце|next\\s+month', (_m, out, today) =>
        setDate(out, nextMonth(today))
    ),
    rule('date', 'на\\s+выходных|(?:this|on\\s+the|at\\s+the)\\s+weekend', (_m, out, today) =>
        setDate(out, weekend(today))
    ),
    zhRule('date', '下周(?!末)', (_m, out, today, weekStart) =>
        setDate(out, nextWeek(today, weekStart))
    ),
    zhRule('date', '(?:这|本)?周末', (_m, out, today) => setDate(out, weekend(today))),
    zhRule('date', '月底', (_m, out, today) => setDate(out, endOfMonth(today))),
    zhRule('date', '下(?:个)?月', (_m, out, today) => setDate(out, nextMonth(today))),
    zhRule(
        'date',
        '(\\d{1,3}|[一两二三四五六七八九十])\\s*(天|周|星期|礼拜|个月|年)(?:以)?后',
        (m, out, today) => setSpan(out, today, countOf(m[1]), unitOf(m[2]))
    ),
    zhRule('date', '半年(?:以)?后', (_m, out, today) => setSpan(out, today, 6, 'month')),

    // Times. A bare number is never a time — "купить 2 хлеба" is not two
    // o'clock — so a time needs a colon, am/pm, or "в" / "at" in front.
    rule('time', `(?:с|from)\\s+${HM}\\s+(?:до|to|till|until)\\s+${HM}`, (m, out) =>
        setTime(out, clock(m[1], m[2]), clock(m[3], m[4]))
    ),
    rule('time', `(?:в|во|at)\\s+${HM}${DASH}${HM}`, (m, out) =>
        setTime(out, clock(m[1], m[2]), clock(m[3], m[4]))
    ),
    zhTimeRule(`(\\d{1,2}):(\\d{2})${DASH}${HM}`, (m, out) =>
        setTime(out, clock(m[1], m[2]), clock(m[3], m[4]))
    ),
    zhRule(
        'time',
        '(上午|早上|早晨|中午|下午|晚上|傍晚|凌晨)?\\s*(\\d{1,2})\\s*[点时](?:\\s*(\\d{1,2})\\s*分|(半))?',
        (m, out) => setTime(out, zhClock(m[1], m[2], m[3], m[4]))
    ),
    rule('time', `${H}${DASH}(\\d{1,2}):(\\d{2})`, (m, out) =>
        setTime(out, clock(m[1], undefined), clock(m[2], m[3]))
    ),
    rule('time', `(?:(?:в|во|at)\\s+)?${HM}\\s?(am|pm)`, (m, out) =>
        setTime(out, clock(m[1], m[2], m[3]))
    ),
    rule('time', `(?:в|во|at)\\s+${HM}`, (m, out) => setTime(out, clock(m[1], m[2]))),
    zhTimeRule('(\\d{1,2}):(\\d{2})', (m, out) => setTime(out, clock(m[1], m[2]))),

    // Priority, as marks standing on their own; "Позвонить!" keeps its "!".
    rule('priority', '!!|！！', (_m, out) => {
        out.priority = 'urgent';
        return true;
    }),
    // Durations: "1h30m", "1ч 30м", "30 min", "1.5 часа", "45m", "2小时".
    // Bare "m", "h" and "ч" only against the number ("45m", "2ч"): with a space
    // they are as likely to be metres, or a letter, as a length of time.
    rule(
        'duration',
        String.raw`(?:на\s+|for\s+)?(\d{1,2})\s?(?:h|ч)\s?(\d{1,2})\s?(?:min|мин|m|м)`,
        (m, out) => setDuration(out, Number(m[1]) * 60 + Number(m[2]))
    ),
    rule(
        'duration',
        String.raw`(?:на\s+|for\s+)?(\d{1,3})(?:\s?(?:minutes?|mins?|минут[аы]?|мин)|m)`,
        (m, out) => setDuration(out, Number(m[1]))
    ),
    rule(
        'duration',
        String.raw`(?:на\s+|for\s+)?(\d{1,2}(?:[.,]\d{1,2})?)(?:\s?(?:hours?|hrs?|час(?:а|ов)?)|h|ч)`,
        (m, out) => setDuration(out, Number(m[1].replace(',', '.')) * 60)
    ),
    zhRule('duration', String.raw`(\d{1,3})\s?(分钟|小时)`, (m, out) =>
        setDuration(out, Number(m[1]) * (m[2] === '小时' ? 60 : 1))
    ),
    rule('priority', '!|！', (_m, out) => {
        out.priority = 'high';
        return true;
    }),
];

// ── Prayers ──────────────────────────────────────────

/** The prayer a word names, from its first letters, in any of the languages. */
const PRAYER_STEMS: Array<[RegExp, string]> = [
    [/^(фадж|fajr|فجر|晨礼)/iu, 'fajr'],
    [/^(зух|dhuhr|zuhr|ظهر|晌礼)/iu, 'dhuhr'],
    [/^(аср|asr|عصر|晡礼)/iu, 'asr'],
    [/^(магр|maghrib|مغرب|昏礼)/iu, 'maghrib'],
    [/^(иш|isha|عشاء|宵礼)/iu, 'isha'],
];

const prayerNamed = (word: string): string | undefined =>
    PRAYER_STEMS.find(([re]) => re.test(word))?.[1];

const setPrayer = (out: QuickParse, word: string, after: boolean): boolean => {
    const id = prayerNamed(word);
    if (!id) return false;
    out.prayer = { id, after };
    return true;
};

const AFTER = /^(после|after|بعد|后)$/iu;

/** Read only when the caller can say when the prayers are. */
const PRAYER_RULES: Rule[] = [
    rule(
        'time',
        String.raw`(после|до|перед|after|before)\s+(фаджра?|зухра?|асра?|магриба?|иш[аиы]|fajr|dhuhr|zuhr|asr|maghrib|isha)`,
        (m, out) => setPrayer(out, m[2], AFTER.test(m[1]))
    ),
    rule('time', String.raw`(بعد|قبل)\s+(?:صلاة\s+)?(?:ال)?(فجر|ظهر|عصر|مغرب|عشاء)`, (m, out) =>
        setPrayer(out, m[2], AFTER.test(m[1]))
    ),
    zhRule('time', String.raw`(晨礼|晌礼|晡礼|昏礼|宵礼)(后|前)`, (m, out) =>
        setPrayer(out, m[1], m[2] === '后')
    ),
];

/** How long after a prayer "after it" starts: the prayer itself, and a breath. */
const AFTER_PRAYER = 20;

/** What "ignore this chip" remembers: the kind and the words, not the position. */
export function pieceKey(kind: QuickPieceKind, text: string): string {
    return `${kind}:${text.toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Read a phrase. `ignore` holds the keys of pieces the user took the chip off:
 * those stay in the title as words.
 */
export function quickParse(
    text: string,
    today: string,
    ignore: ReadonlySet<string> = new Set(),
    weekStart: WeekStart = 'mon',
    /** A day's prayer times, minutes from midnight, by id — absent, prayers are words. */
    prayerTimes?: (date: string) => Partial<Record<string, number>> | null
): QuickParse {
    const out: QuickParse = { title: '', impliedDate: false, pieces: [] };

    const candidates: Candidate[] = [];
    (prayerTimes ? [...RULES, ...PRAYER_RULES] : RULES).forEach((r) => {
        r.re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = r.re.exec(text))) {
            const match = m;
            const before = match.index > 0 ? text[match.index - 1] : '';
            if (before && !STARTS_PIECE.test(before) && !(r.cjk && CJK_BEFORE.test(before))) {
                // Inside a word: look again from the next character.
                r.re.lastIndex = match.index + 1;
                continue;
            }
            candidates.push({
                kind: r.kind,
                start: match.index,
                end: match.index + match[0].length,
                text: match[0],
                apply: (o, t, w) => r.apply(match, o, t, w),
            });
        }
    });

    // Earliest first; at one position the longest ("завтра в 18" is two pieces,
    // but "каждые 2 дня" is one, not "2" and "дня"); then the rule listed first.
    const order = (c: Candidate) => RULES.findIndex((r) => r.kind === c.kind);
    candidates.sort((a, b) => a.start - b.start || b.end - a.end || order(a) - order(b));

    const taken: Array<[number, number]> = [];
    const done = new Set<QuickPieceKind>();
    for (const c of candidates) {
        if (taken.some(([s, e]) => c.start < e && c.end > s)) continue;
        // One of each: a second date stays in the title, where it can be seen
        // not to have been understood.
        if (done.has(c.kind)) continue;
        const key = pieceKey(c.kind, c.text);
        if (ignore.has(key)) {
            // Words the user said are words: nothing inside them may come
            // back as a chip ("в 18:00" refused must not return as "18:00").
            taken.push([c.start, c.end]);
            continue;
        }
        if (!c.apply(out, today, weekStart)) {
            // Recognised in shape but not in sense (31.02, 22:00-06:00): the
            // whole of it stays words, rather than a part of it turning up as
            // a chip that means something else.
            taken.push([c.start, c.end]);
            continue;
        }
        done.add(c.kind);
        taken.push([c.start, c.end]);
        out.pieces.push({ kind: c.kind, text: c.text, key, start: c.start, end: c.end });
    }
    out.pieces.sort((a, b) => a.start - b.start);

    // What is left, joined by a space where a piece came out — except between
    // two Chinese characters, which were never apart: "给妈妈明天打电话" is
    // "给妈妈打电话", not "给妈妈 打电话".
    const parts: string[] = [];
    let at = 0;
    for (const p of out.pieces) {
        parts.push(text.slice(at, p.start));
        at = p.end;
    }
    parts.push(text.slice(at));
    let title = parts[0];
    for (const part of parts.slice(1)) {
        title += HAN.test(title.slice(-1)) && HAN.test(part.charAt(0)) ? part : ` ${part}`;
    }
    out.title = title.replace(/\s+/g, ' ').trim();

    // "After asr" is an hour once the day is known.
    if (out.prayer && !out.dueTime && prayerTimes) {
        const at = prayerTimes(out.dueDate ?? today)?.[out.prayer.id];
        if (at !== undefined && Number.isFinite(at)) {
            const clock = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
            if (out.prayer.after) {
                const start = Math.ceil((at + AFTER_PRAYER) / 5) * 5;
                if (start < 24 * 60) out.dueTime = clock(start);
            } else {
                // Before it: done by then — the length, or half an hour, ending there.
                const end = Math.floor(at / 5) * 5;
                const start = Math.max(0, end - (out.durationMinutes ?? 30));
                out.dueTime = clock(start);
                out.dueEndTime = clock(end);
            }
        }
    }

    // A length after an hour is where it ends.
    if (out.durationMinutes && out.dueTime && !out.dueEndTime) {
        const [h, m] = out.dueTime.split(':').map(Number);
        const end = h * 60 + m + out.durationMinutes;
        if (end < 24 * 60) out.dueEndTime = `${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
    }

    // A time or a repeat with no day is today's.
    if (!out.dueDate && (out.dueTime || out.recurrence)) {
        out.dueDate = today;
        out.impliedDate = true;
    }
    return out;
}

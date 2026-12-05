# Эндпоинт отзывов (`saifun.space/api/feedback`)

[← Документация](../../README.ru.md) · [English](../en/feedback-api.md) · **Русский**

Когда пользователь нажимает «Отправить отзыв» в окне обратной связи Zenith, плагин отправляет `POST`-запрос через `requestUrl` Obsidian на адрес:

```text
POST https://saifun.space/api/feedback
Content-Type: application/json
Accept: application/json
```

Если сервер недоступен, отвечает дольше 12 секунд или вернул код вне `2xx` (включая `429` или `502`/`503`), Zenith сохраняет введённый текст и предлагает в один клик открыть предзаполненный GitHub Issue или скопировать готовый Markdown.

---

## Формат JSON-тела запроса

```json
{
  "schemaVersion": 1,
  "sentAt": "2026-12-01T09:30:00.000Z",
  "rating": 5,
  "category": "idea",
  "message": "Было бы круто добавить компактный виджет итогов недели!",
  "contact": "@username",
  "diagnostics": {
    "zenithVersion": "0.6.1",
    "obsidianVersion": "1.15.1",
    "platform": "desktop",
    "locale": "ru",
    "activeModules": ["dashboard", "tasks", "journal"]
  }
}
```

### Поля

| Поле | Тип | Обязательно | Ограничения |
| --- | --- | --- | --- |
| `schemaVersion` | `1` | Да | Всегда `1` |
| `sentAt` | `string` | Да | ISO-8601 UTC |
| `rating` | `number` | Да | Целое `0..5` (`0` — оценка не выбрана) |
| `category` | `'general' \| 'praise' \| 'idea' \| 'bug'` | Да | Выбранная категория |
| `message` | `string` | Да | Непустая строка до `4000` символов |
| `contact` | `string` | Нет | Контакт для ответа до `200` символов |
| `diagnostics` | `object` | Нет | Присутствует только если оставлена галочка тех. сводки |

### Важные требования к обработчику

1. **Проверяйте ответ Telegram/БД перед возвратом `200`.** Если доставка не удалась или не заданы переменные окружения — возвращайте `502` / `503`. Тогда плагин не потеряет отзыв, а сразу предложит резервный GitHub Issue и копирование.
2. **Учитывайте лимит Telegram в 4096 символов.** Сообщение пользователя может занимать до 4000 символов; вместе с шапкой и диагностикой оно превысит 4096 и будет отклонено Telegram с кодом `400`, если не разбивать длинный текст на части.
3. **Экранируйте пользовательский ввод.** При `parse_mode: 'HTML'` экранируйте `&`, `<`, `>` (в отличие от Markdown, это никогда не ломается на `@user_name`, `*` или фрагментах кода).
4. **Ограничивайте размер тела и частоту запросов.** Отсекайте тела больше ~16 КБ (`413`) и настройте rate limit на уровне edge/WAF (например, 5 `POST /api/feedback` за 10 минут на IP с ответом `429` — Zenith показывает для `429` отдельную подсказку).

---

## Вариант 1: Next.js App Router (`app/api/feedback/route.ts`)

Пересылает отзывы в приватный Telegram-чат или конкретный топик супергруппы (переменные `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` и опционально `TELEGRAM_THREAD_ID`):

```ts
import { NextResponse } from 'next/server';

const VALID_CATEGORIES = new Set(['general', 'praise', 'idea', 'bug']);
const MAX_BODY_BYTES = 16_384;
const TELEGRAM_CHUNK_LIMIT = 3900;

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function safeSlice(s: string, end: number): string {
    if (end >= s.length) return s;
    const last = s.charCodeAt(end - 1);
    return s.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end);
}

function takeFittingRaw(raw: string, budget: number): [string, string] {
    let lo = 0;
    let hi = raw.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (escapeHtml(safeSlice(raw, mid)).length <= budget) lo = mid;
        else hi = mid - 1;
    }
    const head = safeSlice(raw, Math.max(1, lo));
    return [head, raw.slice(head.length)];
}

function buildTelegramMessages(header: string, message: string, footer: string): string[] {
    const escapedFull = escapeHtml(message);
    if (header.length + escapedFull.length + footer.length <= TELEGRAM_CHUNK_LIMIT) {
        return [`${header}${escapedFull}${footer}`];
    }
    const out: string[] = [];
    const [first, restStart] = takeFittingRaw(message, TELEGRAM_CHUNK_LIMIT - header.length);
    out.push(`${header}${escapeHtml(first)}`);
    let rest = restStart;
    while (rest.length > 0) {
        const escRest = escapeHtml(rest);
        if (escRest.length + footer.length <= TELEGRAM_CHUNK_LIMIT) {
            out.push(`${escRest}${footer}`);
            return out;
        }
        const [chunk, next] = takeFittingRaw(rest, TELEGRAM_CHUNK_LIMIT);
        out.push(escapeHtml(chunk));
        rest = next;
    }
    if (footer.trim()) out.push(footer.trimStart());
    return out;
}

export async function POST(req: Request) {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
        return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
    }

    let body: Record<string, unknown>;
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return NextResponse.json({ error: 'Invalid JSON object' }, { status: 400 });
        }
        body = parsed as Record<string, unknown>;
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    if (body.schemaVersion !== undefined && body.schemaVersion !== 1) {
        return NextResponse.json({ error: 'Unsupported schemaVersion' }, { status: 400 });
    }

    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    if (!message) {
        return NextResponse.json({ error: 'Message required' }, { status: 400 });
    }

    const category =
        typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
            ? body.category
            : 'general';
    const rating =
        typeof body.rating === 'number' &&
        Number.isFinite(body.rating) &&
        body.rating >= 1 &&
        body.rating <= 5
            ? Math.round(body.rating)
            : 0;
    const contact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 200) : '';
    const diag =
        body.diagnostics && typeof body.diagnostics === 'object' && !Array.isArray(body.diagnostics)
            ? (body.diagnostics as Record<string, unknown>)
            : null;

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    const threadId = process.env.TELEGRAM_THREAD_ID ? Number(process.env.TELEGRAM_THREAD_ID) : undefined;
    if (!botToken || !chatId) {
        return NextResponse.json({ error: 'Feedback sink not configured' }, { status: 503 });
    }

    const stars = rating > 0 ? `${'⭐'.repeat(rating)} (${rating}/5)` : '—';
    const headerLines = [
        `🟣 <b>Zenith Feedback</b> · <code>${escapeHtml(category)}</code>`,
        `<b>Оценка:</b> ${stars}`,
        contact ? `<b>Контакт:</b> ${escapeHtml(contact)}` : '',
    ].filter(Boolean);

    const modules =
        diag && Array.isArray(diag.activeModules)
            ? diag.activeModules
                  .filter((m): m is string => typeof m === 'string')
                  .slice(0, 32)
                  .map((m) => m.slice(0, 40))
                  .join(', ')
            : '—';
    const footer = diag
        ? `\n\n<i>Zenith ${escapeHtml(String(diag.zenithVersion ?? '?').slice(0, 32))} · Obsidian ${escapeHtml(String(diag.obsidianVersion ?? '?').slice(0, 32))} · ${escapeHtml(String(diag.platform ?? '?').slice(0, 16))} · ${escapeHtml(String(diag.locale ?? '?').slice(0, 16))} · модули: ${escapeHtml(modules || '—')}</i>`
        : '';

    const header = `${headerLines.join('\n')}\n\n`;
    const messages = buildTelegramMessages(header, message, footer);

    for (const text of messages) {
        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                ...(Number.isInteger(threadId) ? { message_thread_id: threadId } : {}),
                text,
                parse_mode: 'HTML',
                link_preview_options: { is_disabled: true },
            }),
        });
        if (!tgRes.ok) {
            return NextResponse.json({ error: 'Upstream delivery failed' }, { status: 502 });
        }
    }

    return NextResponse.json({ ok: true }, { status: 200 });
}
```

---

## Вариант 2: Cloudflare Pages Function / Worker (`functions/api/feedback.ts`)

Подходит, если `saifun.space` — статический сайт (Astro, Vite, HTML) на Cloudflare Pages или проксируется через Cloudflare Workers. Секреты задаются через `wrangler secret put TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` (плюс опционально `TELEGRAM_THREAD_ID`).

```ts
interface Env {
    TELEGRAM_BOT_TOKEN?: string;
    TELEGRAM_CHAT_ID?: string;
    TELEGRAM_THREAD_ID?: string;
}

const VALID_CATEGORIES = new Set(['general', 'praise', 'idea', 'bug']);
const MAX_BODY_BYTES = 16_384;
const TELEGRAM_CHUNK_LIMIT = 3900;

const json = (data: unknown, status: number) =>
    new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });

const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const safeSlice = (s: string, end: number) => {
    if (end >= s.length) return s;
    const last = s.charCodeAt(end - 1);
    return s.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end);
};

const takeFittingRaw = (raw: string, budget: number): [string, string] => {
    let lo = 0;
    let hi = raw.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (escapeHtml(safeSlice(raw, mid)).length <= budget) lo = mid;
        else hi = mid - 1;
    }
    const head = safeSlice(raw, Math.max(1, lo));
    return [head, raw.slice(head.length)];
};

const buildTelegramMessages = (header: string, message: string, footer: string): string[] => {
    const escapedFull = escapeHtml(message);
    if (header.length + escapedFull.length + footer.length <= TELEGRAM_CHUNK_LIMIT) {
        return [`${header}${escapedFull}${footer}`];
    }
    const out: string[] = [];
    const [first, restStart] = takeFittingRaw(message, TELEGRAM_CHUNK_LIMIT - header.length);
    out.push(`${header}${escapeHtml(first)}`);
    let rest = restStart;
    while (rest.length > 0) {
        const escRest = escapeHtml(rest);
        if (escRest.length + footer.length <= TELEGRAM_CHUNK_LIMIT) {
            out.push(`${escRest}${footer}`);
            return out;
        }
        const [chunk, next] = takeFittingRaw(rest, TELEGRAM_CHUNK_LIMIT);
        out.push(escapeHtml(chunk));
        rest = next;
    }
    if (footer.trim()) out.push(footer.trimStart());
    return out;
};

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
        return json({ error: 'Payload too large' }, 413);
    }

    let body: Record<string, unknown>;
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return json({ error: 'Invalid JSON object' }, 400);
        }
        body = parsed as Record<string, unknown>;
    } catch {
        return json({ error: 'Invalid JSON' }, 400);
    }

    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    if (!message) return json({ error: 'Message required' }, 400);

    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
        return json({ error: 'Feedback sink not configured' }, 503);
    }

    const category =
        typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
            ? body.category
            : 'general';
    const rating =
        typeof body.rating === 'number' &&
        Number.isFinite(body.rating) &&
        body.rating >= 1 &&
        body.rating <= 5
            ? Math.round(body.rating)
            : 0;
    const contact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 200) : '';
    const diag =
        body.diagnostics && typeof body.diagnostics === 'object' && !Array.isArray(body.diagnostics)
            ? (body.diagnostics as Record<string, unknown>)
            : null;

    const stars = rating > 0 ? `${'⭐'.repeat(rating)} (${rating}/5)` : '—';
    const header = [
        `🟣 <b>Zenith Feedback</b> · <code>${escapeHtml(category)}</code>`,
        `<b>Оценка:</b> ${stars}`,
        contact ? `<b>Контакт:</b> ${escapeHtml(contact)}` : '',
    ]
        .filter(Boolean)
        .join('\n');

    const modules =
        diag && Array.isArray(diag.activeModules)
            ? diag.activeModules
                  .filter((m): m is string => typeof m === 'string')
                  .slice(0, 32)
                  .map((m) => m.slice(0, 40))
                  .join(', ')
            : '—';
    const footer = diag
        ? `\n\n<i>Zenith ${escapeHtml(String(diag.zenithVersion ?? '?').slice(0, 32))} · Obsidian ${escapeHtml(String(diag.obsidianVersion ?? '?').slice(0, 32))} · ${escapeHtml(String(diag.platform ?? '?').slice(0, 16))} · ${escapeHtml(String(diag.locale ?? '?').slice(0, 16))} · модули: ${escapeHtml(modules || '—')}</i>`
        : '';

    const parts = buildTelegramMessages(`${header}\n\n`, message, footer);

    const threadId = env.TELEGRAM_THREAD_ID ? Number(env.TELEGRAM_THREAD_ID) : undefined;
    for (const text of parts) {
        const tgRes = await fetch(
            `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chat_id: env.TELEGRAM_CHAT_ID,
                    ...(Number.isInteger(threadId) ? { message_thread_id: threadId } : {}),
                    text,
                    parse_mode: 'HTML',
                    link_preview_options: { is_disabled: true },
                }),
            }
        );
        if (!tgRes.ok) return json({ error: 'Upstream delivery failed' }, 502);
    }

    return json({ ok: true }, 200);
};
```

# Эндпоинт отзывов (`saifun.space/api/feedback`)

[← Документация](../../README.ru.md) · [English](../en/feedback-api.md) · **Русский**

Когда пользователь нажимает «Отправить отзыв» в окне обратной связи Zenith, плагин отправляет `POST`-запрос через `requestUrl` Obsidian на адрес:

```text
POST https://saifun.space/api/feedback
Content-Type: application/json
Accept: application/json
```

Если сервер недоступен или вернул код вне `2xx`, Zenith сохраняет введённый текст и предлагает в один клик открыть предзаполненный GitHub Issue или скопировать готовый Markdown.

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

---

## Готовый обработчик для `saifun.space` (Next.js App Router / Cloudflare Worker)

Файл `app/api/feedback/route.ts` для сайта на Next.js (пересылает отзывы в приватный чат/канал Telegram и/или сохраняет в БД):

```ts
import { NextResponse } from 'next/server';

const VALID_CATEGORIES = new Set(['general', 'praise', 'idea', 'bug']);

export async function POST(req: Request) {
    let body: Record<string, unknown>;
    try {
        body = (await req.json()) as Record<string, unknown>;
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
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
        typeof body.rating === 'number' && body.rating >= 1 && body.rating <= 5
            ? Math.round(body.rating)
            : 0;
    const contact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 200) : '';
    const diag =
        body.diagnostics && typeof body.diagnostics === 'object'
            ? (body.diagnostics as Record<string, unknown>)
            : null;

    const stars = rating > 0 ? `${'⭐'.repeat(rating)} (${rating}/5)` : '—';
    const lines = [
        `🟣 Zenith Feedback [${category}]`,
        `Оценка: ${stars}`,
        contact ? `Контакт: ${contact}` : '',
        '',
        message,
        diag
            ? `\nZenith ${String(diag.zenithVersion ?? '?')} · Obsidian ${String(diag.obsidianVersion ?? '?')} · ${String(diag.platform ?? '?')} · ${String(diag.locale ?? '?')} · модули: ${Array.isArray(diag.activeModules) ? diag.activeModules.join(', ') : '—'}`
            : '',
    ].filter(Boolean);

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (botToken && chatId) {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: chatId,
                text: lines.join('\n'),
            }),
        });
    }

    return NextResponse.json({ ok: true }, { status: 200 });
}
```

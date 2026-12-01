# Feedback Endpoint (`saifun.space/api/feedback`)

[← Documentation](../../README.md) · **English** · [Русский](../ru/feedback-api.md)

When a user submits the feedback dialog inside Zenith, the plugin sends an HTTP `POST` request via Obsidian's `requestUrl` to:

```text
POST https://saifun.space/api/feedback
Content-Type: application/json
Accept: application/json
```

If the endpoint is unreachable or returns a non-`2xx` status, Zenith preserves the user's message and offers one-click fallbacks to open a pre-filled GitHub Issue or copy the formatted Markdown.

---

## JSON Payload Schema

```json
{
  "schemaVersion": 1,
  "sentAt": "2026-12-01T09:30:00.000Z",
  "rating": 5,
  "category": "idea",
  "message": "Would love a compact weekly review widget!",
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

### Fields

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `schemaVersion` | `1` | Yes | Always `1` |
| `sentAt` | `string` | Yes | ISO-8601 UTC timestamp |
| `rating` | `number` | Yes | Integer `0..5` (`0` = skipped) |
| `category` | `'general' \| 'praise' \| 'idea' \| 'bug'` | Yes | Topic selected by the user |
| `message` | `string` | Yes | Non-empty trimmed text, max `4000` chars |
| `contact` | `string` | No | Optional reply handle/email, max `200` chars |
| `diagnostics` | `object` | No | Included only when the user leaves the checkbox checked |

---

## Reference Handler (Next.js App Router / Cloudflare Worker)

Drop this into `app/api/feedback/route.ts` on `saifun.space` (for example forwarding into a private Telegram chat and/or your database):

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
        `🟣 *Zenith Feedback* — \`${category}\``,
        `*Rating:* ${stars}`,
        contact ? `*Contact:* ${contact}` : '',
        '',
        message,
        diag
            ? `\n_Zenith ${String(diag.zenithVersion ?? '?')} · Obsidian ${String(diag.obsidianVersion ?? '?')} · ${String(diag.platform ?? '?')} · ${String(diag.locale ?? '?')}_`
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

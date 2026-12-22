# Help assistant

Every staff page has a **Help** button (a message icon) at the bottom right. It opens a chat where staff ask how anything in the CRM works, where to find it or how to do it. Built at the owner's request (2026-12-22). The legacy CRM had nothing like it.

## Who sees it

Every staff member, on every `/admin` page after sign-in. Customers never see it, and the API refuses them (403). It adds no permission: a guide that needs one says so, and the answer tells a person without it who can help.

## Where answers come from

The guides in `backend/resources/help/*.md`, about 110 short how-tos.

- **Without a Claude key** the best matching guide is the answer, found by its words, with up to three related guides to press. It doesn't follow a conversation. Someone whose language is Spanish gets the Spanish guides, and can ask in Spanish or English.
- **With a Claude key** (**Settings → Add-ons and connections → Help assistant (Claude)**, administrators) Claude answers the question as asked, in the language it was asked in, from the same guides (the Spanish ones for someone whose screens are in Spanish, so the button names match). Follow-ups work. The answer shows as it is written.
- If Claude refuses the key, has no credit left, can't be reached or declines, or a daily limit is reached, the best guide is the answer, with one line saying why. Administrators are told to check the key and the credit.

Daily limits on answers from Claude: 60 per person and 400 for everyone (`ANTHROPIC_DAILY_PER_PERSON`, `ANTHROPIC_DAILY_TOTAL` on the server). Everyone can ask up to 12 questions a minute.

**Best answers** uses Claude Opus 5.6 and **Lowest cost** uses Claude Haiku 5.5. Anthropic bills the company's own Claude account per question. The guides are about 11,000 tokens and are cached for five minutes, so the first question after a pause costs the most.

## What is sent and kept

To Claude: the question, up to eight earlier questions and answers from the same chat, the guides, which permissions the account has and the page's address without record numbers. Never the person's name or email, and never a record: the assistant can't read or change anything in the CRM. A person can still type such details into a question, so the chat asks them not to.

The CRM keeps no questions or answers. The chat stays in that browser tab until it closes or **Start a new chat** is pressed. Anthropic keeps requests to Claude Opus 5.6 for 30 days.

Answers show as plain text with bold, lists and links to `/admin` pages. Any other link or HTML in an answer is shown as text.

## Writing guides

One guide per task, under a `## ` heading worded as the task:

```md
## Add a lead
Page: /admin/leads/new
Needs: customers.manage
Also: new inquiry prospect create
1. Open **Leads** and press **New lead**.
```

`Page` is where it happens, `Needs` is a permission key or `admin`, and `Also` holds other words people use. All three are optional. Use the exact button names from the screen, in bold. **When a screen or button changes, change its guide in the same pull request.** 

Every guide has a Spanish twin in `backend/resources/help/es/`: same file, same place in it, same `Page` and `Needs`, with button names as they read on the Spanish screens. `Also` holds Spanish words, without needing the accents people skip. Change both together.

`HelpAssistantTest` fails when a guide's page or permission doesn't exist, when a page in the menu or on Settings has no guide, or when a Spanish guide is missing or names a button differently from the Spanish screens.

## API

| Route | Access |
| --- | --- |
| `GET /api/v1/help?page=` | staff; whether Claude answers, and up to four suggested questions for that page and account |
| `POST /api/v1/help/ask` (`messages`, `page`) | staff, 12 a minute; lines of JSON: `text` parts, then `done` with related guides, or `error` |

The browser reaches them through the frontend's `/help-chat`, which keeps the sign-in token on the server and waits up to 28 seconds. If the hosting holds an answer back instead of streaming it, it shows all at once.

Tests: `backend/tests/Feature/HelpAssistantTest.php` (a stand-in for Claude, no real requests) and `e2e/tests/help-chat.spec.ts`.

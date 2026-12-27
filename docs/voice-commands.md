# Voice commands

Every staff page has a microphone button at the bottom right, above **Help** (or **Alt + V**). Staff say what they want in English or Spanish, the CRM does it and answers out loud in the same language. Built at the owner's request (2026-12-27). The legacy CRM had nothing like it.

It is free: no key, no account and no paid service. A company that wants more can add a Claude key, see [With a Claude key](#with-a-claude-key). Customers don't see it, and it adds no permission. It only opens pages, fills in forms and presses buttons the person already has, so the API's rules stay the real check.

## What it does

| Said | Done |
| --- | --- |
| "Open the calendar", "abre las facturas" | Opens the page |
| "Show me unpaid invoices", "muéstrame las tareas atrasadas" | Opens the list with that filter |
| "How many tasks are overdue?", "¿cuántas facturas vencidas hay?" | Opens that list and says the number |
| "New lead John Smith, phone 305 555 0100, city Miami" | Opens the form and fills it in |
| "New invoice for Morgan, title roof repair, item 1 shingles quantity 20 price 45, item 2 nails price 12" | The same with every line of the invoice. A line that isn't there yet is added |
| "New task for this customer: call him back tomorrow" | The record for the customer, lead or project on the screen |
| "Add a note…", "add a reminder call him tomorrow at 3 pm" | Opens that tab of the record and fills it in |
| "Change the phone to 305 555 0178", "mark the first one as won" | Opens the edit form, or changes the status in the list |
| "What is their phone number?" | Reads it from the record on the screen |
| "Set the due date to next Friday", "pon la prioridad alta" | Fills in one or more boxes of the form on the screen |
| "Save it", "guárdalo" | Saves the form |
| "Find Martinez", "open the first one" | Searches customers, leads and projects, and opens a result |
| "Click new task", "scroll down", "go back", "dark mode" | Does that |
| "Undo that", "deshaz eso" | Puts back what the last sentence did (not what was saved) |
| "Delete this lead" | Asks first, see below |
| "Say that again", "be quiet", "talk to me" | Repeats the answer, or turns the spoken answers off and on |
| "How do I…?" | Asks the [Help chat](help-assistant.md) |

**Deleting:** voice opens the CRM's own question. After "yes, delete it" it types `DELETE` and points at the red button, and the person presses it. It never types a password. Small things without such a question (a reminder, a line of a list) are deleted after "yes, delete it".

**Never by voice:** sending, paying, refunding, approving, publishing, signing, converting, merging and signing out. The button is pointed out and the person presses it. Something the account can't open is said as such. A form that would also send, pay or publish isn't saved by voice either.

## How it works

Everything is in `frontend/src/components/voice/` and runs in the browser. It loads on the first use of the button.

1. **Ears** (`ears.ts`): the browser's own speech recognition. On a computer with Chrome or Edge the same sound goes to an English and a Spanish recogniser at once, and the one whose words make a command wins, so nobody chooses a language. A loudness meter notices the end of a sentence, which is much faster than waiting for the browser. On phones and in Safari one language is heard at a time, starting with the person's own; the button in the bar sets English or Spanish.
2. **Words** (`words.ts`, `understand.ts`, `mend.ts`): fixed rules turn words into one command. No AI, so the same words always do the same thing, in under a millisecond. `mend.ts` first repairs how people really talk, see below.
3. **Hands** (`hands.ts`, `act.ts`): find boxes by their label and buttons by their text, and use them as a person would. New forms work without extra code when their labels are clear.

4. **Mouth** (`mouth.ts`): the browser's own speaking voice, so it is free too and nothing extra is loaded. See below.

### Answers out loud

Every answer in the bar is also spoken, in the language of the sentence: what was opened, filled in or saved, what is still missing, the choices when there are several, and the first sentences of a Help chat answer. Phone numbers are read digit by digit. A sentence like "Say save it when it is right" is said once a minute at most.

- **Turning it off:** the loudspeaker in the bar, or "be quiet" / "cállate". "Talk to me" / "háblame" turns it on again. The choice is kept in the browser (`voice:quiet`).
- **Cutting in:** start to speak and it is silent at once. "Stop" right after cutting in only silences it. Otherwise "stop" turns the microphone off.
- **Its own voice:** the microphone hears the answer too. `withoutEcho` takes those words out of what was heard, so it never obeys itself. Where only one recogniser can run (phones and Safari) it doesn't listen while it speaks.
- The voice is the best one installed on the computer for that language. Without a voice the answers are only written.

### Mistakes it repairs

| Said | Understood |
| --- | --- |
| "Um, open, open the, uh, customers" | open customers |
| "Phone 305 555 0147, no wait, 0148", "las facturas, no perdón, los clientes" | the last thing said counts |
| "Open customers… never mind" | nothing, and a page that already opened goes back |
| "No, I said projects" | undoes the last command and opens projects |
| "Open the…" (pause) "customers" | the two halves belong together, for 9 seconds |
| "New lead Ana Torres, city Tampa, and save it" | one command after the other; it stops at the first that fails |
| "Open costumers", "open the in boys" | words that sound like a page or record of this CRM |
| "Could you please show me the invoices", "abre los invoices" | polite, long and mixed sentences |

When nothing fits, the bar offers up to three close commands ("Did you mean…?"). Ordinary talk in the room gives no offer. A window or page someone wrote in is never closed by a command to go elsewhere: the bar asks to save or close it first.

## With a Claude key

Optional. The key is the one on **Settings → Add-ons and connections → AI assistant (Claude)**, shared with the [Help assistant](help-assistant.md). Without it nothing changes.

Clear commands still follow the rules above: free, at once, and nothing is sent. Only a sentence the rules aren't sure about goes to Claude, which takes a second or two longer. It answers with steps from a fixed list (`app/Support/Voice/VoiceBrain.php`), checked on the server and again in `brain.ts`, and the same hands carry them out. So it can't send, pay or approve either. When it can't tell what was meant it asks one short question. When it can't be reached, the rules manage alone.

Sent to Claude: the words that were heard, the names of the pages, boxes and buttons this person has on the screen, the day and what the last command did (which can name the record it opened). Not sent: sound, rows of lists, or who is speaking. The CRM keeps none of it. Anthropic keeps requests to Claude Opus 5.6 for 30 days.

Limits: 30 a minute and 200 a day per person, 1,000 a day for everyone (`ANTHROPIC_VOICE_DAILY_PER_PERSON`, `ANTHROPIC_VOICE_DAILY_TOTAL`). After that the rules manage alone.

| Route | Access |
| --- | --- |
| `GET /api/v1/voice` | staff; whether there is a key |
| `POST /api/v1/voice/think` | staff; the steps, or null |

The browser reaches them through the frontend's `/voice-think`, which keeps the sign-in token on the server.

## Adding pages and words

`catalog.ts` lists what people call each page, the filters in each list's address and the new-record forms. **Add a new page, list filter or create form there.** Pages come from the menu (`shell/nav.ts`), so a page this person can't open can't be opened by voice.

`text.ts` holds what the bar says. It answers in the language that was spoken, which can differ from the language of the screens, so it has both languages side by side and the Spanish check skips it.

## Privacy

The CRM records and stores no sound or words. The answers are spoken by the computer itself. Chrome sends the sound to Google and Edge to Microsoft to turn it into words, and Safari uses Apple's. The bar says so under **What can I say?**. The microphone is only on while the bar is open. It turns off after a minute without a command, when the tab is hidden and during a [browser phone](phone.md) call.

## Limits

- Firefox has no speech recognition: the bar offers a box to type the command.
- The microphone must be allowed for the site, and the internet must work.
- Very short words said alone ("save") are sometimes missed. "Save it" works.

Tests: `e2e/tests/voice.spec.ts` (stand-ins for the browser's recogniser and voice) and `backend/tests/Feature/VoiceAiTest.php` (a stand-in for Claude, no real requests).

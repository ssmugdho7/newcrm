# Voice commands

Every staff page has a microphone button at the bottom right, above **Help** (or **Alt + V**). Staff talk with the CRM in English or Spanish: it does what they say, answers questions about the business with numbers, and speaks its answers in the same language. Built at the owner's request (2026-12-27, the talking ball and the spoken numbers 2026-12-28). The legacy CRM had nothing like it.

It is free: no key, no account and no paid service. A company that wants more can add a Claude key, see [With a Claude key](#with-a-claude-key). Customers don't see it, and it adds no permission. It only opens pages, fills in forms and presses buttons the person already has, so the API's rules stay the real check.

## What it does

| Said | Done |
| --- | --- |
| "Open the calendar", "abre las facturas" | Opens the page |
| "Show me unpaid invoices", "muéstrame las tareas atrasadas" | Opens the list with that filter |
| "How is my day?", "who owes me money?", "how much came in this month?", "¿cuántas facturas vencidas hay?" | Says the answer and shows the records behind it on a card. "See all" or "the first one" opens them. See [Questions about the business](#questions-about-the-business) |
| "And last month?", "what about expenses?" | The same question again, for another time or subject |
| "How many draft estimates are there?" | Opens that list and says the number |
| "New lead John Smith, phone 305 555 0100, city Miami" | Opens the form and fills it in |
| "New invoice for Morgan, title roof repair, item 1 shingles quantity 20 price 45, item 2 nails price 12" | The same with every line of the invoice. A line that isn't there yet is added |
| "New task for this customer: call him back tomorrow" | The record for the customer, lead or project on the screen |
| "Click on Maria Lopez", "the arrow next to Maria Lopez" | Opens the card or row of that name, also when the name was heard a little wrong; asks when two people share it |
| "Click on the status dropdown", "open the account manager dropdown" | Shows the choices, also of filters that are folded away, and applies the one you say |
| "Call Maria Lopez" | The number to tap: a customer, contact, lead, vendor or a colleague with a direct line. Without a number, their card opens when it is on the page |
| "Add a note…", "add a reminder call him tomorrow at 3 pm" | Opens that tab of the record and fills it in |
| "Change the phone to 305 555 0178", "mark the first one as won" | Opens the edit form, or changes the status in the list |
| "What is their phone number?" | Reads it from the record on the screen |
| "Set the due date to next Friday", "pon la prioridad alta" | Fills in one or more boxes of the form on the screen |
| "10 12 2001", "October 12, 2001", "in 2 weeks", "el 15", with the cursor in a date | Fills in that date. Numbers are month, day, year; the answer names the month. "2028" right after it changes only the year |
| "From October 1 to October 31", above a list or a report | Fills in the period and shows it |
| "New expense category Fuel", "new alarm", "new training book Safety", "nueva solicitud de vacaciones" | Goes to that page and fills in its form: about 30 more things that are made on a page of their own |
| "Rename Fuel to Gas", "edit Fuel", "delete Fuel" | Finds it in the list, on a card, in a folder or in the calendar, by its name. Asks which one when there are several |
| "Delete the last word", "replace long with short", "add bring a ladder to the notes", "new line" | Corrects what is written in a box |
| "Clear the phone", "clear everything", "borra el teléfono" | Empties a box or the whole form. "Undo that" puts it back |
| "Save it", "guárdalo" | Saves the form |
| "Find Martinez", "open the first one" | Searches customers, leads and projects, and opens a result |
| "Click new task", "scroll down", "go back", "dark mode" | Does that |
| "Undo that", "deshaz eso" | Puts back what the last sentence did (not what was saved) |
| "Delete this lead" | Asks first, see below |
| "Say that again", "be quiet", "talk to me" | Repeats the answer, or turns the spoken answers off and on |
| "Faster", "slower", "louder", "not so loud" | Changes how it speaks |
| "Take a break", "stop", "goodbye" | Pauses the microphone, ends what it is doing, or closes the voice |
| "How are you?", "what time is it?", "tell me a joke" | Small talk, answered without any AI |
| "How do I…?" | Asks the [Help chat](help-assistant.md), and says its first sentences |

**Deleting:** voice opens the CRM's own question. After "yes, delete it" it types `DELETE` and points at the red button, and the person presses it. It never types a password. Small things without such a question (a reminder, a line of a list) are deleted after "yes, delete it".

**Never by voice:** sending, paying, refunding, approving, publishing, signing, converting, merging and signing out. The button is pointed out and the person presses it. Something the account can't open is said as such. A form that would also send, pay or publish isn't saved by voice either.

## How it works

Everything is in `frontend/src/components/voice/` and runs in the browser. It loads on the first use of the button.

1. **Ears** (`ears.ts`): the browser's own speech recognition. On a computer with Chrome or Edge the same sound goes to an English and a Spanish recogniser at once, and the one whose words make a command wins, so nobody chooses a language. A loudness meter notices the end of a sentence, which is much faster than waiting for the browser. On phones and in Safari one language is heard at a time, starting with the person's own; the settings of the voice set English or Spanish.
2. **Words** (`words.ts`, `understand.ts`, `exact.ts`, `mend.ts`): fixed rules turn words into one command. No AI, so the same words always do the same thing, in under a millisecond. `mend.ts` first repairs how people really talk, see below.
3. **Hands** (`hands.ts`, `act.ts`): find boxes by their label and buttons by their text, and use them as a person would. New forms work without extra code when their labels are clear.
4. **Mouth** (`mouth.ts`): the browser's own speaking voice, so it is free too and nothing extra is loaded. See below.
5. **Conversation** (`conversation.ts`): ties these together: whose turn it is, what "the first one", "yes" and "and last month?" mean now, what can be undone, and when the microphone goes to sleep. It has no markup.

### What people see

`voice-bar.tsx`, `stage.tsx` and `stage.module.css` draw it, `light.ts` moves it (WebGL, about 6 kB of our own code).

- **The ball** follows the voice: it swells with the person's voice, moves with every word of the answer, swirls while the CRM works and flashes green after saving. A soft glow runs along the edge of the page. With "reduce motion" on it stands still, and without WebGL it is a plain ball.
- **The words**: what was heard, then the answer. The words light up as they are spoken.
- **The card**: the records behind an answer, or the choices when several fit. Rows can be tapped or named.
- Over a form or an open window it becomes a small bar, so nothing on the form is covered. It moves into the open window itself (`host.ts`), because everything outside of a modal window can't be pressed.
- Pressing the ball does the one thing that makes sense: silence it, end what it is doing, pause, or go on.

### Answers out loud

Every answer is also spoken, in the language of the sentence: what was opened, filled in or saved, what is still missing, the choices when there are several, numbers, and the first sentences of a Help chat answer. Phone numbers are read digit by digit. A sentence like "Say save it when it is right" is said once a minute at most.

- **Speed, volume, voice and language** are under the button that shows the speed (`settings.tsx`), and by voice: "faster", "louder". They are kept in the browser (`voice:speed`, `voice:volume`, `voice:voice:en`, `voice:language`).
- **Turning it off:** the switch in the same place, or "be quiet" / "cállate". "Talk to me" / "háblame" turns it on again (`voice:quiet`).
- **Taking turns:** it waits until the person has finished (half a second of quiet, a little longer while a form is filled in), then it speaks to the end, and then it listens again. While it speaks the ears are closed, so it never hears or obeys itself. In Chrome and Edge on a computer the recognisers run on with a silent track (`Ears.hold`), so not even the first word of a quick answer is lost. Elsewhere listening starts again after the answer. After its last word the ears wait for the loudspeaker: the meter learns how late it sounds, for example over Bluetooth.
- **Cutting in:** press the ball, or Escape, and it is silent and listens. While it works, "stop" ends that. Otherwise "stop" closes the voice.
- **A loud room:** where it is never quiet, only the words tell when a sentence is over. That takes about a second longer.
- **The voice** is the best one on the computer for that language, the most natural first. A better one can be added for free: on a Mac under System Settings → Accessibility → Spoken Content (for example "Ava (Premium)"), and Edge has natural voices built in. Without a voice the answers are only written.

### Questions about the business

`answers.ts` recognises the question and words the answer, `GET /api/v1/voice/answers` counts (`app/Support/Voice/VoiceAnswers.php`). It answers about: my day, how business is going, money that came in, money owed, overdue invoices, sales, expenses, what is left over, the best customers, leads, customers, appointments, tasks, estimates, projects and support tickets, for today, this week, last month, a month by name and so on. "How much does Morgan owe me?" is about one customer, whose name is looked up the way it sounds. When several fit it asks which one, and two with the very same name are told apart by the end of their phone number.

- Every number needs the permission of its page, and "my day" leaves out what the person may not see. It says so when an account can't see something.
- "This month" is compared with the same days of the month before.
- Money is counted as on the reports, in the time zone of the company.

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

When nothing fits, it offers up to three close commands ("Did you mean…?"). When people talk to each other in the room it says once that it waits, and then keeps still until it hears a command. A window or page someone wrote in is never closed by a command to go elsewhere: the bar asks to save or close it first.

## With a Claude key

Optional. The key is the one on **Settings → Add-ons and connections → AI assistant (Claude)**, shared with the [Help assistant](help-assistant.md). Without it nothing changes.

Clear commands and questions still follow the rules above: free, at once, and nothing is sent. Only a sentence the rules aren't sure about goes to Claude, which takes a second or two longer. It answers with steps from a fixed list (`app/Support/Voice/VoiceBrain.php`), checked on the server and again in `brain.ts`, and the same hands carry them out. So it can't send, pay or approve either. When it can't tell what was meant it asks one short question. When it can't be reached, the rules manage alone.

Sent to Claude: the words that were heard, the names of the pages, boxes and buttons this person has on the screen, the day and what the last command did (which can name the record it opened). Not sent: sound, rows of lists, or who is speaking. The CRM keeps none of it. Anthropic keeps requests to Claude Opus 5.6 for 30 days.

Limits: 30 a minute and 200 a day per person, 1,000 a day for everyone (`ANTHROPIC_VOICE_DAILY_PER_PERSON`, `ANTHROPIC_VOICE_DAILY_TOTAL`). After that the rules manage alone.

| Route | Access |
| --- | --- |
| `GET /api/v1/voice` | staff; whether there is a key |
| `POST /api/v1/voice/think` | staff; the steps, or null |
| `GET /api/v1/voice/answers` | staff; one number and the records behind it, each with the permission of its page (60 a minute) |

The browser reaches them through the frontend's `/voice-think` and `/voice-answers`, which keep the sign-in token on the server.

## Adding pages and words

`catalog.ts` lists what people call each page, the filters in each list's address and the new-record forms. **Add a new page, list filter or create form there.** `inside` holds the tabs people name by themselves, `made` the things with a form on their own page: `press` is what stands on the button that opens it, `row` the list whose last line adds a new one. Pages come from the menu (`shell/nav.ts`), so a page this person can't open can't be opened by voice.

`text.ts` holds what the voice says, `talk.ts` its small talk and `answers.ts` its numbers. It answers in the language that was spoken, which can differ from the language of the screens, so it has both languages side by side and the Spanish check skips it.

## Privacy

The CRM records and stores no sound or words. The answers are spoken by the computer itself, unless somebody picks a voice marked "online": then the browser's maker gets the words to say. Chrome sends the sound to Google and Edge to Microsoft to turn it into words, and Safari uses Apple's. The voice says so under **What can I say?**. The microphone is only on while the voice is open and not paused. It turns off after a minute without a command (three with a form open), when the tab is hidden and during a [browser phone](phone.md) call.

## Limits

- Firefox has no speech recognition: there is a box to type the command, and the answer is spoken.
- What is said while it speaks isn't heard. Press the ball first.
- The microphone must be allowed for the site, and the internet must work.
- Very short words said alone ("save") are sometimes missed. "Save it" works.

Tests: `e2e/tests/voice.spec.ts` (stand-ins for the browser's recogniser, microphone and voice), `backend/tests/Feature/VoiceAnswersTest.php` (the numbers and who may hear them) and `backend/tests/Feature/VoiceAiTest.php` (a stand-in for Claude, no real requests).

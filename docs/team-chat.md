# Team chat

Team chat replaces the staff side of the legacy CRM's `prchat` module. Staff message each other one to one or in named groups under **Workspace → Team chat** (`/admin/chat`). The message icon in the top bar shows how many messages are waiting.

## Access

| Who | Can |
| --- | --- |
| Any active staff member or administrator | Message any other active staff member, start a group, and read and search the conversations they are in |
| Whoever started a group, and administrators who are in it | Rename it, change who is in it, delete it |
| Administrators who are not in a conversation | Nothing: they can't see that it exists |
| Customer contacts | No access |

The API enforces this. A conversation, message or file belonging to a conversation someone isn't in answers 404. Every route is under `/api/v1/chat`:

| Route | What it does |
| --- | --- |
| `GET rooms` (`?q=` also returns up to 30 matching messages) | My conversations with unread counts, and the people I can message |
| `POST rooms` | `user_id` opens the one conversation two people share; `name` with `member_ids` starts a group |
| `GET rooms/{id}` (`?before=` a message id) | 40 messages at a time, newest first to load |
| `PATCH`/`DELETE rooms/{id}`, `POST rooms/{id}/leave` | Manage or leave a group |
| `POST rooms/{id}/messages`, `POST rooms/{id}/read` | Send; mark as read |
| `PATCH`/`DELETE messages/{id}` | Change or remove my own message |
| `POST messages/{id}/reaction`, `GET messages/{id}/file` | React; open its file |

## Validation and side effects

- A message is up to 10,000 characters, with or without one file: PDF, pictures (including GIF), Word, Excel, CSV or text, up to 10 MB. A picture can be pasted into the message box.
- Files are stored privately under `storage/app/private/chat-files` and are streamed only to members. A picture opens in the page only if its contents really are a picture; everything else downloads.
- People can change or remove only their own messages. Removing one asks for a typed DELETE and deletes its text and file for everyone; a line saying it was removed stays. Deleting a group also asks for a typed DELETE and removes its messages and files.
- Someone added to a group later can read its earlier messages, which don't count as unread for them. Someone who leaves, or is taken out, loses access straight away.
- When nobody else in a conversation can sign in any more, it is read-only.
- Sending is limited to 60 messages a minute per person.

## How new messages arrive

There is no Pusher account to set up. An open conversation checks for new messages every 5 seconds, the conversation list every 20 seconds, and the top bar count every minute, all only while the browser tab is visible. Messages don't send email or add a notice under the bell.

## Import

`crm:import-legacy --only=chat` reads `tblchatgroups`, `tblchatgroupmembers`, `tblchatmessages` and `tblchatgroupmessages`.

- Chat files live in the module, not in `uploads`. Before the import, copy the contents of the legacy `modules/prchat/uploads` folder to a `prchat` folder inside the uploads copy. A file that isn't there is listed in the report, and its message keeps the file's name.
- Times, reactions, edits and "read" marks of direct messages are kept. Group history starts as read, because the legacy CRM kept no read marks for groups.
- Running it again only adds messages that are new in the legacy CRM. It never rewrites messages, group names or members here.
- Messages with no recipient or with a staff member who wasn't imported are skipped and listed.

Rehearsal on the 2026-12-05 copy: 1,308 of 1,316 direct messages (8 had no recipient) in 14 conversations, 136 of 136 group messages in 15 groups. Five files were not in the copy used.

## Not carried over

- **Chat with customers** (38 messages with a handful of contacts) is not built or imported. Customers write through support tickets.
- Voice notes and calls, SMS from chat, message forwarding, pinned and muted conversations, group pictures, AI rewriting, and turning a message into a task or ticket.
- The link from a group to a project or invoice (3 groups had one).

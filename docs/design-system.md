# Design system: "Calm command"

The staff workspace and customer portal share one design system. It is light-first with a full dark mode, uses one brand accent, and keeps motion short and purposeful.

## Tokens

All colours, radii, shadows and motion timings are CSS variables at the top of `frontend/src/app/globals.css`. Use a token rather than a hex value in any new style.

| Token group | Examples | Notes |
| --- | --- | --- |
| Surfaces and text | `--page`, `--paper`, `--surface-2`, `--surface-3`, `--ink`, `--muted`, `--subtle`, `--line`, `--line-strong` | Derived from the Appearance settings in light mode. Dark mode has its own values. |
| Brand | `--accent`, `--accent-dark`, `--accent-soft`, `--accent-line`, `--accent-ink` | `--accent` is the Appearance primary colour, lightened in dark mode. |
| Smart Choice gradients | `--sc-green-deep`, `--sc-green-dark`, `--sc-green`, `--sc-blue`, `--sc-orange` | Fixed colours from the logo and the old CRM, for decorative gradients (sign-in, overview banner, brand mark). They don't follow the Appearance primary colour. |
| Status | `--blue-bg` / `--blue-ink`, `--violet-*`, `--gold-*`, `--green-*`, `--red-*`, `--danger` | Mixed with the surface, so they work in both themes. |
| Depth | `--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--radius`, `--radius-sm` | One shadow per layer: resting, hovered, floating. |
| Motion | `--ease`, `--ease-spring`, `--dur-1` (140 ms), `--dur-2` (240 ms), `--dur-3` (420 ms) | Use these for every transition and animation. |

Appearance settings only set the `--brand-*` inputs (`src/lib/appearance.ts`). Wrap a preview in `.theme-scope` to re-derive the tokens from different brand inputs.

## Themes

`data-theme` on `<html>` is `light`, `dark`, or absent to follow the device. The choice is stored in the `crm_theme` cookie and applied by the root layout, so pages never flash. `ThemeToggle` in `src/components/shell/` cycles the three options.

## Shell

- Staff: `WorkspaceFrame` renders the collapsible sidebar (remembered in the `crm_sidebar_collapsed` cookie), the mobile drawer, the sticky top bar and the command menu. Navigation and its visibility rules live in `src/components/shell/nav.ts`: everyday links first, then parents that open (My work, Communication, Sales, Purchasing, Finance, Team, Files and guides), then **Settings**, pinned so it stays in view. The parent holding the current page starts open, and a parent with only one link the person can open is shown as that link.
- Settings: `/admin/settings` lists every settings page the person can open, with a search box. Add a new settings page to `settings` in `nav.ts` (name, description and the other words people might search for). It then also appears in the command menu, and the top bar links back to Settings.
- Command menu: Ctrl or Cmd + K, or the search buttons. It lists pages the user can see, quick create actions and list searches. Add entries in `command-menu.tsx`; never add a page the current role cannot open.
- Customer portal: `src/app/portal/layout.tsx` renders the header tabs and the phone bottom tab bar. Portal pages render only their content.

## Motion

- `template.tsx` in the staff workspace and portal wraps each page in `.page-enter`, so top-level blocks rise in with a short stagger on navigation.
- Hover lifts cards by 2 to 3 px; buttons press down by 1 px. Dialogs pop in. Status pills animate their colour.
- `prefers-reduced-motion: reduce` turns all movement off while keeping every state change.

## Shared patterns

- `CountUp` (`src/components/count-up.tsx`) animates a number once. The real value renders first, so it is correct without JavaScript and for screen readers.
- The leads board (`src/components/lead-board.tsx`, `/admin/leads?view=board`) loads each status column through the same `/leads` API as the list, so visibility rules are identical. Cards move by drag and drop or the "Move to" menu, and both call the existing `updateLeadStatus` server action.
- `FileField` (`src/components/file-field.tsx`) is every "attach a file" field: click or drop, a thumbnail and size for each file, and a × to take it off. It checks type, size and count before sending, and keeps the real `<input type="file" name="…">`, so forms and tests work as usual. Pass `keep` while the last save didn't go through (React empties a form after every action). Never put a bare file input on a screen. `SavedPicture` in the same file shows a picture that is already saved, with a × that removes it on save.
- `PeoplePicker` (`src/components/people-picker.tsx`) chooses any number of people or vendors: chosen names on top with a ×, a search box from 9 names, and plain checkboxes sharing one `name`. Use it for every "assign to", and store the choice in its own table. On the API, `App\Support\Assignees` has the validation rules and `App\Support\HasAssignees` saves them.
- `.segmented` is the view switcher, `.picker-list` is a list of choices to click, and `.back-link` adds the back arrow itself.

## Rules for new screens

1. Build from the shared classes (`panel`, `page-heading`, `button`, `field`, `pill`, `notice`, `empty-state`, `DataTable`) before writing a CSS module.
2. Use tokens only. Check the screen in light and dark mode and at 390 px wide.
3. Every interactive element needs a visible focus style, a label, and a 34 px or larger hit area.
4. Do not add an animation library. CSS transitions and keyframes cover the motion in this system.

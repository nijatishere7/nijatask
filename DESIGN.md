---
name: Nijatask
description: Mentor–mentee task, submission and progress tracker in indigo and amber.
colors:
  ground: "#f6f7fb"
  surface: "#ffffff"
  surface-2: "#eef0f7"
  raised: "#ffffff"
  line: "#d9dcea"
  line-strong: "#b7bcd3"
  ink: "#161a2e"
  muted: "#52587a"
  primary: "#4338ca"
  primary-hover: "#3730a3"
  primary-ink: "#4338ca"
  primary-soft: "#e7e8fb"
  on-primary: "#ffffff"
  accent: "#d97706"
  accent-ink: "#92400e"
  accent-soft: "#fdf0d8"
  on-accent: "#2a1705"
  danger: "#b42318"
  danger-ink: "#9a1c12"
  danger-soft: "#fdecea"
  ground-dark: "#0f1120"
  surface-dark: "#161a2c"
  surface-2-dark: "#1d2238"
  raised-dark: "#2a3050"
  line-dark: "#2a3048"
  line-strong-dark: "#3d4566"
  ink-dark: "#e7e9f5"
  muted-dark: "#a3a9c7"
  primary-dark: "#5b54e6"
  primary-hover-dark: "#6761eb"
  primary-ink-dark: "#b1adff"
  primary-soft-dark: "#23234a"
  accent-dark: "#f0a43a"
  accent-ink-dark: "#f5bf72"
  accent-soft-dark: "#3a2a14"
  danger-dark: "#c0392b"
  danger-ink-dark: "#f2918a"
  danger-soft-dark: "#3a1d1a"
typography:
  display:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.55
  title:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  body:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
  caption:
    fontFamily: "system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "1rem"
    fontWeight: 600
    letterSpacing: "0.05em"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "10px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-small:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    padding: "6px 12px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "10px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-2}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    padding: "10px 16px"
  button-icon:
    textColor: "{colors.muted}"
    rounded: "{rounded.lg}"
    padding: "8px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "10px 12px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "20px"
  nav-item:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  nav-item-active:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-ink}"
  segment:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
    rounded: "{rounded.lg}"
    padding: "4px"
  segment-selected:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  status-todo:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  status-in-progress:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  status-submitted:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  status-changes-requested:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  status-done:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
  count-badge:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    height: "16px"
---

# Design System: Nijatask

## Overview

**Creative North Star: "The Mentor's Desk"**

A calm, well-kept desk. Cool off-white ground; white working surfaces on top; indigo for whatever moves work forward; amber only where something is waiting on a person. The interface is used on a phone between sessions and at a laptop in equal measure, so it stays quiet, dense enough to scan a week of tasks at once, and never decorative. The next deadline and the mentor's last word must always be readable at a glance.

Depth comes from tone and hairline borders, not shadow. Colour carries meaning, not mood: indigo means progress or approval, amber means attention, red means overdue or destructive, and nothing else gets a hue. The status of the whole workload is a single sentence-like strip, not a wall of big-number tiles. The dark theme follows the OS and keeps every role identical; only the values change.

Rejected outright: the dark-slate dashboard with neon status pills, rows of stat tiles, glow, glass and gradients.

**Key Characteristics:**
- Cool off-white ground (`ground`) with white panels (`surface`); dark theme via `prefers-color-scheme`, same roles.
- Indigo primary for actions, active nav, progress and approval.
- Amber for attention (in review, changes requested, due soon, pending joins, unread counts); red only for overdue and delete.
- Flat surfaces, 1px hairline borders, 8px controls, 12px panels.
- System sans throughout, tabular numerals for every date and count.
- The logo is the drawn word "Nijatask." in black with a red dot, as vector paths in `client/src/components/Wordmark.tsx`. App icons show it on a white square. The browser tab and icons up to 48px show only "N." (`client/public/favicon.svg`), because the full word cannot be read at 16px.
- Plain English, sentence case; deadlines are "Deadline".

## Colors

A restrained two-accent palette on blue-grey neutrals: indigo leads, amber signals, red is held in reserve. All values live as CSS custom properties (`--c-*`) in `client/src/index.css` and are exposed to Tailwind as `bg-*`, `text-*`, `border-*` utilities; the `-dark` keys in the frontmatter are the same tokens under `prefers-color-scheme: dark`.

Every text pairing (ink, muted, on-primary, primary-ink, accent-ink, on-accent on their backgrounds) was checked at 4.5:1 or better in both themes. One value differs from the first draft: `primary-hover` in dark is `#6761eb` (was `#6d67f0`, 4.33:1 with white text).

### Primary
- **Indigo** (`primary`): primary buttons, progress-bar fills, the group-code chip, approved and in-progress states. Hover step is **Deep Indigo** (`primary-hover`). In dark mode it lifts to a brighter indigo so white text still reads.
- **Indigo Ink** (`primary-ink`): indigo used as text, icons, links and focus rings. Same value as primary in light; a pale periwinkle in dark.
- **Approved Wash** (`primary-soft`): background of the "Approved" status, the active nav item, the approved-feedback box.

### Secondary
- **Amber** (`accent`): solid fill for count badges (pending joins, unread notifications). Text on it is **Burnt Umber** (`on-accent`), never white.
- **Amber Ink** (`accent-ink`): text for attention states: "In review", "Changes requested", due within 48 hours, items awaiting review.
- **Attention Wash** (`accent-soft`): background of the in-review box, the review row awaiting a decision, the pending-joins panel, notice boxes, text selection.

### Tertiary
- **Red** (`danger`): filled destructive buttons (delete, reject in confirm dialogs) only.
- **Red Ink** (`danger-ink`) and **Red Wash** (`danger-soft`): overdue deadline text, the "Late" badge, error boxes and toasts, hover state of delete icons.

### Neutral
- **Ground** (`ground`): page background behind everything.
- **White Sheet** (`surface`): panels, cards, inputs, top bar, dialogs, toasts.
- **Tinted Sheet** (`surface-2`): progress-bar tracks, segmented-control well, neutral chips, hover fills, "To do" status.
- **Raised Segment** (`raised`): the selected segment in a segmented control. White in light; a lighter blue-grey in dark so the selection stays visible on the well.
- **Hairline** (`line`) / **Firm Line** (`line-strong`): panel and divider borders / input and secondary-button borders.
- **Ink** (`ink`) / **Muted** (`muted`): body text / secondary text, hints, metadata, inactive nav.

### Named Rules
**The Three Meanings Rule.** Indigo = progress or approved. Amber = needs a person's attention (in review, changes requested, due soon, pending join). Red = overdue or destructive. No colour is used for decoration, and no fourth status hue is introduced.

**The Red Reserve Rule.** Red appears only when a deadline has passed or an action destroys data. "Changes requested" is amber, not red; it is a normal step, not a failure.

**The Neutral Type Rule.** Task type (Group / Private / Personal) is shown as muted icon + text, never coloured, so it cannot compete with status.

## Typography

**Display Font:** system-ui (with Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif)
**Body Font:** same system stack
**Label/Mono Font:** ui-monospace, used only for group codes

**Character:** One native sans at every level, weight and size doing the hierarchy. It renders Latin text cleanly on every phone and laptop with zero font loading.

### Hierarchy
- **Display** (700, 1.5rem, tracking -0.02em): single page title on the welcome and join pages and the text pages (guide, privacy, terms).
- **Wordmark** (vector logo, not type): 24px high in the top bar, 24-28px on text pages, 48-56px above auth cards. The height includes the space above and below the letters.
- **Headline** (600, 1.125rem): section headings such as "Tasks", "New task", "Group code", "Mentee progress".
- **Title** (600, 1rem): task titles in cards, dialog titles.
- **Body** (400, 0.875rem): almost all running text, notes, feedback, inputs. Notes cap at 70ch.
- **Label** (500, 0.875rem): form labels, nav items, button text (600 on buttons), filter segments.
- **Caption** (500, 0.75rem): type badge, status chip in review rows, notification timestamps, count badges (700).

### Named Rules
**The Tabular Rule.** Every date, time, count and percentage uses `font-variant-numeric: tabular-nums` (`<time>` and `.nums`), so counts and deadlines never jitter as they change.

**The One Family Rule.** No webfonts and no second display face; hierarchy is weight and size only.

## Layout

Single centred column, max width 72rem (`max-w-6xl`), 16px side padding, 24px vertical gap between page sections. Spacing follows a 4px base: 6px icon-text gaps, 8 and 12px inside components, 16-20px panel padding (24-32px on auth cards), 24px between columns.

- **Top bar:** sticky, white, hairline bottom border. Laptop: wordmark, nav, bell, name/role, logout in one row. Phone: row one wordmark + bell + logout, row two the nav.
- **Tasks page:** status strip across the full width; below it a 3-column grid on `lg` (1024px and up): create form 1/3 on the left, filter + task list 2/3 on the right. On phone the order flips: **task list first, create form after it.**
- **Welcome page:** on laptops (1024px and up) two columns, max width 64rem: the logo, headline, one-line subtitle and three features with small icons on the left; the white sign-in card (26rem) on the right, both centred vertically. Below 1024px one centred 28rem column: logo, headline, card, then the features in small muted text. The card holds, in this order: title, one muted line that says what to do or what is happening, Google's own button in black, an "OR" divider, the demo (two secondary buttons side by side), then in 0.75rem the consent line with links to Terms and Privacy (one line on laptops) and a link to the guide.
- **Join page:** logo above a single 28rem panel, centred vertically.
- **Text pages (guide, privacy, terms):** wordmark and a back link above one 42rem panel; 1rem section headings, 0.875rem text capped at 65ch.
- **My group:** stacked panels: group code + pending joins + mentee chips, then the per-mentee progress list (name, bar, percent, "x / y approved").
- Breakpoints: `sm` 640px (top bar to one row, user name shown), `md` 768px (status strip to one row), `lg` 1024px (two-column tasks).

### Named Rules
**The List First Rule.** On phone, what is due comes before any way of creating more work.

## Elevation & Depth

Flat by default. Panels, cards, inputs and the top bar sit on the ground with a 1px hairline border and no shadow; hierarchy comes from the ground-vs-surface tone step and from tinted washes (`primary-soft`, `accent-soft`). Shadows exist only on things that float above the page.

- **Segment lift** (`0 1px 3px rgb(0 0 0 / 0.12)`): the selected segment in a segmented control.
- **Toast** (`0 8px 24px -8px rgb(0 0 0 / 0.25)`): bottom-right toasts.
- **Popover** (`0 16px 40px -12px rgb(0 0 0 / 0.3)`): notifications dropdown.
- **Dialog** (`0 24px 48px -12px rgb(0 0 0 / 0.35)`, backdrop `rgb(0 0 0 / 0.4)`): native `<dialog>` confirm.

### Named Rules
**The Floating-Only Shadow Rule.** A shadow means "this is above the page" (toast, popover, dialog, selected segment). Cards and panels never get one. No glow, no glass, no blur.

## Shapes

Soft, consistent corners: 8px (`lg`) on every control (buttons, inputs, selects, nav items, status chips, notice boxes), 12px (`xl`) on every container (panels, task cards, dialogs, toasts, popover), 6px (`md`) for selected segments and small review-row chips, 4px (`sm`) for the inline late badge, full pill for count badges, progress bars, notification dots and removable mentee chips. Borders are 1px; `line` on containers and dividers, `line-strong` on inputs and secondary buttons. Status chips carry a 1px border tinted from their own role colour.

## Components

### Buttons
- **Primary:** indigo fill, white text, 600 weight, 10px x 16px (small: 6px x 12px), 8px radius. Optional leading 14-16px icon with 6px gap.
- **Hover / Focus:** hover darkens to `primary-hover`; focus is a 2px `primary-ink` outline, 2px offset (global `:focus-visible`). Disabled: 50% opacity, not-allowed cursor.
- **Secondary:** white fill, `line-strong` border, ink text; hover fills `surface-2`. Used for cancel, withdraw, request changes, reject.
- **Danger:** red fill, white text; only as the confirm button of a destructive dialog.
- **Icon:** 8px padding, muted icon, hover ink on `surface-2`; delete icons hover to red ink on red wash.

### Status chips
- 8px radius, 1px border, 0.875rem 500 (0.75rem in review rows). Roles: To do = tinted sheet + muted; In progress = white + indigo-ink border/text; In review = amber wash + amber ink; Changes requested = white + amber border/text; Approved = indigo wash + indigo ink.
- A mentee on their own work gets the chip as a `<select>` with the same styling. For mentor tasks the final state reads "Approved"; only personal tasks say "Done".

### Cards / containers
- 12px radius, `surface` on `ground`, 1px `line` border, no shadow. An overdue task card border turns red at 40%; a card reached from a notification gets an amber border + 2px amber ring for a few seconds.
- Padding 16px phone, 20px laptop. The footer, above a hairline, always shows "Deadline: ..." with a clock icon (red + "overdue" when late) and "Approved" in indigo when done.

### Inputs
- White fill, 1px `line-strong`, 8px radius, 10px x 12px, 0.875rem; placeholder in muted; label above in 500 weight with 6px gap.
- Focus: border shifts to `primary-ink` plus the global focus outline; caret and native accent colour are indigo.
- Errors appear in a red-wash box above the form; notices in an amber-wash box.

### First steps
- For someone on their own without tasks, a panel takes the place of the status strip: a headline question, three equal bordered actions (icon in indigo ink, title, one muted line; stacked on phone, three columns from `md`) and a close icon button. Closing it is remembered on the device, and focus moves to the "Tasks" heading.

### Install offer
- Tasks page: one row in a panel (download icon, "Install the app", a secondary "Install" button or the iPhone steps, a close icon). It never appears after the page has been drawn, so the list does not jump.
- Profile: a full panel with the same offer and a primary button. Neither is shown in the installed app or where the browser cannot install.

### Navigation
- 8px-radius pills with icon + label, 0.875rem 500. Inactive: muted, hover ink on `surface-2`. Active: indigo wash + indigo ink. A mentor's "My group" item carries an amber count badge for pending joins. The bell shows an amber unread badge ringed in `surface`.

### Segmented filter
- A `surface-2` well with 1px hairline and 4px padding; segments are 6px-radius, muted text with a tabular count at 70% opacity. Selected: `raised` fill, indigo ink, segment-lift shadow. Uses `aria-pressed`.

### Status strip (signature)
- One panel, one line on laptop: left, "Overall progress" with "**done** / total approved - %" and an 8px indigo progress bar on a `surface-2` track; right, inline text items with 16px icons: overdue count in red (only when above 0), due within 48 hours in amber ink (muted when zero), and for mentors "submissions waiting for review" in amber ink. Wraps to two rows on phone. Never tiles, never big numbers.

### Submission and review blocks
- Mentee: amber-wash box "In review" with a "Withdraw" secondary button; amber-wash box "Your mentor requested changes" with the feedback; indigo-wash box "Approved". Late submissions carry the small red "Late" badge.
- Mentor: each mentee is a row divided by hairlines; a row awaiting review is highlighted in amber wash (60%) with a feedback textarea and "Request changes" (secondary) + "Approve" (primary), right-aligned.

### Task list grouping
- Time groups with a small 600-weight muted heading and a tabular count: for mentors "Needs review" first (anchor `#bucket-review`, linked from the status strip), then "Overdue", "Today", "This week", "Later" and "Approved". The last group is a `<details>` closed by default, with a chevron that turns 180 degrees.
- **Archive:** below the list, a second `<details>` "Archive (N)" for tasks completed more than 14 days ago, shown only when N is above 0. It loads its cards on first open and follows the same mentee and type filters.

### Comment thread
- A muted toggle "Comments (N)" with a speech icon under each review row (mentor) and under the submission block (mentee). Open, it lists comments as `surface-2` bubbles (8px radius) with "author · date" in 500 weight; the viewer's own comments read "You". A one-row textarea with a small primary send icon button closes the thread.

### Saved feedback snippets
- Under the mentor's feedback textarea: pill chips (full radius, 1px `line`, 0.75rem) that insert the snippet on click, each with a small x to delete; a muted "+ Save as snippet" text button saves the current text. Max 12, stored per user in this browser only.

### Feedback (toasts and confirm)
- Toasts: bottom-right, max 4, 12px radius, white with indigo check (success, 3s) or red wash with red ink (error, 6s, `role="alert"`).
- Confirm: native `<dialog>` with `showModal()`, 24rem max, 24px padding, title + muted message, "Cancel" secondary and the confirm action right-aligned; destructive confirms show a red warning icon and a danger button.

### Create form options
- "Who is it for?" select: all my mentees (group), chosen mentees (checkbox list in a 1px `line` box, scrolls past 12rem, with a "N selected" count), one mentee only (private), just me (personal).
- "Repeat every week" checkbox reveals an indented weeks select (2-12); the deadline label becomes "First deadline" and the button "Create N tasks".

### Group code
- Monospace, 600, wide tracking, in an indigo-wash chip with a faint indigo border, flanked by copy and regenerate icon buttons.

## Do's and Don'ts

### Do:
- **Do** take every colour from the `--c-*` tokens so the dark theme follows automatically; never hard-code a hex in a component.
- **Do** map status by the Three Meanings Rule: indigo for progress/approved, amber for in review / changes requested / due soon / pending, red only for overdue and destructive.
- **Do** summarise workload in the one-line status strip with inline text counts.
- **Do** use 8px radius on controls and 12px on containers, with 1px hairline borders.
- **Do** put `tabular-nums` on every date, time, count and percent.
- **Do** write plain, friendly English in sentence case ("Share the code with your mentees", "Log in"), and label deadlines "Deadline".
- **Do** show the task list before the create form on phone.
- **Do** use the logo component for the name in headers: black letters, red dot. The red dot belongs to the logo only.

### Don't:
- **Don't** build rows of big-number stat tiles or KPI cards.
- **Don't** use the dark-slate dashboard look, neon status pills, glow, glass, gradients or blur.
- **Don't** put shadows on panels or cards; shadows are for toasts, popovers, dialogs and the selected segment only.
- **Don't** colour "changes requested" or "due soon" red; red is overdue or delete.
- **Don't** colour task-type badges; type stays muted icon + text.
- **Don't** call a mentor task "Done" before the mentor approves; it is "Approved".
- **Don't** put white text on amber; use `on-accent`.

# Arc Mobile Design

Status: current design reference.
Platform: React 19 + TypeScript + CSS + Capacitor 8.
Scope: the phone client in `app/` and its touch-first flows.

## 1. Purpose

Arc Mobile is a remote control for Arc on the desktop. The phone is not a
second desktop. It is a focused companion for three jobs:

1. Check and continue work that is already running on the desktop.
2. Read and search the workspace files.
3. Pair with one or more Arc hosts and switch between them.

Everything in the interface answers one of those jobs. Anything that does not
help the user do those jobs is removed, collapsed, or moved into Settings.

## 2. Design Principles

### Content first, chrome last

The conversation and the file are the product. Navigation, status, and tooling
stay quiet until the user needs them. The shell uses the same canvas color as
the content so the app feels like one surface, not a website in a frame.

### Calm surface, sharp signal

The palette is almost monochrome. Accent color marks the active place, the
primary action, and the current host. Warning and error colors appear only for
real conditions. There is no decorative color.

### One clear action per screen

Each surface has a single primary action. Pair has Connect. Chat has Send.
Files has Open. Settings has Add host. Destructive actions are never the
default focus and never sit next to a frequently tapped control.

### Touch is not a small pointer

Rows are tall, icons have large invisible hit areas, and the app does not rely
on hover. A tap produces a visible pressed state. Text remains readable at
normal phone distance without zooming.

### State must be visible

The user always knows three things:

- Which host they are connected to.
- Which project and chat they are in.
- Whether Arc is reachable, reconnecting, or waiting for input.

When one of those is unknown, the interface says so in plain text.

### The device is a client, not the source of truth

Chats, projects, files, and agent state live on the desktop. The phone shows
the current remote state and never pretends a failed request succeeded. Local
storage holds only pairing credentials and the last active host.

## 3. Visual Language

### Mood

Dark, precise, quiet, slightly technical. The reference points are a terminal,
a hardware control panel, and a clean code editor. The app should feel fast and
direct: dark canvas, thin borders, tight typography, a single indigo accent.

Avoid:

- Decorative gradients.
- Illustration or mascots.
- Large empty hero sections.
- Rounded playful cards.
- Bright saturated colors outside the accent, warning, and error roles.
- Floating action buttons.

### Color

All colors come from root tokens in `RemoteApp.css`. Components reference the
tokens, not raw hex values.

| Token | Value | Role |
| --- | --- | --- |
| `--app-canvas` | `#08090a` | App background and content background |
| `--app-surface` | `#08090a` | Shell and sidebar surface |
| `--app-raised` | `#0f1011` | Cards, onboarding card, raised blocks |
| `--app-border` | `#23252a` | Hairline borders and separators |
| `--app-text` | `#f7f8f8` | Primary text and active icons |
| `--app-muted` | `#9aa0a9` | Secondary text, metadata, inactive icons |
| `--app-hover` | `#141516` | Hover and light pressed background |
| `--app-selected` | `#232326` | Selected navigation item and pressed rows |
| `--app-accent` | `#5e6ad2` | Primary action fill and active marker |
| `--app-accent-strong` | `#8a94ec` | Accent text and icons on dark surfaces |
| `--app-accent-text` | `#ffffff` | Text on accent fill |
| `--app-input` | `#1c1c1f` | Text input background |
| `--app-error` | `#eb5757` | Errors and destructive confirmation |
| `--app-warning` | `#f0bf00` | Reconnect banner and transient warning |
| `--app-highlight` | `rgb(255 255 255 / 0.08)` | Inset top highlight on raised surfaces |

Rules:

- Use `--app-accent` for fills, never for small text.
- Use `--app-accent-strong` for accent text and icons.
- Use muted text only for metadata, never for the main message.
- Use the error color for the problem, not for the whole screen.
- Code highlighting uses a small extra set: keyword `#c792ea`, string
  `#a5d6a7`, number `#f0bf00`, comment uses `--app-muted` with italic.

### Typography

- UI family: Inter Variable, then the platform system sans.
- Code family: Berkeley Mono, JetBrains Mono, then the platform monospace.
- App base size: 15px with a slight negative letter spacing.
- Top bar title: 16px, weight 600.
- Full-screen onboarding heading: 34px, weight 600.
- Body copy in chat and files: 15px.
- Metadata and status: 12px.
- Code: 13px monospace.

Keep body text at 15px or larger. Keep inputs at 16px on iOS to avoid focus
zoom. Do not use fixed line heights that clip when the platform font scale
increases.

### Shape, spacing, and depth

- Radii: 4px for tiny chips, 6px for rows and buttons, 8px for inputs and
  icon buttons, 10px for primary buttons, 12px for sheets.
- Spacing scale: 4, 8, 12, 16, 24.
- Borders are one pixel and low contrast. Separation comes from borders and
  background shifts, not from heavy shadows.
- The only large shadow is on the onboarding card and modal sheets.
- The top bar and bottom bar use a translucent canvas with background blur and
  an inset top highlight. Content scrolls underneath visually, but bars remain
  opaque enough to stay readable.

### Icons

Lucide line icons at 15 to 20px. Icons inherit text color. An icon only action
always has an accessible label. Never rely on an icon alone to explain a
destructive or unusual action.

## 4. Layout Shell

The app has one safe-area owner: the `.remote-shell`.

```
+------------------------------------------------+
| status bar safe area                            |
| top bar: title + one context action             |
| optional banner: reconnecting / insecure route  |
| main content                                    |
| bottom navigation: Projects Chat Issues Files Settings |
| home indicator safe area                        |
+------------------------------------------------+
```

Rules:

- The shell height follows `--app-vh`, which is updated from
  `visualViewport` so the keyboard shrinks the shell instead of hiding the
  composer.
- Top, right, bottom, and left safe areas are applied once on the shell.
- The main region is the only flexible area. The top bar and bottom navigation
  never scroll away.
- The content region owns its own scrolling. The transcript, file list, and
  settings sheet scroll independently.
- The top bar shows the current context:
  - Chat title when a chat is open.
  - Project name when a project is selected without a chat.
  - Folder name in Files.
  - `Arc` when nothing else applies.
- When a chat is open, a rename button sits at the far right of the top bar.
  The button opens the shared rename prompt and saves the new title. The top
  bar title updates when the host confirms the rename.
- The old connection dot and its subtitle line were removed. Connection state
  is now communicated by the reconnect banner and by Settings. The top bar is
  reserved for the title and one action.

## 5. Navigation Model

### Bottom navigation

Five destinations:

1. **Projects** opens the projects and chats panel.
2. **Chat** returns to the active conversation.
3. **Issues** opens the GitHub issue list.
4. **Files** opens the workspace browser.
5. **Settings** opens the settings sheet.

Behavior:

- The active destination uses a selected background and accent icon.
- Pressing Projects while the panel is open closes it.
- Pressing Projects from Files switches back to Chat and opens the panel.
- Selecting a project or chat in the panel closes the panel on narrow screens.
- The Chat item shows a badge when approvals or questions are pending.
- Android back is handled in this order: close dialog, close settings, close
  the projects panel, leave a file view, leave a folder, then leave the app.
- The destructive host action lives in Settings, not in the navigation bar.

### Projects and chats panel

The panel is a side sheet on wide layouts and a drawer on phones. It contains:

- A search field for projects and chats.
- A Projects section with add, open, trust, and remove actions.
- A Chats section for the active project with new chat and per-chat actions.
- An Archived section, collapsed by default.

The panel uses the same row language everywhere: one tap opens, the right edge
holds a small overflow action, and destructive actions require confirmation.
Opening a row at phone width closes the panel so the conversation gets the
full width.

## 6. Screen Flows

### 6.1 Boot and loading

The app opens on a centered card with the Arc wordmark, a spinner, and
"Connecting to Arc...". The card uses the raised surface and one border.

If the connection has not resolved after twelve seconds, the app moves to the
offline screen instead of waiting forever. Loading is announced with
`role="status"`.

### 6.2 Pair a host

The pair screen is a short, vertical flow:

1. One sentence explaining where the link lives on the desktop.
2. Primary button: Scan QR code.
3. Divider.
4. Link input.
5. Paste link.
6. Connect.
7. Inline error if pairing fails.
8. Cancel when the user arrived here from an existing host.

UX intent:

- Scanning is the fastest path and gets the primary button.
- Pasting is the fallback for users who sent themselves a link.
- The input is 16px and uses the URL keyboard.
- Enter on the keyboard starts the connection.
- Pairing never clears an existing host. It adds another one.
- If the user arrived from Settings and cancels, the app reconnects to the
  previous host.

### 6.3 Offline

The offline card explains the most likely reason in one sentence:

- Enable Tailscale when a Tailscale route exists.
- Otherwise, keep Arc running and enabled on the desktop.

Actions:

- Retry. Primary.
- Get Tailscale. Only when a Tailscale route exists.
- Forget host. Destructive, confirmed.
- Switch to another saved host. One row per other host.

The offline screen is also a host switcher. A user should not need to forget a
host just because it is temporarily unreachable.

### 6.4 Connected shell

After pairing, the shell shows the current context. The bottom navigation is
always available. The top bar keeps one line of text and at most one action.

The host name is not repeated in the top bar. It lives in Settings, where the
host list is also the switch surface.

### 6.5 Host switching and pairing more hosts

A saved host is identified by its Arc environment ID. Each host stores its
routes, last working route, credential, workspace name, and a short label
derived from the host address.

Settings lists every saved host:

- The current host is highlighted and marked Current.
- Another host shows Switch.
- Add another Arc host opens the pair screen without removing the current one.

When the user switches:

1. The app probes the target host routes in order.
2. On success, the shell re-mounts against the new host, and agent state is
   reset so no project or chat from the old host leaks into the new one.
3. The last active host is saved, so the next app launch reconnects there.

When the user forgets a host:

1. The pairing is removed only for that host.
2. If another host remains, the app connects to it.
3. If no host remains, the app returns to the pair screen.

The app never removes all hosts because one host failed.

### 6.6 Projects and chats

The empty workspace state explains the next step:

- Enable a provider when none is enabled.
- Add a project when none exists.
- Start a chat when a project exists.

Each chat row shows:

- Its run status dot.
- Its title.
- An overflow menu with Rename, Archive, and Delete.
- A worktree action when a worktree exists.

Only one empty chat may exist per project. New chat stays disabled until the
empty chat receives a message. The reason is shown in the button label and the
empty hint, not only in a tooltip.

### 6.7 Chat conversation

The chat is a vertical stack:

```
agent transcript, scrollable
pending approval or question, sticky above the composer
composer
```

**Transcript**

- User messages align right in a raised bubble.
- Assistant messages align left and use full width.
- Reasoning is collapsed by default.
- Tool calls are compact cards with collapsible input and output.
- Errors and notices use a small icon plus text.
- The transcript keeps the last 500 items and states how many older items are
  on disk.

**Copy feedback**

Every assistant message has a Copy action. On a successful copy the label
becomes Copied with a check icon for 1.5 seconds, then returns to Copy. The
action is announced as Copied through its accessible label. If the clipboard
fails, the label does not change.

**Auto scroll**

The transcript follows new output while the user is at the bottom. When the
user scrolls up, following stops so the user can read. Following resumes only
when the user scrolls back to the bottom. The threshold is 48px from the
bottom. The timer, streaming text, and activity line all use the same rule.

The user is never yanked down while reading history. The user is never left
at the top after sending a message while already following.

**Activity**

While a run is active, a status line shows the elapsed time and phase:

- Thinking.
- Planning.
- Building.
- Running tool.

After the run completes, the line becomes Worked for X.

**Rename**

The top bar rename action edits the chat title through the same prompt used by
the sidebar. Both paths write to the same host API and refresh the chat list.

### 6.8 Composer

The composer is a single raised panel pinned to the bottom of the
conversation.

- The input is a growing contentEditable with a 16px font.
- The placeholder explains slash commands, skills, and file attachments.
- Enter sends. Shift+Enter inserts a newline.
- The send button becomes Stop while a run is active.
- File chips are real removable items with accessible remove buttons.
- Branch, permission mode, and model pickers sit in one control row.
- Buttons keep a 44px touch target even when they show only an icon.
- The composer stays above the keyboard because the shell follows the visual
  viewport.

### 6.9 Approvals and questions

Approvals and questions are not part of the scrolling transcript. They render
in a sticky region directly above the composer, so the agent cannot ask for
input off screen.

- Each surface uses plain language for the requested action.
- The primary action is the safe continuation.
- Destructive or permanent choices are visually separated.
- The card does not steal focus while the user is typing.

### 6.10 Files

Files is a drill-down browser, not a code editor.

List view:

- Top bar: up, current folder, refresh.
- Breadcrumbs that collapse older segments.
- 48px rows with file type icon, name, and size.
- Tap a folder to descend. Tap a file to open.
- Loading uses skeleton rows.
- Empty folders state that they are empty.
- File changes on the host refresh the current folder automatically.

File view:

- Top bar: back, file name, download.
- Images render inside a centered scroll area.
- Text files render in a read-only CodeMirror instance with line numbers and
  wrapping.
- Syntax highlighting applies to common code and config extensions. It colors
  keywords, strings, numbers, and comments. It is intentionally lightweight
  and skips plain text, Markdown, logs, and CSV.
- Files larger than 200 KB skip highlighting to keep opening fast.
- The Android back button returns to the folder before it leaves Files.

### 6.11 Settings

Settings is a sheet, not a full page. It contains:

1. Host list with current host, switch action, and Add another Arc host.
2. Device and Arc version.
3. Current connection route and base URL.
4. Workspace path.
5. Provider driver and running state.
6. Forget this Arc host.

Settings is where connection truth lives now that the top bar subtitle was
removed. The sheet closes on scrim tap, Escape, or the Close button.

## 7. Interaction and Feedback

### Press states

Every tappable element has a visible pressed state. Buttons dim slightly and
background rows switch to the selected surface. Hover styles exist only as an
enhancement and must not be required for understanding.

### Motion

Motion is short and functional:

- 120ms color and background transitions.
- A 1.4s shimmer for loading skeletons.
- A rotating status ring for active work.

All motion collapses to near zero when the user prefers reduced motion.

### Feedback rules

- Copy: label changes to Copied for 1.5s.
- Send: the composer clears immediately, then the transcript appends the user
  message.
- Rename: the title changes after the host confirms.
- Switch host: the shell re-mounts with the new host data.
- Forget: the host row disappears and the app moves to another host or to
  pairing.
- Reconnect: a warning banner stays visible until the socket opens.
- Errors: inline, near the failed control, with `role="alert"`.

### Destructive actions

Delete chat, remove project, forget host, and disconnect all use the shared
confirmation sheet. The destructive button is on the right, labeled with the
verb, and visually marked with the error color. The neutral action is always
Cancel.

## 8. Accessibility

- Minimum touch target: 44px on iOS, 48dp on Android.
- Body text at 15px or larger; inputs at 16px.
- Contrast: primary text on canvas, muted text only for metadata, accent text
  uses `--app-accent-strong`.
- `aria-current="page"` marks the active bottom navigation destination.
- The pending count is included in the Chat navigation label.
- The transcript is a log. Live activity is a status region.
- Loading, reconnect, and errors use appropriate live-region roles.
- Icon-only buttons always have an `aria-label`.
- The rename prompt, confirmation sheet, and settings sheet trap focus,
  expose `role="dialog"` and `aria-modal`, and restore focus on close.
- The app respects safe areas and reduced motion.
- Code is selectable and scrollable without forcing horizontal page scroll.

## 9. Empty and Failure States

Every surface that can be empty explains why and what to do next.

| Surface | Empty state | Failure state |
| --- | --- | --- |
| Workspace | Add a project, enable a provider, or start a chat | Inline error banner with dismiss |
| Transcript | (composer only) | Error item in the transcript |
| Approvals | Nothing rendered | Expired request disappears |
| Files | No workspace open, or Empty folder | Inline error with role alert |
| Settings | Host list always has at least the current host | Connection row says Unknown route |
| Offline | Not applicable | Reason, retry, switch host, forget host |

Errors never replace the whole screen unless the app cannot function at all,
which is exactly the offline case.

## 10. Data and State Boundaries

- Pairing credentials and host lists are stored in secure storage.
- The active host ID is stored separately so the app can restore the last
  session.
- The legacy single-host record is migrated into the host list on first load.
- Agent store state is scoped to one host at a time. Switching hosts resets it
  before the new host mounts.
- The URL hash and query are stripped from saved hosts; only origin and route
  metadata are kept.
- Tokens are never logged or rendered.

## 11. Current Constraints

- The app is dark only.
- Syntax highlighting is a lightweight built-in highlighter, not a full
  language service.
- The file viewer is read-only.
- The composer uses a contentEditable to support inline file chips.
- Agent capabilities depend on the desktop Arc build and the selected
  provider.
- Multi-host switching uses the same credential per Arc environment. Re-pairing
  the same host replaces its saved credential.
- The top bar intentionally carries no connection status. Status lives in the
  reconnect banner and Settings.

## 12. Design Checklist

Before adding a UI element, ask:

- Which of the three jobs does this help?
- Is it the one primary action on this surface?
- Can it be removed, collapsed, or moved to Settings?
- Does it keep a 44px target?
- Does it read without color alone?
- Does it work with the keyboard open?
- Does it respect the safe areas?
- Does it have an empty state and a failure state?
- Does it give feedback within the same second?
- Does it avoid stealing focus or scroll position from the user?

If any answer is no, the element is not ready.

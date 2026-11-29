# Arc Mobile UI/UX Audit and Implementation Plan

Status: proposal. No implementation applied.
Date: 2026-11-29.
Scope: `app/` (React 19 + TypeScript + CSS + Capacitor 8).

## Skills used

Read and applied:

- `ionic-design`
- `konsta-ui`
- `safe-area-handling`
- `capacitor-accessibility`

`full-dev` workflow active.

Constraint found during analysis: the app uses no Ionic, no Konsta, and no Tailwind. It is a pure React 19 + CSS + Capacitor app. The plan preserves the existing architecture and borrows mobile design principles from the skills instead of forcing a framework migration.

---

# PHASE 1 - ANALYSIS

## 1.1 Screens and flows

| Area | Current state | Main mobile issue |
|---|---|---|
| Loading | `App.tsx:152` card, "Connecting..." | No spinner, timeout, `role=status`, or retry |
| Pair | `App.tsx:228` scan, URL input, Connect | No paste button, no setup guidance, 14px input, missing camera permission context |
| Offline | `App.tsx:179` retry/Tailscale/pair again | "Pair again" clears credentials without confirmation |
| Shell | `RemoteApp.tsx:141` banner, content, 4-item bottom nav | No page header/context; destructive Disconnect occupies primary navigation |
| Projects drawer | `AgentSidebar.tsx` | Full-screen overlay; no close control, swipe, or scrim; four tiny row actions per chat |
| Chat | `AgentsWorkspace.tsx`, `AgentConversation.tsx` | No chat title/header; desktop-dense typography; approvals can be off-screen |
| Composer | `AgentComposer.tsx` | Not keyboard-aware; no file picker; 28-30px controls; dead chip button |
| Files | `FileBrowser.tsx` | 36-42px targets; breadcrumb overflow; blob download likely fails in WebView; no search or share |
| Dialogs | `dialog.ts`, `window.confirm`, `window.prompt` | Not accessible; inconsistent; browser modals feel like a website |

### Screen inventory

1. Boot/loading (`App.tsx:152-160`)
   - Centered card with "Arc" and "Connecting...".
   - No progress indicator or failure timeout.
   - Not announced to assistive technology.

2. Pair screen (`App.tsx:228-268`)
   - Scan QR button, divider, URL input, Connect button, inline error.
   - No title or setup guidance after the earlier heading removal.
   - No paste-from-clipboard action.
   - URL input font is 14px, below the iOS input zoom threshold.

3. Offline screen (`App.tsx:179-226`)
   - Card with reason and Retry, Get Tailscale, Pair again.
   - "Pair again" clears stored credentials immediately.
   - Tailscale link opens through `window.open`.

4. Remote shell (`RemoteApp.tsx:141-217`)
   - Connection banners above the main content.
   - Main content plus four-item bottom navigation.
   - No header showing current project, chat, or file context.

5. Projects/chat drawer (`AgentSidebar.tsx`)
   - Projects section and Chats section.
   - Each chat row exposes branch, rename, archive, and delete controls.
   - Mobile drawer replaces the conversation full-screen and has no visible close control.

6. Chat workspace (`AgentsWorkspace.tsx`, `AgentConversation.tsx`, `AgentTranscript.tsx`, `AgentComposer.tsx`)
   - Empty state, transcript, approvals/questions, composer.
   - Pending approvals/questions are appended to the transcript and can be scrolled out of view.
   - Composer is a contentEditable editor with model, mode, and branch pickers.

7. Files (`FileBrowser.tsx`)
   - Breadcrumb toolbar, file list, read-only CodeMirror viewer, image viewer, download.
   - Download uses a blob URL and anchor `download` attribute.

8. Dialog surfaces
   - `showArcDialog` used for disconnect confirmation and unsaved editor changes.
   - `window.confirm` used for chat delete and project removal.
   - `window.prompt` used for adding a project path in mobile mode.

## 1.2 Navigation and interaction

- Bottom navigation is `Projects`, `Chat`, `Files`, `Disconnect` (`RemoteApp.tsx:172`).
- Active state is expressed only by color and background. No `aria-current`.
- `Projects` opens the drawer. `Chat` shows the active conversation. With the drawer closed, no visible project or chat name exists.
- Android hardware back is unhandled. There is no `backButton` listener and no custom navigation stack. Back likely exits the app instead of closing the drawer, file view, or dialog.
- The drawer close button was removed. On narrow screens the only close paths are the bottom nav toggle or selecting an item.
- No tab transitions, swipe between tabs, or swipe-to-dismiss drawer.
- The destructive Disconnect action is co-equal with core navigation.
- No settings or account surface for host, workspace, theme, route, or diagnostics.

## 1.3 Design system

Strengths:

- Solid token base in `RemoteApp.css:1`.
- Consistent dark palette and accent.
- Font loaded locally (`@fontsource-variable/inter`).
- Existing CSS variables for spacing, radius, font sizes, and colors.

Problems:

- Type scale is too small for mobile. The 9-13px range dominates.
  - Chat body: 12px (`AgentsWorkspace.css:295`).
  - Assistant message: 12px (`AgentsWorkspace.css:307-311`).
  - Nav labels: 11px (`RemoteApp.css:124`).
  - Sidebar section headings: 11px (`AgentsWorkspace.css:92`).
  - Metadata and tool status: 10-11px.
- Touch targets are below platform guidance.
  - Icon buttons: 32px (`AgentsWorkspace.css:102`).
  - Send button: 30px (`AgentsWorkspace.css:997`).
  - Action buttons: 31px (`controls.css:2`).
  - File toolbar controls: 36px (`RemoteApp.css:246`).
  - File rows: 42px (`RemoteApp.css:288`).
  - Apple minimum: 44pt. Material minimum: 48dp. WCAG 2.2 minimum: 24 CSS px.
- Hover-dependent feedback is everywhere; `:active` touch states are mostly missing.
- Default WebView tap highlight remains, reinforcing the website feel.
- Radii range from 4px to 14px, button heights from 28px to 50px, and several colors are hardcoded outside tokens.
- Dark-only theme. `color-scheme: dark` is hardcoded in `RemoteApp.css:2`.
- No platform mode class or `data-platform` hook for iOS vs Android behavior.
- Inter is used everywhere. Native iOS and Android apps use the system font family by default.

### Contrast findings

Measured WCAG contrast:

| Token | Surface | Ratio | Result |
|---|---|---|---|
| `#5e6ad2` accent | `#08090a` canvas | 4.24:1 | Fails AA normal text |
| `#5e6ad2` accent | `#0f1011` raised | 4.05:1 | Fails AA normal text |
| `#5e6ad2` accent | `#1b1e21` raised surface | 3.56:1 | Fails AA normal text |
| `#747980` muted | `#1b1e21` raised surface | 3.82:1 | Fails AA normal text |
| `#747980` muted | `#232326` selected | 3.57:1 | Fails AA normal text |
| `#8a8f98` muted | `#08090a` canvas | 6.13:1 | Passes |
| `#8a8f98` muted | `#23252a` border/surface | 4.72:1 | Passes |

The accent and `#747980` are used for small links, provider labels, file chips, and metadata. These fail normal-text contrast.

## 1.4 Safe-area and platform behavior

- `viewport-fit=cover` is present (`index.html:7`). Good.
- `user-scalable=no` is present. This blocks pinch zoom and violates accessibility expectations.
- `env(safe-area-inset-*)` is used directly for top and bottom:
  - `RemoteApp.css:95` shell top padding.
  - `RemoteApp.css:103` bottom nav padding.
  - `App.css:5-6` onboarding top/bottom padding.
- No fallback chain for Android WebView before Chromium 140. Capacitor SystemBars injects `--safe-area-inset-*`, but the app does not read those variables.
- No left or right safe-area insets. Landscape, iPad, foldables, and split-screen can clip content.
- `targetSdkVersion = 36` in `android/variables.gradle`. Android 16 enforces edge-to-edge.
- No `SystemBars.setStyle` call. Status/navigation bar icon contrast is not controlled.
- No `@capacitor/status-bar` or `@capacitor/keyboard` dependency.
- `MainActivity` is a bare `BridgeActivity`; no custom inset handling.
- `.remote-shell` uses `height: 100%` (`RemoteApp.css:90`). No `100dvh` or visualViewport-aware sizing.
- The model popover uses `72vh` at narrow widths (`AgentsWorkspace.css:1182`).
- `usePopoverMaxHeight` reacts to `window.resize` only (`usePopoverMaxHeight.ts:14`). It does not track the iOS visualViewport keyboard.
- No haptics, native share, native browser, or native file picker.
- External links use `window.open` (`App.tsx:205`, `AgentMarkdown.tsx:27`).

## 1.5 Forms and input experience

- Font sizes below 16px:
  - Pair URL input: 14px (`App.css:79`).
  - Chat composer: 12px (`AgentsWorkspace.css:549`).
  - Model search: 11px (`AgentsWorkspace.css:901`).
  - Question textarea: 11px (`AgentsWorkspace.css:516`).
  - Thread rename input: 13px (`AgentsWorkspace.css:217`).
- iOS may auto-zoom on focus for inputs below 16px.
- Composer is a `contentEditable` with `aria-label` but no `aria-placeholder` (`AgentComposer.tsx:542-550`).
- Placeholder is rendered with CSS `::before`, which assistive technology may not announce.
- Enter sends and Shift+Enter inserts a newline. No `enterKeyHint` or explicit keyboard action label.
- Attachment remove control is a `span role=button` without keyboard handling (`AgentComposer.tsx:308-313`).
- Attachment chip contains a button with no action (`AgentComposer.tsx:489-495`). It looks interactive but does nothing.
- Attach button is hidden because `hasTauri = false` (`AgentComposer.tsx:165`). Phone users cannot open a file picker.
- Branch, mode, and model triggers collapse to icon-only at 520px (`AgentsWorkspace.css:1247-1264`) with only `title`, no `aria-label`.
- Custom dialogs have no `role=dialog`, `aria-modal`, `aria-labelledby`, focus trap, background inert, or focus restoration (`dialog.ts:8-52`).
- Browser `confirm()` is used for destructive chat and project actions (`AgentSidebar.tsx:149-158`, `:233-240`).
- Browser `prompt()` is used for project path entry (`AgentsWorkspace.tsx:196-200`).

## 1.6 Accessibility

- iOS Dynamic Type is ignored. All text is fixed px. No `-apple-system-body` and no TextZoom plugin.
- Android font scaling can break fixed heights and dense toolbars.
- SPA/tab changes are not announced. Focus is not moved to the new screen heading.
- Transcript has `role=log` and `aria-live=polite` (`AgentTranscript.tsx:72`). Streaming updates may announce every chunk.
- `AgentApprovalCard` auto-focuses the first button on mount (`AgentApprovalCard.tsx:14-16`). This steals focus while the user types.
- Active navigation item is not exposed to assistive technology.
- Pending badge has no accessible count label (`RemoteApp.tsx:190`).
- Loading and error states are not live regions (`FileBrowser.tsx:273-274`).
- No `prefers-reduced-motion` handling. Spinner animation always runs.
- Focus indicators are missing for contentEditable and model search. `outline: none` appears without a visible replacement:
  - `AgentsWorkspace.css:551`
  - `AgentsWorkspace.css:902`
- The custom dialog input has a focus outline, but the dialog itself is not modal to assistive technology.
- App uses fixed `user-scalable=no`, so users cannot zoom to compensate for small text.

## 1.7 UX gaps

- No chat search, project search, unread counts per project, or message actions such as copy or retry.
- Pending approvals/questions can sit off-screen. They should be sticky above the composer.
- Empty chat state has no CTA button, only text.
- "New chat" is disabled globally when any empty chat exists, with the reason available only as a `title` tooltip (`AgentSidebar.tsx:261`).
- File list has no type icons, search, sort, share, or pull-to-refresh.
- Image viewer has no zoom, pan, share, or fullscreen.
- No settings screen for host, workspace, theme, connection route, or diagnostics.
- No skeletons. Loading is plain text.
- "Pair again" clears credentials without confirmation.
- No confirmation-specific mobile action sheet for destructive operations.
- No long-press context actions.
- No native download path for files in a Capacitor WebView.

---

# PHASE 2 - PRIORITIZED RECOMMENDATIONS

## P0 - Platform correctness and accessibility

1. Keyboard-aware shell
   - Keep composer, sheets, and dialogs above the keyboard.
   - Use visualViewport plus a Capacitor keyboard strategy.
   - Replace `100%` and `vh` where needed with `100dvh` or visualViewport-aware heights.
   - Test iOS WKWebView and Android resize behavior.

2. Safe-area ownership once at the shell
   - Define `--sat`, `--sar`, `--sab`, `--sal` using `var(--safe-area-inset-*, env(safe-area-inset-*, 0px))`.
   - Add horizontal insets for landscape and large screens.
   - Set `SystemBars` style for icon contrast.
   - Keep one safe-area owner; avoid double padding.

3. Touch targets
   - Minimum 44x44 on iOS and 48x48 on Android.
   - Increase icon buttons, send, approval actions, file rows, and composer controls.
   - Move destructive actions away from adjacent tap targets.

4. Accessible dialog system
   - Rewrite `showArcDialog` and `showArcPrompt` as mobile bottom sheets.
   - Add `role=dialog`, `aria-modal`, labelled title, focus trap, focus restore, Escape/back handling, safe-area padding, and 48px actions.
   - Preserve the existing Promise-based API to minimize caller changes.
   - Replace every `window.confirm` and `window.prompt` use.

5. Viewport and text scaling
   - Remove `user-scalable=no` and allow pinch zoom.
   - Choose one Dynamic Type strategy:
     - TextZoom plugin plus rem-based layout, or
     - `html { font: -apple-system-body; }` plus rem/em sizing.
   - Do not use both.
   - Test Android `font_scale 2.0`.

6. Contrast and type scale
   - Make accent and muted tokens pass 4.5:1 on every surface.
   - Raise base body text to 15-17px.
   - Keep metadata at 12px or larger.
   - Use 16px input text.

7. Android back behavior
   - Close dialog first, then drawer, then file view, then return to previous tab, then exit.
   - Use `@capacitor/app` `backButton`.

8. Status and live feedback
   - Use `role=status` for connection banners and loading.
   - Use `role=alert` for errors.
   - Announce one completed assistant message, not every stream chunk.

## P1 - Mobile UX and navigation

9. App shell with context header
   - Show current project/chat/file title.
   - Show connection state.
   - Provide context actions and back affordance.

10. Restructure bottom navigation
    - Three primary destinations: Projects, Chat, Files.
    - Add Settings/Profile.
    - Move Disconnect into Settings.
    - Expose active state with `aria-current`.

11. Drawer as a bottom sheet or side sheet
    - Add scrim, close button, swipe-dismiss, focus trap, and search field.
    - Keep a persistent sidebar on tablets.

12. Simplify chat rows
    - One tap opens a chat.
    - Move rename, archive, and delete into an overflow menu or swipe actions.
    - Remove four small controls from a 42px row.

13. Sticky approval/question surface
    - Anchor pending approvals above the composer.
    - Do not auto-focus on arrival.
    - Use clear risk hierarchy.
    - Require stronger confirmation for "Allow always".

14. Composer redesign
    - Native file picker.
    - Attachment chips with real buttons.
    - Context pickers in a sheet.
    - 44px send button.
    - `aria-placeholder` and `enterKeyHint`.
    - Autogrow with keyboard awareness.
    - Add copy/retry message actions.

15. Files native UX
    - Native-style header and collapsed breadcrumbs/back.
    - 44px rows and file-type icons.
    - Pull-to-refresh and loading skeletons.
    - Native share/download using `@capacitor/share` and filesystem.
    - Image pinch, pan, and fullscreen.

16. Onboarding improvements
    - Add concise setup hint.
    - Add "Paste link" action.
    - Use 16px input and `enterKeyHint=go`.
    - Explain camera permission before scanning.
    - Show a spinner and enforce a retry timeout.
    - Confirm before unpairing.

17. Native feedback
    - Add `:active` states.
    - Remove sticky hover behavior on touch devices.
    - Add haptics for send, approve, and destructive actions.
    - Respect `prefers-reduced-motion`.
    - Keep status bar icon contrast correct.

18. Settings screen
    - Host and workspace.
    - Connection route.
    - Theme.
    - Provider status.
    - Diagnostics.
    - Disconnect.

## P2 - Product polish

19. Search and filter projects and chats; add unread/pending counts per project.
20. Add light/system theme option with platform-adaptive typography and radii.
21. Add skeletons, chat-list pull-to-refresh, optimistic send states, and retry banners.
22. Add tablet and landscape layout with persistent sidebar and split view.
23. Add file/image viewer actions, code copy, and share.
24. Add long-press context menus and carefully discoverable swipe actions.

---

# PHASE 3 - IMPLEMENTATION PLAN

## 3.1 Framework decision

Keep the current React/CSS architecture.

Do not add Ionic or Konsta now:

- Neither is installed.
- Both require broad restyling.
- Migrations risk business logic and existing remote integration.
- The app is a thin client with its own design system.

Apply Ionic/Konsta principles manually:

- Page shell and content ownership.
- Platform-adaptive styling.
- Safe areas handled once.
- Sheet modals instead of browser dialogs.
- Android back handling.
- 44/48px controls.

Optional future path:

- Konsta UI v5 could replace primitives if the app later adopts Tailwind v4.
- Ionic React 9 is the highest-risk option and is not recommended for this refactor.

## 3.2 New components

- `AppShell` plus safe-area CSS variables.
- `TopBar` for title, back, and context actions.
- `TabBar` for accessible primary navigation.
- `Sheet` / `ActionSheet` for drawer, pickers, and dialogs.
- `ConfirmSheet` preserving the existing `showArcDialog` Promise API.
- `Touchable` / `IconButton` enforcing 44/48px targets and active states.
- `ListRow` for chats, files, and projects.
- `EmptyState` with CTA.
- `StatusBanner` / `Toast`.
- `KeyboardAvoiding` hook using visualViewport.
- `PlatformClass` using `Capacitor.getPlatform()`.

## 3.3 Existing components to redesign

| Component | Change |
|---|---|
| `RemoteApp.tsx` | Add header, three-tab nav plus settings, back-button flow, safe-area shell, connection status |
| `AgentSidebar.tsx` | Split into `ProjectList`, `ChatList`, `ChatRow`; overflow actions; search; sheet behavior; accessible confirmations |
| `AgentsWorkspace.tsx` | Add chat header, empty-state CTA, mobile drawer state, provider readiness |
| `AgentConversation.tsx` | Sticky pending cards, chat context, message actions |
| `AgentComposer.tsx` | 16px input, keyboard-aware layout, native file picker, real button chips, context sheet, 44px send, ARIA attributes |
| `AgentTranscript.tsx` | 15-16px body, message primitives, copy/retry, reduced live-region noise |
| `AgentApprovalCard.tsx` / `AgentQuestionCard.tsx` | Stacked 48px actions, risk hierarchy, no auto-focus, sticky mobile presentation |
| `AgentBranchPicker` / `AgentModePicker` / `AgentModelPicker` | Sheet presentation on phones, labelled triggers, touch targets |
| `FileBrowser.tsx` | Header, back/up, collapsed path, search, file icons, 44px rows, native share/download, image viewer |
| `App.tsx` onboarding | Setup hints, paste button, spinner/status, confirm unpair, 16px input |
| `dialog.ts` + `pluginExtensions.css` | Accessible sheet/dialog, focus trap, safe areas, 48px actions |

## 3.4 Screen-by-screen plan

### Boot/loading

- Center a native-style progress indicator.
- Add "Connecting to Arc" text.
- Use `role=status`.
- Add a timeout and retry path.
- Preserve safe-area padding.

### Pair screen

- Keep the current direct layout without the card wrapper.
- Add one short setup hint: where to find the pairing link in Arc.
- Add a "Paste link" button using the Clipboard API.
- Keep QR scan as the primary action.
- Use 16px input text.
- Add `enterKeyHint=go`.
- Show camera permission context before scanning.
- Use `role=alert` for inline errors.

### Offline screen

- Lead with the reason and the retry action.
- Stack actions on narrow screens.
- Confirm before clearing stored pairing.
- Open external links through a native browser plugin.

### Connected shell

- Add a compact top app bar:
  - Current project/chat/file title.
  - Connection status.
  - Context action or overflow menu.
  - Back button when a detail view is open.
- Replace the four-item nav with three primary tabs plus settings.
- Add `role=tablist`, `aria-current`, and accessible badge counts.
- Add safe bottom padding with `max()`.
- Add transitions that respect reduced motion.

### Projects/chat drawer

- Use a bottom sheet on phones; keep an inline sidebar on tablets.
- Add scrim, close control, swipe-dismiss, and focus trap.
- Add search.
- Use one `ListRow` per project/chat.
- Move destructive actions into overflow or swipe actions.
- Replace browser confirmations with the shared confirm sheet.
- Add empty states with direct CTA.

### Chat

- Add a chat header with project, chat title, and overflow.
- Raise transcript text to 15-16px.
- Distinguish user and assistant messages more clearly.
- Add copy/retry actions.
- Keep tool output collapsible.
- Move pending approvals/questions into a sticky surface above the composer.
- Remove auto-focus on approvals.
- Announce completed responses, not streamed chunks.
- Add an empty-state CTA for starting a chat or adding a project.

### Composer

- Use a 16px contentEditable or textarea.
- Add `aria-placeholder` and `enterKeyHint`.
- Make send and stop 44px.
- Add a native file picker.
- Convert attachment chips and remove controls to real buttons.
- Move branch/mode/model controls into a single context sheet on phones.
- Add `aria-label` to icon-only pickers.
- Track visualViewport for keyboard changes.
- Keep autogrow and safe bottom padding.

### Files

- Add a native-style header with back/up.
- Collapse breadcrumbs to current folder plus overflow.
- Use 44px rows with file-type icons.
- Add search, refresh, pull-to-refresh, and skeleton loading.
- Add native share/download.
- Add image zoom, pan, and fullscreen.
- Make loading and error states live regions.

### Dialogs

- Rewrite the dialog layer as accessible mobile sheets.
- Add modal semantics and focus management.
- Add safe-area padding.
- Use 48px actions.
- Replace all browser confirm/prompt usage.
- Keep the existing Promise API for current callers.

## 3.5 Cross-cutting implementation

### Safe areas

- Add `viewport-fit=cover`.
- Define one set of safe-area variables at the root.
- Use the `var(--safe-area-inset-*, env(...))` fallback chain.
- Apply top/bottom/left/right insets at the shell only.
- Do not add body padding.
- Use SystemBars for status/navigation icon style.

### Keyboard

- Add a keyboard strategy.
- Observe visualViewport.
- Keep composer and sheets above the keyboard.
- Avoid double bottom inset with safe-area padding.
- Test both iOS and Android.

### Dynamic Type and font scaling

- Pick TextZoom or `-apple-system-body`, not both.
- Convert layout text to rem/em where practical.
- Avoid fixed-height text containers.
- Test 200% Android font scale and iOS accessibility sizes.

### Touch and feedback

- Add `:active` states.
- Gate hover styles with `@media (hover: hover)`.
- Add `-webkit-tap-highlight-color: transparent`.
- Add haptics for key actions.
- Respect reduced motion.

### Accessibility

- 44/48px touch targets.
- 4.5:1 normal-text contrast.
- Visible focus for every interactive element.
- Modal focus trap and restore.
- Live-region discipline.
- Tab/route announcements.
- Accessible names for icon-only controls.

## 3.6 Sequence

1. Foundations:
   - viewport
   - safe-area variables
   - keyboard hook
   - touch tokens
   - type and contrast tokens
   - active states
   - accessible sheet/dialog

2. Shell and navigation:
   - header
   - tab bar
   - drawer sheet
   - Android back
   - status banners

3. Chat:
   - transcript
   - composer
   - approvals/questions
   - pickers

4. Files:
   - header/list
   - viewer
   - share/download

5. Onboarding and settings:
   - pair/offline polish
   - settings screen

## 3.7 Verification plan after implementation

- iPhone with Dynamic Island.
- iPhone SE-class device.
- iPad in portrait, landscape, and windowed mode.
- Android 15/16 device or emulator with gesture and three-button navigation.
- Landscape and split-screen.
- Keyboard open on composer, model picker, sheets, and dialogs.
- VoiceOver and TalkBack pass.
- axe scan with zero critical/serious violations.
- Android font scale 2.0 and iOS accessibility text sizes.
- Contrast check at 4.5:1.
- Android back-button flow.
- Safe-area values and no double insets.
- Existing chat, project, file, and connection logic unchanged.

## 3.8 Risks and non-goals

Risks:

- Adding Capacitor plugins requires native sync and device testing.
- Safe-area and keyboard fixes can conflict if more than one layer adds padding.
- Rewriting the dialog layer can break the current Promise-based callers.
- Composer changes can break message submission, attachments, or caret behavior.
- Navigation changes affect muscle memory and must preserve current flows.
- Token changes can regress shared CSS across chat, files, and onboarding.

Non-goals for this plan:

- Do not change business logic or remote RPC behavior.
- Do not migrate to Ionic or Konsta now.
- Do not add features unrelated to mobile UX.
- Do not redesign the desktop app.

## 3.9 Recently implemented before this audit

These small changes are already present and are not part of the audit work:

- Nav labels changed from Chats/Agents to Projects/Chat.
- Disconnect confirmation added as a custom popup.
- Pair screen gradient removed.
- Pair screen card wrapper removed.
- Pair screen "Arc" title and subtitle removed.
- Pair screen input and buttons normalized to equal width.
- Top-right drawer close button removed.

No files were modified during the audit itself. This document is the implementation proposal awaiting approval.

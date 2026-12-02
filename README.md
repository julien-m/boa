<p align="center"><img src="public/boa.svg" width="76" alt="BOA logo"></p>
<h1 align="center">BOA</h1>
<p align="center">A local macOS cockpit for your projects, files and Git changes.</p>
<p align="center"><a href="https://github.com/julien-m/boa/actions/workflows/quality.yaml"><img src="https://github.com/julien-m/boa/actions/workflows/quality.yaml/badge.svg" alt="Quality checks"></a> <a href="LICENSE">MIT license</a></p>

![BOA dashboard showing project status, pinned projects and Git counters](docs/images/dashboard.png)

![BOA project view with a file tree, highlighted diff and Git history](docs/images/project.png)

BOA helps you see which projects need attention and understand what changed without opening a full IDE. It combines a project dashboard, a file viewer with an explicit editing mode and Git review panes inspired by WebStorm. The interface supports French (default) and English, selectable in Settings.

**A fresh installation starts empty.** BOA does not discover your home folder, import someone else's projects or scan any directory before you choose one. Previously added projects stay on your own Mac.

These screenshots show BOA's actual interface with fictional projects, paths, code and commits. No personal workspace data is included. To regenerate them, start `bun run dev`, then run `bun scripts/capture-demo.ts` with Chrome installed. The capture script supplies in-memory demo data and does not connect to the native app or read its preferences.

## User guide

- [Start with an empty workspace](#quick-start)
- [Projects, dashboard and layouts](#projects-dashboard-and-layouts)
- [Read files and Markdown](#reading-files-and-markdown)
- [Browse and inspect images](#images-library-and-comparison)
- [Follow Codex and Claude Code sessions](#coding-sessions-codex-and-claude-code)
- [Use context menus and navigation history](#context-menus-and-navigation-history)
- [Find text and go to a line](#finding-text-and-going-to-a-line)
- [Edit, save and recover a draft](#editing-saving-and-drafts)
- [Follow a persistent context view](#context-views-and-bookmarks)
- [Review Git changes and history](#reviewing-git)
- [Configure discovery, archives and language](#settings-and-archives)
- [Install, sign and update BOA](#install-from-source)
- [Use BOA from a CLI or coding agent](#cli-and-coding-agents)
- [Organize file spaces and search across folders](#file-spaces-and-focused-browsing)
- [Look up keyboard shortcuts](#keyboard-shortcuts)
- [Understand local data, privacy and limits](#local-data-and-privacy)
- [Build and test the project](#quality-and-contributions)

## Quick start

1. Install and open BOA using the [source installation instructions](#install-from-source).
2. Choose **Add a project** and select an existing folder. Any folder can be registered; Git is optional. Nothing is scanned before you choose a folder.
3. Open its project card. Single-click a file for a preview, or double-click to retain its tab. Reading is the default.
4. Click inside the reader and type a word to find it, or type a number to reveal that source line. Press **Escape** to close the navigation bar and keep the reached position.
5. Choose **Files**, **Git** or **Mixed** for the task at hand. Use **Context** to read a prepared explanation spanning several passages and files.
6. To change a file, explicitly click **Read-only** to enter editing, then save with **Cmd/Ctrl+S** or cancel. A read-only search never changes the file.

For folders that should be browsed together without Git discovery, create a [file space](#file-spaces-and-focused-browsing) instead of registering a parent directory as a project.

## What you can do

- Add folders explicitly, pin projects and sort the dashboard by name, activity or changed files.
- Distinguish files to commit from commits to push; a `?` means the branch has no upstream.
- Browse files, nested repositories and Git worktrees. Read code with local syntax highlighting, including JavaScript ES modules (`.mjs`), JSON/JSONC, YAML, XML/SVG and TOML/Wrangler configurations.
- Preview Markdown documents with local PNG, JPEG, GIF, WebP and SVG images, or switch to their source. Local image paths resolve relative to the document, stay within the registered project and are limited to 32 MiB each. HTTP(S) images and badges load directly from their URLs when previewing a document, without sending a referrer. Sanitized HTML supports embedded `<img>` tags and their dimensions; scripts and active HTML are removed. Failed images fall back to their descriptions.
- Inspect staged/local changes, commit history and a branch's changes since its common ancestor with a base. Compare before/after and jump between changed blocks.
- Click the **Read-only** label to edit in place, preserving the editor position; save explicitly (Cmd/Ctrl+S), undo/redo, or cancel. Edits stay in the same editor. Cancel asks before discarding changes. Unsaved drafts survive tab/project navigation during the session and remain reachable from the Drafts menu. Files changed externally are not silently overwritten. Git diffs stay read-only; editing is restricted to existing UTF-8 files inside the project (2 MB maximum), excluding Git metadata and external symlink targets. On macOS, atomic saves retain extended attributes, ACLs, owner/group and permissions; an inability to preserve metadata aborts the save.
- Use Files, Git or a combined layout; resize the file tree and Git panels, and hide the file tree. Single-click a file for a temporary preview; double-click to keep it in a tab. Switch between open tabs or close them individually. Retained source tabs preserve their cursor, scroll position and undo history; editing keeps a preview tab open.
- Search in a file or across a selected project.
- Type directly in a read-only reader to search text or jump to a source line, with explicit find and line shortcuts available in editing too.
- Follow persistent context views: an ordered code walkthrough or a set of findings, with descriptions, highlighted passages and a return to the previous reading position.
- Open the selected repository in your browser (HTTP(S) and common SSH remotes), or open the project folder in Finder. The web button prefers `origin`, then the first supported remote; it is disabled when none is available. Credentials, query strings and fragments are removed from browser URLs.
- Prepare a small AI context: selected text plus your comment, or just the file path plus your comment. Copy it, or send it explicitly to a Codex or Claude Code session you choose. BOA has no model backend of its own and never sends anything without your action.
- Follow your Codex and Claude Code sessions by project, keep one docked while you browse, rename them in their own tool and trigger configurable instruction buttons. See [Coding sessions](#coding-sessions-codex-and-claude-code).
- Let a CLI or coding agent add/pin projects and open a file at exact lines.

Source files can be edited only after explicitly switching out of Read-only mode. Git views do not stage changes, commit, push or check out branches. Remote counters use existing local tracking references; BOA does not run `git fetch` automatically.

## Projects, dashboard and layouts

The overview lists active projects and their local Git state. Sort by name, recent activity or changed files, switch the display layout, search project names, or show only projects needing review. Pin a project to keep it in the sidebar; adding a folder alone does not pin it. Projects with the same physical path are deduplicated.

The counters distinguish **files to commit** from **commits to push**. An upstream-less branch has an unknown remote count, shown as `?`; it does not mean zero changes. On Overview, typing outside inputs, menus and dialogs focuses **Search projects** and includes the first character in the filter. A folder may contain more than one repository or Git worktree. Select the relevant repository in the Git panel before interpreting its branch or changes.

Inside a project, choose **Files** for reading, **Git** for review, or **Mixed** for both. Drag the panel separators to resize them, or focus a separator and use the arrow keys. The file tree can be hidden; a dedicated reopen button stays accessible. Collapsing keeps expanded folders and the reader mounted, with a short transition that respects reduced-motion preferences. The selected layout is remembered locally. **Finder** opens the project folder. **Open repository** opens a supported remote in the default browser, preferring `origin`; it is disabled when there is no supported remote. BOA strips credentials, query strings and fragments from that URL.

## Reading files and Markdown

Single-click opens a temporary preview tab. Opening another file can replace that preview; double-click retains it. Editing also retains a preview tab. Retained source tabs preserve their cursor, scroll position and undo history during the session. Closing a tab does not delete the file.

Open two tabs and right-click either tab to compare it with the neighboring file on the left or right. BOA shows a read-only, side-by-side diff in tab order, including unsaved drafts. Use the arrows to jump between changes and close the comparison to go back to your reader. This works for text files in projects and file spaces, including folders outside Git.

Source files use local syntax highlighting and soft wrapping. The copy controls can copy a selected passage or the complete displayed file with its location. Select a passage before using **Copy selection**. Git diffs offer before/after display and previous/next changed-block controls.

Markdown files normally open as a rendered preview. **Source / Preview** switches representations; editing uses source. Markdown previews sanitize HTML and support local PNG, JPEG, GIF, WebP and SVG images. Local image references resolve relative to the document, must stay inside its registered root and are limited to 32 MiB each. HTTP(S) images and badges load from their original URLs without a referrer; unavailable images fall back to their descriptions. Scripts and active HTML are removed.

Markdown links to local files open inside BOA, relative to the current document. Heading anchors work within the document and across linked files; repeated titles receive distinct anchors. A target outside the current root must belong to another registered project or space; an archived target project is restored before its file opens. Existing drafts are preserved. External URLs retain the copy-link action.

Wide Markdown tables use intrinsic column widths in a separate, keyboard-focusable horizontal scroll area. Hover or focus a table, fenced code/diagram block or image to reveal **Expand**. It opens that block in a modal filling the BOA window. **Expand** above the preview opens the entire document at full available width. Escape or Close returns to the same reader position, including table scrolling. Diagram fences remain code unless their source already renders an image; expansion does not add a diagram renderer.

Monitoring warnings have a Close button. Dismissing one keeps its details in the separate File monitoring section of Settings and remembers that dismissal on this Mac, including after refresh, restart or language changes. The same warning stays hidden after a temporary recovery; a different error is shown. A missing individual file is identified explicitly.

External changes refresh open files through native filesystem notifications. BOA tries to keep the same visible passage using a text anchor when lines are inserted above it; if the passage disappears, it retains a nearby position. Editing drafts remain intact and report a conflict instead of being replaced.

## Images, Library and comparison

Select a PNG, JPEG, GIF, WebP or SVG file in a project or file-space tree to preview it. Full-image previews accept files up to 32 MiB. SVG retains explicit Source/editing access within the 8 MiB source preview limit (editing remains limited to 2 MiB). Unknown extensions containing valid UTF-8 text keep the text reader. When you open a file BOA cannot preview, including a video or an invalid or oversized image, BOA asks macOS to open it in the associated application. The handoff runs once per opening and **Open with macOS** remains available. Executable files and installers require a manual action.

### Zoom, fullscreen and pixel inspection

Image previews and individually expanded Markdown images share the same controls:

| Control | Use |
| --- | --- |
| **− / +** and zoom slider | Choose a manual scale between 25% and 1600%; large images remain scrollable |
| Percentage | Click to return to intrinsic 100% size |
| **Fit** | Enlarge or reduce the image to fill the available viewport without cropping, even beyond the manual zoom limit |
| Fullscreen icon | Expand the image within the BOA window; Escape or Close restores the reader and focus |
| Background | Select the default background, transparency checkerboard, white, black or a custom color; reset when finished |
| Eyedropper | Sample an intrinsic image pixel and copy HEX, including alpha when needed, with an RGBA confirmation |
| Pixel grid | At 400% and above, show a grid with crisp pixels for inspection |

Numeric zoom is independent of window size. Fit recalculates when its viewport changes. The fullscreen view shares zoom/Fit with the reader. Dimensions and file size are shown; remote images without reliable size metadata show that size as unavailable. For local image files opened in Files or Library, the preview also shows the file's creation and modification dates when available. These dates come from the filesystem. Browser restrictions can prevent eyedropper access to remote pixels; BOA reports the limitation instead of inventing a color. These tools change only the view, never the file's dimensions, pixels or metadata.

### Browse a folder's image library

Open **Library** next to Files to list images in the current root or chosen folder and its descendants. The library follows the folder selected in the tree; use its breadcrumbs to move back to a parent. Choose a format and filter filename/path using words separated by spaces or `+`: every word must match, ignoring case and accents. The Library toolbar shares its saved root sort with the file tree.

Click a thumbnail to open an overlay above the grid. Browse the filtered images with **Previous / Next**, **Left / Right**, **Page Up / Page Down**, or the mouse wheel over a non-scrolling image (down/right: next; up/left: previous). In **Settings → Image wheel navigation**, choose **Tab navigation · Ctrl+Tab** for a thumb wheel assigned to browser tab switching (Ctrl+Tab / Ctrl+Shift+Tab), horizontal scrolling, vertical scrolling, both wheels, or disable wheel navigation; sensitivity 1–10 adjusts the required movement and navigation rate. Settings stay on this Mac and apply immediately. An explicitly chosen wheel changes images even when zoomed, leaving the other axis available for scrolling. With both wheels selected, a zoomed image that overflows keeps native image scrolling. At the default sensitivity (5), vertical navigation requires 60 px of accumulated movement; horizontal navigation accepts the first nonzero impulse, including low-resolution thumb wheels. Both advance at most once every 200 ms without queued jumps. Tab-navigation mode maps those commands to the next/previous open image, keeps ordinary scrolling, and leaves text-entry fields and OS app-switching shortcuts unchanged. Its sensitivity adjusts the fixed repeat interval. Ctrl/Meta/Alt wheel gestures are left unchanged. While **Fit** is selected, the viewer fits each image to the window as you browse. Click Fit again to keep the current percentage, or set a numeric zoom. A fixed percentage applies to the next and previous images. Background and grid choices also remain with the library browsing session. Escape returns to the same grid. In the preview header, **Image actions (⋯)** opens the image in the Files reader or selects it in the file tree. The menu also offers Finder and the default application, copies the image name or its relative or full path, and adds a reference to a file space. Returning to Library preserves filters and scroll position.

Thumbnails load progressively in batches of 48. **Load all** displays every image returned by the bounded scan while retaining lazy thumbnail loading, including new results after refresh. Changing the folder, format or name filter resets the batch size. An unavailable thumbnail remains openable in the viewer. Right-click a thumbnail to show it in Finder. In the enlarged preview, right-click the image or press **Shift+F10** to open the same actions menu.

Library discovery respects visibility preferences, skips technical folders and links, and reports partial results. It is bounded to 500 images, 10,000 visited entries, 24 levels and three seconds. Raster thumbnail sources are limited to 32 MiB, 8,192 pixels per side and 128 MiB of decode allocations. Thumbnails are at most 160 pixels; large or unsupported thumbnail sources fall back to an icon. Full-image preview limits still apply separately. Library browsing creates no persistent filesystem index.

### Compare two images

Choose **Compare two images** in an image preview or its context menu, then select the second local image with the native picker. The picker starts in the current image's project folder, falling back to the project root. The second image is limited to 8 MiB. Compare side by side or with a wipe slider, using a common scale that preserves each image's aspect ratio. The comparison is a separate view; neither original is modified.

## Coding sessions (Codex and Claude Code)

BOA lists the coding-agent sessions of your registered projects, keeps one docked at the bottom of the window while you browse, and sends context or instructions to it. It relies only on the tools' own supported interfaces and never edits their history files.

**Opt-in first.** A fresh installation reads no session history. Open **Sessions** and choose **Enable discovery**. BOA then asks each tool only about the folders of your registered projects (and their Git worktrees). Nothing is uploaded and nothing is scanned elsewhere in your home folder.

| | Codex | Claude Code |
| --- | --- | --- |
| Catalog and history | `codex app-server` protocol (`thread/list`, `thread/items/list`). The list reads Codex's session index without rescanning every rollout file (fast and read-only even with a large history) and includes interactive CLI, IDE and Desktop sessions plus resumable `codex exec` runs; internal sub-agents are hidden | Official Agent SDK (`listSessions`, `getSessionMessages`) through a bundled Node bridge |
| Live state | Shared app-server daemon (`codex app-server daemon start`); without it, state shows as unknown | `claude agents --json` for sessions held by another process; exact state for sessions driven by BOA |
| Send | Through the shared daemon only. A running session follows Codex's own `[desktop] followUpQueueMode`: `steer` adds to the running turn, `queue` lets Codex queue it | Sessions not held by another live process are driven by BOA through the SDK; a session held elsewhere is refused (no second owner) |
| Rename | `thread/name/set`, confirmed by reading the source | `renameSession`, confirmed by `getSessionInfo` |
| Open in the app | `codex://threads/<id>` (documented link): BOA reports that the open was requested, not that the chat is displayed | No documented session link; disabled with its reason |

**States.** Working, waiting for you, inactive, error or unknown. Each state shows its source ("shared Codex daemon", "no process", "driven by BOA"…). BOA never infers activity from file timestamps. A Codex session not loaded in the shared daemon shows as unknown; use **Resume session** before sending to it.

**Sessions in a project.** Open the **Sessions** tab next to **Git** at the bottom of a project to see its Codex and Claude Code sessions, including its Git worktrees. The tab starts on **All sessions**. Double-click a session title or press Enter to open it in the dock while keeping the project in view.

**Pins.** The global Sessions view opens on **Pinned**. New sessions are pinned automatically (Settings → Session actions; on by default). Unpinning only hides a session from that view: it is never stopped, archived or deleted. **All sessions** and the search field find it again. Session pins are separate from project pins.

**Sort.** Click a column header (**Session**, **Project**, **State**, **Last activity**) to sort by it; click it again to reverse. The arrow and the screen-reader sort state show the active column. The default shows the latest activity first; sessions with the same time are ordered by attention: waiting for you, error, working, idle, inactive, unknown. **State** sorts by that attention order, then by latest activity; **Session** and **Project** sort alphabetically. **Group by project** is an option on top of the chosen sort. BOA remembers both locally. Sorting never changes the selection, the filters or the dock tabs. The state label and its color appear together.

**Dock.** The dock belongs to the application window, not to a project. Double-click a session, or press Enter on it, to open it in a dock tab, or select its tab if it is already open; a session is never opened twice. Each tab shows the session title, then its state; the arrow keys move between tabs and Delete or the × closes one. Closing a tab only closes the view: the session keeps running, and its draft, scroll position and chosen view (**Conversation** or **Terminal**) come back when you reopen it. A BOA terminal still running behind a closed tab stays listed under **+ → In background**, even after the last tab is closed. **Stop terminal** remains a separate, explicit action. The dock keeps its tabs while you open files, other projects or settings. The **…** menu holds **Rename**, **Back to <project>**, **New session from a summary** and **Unpin**. **Detach** opens the same dock and tabs in their own window; **Reattach** brings it back. Drag the dock's top edge, or focus it and use the up/down arrow keys, to share the window height between the reader and the dock (between 18% and 70%). The displayed project is not the session's folder or branch: actions always target the selected tab.

**Conversation.** Messages read as one left-aligned column, with the speaker and, when the tool records it, the time. Replies are rendered as Markdown with copyable code blocks; commands and tool calls are folded into a **technical actions** line that you can expand. History is treated as untrusted content: embedded HTML is dropped, images are not loaded and links do not navigate (their target shows in the tooltip).

**Resume or start over from a summary.** **Resume session** continues the same native session. **New session from a summary** (dock … menu) is a separate path: it prefills a new session in the same project and tool with the latest agent reply (for example the result of the Summarize action), which you can edit before sending; the provider creates a new identifier and the original session stays unchanged.

**Terminal.** The dock's **Terminal** view runs the tool's own interface in a pseudo-terminal owned by BOA, which keeps running while you change views and replays its recent output when you come back. For Codex it is `codex resume <id> --remote` attached to the shared daemon (no second owner). For Claude Code it is `claude --resume <id>`, offered only when no other process holds the session and BOA is not already driving it through the conversation: one owner at a time, and the reason is shown when the tab is unavailable. While BOA's terminal holds a Claude session, conversation **Send** is disabled with that reason: type in the Terminal tab. BOA never injects keystrokes into the interactive interface, where text plus Enter could answer a prompt or trigger a shortcut. Codex terminals are clients of the shared daemon, so Codex sending keeps working. **Stop terminal** ends only the processes BOA started for it.

**Send.** The button always says **Send** and transmits immediately; BOA has no send queue of its own. The receipt distinguishes *received* (new turn), *passed to the running turn* (steer), *queued by the tool* and *unknown result*. An unknown result keeps your draft and is never retried automatically. **Prepare** fills the composer without sending.

**Context.** In the shared **Context** panel, choose a target session (pinned first, then all sessions with search), review the exact preview and **Copy**, **Prepare message** or **Send**. Every excerpt names its project, so cross-project context keeps its source. Annotated images are not part of a text send; copy or export them separately.

**Branches.** The branch shown in the dock is read live from the session's real working tree. Choosing another real branch (or a linked worktree) sends an explicit instruction to the agent; BOA never checks out itself. The label changes only once the new branch is observed in that working tree. BOA refuses the request when another live session works in the same working tree. Changing a session's branch and pushing to another branch are separate instructions.

**Action buttons.** Settings → Session actions edits the buttons shown in the dock: add, rename, edit the prompt template, choose **Prepare** or **Send**, the tools concerned, show/hide and reorder. **Global values** apply everywhere; a project can override any field (marked with the project name) and **Back to global values** removes its overrides. Templates accept `{project}`, `{branch}`, `{file}` and `{selection}` (French spellings `{projet}`, `{branche}`, `{fichier}`, `{sélection}` too); the branch is the session's live branch at the time of the action. A missing value is reported instead of being left blank. Buttons only send instructions to the agent; they never run Git or a shell themselves. Review, Tests, Summarize and Commit & push are editable examples.

**CLI parity.** `boa sessions …` and `boa actions …` use the same service as the interface (help: `boa sessions --help`, `--lang en`). Examples:

```bash
boa sessions discovery on
boa sessions list --all --search arrondi --json
boa sessions rename codex:<id> --title "Fix annual rounding"
boa sessions send claude:<id> --file note.md
boa sessions branch codex:<id> --switch dev
boa actions add --id lint --label Lint --template "Run lint on {branch}" --mode send --project ~/code/cedar
boa actions reorder --ids review,lint,tests
boa actions reset --project ~/code/cedar
```

`--json` prints `{ok,result}` or `{ok:false,code,error}` with a stable error code (`codex_daemon_not_running`, `claude_session_owned_elsewhere`, `result_unknown`, `revision_conflict`…). `--revision N` refuses a settings change if the configuration changed meanwhile.

When Claude accepts the first message from `boa sessions new` but BOA cannot confirm the requested title, the successful result includes the session, the message receipt and `titleWarning: "title_unconfirmed"`.

**Requirements and limits.** Codex CLI (`codex`) for Codex sessions; mutations require its shared daemon, which BOA starts only when you choose **Start Codex daemon**. Claude Code (`claude`) and Node.js for Claude sessions. BOA looks for these tools in `~/.local/bin`, `/opt/homebrew/bin`, `/usr/local/bin` and `PATH` (override with `BOA_CODEX_BIN`, `BOA_CLAUDE_BIN`, `BOA_NODE_BIN`). Listings are bounded to the 200 most recent sessions per tool and conversations to the latest 200 entries. A Claude permission prompt from a BOA-driven session appears in the dock with **Allow** / **Deny**. A rename applied to a Claude session open elsewhere may keep its old name in that terminal until it restarts.

## Context menus and navigation history

Right-click a file, folder or pinned item, or focus it and press **Shift+F10**, for BOA actions: reveal in Finder, open with the associated application, open in BOA, keep a tab, copy its name/relative path/absolute path, pin or prepare a context message. Images add fullscreen and comparison; folders add their library and search. Menus and hover/keyboard hints follow the selected application language. Tree selection remains visible when focus leaves the tree. These menus do not rename, move or delete files.

**Add to a file space…** creates a space prefilled with the selected item's name and path, or appends it to an existing space. Confirm the proposed name or edit it. Adding one file registers that individual file without its siblings. Existing entries are preserved and duplicate paths ignored.

Use the mouse back/forward buttons, **Alt+Left / Alt+Right**, or **Cmd+[ / Cmd+]** outside editing controls to revisit a view, file, folder or Files/Library view. Native horizontal swipe navigation on macOS, including Logitech Back/Forward actions, feeds the same history even when the file viewer has focus. The listener is local to BOA; vertical gestures and other windows are unaffected. No navigation buttons are added to the title bar.

Back and forward navigation retains up to 100 views in the current app session. Going back and opening something different replaces forward navigation. Drafts remain available during that session.

Open **Workspace history** (the clock icon at the top) to resume a project or file space opened by an assistant, including an individually registered file. Each workspace has one local entry. Hover or focus an entry with tabs to preview its first five file paths and the count of any remaining tabs. It reopens its tabs in order, selects the active tab and restores reading positions and the workspace view after restarting BOA. Ordinary browsing does not add entries. Use **Forget** on a row or **Clear history** to remove saved sessions. Existing per-file history has no assistant or workspace-session information and is excluded from this list.

## Finding text and going to a line

The reader has one small navigation bar at the upper right. It stays hidden until requested. With the read-only reader focused, ordinary typing starts navigation immediately:

| Input | Result |
| --- | --- |
| `annual` | Find text, ignoring case by default |
| `1`, then `1`, then `5` | Reveal line 1, then 11, then 115; no Enter is needed |
| A leading space, then `115` | Find the text `115`; the first space is a command prefix and is consumed |
| **Cmd/Ctrl+F** | Force text search, including a digits-only query; spaces typed into this explicit search remain literal |
| **Cmd/Ctrl+L** | Force source-line navigation |

Text search highlights occurrences and shows a match counter. Use its previous/next arrows or **Enter / Shift+Enter** to move between matches. Use the case control when a case-sensitive match is needed. An empty query or no matches does not require a dialog or confirmation.

**Escape clears and closes the reader bar in one press.** It leaves the reader at the reached passage, and the next typing starts with an empty query. An invalid or nonexistent line leaves the current position unchanged; a subtle field state may indicate the invalid value, without a popup.

In editing, ordinary typing always edits the draft. Use **Cmd/Ctrl+F** or **Cmd/Ctrl+L** to open navigation explicitly. Direct typing applies only to the focused reader: comments, other inputs, modifier shortcuts and IME composition keep their normal behavior. Markdown text find uses source; line numbers refer to source lines. CLI and context-passage navigation keep Markdown in Preview, reveal the rendered blocks corresponding to the requested source lines and highlight them. Source navigation selects the requested lines in the code reader.

File-tree, project and global search are separate from this reader bar. Focus the tree and start typing to filter names immediately, or use the contextual search shortcut. Open project search to search file contents within one project. Use **Cmd/Ctrl+Shift+F** for names, contents or both across selected projects and file spaces. Read [the file-space search behavior](#file-spaces-and-focused-browsing) for scope, limits and its two-stage Escape behavior.

## Editing, saving and drafts

1. Open a source file and click **Read-only** to enter editing in the same reader and at the same position.
2. Make changes. Normal undo/redo stays available; typing text or numbers does not trigger automatic find or line navigation in this mode.
3. Choose **Save** or press **Cmd/Ctrl+S**. Choose **Cancel** to leave editing; discarding a changed draft asks for confirmation.

Drafts survive tab and project navigation while BOA remains open. A changed tab is marked, and the **Drafts** menu can reopen a draft. Do not rely on drafts as a persistent backup across application exit. Save or deliberately discard them before updating or quitting BOA; the application warns when closing with unsaved work.

The red window close button closes BOA when all work is safe. A single close decision checks both file drafts and context collection saves: unsaved file edits, pending saves or failed context saves keep the window open and reveal their recovery controls. Closing works again after saving or deliberately discarding the file changes and successfully saving the context.

If the file changes on disk while a draft is open, BOA preserves the draft and reports the external change. Saving compares against the original file instead of silently overwriting a newer version. Inspect and reconcile the two versions before retrying. Save failures leave the draft available.

Saving edits requires an existing UTF-8 file inside the registered root, with both the original and updated content at or below 2 MiB. Git metadata and external symlink targets are excluded. Git diffs remain read-only. On macOS, atomic saves preserve extended attributes, ACLs, owner/group and permissions; failure to preserve metadata aborts the save.

## Collect files and annotated images

Choose **Start context** in the title bar to begin one collection shared across projects, Files and Library. Select text in the source reader or rendered Markdown, right-click and choose **Annotate**. Add a comment in the blue composer and confirm with **Add to context** or Enter: the captured text, file path, line range and version are saved in the shared Context. Right-click a file tab, the reader header or a file-tree entry and choose **Add to context** to describe the whole file by reference, without including its contents. The clicked tab keeps its own file/root even if another file is active. The toolbar **Annotate** shortcut and explicit **Copy now** action remain available.

In an image reader, including Library's overlay, choose **Annotate image**. Click the image to place a blue numbered marker. Enter your comment in the compact bubble beside it and confirm with the checkmark. A comment is required: clicking elsewhere moves an empty gray marker instead of adding another one. Once commented, click another point to add another annotation to the same image. Drag a marker to reposition it, or click it to edit or delete its comment. Hovering shows only the comment. Browse to another image and continue: the annotation mode remains active. Each image version gets its own PNG snapshot; changing a source image later does not change collected evidence. Originals are never modified. Capture supports up to 8,192 pixels per side, 16 megapixels and a 12 MB encoded PNG.

Open **Context** in the title bar, or **Review context** from the image toolbar, to edit the general instruction and comments, inspect excerpts and numbered image markers, reorder or remove elements, and preview the assembled message. Added elements and subsequent edits are saved automatically on this Mac and restored after restart. Image comments are retained while being composed, including across restart. Confirm or delete draft annotations before copying or exporting. Text selections must be added before leaving their composer. Save failures keep the current draft in memory and expose **Retry**; closing is blocked while that draft is unsaved. An unreadable saved draft is reported and is never silently replaced with an empty one.

**Copy all context** copies one structured message and clears the active draft on success. Expand **Copied contexts** to restore any of the ten most recent copies, including saved image annotations and snapshots. Copy or clear the current draft before restoring a copy. **Clear context history** removes the saved copies after confirmation. Image pixels are not included in a text clipboard: use **Export context and images…** to choose a destination folder. BOA creates a new private subfolder containing `context.md` and PNG snapshots with numbered markers matching the comments in the message. Attach those files together when sharing with an AI. Export keeps the draft open. **Clear** empties the active draft after confirmation. Collections are limited to 100 elements, 100 annotations per image and 64 MiB of saved data. Collection capture/review/export is currently available in the app; the `boa contexts` CLI continues to manage persistent navigation views.

## Context views and bookmarks

A context view is a local, persistent explanation attached to a registered project or file-space root. It can be a **walkthrough**, which explains a workflow in ordered steps, or **findings**, which groups issues with their evidence. A view has a title and introduction; each step has an explanation and one or more named passages in files. Several views can coexist for the same root.

Open **Context** beside **Files** in the file sidebar. Selecting a view shows its introduction and steps; opening a step reveals its passage in the reader. The explanation appears above the code and can be collapsed. Use **Previous / Next** to follow the order, or click a specific step or associated passage. A findings step can link a cause, consequence and missing protection across different files without requiring three simultaneous readers.

The file tree shares the sidebar with Context rather than adding a permanent extra column. Switch back to **Files** when browsing normally. **Back to my reading** returns to the file and reading position used before the guided passage. Existing drafts are kept. Saving, updating or replacing a prepared view does not itself move the reader.

To add a bookmark, select a passage in a source file, choose **Bookmark** and give it a name. With no selection, the current line is used. The bookmark is added to **Bookmarks**, a context view for that root that can itself be renamed. Bookmarks store file coordinates and an optional anchor excerpt; they do not edit source files. A coding agent can prepare, update, reorder or remove complete views and individual steps through the [context CLI](#persistent-contexts-from-the-cli). Removing a view removes its local explanation, never its source files.

Passages can carry an exact text anchor and an optional symbol. When the file changes, BOA uses those anchors conservatively to recover the passage. An ambiguous or missing anchor is marked **Needs review** instead of being represented as a confirmed match. File and line coordinates alone can become stale: include a distinctive text anchor in agent-generated views when reliable relocation matters.

The guidance indicator is deliberately small. The CLI distinguishes a view being stored from a passage actually displayed; a saved view is not evidence that the user has seen it. **Take control** pauses incoming agent navigation. Read [the acknowledgement contract](#navigation-acknowledgements) before using automated navigation as a verification step.

## Reviewing Git

Choose a repository or worktree in the Git panel, then select one of its three tabs:

| Tab | How to use it |
| --- | --- |
| **Local changes** | Expand staged and working-tree file lists, then select a file to compare it with the appropriate index or committed version. Modified, added, deleted, renamed, type-changed, untracked and conflicted files retain their status indicators. |
| **History** | Filter by branch, select a commit in the parent graph/list, then choose one of its changed files. The commit file count and folder/list selector cover the whole selected commit. Drag the separator between commits and details (left/right in Mixed, up/down in Git), or focus it and use arrow keys; each size is remembered locally. The file list scrolls independently. More history loads in pages of 100 commits. |
| **Compare branches** | Choose a base and the branch to review. BOA shows changes from their common ancestor to the review head, rather than unrelated changes made only on the base. Select a file for its diff. |

The Repositories & worktrees sidebar can also be resized with its separator (drag or left/right arrow keys); its width is remembered across tabs and layouts.

The Local changes tab count belongs to the selected repository. Each repository badge counts local changed paths, including untracked files; it is not a count of files in a commit or commits to push. Repository paths distinguish nested repositories with the same name. **Untracked** means Git does not track that path in that repository.

Use the diff's previous/next controls to jump between changed blocks, and switch between inline and side-by-side comparison when useful. Merge commits compare against their first parent. During a conflict, BOA compares our index version (empty if deleted on our side) with the working file including conflict markers.

Git review is read-only: it never stages, commits, pushes, fetches, merges or checks out a branch. Ahead/behind values come from existing local tracking references. Refresh if native notifications were missed; run Git operations in your usual terminal or Git client.

## Settings and archives

Open **Réglages / Settings** from the sidebar to optionally select your main projects folder. Its visible direct child directories, including folders without Git, are added at startup and on native filesystem notifications while BOA is open. Symlink aliases are deduplicated by canonical path; pins and existing projects are preserved. No folder is selected by default. Changing or disabling discovery stops additions from the old location and keeps projects already registered. An inaccessible watched folder shows a warning without hiding existing projects.

Use a project's **Archive** button to move it out of the overview and pinned navigation. **Archives** lists those projects and lets you restore them. Automatic discovery keeps them archived; explicitly adding the same project again restores it. Archiving only changes BOA's local list: it never moves, deletes or edits the project folder. Archived projects have no background Git monitoring; restoring one starts a fresh Git scan. Active projects refresh their status on relevant native file notifications, coalesced over 750 ms and limited to one refresh batch every three seconds during continuous writes. A bounded mailbox keeps one pending notification per affected project instead of retaining every filesystem event; Git object/log/lock traffic and common build/dependency caches are filtered. Open files update on these events. The code viewer and Markdown preview try to keep the same visible passage using a text anchor when content is inserted above it; when that passage disappears, the viewer keeps a nearby position. An active editing draft is preserved and external changes are reported. There are no periodic project or Git scans. Returning to BOA does not rescan all projects. Use Refresh to reconcile missed notifications manually. Discovery reacts only to changes of direct child directories. Filesystems that do not support native notifications can be refreshed manually; monitoring errors appear in Settings.

Choose **Français** or **English** in Settings to switch immediately. The preference is stored locally; translations and plural rules use i18next/react-i18next with bundled catalogues in [src/locales](src/locales). To add a language, provide matching namespace keys and interpolation parameters, extend the supported language codes and update the language selector and native preference validation.

## Install from source

BOA currently targets **macOS**. CI builds and tests macOS 15 on Apple Silicon and Intel. Windows is not supported by the current Unix CLI implementation; Linux is not a supported desktop target yet.

Requirements:

| Tool | Used for |
| --- | --- |
| Xcode Command Line Tools | Native compiler/SDK and system Git; install with `xcode-select --install` |
| Rust 1.94+ with Cargo | Desktop backend; install through [rustup](https://rustup.rs/) |
| Bun 1.3.9+ | Frontend, build commands and optional CLI; see [Bun installation](https://bun.sh/docs/installation) |
| ripgrep | Project-wide search; with Homebrew: `brew install ripgrep` |

The packaged app does not need Bun or Rust at runtime. It does use system Git, and project search requires ripgrep. BOA checks `PATH` and the usual Apple Silicon/Intel Homebrew locations for ripgrep.

```bash
git clone https://github.com/julien-m/boa.git
cd boa
bun install --frozen-lockfile
```

### Stable local signing and updates

macOS privacy permissions are associated with an application's signing identity. An ad-hoc signature changes with the code and can cause Documents access to be requested again after updates. Use the same valid Keychain signing identity and the same bundle identifier for installed updates. See [Apple's signing requirements](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements).

List the available identities, then replace `CERTIFICATE_SHA1` below with the exact fingerprint of your existing Apple Development or Developer ID Application certificate:

```bash
security find-identity -v -p codesigning
bun run mac:signing -- CERTIFICATE_SHA1
bun run mac:build
bun run mac:install
```

The shared local profile stores only the certificate fingerprint in `~/Library/Application Support/local-app-signing/identity.json`, outside the repository. The private key stays in Keychain. This identity can be reused for other locally built apps; each must retain its own bundle identifier and permissions. Missing or expired certificates fail explicitly instead of falling back to ad-hoc signing. Unlock your login Keychain if macOS refuses access to the signing key. Keep private keys in Keychain and never export them into the repository or CI.

The bundle is generated at `src-tauri/target/release/bundle/macos/BOA.app`. Quit BOA before updating, preserving unsaved edits. `mac:install` signs a staged copy, verifies the bundle, checks that an existing certificate signature's designated requirement remains mutually compatible, then replaces `~/Applications/BOA.app`. It preserves user settings and moves the previous bundle to Trash. If a legacy copy exists at `/Applications/BOA.app`, installation stops before changing either app: quit BOA, use Finder to move that copy to `~/Applications/BOA.app` (keep a backup if both locations already exist), remove the duplicate from `/Applications`, and update Dock shortcuts before retrying. Incompatible signers are rejected before replacement. Switching from an ad-hoc build to a stable certificate may require one final authorization. At certificate renewal, configure the renewed identity and keep the same signing class/team; incompatible requirements remain blocked.

To install an extracted CI artifact with your local identity, use `bun run mac:install -- /path/to/BOA.app`. Avoid overwriting the installed app directly with an ad-hoc CI build: that discards the stable identity. For disposable unsigned-identity development artifacts only, use `bun run mac:build -- --adhoc`; CI explicitly uses that mode and never receives your private key. Ad-hoc artifacts are not accepted by the installer without re-signing.

There is no Developer ID-signed, notarized public installer yet. Local Apple Development signing is not public distribution or notarization. See [Tauri's macOS prerequisites](https://tauri.app/start/prerequisites/#macos) for environment setup. Open BOA after installation and click **Ajouter un dossier** to choose your first project. Adding a folder does not pin it automatically; use its pin button if you want it in the sidebar.

#### Optional unattended signing while the screen is locked

This opt-in mode uses the existing logged-in user's security context. The Mac must remain awake and the login keychain must be accessible; locking the screen is a separate state that must pass a real acceptance check. It does not unlock the screen or login keychain and does not use SessionCreate, a root daemon, an exported key or Bitwarden.

Before provisioning, use [Keychain Access](https://support.apple.com/guide/keychain-access/kyca699a9058/mac) to create or open the dedicated file keychain `~/Library/Keychains/local-app-signing.keychain-db`. It needs the signing certificate and its matching private key. An identity available only in the login keychain can still be used for the standard signing workflow above. With the dedicated keychain unlocked, check that it contains the expected identity and use its exact fingerprint to configure BOA if needed:

```bash
security find-identity -v -p codesigning "$HOME/Library/Keychains/local-app-signing.keychain-db"
```

Prepare the native helper without accessing signing keys:

```bash
bun run mac:signing -- prepare
```

Then run the following **yourself in an interactive Terminal**. It asks twice for the dedicated signing-keychain password using native masked input. The initial codesign authorization may show a Keychain dialog: approve only the expected key and codesign, using **Always Allow**. Never paste passwords into chat, command arguments, environment variables or configuration files.

```bash
bun run mac:signing -- provision
bun run mac:signing -- doctor --non-interactive
bun run mac:signing -- acceptance --non-interactive
```

The signed helper is stored with the local profile, outside Git. It creates the login-keychain item `creds:local-app-signing/local/keychain-password` (current user's account) only if absent, restricted to that helper; an incompatible existing item is never overwritten. It records the original dedicated-keychain settings before configuring its inactivity/sleep safety timeout. No global key ACL or partition list is rewritten. If codesign's exact access or partition constraints cannot be verified, setup stops for diagnosis instead of attempting a build. Do not replace/recompile the provisioned helper silently: its signature, content hash and source version are checked before use.

Run the locked-screen acceptance from the actual context that will request unattended builds (including Codex when applicable), then manually lock your screen when prompted. It waits up to 120 seconds before starting two tiny, disposable BOA signing requests; unlock after completion. Session lock observation is advisory and must be corroborated by your manual confirmation. After unlocking, confirm that you entered no password/Touch ID and that no authorization dialog is pending, then activate:

```bash
bun run mac:signing -- acceptance --non-interactive --wait-for-screen-lock
bun run mac:signing -- activate --confirm-no-interaction
```

Activation requires the locked-screen receipt to match the unchanged profile and helper. Ordinary `mac:build` compiles/bundles without signing first, then signs under a short exclusive native session; `mac:install` signs its staged copy and requires verified re-locking **before** moving the installed app. The helper keeps the password in native memory only, validates the expected certificate and codesign access, supervises signing, verifies the embedded signer and re-locks the dedicated keychain. Cooperating clients serialize through a kernel file lock. A watchdog recovers after the main helper dies; killing every supervisor or losing power cannot guarantee immediate cleanup.

Missing credentials, a locked login keychain, unknown rights, modified helpers, failed signing or unverified re-locking fail explicitly. The helper disables its own authentication UI; that setting does not propagate into codesign. Validated rights remove ordinary prompts, but a concurrent external rights change may still make codesign wait: a timeout is an error, never proof of non-interaction. Sleep, logout, reboot before login, SSH and other user contexts are outside the validated guarantee. The original `{identity}` profile is retained as `identity-before-autonomous.json` at activation; restoring it disables autonomous mode without deleting certificates or keys. Preserve `keychain-settings-before.json` for a deliberate restoration of the dedicated settings; no login settings are changed. Restore only setup-specific rights with the user's participation; do not delete a credential that predates this setup.

For local development:

```bash
bun run tauri dev
```

## CLI and coding agents

Install/open BOA.app first. From the source checkout, install the optional command:

```bash
bun link
boa --help
```

Or run `bun scripts/boa.ts ...` without a global link.

```bash
boa projects list --json
boa projects add "$HOME/Projects/my-app" --pin --json
boa projects pin "$HOME/Projects/my-app" --json
boa projects unpin "$HOME/Projects/my-app" --json
boa projects favorite "$HOME/Projects/my-app" --json
boa open "$HOME/Projects/my-app/src/main.ts" --line 12 --end-line 24 --source Codex
boa open "$HOME/Projects/my-app/src/main.ts" --line 12 --end-line 24 --source Codex --wait --json
```

`favorite`/`unfavorite` are aliases for `pin`/`unpin`: there is one preference, not two competing lists. Short forms such as `boa add <folder>` and `boa pin <folder>` are also available. Use `--dry-run` on navigation or mutation commands to inspect a request without applying it.

Project commands return `{ "ok": true, "result": ... }` with `--json`; failures return `{ "ok": false, "error": ... }` and a nonzero exit code. They launch the installed app if needed and communicate through a per-user Unix socket with owner-only permissions, bounded messages and timeouts. The app owns configuration updates and immediately refreshes its view. The CLI never edits the preferences file behind the app's back.

Plain `open` retains the `boa://open` URL scheme for compatibility. It sends a navigation request to macOS; exit 0 alone does not confirm that a passage was displayed. Add `--wait` or `--json` to use the app's acknowledged socket navigation instead. The source label can be Codex, Claude, Cursor or CLI; it is a declared sender, not an authenticated AI session. **Take control** suspends incoming navigation. The file must belong to a registered project or file-space root. Relative CLI paths resolve from the current working directory; quote paths containing spaces.

For file navigation, BOA chooses the longest registered root containing the file. If that same root is both a project and a file-space entry, the first matching file space in saved order wins. An individually registered file is more specific than a containing folder; a parent space does not override a more specific registered project root. The declared source label does not change this routing.

Read [the BOA agent skill](.agent-sync.local/skills/boa/SKILL.md) for the CLI reference and voice-demo navigation contract. Its canonical source is versioned here. With cc-hub installed, generate provider links from a **stable checkout**:

```bash
cc-hub skill link ./.agent-sync.local/skills/boa --agent-sync-root ./.agent-sync.local --scope global --targets all --json
cc-hub skill status --agent-sync-root ./.agent-sync.local --scope global --targets all --name boa --json
```

The custom root keeps the skill canonical in this repository and lets cc-hub manage provider links. Do not link from a temporary worktree whose deletion would break them. The skill documents the CLI; it does not update BOA.app. Read [the dated CLI latency study](docs/cli-latency.md) for request-preparation measurements and a CLI/MCP comparison plan. That study predates acknowledged navigation: its historical no-acknowledgement limitation applies to plain deep links, while the current `--wait`/`--json` contract is described below. Its dry-run measurements do not measure current end-to-end display latency.

### Codex Desktop: Open → BOA

Install the signed application in `~/Applications` or `/Applications`, then open **Settings → Integrations → Configure Codex**. BOA saves its native executable as a custom file handler, embeds its logo, and sets BOA as the global and existing per-project editor preference. Other handlers and settings are preserved. Restart Codex to load the new handler, logo and preference. BOA reports configuration saved on disk; it does not restart Codex or claim that an already running instance has refreshed its menu.

The installed handler runs directly from the application bundle (`Contents/MacOS/boa --codex-open '<handler-json>'`). It needs neither Bun nor this repository. It accepts a local absolute `path` and optional `location: { line, column }`; missing positions open line 1. Remote files are unsupported. If Codex prepends the chat folder and a zero-width space to a local absolute path, BOA recovers the original file or folder when the prefixed path does not exist. The selected file or folder is reused in its registered project or file space; otherwise only that entry is added to an **Opened files · folder** space. Files from the same directory share a space; other directories get separate spaces. Explicit openings keep their tabs, and switching projects or spaces preserves each tab list and reading position for the current session. Existing spaces, including legacy **Opened files** collections, remain intact. Files retain display receipts. Folder requests report `requested` after macOS hands them to BOA; this is a navigation request, not a confirmed reader display.

The handler explicitly launches its own installed bundle and sends the file through private, bounded, acknowledged navigation. For files, exit 0 means the reader confirmed display; a paused or unconfirmed request returns a nonzero status. Editing and **Take control** retain their normal protection. Read [the development adapter](scripts/codex-open.ts) only for checkout-based troubleshooting; it is not required by the installed integration.

Some Codex reader header **Open** menus omit the original file-reference line. BOA cannot recover coordinates that were not sent. Use the original file reference's **right-click → Open with → BOA** menu to preserve the line, or `boa open --line … --wait --json`. Clicking the reference normally still opens Codex's internal reader.

### macOS default editor

BOA declares support for source code, HTML, Markdown and common text configuration formats. Double-clicking a supported file opens it read-only in BOA; Markdown uses Preview. If it belongs to a registered root, BOA reuses that project or file space. Otherwise only the selected file is added to **Opened files**, without registering or scanning its parent directory. That collection holds up to 64 entries; remove an entry or register its project when full. Existing drafts remain available when opening another document.

After installing the signed app, open **Settings → Integrations**. The extensions list starts collapsed. Click **Extensions** to expand it. Use **Select all** to check every extension, or **Deselect all** when every extension is checked; a partial selection offers **Select all**. You can also check extensions individually. Check the extensions you want BOA to open by default, then click **Apply**. The list comes from file types supported by this installation of macOS. Extensions that macOS associates together share one checkbox (for example, `.html / .htm`). Opening the list or changing checkboxes does not change system defaults or trigger a refresh. Previously associated extensions are checked when Settings opens. When you uncheck an associated type and click **Apply**, BOA restores its previous app. BOA saves previous defaults locally and verifies changes with macOS. If a previous app cannot be restored, BOA reports the affected type so you can choose an app in Finder. Installation alone does not change defaults. Applying an already configured selection reports **Already configured** without registering the app again or requesting new associations. If a macOS confirmation outlives the request timeout, BOA keeps it marked as pending until macOS answers, so another Apply cannot queue a duplicate confirmation.

The signed bundle includes one imported fallback source type per supported extension, generated from the same association list during compilation. This lets macOS configure extensions that would otherwise have only dynamic identifiers on a clean installation. Existing system and vendor type declarations keep their priority. Applying registers the installed bundle, then verifies each selected extension using a private temporary file and the default application for its file URL. A successful API callback alone is insufficient; file and extension overrides must also resolve to BOA. Temporary probes are removed after verification. No Finder automation, additional runtime or direct edits to Launch Services preferences are required.

Finder's **Get Info → Open with → BOA → Change All** remains an alternative for an individual type. Keep development copies out of Launch Services when testing an installed update: copies with the same bundle identifier can otherwise receive openings intended for the installed app. Configuring the installed app again refreshes the Codex executable path after moving or reinstalling it.

The integration's backups stay in BOA's local application-data directory. They contain only the Codex settings BOA replaces and previous application identifiers; unrelated configuration secrets are not copied. BOA records each type’s previous app when it takes over the association and refuses unsafe symlink configuration files or concurrent changes.

### Claude Desktop

The installed Claude Desktop editor picker offers a fixed list of editors and does not support custom handlers. BOA shows this limitation in Settings and does not write an unsupported editor value. System file associations can still handle ordinary macOS file openings; they do not add BOA to Claude's editor menu.

### Persistent contexts from the CLI

Register the root first. Use a stable view ID so an assistant can update one explanation rather than adding duplicates. `--project` accepts either a registered project directory or an individual registered file-space root.

| Command | Effect |
| --- | --- |
| `boa contexts list --project ROOT --json` | List saved views for one root |
| `boa contexts get ID --project ROOT --json` | Read a view, including its revision |
| `boa contexts save ID --project ROOT --file view.json --json` | Create or explicitly replace a complete view |
| `boa contexts save ID --project ROOT --file view.json --revision N --json` | Save only if the current revision is N; use 0 to require a new view |
| `boa contexts update ID --project ROOT --file patch.json --revision N --json` | Change the supplied title, description, kind or complete steps array |
| `boa contexts reorder ID --project ROOT --steps first-step,next-step --revision N --json` | Set the complete step order using every existing step ID once |
| `boa contexts remove ID --project ROOT --json` | Remove the saved view, leaving source files untouched |
| `boa contexts open ID --project ROOT --step STEP --passage PASSAGE --wait --json` | Reveal one passage and wait for its display receipt |
| `boa receipt REQUEST_ID --json` | Read the current receipt; `boa contexts status REQUEST_ID --json` is an alias |

`save` without `--revision` is a deliberate replacement. To avoid overwriting another assistant's or user's update, read the view first and send the returned revision with `save`, `update` or `reorder`. A revision conflict is an error: reload, reconcile, and retry deliberately. For a partial step change, edit the retrieved `steps` array and send that full array in an update; omitting a step or passage removes it. Updating or deleting context metadata never edits its source files.

Create `view.json` from your own project analysis, using this fictional example as a schema guide. Replace the project path, source coordinates and anchor text with the actual values; the file is CLI input, not application source or a repository preference:

```json
{
  "id": "save-flow",
  "project": "/Users/example/Projects/my-app",
  "title": "How saving works",
  "description": "Follow the request from the action to the write boundary.",
  "kind": "walkthrough",
  "steps": [
    {
      "id": "entry",
      "title": "Start the save",
      "description": "This action passes the draft to the save operation.",
      "group": "Request",
      "passages": [
        {
          "id": "action",
          "path": "src/actions.ts",
          "startLine": 12,
          "endLine": 14,
          "label": "Save action",
          "role": "cause",
          "symbol": "saveDraft",
          "text": "export async function saveDraft() {\n  await writeDraft();\n}"
        }
      ]
    }
  ]
}
```

Use `"kind": "findings"` for an issue review. Add passages to a step to connect its cause, consequence, test or other relevant locations; labels and roles are supplied by the author. Passage paths are relative to the registered root, with no `.` or `..` segments, absolute paths or Git metadata. Lines are inclusive positive integers; `endLine` must not precede `startLine`. IDs must be stable and unique within their view/step. Text anchors should be distinctive excerpts of the referenced file, not an invented expected result.

For example, after creating the JSON above with real values:

```bash
boa contexts save save-flow --project "$HOME/Projects/my-app" --file view.json --revision 0 --json
boa contexts get save-flow --project "$HOME/Projects/my-app" --json
boa contexts open save-flow --project "$HOME/Projects/my-app" --step entry --passage action --wait --json
```

When `--step` or `--passage` is omitted, opening uses the first available step or passage. Preparation and navigation are separate operations: saving a view stores it, while `contexts open` requests an actual reader change. A missing file or uncertain anchor is not reported as a confirmed display.

### Navigation acknowledgements

Use acknowledged navigation when an automation needs evidence that BOA loaded and revealed a passage. `--json` on file/context opening waits for that evidence by default; `--wait` requests the same acknowledgement without requiring `--json`. `--wait-ms 10000` sets the acknowledgement deadline after the initial receipt, including any status request in progress. Accepted values range from 100 to 15,000 ms. If the deadline expires, the CLI returns the last pending receipt.

| Receipt status | Meaning |
| --- | --- |
| `pending` | The request exists, but display has not been confirmed |
| `displayed` | The reader reports the requested file loaded, target passage revealed and highlight applied |
| `paused` | Incoming guidance is suspended, or editing prevents the requested guided change |
| `missing` | The target cannot be found |
| `needs-review` | The saved anchor cannot be resolved confidently |
| `failed` | The request failed; inspect its message |

For acknowledged opening, the CLI exits 0 for a confirmed `displayed` result, 2 when a wait ends without confirmed display, and 1 for command/RPC errors. A timeout or `pending` receipt is an unknown display result, not permission to assume success or replay a mutation. Receipts are local, temporary and bounded to 128 recent requests. Unacknowledged requests fail after 30 seconds; receipts are also lost when BOA restarts or when newer requests evict them. They are not a persistent reading history. A display receipt reports application state, not proof that a person read the passage.

Saved views persist across restarts; receipts do not. Neither creating nor updating a view automatically resumes paused guidance. BOA has a CLI, not a bundled MCP server; assistants can call the same CLI contract.

## File spaces and focused browsing

Use the cross next to a file space in the sidebar to remove it from BOA. Removing an entire space or an individual entry requires confirmation showing its name/path; Cancel keeps it in place. Its original files and folders remain on disk. To remove only one entry, open Settings, edit the space, remove that entry and save.

Use **Settings → File spaces** to create a named collection of existing folders and individual files. Spaces appear separately in the sidebar and never run Git discovery or status scans. Files stay in their original locations. Each folder has an on-demand visibility/sort menu: choose the files and subfolders to show, temporarily show everything, or sort by name, date added, modification date, creation date, file type or size in either direction. These sort choices are shared with the Library toolbar and saved per root. Date added is the macOS date when an item entered its containing directory, independently of its creation date; unavailable dates sort last in either direction. Name, type and size sorts keep folders first, while pins keep their manual order. Selecting a folder includes its descendants; ancestors remain traversable. Pinned files and folders stay accessible even when excluded from the visible selection. Pins stay above the tree and can be reordered by drag-and-drop or the arrow buttons. Visibility and pins are local preferences, not access-control boundaries.

```bash
boa spaces save ai-tools --name "AI tools" --root "$HOME/.claude" --root "$HOME/.codex"
boa spaces list --json
boa files configure "$HOME/.codex" --include skills --include AGENTS.md --pin AGENTS.md --sort modified
boa files preferences "$HOME/.codex" --json
boa spaces remove ai-tools --dry-run
```

`spaces save` creates or replaces the space with that ID; repeat `--root` for folders and `--file` for individual files. At least one is required. Paths are canonicalized and deduplicated. `--sort` accepts `name`, `name-desc`, `added`, `added-asc`, `modified`, `modified-asc`, `created`, `created-asc`, `type`, `type-desc`, `size` and `size-asc`. Dates default to newest first and size to largest first; `-asc` reverses them. Name/type default to A–Z; `-desc` reverses them. `files configure` replaces that folder's complete visibility, pin order and sort preferences. Repeat `--include` and `--pin` as needed; `--all` disables filtering. Removing a space only removes its BOA entry, never its files. Registered space folders and individual files support `boa open` just like project folders.

Search fields stay hidden until requested. With the tree focused, start typing to open a temporary path filter; results update after a short pause without pressing Enter. Escape in an empty filter or Close restores the same tree. Cmd/Ctrl+F searches names under the focused file tree, or opens text find when the reader has focus. Cmd/Ctrl+Shift+F opens a temporary global panel for names, contents or both across active projects and file spaces. Enter starts global search; Escape clears a nonempty focused search field. With an empty field, Escape closes the panel; clicking the overlay background also closes the global panel. Change the contextual and global shortcuts in Settings. Global/tree search observes explicit folder selections, skips Git metadata and common dependency/cache directories, does not traverse symlinks, and is bounded to 10 seconds, 10,000 visited entries, 32 nested levels, 300 results and 2 MiB per text file. It does not create a background index. Project content search retains its existing ripgrep/ignore behavior.

For maintenance instructions, read [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md). Remove obsolete temporary/build outputs after validation while retaining needed deliverables and recovery data.

Opening the visible-item chooser keeps the current filter unchanged until an item is selected. If an empty selection was previously saved, use **Show all** directly in the empty tree to restore all files permanently.

Tree/project/global search fields show a clear button while nonempty. Escape clears their text and results while keeping focus; a second Escape closes contextual/global search panels. The in-file reader bar differs: a single Escape clears and hides it while retaining the reached position.

Drop existing files or folders onto the BOA window, or use **Open With → BOA**. Registered locations are reused; other items join the local **Opened files** space. A dropped file opens in a retained reader tab and a folder opens its file tree. Multiple items are processed in order, with at most 64 items per opening and 64 entries per space. BOA references the selected items in place, without copying them or registering their parent folders. Folder imports do not run Git discovery. Explicit local openings remain available while assistant guidance is paused.

Local Markdown links to folders reveal their contents in the file tree while keeping the current document open. Folder destinations are checked on disk, with or without a trailing slash.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Typing in a focused read-only reader | Find text immediately; digits-only input reveals that source line |
| A leading space in a read-only reader | Force text search and consume the prefix space, including when searching digits |
| `⌘F` / `Ctrl+F` | Explicit text find in a focused reader, also during editing; Markdown switches to Source. With a focused file tree, search names instead |
| `⌘L` / `Ctrl+L` | Explicit source-line navigation in a focused reader, also during editing |
| `Enter` / `Shift+Enter` in reader find | Next / previous occurrence |
| `Escape` in reader navigation | Clear and hide the bar in one press, keeping the reached position |
| Typing with the file tree focused | Filter file/folder names after a short pause, without Enter |
| Typing on Overview outside controls | Focus Search projects and filter from the first character |
| `⌘⇧F` / `Ctrl+⇧F` | Search names and contents across projects and spaces |
| `Alt+Left` / `Alt+Right`, `Cmd+[` / `Cmd+]`, mouse back/forward | Revisit app navigation history outside editing controls |
| `Shift+F10` on a tree item or library image | Open the corresponding context menu |
| `Left` / `Right`, `Page Up` / `Page Down` in Library preview | Previous / next filtered image |
| `Escape` in an expanded Markdown block/image or Library viewer | Close the expansion/viewer and restore the prior reader/grid |
| `⌘S` / `Ctrl+S` in editing | Save the current draft explicitly |
| `⌘⇧B` / `Ctrl+⇧B` | Open the context dialog |
| `Enter` / `Shift+Enter` in the dialog | Copy context / insert a newline |
| `Escape` or a click outside the dialog | Close the dialog |
| Arrow keys on a panel separator | Resize the corresponding panel |

## Local data and privacy

- The project list, file spaces and folder preferences are stored in the current user's application-data directory, in `com.julienm.boa/projects.json` (on macOS: `~/Library/Application Support/com.julienm.boa/projects.json`). Persistent context views and bookmarks use the adjacent `context-views.json`; session pins, discovery opt-in and action buttons use `sessions.json` (private, versioned). Session dock drafts stay in the app's local webview storage. Layout preferences stay in the app's local webview storage. None of these local values are bundled with the app or committed to this repository.
- An empty first launch performs no project scan. BOA reads registered projects and an optional explicitly configured discovery folder. Imported configuration from an earlier BOA version remains intact.
- At startup, saved paths resolving to the same real folder are merged. During a session, registration and discovery compare real folders to prevent new duplicates while keeping the open project’s identity and reading position unchanged. Pins are retained, and the project stays active if any entry was active. File selections and pins are combined; showing all files wins over filtering, and the real path's saved sort takes precedence. Unavailable folders remain registered. Saved context guides remain accessible; colliding guide IDs receive a unique suffix instead of overwriting a guide.
- A selected project can contain nested repositories and external Git worktrees. Explicit symbolic links in its file tree can lead outside the project; BOA follows these when you browse them. File contents remain on the Mac until you explicitly copy and share them.
- BOA has no telemetry, hosted project service, embedded AI provider or credential configuration. Codex and Claude Code sessions are reached only through those tools installed on your Mac, after you enable discovery. It runs system Git with argument arrays rather than a shell. Browsing and Git review do not modify the selected repositories.
- The macOS bundle permits HTTP loads in its webview so cleartext image URLs also work. The content security policy allows these remote loads only for images; remote scripts and other remote connections remain blocked.
- **Annotate** prepares source selections or file references for the shared **Context**, with explicit immediate copying also available. The active collection and its ten most recent copied contexts store source excerpts, comments and image snapshots in the private `context-collection.json` file alongside the application configuration, outside Git. Explicit exports contain `context.md` and numbered image snapshots in a newly created destination subfolder. Nothing is sent to a coding session unless you choose Send. Persistent **Context views** remain a separate local navigation feature. Their saved descriptions and optional anchor excerpts can contain source content; keep collection exports and CLI JSON private when the project is private. Older prototypes may have left exports in the local application-data directory; those are not distributed.

## Limits

Text preview supports UTF-8 files up to 8 MiB. Syntax highlighting uses the local Monaco language registry, including JavaScript/TypeScript, Rust, Elixir (`.ex`, `.exs`) and Delphi (`.pas`, `.dpr`, `.dpk`, textual `.dfm` and `.fmx`). Unrecognized text files remain readable as plain text. Binary forms are not converted. Full-image and Markdown-image previews support up to 32 MiB; comparison inputs remain separately limited to 8 MiB. Repository discovery inside an explicitly selected project is bounded to 6 levels / 4,000 directories, with dependency/cache directories excluded. History loads 100 commits per page. Project search is literal, respects ignore files, does not follow symbolic links and is limited to 300 results, 20 matches per file and 10 seconds. Bounds and errors are shown in the interface.

Context storage is bounded: 256 views and 1 MiB in total, 48 KiB per view, up to 256 steps per view and 32 passages per step, and bounded descriptions and anchor excerpts. Source-line coordinates stop at 1,000,000. Oversized or invalid input is rejected rather than silently truncated. Context views explain and reveal source; they do not execute code, build a complete dependency graph or provide a live relationship map.

Unreadable descendants are skipped during discovery and the scan is marked partial; an unreadable project root still reports an error. Merge commit file lists and previews both compare against the first parent. During a Git conflict, both change sections show our index version (empty when deleted on our side) against the current working file, including any conflict markers.

## Quality and contributions

```bash
bun run check:public
bun run verify
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

For browser UI contracts, start `bun run dev` in another terminal, then run:

```bash
bun run test:ui
bun run test:sessions-ui
```

The UI test uses Chrome by default. For a clean environment, run `bunx playwright install chromium` and `BOA_TEST_BROWSER=chromium bun run test:ui`. It uses a mocked Tauri transport with the real Monaco viewer; native Rust tests exercise real disposable Git repositories, configuration and Unix sockets. No ordinary test needs personal projects, credentials or a GitHub account.

Real Codex and Claude Code adapters have opt-in tests that create identified test sessions only in disposable places (`/tmp/boa-cx-live-*` with its own Codex daemon, stopped afterwards, and `/tmp/boa-cl-live`): `BOA_PROVIDER_TESTS=1 cargo test --manifest-path src-tauri/Cargo.toml provider_live -- --ignored --test-threads=1`. Codex turn checks additionally need `BOA_TEST_CODEX_AUTH=1`, which temporarily links your Codex login into that disposable home and removes the link at the end. `BOA_TEST_CODEX_HISTORY_CWD=<dir>` (optionally `BOA_TEST_CODEX_HISTORY_ID=<thread>`) adds a read-only listing check against your default Codex home, without starting its daemon.

The optional ignored live smoke test reads only a folder you explicitly provide through `BOA_SMOKE_PROJECT`. Do not use personal folders to reproduce a bug when a disposable repository is sufficient.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes and [SECURITY.md](SECURITY.md) for reporting a vulnerability. CI runs locked installs, frontend checks/tests, Rust format/tests/Clippy, browser contracts and desktop builds on both Mac architectures. Passing CI is build/test evidence, not proof of notarization or exhaustive native UI certification.

## License

BOA is available under the [MIT License](LICENSE).

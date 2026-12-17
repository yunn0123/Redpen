[English](README.md) | [繁體中文](README.zh-TW.md)

<img src="docs/images/redpen-logo.png" width="96" alt="redpen logo">

# redpen

**Mark up your UI on the screenshot. Your coding agent sees exactly what you mean.**

Typing "move the button up a bit and make overdue red" leaves your agent guessing. Which button? Up where? Which "overdue"?
With redpen you paste a screenshot into VS Code and draw the change: copy a piece, move it, cover the old spot, point with an arrow, and write a note. Then hand it to your agent in two clicks.

Free, offline, and local. No account, API key, or setup.

## Why redpen

### 1. Explain it on the picture, so you and your AI both get it at a glance

Grab a piece of the screen, drag it where it belongs, cover where it used to be, and add an arrow and a note. The picture shows what you want, so you don't have to describe it in words.

![Copy a region, move it, cover the old spot, draw an arrow, and add a note](docs/images/redpen-move.gif)

### 2. Change many things at once, and give the AI their exact positions

Mark every change in one go. Each mark becomes a numbered request with its own position on the screen. You and the agent no longer need to agree on what "the header" or "the status pill" means.

![Annotate a card, outline a column, and write new text right on the screen](docs/images/redpen-multi.gif)

### 3. Export once, copy the prompt, and your agent does the comparing

**Export** saves a single SVG into your project folder. It holds the original screenshot, your edited version, and every numbered note with its coordinates, so the agent can compare them itself. **Copy handoff prompt** copies a ready-made instruction with the file path. Paste it into Claude Code, Codex, Cursor, or any agent that can read files.

![Export the SVG to the project folder, copy the handoff prompt, and paste it into an agent](docs/images/redpen-handoff.gif)

What the agent receives: your edited screen with numbered marks, plus every request with its position.

![The exported SVG: edited screen with numbered marks and a list of requests with coordinates](docs/images/redpen-export.png)

## Words vs. markup: a real comparison

We asked the same coding agent (Claude Code with Claude Sonnet) to change the same page twice. Both results below are real, unedited output from a single run each.

- **Plain text:** *"In src/index.html: put the new project button up top, make overdue stand out in red, change the status labels to dots, and show when it was last updated near the title."*
- **redpen:** the markup above, handed off with redpen's default prompt.

![Original screen, redpen markup, result from a plain-text request, and result from the redpen SVG](docs/images/redpen-compare.png)

With text only, the agent had to guess. It put the button after the search box, turned the status labels into bare dots, highlighted a whole table row that nobody asked about, and made up "2 hours ago". With the markup, it put the button where it was drawn, kept a label next to each dot, and used the exact text. It also copied the 22 px size of the text mark literally, so check sizes when you draw text.

## Quick start

1. Install [redpen from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=yunn030123.redpen-ui-markup).
2. Press **Shift+Command+P** (macOS) or **Ctrl+Shift+P** (Windows/Linux), type `redpen`, and choose **redpen: Open Canvas**. You can also right-click an image in the Explorer.
3. Paste or drop a screenshot, then mark your changes. Every mark can carry a written request.
4. Click **Export** and save the SVG (the dialog starts in your project folder).
5. Click **Copy handoff prompt** in the notification and paste it into your agent. If the agent can't read local files, attach the SVG as well.

## Tools

| Tool | Shortcut | Use it to |
|---|---|---|
| **Select / Pan** | V / H | Move, resize, and multi-select objects, or move around the canvas. |
| **Annotate** | N | Draw a region and write what should change there. |
| **Cover** | M | Hide something that should go away. The fill color is picked up from the surrounding pixels. |
| **Copy region** | C | Copy part of the screenshot and drag it to its new place. |
| **Arrow** | A | Show where something moves or what a note refers to. |
| **Text** | T | Write new copy directly on the screen. |
| **Icon** | I | Drop one of 82 offline Lucide icons, or sketch your own. |
| **Outline** | R | Highlight a region or a whole column. |
| **Components & motions** | | Attach a component type, or one of 18 motion recipes with live previews and agent-readable specs. |
| **New image** | | Add a movable image with its own request. Resize, rotate, or flip it. |

| Shortcut | Action |
|---|---|
| **Space+drag / ⌘ or Ctrl+scroll / 0** | Pan / Zoom / Fit to view |
| **⌘ or Ctrl+Z / ⌘ or Ctrl+Shift+Z** | Undo / Redo |
| **Enter / Shift+Enter** | Finish input / New line. Chinese IME confirmation stays in the field. |
| **Delete / Backspace** | Delete the selected objects. |

## More you can do

- **Several screenshots on one canvas.** Paste or drop more screens; they line up side by side, and notes can span them. Double-click a background in Select mode to replace or delete it without losing your notes.
- **Reference images in a request.** Paste images into a request, or use its image button. Each request holds up to 8 images, referenced as `[img1]`, `[img2]`, and so on.
- **Pick up where you left off.** Canvases autosave locally and are shared across workspaces. Re-import an exported SVG to keep editing.
- **Your toolbar, your way.** Drag tool buttons to reorder them (or use Alt+Arrow keys) and collapse the drawing tools. redpen remembers your choice.
- **Git-friendly.** When you export into a Git repository, redpen offers to add the SVG to `.gitignore`.
- **Custom handoff prompt.** Edit the prompt in Settings. `{svgPath}` is replaced with the exported file path.

## VS Code commands

Open the Command Palette with **⇧⌘P / Ctrl+Shift+P** and search for `redpen`.

| Command | Action |
|---|---|
| **redpen: Open Canvas** | Start a new canvas. Also available when right-clicking an image in the Explorer. |
| **redpen: Open Recent Canvas** | Browse every locally saved draft, newest first. Use the preview button on a row to see its background. |
| **redpen: Delete Saved Canvases** | Pick drafts to delete permanently, after closing their tabs and confirming. Exported SVGs are kept. |
| **redpen: Show Getting Started** | Open this guide inside VS Code. |

## Update — 0.2.15

- Recent Canvas lists global and legacy workspace drafts together, sorted by last saved time. New canvases use shared global storage, whether a folder is open or not.
- Preview a draft’s first background from the list without changing its saved time. Legacy drafts keep their original paths and autosave support; image cleanup stays scoped to each storage directory.

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)

/** A screenshot-first canvas keeps editing gestures local and sends only small document changes to VS Code. */
import Konva from "konva";
import { motionLibrary } from "../motion";
import { createMotionPreview } from "./motion-preview";
import { toolbarOrder, type ToolbarOrder } from "../toolbar";
import { DEFAULT_HANDOFF_PROMPT, MAX_IMAGE_BYTES, MAX_ITEMS, MAX_PIXELS, MAX_REFERENCES, backgroundOwner, kindNames, moveBackground, parseProject, projectBackgrounds, rectsOverlap, setBackgrounds, selectionRect, type Background, type Item, type Kind, type Project, type Rect } from "../model";
import { iconLibrary, componentLibrary, toolbarIcons } from "./library";
import { insertColor, rgbText, rgbToHex, type Rgb } from "../color";
import "./editor.css";

declare global { interface Window { acquireVsCodeApi: () => { postMessage: (message: unknown) => void } } }
type Tool = "select" | "pan" | "eyedropper" | Kind;
type Point = { x: number; y: number };
const host = window.acquireVsCodeApi();
/** Icons are fixed markup; user-supplied content is always assigned through textContent or value. */
function icon(name: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${toolbarIcons[name] ?? ""}"/></svg>`;
}

function action(id: string, label: string, glyph: string): string {
  return `<button id="${id}" class="icon-action" aria-label="${label}" title="${label}" data-tooltip="${label}">${icon(glyph)}</button>`;
}

const tools: [Tool, string, string][] = [
  ["select", "Select", "V"], ["pan", "Pan", "H"], ["note", "Annotate", "N"], ["cover", "Cover", "M"],
  ["crop", "Copy region", "C"], ["arrow", "Arrow", "A"], ["text", "Text", "T"], ["stamp", "Icon", "I"], ["outline", "Outline", "R"],
  ["eyedropper", "Eyedropper", "E"],
];
const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <div class="floating-toolbars"><div id="drawing-tools" class="toolbar toolbar-left" role="toolbar" aria-label="Canvas tools">${tools.map(([id, label, key]) => `<button data-tool="${id}" title="${label} (${key})" aria-label="${label}" aria-pressed="false">${icon(id)}<span>${label}</span></button>`).join("")}
    <button id="components" aria-label="Components & motions">${icon("components")}<span>Components & motions</span></button><button id="new-image" aria-label="New image">${icon("image")}<span>New image</span></button><button id="settings-open" aria-label="Settings">${icon("settings")}<span>Settings</span></button><button id="collapse-tools" aria-label="Collapse drawing tools" aria-pressed="false" title="Collapse drawing tools">${icon("collapse")}</button></div><div id="right-panel"><div class="toolbar toolbar-right" role="toolbar" aria-label="Canvas actions"><button id="undo" title="Undo (⌘/Ctrl Z)" aria-label="Undo">${icon("undo")}</button><button id="redo" title="Redo (⌘/Ctrl Shift Z)" aria-label="Redo">${icon("redo")}</button><button id="import" aria-label="Import">${icon("upload")}<span>Import</span></button><button id="export" class="primary" aria-label="Export for Agent">${icon("export")}<span>Export</span></button><button id="export-here" aria-label="Export to current folder">${icon("exportHere")}</button><button id="toggle-sidebar" aria-label="Show requests" aria-expanded="false">${icon("sidebar")}</button></div></div></div>
  <main><section class="workspace" aria-label="Screenshot canvas">
    <div class="canvas-hint" id="hint">Draw a region and describe what you want to change</div>
    <div id="canvas" tabindex="0" role="application" aria-label="Screenshot editor. Use tools to select regions, arrow keys to move selected objects, and Delete to remove them."></div>
    <div id="restoring" role="status">Restoring canvas…</div>
    <div id="empty" hidden><span class="empty-icon">${icon("crop")}</span><h2>Paste your screenshot</h2><p>Drop an image here or press ⌘ V / Ctrl V to paste.<br>Start editing right away. Export when you are ready.</p><button id="empty-import">Or choose an image file</button></div>
    <div class="zoom-controls"><button id="zoom-out" aria-label="Zoom out">${icon("minus")}</button><span id="zoom" aria-live="polite">100%</span><button id="zoom-in" aria-label="Zoom in">${icon("plus")}</button><span class="divider"></span><button id="fit" title="Fit to view (0)" aria-label="Fit to view">${icon("fit")}</button></div>
  <div id="comment-markers" aria-label="Canvas comments"></div>
    <section id="comment-popover" role="dialog" aria-modal="false" aria-labelledby="popover-title" hidden>
      <div class="popover-heading"><strong id="popover-title" role="button" tabindex="0" aria-label="Move comment" title="Drag or use arrow keys to move"></strong><button id="popover-close" aria-label="Close comment">${icon("close")}</button></div>
      <label for="popover-comment">Request<textarea id="popover-comment" maxlength="8000" rows="2" placeholder="Describe what should change…"></textarea></label>
      <div id="popover-references" class="reference-list"></div>
      <div class="request-actions">${action("popover-add-library", "Components & motions", "components")}${action("popover-add-reference", "Add reference image", "image")}${action("popover-details", "More options", "sidebar")}</div>
    </section>
    <div id="color-loupe" aria-hidden="true" hidden><span class="color-swatch"></span><code></code></div>
    <section id="color-sample" role="dialog" aria-modal="false" aria-label="Sampled color" hidden>
      <div class="color-sample-body"><span id="color-sample-swatch" class="color-swatch"></span><div class="color-values">
        <button id="copy-hex" class="color-value" aria-label="Copy HEX" title="Copy HEX"><code id="color-hex"></code><span id="copy-state">Copied</span></button>
        <button id="copy-rgb" class="color-value secondary" aria-label="Copy RGB" title="Copy RGB"><code id="color-rgb"></code>${icon("copy")}</button>
      </div><button id="color-sample-close" aria-label="Close sampled color">${icon("close")}</button></div>
      <div class="color-sample-actions"><button id="insert-color" class="primary"></button><button id="apply-color" aria-label="Recolor selection" title="Recolor the selected annotation">${icon("eyedropper")}</button></div>
    </section>
  </section><aside id="sidebar" aria-label="Requests" hidden><div class="aside-heading"><h2>Requests</h2><div class="request-heading-actions"><span id="save-status" role="img" aria-label="Saved" title="Saved">${icon("saved")}</span><span id="save-hint" class="sr-only" aria-live="polite">Saved</span><button id="add-comment" aria-label="Add general request" title="Add a request without a specific location">${icon("plus")}</button><span id="count">0</span></div></div><p id="selection-summary" hidden></p><button id="delete-many" hidden>Delete selected objects</button><section id="background-actions" hidden><p id="background-hint">Background selected. Drag it to move it together with its annotations; backgrounds cannot overlap. Annotations remain when it is replaced or deleted.</p><button id="replace-background">Replace background</button><button id="delete-background">Delete background</button></section>
    <section id="inspector" hidden><div class="inspector-heading"><strong id="selection-title"></strong><button id="delete" class="danger" title="Delete object" aria-label="Delete object">${icon("trash")}</button></div>
      <div id="image-actions" hidden><button id="rotate-image">Rotate 90°</button><button id="flip-image-x">Flip horizontal</button><button id="flip-image-y">Flip vertical</button></div>
      <label id="text-label" hidden>Display text<input id="display-text" maxlength="2000"></label>
      <label id="font-label" hidden>Font size (⌘/Ctrl + / −)<input id="font-size" type="number" min="8" max="200" step="2" value="22"></label>
      <label id="stamp-label" hidden>Icon<select id="stamp"><option value="placeholder">Gray circle (icon placeholder)</option><option value="+">＋ Add</option><option value="✓">✓ Done</option><option value="×">× Close</option><option value="!">! Alert</option><option value="?">? Help</option><option value="★">★ Star</option>${iconLibrary.map(entry => `<option value="icon:${entry.id}">${entry.name}</option>`).join("")}</select></label>
      <section id="sketch-panel" hidden><label>Sketch an icon<canvas id="sketch" width="200" height="160" aria-label="Icon sketch area"></canvas></label><button id="sketch-clear">Clear strokes</button><small>You can also describe the icon in the request below.</small></section>
      <div class="request-heading"><label for="comment">Request</label><label id="color-label" title="Object color"><span class="sr-only">Color</span><input id="color" type="color" value="#f35e5e" aria-label="Object color"></label></div><textarea id="comment" aria-describedby="save-hint" maxlength="8000" rows="5" placeholder="For example: Show a + button on hover. Clicking it adds an editable item."></textarea>
      <div id="component-field" class="attachment-field" hidden><span id="component-summary" class="field-hint"></span>${action("change-component", "Change component", "edit")}${action("remove-component", "Remove component", "close")}</div>
      <div id="motion-field" class="attachment-field" hidden><span id="motion-summary" class="field-hint"></span>${action("change-motion", "Change motion", "edit")}${action("remove-motion", "Remove motion", "close")}</div>
      <div id="references" class="reference-list"></div><div class="request-actions">${action("add-motion", "Components & motions", "components")}${action("add-reference", "Add reference image", "image")}</div>
    </section><div id="item-list"></div><div id="notes-empty"><span>01</span><p>Give every change a place</p><small>Use Annotate, or select an object on the canvas.</small></div>
    <span id="filename" class="sr-only">Original preserved. Export when ready.</span></aside></main>
  <dialog id="image-dialog" aria-labelledby="image-dialog-title"><div class="library-heading"><h2 id="image-dialog-title">Add an image</h2><button id="image-dialog-close" aria-label="Close image dialog">${icon("close")}</button></div><p>Drop an image here or paste with ⌘ V / Ctrl V. You can move, rotate, and flip it on the canvas.</p><button id="image-file-open" class="primary">Choose an image file</button><input id="image-file" type="file" accept="image/png,image/jpeg,image/webp" hidden></dialog>
  <dialog id="library" aria-labelledby="library-title"><div class="library-heading"><h2 id="library-title"></h2><button id="library-close" aria-label="Close library">${icon("close")}</button></div><div class="library-tabs" role="tablist" aria-label="Library category"><button id="tab-components" role="tab" aria-selected="true" aria-controls="library-results">Components</button><button id="tab-motion" role="tab" aria-selected="false" aria-controls="library-results" tabindex="-1">Motion</button></div><p id="library-help" class="field-hint"></p><label id="motion-category-label" hidden>Motion category<select id="motion-category" aria-label="Motion category"><option value="All">All patterns</option><option value="Interactive">Interactive components</option><option value="Scroll">Scroll-linked effects</option><option value="Basic">Basic effects</option></select></label><input id="library-search" type="search" aria-label="Search components" placeholder="Search by name or purpose"><div id="library-results" role="tabpanel" aria-labelledby="tab-components"></div></dialog>
  <dialog id="settings" aria-labelledby="settings-title"><div class="library-heading"><h2 id="settings-title">Settings</h2><div class="settings-heading-actions">${action("copy-prompt", "Copy handoff prompt", "copy")}<button id="settings-close" aria-label="Close settings">${icon("close")}</button></div></div><label>Copy handoff prompt<textarea id="handoff-prompt" maxlength="4000" rows="7"></textarea></label><p>Use {svgPath} for the exported SVG path. If omitted, the path is appended automatically.</p><div class="settings-actions"><button id="settings-reset">Reset to default</button><button id="settings-save" class="primary">Save</button></div><hr><p>Drag toolbar buttons to reorder within their group, or focus a button and press Alt+Arrow keys. Your order is remembered.</p><button id="reset-toolbar">Reset toolbar order</button><hr><p>Export a single SVG with original, modified, and annotations layers. Use Import to reopen an SVG exported by redpen.</p></dialog>
  <input id="background-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
  <dialog id="reference-dialog" aria-labelledby="reference-dialog-title"><div class="library-heading"><h2 id="reference-dialog-title">Add reference image</h2><button id="reference-dialog-close" aria-label="Close reference image dialog">${icon("close")}</button></div><div id="reference-dropzone" class="image-dropzone" tabindex="0">${icon("image")}<p>Paste with ⌘ V / Ctrl V, or drop an image here.</p></div><button id="reference-file-open">Choose an image file</button></dialog>
  <input id="reference-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
  <dialog id="reference-preview" aria-labelledby="reference-preview-title"><div class="library-heading"><h2 id="reference-preview-title"></h2><button id="reference-preview-close" aria-label="Close reference preview">${icon("close")}</button></div><img id="reference-preview-image" alt=""></dialog>
  <div id="toast" role="status" aria-live="polite" hidden></div>
  <section id="export-check" role="alert" aria-labelledby="export-check-title" hidden><div class="export-check-heading"><strong id="export-check-title"></strong><button id="export-check-close" aria-label="Close empty request list">${icon("close")}</button></div><p>Click one to jump to it and type its request.</p><div id="export-check-list"></div></section>`;

/** Show an item number as a small badge before its name; both parts stay plain text. */
function titled(target: HTMLElement, number: string, name: string): void {
  const badge = document.createElement("span"); badge.className = "title-index"; badge.textContent = number;
  target.replaceChildren(badge, document.createTextNode(name));
}

/** Resolve a fixed editor element once its template has been mounted. */
function el<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }

// Keep Requests attached to its action bar without taking space from the canvas.
el("right-panel").append(el("sidebar"));
el<HTMLButtonElement>("copy-prompt").disabled = true;

const canvas = el<HTMLDivElement>("canvas");
Konva.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
Konva.dragButtons = [0];
const stage = new Konva.Stage({ container: canvas, width: 1, height: 1 });
const layer = new Konva.Layer();
const scene = new Konva.Group();
const overlay = new Konva.Group();
const arrowHandles = new Konva.Group();
/** Canvas selection follows the theme accent token; Konva needs a resolved color string. */
function selectionColor(alpha = ""): string {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--rp-selection").trim();
  return /^#[0-9a-f]{6}$/i.test(color) ? color + alpha : alpha ? "rgba(0,120,212,.12)" : color || "#0078d4";
}
const transformer = new Konva.Transformer({ rotateEnabled: false, flipEnabled: false, keepRatio: false, borderStroke: selectionColor(), anchorStroke: selectionColor(), anchorSize: 8, enabledAnchors: ["top-left", "top-right", "bottom-left", "bottom-right"], boundBoxFunc: (old, next) => Math.abs(next.width) < 8 || Math.abs(next.height) < 8 ? old : next });
overlay.add(transformer, arrowHandles);
layer.add(scene, overlay);
stage.add(layer);
let project: Project | undefined;
let screenshot: HTMLImageElement | undefined;
let imageUri = "";
let loadGeneration = 0;
let selectedId: string | undefined;
let selectedIds = new Set<string>();
let backgroundSelected: string | undefined;
let replacingBackground: string | undefined;
let assets = new Map<string, HTMLImageElement>();
let marquee: { start: Point; current: Point; preview: Konva.Rect; additive: boolean } | undefined;
let moving: { anchor: string; start: Point; positions: Map<string, Point> } | undefined;
let tool: Tool = "note";
// Selection handles stay active; only a new gesture on empty canvas resumes creation.
let repeatTool: Tool | undefined;
let revision = 0;
let pendingComponent: string | undefined;
let pendingMotion: string | undefined;
let libraryTarget: string | undefined;
let libraryMode: "components" | "motion" = "components";
let motionCleanups: (() => void)[] = [];
function disposeMotionPreviews(): void { motionCleanups.forEach(dispose => dispose()); motionCleanups = []; }
let handoffPrompt = DEFAULT_HANDOFF_PROMPT;
let stroke: { id: string; pointerId: number; points: number[] } | undefined;
let gesture: { start: Point; current: Point; preview: Konva.Shape; kind: Kind; background?: Background } | undefined;
let pan: { start: Point; origin: Point } | undefined;
let sample: { rgb: Rgb; point: Point } | undefined;
let space = false;
let copyTimer: ReturnType<typeof setTimeout>;
let scratchDraft = true;
let toastTimer: ReturnType<typeof setTimeout>;
let exporting = false;
let fatal = false;
let popoverId: string | undefined;
let popoverPosition: Point | undefined;
let popoverDrag: { pointerId: number; start: Point; origin: Point } | undefined;
let popoverTimer: ReturnType<typeof setTimeout> | undefined;
const commentMarkers = new Map<string, HTMLButtonElement>();

/** Keep transient feedback readable without interrupting a canvas gesture. */
function toast(message: string): void {
  el("toast").textContent = `redpen: ${message}`;
  el("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el("toast").hidden = true; }, 6000);
}

function saveStatus(state: "saving" | "saved" | "unsaved" | "error"): void {
  const label = state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? "Save failed — keep this tab open" : "Unsaved changes. Press ⌘/Ctrl S to save";
  const status = el("save-status"); status.innerHTML = icon(state === "saving" ? "saving" : state === "saved" ? "saved" : "save");
  status.dataset.state = state; status.title = label; status.setAttribute("aria-label", label); el("save-hint").textContent = label;
}

/** Read the selected object from the current draft rather than retaining stale references. */
function selected(): Item | undefined { return project?.items.find(item => item.id === selectedId); }

/** Keep single-item editing and multi-selection consistent without retaining stale item references. */
function selectItems(ids: Iterable<string>): void {
  selectedIds = new Set(ids);
  selectedId = selectedIds.size === 1 ? [...selectedIds][0] : undefined;
  backgroundSelected = undefined;
}

/** Image transforms preserve the center and store the resulting axis-aligned footprint. */
function transformImage(action: "rotate" | "flipX" | "flipY"): void {
  flushFields();
  const item = selected();
  if (!item || !["image", "crop"].includes(item.kind) || fatal) return;
  if (action === "rotate") {
    const width = item.width, height = item.height;
    item.x += (width - height) / 2; item.y += (height - width) / 2;
    item.width = height; item.height = width; item.rotation = ((item.rotation ?? 0) + 90) % 360;
  } else item[action] = !item[action];
  commit();
}

/** Preview normalized icon strokes so resizing the canvas icon also scales the drawing. */
function drawSketch(): void {
  const surface = el<HTMLCanvasElement>("sketch"), ctx = surface.getContext("2d")!;
  ctx.clearRect(0, 0, surface.width, surface.height);
  if (!(selected()?.strokes?.length || stroke)) {
    ctx.fillStyle = "#d1d5db"; ctx.beginPath(); ctx.arc(100, 80, 72, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = selected()?.color ?? "#f35e5e"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const points of [...(selected()?.strokes ?? []), ...(stroke ? [stroke.points] : [])]) {
    ctx.beginPath();
    points.forEach((point, i) => { if (i % 2 === 0) { if (i === 0) ctx.moveTo(point * 200, points[i + 1] * 160); else ctx.lineTo(point * 200, points[i + 1] * 160); } });
    ctx.stroke();
  }
}

/** Commit a complete pen gesture as one undo step; cancellation discards only the unfinished stroke. */
function endStroke(save: boolean): void {
  if (!stroke) return;
  const pending = stroke; stroke = undefined;
  const item = selected();
  if (save && item?.id === pending.id && !fatal) {
    item.strokes = [...(item.strokes ?? []), pending.points]; item.text = "placeholder";
    commit();
  } else drawSketch();
}

/** Keep font changes in document history while preserving the active text field's caret. */
function changeFontSize(size: number): void {
  const item = selected();
  if (!item || item.kind !== "text" || fatal) return;
  if (!Number.isFinite(size)) { toast("Enter a font size from 8 to 200."); return; }
  item.fontSize = Math.max(8, Math.min(200, Math.round(size)));
  commit();
}

/** Open one searchable catalog; choosing a result arms the next canvas gesture. */
function openLibrary(mode: "components" | "motion" = "components", itemId?: string): void {
  flushFields();
  libraryMode = mode; libraryTarget = itemId;
  el("library-title").textContent = "Components & motions";
  el<HTMLInputElement>("library-search").value = "";
  renderLibrary();
  el<HTMLDialogElement>("library").showModal();
  el("library-search").focus();
}

/** Render trusted local vector previews and search component names and descriptions. */
function renderLibrary(): void {
  disposeMotionPreviews();
  const query = el<HTMLInputElement>("library-search").value.trim().toLowerCase();
  const results = el("library-results"); results.replaceChildren();
  for (const mode of ["components", "motion"] as const) {
    const tab = el<HTMLButtonElement>(`tab-${mode}`); tab.setAttribute("aria-selected", String(mode === libraryMode)); tab.tabIndex = mode === libraryMode ? 0 : -1;
  }
  results.setAttribute("aria-labelledby", `tab-${libraryMode}`);
  el("library-help").textContent = libraryMode === "motion" ? "Preview an effect, then add it to the selected object or draw a new region. Exports include a readable motion recipe." : libraryTarget ? "Choose a component for this request." : "Choose a component, then draw a region for your request.";
  el("library-search").setAttribute("aria-label", libraryMode === "motion" ? "Search motion" : "Search components");
  el("motion-category-label").hidden = libraryMode !== "motion";
  if (libraryMode === "motion") { renderMotionLibrary(query); return; }
  const entries = componentLibrary.map(entry => ({ name: entry.name, description: entry.description, preview: entry.skeleton, value: entry.name }));
  for (const entry of entries.filter(entry => `${entry.name} ${entry.description}`.toLowerCase().includes(query))) {
    const button = document.createElement("button");
    button.className = "library-card";
    button.innerHTML = `<svg viewBox="0 0 160 72" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${entry.preview}</svg>`;
    const name = document.createElement("strong"); name.textContent = entry.name;
    const description = document.createElement("small"); description.textContent = entry.description;
    button.append(name, description);
    button.addEventListener("click", () => {
      el<HTMLDialogElement>("library").close();
      const item = project?.items.find(item => item.id === libraryTarget);
      if (item) { item.component = entry.value; setTool("select"); selectItems([item.id]); commit(); canvas.focus(); return; }
      setTool("note");
      pendingComponent = entry.value; el("hint").textContent = `${entry.name}: Draw a region for this component, then describe its behavior`;
      canvas.focus();
    });
    results.append(button);
  }
  if (!results.childElementCount) results.textContent = "No matches. Try another keyword.";
}

/** Finite local previews complement the complete text recipe sent to the agent. */
function renderMotionLibrary(query: string): void {
  const results = el("library-results");
  const category = el<HTMLSelectElement>("motion-category").value;
  for (const motion of motionLibrary.filter(entry => (category === "All" || entry.category === category) && `${entry.name} ${entry.description} ${entry.keywords ?? ""}`.toLowerCase().includes(query))) {
    const card = document.createElement("section"); card.className = "motion-card";
    const heading = document.createElement("h3"); heading.textContent = motion.name;
    const description = document.createElement("p"); description.textContent = motion.description;
    card.dataset.motion = motion.id;
    const widget = createMotionPreview(motion);
    if (widget.dispose) motionCleanups.push(widget.dispose);
    const timing = document.createElement("small"); timing.textContent = `${motion.category}, ${motion.duration ? `${motion.duration}ms` : "Scroll-linked, no fixed duration"}`;
    const trigger = document.createElement("small"); trigger.textContent = motion.trigger;
    const preview = document.createElement("button"); preview.textContent = widget.label ?? "Play preview"; preview.setAttribute("aria-label", `Preview ${motion.name}`);
    if (widget.play) preview.addEventListener("click", widget.play);
    const use = document.createElement("button"); use.className = "primary"; use.textContent = "Add to request"; use.setAttribute("aria-label", `Use ${motion.name}`);
    use.addEventListener("click", () => {
      flushFields(); el<HTMLDialogElement>("library").close();
      const item = selected();
      if (item) {
        item.motion = motion.id; item.comment ||= `Apply ${motion.name} to this element.`;
        if (popoverId === item.id) el<HTMLTextAreaElement>("popover-comment").value = item.comment;
        commit(); showSidebar(true); el("comment").focus();
      } else {
        setTool("note"); pendingMotion = motion.id; el("hint").textContent = `${motion.name}: Draw the region that should animate`; canvas.focus();
      }
    });
    const actions = document.createElement("div"); actions.className = "motion-actions"; if (widget.play) actions.append(preview); actions.append(use);
    card.append(widget.element, heading, description, timing, trigger, actions); results.append(card);
  }
  if (!results.childElementCount) results.textContent = "No matches. Try another keyword.";
}

/** Commit complete gestures as one native undo step; pointer motion stays out of document history. */
function commit(): void {
  if (!project || fatal) return;
  saveStatus("saving");
  host.postMessage({ type: "edit", project: structuredClone(project), revision: ++revision });
  render();
}

/** Save edited fields before selection, export, or keyboard commands read the current draft. */
function flushFields(): void {
  savePopover();
  const item = selected();
  if (!item || fatal) return;
  const comment = el<HTMLTextAreaElement>("comment").value;
  const text = item.kind === "text" ? el<HTMLInputElement>("display-text").value : item.text;
  if (item.comment !== comment || item.text !== text) { item.comment = comment; item.text = text; commit(); }
}

/** Keep sidebar visibility explicit; closing it never discards pending requests. */
function showSidebar(visible: boolean): void {
  el("sidebar").hidden = !visible;
  el("right-panel").classList.toggle("requests-open", visible);
  const button = el("toggle-sidebar");
  button.setAttribute("aria-expanded", String(visible));
  button.setAttribute("aria-label", visible ? "Hide requests" : "Show requests");
  button.title = button.dataset.tooltip = visible ? "Hide requests" : "Show requests";
}

/** Collapse is a remembered preference; hover and keyboard focus temporarily reveal every tool. */
function collapseTools(collapsed: boolean): void {
  el("drawing-tools").classList.toggle("is-collapsed", collapsed);
  const button = el("collapse-tools");
  button.setAttribute("aria-pressed", String(collapsed));
  button.setAttribute("aria-label", collapsed ? "Keep drawing tools expanded" : "Collapse drawing tools");
  button.title = button.dataset.tooltip = collapsed ? "Keep drawing tools expanded" : "Collapse drawing tools";
}

type ReferenceTarget = { itemId: string; fieldId: string; start: number; end: number; count: number };
let referencePicker: ReferenceTarget | undefined;
let referencePending: ReferenceTarget | undefined;

/** Resolve each attachment against the request that owns the text, including hover previews. */
function referenceTarget(fieldId: string): ReferenceTarget | undefined {
  const item = project?.items.find(item => item.id === (fieldId === "popover-comment" ? popoverId : selectedId));
  if (!item) return;
  const field = el<HTMLTextAreaElement>(fieldId);
  return { itemId: item.id, fieldId, start: field.selectionStart, end: field.selectionEnd, count: item.references?.length ?? 0 };
}

/** Hold edits briefly while a new asset is stored so an older edit cannot drop its attachment. */
function finishReference(success = false): void {
  const target = referencePending;
  referencePending = undefined; app.inert = false; app.removeAttribute("aria-busy");
  if (!target) return;
  if (target.fieldId === "popover-comment" && popoverId === target.itemId) openPopover(target.itemId, true);
  if ((target.fieldId === "popover-comment" ? popoverId : selectedId) === target.itemId) {
    const field = el<HTMLTextAreaElement>(target.fieldId); field.focus();
    const length = project?.items.find(item => item.id === target.itemId)?.references?.at(-1)?.id.toString().length ?? 1;
    const caret = success ? target.start + length + 5 : target.end;
    field.setSelectionRange(success ? caret : target.start, caret);
  }
}

/** Build safe local thumbnails; references stay outside the editable screenshot. */
function renderReferences(containerId: string, buttonId: string, item?: Item): void {
  const container = el(containerId); container.replaceChildren();
  el<HTMLButtonElement>(buttonId).disabled = !item || (item.references?.length ?? 0) >= MAX_REFERENCES;
  for (const reference of item?.references ?? []) {
    const row = document.createElement("div"); row.className = "reference-row";
    const preview = document.createElement("button"); preview.className = "reference-preview";
    preview.setAttribute("aria-label", `Preview reference img${reference.id}`);
    const image = document.createElement("img"); image.src = assets.get(reference.asset)?.src ?? ""; image.alt = "";
    const label = document.createElement("span"); label.textContent = `[img${reference.id}]`;
    preview.append(image, label);
    preview.addEventListener("mousedown", event => event.preventDefault());
    preview.addEventListener("click", () => {
      flushFields();
      const image = el<HTMLImageElement>("reference-preview-image"); image.src = assets.get(reference.asset)?.src ?? "";
      image.alt = `Reference img${reference.id}`; el("reference-preview-title").textContent = `[img${reference.id}]`;
      el<HTMLDialogElement>("reference-preview").showModal();
    });
    const remove = document.createElement("button"); remove.className = "danger"; remove.innerHTML = icon("trash");
    remove.setAttribute("aria-label", `Remove reference img${reference.id}`);
    remove.addEventListener("mousedown", event => event.preventDefault());
    remove.addEventListener("click", () => {
      flushFields();
      const current = project?.items.find(entry => entry.id === item!.id);
      if (!current) return;
      current.references = current.references?.filter(entry => entry.id !== reference.id);
      current.comment = current.comment.replaceAll(`[img${reference.id}]`, "");
      if (popoverId === current.id) el<HTMLTextAreaElement>("popover-comment").value = current.comment;
      commit();
      el(containerId === "popover-references" ? "popover-add-reference" : "add-reference").focus();
    });
    row.append(preview, remove); container.append(row);
  }
}

/** Save a floating request through the same document history as the sidebar. */
function savePopover(): void {
  const item = project?.items.find(entry => entry.id === popoverId);
  if (!item || fatal) return;
  const value = el<HTMLTextAreaElement>("popover-comment").value;
  if (item.comment === value) return;
  item.comment = value;
  if (selectedId === item.id) el<HTMLTextAreaElement>("comment").value = value;
  commit();
}

/** Close without losing text; Escape and the close button share this path. */
function closePopover(): void {
  clearTimeout(popoverTimer);
  savePopover();
  popoverId = undefined; popoverPosition = undefined; popoverDrag = undefined;
  el("comment-popover").hidden = true;
  commentMarkers.forEach(button => button.setAttribute("aria-expanded", "false"));
}

/** Delay dismissal so the pointer can cross from a marker into its editable card. */
function deferPopoverClose(): void {
  clearTimeout(popoverTimer);
  popoverTimer = setTimeout(() => {
    if (!popoverDrag && !referencePending && !referencePicker && !el<HTMLDialogElement>("reference-preview").open && !el("comment-popover").contains(document.activeElement)) closePopover();
  }, 250);
}

/** Hover previews never steal keyboard focus or replace text being actively composed. */
function openPopover(id: string, focus = false): void {
  if (fatal || gesture || pan || moving || marquee || space) return;
  const field = el<HTMLTextAreaElement>("popover-comment");
  if (!focus && tool !== "select") return;
  if (!focus && document.activeElement?.matches("input, textarea, select")) return;
  if (!focus && popoverId !== id && el("comment-popover").contains(document.activeElement)) return;
  clearTimeout(popoverTimer);
  if (popoverId !== id) {
    flushFields();
    popoverId = id; popoverPosition = undefined;
    const item = project?.items.find(entry => entry.id === id);
    if (!item) { closePopover(); return; }
    field.value = item.comment;
  }
  el("comment-popover").hidden = false;
  renderComments();
  if (focus) field.focus();
}

/** Anchor HTML comments to screenshot coordinates while keeping controls at a readable screen size. */
function positionComments(): void {
  const scale = scene.scaleX();
  const nodes = new Map(scene.getChildren().map(node => [node.id(), node]));
  for (const item of project?.items ?? []) {
    const button = commentMarkers.get(item.id);
    if (!button) continue;
    const node = nodes.get(item.id);
    const x = scene.x() + ((node?.x() ?? item.x) + Math.max(0, item.width)) * scale;
    const y = scene.y() + ((node?.y() ?? item.y) + Math.min(0, item.height)) * scale - 32;
    button.style.left = `${x}px`; button.style.top = `${y}px`;
    button.hidden = x < 0 || y < 0 || x > stage.width() - 42 || y > stage.height() - 28;
    button.setAttribute("aria-expanded", String(popoverId === item.id));
    if (popoverId !== item.id) continue;
    const popup = el("comment-popover");
    const width = popup.offsetWidth, height = popup.offsetHeight;
    const left = x + 48 + width <= stage.width() - 8 ? x + 48 : x - width - 8;
    const position = {
      x: Math.max(8, Math.min(stage.width() - width - 8, popoverPosition?.x ?? left)),
      y: Math.max(popoverPosition ? 8 : 72, Math.min(stage.height() - height - 8, popoverPosition?.y ?? y)),
    };
    if (popoverPosition) popoverPosition = position;
    popup.style.left = `${position.x}px`; popup.style.top = `${position.y}px`;
  }
}

/** Reuse marker buttons across edits to preserve pointer and keyboard focus. */
function renderComments(): void {
  const items = project?.items ?? [];
  el("comment-markers").classList.toggle("drawing-active", tool !== "select" || space);
  for (const [id, button] of commentMarkers) {
    if (!items.some(item => item.id === id && item.kind !== "comment")) { button.remove(); commentMarkers.delete(id); }
  }
  items.forEach((item, index) => {
    if (item.kind === "comment") return;
    let button = commentMarkers.get(item.id);
    if (!button) {
      button = document.createElement("button");
      button.className = "comment-marker"; button.dataset.itemId = item.id;
      button.innerHTML = `${icon("note")}<span></span>`;
      button.setAttribute("aria-controls", "comment-popover");
      button.addEventListener("mouseenter", () => openPopover(item.id));
      button.addEventListener("mouseleave", deferPopoverClose);
      button.addEventListener("focus", () => openPopover(item.id));
      button.addEventListener("click", () => openPopover(item.id, true));
      commentMarkers.set(item.id, button); el("comment-markers").append(button);
    }
    button.tabIndex = tool === "select" && !space ? 0 : -1;
    button.querySelector("span")!.textContent = String(index + 1);
    button.setAttribute("aria-label", `Comment ${index + 1}: ${item.component ?? kindNames[item.kind]}`);
  });
  const item = items.find(entry => entry.id === popoverId);
  if (!item) { popoverId = undefined; el("comment-popover").hidden = true; }
  else {
    titled(el("popover-title"), String(items.indexOf(item) + 1), item.component ?? kindNames[item.kind]);
    if (document.activeElement !== el("popover-comment")) el<HTMLTextAreaElement>("popover-comment").value = item.comment;
  }
  renderReferences("popover-references", "popover-add-reference", item);
  positionComments();
}

/** The inspector and list expose all annotations to keyboard and assistive technology users. */
function renderInspector(): void {
  const item = selected();
  renderColorSample();
  el("count").textContent = String(project?.items.length ?? 0);
  el("notes-empty").hidden = Boolean(project?.items.length);
  el("inspector").hidden = !item;
  el("selection-summary").hidden = selectedIds.size < 2;
  el("selection-summary").textContent = `${selectedIds.size} objects selected. Drag to move, ⌘/Ctrl-click to deselect.`;
  el("delete-many").hidden = selectedIds.size < 2;
  el("background-actions").hidden = !backgroundSelected;
  el<HTMLButtonElement>("add-comment").disabled = !screenshot;
  el("image-actions").hidden = !item || !["image", "crop"].includes(item.kind);
  if (item) {
    const index = project!.items.indexOf(item) + 1;
    titled(el("selection-title"), String(index).padStart(2, "0"), item.component ? `Component note: ${item.component}` : kindNames[item.kind]);
    el<HTMLTextAreaElement>("comment").value = item.comment;
    el<HTMLInputElement>("display-text").value = item.text;
    el<HTMLInputElement>("color").value = item.color;
    el<HTMLSelectElement>("stamp").value = item.text;
    el("text-label").hidden = item.kind !== "text";
    el("font-label").hidden = item.kind !== "text";
    el<HTMLInputElement>("font-size").value = String(item.fontSize ?? 22);
    el("stamp-label").hidden = item.kind !== "stamp";
    el("sketch-panel").hidden = item.kind !== "stamp";
    if (item.kind === "stamp") drawSketch();
    el("color-label").hidden = ["crop", "image", "comment"].includes(item.kind);
  }
  el("component-field").hidden = !item?.component;
  el("component-summary").textContent = item?.component ?? "";
  el("motion-field").hidden = !item?.motion;
  el("motion-summary").textContent = item?.motion ? `Motion: ${motionLibrary.find(entry => entry.id === item.motion)?.name}` : "No motion specified";
  renderReferences("references", "add-reference", item);
  const list = el("item-list");
  list.replaceChildren();
  project?.items.forEach((entry, index) => {
    const button = document.createElement("button");
    button.className = `item-card${selectedIds.has(entry.id) ? " active" : ""}`;
    button.setAttribute("aria-pressed", String(selectedIds.has(entry.id)));
    const number = document.createElement("span");
    number.className = "item-number";
    const digits = document.createElement("span"); digits.textContent = String(index + 1).padStart(2, "0");
    number.append(digits); number.insertAdjacentHTML("beforeend", icon(entry.kind === "comment" ? "note" : entry.kind));
    const content = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = entry.component ? `Component note: ${entry.component}` : kindNames[entry.kind];
    const summary = document.createElement("small");
    summary.textContent = entry.comment || iconLibrary.find(icon => `icon:${icon.id}` === entry.text)?.name || entry.text || "Click to add a request";
    content.append(title, summary);
    button.append(number, content);
    // Keep a blur-triggered save from replacing this list entry before its click runs.
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => { setTool("select"); selectItems([entry.id]); render(); el("comment").focus(); el("inspector").scrollIntoView({ block: "nearest" }); });
    list.append(button);
  });
}

/** Build screenshot-space nodes; only copied regions share the original decoded image. */
function makeNode(item: Item, index: number): Konva.Group | Konva.Shape {
  const base = { x: item.x, y: item.y, width: item.width, height: item.height, id: item.id };
  switch (item.kind) {
    case "outline": return new Konva.Rect({ ...base, stroke: item.color, strokeWidth: 2 });
    case "cover": return new Konva.Rect({ ...base, fill: item.color });
    case "comment": return new Konva.Group(base);
    case "image":
    case "crop": {
      const group = new Konva.Group(base);
      const rotation = item.rotation ?? 0;
      const width = rotation % 180 ? item.height : item.width, height = rotation % 180 ? item.width : item.height;
      group.add(new Konva.Image({ image: item.asset ? assets.get(item.asset)! : screenshot!, x: item.width / 2, y: item.height / 2,
        offsetX: width / 2, offsetY: height / 2, width, height, rotation, scaleX: item.flipX ? -1 : 1, scaleY: item.flipY ? -1 : 1,
        ...(item.kind === "crop" ? { crop: item.source! } : {}) }));
      return group;
    }
    case "arrow": return new Konva.Arrow({ x: item.x, y: item.y, id: item.id, points: [0, 0, item.width, item.height], stroke: item.color, fill: item.color, strokeWidth: 3, pointerLength: 12, pointerWidth: 12, hitStrokeWidth: 18 });
    case "text": return new Konva.Text({ ...base, text: item.text || "Text", fill: item.color, fontSize: item.fontSize ?? 22, align: "center", verticalAlign: "middle", fontFamily: "sans-serif", lineHeight: 1.3, wrap: "word" });
    case "stamp": {
      if (item.text === "placeholder") {
        const group = new Konva.Group(base);
        if (!item.strokes?.length) group.add(new Konva.Circle({ x: item.width / 2, y: item.height / 2, radius: Math.min(item.width, item.height) / 2, fill: "#d1d5db" }));
        for (const points of item.strokes ?? []) group.add(new Konva.Line({ points: points.map((p, i) => p * (i % 2 ? item.height : item.width)), stroke: item.color, strokeWidth: 2, lineCap: "round", lineJoin: "round" }));
        return group;
      }
      const entry = iconLibrary.find(entry => `icon:${entry.id}` === item.text);
      if (entry) {
        const group = new Konva.Group(base);
        const scale = Math.min(item.width, item.height) / 28;
        group.add(new Konva.Path({ data: entry.path, x: (item.width - 24 * scale) / 2, y: (item.height - 24 * scale) / 2, scaleX: scale, scaleY: scale, stroke: item.color, strokeWidth: 2, lineCap: "round", lineJoin: "round" }));
        return group;
      }
      return new Konva.Text({ ...base, text: item.text, fill: item.color, fontSize: Math.min(item.width, item.height) * .82, align: "center", verticalAlign: "middle", fontFamily: "sans-serif" });
    }
    case "note": {
      const group = new Konva.Group(base);
      group.add(new Konva.Rect({ width: item.width, height: item.height, stroke: item.color, strokeWidth: 2, fill: "rgba(243,94,94,0.035)" }));
      group.add(new Konva.Rect({ x: 0, y: 0, width: 28, height: 24, fill: item.color, cornerRadius: [0, 0, 5, 0] }));
      group.add(new Konva.Text({ x: 0, y: 5, width: 28, text: String(index + 1), fill: "#ffffff", fontSize: 14, align: "center", fontFamily: "sans-serif" }));
      return group;
    }
  }
}

/** Give arrows independent endpoints; signed deltas allow reversing direction without changing the draft format. */
function showSelection(node?: Konva.Group | Konva.Shape): void {
  transformer.nodes([]);
  arrowHandles.destroyChildren();
  transformer.enabledAnchors(selectedIds.size > 1 ? [] : ["top-left", "top-right", "bottom-left", "bottom-right"]);
  if (tool !== "select" || space || fatal) return;
  if (selectedIds.size > 1) { transformer.nodes(scene.getChildren().filter(child => selectedIds.has(child.id()))); return; }
  if (!node) return;
  if (!(node instanceof Konva.Arrow)) { transformer.nodes([node]); return; }
  const points = node.points();
  for (const endpoint of [0, 2]) {
    const handle = new Konva.Circle({ x: node.x() + points[endpoint], y: node.y() + points[endpoint + 1], radius: 6 / scene.scaleX(), fill: "#ffffff", stroke: selectionColor(), strokeWidth: 2 / scene.scaleX(), draggable: true });
    handle.on("mousedown touchstart", event => { event.cancelBubble = true; canvas.focus(); });
    handle.on("dragmove", () => {
      const next = node.points().slice();
      next[endpoint] = handle.x() - node.x(); next[endpoint + 1] = handle.y() - node.y();
      node.points(next);
    });
    handle.on("dragend", () => {
      const item = selected();
      if (!item || item.id !== node.id() || fatal) { render(); return; }
      const [x1, y1, x2, y2] = node.points();
      if (Math.hypot(x2 - x1, y2 - y1) < 8) { render(); return; }
      item.x = node.x() + x1; item.y = node.y() + y1;
      item.width = x2 - x1; item.height = y2 - y1;
      commit();
    });
    arrowHandles.add(handle);
  }
}

/** Render document objects; multi-drag updates only node positions until one final undoable commit. */
function render(): void {
  transformer.borderStroke(selectionColor()); transformer.anchorStroke(selectionColor());
  if (!project || !screenshot) return;
  transformer.nodes([]); arrowHandles.destroyChildren();
  scene.destroyChildren();
  for (const entry of backgrounds()) {
    const background = new Konva.Image({ name: "background", backgroundId: entry.id, image: assets.get(entry.asset)!, x: entry.x, y: entry.y, width: entry.width, height: entry.height });
    background.on("dbltap", () => {
      if (tool !== "select" || fatal) return;
      flushFields(); cancelGesture(); selectItems([]); backgroundSelected = entry.id; showSidebar(true); render(); canvas.focus();
    });
    scene.add(background);
    if (backgroundSelected === entry.id) {
      const outline = new Konva.Rect({ x: entry.x, y: entry.y, width: entry.width, height: entry.height, stroke: selectionColor(), strokeWidth: 2 / scene.scaleX(), listening: false });
      arrowHandles.add(outline);
      dragBackground(background, entry, outline);
    }
  }
  project.items.forEach((item, index) => {
    if (item.kind === "comment") return;
    const node = makeNode(item, index);
    node.draggable(tool === "select" && !space && !fatal);
    (node as Konva.Node).on("mousedown touchstart", event => {
      if (tool !== "select" || space || fatal) return;
      const mouse = event.evt as MouseEvent;
      if (mouse.button === 1) return;
      flushFields(); backgroundSelected = undefined;
      if (mouse.metaKey || mouse.ctrlKey) {
        const ids = new Set(selectedIds);
        if (ids.has(item.id)) ids.delete(item.id); else ids.add(item.id);
        selectItems(ids); node.draggable(selectedIds.has(item.id));
      } else if (!selectedIds.has(item.id)) selectItems([item.id]);
      event.cancelBubble = true; canvas.focus(); renderInspector();
      showSelection(selectedId ? scene.getChildren().find(child => child.id() === selectedId) as Konva.Shape : undefined);
    });
    (node as Konva.Node).on("dragstart", () => {
      closePopover();
      moving = { anchor: item.id, start: { x: item.x, y: item.y }, positions: new Map(project!.items.filter(entry => selectedIds.has(entry.id)).map(entry => [entry.id, { x: entry.x, y: entry.y }])) };
    });
    (node as Konva.Node).on("dragmove", () => {
      if (moving?.anchor !== item.id) return;
      const dx = node.x() - moving.start.x, dy = node.y() - moving.start.y;
      for (const child of scene.getChildren()) {
        const origin = moving.positions.get(child.id());
        if (origin && child !== node) child.position({ x: origin.x + dx, y: origin.y + dy });
      }
      showSelection(selectedIds.size === 1 ? node : undefined);
      positionComments();
    });
    (node as Konva.Node).on("dragend transformend", () => {
      if (fatal) return;
      for (const current of project!.items.filter(entry => selectedIds.has(entry.id))) {
        const child = scene.getChildren().find(child => child.id() === current.id);
        if (!child) continue;
        current.x = Math.round(child.x()); current.y = Math.round(child.y());
        if (current.kind !== "arrow") {
          current.width = Math.max(8, Math.round(current.width * child.scaleX()));
          current.height = Math.max(8, Math.round(current.height * child.scaleY()));
        }
      }
      moving = undefined; commit();
    });
    scene.add(node);
  });
  if (!backgroundSelected) showSelection(selectedId ? scene.getChildren().find(child => child.id() === selectedId) as Konva.Shape : undefined);
  renderInspector(); renderComments(); renderExportCheck(); layer.draw();
}

/**
 * Only an already selected background drags, so plain drags on screens keep starting marquee selection.
 * Owned annotations follow live; a drop that would overlap another background snaps back.
 */
function dragBackground(node: Konva.Image, entry: Background, outline: Konva.Rect): void {
  if (tool !== "select" || space || fatal) return;
  node.draggable(true);
  node.on("mouseenter", () => { if (!space) canvas.style.cursor = "move"; });
  node.on("mouseleave", () => { if (!pan) canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair"; });
  let owned: Konva.Node[] = [];
  node.on("dragstart", () => {
    closePopover();
    const all = backgrounds();
    const ids = new Set(project!.items.filter(item => backgroundOwner(all, item)?.id === entry.id).map(item => item.id));
    owned = scene.getChildren().filter(child => ids.has(child.id()));
    owned.forEach(child => child.setAttr("dragOrigin", child.position()));
  });
  node.on("dragmove", () => {
    const dx = node.x() - entry.x, dy = node.y() - entry.y;
    owned.forEach(child => { const origin = child.getAttr("dragOrigin") as Point; child.position({ x: origin.x + dx, y: origin.y + dy }); });
    const blocked = backgrounds().some(other => other.id !== entry.id && rectsOverlap(other, { ...entry, x: node.x(), y: node.y() }));
    outline.setAttrs({ x: node.x(), y: node.y(), stroke: blocked ? "#e5484d" : selectionColor(), dash: blocked ? [8 / scene.scaleX(), 6 / scene.scaleX()] : [] });
    node.opacity(blocked ? .55 : 1);
    canvas.dataset.backgroundBlocked = String(blocked);
    positionComments(); layer.batchDraw();
  });
  node.on("dragend", () => {
    delete canvas.dataset.backgroundBlocked;
    if (!project || !screenshot || fatal) return;
    try { project = moveBackground(project, entry.id, node.x(), node.y(), screenshot.naturalWidth, screenshot.naturalHeight); commit(); }
    catch { toast("Backgrounds cannot overlap. The background moved back."); render(); }
  });
}

/** Native double-click fires after pointer-up selection, so earlier marquee clicks cannot clear it. */
canvas.addEventListener("dblclick", event => {
  if (tool !== "select" || fatal) return;
  stage.setPointersPositions(event);
  const point = stage.getPointerPosition(), node = point ? stage.getIntersection(point) : undefined;
  const id = node?.getAttr("backgroundId") as string | undefined;
  if (!id) return;
  flushFields(); cancelGesture(); selectItems([]); backgroundSelected = id; showSidebar(true); render(); canvas.focus();
});

/** Switch interaction modes while preserving the selected object's requirements. */
function setTool(next: Tool): void {
  flushFields();
  cancelGesture();
  tool = next; repeatTool = undefined;
  if (tool !== "eyedropper") closeColorSample();
  pendingComponent = undefined; pendingMotion = undefined;
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.tool === tool)));
  canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair";
  const hints: Record<Tool, string> = {
    select: "Drag to select, ⌘/Ctrl-click to toggle, Delete to remove. Double-click a background to move, replace or delete it.", pan: "Drag to pan. ⌘/Ctrl + scroll to zoom.",
    note: "Draw a region and describe what you want to change", cover: "Draw a cover, then choose its fill color", crop: "Select a region of the original, then drag the copy to a new position",
    image: "Add an image object", comment: "A general request without a specific location",
    arrow: "Drag an arrow to point to a location or show movement", text: "Click to add text", stamp: "Click to add a placeholder, then describe or sketch the icon in the sidebar", outline: "Draw an outline to highlight an area; no annotation needed",
    eyedropper: "Click the screenshot to sample a color. Select an annotation first to recolor it or add the color to its request.",
  };
  el("hint").textContent = hints[tool];
  render();
}

/** Share the same viewport transform between content and selection handles. */
function viewport(scale: number, position: Point): void {
  scene.scale({ x: scale, y: scale }).position(position);
  overlay.scale({ x: scale, y: scale }).position(position);
  arrowHandles.getChildren().forEach(handle => {
    if (handle instanceof Konva.Circle) handle.radius(6 / scale);
    (handle as Konva.Shape).strokeWidth(2 / scale);
  });
  el("zoom").textContent = `${Math.round(scale * 100)}%`;
  positionComments();
  layer.batchDraw();
}

function backgrounds(): Background[] {
  return project && screenshot ? projectBackgrounds(project, screenshot.naturalWidth, screenshot.naturalHeight) : [];
}

/** Fit every fixed background without changing any screenshot or annotation coordinates. */
function fit(): void {
  const images = backgrounds();
  if (!images.length) return;
  const left = Math.min(0, ...images.map(image => image.x)), top = Math.min(0, ...images.map(image => image.y));
  const width = Math.max(...images.map(image => image.x + image.width)) - left;
  const height = Math.max(...images.map(image => image.y + image.height)) - top;
  const panelWidth = (images.length > 1 || images[0].x !== 0 || images[0].y !== 0) && !el("sidebar").hidden ? el("right-panel").offsetWidth + 16 : 0;
  const visibleWidth = stage.width() - panelWidth;
  const scale = Math.max(.02, Math.min(1, (visibleWidth - 64) / width, (stage.height() - 96) / height));
  viewport(scale, { x: (visibleWidth - width * scale) / 2 - left * scale, y: (stage.height() - height * scale) / 2 - top * scale });
}

/** Zoom around the cursor so the region being inspected stays under the pointer. */
function zoomBy(factor: number, anchor = { x: stage.width() / 2, y: stage.height() / 2 }): void {
  const old = scene.scaleX();
  const scale = Math.max(.02, Math.min(5, old * factor));
  viewport(scale, { x: anchor.x - (anchor.x - scene.x()) * scale / old, y: anchor.y - (anchor.y - scene.y()) * scale / old });
}

/** Convert screen coordinates back to original screenshot pixels before creating geometry. */
function pointer(): Point {
  const point = stage.getPointerPosition() ?? { x: 0, y: 0 };
  return { x: (point.x - scene.x()) / scene.scaleX(), y: (point.y - scene.y()) / scene.scaleY() };
}

/** Keep unfinished drawing previews out of saved drafts and exports. */
function cancelGesture(): void {
  gesture?.preview.destroy(); gesture = undefined; pan = undefined;
  marquee?.preview.destroy(); marquee = undefined; moving = undefined; layer.batchDraw();
}

const sampler = document.createElement("canvas"); sampler.width = sampler.height = 1;
const samplerContext = sampler.getContext("2d", { willReadFrequently: true })!;

/** Read one original screenshot pixel, independent of zoom and of annotations drawn above it. */
function pixelAt(point: Point, offset = 0): Rgb | undefined {
  const background = backgrounds().find(image => point.x >= image.x && point.x <= image.x + image.width && point.y >= image.y && point.y <= image.y + image.height);
  const image = background && assets.get(background.asset);
  if (!background || !image) return;
  try {
    const x = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor((point.x - background.x + offset) * image.naturalWidth / background.width)));
    const y = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor((point.y - background.y + offset) * image.naturalHeight / background.height)));
    samplerContext.clearRect(0, 0, 1, 1);
    samplerContext.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
    const [r, g, b] = samplerContext.getImageData(0, 0, 1, 1).data;
    return { r, g, b };
  } catch { return; }
}

/** Sample a nearby background pixel as a useful initial cover color. */
function backgroundColor(rect: Rect): string {
  const rgb = pixelAt(rect, -1);
  return rgb ? rgbToHex(rgb) : "#ffffff";
}

/** Items whose stroke or fill color is user-editable. */
function colorable(item: Item): boolean { return !["crop", "image", "comment"].includes(item.kind); }

/** Follow the cursor with the color under it so users can aim before clicking. */
function updateLoupe(): void {
  const loupe = el("color-loupe"), screen = stage.getPointerPosition();
  const rgb = screen && !pan && !space ? pixelAt(pointer()) : undefined;
  loupe.hidden = !rgb;
  if (!rgb || !screen) return;
  const hex = rgbToHex(rgb);
  loupe.querySelector<HTMLElement>(".color-swatch")!.style.background = hex;
  loupe.querySelector("code")!.textContent = hex;
  loupe.style.left = `${Math.min(stage.width() - 110, screen.x + 16)}px`; loupe.style.top = `${Math.min(stage.height() - 36, screen.y + 16)}px`;
}

/** Pin the clicked color; the eyedropper stays active so several colors can be compared. */
function pickColor(point: Point): void {
  const rgb = pixelAt(point);
  if (!rgb) { toast("Click on a screenshot to sample its color."); return; }
  sample = { rgb, point };
  el("color-loupe").hidden = true;
  const hex = rgbToHex(rgb), card = el("color-sample");
  el("color-sample-swatch").style.background = hex;
  el("color-hex").textContent = hex; el("color-rgb").textContent = rgbText(rgb);
  copyColor(hex, "hex");
  renderColorSample();
  card.hidden = false;
  const screen = stage.getPointerPosition() ?? { x: 0, y: 0 };
  const left = screen.x + 20 + card.offsetWidth <= stage.width() - 8 ? screen.x + 20 : screen.x - card.offsetWidth - 20;
  card.style.left = `${Math.max(8, left)}px`;
  card.style.top = `${Math.max(72, Math.min(stage.height() - card.offsetHeight - 8, screen.y - 20))}px`;
}

/** Copy is automatic; inserting targets the selected request, and recoloring stays a secondary action. */
function renderColorSample(): void {
  if (el("color-sample").hidden && !sample) return;
  const targets = project?.items.filter(item => selectedIds.has(item.id) && colorable(item)) ?? [];
  const apply = el<HTMLButtonElement>("apply-color"), insert = el<HTMLButtonElement>("insert-color"), item = selected();
  apply.disabled = !targets.length;
  apply.title = targets.length ? `Recolor ${targets.length > 1 ? `${targets.length} selected objects` : "the selected annotation"}` : "Select an annotation to recolor it";
  insert.disabled = !item;
  insert.textContent = item ? `Insert into comment ${project!.items.indexOf(item) + 1}` : "Paste into any comment";
  insert.title = item ? "Insert the HEX at the comment's last cursor position" : "Already copied. Select a request to insert with one click.";
}

function closeColorSample(): void { sample = undefined; el("color-sample").hidden = true; el("color-loupe").hidden = true; }

function copyColor(text: string, kind: "hex" | "rgb"): void {
  host.postMessage({ type: "copyText", text });
  el("copy-state").hidden = kind !== "hex";
  toast(`Copied ${text}`);
}

/** Remember where each request was being edited so a later click on the canvas can insert there. */
let commentCaret: { itemId: string; start: number; end: number } | undefined;
for (const id of ["comment", "popover-comment"]) for (const type of ["keyup", "mouseup", "input", "blur"]) el(id).addEventListener(type, () => {
  const field = el<HTMLTextAreaElement>(id), itemId = id === "popover-comment" ? popoverId : selectedId;
  if (itemId) commentCaret = { itemId, start: field.selectionStart, end: field.selectionEnd };
});

/** Write the HEX into the selected request at its caret, then return focus there for more typing. */
function insertSampledColor(): void {
  flushFields();
  const item = selected();
  if (!sample || !item || fatal) return;
  const caret = commentCaret?.itemId === item.id ? commentCaret : undefined;
  const next = insertColor(item.comment, rgbToHex(sample.rgb), caret?.start, caret?.end);
  if (next.text.length > 8000) { toast("This request is too long to insert more text."); return; }
  item.comment = next.text; commentCaret = { itemId: item.id, start: next.caret, end: next.caret };
  commit();
  const fieldId = el("sidebar").hidden && item.kind !== "comment" ? "popover-comment" : "comment";
  if (fieldId === "popover-comment") openPopover(item.id, true); else showSidebar(true);
  const field = el<HTMLTextAreaElement>(fieldId); field.value = item.comment; field.focus(); field.setSelectionRange(next.caret, next.caret);
  toast(`Inserted ${rgbToHex(sample.rgb)} into comment ${project!.items.indexOf(item) + 1}.`);
}

/** New objects immediately become selected, while their request field accepts typing. */
function addItem(kind: Kind, rect: Rect, sourceBackground?: Background): void {
  if (!project || fatal) return;
  if (project.items.length >= MAX_ITEMS) { toast(`Each draft supports up to ${MAX_ITEMS} objects.`); return; }
  const item: Item = {
    ...rect, id: crypto.randomUUID(), kind, color: kind === "cover" ? backgroundColor(rect) : "#f35e5e",
    text: kind === "text" ? "Text" : kind === "stamp" ? "placeholder" : "", comment: kind === "note" && pendingMotion ? `Apply ${motionLibrary.find(entry => entry.id === pendingMotion)!.name} to this region.` : "",
    ...(kind === "note" && pendingMotion ? { motion: pendingMotion } : {}),
    ...(kind === "text" ? { fontSize: 22 } : {}),
    ...(kind === "note" && pendingComponent ? { component: pendingComponent } : {}),
    ...(kind === "crop" ? { source: sourceBackground ? {
      x: (rect.x - sourceBackground.x) * assets.get(sourceBackground.asset)!.naturalWidth / sourceBackground.width,
      y: (rect.y - sourceBackground.y) * assets.get(sourceBackground.asset)!.naturalHeight / sourceBackground.height,
      width: rect.width * assets.get(sourceBackground.asset)!.naturalWidth / sourceBackground.width,
      height: rect.height * assets.get(sourceBackground.asset)!.naturalHeight / sourceBackground.height,
    } : { ...rect }, ...(sourceBackground ? { asset: sourceBackground.asset } : {}), x: rect.x + 16, y: rect.y + 16 } : {}),
  };
  setTool("select");
  repeatTool = tools.some(([id]) => id === kind) ? kind : undefined;
  project.items.push(item); selectItems([item.id]); commit();
  if (kind === "note" && el("sidebar").hidden) openPopover(item.id, true);
  else {
    showSidebar(true);
    if (kind !== "text") el<HTMLTextAreaElement>("comment").focus();
  }
  if (kind === "text") { el<HTMLInputElement>("display-text").focus(); el<HTMLInputElement>("display-text").select(); }
}

/** Start one creation or panning gesture; selection remains handled by object nodes. */
stage.on("mousedown touchstart", event => {
  closePopover();
  canvas.focus();
  if (!screenshot || !project || fatal) return;
  const mouse = event.evt as MouseEvent;
  if (mouse.button === 2) return;
  const point = pointer();
  if (tool === "pan" || space || mouse.button === 1) {
    event.evt.preventDefault(); pan = { start: stage.getPointerPosition()!, origin: scene.position() }; canvas.style.cursor = "grabbing"; el("color-loupe").hidden = true; return;
  }
  // The selected background handles its own drag instead of starting a marquee.
  if (tool === "select" && backgroundSelected && (event.target as Konva.Node).getAttr("backgroundId") === backgroundSelected) return;
  if (tool === "eyedropper") { event.evt.preventDefault(); flushFields(); pickColor(point); return; }
  if (tool === "select" && repeatTool && !mouse.metaKey && !mouse.ctrlKey && (event.target === stage || event.target.hasName("background"))) {
    setTool(repeatTool); selectItems([]); renderInspector();
  }
  if (tool === "select") {
    if (event.target === stage || event.target.hasName("background")) {
      flushFields(); backgroundSelected = undefined;
      const additive = mouse.metaKey || mouse.ctrlKey;
      if (!additive) selectItems([]);
      const preview = new Konva.Rect({ ...point, width: 0, height: 0, stroke: selectionColor(), strokeWidth: 1 / scene.scaleX(), fill: selectionColor("1a"), listening: false });
      overlay.add(preview); marquee = { start: point, current: point, preview, additive };
      renderInspector(); showSelection();
    }
    return;
  }
  flushFields();
  const sourceBackground = tool === "crop" ? backgrounds().find(background => point.x >= background.x && point.x <= background.x + background.width && point.y >= background.y && point.y <= background.y + background.height) : undefined;
  if (tool === "crop" && !sourceBackground) return;
  if (tool === "text" || tool === "stamp") {
    // Prevent the pointer default from stealing focus back after opening the editor.
    event.evt.preventDefault();
    addItem(tool, { ...point, width: tool === "text" ? 220 : 40, height: tool === "text" ? 70 : 40 }); return;
  }
  const preview = tool === "arrow"
    ? new Konva.Arrow({ points: [point.x, point.y, point.x, point.y], stroke: selectionColor(), fill: selectionColor(), strokeWidth: 2, listening: false })
    : new Konva.Rect({ ...point, width: 0, height: 0, stroke: selectionColor(), strokeWidth: 1.5 / scene.scaleX(), fill: selectionColor("1f"), dash: [5 / scene.scaleX(), 4 / scene.scaleX()], listening: false });
  overlay.add(preview); gesture = { start: point, current: point, preview, kind: tool, background: sourceBackground };
});

/** Motion updates visual transforms only, avoiding repeated JSON serialization and image decoding. */
stage.on("mousemove touchmove", event => {
  if (tool === "eyedropper") updateLoupe();
  if (pan) {
    event.evt.preventDefault(); const point = stage.getPointerPosition()!;
    viewport(scene.scaleX(), { x: pan.origin.x + point.x - pan.start.x, y: pan.origin.y + point.y - pan.start.y }); return;
  }
  if (marquee) {
    marquee.current = pointer(); marquee.preview.setAttrs(selectionRect(marquee.start, marquee.current)); layer.batchDraw(); return;
  }
  if (!gesture || !screenshot) return;
  const point = pointer();
  const background = gesture.background;
  gesture.current = background ? { x: Math.max(background.x, Math.min(background.x + background.width, point.x)), y: Math.max(background.y, Math.min(background.y + background.height, point.y)) } : point;
  if (gesture.kind === "arrow") (gesture.preview as Konva.Arrow).points([gesture.start.x, gesture.start.y, gesture.current.x, gesture.current.y]);
  else gesture.preview.setAttrs(selectionRect(gesture.start, gesture.current));
  layer.batchDraw();
});

/** Finish once even if the pointer is released outside the canvas. */
function endGesture(): void {
  if (marquee) {
    const rect = selectionRect(marquee.start, marquee.current);
    const ids = marquee.additive ? new Set(selectedIds) : new Set<string>();
    if (rect.width > 3 || rect.height > 3) for (const node of scene.getChildren()) {
      if (!node.id()) continue;
      const bounds = node.getClientRect({ relativeTo: scene });
      if (bounds.x <= rect.x + rect.width && bounds.x + bounds.width >= rect.x && bounds.y <= rect.y + rect.height && bounds.y + bounds.height >= rect.y) ids.add(node.id());
    }
    marquee.preview.destroy(); marquee = undefined; selectItems(ids);
    // Keep the background node alive so consecutive clicks can become a double-click.
    showSelection(selectedId ? scene.getChildren().find(child => child.id() === selectedId) as Konva.Shape : undefined);
    renderInspector(); layer.batchDraw();
  }
  if (pan) { pan = undefined; canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair"; }
  if (!gesture || !screenshot) return;
  const { start, current, kind, background } = gesture;
  cancelGesture();
  const rect = kind === "arrow" ? { ...start, width: current.x - start.x, height: current.y - start.y }
    : selectionRect(start, current);
  if (kind === "arrow" ? Math.hypot(rect.width, rect.height) < 8 : rect.width < 4 || rect.height < 4) return;
  addItem(kind, rect, background);
}
window.addEventListener("mouseup", endGesture);
window.addEventListener("touchend", endGesture);
window.addEventListener("blur", () => { flushFields(); space = false; cancelGesture(); render(); });
canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.addEventListener("wheel", event => {
  event.preventDefault();
  if (event.ctrlKey || event.metaKey) {
    const bounds = canvas.getBoundingClientRect(); zoomBy(Math.exp(-event.deltaY * .01), { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  } else viewport(scene.scaleX(), { x: scene.x() - event.deltaX, y: scene.y() - event.deltaY });
}, { passive: false });

/** Delete through one shared action used by the toolbar and keyboard. */
function removeSelected(): void {
  if (backgroundSelected && project) {
    flushFields();
    const remaining = backgrounds().filter(background => background.id !== backgroundSelected);
    if (!remaining.length) { toast("At least one background image must remain."); return; }
    project = setBackgrounds(project, remaining); backgroundSelected = undefined; commit();
    toast("Background deleted. Annotations were kept; remove them separately if needed."); return;
  }
  if (!project || !selectedIds.size || fatal) return;
  project.items = project.items.filter(item => !selectedIds.has(item.id)); selectItems([]); commit();
}

/** Decode new images before asking the host to store them, preserving the draft on invalid input. */
async function insertImage(file: File, mode: "new" | "asset" | "replace" | "reference" | "background", reference?: ReferenceTarget, backgroundId?: string): Promise<void> {
  if (referencePending) return;
  if (reference) {
    if (reference.count >= MAX_REFERENCES) { toast(`Each request supports up to ${MAX_REFERENCES} reference images.`); return; }
    flushFields(); referencePending = reference; clearTimeout(popoverTimer); app.inert = true; app.setAttribute("aria-busy", "true");
  }
  let url: string | undefined;
  try {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG, or WebP image.");
    if (file.size > MAX_IMAGE_BYTES) throw new Error("Each image must be 12 MB or smaller.");
    url = URL.createObjectURL(file);
    const image = new Image(); image.src = url; await image.decode();
    if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > MAX_PIXELS) throw new Error("Each image must be 16 million pixels or smaller.");
    const retained = [...assets.values()].reduce((sum, asset) => sum + asset.naturalWidth * asset.naturalHeight, 0);
    if (retained + image.naturalWidth * image.naturalHeight > 64_000_000) throw new Error("Images exceed the 64 million pixel total limit. Resize them and try again.");
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader(); reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read the image.")); reader.readAsDataURL(file);
    });
    flushFields();
    const x = (stage.width() / 2 - scene.x()) / scene.scaleX(), y = (stage.height() / 2 - scene.y()) / scene.scaleY();
    const sourceImage = project ? assets.get(project.image) : undefined;
    host.postMessage({ type: "paste", image: data, mode, width: image.naturalWidth, height: image.naturalHeight, x, y, sourceWidth: sourceImage?.naturalWidth ?? image.naturalWidth, sourceHeight: sourceImage?.naturalHeight ?? image.naturalHeight, backgroundId, ...(reference ? { itemId: reference.itemId, start: reference.start, end: reference.end } : {}) });
    el<HTMLDialogElement>("image-dialog").close();
  } catch (error) { if (reference) finishReference(); toast(`Paste failed: ${error instanceof Error ? error.message : String(error)}`); }
  finally { if (url) URL.revokeObjectURL(url); }
}

function addReferenceFile(file: File, target: ReferenceTarget): void {
  referencePicker = undefined;
  el<HTMLDialogElement>("reference-dialog").close();
  void insertImage(file, "reference", target);
}

/** Only request fields consume image paste; ordinary text paste remains native. */
window.addEventListener("paste", event => {
  const target = event.target;
  const file = Array.from(event.clipboardData?.items ?? []).find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
  if (!file) return;
  if (el<HTMLDialogElement>("reference-dialog").open && referencePicker) { event.preventDefault(); addReferenceFile(file, referencePicker); return; }
  if (target instanceof HTMLTextAreaElement && ["comment", "popover-comment"].includes(target.id)) {
    event.preventDefault(); const reference = referenceTarget(target.id);
    if (reference) void insertImage(file, "reference", reference);
    return;
  }
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLElement && target.isContentEditable) return;
  event.preventDefault();
  void insertImage(file, !screenshot ? "new" : el<HTMLDialogElement>("image-dialog").open ? "asset" : "background");
});

/** File drops share paste validation and never navigate the webview away from unsaved work. */
for (const id of ["empty", "canvas", "image-dialog", "reference-dialog"]) {
  const area = el(id);
  area.addEventListener("dragover", event => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault(); area.classList.add("file-dragover"); event.dataTransfer.dropEffect = "copy";
  });
  area.addEventListener("dragleave", event => { if (!(event.relatedTarget instanceof Node) || !area.contains(event.relatedTarget)) area.classList.remove("file-dragover"); });
  area.addEventListener("drop", event => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault(); event.stopPropagation(); area.classList.remove("file-dragover");
    const file = event.dataTransfer.files[0]; if (!file) return;
    if (id === "reference-dialog" && referencePicker) { addReferenceFile(file, referencePicker); return; }
    if (el<HTMLDialogElement>("settings").open || el<HTMLDialogElement>("library").open || el<HTMLDialogElement>("reference-preview").open) return;
    void insertImage(file, !screenshot ? "new" : id === "image-dialog" ? "asset" : "background");
  });
}

/** Notes and general requests without text block export; unsaved field text counts so the list shrinks while typing. */
function emptyRequests(): Item[] {
  const live = (item: Item): string => item.id === popoverId && !el("comment-popover").hidden ? el<HTMLTextAreaElement>("popover-comment").value
    : item.id === selectedId && !el("inspector").hidden ? el<HTMLTextAreaElement>("comment").value : item.comment;
  return project?.items.filter(item => ["note", "comment"].includes(item.kind) && !live(item).trim()) ?? [];
}

/** Keep the export check in sync with the draft; it closes itself once every request has text. */
function renderExportCheck(): void {
  const panel = el("export-check");
  if (panel.hidden) return;
  const items = project?.items ?? [], empty = emptyRequests();
  if (!empty.length) { panel.hidden = true; toast("Every request is filled in. Export when ready."); return; }
  el("export-check-title").textContent = `${empty.length} request${empty.length > 1 ? "s" : ""} still empty`;
  const list = el("export-check-list");
  const focused = (document.activeElement as HTMLElement | null)?.dataset.requestId;
  list.replaceChildren(...empty.map(item => {
    const button = document.createElement("button");
    button.dataset.requestId = item.id;
    const number = document.createElement("span"); number.textContent = String(items.indexOf(item) + 1).padStart(2, "0");
    const label = document.createElement("span"); label.textContent = item.kind === "comment" ? "General request" : item.component ? `Component note: ${item.component}` : kindNames[item.kind];
    button.append(number, label);
    button.setAttribute("aria-label", `Go to ${label.textContent} ${items.indexOf(item) + 1}`);
    // Keep field blur from re-rendering this list before the click lands.
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => revealRequest(item.id));
    return button;
  }));
  if (focused) list.querySelector<HTMLButtonElement>(`[data-request-id="${CSS.escape(focused)}"]`)?.focus();
}

type Flash = { node: Konva.Rect; timer: ReturnType<typeof setTimeout>; tween?: Konva.Tween };
let flash: Flash | undefined;
/** Draw a temporary ring outside the note so its own color stays untouched, then fade it after one second. */
function flashItem(item: Item): void {
  if (flash) { clearTimeout(flash.timer); flash.tween?.destroy(); flash.node.destroy(); }
  const done = (current: Flash): void => { current.node.destroy(); layer.batchDraw(); if (flash === current) { flash = undefined; delete canvas.dataset.flashing; } };
  const scale = scene.scaleX(), pad = 9 / scale;
  const node = new Konva.Rect({ name: "flash", x: Math.min(item.x, item.x + item.width) - pad, y: Math.min(item.y, item.y + item.height) - pad, width: Math.abs(item.width) + pad * 2, height: Math.abs(item.height) + pad * 2,
    stroke: "#ffc53d", strokeWidth: 4 / scale, cornerRadius: 6 / scale, shadowColor: "#ffc53d", shadowBlur: 16, shadowOpacity: 1, listening: false });
  overlay.add(node); layer.batchDraw(); canvas.dataset.flashing = item.id;
  const current: Flash = flash = { node, timer: setTimeout(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { done(current); return; }
    current.tween = new Konva.Tween({ node, duration: .4, opacity: 0, onFinish: () => done(current) });
    current.tween.play();
  }, 1000) };
}

/** Bring an empty request into view, select it, and focus the field where its text goes. */
function revealRequest(id: string): void {
  const item = project?.items.find(entry => entry.id === id);
  if (!item || fatal) return;
  closePopover(); setTool("select"); selectItems([id]); render();
  if (item.kind === "comment") {
    showSidebar(true); render(); el("comment").focus();
    const card = el("item-list").children[project!.items.indexOf(item)] as HTMLElement | undefined;
    card?.scrollIntoView({ block: "nearest" }); card?.classList.add("flash");
    return;
  }
  const panel = !el("sidebar").hidden ? el("right-panel").offsetWidth + 16 : 0;
  const view = { left: 16, top: 72, right: stage.width() - panel - 16, bottom: stage.height() - 16 };
  const box = { x: Math.min(item.x, item.x + item.width), y: Math.min(item.y, item.y + item.height), width: Math.abs(item.width), height: Math.abs(item.height) };
  let scale = scene.scaleX();
  // Leave room for the comment card beside the note and for its marker above it.
  const room = { width: view.right - view.left - 340, height: view.bottom - view.top - 64 };
  scale = Math.max(.02, Math.min(scale, room.width / box.width, room.height / box.height));
  const screen = { left: scene.x() + box.x * scale, top: scene.y() + box.y * scale };
  const visible = scale === scene.scaleX() && screen.left >= view.left && screen.top - 40 >= view.top && screen.left + box.width * scale <= view.right - 48 && screen.top + box.height * scale <= view.bottom;
  if (!visible) viewport(scale, { x: (view.left + view.right - 340) / 2 - (box.x + box.width / 2) * scale, y: (view.top + view.bottom) / 2 - (box.y + box.height / 2) * scale });
  openPopover(id, true);
  flashItem(item);
}

function setExportDisabled(disabled: boolean): void {
  for (const id of ["export", "export-here"]) el<HTMLButtonElement>(id).disabled = disabled;
}

/** Export all content at original pixel scale, with transparent space and an explicit origin offset. */
async function exportImage(here = false): Promise<void> {
  if (!project || !screenshot || exporting || fatal) return;
  flushFields();
  const empty = emptyRequests();
  // A single empty request needs no list: go straight to it so it can be typed into.
  if (empty.length === 1) { el("export-check").hidden = true; revealRequest(empty[0].id); toast("Fill in this request before exporting."); return; }
  if (empty.length) { el("export-check").hidden = false; renderExportCheck(); el("export-check-list").querySelector("button")?.focus(); return; }
  el("export-check").hidden = true;
  exporting = true; setExportDisabled(true);
  const sourceImage = assets.get(project.image) ?? screenshot;
  host.postMessage({ type: "export", here, sourceWidth: sourceImage.naturalWidth, sourceHeight: sourceImage.naturalHeight, assetSizes: Object.fromEntries([...assets].map(([name, image]) => [name, { width: image.naturalWidth, height: image.naturalHeight }])) });
}

/** Load immutable screenshot assets once and ignore stale loads after a document replacement. */
window.addEventListener("message", async event => {
  const message = event.data;
  if (message?.type === "settings") {
    if (message.toolbarOrder) applyToolbarOrder(toolbarOrder(message.toolbarOrder));
    if (typeof message.toolbarCollapsed === "boolean") collapseTools(message.toolbarCollapsed);
    handoffPrompt = message.prompt;
    el<HTMLTextAreaElement>("handoff-prompt").value = handoffPrompt;
    if (message.saved) toast("Settings saved.");
  } else if (message?.type === "promptCopied") {
    clearTimeout(copyTimer); el("copy-prompt").innerHTML = icon("check"); el("copy-prompt").setAttribute("aria-label", "Copied"); el("copy-prompt").title = el("copy-prompt").dataset.tooltip = "Copied";
    copyTimer = setTimeout(() => { el("copy-prompt").innerHTML = icon("copy"); el("copy-prompt").setAttribute("aria-label", "Copy handoff prompt"); el("copy-prompt").title = el("copy-prompt").dataset.tooltip = "Copy handoff prompt"; }, 2000);
    toast("Handoff prompt and SVG path copied.");
  } else if (message?.type === "selectItem") {
    setTool("select"); selectItems([message.id]); render(); showSidebar(true);
  } else if (message?.type === "state") {
    if (typeof message.ack === "number" && message.ack < revision) return;
    const generation = ++loadGeneration;
    try {
      const next = parseProject(message.project);
      scratchDraft = Boolean(message.scratch);
      if (!next.image) {
        el("restoring").hidden = true;
        saveStatus("saved");
        assets.clear(); project = next; screenshot = undefined; imageUri = ""; selectItems([]); fatal = false;
        cancelGesture(); showSelection(); scene.destroyChildren(); renderInspector(); renderComments(); layer.batchDraw();
        el("empty").hidden = false; el("filename").textContent = "Paste an image to start editing";
        setExportDisabled(true);
        return;
      }
      const same = screenshot && imageUri === message.imageUri;
      if (!same) {
        const image = new Image(); image.crossOrigin = "anonymous"; image.src = message.imageUri;
        await image.decode();
        if (generation !== loadGeneration) return;
        if (image.naturalWidth * image.naturalHeight > MAX_PIXELS || !image.naturalWidth) throw new Error("The screenshot exceeds 16 million pixels. Resize it first.");
        screenshot = image; imageUri = message.imageUri;
      }
      const loaded = new Map<string, HTMLImageElement>();
      loaded.set(next.image, screenshot!);
      let pixels = screenshot!.naturalWidth * screenshot!.naturalHeight;
      for (const [name, uri] of Object.entries(message.assetUris ?? {}) as [string, string][]) {
        if (name === next.image) continue;
        let image = assets.get(name);
        if (!image || image.src !== uri) { image = new Image(); image.crossOrigin = "anonymous"; image.src = uri; await image.decode(); }
        if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > MAX_PIXELS) throw new Error("The image dimensions are invalid or exceed 16 million pixels.");
        pixels += image.naturalWidth * image.naturalHeight;
        if (pixels > 64_000_000) throw new Error("Images in this draft exceed 64 million pixels in total. Remove some images.");
        loaded.set(name, image);
      }
      if (generation !== loadGeneration) return;
      const addedBackground = (next.backgrounds?.length ?? 1) > (project?.backgrounds?.length ?? 1);
      assets = loaded; project = next; fatal = false;
      const referenceReady = referencePending && (next.items.find(item => item.id === referencePending!.itemId)?.references?.length ?? 0) > referencePending.count;
      selectedIds = new Set([...selectedIds].filter(id => project!.items.some(item => item.id === id)));
      selectedId = selectedIds.size === 1 ? [...selectedIds][0] : undefined;
      el("restoring").hidden = true;
      el("empty").hidden = true; el("filename").textContent = `${screenshot!.naturalWidth} × ${screenshot!.naturalHeight}, ${message.scratch ? "Autosaved" : "Local draft"}`;
      setExportDisabled(exporting);
      // An acknowledgement confirms the optimistic edit; rebuilding here could interrupt the next gesture.
      if (message.ack === undefined || !same) render();
      if (!same || addedBackground) fit();
      if (referenceReady) finishReference(true);
      if (message.ack === undefined || message.ack === revision) saveStatus(scratchDraft || message.ack === undefined ? "saved" : "unsaved");
    } catch (error) { finishReference(); fatal = true; el("restoring").textContent = "Could not restore this canvas. Your saved draft has been kept."; el("restoring").hidden = false; toast(`Could not load the screenshot: ${error instanceof Error ? error.message : String(error)}`); setExportDisabled(true); }
  } else if (message?.type === "saved") {
    saveStatus("saved");
  } else if (message?.type === "error") {
    if (el("save-status").dataset.state === "saving") saveStatus("error");
    finishReference(); fatal = Boolean(message.fatal); exporting = false;
    if (fatal) { el("restoring").textContent = "Could not restore this canvas. Your saved draft has been kept."; el("restoring").hidden = false; }
    setExportDisabled(fatal || !screenshot);
    toast(String(message.message));
  } else if (message?.type === "exported") {
    exporting = false; setExportDisabled(false); el<HTMLButtonElement>("copy-prompt").disabled = false; toast("Exported one SVG with original, modified, and annotations layers.");
  } else if (message?.type === "exportCanceled") {
    exporting = false; setExportDisabled(!screenshot);
  }
});

/** Reordering moves existing controls, preserving their event handlers and active tool. */
function toolbarButtons(group: keyof ToolbarOrder): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>(group === "drawing" ? "#drawing-tools > button:not(#collapse-tools)" : ".toolbar-right > button")];
}
function controlId(button: HTMLButtonElement): string { return button.dataset.tool ?? button.id; }
function applyToolbarOrder(order: ToolbarOrder): void {
  for (const group of ["drawing", "actions"] as const) {
    const buttons = new Map(toolbarButtons(group).map(button => [controlId(button), button]));
    const parent = group === "drawing" ? el("drawing-tools") : document.querySelector<HTMLElement>(".toolbar-right")!;
    for (const id of order[group]) { const button = buttons.get(id); if (button) parent.append(button); }
    if (group === "drawing") parent.append(el("collapse-tools"));
  }
}
function saveToolbarOrder(): void {
  host.postMessage({ type: "toolbarOrder", order: { drawing: toolbarButtons("drawing").map(controlId), actions: toolbarButtons("actions").map(controlId) } });
}
for (const group of ["drawing", "actions"] as const) {
  const parent = group === "drawing" ? el("drawing-tools") : document.querySelector<HTMLElement>(".toolbar-right")!;
  const line = document.createElement("div"); line.className = "toolbar-drop-line"; line.hidden = true; line.setAttribute("aria-hidden", "true"); parent.append(line);
  let dragging: HTMLButtonElement | undefined;
  let destination: { button: HTMLButtonElement; after: boolean } | undefined;
  const clear = () => { dragging = undefined; destination = undefined; line.hidden = true; parent.classList.remove("is-reordering"); };
  for (const button of toolbarButtons(group)) {
    button.draggable = true;
    button.addEventListener("dragstart", event => {
      if (referencePending) { event.preventDefault(); return; }
      flushFields(); dragging = button; parent.classList.add("is-reordering");
      event.dataTransfer?.setData("text/plain", controlId(button));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    button.addEventListener("dragend", clear);
    button.addEventListener("keydown", event => {
      if (!event.altKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const buttons = toolbarButtons(group), index = buttons.indexOf(button);
      const previous = ["ArrowLeft", "ArrowUp"].includes(event.key);
      const sibling = buttons[index + (previous ? -1 : 1)];
      if (!sibling) return;
      parent.insertBefore(button, previous ? sibling : sibling.nextSibling); saveToolbarOrder(); button.focus();
    });
  }
  parent.addEventListener("dragover", event => {
    if (!dragging) return;
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!target || !toolbarButtons(group).includes(target)) return;
    event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    const bounds = target.getBoundingClientRect(), container = parent.getBoundingClientRect();
    const after = event.clientX > bounds.x + bounds.width / 2;
    destination = { button: target, after };
    line.hidden = false; line.style.left = `${bounds.x - container.x + (after ? bounds.width : 0)}px`;
    line.style.top = `${bounds.y - container.y + 4}px`; line.style.height = `${bounds.height - 8}px`;
  });
  parent.addEventListener("dragleave", event => { if (!(event.relatedTarget instanceof Node) || !parent.contains(event.relatedTarget)) { destination = undefined; line.hidden = true; } });
  parent.addEventListener("drop", event => {
    if (!dragging || !destination) return;
    event.preventDefault();
    const { button, after } = destination;
    if (button !== dragging) { parent.insertBefore(dragging, after ? button.nextSibling : button); saveToolbarOrder(); }
    clear();
  });
}
el("reset-toolbar").addEventListener("click", () => { applyToolbarOrder(toolbarOrder(undefined)); saveToolbarOrder(); toast("Toolbar order reset."); });

/** Bind accessible controls to the same actions as their keyboard equivalents. */
document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach(button => button.addEventListener("click", () => { setTool(button.dataset.tool as Tool); canvas.focus(); }));
document.querySelectorAll<HTMLButtonElement>(".toolbar button").forEach(button => {
  button.title ||= button.getAttribute("aria-label") ?? button.textContent ?? "";
  button.dataset.tooltip = button.title;
});
el("collapse-tools").addEventListener("click", () => {
  const collapsed = !el("drawing-tools").classList.contains("is-collapsed");
  collapseTools(collapsed); canvas.focus();
  host.postMessage({ type: "toolbarPreference", collapsed });
});
el("toggle-sidebar").addEventListener("click", () => { flushFields(); showSidebar(Boolean(el("sidebar").hidden)); });
/** Moving the heading preserves the field's focus, caret and active IME session. */
const popoverHandle = el("popover-title");
popoverHandle.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  event.preventDefault(); clearTimeout(popoverTimer);
  const popup = el("comment-popover");
  popoverDrag = { pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: { x: popup.offsetLeft, y: popup.offsetTop } };
  popoverHandle.setPointerCapture(event.pointerId);
});
popoverHandle.addEventListener("pointermove", event => {
  if (!popoverDrag || popoverDrag.pointerId !== event.pointerId) return;
  popoverPosition = { x: popoverDrag.origin.x + event.clientX - popoverDrag.start.x, y: popoverDrag.origin.y + event.clientY - popoverDrag.start.y };
  positionComments();
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) popoverHandle.addEventListener(type, () => { popoverDrag = undefined; });
popoverHandle.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); el("popover-comment").focus(); return; }
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
  event.preventDefault(); event.stopPropagation();
  const popup = el("comment-popover"), step = event.shiftKey ? 40 : 10;
  popoverPosition = { x: popup.offsetLeft + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), y: popup.offsetTop + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0) };
  positionComments();
});

/** A focused popup stays open while typing, including IME composition and pointer travel. */
el("comment-popover").addEventListener("mouseenter", () => clearTimeout(popoverTimer));
el("comment-popover").addEventListener("mouseleave", deferPopoverClose);
el("popover-comment").addEventListener("change", savePopover);
for (const id of ["popover-comment", "comment"]) el(id).addEventListener("input", renderExportCheck);
el("export-check-close").addEventListener("click", () => { el("export-check").hidden = true; });
el("popover-comment").addEventListener("blur", savePopover);
el("popover-close").addEventListener("click", () => { closePopover(); canvas.focus(); });
/** Enter finishes editing; IME confirmation stays in the field and Shift+Enter adds a line. */
for (const id of ["popover-comment", "comment", "display-text"]) {
  const field = el(id);
  let composing = false;
  field.addEventListener("compositionstart", () => { composing = true; });
  field.addEventListener("compositionend", () => { composing = false; });
  field.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || composing || event.isComposing || event.keyCode === 229) return;
    event.preventDefault(); event.stopPropagation();
    flushFields(); closePopover(); if (tool !== "select") setTool("select"); canvas.focus();
  });
}
el("comment-popover").addEventListener("keydown", event => {
  if (event.key === "Escape" && !event.isComposing) { event.stopPropagation(); closePopover(); canvas.focus(); }
});
el("popover-details").addEventListener("click", () => {
  const id = popoverId; closePopover();
  if (id) { setTool("select"); selectItems([id]); showSidebar(true); render(); el("comment").focus(); }
});
for (const [buttonId, fieldId] of [["add-reference", "comment"], ["popover-add-reference", "popover-comment"]]) {
  el(buttonId).addEventListener("mousedown", event => event.preventDefault());
  el(buttonId).addEventListener("click", () => {
    referencePicker = referenceTarget(fieldId); flushFields();
    if (referencePicker) { el<HTMLDialogElement>("reference-dialog").showModal(); el("reference-dropzone").focus(); }
  });
}
el("reference-file-open").addEventListener("click", () => el<HTMLInputElement>("reference-file").click());
el("reference-dialog-close").addEventListener("click", () => el<HTMLDialogElement>("reference-dialog").close());
el("reference-dialog").addEventListener("close", () => {
  const target = referencePicker; referencePicker = undefined;
  if (target) el(target.fieldId).focus();
});
el("reference-file").addEventListener("change", () => {
  const input = el<HTMLInputElement>("reference-file"), file = input.files?.[0], target = referencePicker;
  input.value = "";
  if (file && target) addReferenceFile(file, target);
});
el("reference-preview-close").addEventListener("click", () => el<HTMLDialogElement>("reference-preview").close());
el("add-comment").addEventListener("click", () => { flushFields(); addItem("comment", { x: 0, y: 0, width: 1, height: 1 }); });
el("delete-many").addEventListener("click", removeSelected);
el("rotate-image").addEventListener("click", () => transformImage("rotate"));
el("flip-image-x").addEventListener("click", () => transformImage("flipX"));
el("flip-image-y").addEventListener("click", () => transformImage("flipY"));
el("replace-background").addEventListener("click", () => { replacingBackground = backgroundSelected; el<HTMLInputElement>("background-file").click(); });
el("delete-background").addEventListener("click", removeSelected);
el("background-file").addEventListener("change", () => {
  const input = el<HTMLInputElement>("background-file"), file = input.files?.[0], id = replacingBackground;
  input.value = ""; replacingBackground = undefined;
  if (file && id) void insertImage(file, "replace", undefined, id);
});
el("new-image").addEventListener("click", () => { flushFields(); el<HTMLDialogElement>("image-dialog").showModal(); });
el("image-dialog-close").addEventListener("click", () => el<HTMLDialogElement>("image-dialog").close());
el("image-file-open").addEventListener("click", () => el<HTMLInputElement>("image-file").click());
el("image-file").addEventListener("change", () => {
  const input = el<HTMLInputElement>("image-file"), file = input.files?.[0];
  if (file) void insertImage(file, screenshot ? "asset" : "new"); input.value = "";
});
el("settings-open").addEventListener("click", () => { flushFields(); el<HTMLTextAreaElement>("handoff-prompt").value = handoffPrompt; el<HTMLDialogElement>("settings").showModal(); });
el("settings-close").addEventListener("click", () => el<HTMLDialogElement>("settings").close());
el("settings-reset").addEventListener("click", () => { el<HTMLTextAreaElement>("handoff-prompt").value = DEFAULT_HANDOFF_PROMPT; });
el("settings-save").addEventListener("click", () => {
  const prompt = el<HTMLTextAreaElement>("handoff-prompt").value;
  if (!prompt.trim()) { toast("The handoff prompt cannot be empty."); return; }
  host.postMessage({ type: "settings", prompt });
});
el("copy-prompt").addEventListener("click", () => host.postMessage({ type: "copyPrompt" }));
/** Pointer capture keeps a pen gesture intact when the cursor leaves the small drawing pad. */
el("sketch").addEventListener("pointerdown", event => {
  const item = selected();
  if (!item || item.kind !== "stamp" || fatal || event.button !== 0 || stroke) return;
  if ((item.strokes?.length ?? 0) >= 100) { toast("Icons support up to 100 strokes. Clear strokes or undo before drawing more."); return; }
  flushFields();
  const box = el("sketch").getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - box.x) / box.width)), y = Math.max(0, Math.min(1, (event.clientY - box.y) / box.height));
  stroke = { id: item.id, pointerId: event.pointerId, points: [x, y, x, y] };
  el("sketch").setPointerCapture(event.pointerId); event.preventDefault(); drawSketch();
});
el("sketch").addEventListener("pointermove", event => {
  if (!stroke || stroke.pointerId !== event.pointerId || stroke.points.length >= 2000) return;
  const box = el("sketch").getBoundingClientRect();
  stroke.points.push(Math.max(0, Math.min(1, (event.clientX - box.x) / box.width)), Math.max(0, Math.min(1, (event.clientY - box.y) / box.height)));
  drawSketch();
});
el("sketch").addEventListener("pointerup", () => endStroke(true));
el("sketch").addEventListener("pointercancel", () => endStroke(false));
el("sketch").addEventListener("lostpointercapture", () => endStroke(false));
el("sketch-clear").addEventListener("click", () => { const item = selected(); if (item?.kind === "stamp") { item.strokes = []; commit(); } });
el("components").addEventListener("click", () => openLibrary());
el("add-motion").addEventListener("click", () => openLibrary("components", selectedId));
el("popover-add-library").addEventListener("mousedown", event => event.preventDefault());
el("popover-add-library").addEventListener("click", () => { const id = popoverId; if (id) { setTool("select"); selectItems([id]); render(); openLibrary("components", id); } });
el("change-component").addEventListener("click", () => openLibrary("components", selectedId));
el("remove-component").addEventListener("click", () => { flushFields(); const item = selected(); if (item) { delete item.component; commit(); } });
el("change-motion").addEventListener("click", () => openLibrary("motion", selectedId));
el("remove-motion").addEventListener("click", () => { flushFields(); const item = selected(); if (item) { delete item.motion; commit(); } });
for (const mode of ["components", "motion"] as const) {
  const tab = el(`tab-${mode}`);
  tab.addEventListener("click", () => { libraryMode = mode; el<HTMLInputElement>("library-search").value = ""; renderLibrary(); });
  tab.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault(); libraryMode = mode === "motion" ? "components" : "motion"; el<HTMLInputElement>("library-search").value = ""; renderLibrary(); el(`tab-${libraryMode}`).focus();
  });
}
el("library-close").addEventListener("click", () => el<HTMLDialogElement>("library").close());
el("library").addEventListener("close", () => { disposeMotionPreviews(); el("library-results").getAnimations({ subtree: true }).forEach(animation => animation.cancel()); });
el("library-search").addEventListener("input", renderLibrary);
el("motion-category").addEventListener("change", renderLibrary);
el("font-size").addEventListener("change", () => changeFontSize(el<HTMLInputElement>("font-size").valueAsNumber));
el("import").addEventListener("click", () => { flushFields(); host.postMessage({ type: "import" }); });
el("empty-import").addEventListener("click", () => host.postMessage({ type: "import" }));
el("export").addEventListener("click", () => void exportImage());
el("export-here").addEventListener("click", () => void exportImage(true));
el("delete").addEventListener("click", removeSelected);
el("fit").addEventListener("click", fit);
el("zoom-in").addEventListener("click", () => zoomBy(1.2));
el("zoom-out").addEventListener("click", () => zoomBy(1 / 1.2));
el("undo").addEventListener("click", () => { flushFields(); host.postMessage({ type: "undo" }); });
el("redo").addEventListener("click", () => { flushFields(); host.postMessage({ type: "redo" }); });
el("comment").addEventListener("change", flushFields);
el("display-text").addEventListener("change", flushFields);
el("color").addEventListener("change", () => { const item = selected(); if (item) { item.color = el<HTMLInputElement>("color").value; commit(); } });
el("color-sample-close").addEventListener("click", () => { closeColorSample(); canvas.focus(); });
el("copy-hex").addEventListener("click", () => { if (sample) copyColor(rgbToHex(sample.rgb), "hex"); });
el("copy-rgb").addEventListener("click", () => { if (sample) copyColor(rgbText(sample.rgb), "rgb"); });
el("insert-color").addEventListener("click", insertSampledColor);
el("apply-color").addEventListener("click", () => {
  flushFields();
  const targets = project?.items.filter(item => selectedIds.has(item.id) && colorable(item)) ?? [];
  if (!sample || !targets.length || fatal) return;
  for (const item of targets) item.color = rgbToHex(sample.rgb);
  commit(); toast(`Recolored ${targets.length === 1 ? "the selected object" : `${targets.length} objects`} ${rgbToHex(sample.rgb)}.`);
});
canvas.addEventListener("mouseleave", () => { el("color-loupe").hidden = true; });
el("stamp").addEventListener("change", () => { const item = selected(); if (item) { item.text = el<HTMLSelectElement>("stamp").value; commit(); } });

/** Preserve native text-field shortcuts while supporting object movement and document history. */
window.addEventListener("keydown", event => {
  if (referencePending) { event.preventDefault(); return; }
  if (event.isComposing || el<HTMLDialogElement>("reference-preview").open || el<HTMLDialogElement>("library").open || el<HTMLDialogElement>("settings").open || el<HTMLDialogElement>("image-dialog").open || el<HTMLDialogElement>("reference-dialog").open) return;
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement;
  const modifier = event.metaKey || event.ctrlKey;
  if (modifier && selected()?.kind === "text" && ["+", "=", "-", "_"].includes(event.key)) {
    event.preventDefault(); flushFields(); changeFontSize((selected()!.fontSize ?? 22) + (["-", "_"].includes(event.key) ? -2 : 2)); return;
  }
  if (modifier && event.key.toLowerCase() === "s") { event.preventDefault(); flushFields(); host.postMessage({ type: "save" }); return; }
  if (typing) return;
  if (modifier && event.key.toLowerCase() === "z") { event.preventDefault(); flushFields(); host.postMessage({ type: event.shiftKey ? "redo" : "undo" }); return; }
  if (modifier) return;
  if (event.code === "Space") {
    event.preventDefault(); space = true; renderComments(); showSelection();
    scene.getChildren().forEach(node => node.draggable(false)); canvas.style.cursor = "grab"; return;
  }
  if (event.key === "Escape") { cancelGesture(); selectItems([]); setTool("select"); return; }
  if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); removeSelected(); return; }
  if (selectedIds.size && event.key.startsWith("Arrow")) {
    event.preventDefault(); const step = event.shiftKey ? 10 : 1;
    for (const item of project!.items.filter(item => selectedIds.has(item.id) && item.kind !== "comment")) {
      if (event.key === "ArrowLeft") item.x -= step; if (event.key === "ArrowRight") item.x += step;
      if (event.key === "ArrowUp") item.y -= step; if (event.key === "ArrowDown") item.y += step;
    }
    commit(); return;
  }
  if (event.key === "0") fit();
  const next = tools.find(([, , key]) => key.toLowerCase() === event.key.toLowerCase());
  if (next) { event.preventDefault(); setTool(next[0]); }
});
window.addEventListener("keyup", event => {
  // Only release a canvas pan that actually started; typing spaces must never reload uncommitted fields.
  if (event.code === "Space" && space) { space = false; canvas.style.cursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair"; render(); }
});

/** Resize the viewport without reallocating screenshot-sized canvases or resetting the user's zoom. */
new ResizeObserver(() => {
  const { width, height } = canvas.getBoundingClientRect();
  const first = stage.width() === 1;
  stage.size({ width: Math.max(1, width), height: Math.max(1, height) });
  if (first && screenshot) fit();
  positionComments();
}).observe(canvas);
setTool("note");
setExportDisabled(true);
host.postMessage({ type: "ready" });

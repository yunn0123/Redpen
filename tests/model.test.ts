/** Guard document trust boundaries, zoom-independent geometry, and exported user intent. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addBackground, replaceBackground, setBackgrounds, projectBackgrounds, moveBackground, backgroundOwner, nextBackgroundPosition, rectsOverlap, BACKGROUND_GAP, agentMarkdown, attachReference, parseProject, projectAssets, selectionRect, type Item, type Project } from "../src/model";
import { exportSvg, readRedpenSvg } from "../src/svg";

/** Supply one valid note so each test changes only the boundary it checks. */
function draft(): Project {
  return { version: 1, image: "screen.png", items: [{ id: "note-1", kind: "note", x: 15, y: 20, width: 100, height: 50, color: "#ff0000", text: "", comment: "hover 後顯示＋；點擊後新增輸入框。" }] };
}

test("rejects path traversal, malformed geometry, duplicate IDs and missing crop sources", () => {
  for (const path of ["../screen.png", "folder/screen.png", "..\\screen.png", "https://example.com/a.png", "screen.svg", "screen\u0000.png"]) {
    assert.throws(() => parseProject({ ...draft(), image: path }));
  }
  for (const width of [0, -5, Infinity, NaN, "15"]) {
    const project = draft(); (project.items[0] as any).width = width;
    assert.throws(() => parseProject(project));
  }
  const repeated = draft(); repeated.items.push({ ...repeated.items[0] });
  assert.throws(() => parseProject(repeated));
  const crop = draft(); crop.items[0].kind = "crop";
  assert.throws(() => parseProject(crop));
});

test("arrows may point left/up and crop geometry remains independent of its new location", () => {
  const project = draft();
  project.items[0] = { ...project.items[0], kind: "arrow", width: -50, height: -20 };
  assert.equal(parseProject(project).items[0].width, -50);
  project.items[0] = { ...project.items[0], kind: "crop", width: 200, height: 100, source: { x: 10, y: 20, width: 100, height: 50 } };
  assert.deepEqual(parseProject(project).items[0].source, { x: 10, y: 20, width: 100, height: 50 });
});

test("reverse selections clamp to image bounds", () => {
  assert.deepEqual(selectionRect({ x: 200, y: 180 }, { x: -20, y: -10 }, { width: 150, height: 100 }), { x: 0, y: 0, width: 150, height: 100 });
});

test("agent export preserves behavior and references the original screenshot", () => {
  const markdown = agentMarkdown(draft(), { width: 1200, height: 800 });
  assert.match(markdown, /1200 × 800/);
  assert.match(markdown, /x=15, y=20, w=100, h=50/);
  assert.match(markdown, /hover 後顯示＋；點擊後新增輸入框。/);
  assert.match(markdown, /modified\.png/);
  assert.match(markdown, /\]\(screen\.png\)/);
});

test("empty canvases are valid but cannot contain annotations without a screenshot", () => {
  assert.deepEqual(parseProject({ version: 1, image: "", items: [] }), { version: 1, image: "", items: [] });
  assert.throws(() => parseProject({ ...draft(), image: "" }));
});

test("new fields round-trip while legacy drafts remain valid and invalid metadata is rejected", () => {
  const project = draft(); project.items[0].component = "Tooltip";
  assert.equal(parseProject(project).items[0].component, "Tooltip");
  project.items[0] = { ...project.items[0], kind: "text", component: undefined, fontSize: 30 };
  assert.equal(parseProject(project).items[0].fontSize, 30);
  for (const size of [0, 201, NaN, 22.5]) {
    project.items[0].fontSize = size; assert.throws(() => parseProject(project));
  }
  assert.throws(() => parseProject({ ...draft(), items: [{ ...draft().items[0], component: "<script>" }] }));
  assert.deepEqual(selectionRect({ x: 10, y: 20 }, { x: -50, y: -40 }), { x: -50, y: -40, width: 60, height: 60 });
  const markdown = agentMarkdown(draft(), { width: 1400, height: 900, sourceWidth: 1200, sourceHeight: 800, originX: -200, originY: -100 });
  assert.match(markdown, /Screenshot size: 1200 × 800/);
  assert.match(markdown, /Export size: 1400 × 900/);
  assert.match(markdown, /x=200, y=100/);
});

test("SVG carries independent layers, escaped text and a recoverable source without sibling files", () => {
  const project = draft(); project.items[0].component = "Tooltip";
  project.items[0].comment = '<script>alert("x")</script> & 完整需求';
  const source = "data:image/png;base64,aGVsbG8=";
  const svg = exportSvg(project, source, 800, 600);
  assert.equal((svg.match(/inkscape:groupmode="layer"/g) ?? []).length, 3);
  for (const name of ["original", "modified", "annotations"]) assert.ok(svg.includes(`id="${name}"`));
  assert.ok(svg.includes("Component note: Tooltip")); assert.ok(svg.includes("&lt;script&gt;"));
  assert.ok(!svg.includes("<script>"));
  assert.deepEqual(readRedpenSvg(svg), { project, source });
  assert.match(svg, /<metadata id="redpen-draft">/);
  assert.deepEqual(readRedpenSvg(svg.replace('id="redpen-draft"', 'id="ui-feedback-draft"')), { project, source });
  assert.throws(() => readRedpenSvg('<svg><script>alert(1)</script></svg>'));
  assert.throws(() => exportSvg(project, "https://example.com/image.png", 800, 600));
  project.items[0].x = 100_000;
  const large = exportSvg(project, source, 800, 600);
  const size = /^<svg[^>]* width="(\d+)" height="(\d+)"/.exec(large)!;
  assert.ok(Number(size[1]) * Number(size[2]) <= 16_000_000);
  assert.match(large, /x="100000"/);
  assert.deepEqual(readRedpenSvg(large), { project, source });
});

test("icon strokes are bounded normalized vectors and outline needs no comment", () => {
  const project = draft(); project.items[0] = { ...project.items[0], kind: "stamp", text: "placeholder", strokes: [[0, .5, 1, .5]] };
  assert.deepEqual(parseProject(project).items[0].strokes, [[0, .5, 1, .5]]);
  project.items[0].strokes = [[0, 1, NaN, 0]]; assert.throws(() => parseProject(project));
  project.items[0] = { ...project.items[0], kind: "outline", comment: "", strokes: undefined };
  const svg = exportSvg(project, "data:image/png;base64,aGVsbG8=", 800, 600);
  assert.ok(svg.includes('fill="none" stroke="#ff0000"'));
});

/** Catalog artwork must stay portable, licensed, and compatible with saved icon IDs. */
test("Lucide icons retain their license and saved identity in standalone SVG exports", () => {
  const project = draft(); project.items[0] = { ...project.items[0], kind: "stamp", text: "icon:search" };
  const svg = exportSvg(project, "data:image/png;base64,AAAA", 800, 600);
  assert.match(svg, /<metadata id="redpen-icon-license">/);
  assert.match(svg, /Lucide Icons and Contributors/);
  assert.match(svg, /Cole Bemis/);
  assert.match(svg, /<path d="M0 0 m21 21-4.34-4.34/);
  assert.deepEqual(readRedpenSvg(svg).project, project);
  assert.doesNotMatch(exportSvg(draft(), "data:image/png;base64,AAAA", 800, 600), /redpen-icon-license/);
});

/** English notes should wrap at word boundaries without losing multilingual user content. */
test("SVG notes wrap English words and preserve long tokens and CJK text", () => {
  const project = draft();
  project.items[0].comment = "Show a tooltip with the full event details on hover.\n" + "x".repeat(100) + "\n保留中文註解";
  const svg = exportSvg(project, "data:image/png;base64,AAAA", 800, 600);
  assert.match(svg, /<text[^>]*>details on hover\.<\/text>/);
  assert.ok(svg.includes("保留中文註解"));
  const text = [...svg.matchAll(/<text[^>]*>(x+)<\/text>/g)].map(match => match[1]);
  assert.ok(text.length > 1);
  assert.equal(text.join(""), "x".repeat(100));
  assert.deepEqual(readRedpenSvg(svg).project, project);
});

test("2940 by 1912 screenshots with six annotations export without the legacy PNG payload", () => {
  const project = draft();
  project.items = Array.from({ length: 6 }, (_, index) => ({
    ...project.items[0], id: `note-${index}`, x: 150 + index * 300, y: 300,
    comment: `第 ${index + 1} 項：這個區域 hover 時顯示 tooltip，點擊後新增輸入欄位。`,
  }));
  const svg = exportSvg(project, "data:image/png;base64,aGVsbG8=", 2940, 1912);
  assert.match(svg, /width="3444" height="1912"/);
  assert.equal(readRedpenSvg(svg).project.items.length, 6);
});

/** Multi-image documents must remain self-contained and reject unsafe asset references. */
test("image transforms and unpositioned comments survive SVG round-trip", () => {
  const project = draft();
  project.items.push({ ...project.items[0], id: "extra", kind: "image", asset: "part.png", rotation: 90, flipX: true });
  project.items.push({ ...project.items[0], id: "general", kind: "comment", comment: "整體需求" });
  const source = "data:image/png;base64,AAAA";
  const images = { "part.png": { data: source, width: 120, height: 80 } };
  const svg = exportSvg(project, source, 800, 600, images);
  assert.deepEqual(readRedpenSvg(svg), { project: parseProject(project), source, images });
  assert.match(svg, /No specific location/);
  assert.doesNotMatch(svg, /data-target="item-general"/);
  assert.throws(() => exportSvg(project, source, 800, 600));
  assert.throws(() => readRedpenSvg(svg.replace('data-asset="part.png"', 'data-asset="missing.png"')));
  for (const asset of ["../part.png", "/part.png", "part.svg"]) {
    project.items[1].asset = asset; assert.throws(() => parseProject(project));
  }
  project.items[1].asset = "part.png"; project.items[1].rotation = 45;
  assert.throws(() => parseProject(project));
});

/** Sketches export strokes alone, while empty placeholders remain visible and editable. */
test("hand-drawn icons replace the placeholder background and survive SVG round trips", () => {
  const project = draft();
  project.items[0] = { ...project.items[0], kind: "stamp", text: "placeholder", strokes: [[0, .5, 1, .5]] };
  const svg = exportSvg(project, "data:image/png;base64,AAAA", 800, 600);
  assert.ok(svg.includes("<polyline"));
  assert.ok(!svg.includes('fill="#d1d5db"'));
  assert.deepEqual(readRedpenSvg(svg).project, project);
  project.items[0].strokes = [];
  assert.ok(exportSvg(project, "data:image/png;base64,AAAA", 800, 600).includes('fill="#d1d5db"'));
});


test("export ignore offers skip non-repositories, ignored files and tracked files", async () => {
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { exportedIgnoreTarget, appendIgnoreRule } = await import("../src/gitignore");
  const root = await mkdtemp(join(tmpdir(), "redpen-ignore-"));
  const git = (...args: string[]) => promisify(execFile)("git", ["-C", root, ...args]);
  try {
    const file = join(root, "redpen.svg");
    await writeFile(file, "<svg/>");
    assert.equal(await exportedIgnoreTarget(file), undefined);
    await git("init");
    const candidate = await exportedIgnoreTarget(file);
    assert.equal(candidate?.path, "redpen.svg");
    await writeFile(join(root, ".gitignore"), appendIgnoreRule("", candidate!.path));
    assert.equal(await exportedIgnoreTarget(file), undefined);
    await writeFile(join(root, ".gitignore"), "");
    await git("add", "redpen.svg");
    assert.equal(await exportedIgnoreTarget(file), undefined);
    await mkdir(join(root, "drafts"));
    const path = "drafts/UI [v1]* ?.svg";
    const special = join(root, path);
    await writeFile(special, "<svg/>");
    assert.equal((await exportedIgnoreTarget(special))?.path, path);
    const original = "# keep existing rules\r\nnode_modules/";
    const addition = appendIgnoreRule(original, path);
    assert.ok(addition.startsWith("\r\n/"));
    await writeFile(join(root, ".gitignore"), original + addition);
    assert.equal(await exportedIgnoreTarget(special), undefined);
    assert.ok((await readFile(join(root, ".gitignore"), "utf8")).startsWith(original));
    await writeFile(join(root, "ordinary.svg"), "<svg/>");
    assert.equal((await exportedIgnoreTarget(join(root, "ordinary.svg")))?.path, "ordinary.svg");
  } finally { await rm(root, { recursive: true, force: true }); }
});


test("reference images validate, keep stable markers, and round-trip through standalone SVG", () => {
  const project = draft(); project.items[0].comment = "參考這張圖，調整排版";
  const next = attachReference(project, "note-1", "reference.png", 5, 5);
  assert.equal(next.items[0].comment, "參考這張圖[img1]，調整排版");
  assert.equal(project.items[0].references, undefined);
  assert.deepEqual(projectAssets(next), ["screen.png", "reference.png"]);
  const source = "data:image/png;base64,AAAA";
  const svg = exportSvg(next, source, 1200, 800, { "reference.png": { data: source, width: 600, height: 300 } });
  assert.match(svg, /Reference \[img1\]/);
  const preview = /<use href="#asset-0"[^>]*width="([^"]+)" height="([^"]+)"/.exec(svg)!;
  assert.ok(Math.abs(Number(preview[1]) - 440) < .01);
  assert.ok(Math.abs(Number(preview[2]) - 220) < .01);
  const restored = readRedpenSvg(svg);
  assert.deepEqual(restored.project, next);
  assert.equal(restored.images!["reference.png"].data, source);
  assert.match(agentMarkdown(next, { width: 1200, height: 800 }), /Reference \[img1\]: reference.png/);
  next.items[0].comment += " [img7]";
  const another = attachReference(next, "note-1", "second.png", 0, 0);
  assert.equal(another.items[0].references![1].id, 8);
  assert.throws(() => attachReference(next, "missing", "valid.png", 0, 0));
  assert.throws(() => attachReference(next, "note-1", "../secret.png", 0, 0));
  assert.throws(() => attachReference(next, "note-1", "valid.png", -1, 0));
  assert.throws(() => attachReference(next, "note-1", "valid.png", 0, 9999));
  assert.throws(() => parseProject({ ...next, items: [{ ...next.items[0], references: [{ id: 1, asset: "a.png" }, { id: 1, asset: "b.png" }] }] }));
  assert.throws(() => parseProject({ ...next, items: [{ ...next.items[0], references: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, asset: "a.png" })) }] }));
  const limit = draft(); limit.items[0].references = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, asset: "a.png" }));
  assert.throws(() => attachReference(limit, "note-1", "valid.png", 0, 0));
  const full = draft(); full.items[0].comment = "x".repeat(8000);
  assert.throws(() => attachReference(full, "note-1", "valid.png", 0, 0));
  const base = draft(); base.items[0].references = [{ id: 1, asset: base.image }];
  assert.match(exportSvg(base, source, 100, 100), /Reference \[img1\]/);
});


test("motion recipes survive SVG round trips as readable agent instructions", async () => {
  const { motionInstructions } = await import("../src/motion");
  const project = draft(); project.items[0].motion = "slide-up";
  const parsed = parseProject(project);
  assert.equal(parsed.items[0].motion, "slide-up");
  const svg = exportSvg(project, "data:image/png;base64,AAAA", 1200, 800);
  assert.match(svg, /Motion: Slide up/); assert.match(svg, /Duration: 280ms/);
  assert.match(svg, /translateY\(16px\)/); assert.match(svg, /prefers-reduced-motion/);
  assert.equal(readRedpenSvg(svg).project.items[0].motion, "slide-up");
  assert.match(agentMarkdown(project, { width: 1200, height: 800 }), /Motion: Slide up/);
  assert.match(motionInstructions("stagger"), /60ms/);
  assert.throws(() => parseProject({ ...project, items: [{ ...project.items[0], motion: "unknown" }] }));
});

test("toolbar preferences discard unknown controls and preserve new defaults", async () => {
  const { toolbarOrder, toolbarGroups } = await import("../src/toolbar");
  assert.deepEqual(toolbarOrder(undefined), toolbarGroups);
  const normalized = toolbarOrder({ drawing: ["text", "unknown", "text", 7], actions: ["export"] });
  assert.equal(normalized.drawing[0], "text");
  assert.equal(normalized.drawing.length, toolbarGroups.drawing.length);
  assert.equal(normalized.actions[0], "export");
  assert.deepEqual(toolbarOrder(normalized), normalized);
  assert.deepEqual(toolbarOrder({ drawing: "bad", actions: null }), toolbarGroups);
});


test("advanced motion patterns describe interaction boundaries and scroll timing in standalone exports", async () => {
  const { motionLibrary, motionInstructions } = await import("../src/motion");
  assert.equal(motionLibrary.length, 18);
  assert.equal(new Set(motionLibrary.map(motion => motion.id)).size, 18);
  assert.equal(motionLibrary.filter(motion => motion.category !== "Basic").length, 12);
  for (const motion of motionLibrary) {
    const project = draft(); project.items[0].motion = motion.id;
    const svg = exportSvg(project, "data:image/png;base64,AAAA", 1200, 800);
    assert.equal(readRedpenSvg(svg).project.items[0].motion, motion.id);
    assert.ok(svg.includes(`Motion: ${motion.name}`));
    if (motion.category === "Scroll") {
      assert.ok(svg.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").includes("no fixed playback duration"));
      assert.ok(!svg.includes("Duration: 0ms"));
    }
  }
  assert.match(motionInstructions("carousel"), /20%/);
  assert.match(motionInstructions("carousel-parallax"), /35%/);
  assert.match(motionInstructions("horizontal-gallery"), /track width - viewport width/);
  assert.match(motionInstructions("swipe-stack"), /25%/);
  assert.match(motionInstructions("marquee"), /pause control/);
});


test("multiple fixed backgrounds keep spacing, annotation coordinates, crop assets and SVG originals", () => {
  const project = draft();
  project.items.push({ id: "cross-arrow", kind: "arrow", x: 1100, y: 400, width: 500, height: 0, color: "#ff0000", text: "", comment: "Go to the next screen" });
  project.items.push({ id: "copy", kind: "crop", x: 100, y: 400, width: 20, height: 20, color: "#ff0000", text: "", comment: "", source: { x: 0, y: 0, width: 20, height: 20 } });
  const next = addBackground(project, "second.png", 390, 844, 1200, 800, "screen-2");
  assert.equal(next.backgrounds![1].x, 1200 + BACKGROUND_GAP);
  assert.equal(next.backgrounds![1].width, 390); assert.equal(next.backgrounds![1].height, 844);
  const third = addBackground(next, "third.png", 400, 900, 1200, 800, "screen-3");
  assert.equal(third.backgrounds![2].x, 1200 + BACKGROUND_GAP + 390 + BACKGROUND_GAP);
  const removed = setBackgrounds(third, third.backgrounds!.slice(1));
  assert.equal(removed.image, "second.png");
  assert.deepEqual(removed.backgrounds, third.backgrounds!.slice(1));
  assert.deepEqual(removed.items.slice(0, 2), project.items.slice(0, 2));
  assert.equal(removed.items[2].asset, "screen.png");
  const replaced = replaceBackground(removed, "screen-2", "replacement.png", 200, 300, 390, 844);
  assert.equal(replaced.backgrounds![0].x, removed.backgrounds![0].x);
  assert.deepEqual(replaced.backgrounds![1], removed.backgrounds![1]);
  assert.deepEqual(replaced.items, removed.items);
  assert.throws(() => setBackgrounds(removed, []), /At least one/);
  assert.equal(projectBackgrounds(project, 1200, 800).length, 1);
  assert.throws(() => parseProject({ ...next, backgrounds: [] }));
  assert.throws(() => parseProject({ ...next, image: "mismatch.png" }));
  const source = "data:image/png;base64,AAAA";
  const svg = exportSvg(next, source, 1200, 800, { "second.png": { data: source, width: 390, height: 844 } });
  assert.match(svg, /data-background="screen-2"/);
  assert.deepEqual(readRedpenSvg(svg).project, next);
  assert.ok(projectAssets(next).includes("second.png"));
  assert.equal(project.items[2].asset, undefined);
});


test("pasted backgrounds wrap after four per row without overlapping, even with mixed sizes", () => {
  const sizes = [[1200, 800], [390, 844], [400, 900], [300, 300], [800, 1600], [500, 200], [640, 480], [1000, 100], [200, 2000]];
  let project: Project = { version: 1, image: "s0.png", items: [] };
  sizes.slice(1).forEach(([width, height], index) => { project = addBackground(project, `s${index + 1}.png`, width, height, 1200, 800, `screen-${index + 1}`); });
  const backgrounds = project.backgrounds!;
  assert.deepEqual(backgrounds.map(background => [background.x, background.y]), [
    [0, 0], [1200 + BACKGROUND_GAP, 0], [1200 + 390 + 2 * BACKGROUND_GAP, 0], [1200 + 390 + 400 + 3 * BACKGROUND_GAP, 0],
    [0, 900 + BACKGROUND_GAP], [800 + BACKGROUND_GAP, 900 + BACKGROUND_GAP], [800 + 500 + 2 * BACKGROUND_GAP, 900 + BACKGROUND_GAP], [800 + 500 + 640 + 3 * BACKGROUND_GAP, 900 + BACKGROUND_GAP],
    [0, 900 + BACKGROUND_GAP + 1600 + BACKGROUND_GAP],
  ]);
  for (const [i, a] of backgrounds.entries()) for (const b of backgrounds.slice(i + 1)) assert.ok(!rectsOverlap(a, b), `${a.id} overlaps ${b.id}`);
  // A legacy single long row continues on a new row below it instead of stretching further right.
  const legacy: Project = { version: 1, image: "a.png", items: [], backgrounds: Array.from({ length: 6 }, (_, i) => ({ id: `l${i}`, asset: "a.png", x: i * 500, y: 0, width: 400, height: 300 })) };
  assert.deepEqual(addBackground(legacy, "b.png", 100, 100, 400, 300, "new").backgrounds!.at(-1), { id: "new", asset: "b.png", x: 0, y: 300 + BACKGROUND_GAP, width: 100, height: 100 });
  // A moved screen sitting in the next slot forces a new row rather than an overlap.
  const blocked = [{ id: "a", asset: "a.png", x: 0, y: 0, width: 100, height: 100 }, { id: "b", asset: "a.png", x: 150, y: 50, width: 400, height: 400 }, { id: "c", asset: "a.png", x: 0, y: 500, width: 100, height: 100 }];
  assert.deepEqual(nextBackgroundPosition(blocked, 50, 50), { x: 100 + BACKGROUND_GAP, y: 500 });
  blocked[2].y = 0; blocked[2].x = -200;
  assert.deepEqual(nextBackgroundPosition(blocked, 300, 100), { x: -200, y: 450 + BACKGROUND_GAP });
});

test("moving a background carries the annotations centered on it and rejects overlaps", () => {
  const backgrounds = [{ id: "one", asset: "one.png", x: 0, y: 0, width: 400, height: 300 }, { id: "two", asset: "two.png", x: 464, y: 0, width: 400, height: 300 }];
  const item = (id: string, kind: Item["kind"], x: number, y: number, width: number, height: number, extra: Partial<Item> = {}): Item => ({ id, kind, x, y, width, height, color: "#ff0000", text: "", comment: "c", ...extra });
  const project: Project = { version: 1, image: "one.png", backgrounds, items: [
    item("note", "note", 500, 20, 100, 50), item("arrow", "arrow", 600, 200, -80, -40), item("cover", "cover", 700, 100, 30, 30),
    item("crop", "crop", 480, 150, 40, 40, { asset: "two.png", source: { x: 10, y: 10, width: 40, height: 40 } }),
    item("stays", "note", 10, 10, 50, 50), item("between", "arrow", 380, 100, 100, 0), item("general", "comment", 0, 0, 1, 1),
  ] };
  assert.equal(backgroundOwner(backgrounds, project.items[5]), undefined);
  assert.equal(backgroundOwner(backgrounds, project.items[1])?.id, "two");
  const moved = moveBackground(project, "two", 0, 364, 400, 300);
  assert.deepEqual(moved.backgrounds![1], { ...backgrounds[1], x: 0, y: 364 });
  for (const id of ["note", "arrow", "cover", "crop"]) {
    const before = project.items.find(entry => entry.id === id)!, after = moved.items.find(entry => entry.id === id)!;
    assert.deepEqual(after, { ...before, x: before.x - 464, y: before.y + 364 });
  }
  for (const id of ["stays", "between", "general"]) assert.deepEqual(moved.items.find(entry => entry.id === id), project.items.find(entry => entry.id === id));
  assert.match(agentMarkdown(moved, { width: 864, height: 664 }), /Position: x=36, y=384, w=100, h=50/);
  const source = "data:image/png;base64,AAAA";
  const svg = exportSvg(moved, source, 400, 300, { "two.png": { data: source, width: 400, height: 300 } });
  assert.match(svg, /data-background="two"[^>]* x="0" y="364"/);
  assert.deepEqual(readRedpenSvg(svg).project, moved);
  assert.throws(() => moveBackground(project, "two", 300, 100, 400, 300), /cannot overlap/);
  assert.doesNotThrow(() => moveBackground(project, "two", 400, 0, 400, 300));
  // A legacy single-screen draft gains explicit backgrounds only when moved.
  const legacy: Project = { version: 1, image: "one.png", items: [item("n", "note", 10, 10, 20, 20)] };
  assert.deepEqual(moveBackground(legacy, "background", 50, 60, 400, 300), { ...legacy, backgrounds: [{ id: "background", asset: "one.png", x: 50, y: 60, width: 400, height: 300 }], items: [{ ...legacy.items[0], x: 60, y: 70 }] });
});

test("a lone remaining offset background exports without empty space back to the origin", () => {
  const project: Project = { version: 1, image: "screen.png", items: [], backgrounds: [{ id: "remaining", asset: "screen.png", x: 12000, y: 5000, width: 800, height: 600 }] };
  const source = "data:image/png;base64,aGVsbG8=";
  const svg = exportSvg(project, source, 800, 600);
  assert.match(svg, /width="800" height="600" viewBox="12000 5000 800 600"/);
  assert.deepEqual(readRedpenSvg(svg), { project, source });
});

test("a single near-limit screenshot with annotations exports fully with a bounded display size", () => {
  const project = draft();
  project.items[0].comment = "保留完整註解";
  const source = "data:image/png;base64,aGVsbG8=";
  const svg = exportSvg(project, source, 4000, 4000);
  const size = /^<svg[^>]* width="(\d+)" height="(\d+)"/.exec(svg)!;
  assert.ok(Number(size[1]) * Number(size[2]) <= 16_000_000);
  assert.match(svg, /viewBox="0 0 4504 4000"/);
  assert.match(svg, /保留完整註解/);
  assert.deepEqual(readRedpenSvg(svg), { project, source });
});

test("one-click export picks the owning folder and never reuses an existing filename", async () => {
  const { availableExportName, chooseExportFolder } = await import("../src/export-target");
  const a = { uri: "file:///a", index: 0 }, b = { uri: "file:///b", index: 1 };
  assert.equal(chooseExportFolder(undefined, [a]), undefined);
  assert.equal(chooseExportFolder([], []), undefined);
  assert.deepEqual(chooseExportFolder([a, b], [undefined, b]), { folder: b, guessed: false });
  assert.deepEqual(chooseExportFolder([a, b], [undefined, undefined]), { folder: a, guessed: true });
  assert.deepEqual(chooseExportFolder([a], []), { folder: a, guessed: false });
  const taken = new Set(["redpen.svg", "redpen-2.svg"]);
  assert.equal(await availableExportName(async name => taken.has(name)), "redpen-3.svg");
  assert.equal(await availableExportName(async () => false), "redpen.svg");
  await assert.rejects(availableExportName(async () => true, "redpen", "svg", 3));
});

test("toolbar controls added later sit beside their default neighbour in saved orders", async () => {
  const { toolbarOrder } = await import("../src/toolbar");
  assert.deepEqual(toolbarOrder({ actions: ["toggle-sidebar", "export", "import", "undo", "redo"] }).actions, ["toggle-sidebar", "export", "export-here", "import", "undo", "redo"]);
});

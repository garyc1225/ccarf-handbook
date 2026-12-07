// CCAR-F handbook: progress persistence, glossary filter, lazy Mermaid, navigation.
const STORE = "ccarf.progress.v1";
const PAGES = [
  ["m1", "Module 1: Agentic Architecture & Orchestration", 10], ["m2", "Module 2: Tool Design & MCP Integration", 10],
  ["m3", "Module 3: Claude Code Configuration & Workflows", 10], ["m4", "Module 4: Prompt Engineering & Structured Output", 10],
  ["m5", "Module 5: Context Management & Reliability", 10], ["m6", "Module 6: The Six Exam Scenarios", 9],
];
const MOCKS = [["mock-1", "Mock Exam 1"], ["mock-1-key", "Mock Exam 1 — Answer Key"], ["mock-2", "Mock Exam 2"], ["mock-2-key", "Mock Exam 2 — Answer Key"]];
const root = document.body.dataset.root || "./";
const slug = document.body.dataset.page;

// Stored progress is untrusted: anything that is not a plain object is treated as empty.
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
function load() { try { const v = JSON.parse(localStorage.getItem(STORE) || "{}"); return isObj(v) ? v : {}; } catch { return {}; } }
function save(p) { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* storage unavailable (private mode / quota) */ } }
function doneCount(p, s) { return isObj(p[s]) ? Object.values(p[s]).filter(Boolean).length : 0; }
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const hashId = (h) => { try { return decodeURIComponent(h.slice(1)); } catch { return h.slice(1); } };  // malformed %-escapes

function initProgress() {
  const p = load();
  const boxes = [...document.querySelectorAll('.done input[type=checkbox][data-key]')];
  const total = boxes.length;
  const el = document.getElementById("progress");
  const render = () => {
    const n = doneCount(load(), slug);
    if (el && total) {
      const pct = Math.round(100 * n / total);
      el.hidden = false;
      el.querySelector("i").style.width = `${pct}%`;
      el.querySelector(".progress-text").textContent = `${n} of ${total} done`;
      // aria-valuenow is the done COUNT: the template sets aria-valuemin="0" aria-valuemax="<section count>"
      (el.querySelector('[role="progressbar"]') || el.querySelector(".progress-bar"))?.setAttribute("aria-valuenow", String(n));
    }
  };
  boxes.forEach(b => {
    const [pg, key] = b.dataset.key.split(":");
    b.checked = !!(isObj(p[pg]) && p[pg][key]);
    b.closest(".done").classList.toggle("is-done", b.checked);
    b.addEventListener("change", () => {
      const q = load(); const sec = isObj(q[pg]) ? q[pg] : (q[pg] = {}); sec[key] = b.checked; save(q);
      b.closest(".done").classList.toggle("is-done", b.checked); render();
    });
  });
  render();
  document.getElementById("reset-progress")?.addEventListener("click", () => {
    if (confirm("Clear all reading progress saved on this device?")) {
      try { localStorage.removeItem(STORE); } catch { /* ignore */ }
      location.reload();
    }
  });
  // hub: per-module progress next to the module links in the "Modules" list
  if (slug === "hub") {
    PAGES.forEach(([s, , total]) => {
      const a = document.querySelector(`#modules ~ ul a[href$="${s}/"]`) || document.querySelector(`main a[href$="${s}/"]`);
      if (!a) return;
      const tag = document.createElement("span"); tag.className = "module-progress";
      tag.textContent = ` ${doneCount(p, s)}/${total}`; a.after(tag);
    });
  }
}

function initGlossary() {
  const input = document.getElementById("glossary-filter"); if (!input) return;
  // The table is the first table at or inside a following sibling of the tools row.
  let table = null;
  for (let n = input.closest(".glossary-tools")?.nextElementSibling; n && !table; n = n.nextElementSibling) {
    table = n.matches("table") ? n : n.querySelector("table");
  }
  table ||= document.querySelector("#glossary ~ .table-scroll table");
  const rows = table?.tBodies[0] ? [...table.tBodies[0].rows] : [];
  // filter on term + definition (first two cells), case-insensitive
  const hay = rows.map(r => [r.cells[0], r.cells[1]].map(c => c ? c.textContent : "").join(" ").toLowerCase());
  const count = document.getElementById("glossary-count");
  const apply = () => {
    const q = input.value.trim().toLowerCase(); let shown = 0;
    rows.forEach((r, i) => { const hit = !q || hay[i].includes(q); r.classList.toggle("is-hidden", !hit); r.hidden = !hit; shown += hit; });
    if (count) count.textContent = `${shown} of ${rows.length} terms`;
  };
  let t; input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(apply, 120); }); apply();
}

// Renders every <pre class="mermaid">. Diagrams near the viewport render immediately (IntersectionObserver);
// the rest are rendered one per idle slice after first paint so the page stops shifting within about a second.
// Returns a promise that resolves once every diagram on the page has been rendered (or failed).
function initMermaid() {
  const blocks = [...document.querySelectorAll("pre.mermaid")]; if (!blocks.length || !window.mermaid) return Promise.resolve();
  const css = getComputedStyle(document.documentElement); const v = n => css.getPropertyValue(n).trim();
  // useMaxWidth: false makes Mermaid emit the diagram's natural width/height (no inline max-width), so landscape
  // diagrams keep legible labels on phones and the .mermaid container scrolls horizontally instead of shrinking them.
  const natural = { useMaxWidth: false };
  mermaid.initialize({
    startOnLoad: false, theme: "base", securityLevel: "loose", suppressErrorRendering: true,
    flowchart: natural, sequence: natural, state: natural, er: natural, gantt: natural, class: natural, journey: natural,
    themeVariables: {
      fontFamily: v("--font-ui"), primaryColor: v("--paper-2"), primaryTextColor: v("--ink"), primaryBorderColor: v("--slate"),
      lineColor: v("--slate"), secondaryColor: v("--sand"), tertiaryColor: v("--sage"), background: v("--paper"), fontSize: "14px",
    },
  });
  const settle = new Map(blocks.map(b => { let res; const p = new Promise(r => { res = r; }); return [b, { p, res }]; }));
  // Shrink-only: a diagram slightly wider than the column, that fits at a scale of 0.85 or more (labels stay >= 12px),
  // gets .is-fit and is shrunk to the column by CSS. Narrower diagrams keep their natural size (centred by CSS);
  // anything wider than the threshold stays at natural size and scrolls horizontally.
  const fit = (pre) => {
    const svg = pre.querySelector("svg"); if (!svg || !pre.clientWidth) return;
    const cs = getComputedStyle(pre);
    const avail = pre.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);  // content box: what width:100% yields
    const w = parseFloat(svg.getAttribute("width")) || svg.viewBox.baseVal.width;
    pre.classList.toggle("is-fit", avail > 0 && w > avail && w <= avail / 0.85);
  };
  let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => blocks.forEach(fit), 150); });
  const render = async (pre) => {
    if (pre.dataset.rendered) return; pre.dataset.rendered = "1"; io.unobserve(pre);
    const src = pre.textContent; const id = `mm-${slug}-${pre.dataset.diagram}`;
    try { const { svg } = await mermaid.render(id, src); pre.innerHTML = svg; fit(pre); }
    catch (e) {
      pre.classList.add("is-error");
      pre.innerHTML = `<details><summary>Diagram could not render</summary><pre>${esc(src)}</pre></details>`;
    }
    finally { settle.get(pre).res(); }
  };
  const io = new IntersectionObserver(entries => entries.forEach(en => { if (en.isIntersecting) render(en.target); }),
    { rootMargin: "600px 0px" });
  blocks.forEach(b => io.observe(b));
  // idle pump: after first paint, render the remaining diagrams one per idle slice
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 300));
  const pump = () => { const next = blocks.find(b => !b.dataset.rendered); if (next) render(next).then(() => idle(pump)); };
  requestAnimationFrame(() => idle(pump));
  const all = Promise.all([...settle.values()].map(s => s.p));
  all.then(() => io.disconnect());
  return all;
}

// Diagrams rendering above the viewport grow the page, so a hash navigation (page load with #id, chip click,
// in-page link) that happened while renders were pending lands below its heading. Once the last diagram has
// rendered, jump back to the hash target instantly, unless the user has scrolled by hand in the meantime.
function initAnchor(diagramsRendered) {
  let done = false, pending = !!location.hash;
  const userScroll = () => { pending = false; };
  const onHash = () => { pending = !done && !!location.hash; };
  const inputs = ["wheel", "touchstart", "pointerdown", "keydown"];
  inputs.forEach(ev => addEventListener(ev, userScroll, { passive: true, capture: true }));
  addEventListener("hashchange", onHash);
  // A smooth scroll (chip click, or the browser's own fragment scroll on load) may still be animating towards a
  // now-stale position when the last diagram lands; re-anchoring mid-animation loses to it, so wait for quiet.
  const whenScrollSettles = () => new Promise(res => {
    let t = setTimeout(fin, 200);
    function fin() { removeEventListener("scroll", bump); res(); }
    function bump() { clearTimeout(t); t = setTimeout(fin, 200); }
    addEventListener("scroll", bump, { passive: true });
  });
  diagramsRendered.then(whenScrollSettles).then(() => {
    done = true;
    inputs.forEach(ev => removeEventListener(ev, userScroll, { capture: true }));
    removeEventListener("hashchange", onHash);
    if (!pending) return;
    document.getElementById(hashId(location.hash))?.scrollIntoView({ behavior: "instant", block: "start" });  // honours scroll-padding-top
  });
}

// Returns the chip-nav refresh function (if the page has chips) so it can be re-run after diagrams change the layout.
function initNav() {
  const active = window.__ACTIVE_TAB;
  document.querySelectorAll(".tabbar [data-tab]").forEach(el => {
    const on = el.dataset.tab === active;
    el.classList.toggle("is-active", on);
    if (el.tagName === "A") { if (on) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current"); }
  });
  const sheet = document.getElementById("sheet"), list = document.getElementById("sheet-list");
  const sheetButtons = [document.getElementById("tab-modules"), document.getElementById("tab-mocks")].filter(Boolean);
  let opener = null;
  const setExpanded = (btn) => sheetButtons.forEach(b => b.setAttribute("aria-expanded", String(b === btn)));
  setExpanded(null);
  const close = () => {
    if (!sheet || sheet.hidden) return;
    sheet.hidden = true; setExpanded(null);
    opener?.focus(); opener = null;
  };
  const open = (items, btn) => {
    if (!sheet || !list) return;
    const p = load();
    list.innerHTML = items.map(([s, name, total]) =>
      `<li><a href="${root}${s}/">${esc(name)}</a>${total ? `<span class="module-progress">${doneCount(p, s)}/${total}</span>` : ""}</li>`).join("");
    opener = btn || null; setExpanded(opener);
    sheet.hidden = false; list.querySelector("a")?.focus();
  };
  document.getElementById("tab-modules")?.addEventListener("click", e => open(PAGES, e.currentTarget));
  document.getElementById("tab-mocks")?.addEventListener("click", e => open(MOCKS, e.currentTarget));
  document.getElementById("sheet-close")?.addEventListener("click", close);
  sheet?.addEventListener("click", e => { if (e.target === sheet) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && sheet && !sheet.hidden) close(); });
  // chip-nav active state: the last heading whose top has passed 120px below the viewport top
  const nav = document.querySelector(".chip-nav");
  const chips = [...document.querySelectorAll(".chip-nav a[href^='#']")];
  const pairs = chips.map(a => [a, document.getElementById(hashId(a.getAttribute("href")))]).filter(([, h]) => h);
  if (!chips.length) nav?.setAttribute("hidden", "");
  if (!pairs.length) return;
  const update = () => {
    const y = window.scrollY + 120; let cur = pairs[0];
    pairs.forEach(pr => { if (pr[1].offsetTop <= y) cur = pr; });
    pairs.forEach(([c]) => c.classList.toggle("is-active", c === cur[0]));
  };
  let raf = 0; const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
  addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); update();
  return update;
}

// Each subsystem runs in its own try/catch so one failure cannot take the others down.
const run = (name, fn) => { try { return fn(); } catch (e) { console.error(`[ccarf] ${name} failed:`, e); } };
run("progress", initProgress);
run("glossary", initGlossary);
const diagramsRendered = run("mermaid", initMermaid) || Promise.resolve();
const updateChips = run("nav", initNav);
run("anchor", () => initAnchor(diagramsRendered));
diagramsRendered.then(() => run("nav-update", () => updateChips?.()));  // headings moved while diagrams rendered

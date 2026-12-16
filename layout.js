/* Disposition personnalisable : glisser-déposer des cartes du haut, des cartes de chaque section et des sections entières.
   L'ordre est gardé dans le navigateur (localStorage). Souris : on attrape l'en-tête ; tactile : la poignée ; clavier : poignée + flèches.
   app.js appelle Layout.kpis() après chaque rendu des cartes du haut. */
window.Layout = (() => {
  "use strict";
  const KEY = "health.layout", COLS = 3;
  const $ = (s) => document.querySelector(s);
  const { tr } = window.I18n;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  let saved = load();
  delete saved["cards:labs"]; // ancien onglet Bilan santé, retiré de l'app

  // Une liste = un conteneur dont les éléments peuvent changer d'ordre entre eux
  const lists = [];
  const items = (l) => [...l.box.children].filter((e) => e.matches(l.item));
  const ids = (l) => items(l).map((e) => e.dataset[l.key]);
  const nameOf = (l, el) => (l.title ? el.querySelector(l.title)?.textContent : "") || tr("cet élément", "this item");

  /** Remet les éléments dans l'ordre donné ; ceux qui n'y sont pas (nouveautés de l'app) restent à la fin */
  function order(l, wanted) {
    const els = items(l), pos = (e) => { const i = wanted.indexOf(e.dataset[l.key]); return i < 0 ? wanted.length : i; };
    const sorted = els.map((e, i) => [e, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map(([e]) => e);
    const after = els.at(-1)?.nextSibling || null;
    sorted.forEach((e) => l.box.insertBefore(e, after));
  }

  /** Sections : élargit la dernière carte d'une rangée incomplète, pour ne pas laisser de trou */
  function fillRows(l) {
    if (!l.spans) return;
    const set = (e, n) => e.style.setProperty("--span", n);
    let sum = 0, last = null;
    for (const e of items(l)) {
      const s = e.classList.contains("span-3") ? 3 : e.classList.contains("span-2") ? 2 : 1;
      if (last && sum + s > COLS) { set(last.e, last.s + COLS - sum); sum = 0; }
      set(e, s); sum += s; last = { e, s };
      if (sum === COLS) { sum = 0; last = null; }
    }
    if (last) set(last.e, last.s + COLS - sum);
  }

  const refresh = (l) => { fillRows(l); window.dispatchEvent(new Event("resize")); }; // les graphes suivent la nouvelle largeur
  const showReset = () => { $("#layoutReset").hidden = !Object.keys(saved).length; };

  function save(l) {
    const now = ids(l);
    if (now.join() === l.base.join()) delete saved[l.id]; else saved[l.id] = now;
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* stockage indisponible : l'ordre vaut pour cette visite */ }
    showReset();
  }

  function move(l, el, ref, after) {
    l.box.insertBefore(el, after ? ref.nextSibling : ref);
    refresh(l); save(l);
  }

  /** Poignée (visible au survol, toujours visible en tactile) */
  function addGrip(l, el) {
    if (el.querySelector(":scope > .grip")) return;
    const g = document.createElement("button");
    g.type = "button"; g.className = "grip"; g.textContent = "⠿";
    g.title = tr("Glisser pour déplacer", "Drag to move");
    g.setAttribute("aria-label", tr(`Déplacer ${nameOf(l, el)} (flèches du clavier)`, `Move ${nameOf(l, el)} (arrow keys)`));
    g.onkeydown = (e) => {
      const dir = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      const all = items(l), ref = all[all.indexOf(el) + dir];
      if (ref) { move(l, el, ref, dir > 0); g.focus(); el.scrollIntoView({ block: "nearest" }); }
    };
    el.prepend(g);
  }

  // ---------- Glisser-déposer ----------
  let drag = null; // { l, el, x, y, on, chip, ref, after, raf }

  function onDown(l, e) {
    if (e.button !== 0 || drag) return;
    const el = e.target.closest(l.item);
    if (!el || el.parentElement !== l.box) return;
    const grip = e.target.closest(".grip");
    if (!grip && (e.pointerType === "touch" || !e.target.closest(l.handle) || e.target.closest("button, select, input, a"))) return;
    drag = { l, el, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, on: false };
  }

  function start() {
    const { l, el } = drag;
    drag.on = true;
    document.body.classList.add("sorting");
    el.classList.add("drag-src");
    if (l.collapse) { // sections : repliées sur leur titre pendant le déplacement, en gardant le titre sous le pointeur
      const top = el.getBoundingClientRect().top;
      document.body.classList.add("sorting-blocks");
      window.scrollBy(0, el.getBoundingClientRect().top - top);
    }
    const c = drag.chip = document.createElement("div");
    c.className = "drag-chip"; c.textContent = nameOf(l, el);
    document.body.appendChild(c);
    const scroll = () => { // défilement automatique près des bords
      if (!drag) return;
      const top = $(".topbar").offsetHeight + 30, h = window.innerHeight;
      const d = drag.y < top ? -12 : drag.y > h - 50 ? 12 : 0;
      if (d) { window.scrollBy(0, d); aim(); }
      drag.raf = requestAnimationFrame(scroll);
    };
    drag.raf = requestAnimationFrame(scroll);
  }

  const clearMark = () => document.querySelectorAll(".drop-before, .drop-after").forEach((e) => e.classList.remove("drop-before", "drop-after", "drop-v"));

  /** Cherche la cible sous le pointeur et affiche le trait d'insertion */
  function aim() {
    const { l, el, x, y } = drag;
    clearMark(); drag.ref = null;
    const ref = document.elementFromPoint(x, y)?.closest(l.item);
    if (!ref || ref === el || ref.parentElement !== l.box) return;
    const r = ref.getBoundingClientRect();
    const vertical = l.collapse || r.width > l.box.clientWidth * 0.9;
    const after = vertical ? y > r.top + r.height / 2 : x > r.left + r.width / 2;
    const all = items(l), i = all.indexOf(el), j = all.indexOf(ref);
    if ((after && j === i - 1) || (!after && j === i + 1)) return; // déjà à cette place
    drag.ref = ref; drag.after = after;
    ref.classList.add(after ? "drop-after" : "drop-before");
    if (vertical) ref.classList.add("drop-v");
  }

  function stop(drop) {
    if (!drag) return;
    const { l, el, on, ref, after, chip, raf } = drag;
    drag = null;
    if (!on) return;
    cancelAnimationFrame(raf); chip.remove(); clearMark();
    el.classList.remove("drag-src");
    document.body.classList.remove("sorting", "sorting-blocks");
    if (drop && ref) move(l, el, ref, after); else window.dispatchEvent(new Event("resize"));
    if (l.collapse) el.scrollIntoView({ block: "start" });
  }

  document.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.on) { if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6) return; start(); }
    e.preventDefault();
    drag.chip.style.transform = `translate(${drag.x + 14}px, ${drag.y + 10}px)`;
    aim();
  }, { passive: false });
  document.addEventListener("pointerup", () => stop(true));
  document.addEventListener("pointercancel", () => stop(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") stop(false); });

  // ---------- Listes de la page ----------
  function add(l) {
    l.base = ids(l);
    lists.push(l);
    l.box.addEventListener("pointerdown", (e) => onDown(l, e));
    items(l).forEach((el) => addGrip(l, el));
    if (saved[l.id]) order(l, saved[l.id]);
    fillRows(l);
    return l;
  }

  add({ id: "blocks", box: $("#iphoneView"), item: ".block", key: "block", handle: ".section-title", title: ".section-title", collapse: true });
  document.querySelectorAll("main .grid").forEach((box) => add({
    id: `cards:${box.closest(".block").dataset.block}`, box, item: ".card", key: "card", handle: ".card > header", title: "h3", spans: true,
  }));
  const kpiList = { id: "kpis", box: $("#kpis"), item: ".kpi", key: "k", handle: ".kpi", title: ".label" };
  let kpiReady = false;

  /** Cartes du haut : recréées à chaque rendu, on remet donc poignées et ordre */
  function kpis() {
    if (!kpiReady) { add(kpiList); kpiReady = true; return; }
    items(kpiList).forEach((el) => addGrip(kpiList, el));
    if (saved.kpis) order(kpiList, saved.kpis);
  }

  $("#layoutReset").onclick = () => {
    saved = {};
    try { localStorage.removeItem(KEY); } catch { /* rien à effacer */ }
    lists.forEach((l) => { order(l, l.base); fillRows(l); });
    window.dispatchEvent(new Event("resize"));
    showReset();
  };
  showReset();

  return { kpis };
})();

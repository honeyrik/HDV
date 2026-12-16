/* Jalons de poids : stockage et fenêtre « Gérer les jalons ».
   Gardés dans le navigateur (localStorage), à part des données importées : « Vider » et un nouvel import n'y touchent pas.
   Au tout premier lancement, la liste part de data/goals.js s'il existe (fichier perso, hors Git), sinon elle est vide.
   Un jalon = { weight: kg, by?: "AAAA-MM-JJ" }. Atteint ou non, et depuis quand : calculé par app.js à partir des pesées. */
window.Goals = (() => {
  "use strict";
  const KEY = "health.goals", MIN = 30, MAX = 300;
  const $ = (s) => document.querySelector(s);
  const { tr } = window.I18n;
  const dec = (v) => tr(String(v).replace(".", ","), String(v)); // virgule décimale en français
  const list = []; // toujours le même tableau (coach.js et app.js en gardent la référence), du plus lourd au plus léger

  // ---------- Lecture / écriture ----------
  const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);
  const toWeight = (v) => {
    const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", ".").replace(/[^\d.]/g, ""));
    return n >= MIN && n <= MAX ? Math.round(n * 10) / 10 : null;
  };
  /** Garde les jalons valides, sans doublon de poids, triés */
  function clean(arr) {
    const seen = new Map();
    for (const g of Array.isArray(arr) ? arr : []) {
      const weight = toWeight(g?.weight);
      if (weight != null && !seen.has(weight)) seen.set(weight, { weight, ...(isDate(g.by) && { by: g.by }) });
    }
    return [...seen.values()].sort((a, b) => b.weight - a.weight);
  }
  const put = (arr) => list.splice(0, list.length, ...arr);
  const copy = () => list.map((g) => ({ ...g }));
  let stored = true;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(list)); stored = true; } catch { stored = false; }
  }
  (() => {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { /* illisible : on repart de la liste de départ */ }
    if (Array.isArray(raw)) put(clean(raw));
    else { put(clean(window.GOALS_START)); if (list.length) save(); }
  })();

  // ---------- Fenêtre ----------
  const api = { list, onChange: null, status: null, open }; // onChange et status : fournis par app.js
  const kg = (w) => `${dec(w)} kg`;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let before = null; // liste avant la dernière modification, pour « Annuler »

  function say(text, { error = false, undo = false } = {}) {
    const box = $("#goalsMsg");
    box.className = error ? "error" : ""; box.replaceChildren(text);
    if (!error && !stored) box.append(tr(" Attention : ce navigateur refuse de les enregistrer, ils seront perdus en fermant la page.", " Warning: this browser refuses to save them, they will be lost when you close the page."));
    if (undo && before) {
      const old = before;
      box.append(" ", el("button", { type: "button", className: "ghost", textContent: tr("Annuler", "Undo"), onclick: () => { change(old); before = null; say(tr("Modification annulée.", "Change undone.")); } }));
    }
  }

  function change(next) {
    before = copy(); put(clean(next)); save();
    api.onChange?.(); draw();
  }

  /** Modifie un jalon sur place (sans reconstruire le tableau si l'ordre ne change pas, pour ne pas perdre le champ ou le clic en cours) ; false si refusé */
  function edit(g, field, value) {
    const old = copy(), order = [...list];
    if (field === "weight") {
      const w = toWeight(value);
      if (w == null) { say(tr(`Le poids doit être compris entre ${MIN} et ${MAX} kg.`, `The weight must be between ${MIN} and ${MAX} kg.`), { error: true }); return false; }
      if (list.some((o) => o !== g && o.weight === w)) { say(tr(`Il y a déjà un jalon à ${kg(w)}.`, `There is already a milestone at ${kg(w)}.`), { error: true }); return false; }
      if (w === g.weight) return true;
      g.weight = w; list.sort((a, b) => b.weight - a.weight);
    } else if (isDate(value)) g.by = value; else delete g.by;
    before = old; save(); api.onChange?.();
    if (order.some((o, i) => o !== list[i])) draw(); else states.forEach((f) => f());
    say(tr("Jalon modifié.", "Milestone updated."), { undo: true });
    return true;
  }

  const states = []; // met à jour « atteint / à venir » de chaque ligne
  function draw() {
    const body = $("#goalsList"); body.replaceChildren(); states.length = 0;
    $("#goalsEmpty").hidden = list.length > 0; $("#goalsTable").hidden = !list.length; $("#goalsExport").disabled = !list.length;
    for (const g of list) {
      const w = el("input", { type: "text", inputMode: "decimal", className: "g-weight", value: dec(g.weight) });
      w.setAttribute("aria-label", tr(`Poids du jalon ${kg(g.weight)}`, `Milestone weight ${kg(g.weight)}`));
      w.onchange = () => { edit(g, "weight", w.value); w.value = dec(g.weight); };
      const d = el("input", { type: "date", value: g.by || "" });
      d.setAttribute("aria-label", tr(`Échéance du jalon ${kg(g.weight)}`, `Target date of the ${kg(g.weight)} milestone`));
      // « blur » plutôt que « change » : change se déclenche à chaque chiffre tapé dans une date
      d.onblur = () => { if (d.validity.badInput) { d.value = g.by || ""; return; } if (d.value !== (g.by || "") && list.includes(g)) edit(g, "by", d.value); };
      d.onkeydown = (e) => { if (e.key === "Enter") d.blur(); };
      const del = el("button", { type: "button", className: "ghost", textContent: "✕", title: tr("Supprimer", "Delete") });
      del.setAttribute("aria-label", tr(`Supprimer le jalon ${kg(g.weight)}`, `Delete the ${kg(g.weight)} milestone`));
      del.onclick = () => { change(list.filter((o) => o !== g)); say(tr(`Jalon ${kg(g.weight)} supprimé.`, `${kg(g.weight)} milestone deleted.`), { undo: true }); };
      const state = el("span");
      const showState = () => {
        const st = api.status?.(g) || {};
        state.className = st.reached ? "g-done" : "g-todo"; state.textContent = st.reached ? tr(`✓ atteint${st.on ? ` depuis le ${st.on}` : ""}`, `✓ reached${st.on ? ` since ${st.on}` : ""}`) : tr("à venir", "to come");
      };
      states.push(showState); showState();
      body.append(el("tr", {}, el("td", {}, w), el("td", {}, d), el("td", {}, state), el("td", { className: "num" }, del)));
    }
  }

  function open() {
    before = null; draw(); say("");
    $("#goalsModal").hidden = false; $("#goalNewWeight").focus();
  }
  const close = () => {
    if ($("#goalsModal").contains(document.activeElement)) document.activeElement.blur(); // valide une date en cours de saisie
    $("#goalsModal").hidden = true;
  };
  $("#goalsClose").onclick = close;
  $("#goalsModal").onmousedown = (e) => { if (e.target.id === "goalsModal") close(); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#goalsModal").hidden) close(); });

  $("#goalsAdd").onsubmit = (e) => {
    e.preventDefault();
    const wIn = $("#goalNewWeight"), dIn = $("#goalNewDate"), weight = toWeight(wIn.value);
    if (weight == null) return say(tr(`Le poids doit être compris entre ${MIN} et ${MAX} kg.`, `The weight must be between ${MIN} and ${MAX} kg.`), { error: true });
    if (list.some((g) => g.weight === weight)) return say(tr(`Il y a déjà un jalon à ${kg(weight)}.`, `There is already a milestone at ${kg(weight)}.`), { error: true });
    change([...list, { weight, by: dIn.value }]);
    say(tr(`Jalon ${kg(weight)} ajouté.`, `${kg(weight)} milestone added.`), { undo: true });
    wIn.value = ""; dIn.value = ""; wIn.focus();
  };

  // ---------- Sauvegarde dans un fichier ----------
  $("#goalsExport").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ type: "jalons-poids", version: 1, goals: list }, null, 2)], { type: "application/json" }));
    el("a", { href: url, download: "jalons-poids.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say(tr(`${list.length} jalon${list.length > 1 ? "s" : ""} enregistré${list.length > 1 ? "s" : ""} dans jalons-poids.json (dossier de téléchargement).`, `${list.length} milestone${list.length > 1 ? "s" : ""} saved in jalons-poids.json (downloads folder).`));
  };
  $("#goalsImport").onclick = () => $("#goalsFile").click();
  $("#goalsFile").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    try {
      const data = JSON.parse(await f.text()), next = clean(data?.type === "jalons-poids" ? data.goals : null);
      if (!next.length) throw new Error("aucun jalon");
      change(next);
      say(tr(`${next.length} jalon${next.length > 1 ? "s" : ""} importé${next.length > 1 ? "s" : ""}, à la place des précédents.`, `${next.length} milestone${next.length > 1 ? "s" : ""} imported, replacing the previous ones.`), { undo: true });
    } catch { say(tr("Ce fichier n'est pas une sauvegarde de jalons. Rien n'a été changé.", "This file is not a milestone backup. Nothing was changed."), { error: true }); }
  };

  return api;
})();

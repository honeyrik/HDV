/* Démarrage du dashboard + import du zip Apple Santé depuis la page.
   Les données importées sont gardées dans le navigateur (IndexedDB) : rien à relancer ni à copier ensuite.
   Tant qu'aucun zip n'a été importé, la page est vide (aucune donnée lue ailleurs). */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const { tr, locale, MONTHS } = window.I18n;
  const frDate = (s) => { if (!s) return "—"; const d = new Date(s.slice(0, 10) + "T00:00:00Z"); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const lastDay = (h) => {
    if (!h) return "";
    const a = h.daily?.at(-1)?.date || "", b = h.nights?.at(-1)?.night || "";
    return a > b ? a : b;
  };

  // ---------- Stockage local (IndexedDB) ----------
  const DB = "health-dashboard", STORE = "kv", KEY = "health";
  const idb = (mode, fn) => new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
  const loadStored = () => idb("readonly", (s) => s.get(KEY)).catch(() => null);
  const saveStored = (h) => idb("readwrite", (s) => s.put(h, KEY));
  const clearStored = () => idb("readwrite", (s) => s.delete(KEY));

  const loadScript = (src) => new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src + "?v=11"; el.onload = resolve; el.onerror = () => reject(new Error(tr(`Impossible de charger ${src}`, `Could not load ${src}`)));
    document.body.appendChild(el);
  });

  // ---------- Fenêtre de progression ----------
  const box = $("#importModal"), bar = $("#importBar"), msg = $("#importMsg"), title = $("#importTitle");
  const showProgress = (t, m, pct) => {
    box.hidden = false; title.textContent = t; msg.textContent = m;
    bar.style.width = pct == null ? "100%" : `${Math.round(pct)}%`;
    bar.classList.toggle("indeterminate", pct == null);
  };
  const showError = (e) => {
    showProgress(tr("Import impossible", "Import failed"), e.message || String(e), 0);
    $("#importClose").hidden = false;
  };
  $("#importClose").onclick = () => { box.hidden = true; $("#importClose").hidden = true; };

  // ---------- Mode démo (index.html?demo) : données fictives, rien n'est enregistré ----------
  const DEMO = new URLSearchParams(location.search).has("demo");
  const leaveDemo = () => location.replace(location.pathname);

  // ---------- Import ----------
  let current = null; // données affichées (null en mode démo : les données fictives ne comptent pas)
  let busy = false;
  async function importZip(file) {
    if (busy) return;
    if (!/\.zip$/i.test(file.name)) { showError(new Error(tr(`« ${file.name} » n'est pas un fichier .zip.`, `“${file.name}” is not a .zip file.`))); return; }
    busy = true;
    $("#importClose").hidden = true;
    try {
      const t0 = performance.now();
      showProgress(tr("Import de l'export Apple Santé", "Importing the Apple Health export"), tr("Lecture du zip…", "Reading the zip…"), 0);
      const data = await HealthImport.parseZip(file, (p) => {
        if (p.step === "xml") showProgress(tr("Import de l'export Apple Santé", "Importing the Apple Health export"),
          tr(`Lecture des mesures… ${p.records ? new Intl.NumberFormat(locale).format(p.records) + " relevés" : ""}`, `Reading measurements… ${p.records ? new Intl.NumberFormat(locale).format(p.records) + " records" : ""}`), (p.done / p.total) * 95);
        else if (p.step === "aggregate") showProgress(tr("Import de l'export Apple Santé", "Importing the Apple Health export"), tr("Nettoyage et calcul des moyennes…", "Cleaning up and computing averages…"), 96);
        else if (p.step === "ecg") showProgress(tr("Import de l'export Apple Santé", "Importing the Apple Health export"), tr("Lecture des ECG…", "Reading ECGs…"), 98);
      });
      if (!data.daily.length) throw new Error(tr("Aucune mesure trouvée dans cet export.", "No measurements found in this export."));

      // Export pas plus récent que les données affichées ? (l'iPhone renvoie parfois l'ancien zip)
      const oldLast = lastDay(current), newLast = lastDay(data);
      if (current && current.exportDate && data.exportDate === current.exportDate) {
        if (!confirm(tr(`Cet export est le même que celui déjà importé (exporté le ${current.exportDate.slice(0, 16)}).\n\nL'importer quand même ?`, `This export is the same as the one already imported (exported on ${current.exportDate.slice(0, 16)}).\n\nImport it anyway?`))) { box.hidden = true; return; }
      } else if (current && newLast < oldLast) {
        if (!confirm(tr(`Cet export s'arrête au ${frDate(newLast)}, avant les données affichées (${frDate(oldLast)}).\n\nC'est peut-être un ancien export. L'importer quand même ?`, `This export ends on ${frDate(newLast)}, before the data currently shown (${frDate(oldLast)}).\n\nIt may be an old export. Import it anyway?`))) { box.hidden = true; return; }
      }

      data.fileName = file.name;
      data.importedAt = new Date().toISOString();
      showProgress(tr("Import de l'export Apple Santé", "Importing the Apple Health export"), tr("Enregistrement…", "Saving…"), 99);
      await saveStored(data);
      localStorage.setItem("health.importNotice", JSON.stringify({
        file: file.name, exportDate: data.exportDate, seconds: Math.round((performance.now() - t0) / 1000),
        before: current ? { last: oldLast, days: current.daily.length, nights: current.nights.length, bp: current.bp?.length || 0, ecgs: current.ecgs.length } : null,
        after: { last: newLast, first: data.daily[0].date, days: data.daily.length, nights: data.nights.length, bp: data.bp.length, ecgs: data.ecgs.length },
        dupes: data.stats.dupes,
      }));
      showProgress(tr("Import terminé", "Import complete"), tr("Affichage des nouvelles données…", "Showing the new data…"), 100);
      if (DEMO) leaveDemo(); else location.reload();
    } catch (e) {
      console.error(e);
      showError(e);
    } finally {
      busy = false;
    }
  }

  // Bouton + glisser-déposer n'importe où dans la page
  const input = $("#importInput");
  $("#importBtn").onclick = () => input.click();
  const helpBox = $("#helpModal");
  const toggleHelp = (open) => { helpBox.hidden = !open; };
  $("#helpBtn").onclick = () => toggleHelp(true);
  $("#helpClose").onclick = () => toggleHelp(false);
  helpBox.onclick = (e) => { if (e.target === helpBox) toggleHelp(false); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleHelp(false); });
  input.onchange = () => { if (input.files[0]) importZip(input.files[0]); input.value = ""; };
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  document.addEventListener("dragenter", (e) => { if (hasFiles(e)) { dragDepth++; document.body.classList.add("dragging"); } });
  document.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dragging"); } });
  document.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); dragDepth = 0; document.body.classList.remove("dragging");
    const f = [...e.dataTransfer.files].find((x) => /\.zip$/i.test(x.name)) || e.dataTransfer.files[0];
    if (f) importZip(f);
  });

  // Vider : retour à la page vide (pour refaire un import de zéro)
  $("#clearBtn").onclick = async () => {
    if (!confirm(tr("Effacer les données importées dans ce navigateur ?\n\nLe zip et les fichiers du PC ne sont pas touchés : il suffira de réimporter export.zip.", "Delete the data imported in this browser?\n\nThe zip and the files on your computer are not affected: you can simply import export.zip again."))) return;
    await clearStored();
    localStorage.removeItem("health.importNotice");
    location.reload();
  };

  // ---------- Bannière d'information ----------
  // Compte rendu du dernier import ou, à défaut, période couverte. Reste affichée jusqu'à « OK », puis revient au prochain import.
  function showNotice() {
    const SEEN = "health.noticeSeen";
    if (localStorage.getItem(SEEN) === current.importedAt) return;
    const fmt = new Intl.NumberFormat(locale), first = current.daily[0].date, last = lastDay(current);
    const n = JSON.parse(localStorage.getItem("health.importNotice") || "null");
    const data = tr(`données du ${frDate(first)} au ${frDate(last)}`, `data from ${frDate(first)} to ${frDate(last)}`);
    let text;
    if (n) {
      const a = n.after, b = n.before, delta = (k) => b ? ` (${a[k] - b[k] >= 0 ? "+" : ""}${fmt.format(a[k] - b[k])})` : "";
      text = tr(`Export importé${n.exportDate ? ` (exporté le ${frDate(n.exportDate)} à ${n.exportDate.slice(11, 16)})` : ""} en ${n.seconds} s : `,
        `Export imported${n.exportDate ? ` (exported on ${frDate(n.exportDate)} at ${n.exportDate.slice(11, 16)})` : ""} in ${n.seconds} s: `) +
        `${data}${b ? tr(` (avant : ${frDate(b.last)})`, ` (before: ${frDate(b.last)})`) : ""} · ` +
        tr(`${fmt.format(a.days)} jours${delta("days")} · ${fmt.format(a.nights)} nuits${delta("nights")} · ${fmt.format(a.bp)} relevés de tension${delta("bp")} · ${fmt.format(a.ecgs)} ECG${delta("ecgs")} · ${fmt.format(n.dupes)} doublons ignorés.`,
          `${fmt.format(a.days)} days${delta("days")} · ${fmt.format(a.nights)} nights${delta("nights")} · ${fmt.format(a.bp)} blood pressure readings${delta("bp")} · ${fmt.format(a.ecgs)} ECGs${delta("ecgs")} · ${fmt.format(n.dupes)} duplicates ignored.`);
    } else text = `${data[0].toUpperCase()}${data.slice(1)} · ${tr(`importées le ${frDate(current.importedAt)}`, `imported on ${frDate(current.importedAt)}`)}.`;
    const el = $("#importNotice"), p = document.createElement("p"), close = document.createElement("button");
    p.textContent = text;
    close.className = "ghost"; close.textContent = "OK";
    close.onclick = () => {
      localStorage.setItem(SEEN, current.importedAt);
      localStorage.removeItem("health.importNotice");
      el.hidden = true;
    };
    el.replaceChildren(p, close);
    el.hidden = false;
  }

  function showDemoNotice() {
    const el = $("#importNotice"), p = document.createElement("p"), close = document.createElement("button");
    p.textContent = tr("Mode démo : ces données sont fictives et générées dans ton navigateur. Importe ton export.zip pour voir les tiennes.",
      "Demo mode: this data is made up and generated in your browser. Import your export.zip to see your own.");
    close.className = "ghost"; close.textContent = tr("Quitter la démo", "Leave demo");
    close.onclick = leaveDemo;
    el.replaceChildren(p, close);
    el.classList.add("demo");
    el.hidden = false;
  }

  // ---------- Démarrage ----------
  (async () => {
    if (DEMO) {
      await loadScript("demo-data.js");
      window.HEALTH = window.DemoData.make();
      showDemoNotice();
      await loadScript("coach.js");
      await loadScript("app.js");
      return;
    }
    const stored = await loadStored();
    current = stored || null;
    // Sans export importé, seule la page d'accueil est affichée
    window.HEALTH = current;
    if (!current) {
      $("#emptyState").hidden = false;
      $("#iphoneView").hidden = true;
    }
    await loadScript("coach.js");
    await loadScript("app.js");
    if (!current) return;
    $("#clearBtn").hidden = false;
    showNotice();
  })().catch((e) => { console.error(e); showError(e); });
})();

/* Dashboard Santé — lit window.HEALTH (rempli par import-ui.js à partir du zip importé) */
(() => {
  "use strict";
  const H = window.HEALTH; // null tant qu'aucun export n'est importé : la page d'accueil est affichée
  const GOALS = window.Goals?.list || []; // jalons de poids (goals.js)
  const $ = (s) => document.querySelector(s);
  const { tr, ecgName, locale, MONTHS, WEEKDAYS } = window.I18n;
  const nf = (d = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: d, minimumFractionDigits: d });

  // ---------- Dates (UTC pour éviter les décalages d'heure d'été) ----------
  const toD = (s) => new Date(s + "T00:00:00Z");
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const frDate = (s) => { const d = toD(s); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
  const hm = (min) => { if (min == null) return "—"; const t = Math.round(min); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")}`; }; // arrondi avant découpage : jamais « 7 h 60 »

  // ---------- Index des données ----------
  const byDate = new Map((H?.daily || []).map((r) => [r.date, { ...r }]));
  for (const n of H?.nights || []) {
    const row = byDate.get(n.night) || { date: n.night };
    Object.assign(row, { deep: n.deep, core: n.core, rem: n.rem, awake: n.awake, sleep: n.asleep });
    byDate.set(n.night, row);
  }
  const FIRST = [...byDate.keys()].sort()[0];
  const LAST = [...byDate.keys()].sort().at(-1);
  // Jalons de poids : atteint si la dernière pesée est au jalon ou en dessous (même règle que le débrief de coach.js)
  const lastWeight = [...byDate.values()].filter((r) => r.weight != null).sort((a, b) => a.date < b.date ? -1 : 1).at(-1)?.weight;
  const goalReached = (g) => lastWeight != null && lastWeight <= g.weight;
  /** Date depuis laquelle le poids n'est plus repassé au-dessus du jalon */
  const weighIns = [...byDate.values()].filter((r) => r.weight != null).sort((a, b) => a.date < b.date ? -1 : 1);
  const goalReachedOn = (g) => { const i = weighIns.findLastIndex((r) => r.weight > g.weight); return goalReached(g) && i >= 0 ? weighIns[i + 1].date : null; };
  const goalKg = (g) => `${nf(Number.isInteger(g.weight) ? 0 : 1).format(g.weight)} kg`;
  const nightsByDate = new Map((H?.nights || []).map((n) => [n.night, n]));

  // ---------- État ----------
  const state = {
    period: localStorage.getItem("health.period") || "3m",
    theme: localStorage.getItem("health.theme") || "dark",
    day: null, night: null, ecg: 0, ringDay: null,
  };
  // Périodes : data-p = nombre + unité (d = jours, m = mois, y = ans), libellé lu sur le bouton
  const PERIOD_TXT = Object.fromEntries([...document.querySelectorAll("#periods button")].map((b) => [b.dataset.p, b.dataset.long]));
  if (!(state.period in PERIOD_TXT)) state.period = "3m"; // ancienne valeur mémorisée

  /** Début de période : fin - N jours/mois/ans + 1 jour (mois calendaires, ex. 1 mois = 29 août → 28 sept.) */
  const periodStart = (end, p) => {
    const n = parseInt(p, 10), unit = p.slice(-1);
    if (unit === "d") return addDays(end, -(n - 1));
    const d = toD(end), day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - (unit === "y" ? 12 * n : n));
    const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, dim));
    return addDays(iso(d), 1);
  };

  const range = () => {
    const end = LAST;
    const start = periodStart(end, state.period);
    const span = (toD(end) - toD(start)) / 864e5 + 1;
    const gran = span <= 120 ? "day" : span <= 1100 ? "week" : "month";
    return { start, end, span, gran };
  };

  const bucketOf = (date, gran) => {
    if (gran === "day") return date;
    if (gran === "month") return date.slice(0, 7) + "-01";
    const d = toD(date); const wd = (d.getUTCDay() + 6) % 7; // lundi = 0
    d.setUTCDate(d.getUTCDate() - wd); return iso(d);
  };
  const bucketLabel = (b, gran) => {
    if (gran === "day") { const d = toD(b); return `${WEEKDAYS[d.getUTCDay()]} ${frDate(b)}`; }
    if (gran === "week") return tr(`Semaine du ${frDate(b)}`, `Week of ${frDate(b)}`);
    const d = toD(b); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  const GRAN_TXT = { day: tr("par jour", "per day"), week: tr("moyenne par semaine", "weekly average"), month: tr("moyenne par mois", "monthly average") };

  /** Agrège les jours [start,end] par bucket. reducers : {clé: "mean"|"min"|"max"} */
  function aggregate(keys, reducers = {}) {
    const { start, end, gran } = range();
    const buckets = new Map();
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const b = bucketOf(d, gran);
      if (!buckets.has(b)) buckets.set(b, {});
      const row = byDate.get(d); if (!row) continue;
      const acc = buckets.get(b);
      for (const k of keys) if (row[k] != null) (acc[k] ||= []).push(row[k]);
    }
    return [...buckets].map(([b, acc]) => {
      const out = { date: b };
      for (const k of keys) {
        const v = acc[k]; const red = reducers[k] || "mean";
        out[k] = !v ? null : red === "min" ? Math.min(...v) : red === "max" ? Math.max(...v) : v.reduce((a, x) => a + x, 0) / v.length;
      }
      return out;
    });
  }

  // ---------- Couleurs depuis le CSS ----------
  let C = {};
  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    for (const k of ["page", "surface", "surface-2", "ink", "ink-2", "muted", "grid", "baseline", "border",
      "blue", "orange", "aqua", "yellow", "magenta", "violet", "red", "good", "critical", "deep", "core", "rem", "awake"])
      C[k] = cs.getPropertyValue("--" + k).trim();
  };
  const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, "0");

  const STAGES = [
    { key: "deep", label: tr("Profond", "Deep") }, { key: "core", label: "Core" },
    { key: "rem", label: tr("Paradoxal (REM)", "REM") }, { key: "awake", label: tr("Éveil", "Awake") },
  ];

  // ---------- ECharts : fabrique commune ----------
  const charts = {};
  const chart = (id) => charts[id] ||= echarts.init(document.getElementById(id), null, { renderer: "canvas" });

  const tipBox = () => ({
    backgroundColor: C["surface-2"], borderColor: C.border, borderWidth: 1, padding: [8, 12],
    textStyle: { color: C.ink, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", fontSize: 12 },
    extraCssText: "border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,.25);",
  });
  const tipRow = (color, value, label, band) =>
    `<div style="display:flex;align-items:center;gap:8px;margin-top:4px">` +
    `<span style="display:inline-block;width:12px;height:${band ? 8 : 2}px;border-radius:2px;background:${color};${band ? "opacity:.4" : ""}"></span>` +
    `<b style="font-size:13px">${value}</b><span style="color:${C["ink-2"]}">${label}</span></div>`;
  const tipHead = (t) => `<div style="color:${C["ink-2"]};margin-bottom:2px">${t}</div>`;

  /** Libellés d'axe en français, un seul niveau par graduation (évite « 29 Jul Aug ») */
  const frTick = (gran) => (v) => {
    const d = new Date(v), m = MONTHS[d.getMonth()];
    if (d.getMonth() === 0 && d.getDate() === 1) return String(d.getFullYear());
    if (gran === "month") return d.getMonth() === 0 ? String(d.getFullYear()) : m;
    if (gran === "week" || d.getDate() === 1) return m;
    return `${d.getDate()} ${m}`;
  };

  function timeBase({ yMin, yMax, yFmt } = {}) {
    const { start, end, gran } = range();
    const pad = gran === "day" ? 0.5 : gran === "week" ? 3.5 : 15;
    return {
      animationDuration: 350,
      textStyle: { fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" },
      grid: { left: 8, right: 12, top: 14, bottom: 6, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "line", lineStyle: { color: C.muted, width: 1 } }, ...tipBox() },
      xAxis: {
        type: "time",
        min: +toD(start) - pad * 864e5, max: +toD(end) + pad * 864e5,
        axisLine: { lineStyle: { color: C.baseline } }, axisTick: { show: false },
        axisLabel: { color: C.muted, hideOverlap: true, formatter: frTick(gran) },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value", scale: true, min: yMin, max: yMax,
        splitLine: { lineStyle: { color: C.grid, width: 1 } }, axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.muted, formatter: yFmt },
      },
      dataZoom: [{ type: "inside", filterMode: "none" }],
    };
  }
  const ts = (date) => +toD(date);
  const ticksFor = (id) => document.getElementById(id).clientWidth < 600 ? 3 : 8;
  const noData = (id, msg = tr("Aucune donnée sur cette période", "No data for this period")) => {
    chart(id).setOption({
      graphic: { type: "text", left: "center", top: "middle", style: { text: msg, fill: C.muted, fontSize: 13 } },
      xAxis: { show: false }, yAxis: { show: false }, series: [],
    }, true);
  };
  const isEmpty = (rows, keys) => rows.every((r) => keys.every((k) => r[k] == null));
  const barWidth = () => { const n = aggregate([]).length; return Math.max(2, Math.min(24, Math.floor(900 / n * 0.6))); };

  // ---------- Tables de données (modal) ----------
  const tableFns = {};
  function fillTable(tbl, cols, rows) {
    tbl.replaceChildren();
    const thead = tbl.createTHead().insertRow();
    for (const c of cols) { const th = document.createElement("th"); th.textContent = c.label; if (c.num) th.className = "num"; thead.appendChild(th); }
    const tb = tbl.createTBody();
    if (!rows.length) { const td = tb.insertRow().insertCell(); td.colSpan = cols.length; td.className = "empty"; td.textContent = tr("Aucune donnée sur cette période", "No data for this period"); return; }
    for (const r of rows) {
      const tr = tb.insertRow();
      for (const c of cols) { const td = tr.insertCell(); td.textContent = c.fmt(r); if (c.num) td.className = "num"; }
    }
  }
  const openTable = (title, cols, rows) => {
    $("#modalTitle").textContent = title;
    fillTable($("#modalTable"), cols, rows);
    $("#modal").hidden = false;
  };
  $("#modalClose").onclick = () => ($("#modal").hidden = true);
  $("#modal").onclick = (e) => { if (e.target.id === "modal") $("#modal").hidden = true; };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#modal").hidden = true; });
  document.querySelectorAll(".card .tbl").forEach((btn) => {
    btn.onclick = () => { const k = btn.closest(".card").dataset.card; tableFns[k]?.(); };
  });
  const colDate = () => { const { gran } = range(); return { label: gran === "day" ? "Date" : gran === "week" ? tr("Semaine", "Week") : tr("Mois", "Month"), fmt: (r) => bucketLabel(r.date, gran) }; };
  const colNum = (label, key, d = 0, unit = "") => ({ label, num: true, fmt: (r) => r[key] == null ? "—" : nf(d).format(r[key]) + unit });

  /** Graphe ligne simple, une série (réutilisé pour VFC, poids, SpO2...) */
  function lineChart({ id, key, color, label, unit, d = 0, yMin, yMax, connect = false, card, title, area = true, ref, latest }) {
    const rows = aggregate([key]).filter(() => true);
    const { gran, end } = range();
    // latest : en vue semaine/mois, le dernier point montre la dernière mesure plutôt que la moyenne de la période en cours
    if (latest && gran !== "day") {
      const i = rows.findLastIndex((r) => r[key] != null);
      if (i >= 0) {
        for (let day = end; day >= rows[i].date; day = addDays(day, -1)) {
          const v = byDate.get(day)?.[key];
          if (v != null) { rows[i] = { ...rows[i], [key]: v, latestOn: day }; break; }
        }
      }
    }
    tableFns[card] = () => openTable(title, [colDate(), colNum(label, key, d, " " + unit)], rows.filter((r) => r[key] != null).reverse());
    if (isEmpty(rows, [key])) return noData(id);
    const dataPts = rows.map((r) => [ts(r.date), r[key] == null ? null : +r[key].toFixed(d + 1)]);
    const nPts = rows.filter((r) => r[key] != null).length;
    const opt = timeBase({ yMin, yMax });
    opt.tooltip.formatter = (ps) => {
      const p = ps[0]; const r = rows[p.dataIndex];
      const st = ref?.status && r[key] != null ? ref.status(r[key]) : null;
      return tipHead(bucketLabel(r.date, gran)) + tipRow(color, r[key] == null ? "—" : `${nf(d).format(r[key])} ${unit}`, r.latestOn ? tr(`dernière mesure, le ${frDate(r.latestOn)}`, `last reading, ${frDate(r.latestOn)}`) : label) +
        (st ? `<div style="margin-top:4px;color:${C["ink-2"]}">${st.icon} ${st.text}</div>` : "");
    };
    opt.series = [{
      type: "line", data: dataPts, connectNulls: connect, smooth: 0.2,
      lineStyle: { width: 2, color, cap: "round", join: "round" },
      itemStyle: { color, borderColor: C.surface, borderWidth: 2 },
      symbol: "circle", symbolSize: 8, showSymbol: nPts < 60,
      areaStyle: area ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(color, 0.22) }, { offset: 1, color: alpha(color, 0) }]) } : undefined,
      z: 3,
    }];
    if (ref) opt.series.push(refSeries(ref));
    opt.xAxis.splitNumber = ticksFor(id);
    chart(id).setOption(opt, true);
  }

  /** Valeurs de référence : bandeaux (zones) et lignes horizontales, libellés en encre neutre. `soft` : ligne discrète (pointillés) */
  function refSeries({ bands = [], lines = [] }) {
    const lab = (text, position) => ({ show: true, formatter: text, position, color: C["ink-2"], fontSize: 11 });
    return {
      type: "line", data: [], silent: true, z: 1,
      markArea: {
        silent: true,
        data: bands.map((b) => [{ yAxis: b.from, itemStyle: { color: alpha(C[b.color], 0.12) }, label: lab(b.label, "insideTopLeft") }, { yAxis: b.to }]),
      },
      markLine: {
        silent: true, symbol: "none",
        data: lines.map((l) => ({ yAxis: l.y, lineStyle: { color: C[l.color], width: 1, type: l.soft ? [6, 4] : "solid", opacity: 0.8 },
          label: { ...lab(l.label, "insideStartTop"), ...(l.soft && { color: C["ink-2"], fontSize: 10.5, opacity: 0.9 }) } })),
      },
    };
  }

  function barChart({ id, key, color, label, unit, d = 0, card, title }) {
    const rows = aggregate([key]);
    tableFns[card] = () => openTable(title, [colDate(), colNum(label, key, d, " " + unit)], rows.filter((r) => r[key] != null).reverse());
    if (isEmpty(rows, [key])) return noData(id);
    const { gran } = range();
    const opt = timeBase({ yMin: 0 });
    opt.yAxis.scale = false;
    opt.tooltip.axisPointer = { type: "shadow", shadowStyle: { color: alpha(C.muted, 0.08) } };
    opt.tooltip.formatter = (ps) => { const r = rows[ps[0].dataIndex]; return tipHead(bucketLabel(r.date, gran)) + tipRow(color, r[key] == null ? "—" : `${nf(d).format(r[key])} ${unit}`, label + (gran === "day" ? "" : tr(" (moy./jour)", " (avg/day)"))); };
    const avg = rows.filter((r) => r[key] != null).reduce((a, r, _, arr) => a + r[key] / arr.length, 0);
    opt.series = [{
      type: "bar", data: rows.map((r) => [ts(r.date), r[key] == null ? null : Math.round(r[key])]), barWidth: barWidth(),
      itemStyle: { color, borderRadius: [4, 4, 0, 0] }, emphasis: { itemStyle: { color: alpha(color, 0.8) } },
      markLine: {
        silent: true, symbol: "none", data: [{ yAxis: Math.round(avg) }],
        lineStyle: { color: C["ink-2"], type: "solid", width: 1, opacity: 0.6 },
        label: { color: C["ink-2"], formatter: tr(`moy. ${nf(0).format(avg)}`, `avg ${nf(0).format(avg)}`), position: "insideEndTop", fontSize: 11 },
      },
    }];
    opt.xAxis.splitNumber = ticksFor(id);
    chart(id).setOption(opt, true);
  }

  // ---------- KPI ----------
  let sparkCharts = [];

  /** Carte « Jalons » : atteints / total, restants, prochain jalon et un segment par jalon (indépendante de la période) */
  function goalsTile() {
    const div = (cls, text = "") => { const e = document.createElement("div"); e.className = cls; e.textContent = text; return e; };
    const done = GOALS.filter(goalReached).length, left = GOALS.length - done, next = GOALS.find((g) => !goalReached(g));
    const el = div("kpi"), lab = div("label"), dot = document.createElement("span");
    el.dataset.k = "goals";
    dot.className = "dot"; dot.style.background = C.good;
    lab.append(dot, tr("Jalons", "Milestones"));
    const manage = document.createElement("button");
    manage.type = "button"; manage.className = "ghost kpi-btn"; manage.textContent = GOALS.length ? tr("Gérer", "Manage") : tr("Ajouter", "Add"); manage.onclick = () => window.Goals.open();
    if (!GOALS.length) { el.append(lab, manage, div("value", "—"), div("delta", tr("Aucun jalon pour l'instant", "No milestones yet"))); return el; }
    const v = div("value", String(done)), s = document.createElement("small");
    s.textContent = tr(`/ ${GOALS.length} atteint${done > 1 ? "s" : ""}`, `/ ${GOALS.length} reached`); v.appendChild(s);
    const bar = div("goal-bar");
    for (const g of GOALS) { const seg = document.createElement("i"); if (goalReached(g)) seg.className = "done"; seg.title = goalKg(g); bar.appendChild(seg); }
    el.append(lab, manage, v, div("delta", left ? tr(`${left} restant${left > 1 ? "s" : ""}`, `${left} to go`) : tr("Tous atteints, bravo !", "All reached, well done!")));
    if (next) el.append(div("delta", tr(`Prochain : ${goalKg(next)}${next.by ? ` · ${frDate(next.by)}` : ""}`, `Next: ${goalKg(next)}${next.by ? ` · ${frDate(next.by)}` : ""}`)));
    el.append(bar);
    return el;
  }

  function renderKpis() {
    const { start, end, span } = range();
    sparkCharts.forEach((c) => c.dispose()); sparkCharts = [];
    const pStart = addDays(start, -span), pEnd = addDays(start, -1);
    const vals = (k, s, e) => { const out = []; for (let d = s; d <= e; d = addDays(d, 1)) { const r = byDate.get(d); if (r?.[k] != null) out.push([d, r[k]]); } return out; };
    const mean = (a) => a.length ? a.reduce((x, [, v]) => x + v, 0) / a.length : null;
    const box = $("#kpis"); box.replaceChildren();

    const tiles = [
      { k: "weight", label: tr("Poids", "Weight"), unit: "kg", d: 1, color: C.blue, mode: "last" },
      { k: "vo2max", label: "VO2 max", unit: "mL/kg/min", d: 1, color: C.magenta, mode: "last" },
      { k: "restingHR", label: tr("FC au repos", "Resting HR"), unit: "bpm", d: 0, color: C.red },
      { k: "hrv", label: tr("VFC (SDNN)", "HRV (SDNN)"), unit: "ms", d: 0, color: C.violet },
      { k: "sleep", label: tr("Sommeil / nuit", "Sleep / night"), unit: "", d: 0, color: C.core, fmt: hm },
      { k: "steps", label: tr("Pas / jour", "Steps / day"), unit: "", d: 0, color: C.aqua },
      { k: "spo2", label: "SpO₂", unit: "%", d: 1, color: C.blue },
      { k: "activeEnergy", label: tr("Énergie active", "Active energy"), unit: "kcal", d: 0, color: C.yellow },
    ];
    for (const t of tiles) {
      const cur = vals(t.k, start, end);
      let value, delta = "";
      if (t.mode === "last") {
        value = cur.length ? cur.at(-1)[1] : null;
        if (cur.length > 1) {
          // Tendance = dernière pesée de la période − première pesée de la période
          const dv = value - cur[0][1];
          const sign = dv > 0 ? "▲ +" : dv < 0 ? "▼ −" : "= ";
          delta = tr(`${sign}${nf(t.d).format(Math.abs(dv))} ${t.unit} sur ${PERIOD_TXT[state.period]}`, `${sign}${nf(t.d).format(Math.abs(dv))} ${t.unit} over ${PERIOD_TXT[state.period]}`);
          t.detail = tr(`${nf(t.d).format(cur[0][1])} le ${frDate(cur[0][0])} → ${nf(t.d).format(value)} le ${frDate(cur.at(-1)[0])}`, `${nf(t.d).format(cur[0][1])} on ${frDate(cur[0][0])} → ${nf(t.d).format(value)} on ${frDate(cur.at(-1)[0])}`);
          t.spark = true;
        } else if (cur.length === 1) delta = tr(`une seule mesure sur ${PERIOD_TXT[state.period]} (${frDate(cur[0][0])})`, `only one reading over ${PERIOD_TXT[state.period]} (${frDate(cur[0][0])})`);
        else if (!cur.length) { const all = vals(t.k, FIRST, end); if (all.length) { value = all.at(-1)[1]; delta = tr(`dernière mesure le ${frDate(all.at(-1)[0])}`, `last reading on ${frDate(all.at(-1)[0])}`); } }
      } else {
        value = mean(cur);
        const prev = mean(vals(t.k, pStart, pEnd));
        if (value != null && prev != null) {
          const dv = value - prev;
          const fdv = t.fmt ? (dv < 0 ? "−" : "+") + hm(Math.abs(dv)) : (dv > 0 ? "+" : "") + nf(t.d).format(dv);
          delta = tr(`${dv > 0 ? "▲" : dv < 0 ? "▼" : "="} ${fdv} vs période précédente`, `${dv > 0 ? "▲" : dv < 0 ? "▼" : "="} ${fdv} vs previous period`);
        } else if (value != null) delta = tr(`moyenne sur ${cur.length} jour${cur.length > 1 ? "s" : ""}`, `average over ${cur.length} day${cur.length > 1 ? "s" : ""}`);
      }
      const el = document.createElement("div"); el.className = "kpi"; el.dataset.k = t.k;
      const lab = document.createElement("div"); lab.className = "label";
      const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = t.color;
      lab.append(dot, t.label);
      const v = document.createElement("div"); v.className = "value";
      if (value == null) v.textContent = "—";
      else { v.textContent = t.fmt ? t.fmt(value) : nf(t.d).format(value); if (t.unit) { const s = document.createElement("small"); s.textContent = t.unit; v.appendChild(s); } }
      const de = document.createElement("div"); de.className = "delta"; de.textContent = value == null ? tr("aucune donnée sur la période", "no data for this period") : delta;
      el.append(lab, v, de);
      if (t.detail) { const dt = document.createElement("div"); dt.className = "delta"; dt.textContent = t.detail; el.appendChild(dt); }
      box.appendChild(el);
      if (t.k === "weight" && window.Goals) box.appendChild(goalsTile());
      if (t.spark) {
        const sp = document.createElement("div"); sp.className = "spark"; el.appendChild(sp);
        const rows = aggregate([t.k]).filter((r) => r[t.k] != null);
        const sparkChart = echarts.init(sp); sparkCharts.push(sparkChart);
        sparkChart.setOption({
          animation: false, grid: { left: 2, right: 6, top: 6, bottom: 4 },
          xAxis: { type: "time", show: false }, yAxis: { type: "value", scale: true, show: false },
          series: [{
            type: "line", data: rows.map((r) => [ts(r.date), +r[t.k].toFixed(1)]), symbol: "none", smooth: 0.3,
            lineStyle: { width: 2, color: t.color }, areaStyle: { color: alpha(t.color, 0.12) },
            markPoint: { symbol: "circle", symbolSize: 7, silent: true, itemStyle: { color: t.color, borderColor: C.surface, borderWidth: 2 }, label: { show: false },
              data: [{ coord: [ts(rows.at(-1).date), +rows.at(-1)[t.k].toFixed(1)] }] },
          }],
        });
      }
    }
    window.Layout?.kpis(); // ordre choisi par glisser-déposer
  }

  // ---------- Cœur ----------
  // FC au repos d'un adulte : 60–100 bpm (plus bas fréquent chez les sportifs et pendant le sommeil)
  const HR_REF = { bands: [{ from: 60, to: 100, color: "good", label: tr("Zone normale au repos 60–100 bpm", "Normal resting range 60–100 bpm") }] };
  const restingStatus = (v) => v < 60 ? tr("! au repos sous 60 bpm (fréquent chez les sportifs)", "! below 60 bpm at rest (common in athletes)")
    : v <= 100 ? tr("✓ au repos dans la zone normale (60–100 bpm)", "✓ resting HR within the normal range (60–100 bpm)") : tr("! au repos au-dessus de 100 bpm", "! above 100 bpm at rest");

  function renderHr() {
    const rows = aggregate(["hrMin", "hrMax", "hrAvg", "restingHR"], { hrMin: "min", hrMax: "max" });
    const { gran } = range();
    $('[data-legend="hr"]').innerHTML = "";
    for (const [c, l, cls] of [[C.red, tr("Plage min–max", "Min–max range"), "band"], [C.red, tr("Moyenne", "Average"), "line"], [C.blue, tr("Au repos", "Resting"), "line"]]) {
      const s = document.createElement("span"); const i = document.createElement("i"); i.className = cls; i.style.background = c; s.append(i, l);
      $('[data-legend="hr"]').appendChild(s);
    }
    tableFns.hr = () => openTable(tr("Fréquence cardiaque", "Heart rate"), [colDate(), colNum("Min", "hrMin", 0, " bpm"), colNum(tr("Moyenne", "Average"), "hrAvg", 0, " bpm"), colNum("Max", "hrMax", 0, " bpm"), colNum(tr("Repos", "Resting"), "restingHR", 0, " bpm")],
      rows.filter((r) => r.hrAvg != null || r.restingHR != null).reverse());
    if (isEmpty(rows, ["hrAvg", "restingHR"])) return noData("chHr");
    const opt = timeBase();
    const X = (r) => ts(r.date);
    opt.tooltip.formatter = (ps) => {
      const r = rows[ps[0].dataIndex];
      if (r.hrAvg == null && r.restingHR == null) return tipHead(bucketLabel(r.date, gran)) + `<span style="color:${C.muted}">${tr("pas de mesure", "no reading")}</span>`;
      return tipHead(bucketLabel(r.date, gran)) +
        (r.hrAvg != null ? tipRow(C.red, `${r.hrMin}–${r.hrMax} bpm`, tr("plage", "range")) + tipRow(C.red, `${nf(0).format(r.hrAvg)} bpm`, tr("moyenne", "average")) : "") +
        (r.restingHR != null ? tipRow(C.blue, `${nf(0).format(r.restingHR)} bpm`, tr("au repos", "at rest")) +
          `<div style="margin-top:4px;color:${C["ink-2"]}">${restingStatus(r.restingHR)}</div>` : "");
    };
    const few = rows.filter((r) => r.hrAvg != null).length < 60;
    opt.series = [
      { type: "line", stack: "band", data: rows.map((r) => [X(r), r.hrMin]), lineStyle: { opacity: 0 }, symbol: "none", silent: true },
      { type: "line", stack: "band", data: rows.map((r) => [X(r), r.hrMax == null ? null : r.hrMax - r.hrMin]), lineStyle: { opacity: 0 }, symbol: "none", areaStyle: { color: alpha(C.red, 0.16) }, silent: true },
      { type: "line", data: rows.map((r) => [X(r), r.hrAvg == null ? null : Math.round(r.hrAvg)]), lineStyle: { width: 2, color: C.red }, itemStyle: { color: C.red, borderColor: C.surface, borderWidth: 2 }, symbol: "circle", symbolSize: 8, showSymbol: few },
      { type: "line", data: rows.map((r) => [X(r), r.restingHR == null ? null : Math.round(r.restingHR)]), lineStyle: { width: 2, color: C.blue }, itemStyle: { color: C.blue, borderColor: C.surface, borderWidth: 2 }, symbol: "circle", symbolSize: 8, showSymbol: few },
    ];
    opt.series.push(refSeries(HR_REF));
    const ch = chart("chHr"); ch.setOption(opt, true);
    ch.getZr().off("click");
    ch.getZr().on("click", (e) => {
      if (gran !== "day") return;
      const [x] = ch.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]);
      const d = iso(new Date(Math.round(x / 864e5) * 864e5));
      if (H.hrIntraday[d]) { state.day = d; $("#selDay").value = d; renderHrDay(); }
    });
  }

  function renderHrDay() {
    const days = Object.keys(H.hrIntraday).sort().reverse();
    const sel = $("#selDay");
    if (!sel.options.length) for (const d of days) sel.add(new Option(frDate(d), d));
    // Par défaut : dernier jour suffisamment mesuré (≥ 4 h de relevés), pas un jour à peine entamé
    if (!state.day) state.day = days.find((d) => H.hrIntraday[d].length >= 48) || days[0];
    sel.value = state.day;
    const pts = H.hrIntraday[state.day] || [];
    if (!pts.length) return noData("chHrDay", tr("Pas de mesure ce jour", "No readings that day"));
    const base = +toD(state.day);
    const off = new Date().getTimezoneOffset() * 60e3; // affichage en heure locale du relevé
    const opt = timeBase();
    opt.xAxis.min = base + off; opt.xAxis.max = base + off + 864e5;
    opt.xAxis.axisLabel.formatter = "{HH}:{mm}";
    opt.grid.top = 26;
    opt.tooltip.formatter = (ps) => { const [m, b] = pts[ps[0].dataIndex]; return tipHead(tr(`${frDate(state.day)} · ${String(Math.floor(m / 60)).padStart(2, "0")}h${String(m % 60).padStart(2, "0")}`, `${frDate(state.day)} · ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`)) + tipRow(C.red, `${b} bpm`, tr("fréquence cardiaque", "heart rate")); };
    const values = pts.map((p) => p[1]);
    const iMax = values.indexOf(Math.max(...values)), iMin = values.indexOf(Math.min(...values));
    opt.series = [{
      type: "line", data: pts.map(([m, b]) => [base + off + m * 60e3, b]), symbol: "none", smooth: 0.3,
      lineStyle: { width: 2, color: C.red }, areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: alpha(C.red, 0.2) }, { offset: 1, color: alpha(C.red, 0) }]) },
      markPoint: {
        symbol: "circle", symbolSize: 8, itemStyle: { color: C.red, borderColor: C.surface, borderWidth: 2 },
        label: { color: C["ink-2"], fontSize: 11, position: "top", formatter: (p) => `${p.value} bpm` },
        data: iMax === iMin ? [{ coord: [base + off + pts[iMax][0] * 60e3, pts[iMax][1]], value: pts[iMax][1] }]
          : [{ coord: [base + off + pts[iMax][0] * 60e3, pts[iMax][1]], value: pts[iMax][1] }, { coord: [base + off + pts[iMin][0] * 60e3, pts[iMin][1]], value: pts[iMin][1], label: { position: "bottom" } }],
      },
    }];
    opt.series.push(refSeries(HR_REF));
    chart("chHrDay").setOption(opt, true);
  }

  // ---------- Tension artérielle ----------
  // Automesure (HAS / ESH) : hypertension si moyenne ≥ 135 / 85 mmHg ; optimale < 120 / 80
  const bpStatus = (s, d) => s >= 135 || d >= 85 ? tr("! au-dessus du seuil d'hypertension en automesure (135/85)", "! above the home hypertension threshold (135/85)")
    : s < 120 && d < 80 ? tr("✓ optimale (< 120/80)", "✓ optimal (< 120/80)") : tr("✓ normale (< 135/85)", "✓ normal (< 135/85)");

  function renderBp() {
    const { start, end, gran } = range();
    const leg = $('[data-legend="bp"]'); leg.replaceChildren();
    for (const [c, l] of [[C.red, tr("Systolique", "Systolic")], [C.blue, tr("Diastolique", "Diastolic")]]) {
      const s = document.createElement("span"); const i = document.createElement("i"); i.className = "line"; i.style.background = c; s.append(i, l); leg.appendChild(s);
    }
    // Par jour : chaque relevé à son heure ; par semaine / mois : moyenne
    const readings = (H.bp || []).filter(([t]) => t.slice(0, 10) >= start && t.slice(0, 10) <= end);
    const rows = gran === "day"
      ? readings.map(([t, s, d]) => ({ x: +new Date(t.replace(" ", "T")), label: `${frDate(t.slice(0, 10))} · ${t.slice(11)}`, s, d }))
      : aggregate(["bpSys", "bpDia"]).filter((r) => r.bpSys != null).map((r) => ({ x: ts(r.date), label: bucketLabel(r.date, gran), s: r.bpSys, d: r.bpDia }));
    tableFns.bp = () => openTable(tr("Tension artérielle", "Blood pressure"), [
      { label: gran === "day" ? tr("Relevé", "Reading") : colDate().label, fmt: (r) => r.label },
      { label: tr("Systolique", "Systolic"), num: true, fmt: (r) => `${nf(0).format(r.s)} mmHg` },
      { label: tr("Diastolique", "Diastolic"), num: true, fmt: (r) => `${nf(0).format(r.d)} mmHg` },
    ], [...rows].reverse());
    if (!rows.length) {
      const last = (H.bp || []).at(-1);
      return noData("chBp", last ? tr(`Aucun relevé sur cette période (dernier : ${frDate(last[0].slice(0, 10))})`, `No readings for this period (latest: ${frDate(last[0].slice(0, 10))})`) : tr("Aucun relevé de tension", "No blood pressure readings"));
    }
    const opt = timeBase({ yMin: (v) => Math.min(50, Math.floor(v.min / 10) * 10), yMax: (v) => Math.max(150, Math.ceil(v.max / 10) * 10) });
    opt.tooltip.trigger = "item";
    opt.tooltip.formatter = (p) => {
      const r = rows[p.dataIndex];
      return tipHead(r.label) + tipRow(C.red, `${nf(0).format(r.s)} mmHg`, tr("systolique", "systolic")) + tipRow(C.blue, `${nf(0).format(r.d)} mmHg`, tr("diastolique", "diastolic")) +
        `<div style="margin-top:4px;color:${C["ink-2"]}">${bpStatus(r.s, r.d)}</div>`;
    };
    const line = (key, color, name) => ({
      name, type: "line", data: rows.map((r) => [r.x, Math.round(r[key])]), connectNulls: true, smooth: 0.2,
      lineStyle: { width: 2, color }, itemStyle: { color, borderColor: C.surface, borderWidth: 2 },
      symbol: "circle", symbolSize: 9, showSymbol: true, z: 3,
    });
    opt.series = [line("s", C.red, tr("Systolique", "Systolic")), line("d", C.blue, tr("Diastolique", "Diastolic")),
      refSeries({ lines: [{ y: 135, color: "critical", label: tr("135 : seuil systolique", "135: systolic threshold") }, { y: 85, color: "orange", label: tr("85 : seuil diastolique", "85: diastolic threshold") }] })];
    opt.xAxis.splitNumber = ticksFor("chBp");
    chart("chBp").setOption(opt, true);
  }

  // ---------- Sommeil ----------
  function renderSleep() {
    const rows = aggregate(["deep", "core", "rem", "awake", "sleep"]);
    const { gran } = range();
    const leg = $('[data-legend="sleep"]'); leg.replaceChildren();
    for (const s of STAGES) { const sp = document.createElement("span"); const i = document.createElement("i"); i.style.background = C[s.key]; sp.append(i, s.label); leg.appendChild(sp); }
    tableFns.sleep = () => openTable(tr("Sommeil", "Sleep"), [colDate(), { label: tr("Sommeil total", "Total sleep"), num: true, fmt: (r) => hm(r.sleep) }, ...STAGES.map((s) => ({ label: s.label, num: true, fmt: (r) => hm(r[s.key]) }))],
      rows.filter((r) => r.sleep != null).reverse());
    renderStageSummary(rows);
    if (isEmpty(rows, ["sleep"])) return noData("chSleep");
    const opt = timeBase({ yMin: 0, yFmt: (v) => `${v} h` });
    opt.yAxis.scale = false;
    opt.tooltip.axisPointer = { type: "shadow", shadowStyle: { color: alpha(C.muted, 0.08) } };
    opt.tooltip.formatter = (ps) => {
      const r = rows[ps[0].dataIndex];
      if (r.sleep == null) return tipHead(bucketLabel(r.date, gran)) + `<span style="color:${C.muted}">${tr("pas de donnée", "no data")}</span>`;
      const n = gran === "day" ? nightsByDate.get(r.date) : null;
      return tipHead((gran === "day" ? tr("Nuit du ", "Night of ") : "") + bucketLabel(r.date, gran)) +
        `<div style="font-size:16px;font-weight:600;margin:2px 0 4px">${hm(r.sleep)} <span style="font-size:12px;font-weight:400;color:${C["ink-2"]}">${tr("de sommeil", "asleep")}${n ? ` · ${n.start.slice(11)} → ${n.end.slice(11)}` : ""}</span></div>` +
        [...STAGES].reverse().map((s) => tipRow(C[s.key], hm(r[s.key]), s.label, true)).join("");
    };
    const bw = barWidth();
    opt.series = STAGES.map((s, i) => ({
      name: s.label, type: "bar", stack: "sleep", barWidth: bw,
      data: rows.map((r) => [ts(r.date), r[s.key] == null ? null : +(r[s.key] / 60).toFixed(2)]),
      itemStyle: { color: C[s.key], borderColor: C.surface, borderWidth: bw > 6 ? 1 : 0, borderRadius: i === STAGES.length - 1 ? [4, 4, 0, 0] : 0 },
      emphasis: { focus: "none" },
    }));
    const ch = chart("chSleep"); ch.setOption(opt, true);
    ch.off("click");
    ch.on("click", (p) => {
      if (gran !== "day") return;
      const d = rows[p.dataIndex].date;
      if (nightsByDate.has(d)) { state.night = d; renderHypno(); }
    });
  }

  function renderStageSummary(rows) {
    const box = $("#stageSummary"); box.replaceChildren();
    const r = rows.filter((x) => x.sleep != null);
    if (!r.length) { const p = document.createElement("p"); p.className = "empty"; p.textContent = tr("Aucune donnée sur cette période", "No data for this period"); box.appendChild(p); return; }
    const avg = (k) => r.reduce((a, x) => a + (x[k] || 0), 0) / r.length;
    const total = STAGES.reduce((a, s) => a + avg(s.key), 0);
    for (const s of STAGES) {
      const v = avg(s.key), pct = total ? v / total * 100 : 0;
      const row = document.createElement("div"); row.className = "stage-row";
      const name = document.createElement("div"); name.className = "name"; name.textContent = s.key === "rem" ? "REM" : s.label;
      const track = document.createElement("div"); track.className = "track";
      const fill = document.createElement("div"); fill.className = "fill"; fill.style.width = pct + "%"; fill.style.background = C[s.key]; track.appendChild(fill);
      const val = document.createElement("div"); val.className = "val"; val.textContent = hm(v) + " ";
      const sm = document.createElement("small"); sm.textContent = nf(0).format(pct) + tr(" %", "%"); val.appendChild(sm);
      row.append(name, track, val); box.appendChild(row);
    }
    const tot = document.createElement("div"); tot.className = "total";
    const b = document.createElement("b"); b.textContent = hm(avg("sleep"));
    tot.append(b, tr(` de sommeil en moyenne sur ${r.length} ${range().gran === "day" ? "nuit" : "période"}${r.length > 1 ? "s" : ""}`, ` of sleep on average over ${r.length} ${range().gran === "day" ? "night" : "period"}${r.length > 1 ? "s" : ""}`));
    box.appendChild(tot);
  }

  function renderHypno() {
    const sel = $("#selNight");
    if (!sel.options.length) for (const n of [...H.nights].reverse()) sel.add(new Option(tr(`Nuit du ${frDate(n.night)}`, `Night of ${frDate(n.night)}`), n.night));
    if (!state.night) state.night = H.nights.at(-1)?.night;
    const n = nightsByDate.get(state.night);
    if (!n) return noData("chHypno", tr("Aucune nuit enregistrée", "No nights recorded"));
    sel.value = n.night;
    $("#nightInfo").textContent = tr(`${n.start.slice(11)} → ${n.end.slice(11)} · ${hm(n.asleep)} de sommeil · ${hm(n.awake)} d'éveil`, `${n.start.slice(11)} → ${n.end.slice(11)} · ${hm(n.asleep)} asleep · ${hm(n.awake)} awake`);
    const LEVELS = ["deep", "core", "rem", "awake"]; // bas -> haut
    const LAB = { deep: tr("Profond", "Deep"), core: "Core", rem: "REM", awake: tr("Éveil", "Awake") };
    const t0 = new Date(n.start.replace(" ", "T")).getTime();
    const data = n.segs.map(([a, b, st]) => ({ value: [t0 + a * 60e3, t0 + b * 60e3, LEVELS.indexOf(st), st], itemStyle: { color: C[st] } }));
    const fmtT = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    chart("chHypno").setOption({
      animationDuration: 350,
      textStyle: { fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif" },
      grid: { left: 8, right: 12, top: 10, bottom: 6, containLabel: true },
      tooltip: { trigger: "item", ...tipBox(), formatter: (p) => { const [a, b, , st] = p.value; return tipHead(`${fmtT(a)} → ${fmtT(b)}`) + tipRow(C[st], hm((b - a) / 60e3), LAB[st], true); } },
      xAxis: { type: "time", min: t0, max: new Date(n.end.replace(" ", "T")).getTime(), axisLine: { lineStyle: { color: C.baseline } }, axisTick: { show: false }, splitLine: { lineStyle: { color: C.grid } }, axisLabel: { color: C.muted, formatter: "{HH}:{mm}", hideOverlap: true } },
      yAxis: { type: "category", data: LEVELS.map((l) => LAB[l]), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: C["ink-2"] }, splitLine: { show: false } },
      dataZoom: [{ type: "inside", filterMode: "none" }],
      series: [{
        type: "custom", data, encode: { x: [0, 1], y: 2 },
        renderItem: (params, api) => {
          const s = api.coord([api.value(0), api.value(2)]), e = api.coord([api.value(1), api.value(2)]);
          const h = api.size([0, 1])[1] * 0.62;
          const w = Math.max(e[0] - s[0], 1);
          return { type: "rect", shape: { x: s[0], y: s[1] - h / 2, width: w, height: h, r: Math.min(4, w / 2) }, style: { fill: api.visual("color") }, emphasis: { style: { opacity: 0.8 } } };
        },
      }],
    }, true);
  }

  // ---------- ECG ----------
  function renderEcg() {
    const sel = $("#selEcg");
    if (!H.ecgs.length) return noData("chEcg", tr("Aucun ECG", "No ECG"));
    if (!sel.options.length) H.ecgs.forEach((e, i) => sel.add(new Option(e.date, i)));
    sel.value = state.ecg;
    const e = H.ecgs[state.ecg];
    $("#ecgInfo").textContent = tr(`${ecgName(e.classification)} · ${nf(0).format(e.samples.length / e.hz)} s à ${e.hz} Hz · dérivation DI`, `${ecgName(e.classification)} · ${nf(0).format(e.samples.length / e.hz)} s at ${e.hz} Hz · lead I`);
    const pts = e.samples.map((v, i) => [i / e.hz, v]);
    chart("chEcg").setOption({
      animation: false,
      grid: { left: 8, right: 12, top: 10, bottom: 6, containLabel: true },
      tooltip: { trigger: "axis", ...tipBox(), axisPointer: { type: "line", lineStyle: { color: C.muted } }, formatter: (ps) => tipHead(`${nf(2).format(ps[0].value[0])} s`) + tipRow(C.red, `${nf(0).format(ps[0].value[1])} µV`, "") },
      xAxis: { type: "value", min: 0, max: pts.at(-1)[0], axisLine: { lineStyle: { color: C.baseline } }, splitLine: { lineStyle: { color: C.grid } }, axisLabel: { color: C.muted, formatter: "{value} s" } },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: C.grid } }, axisLabel: { color: C.muted, formatter: "{value} µV" } },
      dataZoom: [{ type: "inside", start: 0, end: 34 }],
      series: [{ type: "line", data: pts, symbol: "none", sampling: "lttb", lineStyle: { width: 1.5, color: C.red } }],
    }, true);
  }


  // ---------- Anneaux d'activité (Bouger / Exercice / Debout, objectifs du jour lus dans l'export) ----------
  const RINGS = new Map((H?.rings || []).map((r) => [r.date, r]));
  // Couleurs Fitness : dégradé le long de l'anneau (début -> bout), `color` = teinte des chiffres
  const RING_DEFS = [
    { k: "move", g: "moveGoal", c0: "#ee1458", c1: "#ff3689", color: "#ff3385", label: tr("Bouger", "Move"), unit: "kcal", icon: "M-1,0 H1 M.2,-.8 L1,0 L.2,.8" },
    { k: "ex", g: "exGoal", c0: "#46e000", c1: "#b8ff00", color: "#a8f000", label: tr("Exercice", "Exercise"), unit: "min", icon: "M-.95,-.8 L-.1,0 L-.95,.8 M.05,-.8 L.9,0 L.05,.8" },
    { k: "stand", g: "standGoal", c0: "#00c4dc", c1: "#00ffd2", color: "#00e6d4", label: tr("Debout", "Stand"), unit: "h", icon: "M0,1 V-1 M-.8,-.2 L0,-1 L.8,-.2" },
  ];
  const ringPct = (r, d) => (r[d.g] > 0 ? r[d.k] / r[d.g] : 0);
  const ringsClosed = (r) => RING_DEFS.every((d) => r[d.g] > 0 && r[d.k] >= r[d.g]);

  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mixHex = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",")})`; };
  let ringUid = 0;

  /** Version nette pour les mini-anneaux du calendrier : arcs pleins (pas de segments), bouts arrondis, teinte unie */
  function miniRingsSvg(r, size, stroke, gap) {
    const c = size / 2, pad = 3, f2 = (v) => v.toFixed(2), id = "rm" + ++ringUid;
    let out = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-hidden="true" shape-rendering="geometricPrecision">`;
    out += `<circle cx="${c}" cy="${c}" r="${c}" fill="#000"/>`; // fond noir : les anneaux ressortent, comme sur l'Apple Watch
    RING_DEFS.forEach((d, i) => {
      const rad = c - pad - stroke / 2 - i * (stroke + gap), C = 2 * Math.PI * rad, p = ringPct(r, d);
      const arc = (frac, color) => `<circle cx="${c}" cy="${c}" r="${f2(rad)}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${f2(Math.max(0.01, C * frac))} ${f2(C)}" transform="rotate(-90 ${c} ${c})"/>`;
      // bout de l'arc avec une petite ombre portée vers l'avant
      const head = (t, color) => {
        const th = 2 * Math.PI * t, fid = `${id}h${++ringUid}`;
        return `<filter id="${fid}" x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="${f2(Math.cos(th) * 1.6)}" dy="${f2(Math.sin(th) * 1.6)}" stdDeviation="1.1" flood-color="#000" flood-opacity=".7"/></filter>` +
          `<circle cx="${f2(c + rad * Math.sin(th))}" cy="${f2(c - rad * Math.cos(th))}" r="${stroke / 2}" fill="${color}" filter="url(#${fid})"/>`;
      };
      out += `<circle cx="${c}" cy="${c}" r="${f2(rad)}" fill="none" stroke="${mixHex(d.c0, "#000000", 0.78)}" stroke-width="${stroke}"/>`;
      const base = mixHex(d.c0, d.c1, 0.65);
      if (p > 0) out += arc(Math.min(p, 1), base);
      if (p > 0.02 && p < 0.999) out += head(p, base);
      if (p > 1) { out += arc(Math.min(p - 1, 0.999), d.c1); if (p - 1 > 0.02 && p - 1 < 0.999) out += head(p - 1, d.c1); }
    });
    return out + "</svg>";
  }

  /** Trois anneaux concentriques (SVG) façon Fitness : piste teintée, dégradé angulaire, bouts arrondis,
   *  second tour avec ombre au-delà de 100 %. `big` ajoute les pictos de départ et plus de finesse. */
  function ringsSvg(r, size, stroke, gap, big) {
    if (!big) return miniRingsSvg(r, size, stroke, gap);
    const c = size / 2, id = "rg" + ++ringUid, dark = state.theme === "dark", N = big ? 72 : 16, f2 = (v) => v.toFixed(2);
    const pt = (rad, t) => [c + rad * Math.sin(2 * Math.PI * t), c - rad * Math.cos(2 * Math.PI * t)];
    const pad = Math.round(stroke * 0.25);
    let out = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-hidden="true">`;
    out += `<circle cx="${c}" cy="${c}" r="${c}" fill="#000"/>`; // fond noir : sépare et fait ressortir les anneaux
    const arc = (d, rad, to, shadow) => { // arc de 0 à `to` (fraction de tour), couleur selon l'angle
      const n = Math.max(2, Math.ceil(to * N));
      let o = "";
      for (let i = 0; i < n; i++) {
        const t0 = (to * i) / n, t1 = (to * (i + 1)) / n + (i < n - 1 ? 0.003 : 0), [x0, y0] = pt(rad, t0), [x1, y1] = pt(rad, t1);
        o += `<path d="M${f2(x0)} ${f2(y0)}A${f2(rad)} ${f2(rad)} 0 0 1 ${f2(x1)} ${f2(y1)}" fill="none" stroke="${mixHex(d.c0, d.c1, (t0 + t1) / 2)}" stroke-width="${f2(stroke + 0.8)}"/>`;
      }
      const [sx, sy] = pt(rad, 0), [ex, ey] = pt(rad, to);
      o += `<circle cx="${f2(sx)}" cy="${f2(sy)}" r="${f2(stroke / 2 + 0.4)}" fill="${d.c0}"/>`;
      let fid = "";
      if (shadow && big) { // ombre portée vers l'avant de la tête, sur le tour du dessous (comme Fitness)
        const th = 2 * Math.PI * to, k = stroke * 0.2;
        fid = `${id}s${++ringUid}`;
        o += `<filter id="${fid}" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="${f2(Math.cos(th) * k)}" dy="${f2(Math.sin(th) * k)}" stdDeviation="${f2(stroke * 0.13)}" flood-color="#000" flood-opacity=".55"/></filter>`;
      }
      if (to < 0.999) o += `<circle cx="${f2(ex)}" cy="${f2(ey)}" r="${f2(stroke / 2 + 0.4)}" fill="${mixHex(d.c0, d.c1, to)}"${fid ? ` filter="url(#${fid})"` : ""}/>`;
      return o;
    };
    RING_DEFS.forEach((d, i) => {
      const rad = c - pad - stroke / 2 - i * (stroke + gap), p = ringPct(r, d);
      out += `<circle cx="${c}" cy="${c}" r="${f2(rad)}" fill="none" stroke="${mixHex(d.c0, "#000000", 0.78)}" stroke-width="${stroke}"/>`;
      if (p > 0) out += arc(d, rad, Math.min(p, 0.9995), p < 0.999);
      if (p > 1) out += arc(d, rad, Math.min(p - 1, 0.9995), true);
      if (big) { // picto au départ de l'anneau, en haut
        const s = stroke * 0.24, [x, y] = pt(rad, 0);
        out += `<path d="${d.icon}" transform="translate(${f2(x)} ${f2(y)}) scale(${f2(s)})" fill="none" stroke="${p > 0 ? "rgba(0,0,0,.85)" : d.color}" stroke-width=".4" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
    });
    return out + "</svg>";
  }

  function renderRingDay() {
    const sel = $("#selRingDay"), box = $("#ringDay");
    const days = [...RINGS.keys()].sort().reverse();
    if (!days.length) {
      sel.hidden = true;
      box.innerHTML = `<p class="empty">${H.rings
        ? tr("Cet export ne contient aucun résumé d'activité (anneaux). Il vient de l'app Santé d'un iPhone associé à une Apple Watch ?", "This export has no activity summaries (rings). Is it from the Health app of an iPhone paired with an Apple Watch?")
        : tr("Ces données ont été importées avant l'ajout des anneaux. Clique sur « Vider », puis réimporte ton export.zip.", "This data was imported before rings were added. Click “Clear”, then re-import your export.zip.")}</p>`;
      return;
    }
    sel.hidden = false;
    if (!sel.options.length) for (const d of days) sel.add(new Option(frDate(d), d));
    if (!RINGS.has(state.ringDay)) state.ringDay = days[0];
    sel.value = state.ringDay;
    const r = RINGS.get(state.ringDay), N = nf(0);
    box.innerHTML = ringsSvg(r, 220, 24, 4, true) + `<ul class="ring-legend">` + RING_DEFS.map((d) => {
      const p = ringPct(r, d);
      return `<li><span class="ring-name">${d.label}</span>` +
        `<b style="color:${d.color}">${N.format(r[d.k])}${r[d.g] > 0 ? `<small>/${N.format(r[d.g])}</small>` : ""}<small class="u"> ${d.unit.toUpperCase()}</small></b>` +
        `<span class="ring-pct${p >= 1 ? " done" : ""}">${r[d.g] > 0 ? `${N.format(Math.round(p * 100))} %` : "—"}</span></li>`;
    }).join("") + `</ul>`;
  }

  function renderRingHist() {
    const box = $("#ringHist"), sum = $("#ringSum");
    if (!RINGS.size) { box.replaceChildren(); sum.replaceChildren(); return; }
    const { start, end } = range();
    const inRange = [...RINGS.values()].filter((r) => r.date >= start && r.date <= end);
    // Calendrier des 35 derniers jours de la période, semaines du lundi au dimanche
    const first = addDays(end, -34) > start ? addDays(end, -34) : start;
    const lead = (toD(first).getUTCDay() + 6) % 7;
    const heads = [1, 2, 3, 4, 5, 6, 0].map((i) => `<span class="rh-head">${WEEKDAYS[i].slice(0, 3)}</span>`).join("");
    let cells = "<span></span>".repeat(lead);
    for (let d = first; d <= end; d = addDays(d, 1)) {
      const r = RINGS.get(d), n = toD(d).getUTCDate();
      cells += r
        ? `<button type="button" class="rh-day${d === state.ringDay ? " sel" : ""}" data-d="${d}" title="${frDate(d)}" aria-label="${frDate(d)}">${ringsSvg(r, 88, 10, 3)}<span>${n}</span></button>`
        : `<span class="rh-day off" title="${frDate(d)}"><span>${n}</span></span>`;
    }
    box.innerHTML = `<div class="rh-grid">${heads}${cells}</div>`;
    box.querySelectorAll("button[data-d]").forEach((b) => b.onclick = () => { state.ringDay = b.dataset.d; renderRingDay(); renderRingHist(); });

    // Bilan de la période : part de jours où chaque anneau est fermé + meilleure série des trois fermés
    const N = nf(0), n = inRange.length;
    if (!n) { sum.innerHTML = `<p class="empty">${tr("Aucune donnée d'anneau sur cette période", "No ring data for this period")}</p>`; return; }
    let best = 0, run = 0, prev = null;
    for (const r of inRange) {
      run = ringsClosed(r) ? (prev && addDays(prev, 1) === r.date ? run : 0) + 1 : 0;
      prev = r.date; best = Math.max(best, run);
    }
    const all = inRange.filter(ringsClosed).length;
    sum.innerHTML = RING_DEFS.map((d) => {
      const c = inRange.filter((r) => r[d.g] > 0 && r[d.k] >= r[d.g]).length;
      return `<div><i style="background:${d.color}"></i><span>${d.label}</span><b>${N.format(Math.round((100 * c) / n))} %</b><small>${tr("des jours · anneau fermé", "of days · ring closed")}</small></div>`;
    }).join("") +
      `<div><i class="all"></i><span>${tr("Les 3 fermés", "All 3 closed")}</span><b>${N.format(all)}</b><small>${tr(`jour${all > 1 ? "s" : ""} sur ${N.format(n)} · série max ${N.format(best)}`, `day${all > 1 ? "s" : ""} of ${N.format(n)} · best streak ${N.format(best)}`)}</small></div>`;
  }

  function renderRings() { renderRingDay(); renderRingHist(); }

  // ---------- Rendu global ----------
  function renderAll() {
    readColors();
    if (!H) return; // pas d'export : la page d'accueil est affichée par import-ui.js
    const { start, end, gran } = range();
    $("#range").textContent = `${frDate(start)} → ${frDate(end)}`;
    document.querySelectorAll("#periods button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.p === state.period)));
    document.querySelectorAll("[data-gran]").forEach((el) => {
      el.dataset.base ||= el.textContent;
      el.textContent = `${el.dataset.base} · ${GRAN_TXT[gran]}`;
    });
    renderKpis();
    renderHr(); renderHrDay();
    lineChart({ id: "chHrv", key: "hrv", color: C.violet, label: tr("VFC", "HRV"), unit: "ms", card: "hrv", title: tr("Variabilité cardiaque", "Heart rate variability") });
    lineChart({ id: "chWalkHr", key: "walkHR", color: C.red, label: tr("FC à la marche", "Walking HR"), unit: "bpm", card: "walkhr", title: tr("FC à la marche", "Walking heart rate") });
    renderBp();
    renderSleep(); renderHypno();
    lineChart({ id: "chWeight", key: "weight", color: C.blue, label: tr("Poids", "Weight"), unit: "kg", d: 1, connect: true, card: "weight", title: tr("Poids", "Weight"), latest: true,
      // Jalons de poids (goals.js) : une ligne par jalon, l'axe descend jusqu'au dernier.
      // Rouge tant que le jalon n'est pas atteint, vert ensuite
      ...(GOALS.length && {
        yMin: (v) => Math.floor(Math.min(v.min, ...GOALS.map((g) => g.weight)) - 1),
        yMax: (v) => Math.ceil(Math.max(v.max, ...GOALS.map((g) => g.weight)) + 2),
        ref: { lines: GOALS.map((g) => {
          const reached = goalReached(g);
          const when = !reached && g.by ? ` · ${frDate(g.by)}` : ""; // atteint : poids et coche seulement, pour dégager la courbe
          return { y: g.weight, soft: true, color: reached ? "good" : "critical", label: `${reached ? "✓ " : ""}${goalKg(g)}${when}` };
        }) },
      }),
    });
    lineChart({ id: "chFat", key: "bodyFat", color: C.orange, label: tr("Masse grasse", "Body fat"), unit: "%", d: 1, connect: true, card: "fat", title: tr("Masse grasse", "Body fat"), latest: true });
    const vo2 = H && window.Coach?.vo2Ref(H.profile, LAST); // repères selon l'âge et le sexe lus dans l'export
    lineChart({
      id: "chVo2", key: "vo2max", color: C.magenta, label: "VO2 max", unit: "mL/kg/min", d: 1, connect: true, card: "vo2", title: "VO2 max",
      ...(vo2 && {
        yMax: (v) => Math.ceil(Math.max(vo2.mid + 2, v.max + 1)),
        yMin: (v) => Math.floor(Math.min(vo2.low, v.min) - 1),
        ref: {
          bands: [{ from: vo2.low, to: vo2.mid, color: "yellow", label: tr(`Zone habituelle ${vo2.who} (${nf(0).format(vo2.low)}–${nf(0).format(vo2.high)}), sous la médiane`, `Usual range, ${vo2.who} (${nf(0).format(vo2.low)}–${nf(0).format(vo2.high)}), below the median`) },
            { from: vo2.mid, to: vo2.high, color: "good", label: tr(`Au-dessus de la médiane (> ${nf(0).format(vo2.mid)})`, `Above the median (> ${nf(0).format(vo2.mid)})`) }],
          status: (v) => v < vo2.low ? { icon: "!", text: tr("sous la zone habituelle de ton âge", "below the usual range for your age") }
            : v < vo2.mid ? { icon: "✓", text: tr("dans la zone habituelle de ton âge", "within the usual range for your age") } : { icon: "✓", text: tr("au-dessus de la médiane de ton âge", "above the median for your age") },
        },
      }),
    });
    barChart({ id: "chSteps", key: "steps", color: C.aqua, label: tr("Pas", "Steps"), unit: tr("pas", "steps"), card: "steps", title: tr("Pas", "Steps") });
    barChart({ id: "chEnergy", key: "activeEnergy", color: C.yellow, label: tr("Énergie active", "Active energy"), unit: "kcal", card: "energy", title: tr("Énergie active", "Active energy") });
    lineChart({
      id: "chSpo2", key: "spo2", color: C.blue, label: "SpO₂", unit: "%", d: 1, yMin: (v) => Math.min(88, Math.floor(v.min)), yMax: 100, card: "spo2", title: tr("Oxygène sanguin", "Blood oxygen"), area: false,
      ref: {
        bands: [{ from: 95, to: 100, color: "good", label: tr("Zone normale 95–100 %", "Normal range 95–100%") }],
        lines: [{ y: 90, color: "critical", label: tr("Seuil bas 90 % — à signaler à un médecin si durable", "Low threshold 90% — tell a doctor if it lasts") }],
        status: (v) => v >= 95 ? { icon: "✓", text: tr("dans la zone normale (95–100 %)", "within the normal range (95–100%)") }
          : v >= 90 ? { icon: "!", text: tr("un peu bas (90–94 %)", "a little low (90–94%)") } : { icon: "⚠", text: tr("bas (< 90 %)", "low (< 90%)") },
      },
    });
    lineChart({
      id: "chResp", key: "respRate", color: C.aqua, label: tr("Fréq. respiratoire", "Respiratory rate"), unit: "/min", d: 1, card: "resp", title: tr("Fréquence respiratoire", "Respiratory rate"), area: false,
      yMin: (v) => Math.min(10, Math.floor(v.min)), yMax: (v) => Math.max(22, Math.ceil(v.max)),
      ref: {
        bands: [{ from: 12, to: 20, color: "good", label: tr("Zone normale 12–20 /min", "Normal range 12–20 /min") }],
        status: (v) => v < 12 ? { icon: "!", text: tr("plutôt basse (< 12 /min)", "rather low (< 12 /min)") }
          : v <= 20 ? { icon: "✓", text: tr("dans la zone normale (12–20 /min)", "within the normal range (12–20 /min)") } : { icon: "!", text: tr("plutôt élevée (> 20 /min)", "rather high (> 20 /min)") },
      },
    });
    renderEcg();
    renderRings();
    window.Coach?.render({ H, byDate, start, end, first: FIRST, ptxt: PERIOD_TXT[state.period], nf, frDate, hm });
  }

  // ---------- Événements ----------
  document.querySelectorAll("#periods button").forEach((b) => b.onclick = () => {
    state.period = b.dataset.p; localStorage.setItem("health.period", state.period); renderAll();
  });
  $("#themeToggle").onclick = () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("health.theme", state.theme);
    document.documentElement.dataset.theme = state.theme; renderAll();
  };
  if (window.Goals) {
    window.Goals.onChange = renderAll;
    window.Goals.status = (g) => { const on = goalReachedOn(g); return { reached: goalReached(g), on: on && frDate(on) }; };
    $("#goalsBtn").onclick = () => window.Goals.open();
  }
  $("#selDay").onchange = (e) => { state.day = e.target.value; renderHrDay(); };
  $("#selNight").onchange = (e) => { state.night = e.target.value; renderHypno(); };
  $("#selRingDay").onchange = (e) => { state.ringDay = e.target.value; renderRings(); };
  $("#selEcg").onchange = (e) => { state.ecg = +e.target.value; renderEcg(); };
  window.addEventListener("resize", () => { Object.values(charts).forEach((c) => c.resize()); sparkCharts.forEach((c) => c.resize()); });

  document.documentElement.dataset.theme = state.theme;
  renderAll();
})();

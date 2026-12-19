/* Import d'un export Apple Santé (export.zip) directement dans le navigateur.
   Mêmes règles de nettoyage que l'ancien build_data.py (résultat vérifié identique), même format (window.HEALTH).
   Tout se passe en local : le zip est lu depuis le disque, rien n'est envoyé nulle part.
   Utilisable aussi sous Node (tests) : HealthImport.parseZip(blob, onProgress). */
(function (root) {
  "use strict";

  const tr = root.I18n?.tr || ((fr) => fr); // sans i18n.js (Node) : messages en français
  const Q = "HKQuantityTypeIdentifier";
  // L'export garde les unités choisies sur l'iPhone : tout est ramené à kg, km, km/h, °C, kcal et mmHg
  const MASS = { lb: 0.45359237, st: 6.35029318, g: 0.001 }, ENERGY = { kJ: 1 / 4.184, cal: 0.001 };
  const UNITS = {
    BodyMass: MASS, LeanBodyMass: MASS, ActiveEnergyBurned: ENERGY, BasalEnergyBurned: ENERGY,
    DistanceWalkingRunning: { mi: 1.609344, m: 0.001, yd: 0.0009144, ft: 0.0003048 }, WalkingSpeed: { "mi/hr": 1.609344, "m/s": 3.6 },
    BloodPressureSystolic: { kPa: 7.50062 }, BloodPressureDiastolic: { kPa: 7.50062 },
  };
  const toStdUnit = (k, v, unit) => k === "BodyTemperature" && unit === "degF" ? (v - 32) / 1.8 : UNITS[k]?.[unit] ? v * UNITS[k][unit] : v;
  const SLEEP_TYPE = "HKCategoryTypeIdentifierSleepAnalysis";

  // Cumulatifs : plusieurs sources (iPhone, Watch, Health Sync...) enregistrent
  // les mêmes pas -> on garde, par jour, la source au total le plus élevé.
  const CUMULATIVE = {
    StepCount: "steps", DistanceWalkingRunning: "distance", ActiveEnergyBurned: "activeEnergy",
    BasalEnergyBurned: "basalEnergy", FlightsClimbed: "flights", AppleExerciseTime: "exerciseMin",
    TimeInDaylight: "daylightMin",
  };
  // Échantillons discrets : moyenne du jour, toutes sources confondues.
  const SAMPLED = {
    RestingHeartRate: ["restingHR", 1], HeartRateVariabilitySDNN: ["hrv", 1], OxygenSaturation: ["spo2", 100],
    RespiratoryRate: ["respRate", 1], WalkingSpeed: ["walkSpeed", 1], WalkingHeartRateAverage: ["walkHR", 1],
    BodyTemperature: ["bodyTemp", 1], VO2Max: ["vo2max", 1],
  };
  // Mesures corporelles : dernière valeur du jour.
  const BODY = { BodyMass: ["weight", 1], BodyFatPercentage: ["bodyFat", 100], LeanBodyMass: ["leanMass", 1] };
  const SLEEP_STAGE = {
    HKCategoryValueSleepAnalysisAwake: "awake", HKCategoryValueSleepAnalysisAsleepREM: "rem",
    HKCategoryValueSleepAnalysisAsleepCore: "core", HKCategoryValueSleepAnalysisAsleepDeep: "deep",
    HKCategoryValueSleepAnalysisAsleepUnspecified: "core", HKCategoryValueSleepAnalysisAsleep: "core",
    HKCategoryValueSleepAnalysisInBed: "inbed",
  };
  const USED_QUANTITY = new Set(["BloodPressureSystolic", "BloodPressureDiastolic", "HeartRate",
    ...Object.keys(CUMULATIVE), ...Object.keys(SAMPLED), ...Object.keys(BODY)]);

  // ---------- Arrondis identiques à Python (round : demi au pair, sur la valeur exacte) ----------
  function pyRound(x, n = 0) {
    if (!Number.isFinite(x)) return x;
    if (n === 0 && Number.isInteger(x)) return x;
    const p = 10 ** n, m = x * p, f = m - Math.floor(m);
    if (Math.abs(f - 0.5) > 1e-6) return Math.round(m) / p; // loin d'un demi : arrondi sans ambiguïté
    // Cas limite : développement décimal exact du double, puis demi au pair
    const neg = x < 0, s = Math.abs(x).toFixed(100), dot = s.indexOf(".");
    const ip = s.slice(0, dot), fp = s.slice(dot + 1), kept = fp.slice(0, n), rest = fp.slice(n);
    let N = BigInt(ip + kept);
    const first = rest[0];
    if (first > "5" || (first === "5" && /[1-9]/.test(rest.slice(1)))) N += 1n;
    else if (first === "5" && N % 2n === 1n) N += 1n;
    let digits = N.toString().padStart(n + 1, "0");
    if (n > 0) digits = digits.slice(0, -n) + "." + digits.slice(-n);
    const r = Number(digits);
    return neg ? -r : r;
  }
  const mean = (a) => { let s = 0; for (const v of a) s += v; return s / a.length; }; // exact pour des entiers

  // Moyenne exacte comme statistics.mean : somme rationnelle exacte, puis double le plus proche (demi au pair)
  const F64 = new DataView(new ArrayBuffer(8));
  function toFrac(x) { // x = num * 2^exp
    F64.setFloat64(0, x);
    const hi = F64.getUint32(0), lo = F64.getUint32(4), be = (hi >>> 20) & 0x7ff;
    let num = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
    if (be) num |= 1n << 52n;
    if (hi >>> 31) num = -num;
    return [num, (be || 1) - 1075];
  }
  function exactMean(a) {
    if (a.length === 1) return a[0];
    const fr = a.map(toFrac);
    const E = Math.min(...fr.map((f) => f[1]));
    let p = 0n;
    for (const [n, e] of fr) p += n << BigInt(e - E);
    if (p === 0n) return 0;
    const neg = p < 0n; if (neg) p = -p;
    const q = BigInt(a.length);
    // m = round(p * 2^s / q) avec 2^52 <= m < 2^53
    let s = 53 - (p.toString(2).length - q.toString(2).length);
    const div = (sh) => (sh >= 0 ? [(p << BigInt(sh)) / q, (p << BigInt(sh)) % q] : [p / (q << BigInt(-sh)), p % (q << BigInt(-sh))]);
    let [m, r] = div(s);
    while (m >= 1n << 53n) { s--; [m, r] = div(s); }
    while (m < 1n << 52n) { s++; [m, r] = div(s); }
    const den = s >= 0 ? q : q << BigInt(-s);
    if (2n * r > den || (2n * r === den && (m & 1n))) m += 1n;
    const v = Number(m) * 2 ** (E - s);
    return neg ? -v : v;
  }

  // Python float() : refuse vide / texte, accepte les espaces autour
  const toFloat = (v) => {
    if (v == null) return NaN;
    const t = v.trim();
    return t === "" ? NaN : Number(t);
  };
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const unescapeXml = (s) => s.indexOf("&") < 0 ? s : s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));

  // Dates "AAAA-MM-JJ HH:MM:SS +0100" lues sans fuseau, comme datetime.strptime(s[:19])
  const parseDt = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19));
  const fmtDay = (ms) => new Date(ms).toISOString().slice(0, 10);
  const fmtMin = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

  // Empreinte 53 bits d'un relevé (détection des doublons exacts sans garder toutes les chaînes en mémoire)
  function hash53(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }

  // ---------- Lecture du zip (central directory + DecompressionStream natif) ----------
  async function readZipEntries(blob) {
    const tailLen = Math.min(blob.size, 65557 + 20);
    const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error(tr("Ce fichier n'est pas un zip valide.", "This file is not a valid zip."));
    let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff) { // zip64
      const loc = eocd - 20;
      if (loc < 0 || tail.getUint32(loc, true) !== 0x07064b50) throw new Error(tr("Zip64 non pris en charge.", "Zip64 is not supported."));
      const z64 = new DataView(await blob.slice(Number(tail.getBigUint64(loc + 8, true)), Number(tail.getBigUint64(loc + 8, true)) + 56).arrayBuffer());
      count = Number(z64.getBigUint64(32, true)); cdSize = Number(z64.getBigUint64(40, true)); cdOff = Number(z64.getBigUint64(48, true));
    }
    const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    const entries = [];
    for (let p = 0, k = 0; k < count; k++) {
      if (cd.getUint32(p, true) !== 0x02014b50) throw new Error(tr("Zip corrompu (répertoire central).", "Corrupted zip (central directory)."));
      const method = cd.getUint16(p + 10, true);
      let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true);
      const nlen = cd.getUint16(p + 28, true), xlen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
      let off = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen));
      for (let x = p + 46 + nlen; x < p + 46 + nlen + xlen;) { // champ zip64 éventuel
        const id = cd.getUint16(x, true), sz = cd.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (off === 0xffffffff) { off = Number(cd.getBigUint64(q, true)); }
        }
        x += 4 + sz;
      }
      entries.push({ name, method, csize, usize, off });
      p += 46 + nlen + xlen + clen;
    }
    return entries;
  }

  async function entryStream(blob, e, onBytes) {
    const h = new DataView(await blob.slice(e.off, e.off + 30).arrayBuffer());
    if (h.getUint32(0, true) !== 0x04034b50) throw new Error(tr("Zip corrompu (en-tête local).", "Corrupted zip (local header)."));
    const start = e.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let s = blob.slice(start, start + e.csize).stream();
    if (onBytes) s = s.pipeThrough(new TransformStream({ transform(c, ctl) { onBytes(c.byteLength); ctl.enqueue(c); } }));
    if (e.method === 8) return s.pipeThrough(new DecompressionStream("deflate-raw"));
    if (e.method === 0) return s;
    throw new Error(tr(`Compression non prise en charge (${e.method}) pour ${e.name}.`, `Unsupported compression (${e.method}) for ${e.name}.`));
  }
  const entryText = async (blob, e) => new Response(await entryStream(blob, e)).text();

  // ---------- CSV minimal (équivalent csv.reader) ----------
  function parseCsv(text) {
    const rows = [];
    let row = [], field = "", q = false, i = 0, any = false;
    const endRow = () => { if (any) row.push(field); rows.push(row); row = []; field = ""; any = false; };
    for (; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') { q = true; any = true; }
      else if (c === ",") { row.push(field); field = ""; any = true; }
      else if (c === "\r") { if (text[i + 1] === "\n") i++; endRow(); }
      else if (c === "\n") endRow();
      else { field += c; any = true; }
    }
    if (any || row.length) endRow();
    return rows;
  }

  // ---------- Import complet ----------
  async function parseZip(blob, onProgress = () => {}) {
    const entries = await readZipEntries(blob);
    const xmlEntry = entries.find((e) => e.name === "export.xml" || e.name.endsWith("/export.xml"));
    if (!xmlEntry) throw new Error(tr("export.xml introuvable dans ce zip : est-ce bien l'export Apple Santé ?", "export.xml not found in this zip: is it really the Apple Health export?"));
    const dir = xmlEntry.name.slice(0, xmlEntry.name.length - "export.xml".length);

    const cumul = new Map();   // clé -> jour -> source -> somme
    const sampled = new Map(); // clé -> jour -> [valeurs]
    const body = new Map();    // clé -> jour -> [date, valeur]
    const hrRaw = new Map();   // jour -> [[minute, bpm]]
    const sleep = new Map();   // nuit -> source -> [[début, fin, phase]]
    const bp = new Map();      // "AAAA-MM-JJ HH:MM" -> {sys, dia}
    const seen = new Set();
    const ringMap = new Map(); // jour -> anneaux Activité (résumés quotidiens d'Apple, objectifs compris)
    let dupes = 0, records = 0, exportDate = null;
    const sub = (m, k) => { let v = m.get(k); if (!v) m.set(k, v = new Map()); return v; };
    const ATTR = /\s(\w+)="([^"]*)"/g;
    const TAG = /<(Record|ActivitySummary) /g;

    // <ActivitySummary dateComponents="2026-01-31" activeEnergyBurned=".." activeEnergyBurnedGoal=".." appleExerciseTime=".."
    //   appleExerciseTimeGoal=".." appleStandHours=".." appleStandHoursGoal=".."/> : un par jour, objectifs du jour inclus
    const RING_ATTR = { activeEnergyBurned: "move", activeEnergyBurnedGoal: "moveGoal", appleExerciseTime: "ex",
      appleExerciseTimeGoal: "exGoal", appleStandHours: "stand", appleStandHoursGoal: "standGoal" };
    function onActivity(tag) {
      let day = "";
      const r = {};
      ATTR.lastIndex = 0;
      for (let m; (m = ATTR.exec(tag));) {
        if (m[1] === "dateComponents") day = m[2].slice(0, 10);
        else if (m[1] in RING_ATTR) { const n = toFloat(m[2]); if (!Number.isNaN(n)) r[RING_ATTR[m[1]]] = n; }
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      // jours d'avant la montre : tout à zéro, sans objectif
      if (!(r.moveGoal > 0) && !(r.move > 0) && !(r.ex > 0) && !(r.stand > 0)) return;
      ringMap.set(day, {
        date: day, move: pyRound(r.move ?? 0), moveGoal: pyRound(r.moveGoal ?? 0),
        ex: pyRound(r.ex ?? 0), exGoal: pyRound(r.exGoal ?? 0), stand: pyRound(r.stand ?? 0), standGoal: pyRound(r.standGoal ?? 0),
      });
    }

    function onRecord(tag) {
      let t = "", src = "", sd = "", ed = "", unit = "", v;
      ATTR.lastIndex = 0;
      for (let m; (m = ATTR.exec(tag));) {
        switch (m[1]) {
          case "type": t = m[2]; break;
          case "sourceName": src = m[2]; break;
          case "startDate": sd = m[2]; break;
          case "endDate": ed = m[2]; break;
          case "value": v = m[2]; break;
          case "unit": unit = m[2]; break;
        }
      }
      records++;
      const isQ = t.startsWith(Q), k = isQ ? t.slice(Q.length) : "";
      // Seuls les types utilisés sont dédoublonnés (sans effet sur le résultat, moins de mémoire)
      if (isQ ? !USED_QUANTITY.has(k) : t !== SLEEP_TYPE) return;
      src = unescapeXml(src);
      if (v !== undefined) v = unescapeXml(v);
      // Health Sync importe parfois deux fois les mêmes mesures -> doublons exacts ignorés
      const sig = hash53(`${t}\u0001${src}\u0001${sd}\u0001${ed}\u0001${v === undefined ? "\u0002" : v}`);
      if (seen.has(sig)) { dupes++; return; }
      seen.add(sig);
      if (isQ) {
        const val = toStdUnit(k, toFloat(v), unit);
        if (Number.isNaN(val)) return;
        const day = sd.slice(0, 10);
        if (k === "BloodPressureSystolic" || k === "BloodPressureDiastolic") {
          // Tension (tensiomètre) : chaque relevé = une paire systolique / diastolique au même instant
          const key = sd.slice(0, 16);
          let r = bp.get(key); if (!r) bp.set(key, r = {});
          r[k.endsWith("Systolic") ? "sys" : "dia"] = val;
        } else if (k === "HeartRate") {
          let a = hrRaw.get(day); if (!a) hrRaw.set(day, a = []);
          a.push([+sd.slice(11, 13) * 60 + +sd.slice(14, 16), pyRound(val)]);
        } else if (k in CUMULATIVE) {
          const perSrc = sub(sub(cumul, CUMULATIVE[k]), day);
          perSrc.set(src, (perSrc.get(src) ?? 0) + val);
        } else if (k in SAMPLED) {
          const [key, f] = SAMPLED[k], perDay = sub(sampled, key);
          let a = perDay.get(day); if (!a) perDay.set(day, a = []);
          a.push(val * f);
        } else if (k in BODY) {
          const [key, f] = BODY[k], perDay = sub(body, key), prev = perDay.get(day);
          if (prev === undefined || sd > prev[0]) perDay.set(day, [sd, val * f]);
        }
      } else if (v in SLEEP_STAGE) {
        const s = parseDt(sd), e = parseDt(ed);
        // Nuit rattachée à la date du réveil (coucher 23h -> nuit du lendemain)
        const night = fmtDay(s + 6 * 3600e3);
        const perSrc = sub(sleep, night);
        let a = perSrc.get(src); if (!a) perSrc.set(src, a = []);
        a.push([s, e, SLEEP_STAGE[v]]);
      }
    }

    // ---- Lecture en flux de export.xml (plusieurs centaines de Mo décompressés) ----
    let read = 0;
    const total = xmlEntry.csize;
    onProgress({ step: "xml", done: 0, total });
    const reader = (await entryStream(blob, xmlEntry, (n) => { read += n; }))
      .pipeThrough(new TextDecoderStream()).getReader();
    let buf = "", lastReport = 0, profile = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let pos = 0;
      if (exportDate === null) {
        const m = /<ExportDate value="([^"]*)"/.exec(buf);
        if (m) exportDate = m[1];
      }
      if (profile === null) { // année et mois de naissance + sexe seulement : servent aux repères de VO2 max
        const me = /<Me [^>]*>/.exec(buf)?.[0];
        if (me) profile = {
          birth: /DateOfBirth="(\d{4}-\d{2})/.exec(me)?.[1] ?? null,
          sex: { HKBiologicalSexMale: "M", HKBiologicalSexFemale: "F" }[/BiologicalSex="([^"]*)"/.exec(me)?.[1]] ?? null,
        };
        else if (!buf.includes("<Record ") && buf.length < 1e6) continue; // en-tête coupé entre deux morceaux : on attend la suite
      }
      for (;;) {
        TAG.lastIndex = pos;
        const m = TAG.exec(buf);
        if (!m) { pos = Math.max(pos, buf.length - 17); break; }
        const i = m.index, j = buf.indexOf(">", i);
        if (j < 0) { pos = i; break; }
        if (m[1] === "Record") onRecord(buf.slice(i, j)); else onActivity(buf.slice(i, j));
        pos = j + 1;
      }
      buf = buf.slice(pos);
      if (read - lastReport > 256 * 1024) { lastReport = read; onProgress({ step: "xml", done: read, total, records }); }
    }
    onProgress({ step: "xml", done: total, total, records });

    // ---- Agrégation journalière ----
    onProgress({ step: "aggregate" });
    const days = new Map();
    const dayRow = (d) => { let r = days.get(d); if (!r) days.set(d, r = {}); return r; };
    for (const [key, perDay] of cumul) for (const [day, perSrc] of perDay)
      dayRow(day)[key] = pyRound(Math.max(...perSrc.values()), key === "distance" ? 2 : 0);
    for (const [key, perDay] of sampled) for (const [day, vals] of perDay) dayRow(day)[key] = pyRound(exactMean(vals), 1);
    for (const [key, perDay] of body) for (const [day, [, val]] of perDay) dayRow(day)[key] = pyRound(val, 1);
    // Tension : moyenne du jour + liste des relevés complets
    const bpReadings = [...bp.keys()].sort()
      .filter((t) => "sys" in bp.get(t) && "dia" in bp.get(t))
      .map((t) => [t, pyRound(bp.get(t).sys), pyRound(bp.get(t).dia)]);
    const bpDay = new Map();
    for (const [t, sy, di] of bpReadings) { const d = t.slice(0, 10); if (!bpDay.has(d)) bpDay.set(d, []); bpDay.get(d).push([sy, di]); }
    for (const [day, vals] of bpDay)
      Object.assign(dayRow(day), { bpSys: pyRound(mean(vals.map((v) => v[0]))), bpDia: pyRound(mean(vals.map((v) => v[1]))) });
    for (const [day, pts] of hrRaw) {
      let mn = Infinity, mx = -Infinity, sum = 0;
      for (const [, b] of pts) { if (b < mn) mn = b; if (b > mx) mx = b; sum += b; }
      Object.assign(dayRow(day), { hrMin: mn, hrMax: mx, hrAvg: pyRound(sum / pts.length) });
    }

    // ---- Sommeil : une source par nuit (celle qui a le plus de sommeil) ----
    const nights = [];
    for (const night of [...sleep.keys()].sort()) {
      let best = null, bestAsleep = -1;
      for (const segs of sleep.get(night).values()) {
        let asleep = 0;
        for (const [s, e, st] of segs) if (st !== "awake" && st !== "inbed") asleep += (e - s) / 1000;
        if (asleep > bestAsleep) { best = segs; bestAsleep = asleep; }
      }
      const segs = [...best].sort((a, b) => a[0] - b[0]);
      const noBed = segs.filter((x) => x[2] !== "inbed");
      const staged = [];
      let cursor = null; // chevauchements supprimés : chaque segment démarre au plus tôt à la fin du précédent
      for (let [s, e, st] of (noBed.length ? noBed : segs)) {
        if (cursor !== null && s < cursor) s = cursor;
        if (e > s) { staged.push([s, e, st]); cursor = e; }
      }
      const tot = {};
      for (const [s, e, st] of staged) tot[st] = (tot[st] ?? 0) + (e - s) / 1000 / 60;
      let asleepMin = 0;
      for (const [k, v] of Object.entries(tot)) if (k !== "awake" && k !== "inbed") asleepMin += v;
      if (asleepMin < 30) continue; // micro-siestes / artefacts
      const start = staged[0][0], end = staged.at(-1)[1];
      nights.push({
        night, start: fmtMin(start), end: fmtMin(end),
        asleep: pyRound(asleepMin), awake: pyRound(tot.awake ?? 0), rem: pyRound(tot.rem ?? 0),
        core: pyRound(tot.core ?? 0), deep: pyRound(tot.deep ?? 0),
        // segments en minutes depuis le coucher : [début, fin, phase]
        segs: staged.map(([s, e, st]) => [pyRound((s - start) / 60000, 1), pyRound((e - start) / 60000, 1), st]),
      });
      dayRow(night).sleep = pyRound(asleepMin);
    }

    // ---- Fréquence cardiaque intra-journalière (moyenne par 5 min) ----
    const hrIntraday = {};
    for (const [day, pts] of hrRaw) {
      const buckets = new Map();
      for (const [m, b] of pts) { const k = m - (m % 5); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(b); }
      hrIntraday[day] = [...buckets.keys()].sort((a, b) => a - b).map((m) => [m, pyRound(mean(buckets.get(m)))]);
    }

    // ---- ECG (electrocardiograms/) : µV, virgule décimale en français ("81,194" = 81.194), point en anglais ----
    onProgress({ step: "ecg" });
    const ecgEntries = entries
      .filter((e) => e.name.startsWith(dir + "electrocardiograms/") && e.name.endsWith(".csv") && !e.name.slice(dir.length + 19).includes("/"))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const ecgs = [];
    for (const e of ecgEntries) {
      const meta = {}, samples = [];
      for (const row of parseCsv(await entryText(blob, e))) {
        if (!row.length) continue;
        if (/^-?\d+(\.\d+)?$/.test(row[0]) && row.length <= 2) samples.push(Number(row.join(".")));
        else meta[row[0]] = row.slice(1).join(",");
      }
      ecgs.push({
        date: (meta["Date d’enregistrement"] ?? meta["Recorded Date"] ?? e.name.split("/").pop()).slice(0, 16),
        classification: meta.Classification ?? "",
        hz: parseInt((meta["Fréquence d’échantillonnage"] ?? meta["Sample Rate"] ?? "512").replace(/\D/g, ""), 10) || 512,
        samples: samples.map((s) => pyRound(s)),
      });
    }

    const now = new Date(), pad = (n) => String(n).padStart(2, "0");
    const daily = [...days.keys()].sort().map((d) => ({ date: d, ...days.get(d) }));
    return {
      generated: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
      daily, nights, hrIntraday, ecgs, bp: bpReadings,
      rings: [...ringMap.keys()].sort().map((d) => ringMap.get(d)),
      exportDate, profile, source: "import",
      stats: { records, dupes },
    };
  }

  root.HealthImport = { parseZip, pyRound };
})(typeof window !== "undefined" ? window : globalThis);

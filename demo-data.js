/* Données fictives pour le mode démo (index.html?demo).
   Générées dans le navigateur à chaque visite, jamais enregistrées : aucune donnée réelle n'est dans le dépôt.
   Même format que window.HEALTH produit par health-import.js. */
window.DemoData = (() => {
  "use strict";

  // Générateur pseudo-aléatoire à graine fixe : la démo est identique à chaque visite
  let seed = 20261217;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const r = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.toISOString().slice(0, 10);
  const fmt = (ms) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

  function make() {
    seed = 20261217;
    const DAYS = 3 * 365;
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const end = new Date(today.getTime() - 864e5); // la veille : dernier jour complet
    const start = new Date(end.getTime() - (DAYS - 1) * 864e5);
    const daily = [], nights = [], hrIntraday = {}, bp = [], rings = [];

    for (let i = 0; i < DAYS; i++) {
      const d = new Date(start.getTime() + i * 864e5), date = iso(d), t = i / DAYS;
      const dow = d.getUTCDay(), weekend = dow === 0 || dow === 6;
      const season = Math.cos(((d.getUTCMonth() + 0.5) / 12) * 2 * Math.PI); // + en hiver
      const fit = Math.min(1, t * 1.4); // progression sur la période

      const steps = Math.max(1200, Math.round(6200 + fit * 2800 - season * 900 + (weekend ? 1500 : 0) + gauss() * 2300));
      const row = {
        date,
        steps,
        distance: r(steps * 0.00074, 2),
        activeEnergy: Math.round(steps * 0.045 + 120 + gauss() * 60),
        basalEnergy: Math.round(1850 + gauss() * 25),
        flights: Math.max(0, Math.round(8 + gauss() * 5)),
        exerciseMin: Math.max(0, Math.round(18 + fit * 20 + (weekend ? 15 : 0) + gauss() * 14)),
        daylightMin: Math.max(5, Math.round(55 - season * 30 + gauss() * 25)),
        restingHR: Math.round(64 - fit * 6 + season * 1.5 + gauss() * 2),
        hrv: Math.max(15, Math.round(36 + fit * 9 + gauss() * 7)),
        respRate: r(14.6 + gauss() * 0.6, 1),
        walkSpeed: r(4.6 + fit * 0.3 + gauss() * 0.25, 1),
        walkHR: Math.round(102 - fit * 6 + gauss() * 4),
      };
      if (rnd() < 0.55) row.spo2 = Math.min(100, Math.round(96.5 + gauss() * 1.2));
      if (i % 9 === 0 || rnd() < 0.08) row.vo2max = r(36 + fit * 5 - season * 0.6 + gauss() * 0.7, 1);
      // Poids : 92 kg → 83 kg avec un plateau et un petit rebond l'hiver
      if (rnd() < 0.6) {
        const w = 92 - 9 * (1 - Math.exp(-t * 2.4)) + season * 0.5 + gauss() * 0.45;
        row.weight = r(w, 1);
        row.bodyFat = r(27 - 6 * (1 - Math.exp(-t * 2.4)) + gauss() * 0.6, 1);
        row.leanMass = r(row.weight * (1 - row.bodyFat / 100), 1);
      }
      // Tension : environ deux relevés par semaine la dernière année
      if (i > DAYS - 365 && rnd() < 0.28) {
        const n = rnd() < 0.5 ? 2 : 1, vals = [];
        for (let k = 0; k < n; k++) {
          const sys = Math.round(131 - fit * 8 + gauss() * 6), dia = Math.round(84 - fit * 5 + gauss() * 4);
          vals.push([sys, dia]);
          bp.push([`${date} ${pad(7 + k * 13)}:${pad(Math.floor(rnd() * 50))}`, sys, dia]);
        }
        row.bpSys = Math.round(vals.reduce((a, v) => a + v[0], 0) / n);
        row.bpDia = Math.round(vals.reduce((a, v) => a + v[1], 0) / n);
      }
      // FC sur une journée (90 derniers jours) : moyenne par tranche de 5 min
      if (i >= DAYS - 90) {
        const pts = [];
        for (let m = 0; m < 1440; m += 5) {
          const h = m / 60, awake = h > 7 && h < 23.2;
          let bpm = awake ? row.restingHR + 14 + 8 * Math.sin(((h - 7) / 16) * Math.PI) : row.restingHR - 6 + Math.abs(gauss()) * 3;
          if (awake && rnd() < 0.05) bpm += 25 + rnd() * 45; // marche, escaliers
          if (awake || rnd() < 0.5) pts.push([m, Math.round(bpm + gauss() * 3)]);
        }
        hrIntraday[date] = pts;
        row.hrMin = Math.min(...pts.map((p) => p[1]));
        row.hrMax = Math.max(...pts.map((p) => p[1]));
        row.hrAvg = Math.round(pts.reduce((a, p) => a + p[1], 0) / pts.length);
      }

      // Sommeil : nuit rattachée à la date du réveil
      if (rnd() < 0.94) {
        const bed = d.getTime() - 864e5 + (22.6 + (weekend ? 0.8 : 0) + gauss() * 0.6) * 3600e3;
        const total = (weekend ? 455 : 420) + fit * 15 + gauss() * 40;
        const segs = []; let cur = 0, k = 0, asleep = 0;
        const tot = { deep: 0, core: 0, rem: 0, awake: 0 };
        while (asleep < total) {
          const early = cur < total * 0.45;
          const phases = [["core", 25 + rnd() * 25], [early ? "deep" : "rem", early ? 15 + rnd() * 25 : 15 + rnd() * 20]];
          if (rnd() < 0.35) phases.push(["awake", 2 + rnd() * 6]);
          for (const [st, len] of phases) {
            segs.push([r(cur, 1), r(cur + len, 1), st]);
            tot[st] += len; if (st !== "awake") asleep += len; cur += len;
          }
          if (++k > 40) break;
        }
        nights.push({
          night: date, start: fmt(bed), end: fmt(bed + cur * 60e3),
          asleep: Math.round(asleep), awake: Math.round(tot.awake), rem: Math.round(tot.rem), core: Math.round(tot.core), deep: Math.round(tot.deep),
          segs,
        });
        row.sleep = Math.round(asleep);
      }
      daily.push(row);
      // Anneaux Activité : objectifs qui évoluent un peu, heures debout liées à l'activité du jour
      rings.push({
        date, move: row.activeEnergy, moveGoal: 400 + 50 * Math.floor(fit * 3), ex: row.exerciseMin, exGoal: 30,
        stand: Math.max(2, Math.min(16, Math.round(7 + steps / 2200 + gauss() * 1.6))), standGoal: 12,
      });
    }

    // ECG : trois enregistrements de 30 s à 512 Hz, rythme sinusal
    const ecgs = [];
    for (const back of [400, 160, 20]) {
      const hz = 512, bpm = 62 + rnd() * 10, beat = 60 / bpm, samples = [];
      const wave = (x, c, w, a) => a * Math.exp(-(((x - c) / w) ** 2));
      for (let n = 0; n < hz * 30; n++) {
        const x = ((n / hz) % beat) / beat;
        const v = wave(x, 0.18, 0.035, 120) - wave(x, 0.27, 0.01, 90) + wave(x, 0.3, 0.012, 900) - wave(x, 0.33, 0.012, 180) + wave(x, 0.55, 0.06, 220);
        samples.push(Math.round(v + gauss() * 12));
      }
      const day = iso(new Date(end.getTime() - back * 864e5));
      ecgs.push({ date: `${day} 0${8 + (back % 3)}:1${back % 7}`, classification: "Sinus rhythm", hz, samples });
    }

    const now = new Date();
    return {
      generated: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
      daily, nights, hrIntraday, ecgs, bp, rings,
      exportDate: `${iso(today)} 08:00:00`,
      profile: { birth: "1985-06", sex: "M" },
      source: "demo",
      stats: { records: 0, dupes: 0 },
      fileName: "demo",
      importedAt: "demo",
    };
  }

  return { make };
})();

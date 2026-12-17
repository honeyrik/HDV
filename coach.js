/* Débriefs coaching sous chaque section du dashboard.
   Règles simples sur la période choisie (et la période précédente de même durée), comparées à des repères généraux.
   Ce ne sont pas des avis médicaux. Appelé par app.js : Coach.render(ctx). */
window.Coach = (() => {
  "use strict";

  const { tr, ecgName } = window.I18n;
  // Jalons de poids, du plus lourd au plus léger : gérés dans l'app (goals.js), rien n'est écrit ici
  const GOALS = window.Goals?.list || [];
  const STEPS_REF = 7000; // repère général pour un adulte, pas un objectif personnel

  const LEVEL_TXT = { good: tr("Bon", "Good"), watch: tr("À surveiller", "Keep an eye on"), bad: tr("À améliorer", "Needs work"), info: "Info" };
  const RANK = { info: 0, good: 1, watch: 2, bad: 3 };

  const toD = (s) => new Date(s + "T00:00:00Z");
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDays = (s, n) => { const d = toD(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const daysBetween = (a, b) => (toD(b) - toD(a)) / 864e5;
  const mean = (a) => a.length ? a.reduce((x, v) => x + v, 0) / a.length : null;
  const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

  /** Pente (unités / jour) par régression linéaire sur des points [date, valeur] */
  const slope = (pts) => {
    const xs = pts.map(([d]) => daysBetween(pts[0][0], d)), ys = pts.map(([, v]) => v);
    const mx = mean(xs), my = mean(ys);
    const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    return den ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / den : 0;
  };
  /** Début et fin lissés (moyenne des 3 premières / 3 dernières mesures) pour limiter le bruit des pesées */
  const edges = (pts) => {
    const n = pts.length >= 6 ? 3 : 1;
    return [mean(pts.slice(0, n).map((p) => p[1])), mean(pts.slice(-n).map((p) => p[1]))];
  };

  let X; // contexte du rendu en cours

  const vals = (k, s, e) => {
    const out = [];
    for (let d = s; d <= e; d = addDays(d, 1)) { const v = X.byDate.get(d)?.[k]; if (v != null) out.push([d, v]); }
    return out;
  };
  const cur = (k, opt = {}) => vals(k, X.start, opt.cut ? X.end : X.endFull);
  const prev = (k, opt = {}) => vals(k, X.pStart, opt.cut ? X.pEnd : X.pEndFull);
  const f = (v, d = 0) => X.nf(d).format(v);
  const fGoal = (v) => f(v, Number.isInteger(v) ? 0 : 1); // jalons : 72,5 mais 70
  const sgn = (v, d = 0, unit = "") => (v > 0 ? "+" : v < 0 ? "−" : "±") + f(Math.abs(v), d) + unit;
  const pctChange = (a, b) => (b - a) / a * 100;
  const item = (lvl, text) => ({ lvl, text });
  /** La période précédente n'est comparable que si elle a assez de mesures (au moins un tiers de la période en cours) */
  const comparable = (c, p, min = 5) => c.length >= min && p.length >= min && p.length >= c.length / 3;

  // ---------- Corps ----------
  function body() {
    const out = [];
    const w = cur("weight");
    if (w.length < 2) {
      const all = vals("weight", X.first, X.end);
      out.push(item("info", all.length ? tr(`Pas assez de pesées sur ${X.ptxt} pour une tendance (dernière : ${f(all.at(-1)[1], 1)} kg le ${X.frDate(all.at(-1)[0])}).`, `Not enough weigh-ins over ${X.ptxt} for a trend (latest: ${f(all.at(-1)[1], 1)} kg on ${X.frDate(all.at(-1)[0])}).`) : tr("Aucune pesée.", "No weigh-ins.")));
    } else {
      const a = w[0][1], b = w.at(-1)[1], dw = b - a;
      const perWeek = slope(w) * 7, spanW = daysBetween(w[0][0], w.at(-1)[0]);
      const lvl = dw < -0.5 ? "good" : dw > 0.5 ? "bad" : "info";
      const dir = dw < -0.5 ? tr("en baisse", "down") : dw > 0.5 ? tr("en hausse", "up") : tr("stable", "stable");
      out.push(item(lvl, tr(`Poids ${dir} sur ${X.ptxt} : ${f(a, 1)} → ${f(b, 1)} kg (${sgn(dw, 1, " kg")}), soit ${sgn(perWeek, 2)} kg/semaine.`, `Weight ${dir} over ${X.ptxt}: ${f(a, 1)} → ${f(b, 1)} kg (${sgn(dw, 1, " kg")}), or ${sgn(perWeek, 2)} kg/week.`) +
        (spanW < 14 ? tr(" Tendance sur peu de jours, à confirmer.", " Trend over only a few days, still to be confirmed.") : "")));
      if (perWeek < -1 && spanW >= 21) out.push(item("watch", tr("Perte rapide (plus de 1 kg/semaine) : au-delà, on perd plus facilement du muscle. Garde des apports suffisants en protéines.", "Fast loss (more than 1 kg/week): beyond this, muscle is lost more easily. Keep your protein intake sufficient.")));
    }

    // Jalons : rythme des 4 dernières semaines, quelle que soit la période affichée
    const recent = vals("weight", addDays(X.endFull, -27), X.endFull);
    const last = vals("weight", X.first, X.endFull).at(-1);
    if (GOALS.length && last && recent.length >= 4) {
      const [lastDay, lastW] = last;
      const rate = -slope(recent) * 7; // kg perdus par semaine (> 0 = baisse)
      const eta = (g) => X.frDate(addDays(lastDay, Math.round((lastW - g) / rate * 7)));
      const reached = GOALS.filter((g) => lastW <= g.weight);
      const todo = GOALS.filter((g) => lastW > g.weight);
      if (reached.length) out.push(item("good", tr(`Jalon${reached.length > 1 ? "s" : ""} atteint${reached.length > 1 ? "s" : ""} : ${reached.map((g) => fGoal(g.weight) + " kg").join(", ")}. Bravo !`, `Milestone${reached.length > 1 ? "s" : ""} reached: ${reached.map((g) => fGoal(g.weight) + " kg").join(", ")}. Well done!`)));
      const next = todo[0];
      if (!next) out.push(item("good", tr(`Tous les jalons sont atteints (${f(lastW, 1)} kg) : l'enjeu est maintenant de stabiliser.`, `All milestones reached (${f(lastW, 1)} kg): the goal now is to stay stable.`)));
      else {
        const gap = lastW - next.weight;
        const then = todo.slice(1).map((g) => (rate > 0 ? tr(`${fGoal(g.weight)} kg vers le ${eta(g.weight)}`, `${fGoal(g.weight)} kg around ${eta(g.weight)}`) : `${fGoal(g.weight)} kg`) +
          (g.by ? tr(` (échéance : ${X.frDate(g.by)})`, ` (target: ${X.frDate(g.by)})`) : "")).join(tr(", puis ", ", then "));
        const after = then ? tr(` Ensuite : ${then}.`, ` Next: ${then}.`) : "";
        let head = tr(`Prochain jalon : ${fGoal(next.weight)} kg, encore ${f(gap, 1)} kg à perdre.`, `Next milestone: ${fGoal(next.weight)} kg, ${f(gap, 1)} kg to go.`);
        if (rate <= 0) out.push(item("bad", tr(`${head} Le poids ne baisse plus sur les 4 dernières semaines.${after}`, `${head} Weight has stopped going down over the last 4 weeks.${after}`)));
        else if (next.by && lastDay < next.by) {
          const weeks = daysBetween(lastDay, next.by) / 7, need = gap / weeks;
          const by = X.frDate(next.by);
          head += tr(` Pour le ${by}, il faut −${f(need, 2)} kg/sem ; tu fais −${f(rate, 2)} kg/sem sur 4 semaines`, ` To get there by ${by}, you need −${f(need, 2)} kg/wk; you are at −${f(rate, 2)} kg/wk over 4 weeks`);
          out.push(item(rate >= need ? "good" : "watch", tr(`${head}, ${rate >= need ? `en bonne voie (arrivée estimée le ${eta(next.weight)})` : `rythme un peu juste (projection ≈ ${f(lastW - rate * weeks, 1)} kg)`}.${after}`, `${head}, ${rate >= need ? `on track (estimated arrival ${eta(next.weight)})` : `slightly too slow (projection ≈ ${f(lastW - rate * weeks, 1)} kg)`}.${after}`)));
        } else out.push(item("good", tr(`${head} À ton rythme actuel (−${f(rate, 2)} kg/sem sur 4 semaines), arrivée estimée le ${eta(next.weight)}.${after}`, `${head} At your current pace (−${f(rate, 2)} kg/wk over 4 weeks), estimated arrival ${eta(next.weight)}.${after}`)));
      }
    }

    // Composition (estimation de la balance à impédance, à prendre avec recul)
    const lean = cur("leanMass"), fat = cur("bodyFat");
    if (w.length >= 2 && lean.length >= 2 && daysBetween(w[0][0], w.at(-1)[0]) >= 21) {
      const dw = edges(w)[1] - edges(w)[0], [l0, l1] = edges(lean), dl = l1 - l0;
      const fatTxt = fat.length >= 2 ? tr(` Masse grasse : ${f(edges(fat)[0], 1)} → ${f(edges(fat)[1], 1)} %.`, ` Body fat: ${f(edges(fat)[0], 1)} → ${f(edges(fat)[1], 1)}%.`) : "";
      if (dw < -1) {
        const share = Math.max(0, -dl) / -dw;
        if (share > 0.35) out.push(item("watch", tr(`Environ ${f(share * 100)} % du poids perdu serait de la masse maigre (${sgn(dl, 1, " kg")}, estimation de la balance).${fatTxt} Le renforcement musculaire 2 à 3 fois par semaine et assez de protéines aident à la préserver.`, `About ${f(share * 100)}% of the weight lost may be lean mass (${sgn(dl, 1, " kg")}, estimated by the scale).${fatTxt} Strength training 2 to 3 times a week and enough protein help preserve it.`)));
        else out.push(item("good", tr(`La perte vient surtout de la graisse : masse maigre ${sgn(dl, 1, " kg")}.${fatTxt}`, `The loss comes mostly from fat: lean mass ${sgn(dl, 1, " kg")}.${fatTxt}`)));
      } else if (fatTxt) out.push(item("info", fatTxt.trim()));
    }
    return out;
  }

  // ---------- Cœur ----------
  function heart() {
    const out = [];
    const r = cur("restingHR"), rp = prev("restingHR");
    if (r.length) {
      const m = mean(r.map((p) => p[1]));
      const zone = m < 60 ? tr("sous 60 bpm, typique d'un cœur entraîné", "below 60 bpm, typical of a trained heart") : m <= 100 ? tr("dans la zone normale", "within the normal range") : tr("au-dessus de la normale", "above normal");
      if (comparable(r, rp)) {
        const d = m - mean(rp.map((p) => p[1]));
        if (d <= -1.5) out.push(item("good", tr(`FC au repos en baisse : ${f(m)} bpm en moyenne (${sgn(d, 1)} vs période précédente), ${zone}. Le cœur travaille moins au repos, bon signe de forme.`, `Resting HR down: ${f(m)} bpm on average (${sgn(d, 1)} vs previous period), ${zone}. The heart works less at rest, a good sign of fitness.`)));
        else if (d >= 2) out.push(item("watch", tr(`FC au repos en hausse : ${f(m)} bpm (${sgn(d, 1)} vs période précédente). Souvent lié à la fatigue, au stress, au manque de sommeil ou à un début de maladie.`, `Resting HR up: ${f(m)} bpm (${sgn(d, 1)} vs previous period). Often linked to fatigue, stress, lack of sleep or the start of an illness.`)));
        else out.push(item("good", tr(`FC au repos stable à ${f(m)} bpm, ${zone}.`, `Resting HR stable at ${f(m)} bpm, ${zone}.`)));
      } else out.push(item("info", tr(`FC au repos : ${f(m)} bpm en moyenne, ${zone}.`, `Resting HR: ${f(m)} bpm on average, ${zone}.`)));
    }
    const h = cur("hrv"), hp = prev("hrv");
    if (h.length) {
      const m = mean(h.map((p) => p[1]));
      if (comparable(h, hp)) {
        const pc = pctChange(mean(hp.map((p) => p[1])), m);
        if (pc >= 8) out.push(item("good", tr(`VFC en hausse : ${f(m)} ms (${sgn(pc, 0, " %")}). Meilleure récupération, le système nerveux est plus détendu.`, `HRV up: ${f(m)} ms (${sgn(pc, 0, "%")}). Better recovery, the nervous system is more relaxed.`)));
        else if (pc <= -8) out.push(item("watch", tr(`VFC en baisse : ${f(m)} ms (${sgn(pc, 0, " %")}). Récupération moins bonne : sommeil, stress ou effort intense à surveiller.`, `HRV down: ${f(m)} ms (${sgn(pc, 0, "%")}). Poorer recovery: watch out for sleep, stress or intense effort.`)));
        else out.push(item("good", tr(`VFC stable à ${f(m)} ms (${sgn(pc, 0, " %")}). Compare-la surtout à toi-même : c'est sa tendance qui compte.`, `HRV stable at ${f(m)} ms (${sgn(pc, 0, "%")}). Compare it mainly with yourself: the trend is what matters.`)));
      } else out.push(item("info", tr(`VFC : ${f(m)} ms en moyenne sur ${h.length} mesure${h.length > 1 ? "s" : ""}.`, `HRV: ${f(m)} ms on average over ${h.length} reading${h.length > 1 ? "s" : ""}.`)));
    }
    const wk = cur("walkHR"), wkp = prev("walkHR");
    if (comparable(wk, wkp, 2)) {
      const m = mean(wk.map((p) => p[1])), d = m - mean(wkp.map((p) => p[1]));
      if (d <= -2) out.push(item("good", tr(`FC à la marche en baisse (${f(m)} bpm, ${sgn(d, 0)}) : le même effort te coûte moins de battements.`, `Walking HR down (${f(m)} bpm, ${sgn(d, 0)}): the same effort costs you fewer beats.`)));
      else if (d >= 3) out.push(item("watch", tr(`FC à la marche en hausse (${f(m)} bpm, ${sgn(d, 0)}) : marches plus rapides, chaleur ou fatigue ?`, `Walking HR up (${f(m)} bpm, ${sgn(d, 0)}): faster walks, heat or fatigue?`)));
    }
    if (!out.length) out.push(item("info", tr(`Pas de mesure cardiaque sur ${X.ptxt}.`, `No heart readings over ${X.ptxt}.`)));
    return out;
  }

  // ---------- Tension artérielle ----------
  // Repères en automesure (HAS / ESH) : hypertension si moyenne ≥ 135/85 ; optimale < 120/80
  function bloodPressure() {
    const all = X.H.bp || [];
    if (!all.length) return [item("info", tr("Aucun relevé de tension pour l'instant.", "No blood pressure readings yet."))];
    const r = all.filter(([t]) => t.slice(0, 10) >= X.start && t.slice(0, 10) <= X.endFull);
    if (!r.length) { const l = all.at(-1); return [item("info", tr(`Aucun relevé sur ${X.ptxt} (dernier : ${l[1]}/${l[2]} le ${X.frDate(l[0].slice(0, 10))}).`, `No readings over ${X.ptxt} (latest: ${l[1]}/${l[2]} on ${X.frDate(l[0].slice(0, 10))}).`))]; }
    const out = [];
    const s = mean(r.map((x) => x[1])), d = mean(r.map((x) => x[2]));
    const n = tr(`${r.length} relevé${r.length > 1 ? "s" : ""}`, `${r.length} reading${r.length > 1 ? "s" : ""}`);
    if (s >= 135 || d >= 85) out.push(item("watch", tr(`Tension moyenne ${f(s)}/${f(d)} mmHg sur ${n} : au-dessus du seuil d'hypertension en automesure (135/85). À montrer à ton médecin.`, `Average blood pressure ${f(s)}/${f(d)} mmHg over ${n}: above the home hypertension threshold (135/85). Show it to your doctor.`)));
    else if (s < 120 && d < 80) out.push(item("good", tr(`Tension moyenne ${f(s)}/${f(d)} mmHg sur ${n} : optimale (< 120/80).`, `Average blood pressure ${f(s)}/${f(d)} mmHg over ${n}: optimal (< 120/80).`)));
    else out.push(item("good", tr(`Tension moyenne ${f(s)}/${f(d)} mmHg sur ${n} : normale (sous 135/85 en automesure). La systolique au-dessus de 120 reste à garder à l'œil ; la perte de poids et l'activité la font baisser.`, `Average blood pressure ${f(s)}/${f(d)} mmHg over ${n}: normal (below 135/85 at home). Systolic above 120 is still worth watching; weight loss and activity bring it down.`)));
    const high = r.filter((x) => x[1] >= 135 || x[2] >= 85).length;
    if (high && high < r.length) out.push(item("info", tr(`${high} relevé${high > 1 ? "s" : ""} sur ${r.length} au-dessus de 135/85 : une mesure isolée compte peu, c'est la moyenne qui fait foi.`, `${high} of ${r.length} readings above 135/85: a single reading means little, the average is what counts.`)));
    if (r.length < 18) out.push(item("info", tr("Pour une moyenne fiable, suis la « règle des 3 » : 3 mesures le matin et 3 le soir, 3 jours de suite, assis au calme depuis 5 minutes.", "For a reliable average, follow the “rule of 3”: 3 readings in the morning and 3 in the evening, 3 days in a row, after sitting quietly for 5 minutes.")));
    return out;
  }

  // ---------- Sommeil ----------
  function sleep() {
    const out = [];
    const nights = X.H.nights.filter((n) => n.night >= X.start && n.night <= X.endFull);
    if (!nights.length) return [item("info", tr(`Aucune nuit enregistrée sur ${X.ptxt}.`, `No nights recorded over ${X.ptxt}.`))];
    const avg = (k) => mean(nights.map((n) => n[k] || 0));
    const dur = avg("asleep");
    const prevN = X.H.nights.filter((n) => n.night >= X.pStart && n.night <= X.pEndFull);
    const dPrev = comparable(nights, prevN, 3) ? dur - mean(prevN.map((n) => n.asleep)) : null;
    const vsPrev = dPrev != null && Math.abs(dPrev) >= 15 ? tr(` (${dPrev > 0 ? "+" : "−"}${X.hm(Math.abs(dPrev))} vs période précédente)`, ` (${dPrev > 0 ? "+" : "−"}${X.hm(Math.abs(dPrev))} vs previous period)`) : "";
    const base = tr(`${X.hm(dur)} de sommeil par nuit en moyenne${vsPrev}`, `${X.hm(dur)} of sleep per night on average${vsPrev}`);
    if (dur < 360) out.push(item("bad", tr(`${base} : trop court, la cible est de 7 à 9 h.`, `${base}: too short, the target is 7 to 9 h.`)));
    else if (dur < 420) out.push(item("watch", tr(`${base} : un peu court, la cible est de 7 à 9 h.`, `${base}: a little short, the target is 7 to 9 h.`)));
    else if (dur <= 540) out.push(item("good", tr(`${base} : dans la zone recommandée (7–9 h).`, `${base}: within the recommended range (7–9 h).`)));
    else out.push(item("watch", tr(`${base} : plutôt long. Si tu restes fatigué, ça peut signaler un sommeil peu réparateur.`, `${base}: rather long. If you still feel tired, your sleep may not be restful.`)));

    // Phases en % du temps endormi. Repères adultes : profond 13–23 %, REM 20–25 %
    const deepP = avg("deep") / dur * 100, remP = avg("rem") / dur * 100;
    const deepLvl = deepP >= 13 ? "good" : "watch", remLvl = remP >= 18 ? "good" : "watch";
    let txt = tr(`Phases : profond ${f(deepP)} % (repère 13–23 %), REM ${f(remP)} % (repère 20–25 %).`, `Stages: deep ${f(deepP)}% (reference 13–23%), REM ${f(remP)}% (reference 20–25%).`);
    if (deepLvl === "good" && remLvl === "good") txt += tr(" Bonne répartition.", " Good balance.");
    if (deepLvl === "watch") txt += tr(" Le profond est un peu bas : activité physique en journée, dîner léger et chambre fraîche l'aident.", " Deep sleep is a little low: daytime physical activity, a light dinner and a cool bedroom help.");
    if (remLvl === "watch") txt += tr(" Le REM est un peu bas : il se concentre en fin de nuit, c'est le premier réduit par un coucher tardif ou un réveil avancé.", " REM is a little low: it is concentrated at the end of the night, so late bedtimes or early alarms cut it first.");
    out.push(item(RANK[deepLvl] >= RANK[remLvl] ? deepLvl : remLvl, txt));

    const awake = avg("awake");
    if (awake > 45) out.push(item("watch", tr(`${f(awake)} min d'éveil par nuit en moyenne : nuits assez hachées.`, `${f(awake)} min awake per night on average: fairly broken nights.`)));

    // Régularité du coucher (minutes depuis midi pour gérer le passage de minuit)
    if (nights.length >= 5) {
      const bed = nights.map((n) => { const [h, m] = n.start.slice(11).split(":").map(Number); return (h * 60 + m - 720 + 1440) % 1440; });
      const sd = std(bed), mb = Math.round(mean(bed) + 720) % 1440; // arrondi avant découpage : jamais « 22h60 »
      const hh = tr(`${String(Math.floor(mb / 60)).padStart(2, "0")}h${String(Math.round(mb % 60)).padStart(2, "0")}`, `${String(Math.floor(mb / 60)).padStart(2, "0")}:${String(Math.round(mb % 60)).padStart(2, "0")}`);
      if (sd <= 30) out.push(item("good", tr(`Horaires réguliers : coucher vers ${hh} (± ${f(sd)} min).`, `Regular schedule: bedtime around ${hh} (± ${f(sd)} min).`)));
      else if (sd <= 60) out.push(item("info", tr(`Coucher vers ${hh} en moyenne, assez variable (± ${f(sd)} min).`, `Bedtime around ${hh} on average, fairly variable (± ${f(sd)} min).`)));
      else out.push(item("watch", tr(`Coucher irrégulier : vers ${hh} en moyenne mais ± ${f(sd)} min. Un horaire fixe, même le week-end, améliore la qualité du sommeil.`, `Irregular bedtime: around ${hh} on average but ± ${f(sd)} min. A fixed schedule, even at weekends, improves sleep quality.`)));
    }
    return out;
  }

  // ---------- Forme ----------
  // VO2 max mesurée sur tapis, 25e / 50e / 75e percentiles par tranche de 10 ans (20–29 … 70–79 ans)
  // Source : registre FRIEND, Kaminsky et al., Mayo Clin Proc 2015, tableau 3
  const VO2_REF = {
    M: [[40.1, 48.0, 55.2], [35.9, 42.4, 49.2], [31.9, 37.8, 45.0], [27.1, 32.6, 39.7], [23.7, 28.2, 34.5], [20.4, 24.4, 30.4]],
    F: [[30.5, 37.6, 44.7], [25.3, 30.2, 36.1], [22.1, 26.7, 32.4], [19.9, 23.4, 27.6], [17.2, 20.0, 23.8], [15.6, 18.3, 20.8]],
  };
  /** Repères pour l'âge (à la date donnée) et le sexe lus dans l'export ; null s'ils manquent ou hors 20–79 ans */
  function vo2Ref(profile, date) {
    if (!profile?.birth || !VO2_REF[profile.sex]) return null;
    const age = Math.floor((+date.slice(0, 4) * 12 + +date.slice(5, 7) - (+profile.birth.slice(0, 4) * 12 + +profile.birth.slice(5, 7))) / 12);
    const row = VO2_REF[profile.sex][Math.floor(age / 10) - 2];
    if (!row) return null;
    const decade = Math.floor(age / 10) * 10;
    return { low: row[0], mid: row[1], high: row[2], who: tr(`${profile.sex === "M" ? "hommes" : "femmes"} ${decade}–${decade + 9} ans`, `${profile.sex === "M" ? "men" : "women"} aged ${decade}–${decade + 9}`) };
  }

  function fitness() {
    const out = [];
    const all = vals("vo2max", X.first, X.endFull);
    if (!all.length) return [item("info", tr("Pas encore de VO2 max mesurée.", "No VO2 max measured yet."))];
    const p = cur("vo2max");
    const [d, v] = all.at(-1);
    const r = vo2Ref(X.H.profile, d);
    const zone = r && tr(`${r.who} : ${f(r.low)}–${f(r.high)}`, `${r.who}: ${f(r.low)}–${f(r.high)}`);
    const where = !r ? "" : v < r.low ? tr(` : sous la zone habituelle (${zone})`, `: below the usual range (${zone})`) : v < r.mid ? tr(` : dans la zone habituelle, sous la médiane de ${f(r.mid)} (${zone})`, `: within the usual range, below the median of ${f(r.mid)} (${zone})`)
      : v <= r.high ? tr(` : au-dessus de la médiane de ${f(r.mid)} (${zone})`, `: above the median of ${f(r.mid)} (${zone})`) : tr(` : parmi les 25 % les plus élevées (${zone})`, `: among the highest 25% (${zone})`);
    const when = p.length ? "" : tr(` (dernière mesure le ${X.frDate(d)})`, ` (last measured on ${X.frDate(d)})`);
    out.push(item(!r ? "info" : v < r.low ? "watch" : "good", tr(`VO2 max à ${f(v, 1)} mL/kg/min${when}${where}.`, `VO2 max at ${f(v, 1)} mL/kg/min${when}${where}.`)));
    if (!r) out.push(item("info", tr("Pas de comparaison par âge : il manque l'année de naissance ou le sexe, ou ton âge est hors des repères (20–79 ans). Vérifie-les dans ton profil de l'app Santé, puis importe un nouvel export.", "No comparison by age: your year of birth or sex is missing, or your age is outside the reference data (20–79). Check them in your Health app profile, then import a new export.")));
    if (p.length >= 2) {
      const [a, b] = edges(p), dv = b - a;
      if (dv >= 0.5) out.push(item("good", tr(`En progression sur ${X.ptxt} (${sgn(dv, 1)}) : l'endurance s'améliore.`, `Improving over ${X.ptxt} (${sgn(dv, 1)}): your endurance is getting better.`)));
      else if (dv <= -0.5) out.push(item("watch", tr(`En baisse sur ${X.ptxt} (${sgn(dv, 1)}) : moins de marche soutenue ces derniers temps ?`, `Down over ${X.ptxt} (${sgn(dv, 1)}): less brisk walking lately?`)));
      else out.push(item("info", tr(`Stable sur ${X.ptxt} (${sgn(dv, 1)}).`, `Stable over ${X.ptxt} (${sgn(dv, 1)}).`)));
    }
    if (!r || v < r.mid) out.push(item("info", tr("Pour la faire monter : marche rapide en côte ou fractionné 1 à 2 fois par semaine (par ex. 4 × 4 min soutenues). Elle est exprimée par kg, donc la perte de poids l'améliore aussi.", "To raise it: brisk uphill walking or intervals once or twice a week (e.g. 4 × 4 min at a sustained pace). It is expressed per kg, so losing weight improves it too.")));
    return out;
  }

  // ---------- Activité ----------
  function activity() {
    const out = [];
    const s = cur("steps", { cut: true }), sp = prev("steps", { cut: true });
    if (!s.length) return [item("info", tr(`Pas de données de pas sur ${X.ptxt}.`, `No step data over ${X.ptxt}.`))];
    const m = mean(s.map((x) => x[1]));
    const share = s.filter((x) => x[1] >= STEPS_REF).length / s.length * 100;
    const pcS = comparable(s, sp, 3) ? pctChange(mean(sp.map((x) => x[1])), m) : null;
    // Au-delà de ±100 %, c'est plutôt un changement d'appareil (montre portée ou non) qu'un vrai changement
    const vsPrev = pcS != null && Math.abs(pcS) <= 100 ? tr(`, ${sgn(pcS, 0, " %")} vs période précédente`, `, ${sgn(pcS, 0, "%")} vs previous period`) : "";
    const base = tr(`${f(m)} pas/jour en moyenne${vsPrev} ; ${f(share)} % des jours au-dessus du repère général de ${f(STEPS_REF)}.`, `${f(m)} steps/day on average${vsPrev}; ${f(share)}% of days above the general reference of ${f(STEPS_REF)}.`);
    if (m >= STEPS_REF) out.push(item("good", tr(`${base} Repère atteint.`, `${base} Reference reached.`)));
    else {
      const gap = STEPS_REF - m;
      out.push(item(m >= 5000 ? "watch" : "bad", tr(`${base} Il manque ~${f(Math.round(gap / 100) * 100)} pas/jour pour ${f(STEPS_REF)}, soit environ ${f(Math.ceil(gap / 100 / 5) * 5)} min de marche en plus.`, `${base} About ${f(Math.round(gap / 100) * 100)} more steps/day needed to reach ${f(STEPS_REF)}, or roughly ${f(Math.ceil(gap / 100 / 5) * 5)} more minutes of walking.`)));
    }
    const e = cur("activeEnergy", { cut: true }), ep = prev("activeEnergy", { cut: true });
    if (comparable(e, ep, 3)) {
      const me = mean(e.map((x) => x[1])), pc = pctChange(mean(ep.map((x) => x[1])), me);
      if (Math.abs(pc) > 100) { /* non comparable (changement d'appareil probable) */ }
      else if (Math.abs(pc) >= 10) out.push(item(pc > 0 ? "good" : "watch", tr(`Énergie active ${pc > 0 ? "en hausse" : "en baisse"} : ${f(me)} kcal/jour (${sgn(pc, 0, " %")}).`, `Active energy ${pc > 0 ? "up" : "down"}: ${f(me)} kcal/day (${sgn(pc, 0, "%")}).`)));
      else out.push(item("info", tr(`Énergie active stable : ${f(me)} kcal/jour.`, `Active energy stable: ${f(me)} kcal/day.`)));
    }
    return out;
  }

  // ---------- Respiration ----------
  function breathing() {
    const out = [];
    const o = cur("spo2");
    if (o.length) {
      const m = mean(o.map((x) => x[1])), low = o.filter((x) => x[1] < 95).length / o.length * 100;
      if (m >= 95 && low < 10) out.push(item("good", tr(`SpO₂ à ${f(m, 1)} % en moyenne : dans la zone normale (95–100 %).`, `SpO₂ at ${f(m, 1)}% on average: within the normal range (95–100%).`)));
      else out.push(item("watch", tr(`SpO₂ à ${f(m, 1)} % en moyenne, ${f(low)} % des jours sous 95 %. Si ça persiste, à évoquer avec ton médecin (cause fréquente : apnée du sommeil).`, `SpO₂ at ${f(m, 1)}% on average, ${f(low)}% of days below 95%. If it persists, talk to your doctor (common cause: sleep apnoea).`)));
    }
    const r = cur("respRate"), rp = prev("respRate");
    if (r.length) {
      const m = mean(r.map((x) => x[1]));
      const d = comparable(r, rp, 3) ? m - mean(rp.map((x) => x[1])) : null;
      const trend = d != null ? tr(` (${sgn(d, 1)} vs période précédente)`, ` (${sgn(d, 1)} vs previous period)`) : "";
      out.push(item(m >= 12 && m <= 20 ? "good" : "watch", tr(`Fréquence respiratoire de nuit : ${f(m, 1)} /min${trend}, ${m >= 12 && m <= 20 ? "normale (12–20)" : "hors de la zone 12–20"}.`, `Respiratory rate at night: ${f(m, 1)} /min${trend}, ${m >= 12 && m <= 20 ? "normal (12–20)" : "outside the 12–20 range"}.`)));
    }
    if (!out.length) out.push(item("info", tr(`Pas de mesure respiratoire sur ${X.ptxt}.`, `No breathing readings over ${X.ptxt}.`)));
    return out;
  }

  // ---------- ECG ----------
  function ecg() {
    const e = X.H.ecgs.at(-1);
    if (!e) return [item("info", tr("Aucun ECG enregistré.", "No ECG recorded."))];
    const ok = /sinus/i.test(e.classification);
    return [item(ok ? "good" : "watch", tr(`Dernier ECG le ${X.frDate(e.date.slice(0, 10))} : ${ecgName(e.classification).toLowerCase()}${ok ? " (normal)" : ", à montrer à ton médecin"}.`, `Latest ECG on ${X.frDate(e.date.slice(0, 10))}: ${ecgName(e.classification).toLowerCase()}${ok ? " (normal)" : ", show it to your doctor"}.`) +
      (X.H.ecgs.length > 1 ? tr(` ${X.H.ecgs.filter((x) => /sinus/i.test(x.classification)).length}/${X.H.ecgs.length} ECG en rythme sinusal.`, ` ${X.H.ecgs.filter((x) => /sinus/i.test(x.classification)).length}/${X.H.ecgs.length} ECGs in sinus rhythm.`) : ""))];
  }

  const SECTIONS = { body, heart, bp: bloodPressure, sleep, fitness, activity, breathing, ecg };

  function draw(el, items) {
    el.replaceChildren();
    const worst = items.reduce((w, i) => RANK[i.lvl] > RANK[w] ? i.lvl : w, "info");
    el.dataset.level = worst;
    const head = document.createElement("div"); head.className = "coach-head";
    const title = document.createElement("span"); title.className = "coach-title"; title.textContent = tr("Débrief", "Summary");
    const pill = document.createElement("span"); pill.className = "pill"; pill.textContent = LEVEL_TXT[worst];
    head.append(title, pill);
    const ul = document.createElement("ul");
    for (const i of items) { const li = document.createElement("li"); li.className = i.lvl; li.textContent = i.text; ul.appendChild(li); }
    el.append(head, ul);
  }

  /** ctx : { H, byDate, start, end, first, period, ptxt, nf, frDate, hm } */
  function render(ctx) {
    // Le dernier jour de l'export est souvent incomplet (export fait en cours de journée) :
    // il est exclu des cumuls journaliers (pas, énergie) mais gardé pour les mesures ponctuelles.
    const today = ctx.H.generated.slice(0, 10);
    const span = daysBetween(ctx.start, ctx.end) + 1;
    const endCut = ctx.end === today ? addDays(ctx.end, -1) : ctx.end;
    X = {
      ...ctx, endFull: ctx.end, end: endCut,
      pStart: addDays(ctx.start, -span), pEndFull: addDays(ctx.start, -1), pEnd: addDays(ctx.start, -1),
    };
    document.querySelectorAll("[data-coach]").forEach((el) => {
      const fn = SECTIONS[el.dataset.coach];
      try { draw(el, fn ? fn() : []); } catch (err) { console.error("Coach", el.dataset.coach, err); el.replaceChildren(); }
    });
  }

  return { render, vo2Ref };
})();

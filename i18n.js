/* Langues : français et anglais.
   - Dans le code : tr("texte français", "English text").
   - Dans index.html : le français est écrit dans la page, sa traduction est dans la table HTML ci-dessous
     (clé = texte français exact du nœud ou de l'attribut title / aria-label / data-long).
   Langue : choix gardé dans le navigateur, sinon celle du navigateur (français, ou anglais pour toutes les autres).
   Changer de langue recharge la page : tous les textes et graphiques sont refaits. */
window.I18n = (() => {
  "use strict";
  const KEY = "health.lang";
  let lang = null;
  try { lang = localStorage.getItem(KEY); } catch { /* stockage indisponible */ }
  if (lang !== "fr" && lang !== "en") lang = /^fr/i.test(navigator.language || "") ? "fr" : "en";
  const en = lang === "en";
  const tr = (fr, english) => (en ? english : fr);

  const HTML = {
    // Bandeau
    "Bêta v0.1": "Beta v0.1",
    "Compatible avec les exports de l'app Santé d'Apple": "Compatible with Apple Health app exports",
    "Changer de thème": "Switch theme",
    "↺ Disposition": "↺ Layout",
    "Remettre les cartes et les sections dans l'ordre d'origine": "Put cards and sections back in their original order",
    "Période": "Period",
    "7 j": "7 d", "15 j": "15 d", "1 mois": "1 mo", "3 mois": "3 mo", "6 mois": "6 mo", "1 an": "1 y", "2 ans": "2 y", "3 ans": "3 y", "4 ans": "4 y", "5 ans": "5 y", "10 ans": "10 y", "15 ans": "15 y",
    "Importer un export.zip": "Import an export.zip",
    "Importer export.zip (ou glisser le fichier dans la page)": "Import export.zip (or drop the file on the page)",
    "Vider": "Clear",
    "📱 Comment l'obtenir ?": "📱 How to get it?",
    "Voir comment récupérer export.zip depuis l'iPhone": "See how to get export.zip from your iPhone",
    "Récupérer export.zip depuis l'iPhone": "Get export.zip from your iPhone",
    "Ouvre l'app Santé sur ton iPhone.": "Open the Health app on your iPhone.",
    "Touche ta photo de profil, en haut à droite.": "Tap your profile picture, top right.",
    "Descends tout en bas et touche « Exporter toutes les données », puis « Exporter ».": "Scroll to the bottom and tap “Export All Health Data”, then “Export”.",
    "Attends la fin de la préparation (plusieurs minutes selon la quantité de données).": "Wait for the export to finish (several minutes depending on how much data you have).",
    "Dans le menu de partage, choisis « Enregistrer dans Fichiers » ou AirDrop vers ton ordinateur.": "In the share sheet, choose “Save to Files” or AirDrop it to your computer.",
    "Sur l'ordinateur, glisse export.zip dans cette page ou clique sur « Importer un export.zip ».": "On your computer, drop export.zip onto this page or click “Import an export.zip”.",
    "Astuce : supprime d'abord l'ancien export.zip dans l'app Fichiers et dans iCloud Drive, sinon l'iPhone peut renvoyer l'ancien export.": "Tip: first delete any old export.zip in the Files app and iCloud Drive, otherwise the iPhone may hand back the old export.",
    "Effacer les données importées dans ce navigateur": "Delete the data imported in this browser",
    // Confidentialité et accueil
    "Tes données restent sur ton appareil.": "Your data stays on your device.",
    "Ton export est lu et gardé uniquement dans ce navigateur : rien n'est envoyé ni conservé sur un serveur. « Vider » efface les données importées.": "Your export is read and kept only in this browser: nothing is sent to or stored on a server. “Clear” deletes the imported data.",
    "En savoir plus": "Learn more",
    "Aucune donnée pour l'instant": "No data yet",
    "Glisse ici le fichier": "Drop the",
    "de l'app Santé de l'iPhone, ou clique sur « Importer un export.zip ».": "file from the iPhone Health app here, or click “Import an export.zip”.",
    "Le fichier est lu sur ce PC, rien n'est envoyé sur Internet.": "The file is read on this computer. Nothing is sent over the internet.",
    "Essayer avec des données fictives": "Try it with sample data",
    "Dépose": "Drop",
    "pour mettre à jour le dashboard": "to update the dashboard",
    // Sections et cartes
    "Données": "Data",
    "Corps": "Body", "Débrief Corps": "Body summary", "Poids": "Weight", "Jalons": "Milestones", "Masse grasse": "Body fat",
    "Cœur": "Heart", "Débrief Cœur": "Heart summary", "Fréquence cardiaque": "Heart rate",
    "plage min–max, moyenne et FC au repos · normal au repos : 60–100 bpm": "min–max range, average and resting HR · normal at rest: 60–100 bpm",
    "Variabilité cardiaque (VFC)": "Heart rate variability (HRV)",
    "FC sur une journée": "Heart rate over a day",
    "moyenne par 5 min · bandeau = zone normale au repos — clique un jour sur le graphe du dessus": "5-min averages · band = normal resting range — click a day on the chart above",
    "Jour": "Day", "FC à la marche": "Walking heart rate", "moyenne, bpm": "average, bpm",
    "Tension artérielle": "Blood pressure", "Débrief Tension artérielle": "Blood pressure summary",
    "mmHg · tensiomètre · seuil d'hypertension en automesure : 135 / 85": "mmHg · blood pressure monitor · home hypertension threshold: 135 / 85",
    "Sommeil": "Sleep", "Débrief Sommeil": "Sleep summary", "Durée et phases de sommeil": "Sleep duration and stages", "heures par nuit": "hours per night",
    "Hypnogramme": "Hypnogram", "clique une nuit sur le graphe du dessus": "click a night on the chart above", "Nuit": "Night",
    "Répartition des phases": "Sleep stage breakdown", "moyenne sur la période": "average over the period",
    "Forme": "Fitness", "Débrief Forme": "Fitness summary",
    "mL/kg/min · estimation Apple Watch (marches et randos en extérieur) · repères : registre FRIEND 2015, selon l'âge et le sexe": "mL/kg/min · Apple Watch estimate (outdoor walks and hikes) · reference: FRIEND registry 2015, by age and sex",
    "Activité": "Activity", "Débrief Activité": "Activity summary", "Pas": "Steps", "par jour": "per day", "Énergie active": "Active energy", "kcal par jour": "kcal per day",
    "Respiration": "Breathing", "Débrief Respiration": "Breathing summary", "Oxygène sanguin (SpO₂)": "Blood oxygen (SpO₂)", "% · normal : 95–100 %": "% · normal: 95–100%",
    "Fréquence respiratoire": "Respiratory rate", "respirations / min · normal : 12–20": "breaths / min · normal: 12–20",
    "Électrocardiogramme": "Electrocardiogram", "Débrief Électrocardiogramme": "Electrocardiogram summary",
    "Anneaux d'activité": "Activity rings",
    "Anneaux du jour": "Today's rings", "comme dans Fitness, avec tes objectifs": "like in Fitness, with your goals",
    "Historique des anneaux": "Rings history", "clique un jour pour le voir à gauche": "click a day to see it on the left",
    // Pied de page
    "Débriefs générés automatiquement à partir de repères généraux : ils aident à lire les tendances mais ne remplacent pas un avis médical.": "Summaries are generated automatically from general reference values: they help you read trends but do not replace medical advice.",
    "Health Data Visualizer, par Honeyrik ·": "Health Data Visualizer, by Honeyrik ·",
    "licence MIT": "MIT licence",
    "Confidentialité et avertissement": "Privacy and disclaimer",
    // Fenêtres
    "Fermer": "Close",
    "Jalons de poids": "Weight milestones",
    "Enregistrés dans ce navigateur, à part des données importées : « Vider » et un nouvel import n'y touchent pas.": "Saved in this browser, separately from the imported data: “Clear” and new imports leave them untouched.",
    "Poids (kg)": "Weight (kg)", "Échéance (facultatif)": "Target date (optional)", "Ajouter": "Add",
    "Aucun jalon. Ajoute un premier poids à atteindre ci-dessus.": "No milestones yet. Add a first target weight above.",
    "Échéance": "Target date", "État": "Status",
    "Enregistrer dans un fichier": "Save to a file", "Télécharger les jalons dans un fichier": "Download the milestones to a file",
    "Charger un fichier": "Load a file", "Remplacer les jalons par ceux d'un fichier": "Replace the milestones with those from a file",
  };

  function translatePage() {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode, text = n.nodeValue.trim();
      if (HTML[text] !== undefined) n.nodeValue = n.nodeValue.replace(text, () => HTML[text]);
    }
    for (const a of ["title", "aria-label", "data-long"])
      document.querySelectorAll(`[${a}]`).forEach((e) => { const v = HTML[e.getAttribute(a)]; if (v !== undefined) e.setAttribute(a, v); });
    // Périodes : « sur 3 mois » / “over 3 months”
    document.querySelectorAll("#periods button").forEach((b) => {
      const n = parseInt(b.dataset.p, 10), unit = { d: "day", m: "month", y: "year" }[b.dataset.p.slice(-1)];
      b.dataset.long = `${n} ${unit}${n > 1 ? "s" : ""}`;
    });
    document.querySelectorAll('a[href="confidentialite.html"]').forEach((a) => { a.href = "privacy.html"; });
  }

  document.documentElement.lang = lang;
  if (en) translatePage();
  document.querySelectorAll("#lang [data-lang]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    b.onclick = () => {
      if (b.dataset.lang === lang) return;
      try { localStorage.setItem(KEY, b.dataset.lang); } catch { return; }
      location.reload();
    };
  });

  // L'export garde le nom du résultat dans la langue de l'iPhone : on le reconnaît et on l'affiche dans la langue choisie
  const ECG = [
    [/sinus/i, "Rythme sinusal", "Sinus rhythm"],
    [/fibrillation/i, "Fibrillation auriculaire", "Atrial fibrillation"],
    [/(élevée|high)/i, "Fréquence cardiaque élevée", "High heart rate"],
    [/(basse|faible|low)/i, "Fréquence cardiaque basse", "Low heart rate"],
    [/(concluant|inconclusive)/i, "Non concluant", "Inconclusive"],
    [/(mauvais|poor)/i, "Enregistrement de mauvaise qualité", "Poor recording"],
  ];
  const ecgName = (s) => { const r = ECG.find(([re]) => re.test(s)); return r ? tr(r[1], r[2]) : s; };

  return {
    lang, tr, ecgName, locale: tr("fr-FR", "en-GB"),
    MONTHS: tr(["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]),
    WEEKDAYS: tr(["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."], ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]),
  };
})();

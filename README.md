# Health Data Visualizer

**Ton export Apple Santé, enfin lisible : graphiques, tendances et débriefs, 100 % dans ton navigateur.**

*Your Apple Health export, finally readable: charts, trends and plain-language debriefs, 100% in your browser. (English summary [below](#english).)*

**[▶ Essayer la démo (données fictives)](https://honeyrik.github.io/HDV/?demo)** · **[Ouvrir l'app en ligne](https://honeyrik.github.io/HDV/)** · [Try the demo (sample data)](https://honeyrik.github.io/HDV/?demo)

[![Licence MIT](https://img.shields.io/badge/licence-MIT-green)](LICENSE) ![100 % local](https://img.shields.io/badge/donn%C3%A9es-100%25%20locales-blue) ![Sans build](https://img.shields.io/badge/build-aucun-lightgrey) ![FR / EN](https://img.shields.io/badge/langues-FR%20%7C%20EN-orange)

![Aperçu du dashboard (données fictives)](docs/screenshot-dark.png)
<sub>Aperçu avec des données fictives.</sub>

## Pourquoi

L'app Santé de l'iPhone sait exporter toutes tes données, mais le résultat est un `export.zip` de plusieurs centaines de Mo, illisible tel quel. Cette page le lit pour toi, le nettoie et l'affiche.

- 🔒 **Privé par conception.** Tout se passe sur ton appareil. Aucune donnée ne quitte ton navigateur : pas de serveur, pas de compte, pas de suivi. La page bloque elle-même toute requête réseau sortante (Content-Security-Policy).
- ⚡ **Rien à installer.** Pas de Python, pas de dézippage, pas de commande. Tu glisses `export.zip` dans la page : l'import prend environ 5 secondes pour 1,4 million de relevés.
- 📴 **Hors ligne.** La librairie de graphiques est incluse, la page fonctionne sans Internet.

## Ce que tu y trouves

- **Corps** : poids, masse grasse, masse maigre, avec des jalons de poids que tu fixes toi-même.
- **Cœur** : fréquence cardiaque au repos et du jour, variabilité (VFC), SpO₂, tension, ECG, VO2 max avec repères selon l'âge et le sexe.
- **Activité** : pas, distance, énergie, étages, minutes d'exercice.
- **Sommeil** : durée et phases (profond, paradoxal, léger) nuit par nuit.
- **Débriefs** sous chaque section : tendance sur la période choisie, comparée à la période précédente et à des repères généraux.
- **Périodes** de 7 jours à 15 ans, thème clair ou sombre, interface en **français et en anglais**, disposition des cartes modulable par glisser-déposer.

> ⚠️ Outil de visualisation, pas un avis médical. Les repères sont généraux. Projet indépendant, sans lien avec Apple.

## Démarrage rapide

**En ligne, sans rien télécharger :** ouvre [honeyrik.github.io/HDV](https://honeyrik.github.io/HDV/) et glisse ton `export.zip`. La page est servie par GitHub Pages, mais ton fichier est lu uniquement dans ton navigateur : il n'est jamais envoyé. Pour voir l'app sans tes données : [mode démo](https://honeyrik.github.io/HDV/?demo).

**Hors ligne :**

1. Sur l'iPhone : app **Santé** → photo de profil → **Exporter toutes les données**, puis copie `export.zip` sur ton ordinateur.
2. Télécharge ce dépôt (**Code → Download ZIP**) et décompresse-le.
3. Ouvre `index.html` dans Chrome ou Edge.
4. Glisse `export.zip` dans la page.

Navigateur récent requis (`DecompressionStream`). Aucune donnée n'est dans le dépôt : tout est lu depuis ton export.

## Contribuer

Les idées et les retours sont les bienvenus via les *issues*. **N'y joins jamais d'extrait de ton export ni de capture avec tes vraies données.** Pour développer, voir les notes techniques plus bas : l'app est en HTML, CSS et JavaScript pur, sans build.

## English

Local dashboard for your Apple Health `export.zip`. Drag the file onto the page and it is parsed, cleaned and charted entirely in your browser: nothing is uploaded, and the page blocks outbound network requests. It covers body, heart, activity and sleep data, with trend debriefs and goals. No install and no build: open [honeyrik.github.io/HDV](https://honeyrik.github.io/HDV/) (or download the repo and open `index.html` in Chrome or Edge) and drop your export. Want a look first? [Try the demo with sample data](https://honeyrik.github.io/HDV/?demo). The UI is available in French and English. Not medical advice; not affiliated with Apple.

---

# Documentation

## Mettre à jour avec un nouvel export

1. **Sur l'iPhone :**
   - Supprimer l'ancien `export.zip` dans l'app **Fichiers** et dans iCloud Drive. Sinon, l'iPhone peut renvoyer l'ancien export à la place du nouveau.
   - Dans l'app **Santé**, toucher la photo de profil, puis **Exporter toutes les données**. Attendre la fin (plusieurs minutes).
2. Copier `export.zip` sur le PC, par exemple dans un dossier `New Datas` à côté du dossier de l'app.
3. Double-cliquer `index.html` (Chrome ou Edge).
4. Glisser `export.zip` dans la page, ou cliquer sur **Importer un export.zip**.

L'import prend environ 5 secondes. La page se recharge ensuite toute seule et affiche un bandeau qui indique :
- la date de l'export ;
- la dernière date de données, avant et après l'import ;
- le nombre de jours, de nuits, de relevés de tension et d'ECG, avec ce qui a été ajouté.

Si le zip est le même que celui déjà importé, ou s'il s'arrête avant les données affichées, la page le signale et demande confirmation. C'est le cas typique d'un ancien export renvoyé par l'iPhone.

## Où sont les données

- **Mesures de santé.** Elles sont lues dans le zip, puis gardées dans le navigateur (IndexedDB). Les visites suivantes les affichent directement, sans réimporter.
  - Ces données sont propres au navigateur utilisé. Un autre navigateur, ou un effacement des données de navigation, demande un nouvel import.
  - Le bouton **Vider** efface les données importées, pour repartir d'une page vide. Le zip et les fichiers du PC ne sont pas touchés.

## Lire les graphiques et les débriefs

- **Un point de graphique :**
  - jusqu'à 3 mois, un point = un jour ;
  - de 6 mois à 3 ans, un point = la moyenne d'une semaine ;
  - à partir de 4 ans, un point = la moyenne d'un mois.

  Exception : le dernier point du poids et de la masse grasse montre toujours la dernière mesure.
- **Le jour de l'export** est souvent incomplet (pas, énergie). Il est exclu des moyennes des débriefs.
- **Les débriefs** (bloc **Débrief** sous chaque section) se recalculent seuls à partir des données. Lecture conseillée sur la période **3 mois**.
- **La langue** se choisit avec les drapeaux (français ou anglais), sinon elle suit celle du navigateur. Textes du code : `tr("français", "English")` ; textes de `index.html` : table `HTML` de `i18n.js`, dont la clé est le texte français exact. Page de confidentialité : `confidentialite.html` et `privacy.html`, à tenir à jour ensemble.
- **La version** (badge « Bêta v0.1 ») est dans `index.html` et dans la table `HTML` de `i18n.js`.
- **La disposition** se change par glisser-déposer (`layout.js`) : cartes du haut, cartes à l'intérieur d'une section, sections entières par leur titre. L'ordre est gardé dans le navigateur ; le bouton « ↺ Disposition » remet l'ordre d'origine.
- **Les jalons** de poids se gèrent dans l'app (`goals.js`) : bouton « Jalons » du graphe du poids, ou « Gérer » sur la carte du haut. Ils restent dans le navigateur, à part des données importées ; « Enregistrer dans un fichier » en fait une sauvegarde. Au premier lancement, la liste part de `data/goals.js` s'il existe (hors Git).
- **Les repères de VO2 max** dépendent de l'âge et du sexe lus dans l'export (registre FRIEND 2015, dans `coach.js`). Seuls l'année, le mois de naissance et le sexe sont gardés, dans le navigateur.
- **Le repère de pas** (`STEPS_REF`, 7 000 par jour, repère général) se règle en haut de `coach.js`.

## Nettoyage des données

- Doublons exacts (réimports Health Sync) ignorés.
- Pas, distance, énergie : par jour, la source au total le plus élevé est retenue (iPhone, Watch et Health Sync comptent les mêmes pas).
- Sommeil : une source par nuit (celle qui a le plus de sommeil), chevauchements supprimés ; nuit rattachée à la date du réveil ; nuits de moins de 30 min ignorées.
- Tension : chaque relevé du tensiomètre (paire systolique / diastolique) est gardé tel quel. Il est affiché relevé par relevé en vue jour, et en moyenne en vue semaine ou mois.
- Fréquence cardiaque du jour : moyenne par tranche de 5 min.

Ces règles reprennent exactement celles de l'ancien script Python `build_data.py`. Sur l'export du 13/12/2026, le résultat a été vérifié identique valeur par valeur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` / `styles.css` | Page du dashboard |
| `health-import.js` | Lit `export.zip` avec le `DecompressionStream` natif du navigateur. Parcourt `export.xml` en flux, lit les ECG (`electrocardiograms/`) et applique le nettoyage ci-dessus. Fonctionne aussi sous Node : `HealthImport.parseZip(blob)` |
| `import-ui.js` | Bouton d'import, glisser-déposer, barre de progression, contrôle de fraîcheur, stockage IndexedDB, bouton Vider. Charge ensuite `coach.js` puis `app.js` |
| `app.js` | Graphiques et tableaux |
| `demo-data.js` | Données fictives du mode démo (`index.html?demo`), générées dans le navigateur à chaque visite, jamais enregistrées |
| `coach.js` | Débriefs sous chaque section : tendance de la période choisie, comparée à la période précédente et à des repères généraux |
| `vendor/echarts.min.js` | Librairie de graphiques (Apache ECharts 5.5.1), locale |

## Notes techniques (maintenance, Claude Code)

**Chargement de la page :**
1. `index.html` charge dans l'ordre `vendor/echarts.min.js`, `i18n.js` (traduit la page), `health-import.js`, `layout.js`, `data/goals.js` (facultatif), `goals.js` et `import-ui.js`.
2. `import-ui.js` lit IndexedDB. Si des données y sont gardées, il les place dans `window.HEALTH`, puis charge `coach.js` et `app.js`. Sinon, il affiche l'écran vide (`#emptyState`) et ne charge pas `app.js`, qui ne fonctionne pas sans `window.HEALTH`.
3. Avec `?demo` dans l'adresse, `import-ui.js` charge `demo-data.js`, place des données fictives dans `window.HEALTH` sans rien lire ni écrire dans IndexedDB, puis charge `coach.js` et `app.js`. Un import depuis la démo enregistre les vraies données et quitte la démo.
4. Après un import, la page enregistre les données puis se recharge (`location.reload()`). Le récapitulatif passe par `localStorage["health.importNotice"]` et s'affiche dans la bannière jusqu'au clic sur « OK ».

**Stockage dans le navigateur :**

| Clé | Contenu |
|---|---|
| IndexedDB `health-dashboard` → magasin `kv` → clé `health` | Objet `HEALTH` complet, plus `fileName` et `importedAt` |
| `localStorage["health.period"]` | Période choisie |
| `localStorage["health.theme"]` | Thème clair ou sombre |
| `localStorage["health.importNotice"]` | Récapitulatif du dernier import, effacé au clic sur « OK » |
| `localStorage["health.noticeSeen"]` | Import dont la bannière a été fermée |

Le stockage dépend de l'origine de la page :
- en `file://`, il est propre au navigateur ;
- un serveur local a sa propre origine par port (`http://localhost:8765` et `:8767` sont deux stockages différents).

**Format de `window.HEALTH`** (inchangé depuis `build_data.py`) :

| Champ | Contenu |
|---|---|
| `generated` | Date et heure du calcul, `"AAAA-MM-JJ HH:MM"` (heure locale) |
| `daily` | `[{date, steps, distance, activeEnergy, basalEnergy, flights, exerciseMin, daylightMin, restingHR, hrv, spo2, respRate, walkSpeed, walkHR, bodyTemp, vo2max, weight, bodyFat, leanMass, bpSys, bpDia, hrMin, hrMax, hrAvg, sleep}]`, avec seulement les champs présents ce jour-là |
| `nights` | `[{night, start, end, asleep, awake, rem, core, deep, segs: [[débutMin, finMin, phase]]}]` |
| `hrIntraday` | `{ "AAAA-MM-JJ": [[minuteDuJour, bpm]] }`, par tranche de 5 min |
| `rings` | `[{date, move, moveGoal, ex, exGoal, stand, standGoal}]` : anneaux Activité du jour (kcal, minutes, heures) avec leurs objectifs, lus dans les `<ActivitySummary>` de export.xml |
| `ecgs` | `[{date, classification, hz, samples}]` |
| `bp` | `[["AAAA-MM-JJ HH:MM", systolique, diastolique]]` |
| `exportDate`, `stats: {records, dupes}`, `source` | Ajoutés par l'import, non utilisés par `app.js` |

**Choix de `health-import.js` :**
- **Lecture du zip.** Le module lit le répertoire central du zip, zip64 compris, puis décompresse avec `DecompressionStream("deflate-raw")`, sans librairie externe. `export.xml` (environ 470 Mo décompressé) est lu en flux avec `TextDecoderStream` et un repérage des balises `<Record …>`, sans DOMParser.
  - Les `Record` imbriqués dans des `Correlation` sont vus aussi, comme avec `ET.iterparse`.
  - `export_cda.xml` et `workout-routes/` sont ignorés.
- **Doublons.** Un relevé est un doublon s'il a le même type, la même source, les mêmes dates de début et de fin et la même valeur. Les doublons sont repérés par une empreinte de 53 bits stockée dans un `Set` de nombres, ce qui économise la mémoire. Seuls les types utilisés sont comptés, d'où un nombre de « doublons ignorés » inférieur à celui de l'ancien script.
- **Résultat identique à Python** grâce à trois points :
  - `pyRound` reproduit `round()` de Python : l'arrondi se fait sur la valeur décimale exacte, et les cas pile à la moitié vont au chiffre pair.
  - `exactMean` reproduit `statistics.mean` (somme rationnelle exacte en `BigInt`). Sans lui, des moyennes comme la vitesse de marche différaient de 0,1.
  - Les dates sont lues sans fuseau horaire, comme `strptime(s[:19])`. Une nuit est rattachée à la date du coucher + 6 h.
- **Performance.** Environ 5 s et 1,4 million de relevés pour un zip de 27 Mo, dans Chrome comme sous Node.

**Tester sans navigateur (Node 22 ou plus) :**

```js
// node --max-old-space-size=4096 test.mjs
import fs from "node:fs"; import vm from "node:vm";
vm.runInThisContext(fs.readFileSync("health-import.js", "utf8"));
const h = await HealthImport.parseZip(await fs.openAsBlob("../New Datas/export.zip"));
console.log(h.daily.length, h.nights.length, h.bp.length, h.ecgs.length, h.daily.at(-1).date);
```

**Tester la page sans le sélecteur de fichier :**
1. Servir en local le dossier parent de l'app, pour que la page et `New Datas/export.zip` aient la même origine.
2. Ouvrir `/App/index.html`.
3. Exécuter dans la page (retirer d'abord, dans une copie, la balise `Content-Security-Policy` de `index.html` : elle bloque `fetch`) :
   ```js
   const b = await (await fetch("/New%20Datas/export.zip")).blob();
   const dt = new DataTransfer(); dt.items.add(new File([b], "export.zip"));
   document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
   ```
4. Après le rechargement, les débriefs sont dans les blocs `[data-coach]`.
5. Vider ensuite l'IndexedDB de test : `indexedDB.deleteDatabase("health-dashboard")`.

**À ne pas oublier :**
- Toute nouvelle mesure ou règle de nettoyage se code dans `health-import.js`. `app.js` et `coach.js` ne lisent que `window.HEALTH` et les jalons (`window.Goals`).
- Aucune donnée de santé dans Git ni dans le code : ni zip, ni `HEALTH` exporté.

## Licence

Créé par Honeyrik, sous [licence MIT](LICENSE). Apache ECharts est sous licence Apache 2.0 (`vendor/LICENSE-echarts.txt`, `vendor/NOTICE-echarts.txt`, `vendor/LICENSE-d3.txt`). Projet indépendant, sans lien avec Apple. Confidentialité et avertissement médical : `confidentialite.html` et `privacy.html`.

## Git

`data/` et `New Datas/` ne sont jamais versionnés, et aucune donnée de santé ne doit être poussée sur GitHub. Une mise à jour des données ne demande aucun commit.

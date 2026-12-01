# Bureau 3D

Visualiseur 3D de mon bureau (three.js, site statique, GitHub Pages).
**Toute la scène est dans [`scene.json`](scene.json)** — le code ne contient aucune position.

- Local : `python3 -m http.server 8765` puis http://localhost:8765
- En ligne : déployé automatiquement à chaque push sur `main` (`.github/workflows/pages.yml`).
  Le workflow vérifie aussi que `scene.json` est un JSON valide.

## Navigation

| Bouton | Effet |
|---|---|
| 3D | Orbite : 1 doigt tourner, pincer zoom, 2 doigts déplacer. Les murs côté caméra se masquent. |
| Plan | Vue de dessus orthographique avec cotes (murs, ouvertures, hauteur sous plafond) et noms des objets. |
| Vues | Points de vue à hauteur d'yeux (définis dans `viewpoints`). Glisser = regarder autour. |
| Assis / Debout | Bascule la hauteur du bureau (`heights`), tout ce qui est posé dessus suit. |
| Déco | Affiche / masque les objets `"category": "deco"`. |
| Badge VR | Vert si la zone VR est libre, rouge + liste des objets qui empiètent. |
| Version | Passe d'une version de la pièce à l'autre (badge en haut à gauche). ✏️ renomme sur cet appareil. |

Toucher un objet affiche label, dimensions, position, notes et champs « À MESURER ».

## Modifier `scene.json`

Unités : **centimètres**. Repère (en regardant la porte-fenêtre) :

- `x` : 0 = mur gauche → 245 = mur droit
- `z` : 0 = mur du fond (opposé à la porte-fenêtre) → vers la porte-fenêtre
- `y` : hauteur de la base de l'objet
- `rotation` (degrés, antihoraire vu de dessus) : face avant tournée vers
  `0` le mur du fond · `90` la droite · `180` la porte-fenêtre · `-90` la gauche

### Pièce (`room`)
`width`, `lengthShort`, `lengthLong`, `longSide` (`"left"` ou `"right"` : quel mur long fait 507), `height`.
Ouvertures (`openings`) : `wall` = `back` | `right` | `left` | `window`, `offset` = distance depuis
le mur du fond (murs gauche/droit) ou depuis le côté gauche (mur du fond / mur en biais), `width`, `height`,
`sill` (allège), `swing: "in"` dessine le débattement, `hinge: "start" | "end"`, `leaves: 2` pour une porte-fenêtre double.

### Versions (calques)

Une pièce peut avoir plusieurs versions, chacune avec sa propre liste d'objets :

```json
"versions": [
  { "id": "actuel",    "label": "État actuel",         "notes": "Photos du 1er décembre 2026", "objects": [ … ] },
  { "id": "direction", "label": "Direction moodboard", "notes": "Noyer, crème, lumière chaude", "objects": [ … ] }
]
```

- Renommer pour tout le monde : changer `label`. Le bouton ✏️ ne renomme que sur l'appareil.
- Lien direct vers une version : `?v=direction`. La dernière version ouverte est mémorisée.
- Pièce, ouvertures, points de vue et zone VR sont communs à toutes les versions.
- Ancien format (`"objects"` à la racine) toujours accepté : une seule version.

### Objet
```json
{
  "id": "kallax",                 // unique
  "label": "IKEA Kallax 5x5",
  "type": "kallax",
  "dims": { "w": 182, "d": 39, "h": 182 },   // largeur (face), profondeur, hauteur
  "position": { "x": 20.5, "y": 0, "z": 358 },// centre de l'emprise au sol
  "rotation": 90,
  "color": "#f4f4f2",
  "notes": "texte libre",
  "visible": true,                // false = caché
  "category": "deco",             // optionnel : piloté par le bouton Déco
  "vrIgnore": true,               // optionnel : ignoré par le test de la zone VR
  "toMeasure": ["dims"],          // optionnel : affiché « À MESURER »
  "parent": "bureau",             // optionnel : posé sur un autre objet
  "tilt": 8,                       // optionnel : penché en arrière de N degrés (appuyé au mur)
  "model": "models/kallax.glb"    // optionnel : remplace la primitive
}
```

**Types** : `box`, `cylinder` (w = diamètre), `gltf`, et des types paramétriques :
`kallax` (`grid`), `desk` (`heights`, `mode`, `legColor`), `chair` (`seatHeight`), `monitor`, `monitorArm`,
`laptop` (`screenAngle`), `amp` (`grilleColor`), `projector`, `projection` (`source` = id du projecteur),
`plant` (`potDiameter`, `potHeight`, `potColor`), `shelf` (`levels`), `wallShelves` (`levels`), `guitar`,
`pendant` (`shape: "lantern"` = lanterne papier), `rug`, `frame` (`posterColor`, `art`: `arches` | `blobs` | `lines`, `artColor`),
`pegboard`, `printer`, `ladderShelf` (`levels`, `frameColor`), `lamp` (`shape`: `mushroom` | `drum`, `baseColor`),
`vase` (vase + tiges séchées : `potColor`, `potHeight`, `potDiameter`), `curtain` (voilage plissé, `material.opacity`),
`books` (rangée de livres), `synth` (clavier MIDI, `keys`, `upright`), `gigBag` (`accentColor`), `trailingPlant` (pothos : `trail`, `vines`, `overhang`),
`sculpture` (`style`: `wire` | `lowpoly`), `deskLamp`, `printer3d` (imprimante 3D ouverte), `laserPrinter`, `bag` (`style`: `plastic` | `paper`).
Options en plus : `kallax.fill` (une chaîne par rangée, du haut : `b` livres, `k` boîte tissu `binColor`, `d` objets, `.` vide),
`guitar.stand` (sur stand au sol), `pendant.shape` (`lantern` | `bulb`), `rug.pattern` (`waves` | `maze`, `patternColor`),
`frame.art` (`arches` | `blobs` | `lines` | `sunset`).
Matériau optionnel : `"material": { "roughness": 0.5, "metalness": 0, "opacity": 0.8 }`.

**Objets posés (`parent`)** : la position est relative au **dessus** du parent, dans son repère :
`x` vers la droite (vu de face), `z` vers l'avant, `y` au-dessus du plateau ; `rotation` relative.
Déplacer le parent déplace tout ce qui est posé dessus.

**Zone VR** (`vrZone`) : `x`, `z` (centre), `w`, `d`, `rotation`. Test d'emprise au sol (boîtes englobantes).
`vrIgnore` marche aussi sur un objet posé (ex. feuillage qui dépasse d'un meuble).

**Points de vue** (`viewpoints`) : `position` (y = hauteur des yeux : ~160 debout, ~120 assis) et `target`.

En cas d'erreur (JSON invalide, type inconnu, parent introuvable), un bandeau rouge s'affiche avec la ligne fautive.

## Appartement (`apartment`)

Page [`appart.html`](appart.html) (bouton 🏠 Appart) : plan vide de tout l'appartement, en 3D et en plan, avec la surface de chaque pièce (⚠ = à mesurer).

Repère : **x** vers l'est (0 = mur ouest du bureau), **z** de la façade vers l'entrée (0 = coin ouest de la porte-fenêtre du bureau).
Le bureau y garde ses mesures : même x, `z_bureau = 456 - z`.

- `rooms` : `id`, `label`, `polygon` (`[[x, z], …]`), `floor` (couleur), `outdoor`, `toMeasure`.
- `walls` : `from`, `to`, `exterior` (épaisseur `exteriorThickness`), `height` (ex. garde-corps 100), `openings`
  (`offset` depuis `from`, `width`, `height`, `sill`, `kind`: `door` | `window`, `leaves`).
- `rooms[].surface` : revêtement texturé — `{"type": "parquet", "dir": 0}` (chêne 3 frises ; `dir` 0 = lames dans le sens
  nord-sud, 90 = est-ouest), `{"type": "tiles", "size": [60, 60]}`, `{"type": "slabs", "size": [60, 40], "dir": 13}` ; `color` optionnel.
  Aussi dans `room` (bureau). Sans `surface` : couleur unie (`floor` / `floorColor`).
- `rooms[].view` (optionnel) : direction de la caméra `[dx, dz]` quand la pièce est ouverte seule.

**Meubles des autres pièces** : dans les `versions`, comme les objets du bureau, avec `"room": "<id de pièce>"`
et une position dans le repère appartement (`rotation` : `0` face vers l'entrée/sud, `90` est, `180` loggia/nord, `-90` ouest).
Un objet posé (`parent`) hérite de la pièce de son parent. Les objets sans `room` restent ceux du bureau.
Si une version n'a aucun objet pour une pièce, l'appartement montre celle de la première version (état actuel).

Navigation : toucher une pièce (ou son étiquette) l'ouvre seule (`?piece=chambre`) ; ← revient à l'appartement.
Types en plus (`src/furniture.js`) : `sofa`, `bed`, `wardrobe` (`mirror`, `grid`), `cabinet` (`rows` : `d` tiroir, `D` porte,
`f` abattant, `o` niche), `table` (`clothColor`), `diningChair` (`folding`), `tv`, `appliance` (`kind` : `fridge` | `washer` |
`oven` | `dishwasher`), `counter` (`sink`, `hob`), `hood`, `bathtub`, `toilet`, `washbasin` (`cabinet`), `towelRadiator`,
`mirror` (`shape`), `dryingRack`, `tree`.

## Ajouter un modèle `.glb`

1. Dans Blender : modéliser à l'échelle réelle (mètres), face avant vers **-Y** de Blender,
   puis *File → Export → glTF 2.0 (.glb)* avec « +Y Up » (par défaut).
2. Copier le fichier dans `models/`.
3. Ajouter `"model": "models/mon-objet.glb"` à l'objet existant (le type, la position, la rotation
   et le test VR restent inchangés) — ou créer un objet `"type": "gltf"`.
4. Options : `"modelScale"` (défaut 100 : mètres → cm), `"modelFit": "none" | "contain" | "stretch"`
   pour forcer le modèle dans `dims`. Le modèle est recentré sur son emprise au sol.

Si le chargement échoue, la primitive est conservée et une erreur s'affiche.

## Règles

- Pas de peinture, pas de cloisons.
- Pas d'applique murale.
- Pas de lumières dans les cases du Kallax (lampe posée dessus OK).
- Direction artistique : moodboard Miro « Le bureau » (board Maison Vienne) — orange brûlé, olive, ambre, noir ;
  métal noir, lampes champignon / globe, affiches en cadres noirs, beaucoup de plantes, tapis damier.
- Cadres noirs.
- Mur gauche (Kallax) perçable ; mur droit (bureau) non perçable : uniquement de la déco légère (adhésif).
- Ambiance geek (figurines).

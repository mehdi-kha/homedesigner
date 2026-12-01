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
  "model": "models/kallax.glb"    // optionnel : remplace la primitive
}
```

**Types** : `box`, `cylinder` (w = diamètre), `gltf`, et des types paramétriques :
`kallax` (`grid`), `desk` (`heights`, `mode`, `legColor`), `chair` (`seatHeight`), `monitor`, `monitorArm`,
`laptop` (`screenAngle`), `amp` (`grilleColor`), `projector`, `projection` (`source` = id du projecteur),
`plant` (`potDiameter`, `potHeight`, `potColor`), `shelf` (`levels`), `wallShelves` (`levels`), `guitar`,
`pendant`, `rug`, `frame` (`posterColor`), `pegboard`, `printer`.
Matériau optionnel : `"material": { "roughness": 0.5, "metalness": 0, "opacity": 0.8 }`.

**Objets posés (`parent`)** : la position est relative au **dessus** du parent, dans son repère :
`x` vers la droite (vu de face), `z` vers l'avant, `y` au-dessus du plateau ; `rotation` relative.
Déplacer le parent déplace tout ce qui est posé dessus.

**Zone VR** (`vrZone`) : `x`, `z` (centre), `w`, `d`, `rotation`. Test d'emprise au sol (boîtes englobantes).

**Points de vue** (`viewpoints`) : `position` (y = hauteur des yeux : ~160 debout, ~120 assis) et `target`.

En cas d'erreur (JSON invalide, type inconnu, parent introuvable), un bandeau rouge s'affiche avec la ligne fautive.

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
- Pas d'orange ni de rouille dans la déco.
- Cadres de couleur cohérente (pas de bleu ni de vert).
- Ambiance geek (figurines).

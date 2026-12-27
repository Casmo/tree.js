# tree.js: the full guide

[![tree.js: every Species in the collection in the realistic Style growing up and going through a year, behind the install command npm install @casmo/tree.js three](images/hero.webp)](images/hero.mp4)

Procedural trees for [three.js](https://threejs.org): one Tree Definition and a Seed grow a unique tree, in a
low-poly, stylized, realistic or painterly Style, one of the two [Fantasy Styles](#fantasy-styles), whimsical and
enchanted, or [stylized painterly](#stylized-painterly) (Enchanted's shapes in Painterly's paint). Trees grow (Growth), change through the year (Season) and sway in the
Wind, all on the GPU through TSL node materials, so animating them never regenerates geometry. Place
thousands at once as an instanced Forest, add opt-in Tree Effects, or design your own trees in the
[Tree Editor](#tree-editor).

Upgrading from 0.x? See [Migrating to 1.0](migrating-to-1.0.md). Looking for the short version? Start at the [README](../README.md).

- [Install](#install)
- [Quick start](#quick-start)
- [WebGPURenderer is required](#webgpurenderer-is-required)
- [Styles](#styles)
- [Fantasy Styles](#fantasy-styles)
- [Species](#species)
- [Shrubs](#shrubs)
- [Climbers](#climbers)
- [Tree Definitions and Seeds](#tree-definitions-and-seeds)
- [Growth and Season](#growth-and-season)
- [Wind](#wind)
- [Forests](#forests)
- [Material Features](#material-features)
- [Tree Shader Hook](#tree-shader-hook)
- [Tree Effects](#tree-effects)
- [Scene Pipeline](#scene-pipeline)
- [React Three Fiber](#react-three-fiber)
- [Without a bundler: import map (CDN)](#without-a-bundler-import-map-cdn)
- [Baked Plants (glTF export)](#baked-plants-gltf-export)
- [Using a Baked Plant in other engines](#using-a-baked-plant-in-other-engines)
- [Textures](#textures)
- [Tree Editor](#tree-editor)
- [Examples](#examples)
- [Development](#development)
- [License](#license)

## Install

```sh
npm install @casmo/tree.js three
```

`three` (r188 or newer) is a peer dependency. For the React bindings also install `react` (19) and
`@react-three/fiber` (v9); vanilla three.js apps don't need them.

| Import | What |
| --- | --- |
| `@casmo/tree.js` | `createPlant` (`createTree` for short), `createForest`, Definitions, Wind, Baked Plant export, `loadStyle`, ... |
| `@casmo/tree.js/styles/low-poly` (`stylized`, `realistic`, `painterly`, `whimsical`, `enchanted`) | a built-in Style: one Tree Definition per Form (a few kB of data) |
| `@casmo/tree.js/species` | the 45 Species (`oak`, `douglasFir`, `hydrangea`, `commonIvy`, `chineseWisteria`, ...), `loadSpecies`, `SPECIES_NAMES`, `speciesNames(habit)`; JSON files |
| `@casmo/tree.js/effects` | Tree Effects (post-processing) |
| `@casmo/tree.js/scene` | Scene Pipeline: the Style's suggested Tree Effects and Scene Effects (tone mapping, SMAA/FXAA, fog, ...) in one opt-in pipeline |
| `@casmo/tree.js/weather` | ready-made weather Tree Shader Hooks: [Snow Cover](#snow-cover), [Wetness](#wetness) |
| `@casmo/tree.js/react` | `<Plant>` (`<Tree>` for short), `<Forest>`, `<Wind>`, `useStyle`, `<ScenePipeline>` for React Three Fiber |

## Quick start

![The low-poly broadleaf of the quick start (seed 42, Season 0.4)](images/quick-start.png)

```ts
import * as THREE from 'three/webgpu';
import { createPlant } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight('#ffffff', '#6a7a4a', 1.5));
const sun = new THREE.DirectionalLight('#ffffff', 2.5);
sun.position.set(5, 8, 3);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
camera.position.set(9, 4, 9);
camera.lookAt(0, 2.5, 0);

const tree = createPlant(lowPoly.broadleaf, { seed: 42, growth: 1, season: 0.4 });
scene.add(tree);

renderer.setAnimationLoop(() => renderer.render(scene, camera));
```

`createPlant(definition, { seed, growth, season })` grows a Plant of any Habit; a tree is a Plant with Habit Tree,
and `createTree` is a shortcut for it. Either returns a `Plant`, a three.js `Group` marked `isPlant`, with four meshes, `tree.wood`,
`tree.leaves`, `tree.fruit` and `tree.flowers` (empty without Fruit or Flowers; all cast and receive shadows). `tree.dispose()` frees its geometries and materials and removes it from the scene.

## WebGPURenderer is required

![The same two trees drawn by WebGPURenderer on WebGPU (left) and on its WebGL2 fallback (right)](images/renderer.png)

*The same scene on WebGPU (left) and on WebGPURenderer's WebGL2 fallback (right).*

Tree materials are TSL node materials, so trees must be drawn by `WebGPURenderer` from `three/webgpu`
(not the classic `WebGLRenderer`). WebGPURenderer uses WebGPU where the browser has it and falls back to
WebGL2 by itself, so you keep WebGL2 support; pass `forceWebGL: true` to try the fallback. Call
`await renderer.init()` before the first render. Drawing a tree with any other renderer throws an
`UnsupportedRendererError` that says so:

```ts
import { assertWebGPURenderer, UnsupportedRendererError } from '@casmo/tree.js';

try {
  assertWebGPURenderer(renderer); // what every tree mesh checks before it is drawn
} catch (error) {
  if (error instanceof UnsupportedRendererError) console.error(error.message);
}
```

The rest of your scene can keep any materials; only the trees need the node renderer.

## Styles

![Low-poly, stylized, realistic, painterly, whimsical and enchanted Styles, a broadleaf and a conifer each](images/styles.png)

*`low-poly`, `stylized`, `realistic`, `painterly`, `whimsical` and `enchanted`: a broadleaf and a conifer each (shown at one height).*

A Style is a ready-made look with one Tree Definition per Form (`broadleaf`, `conifer`):

| Style | Look |
| --- | --- |
| `low-poly` | faceted (flat shading), solid colours, clump and needle leaves |
| `stylized` | soft two-tone (toon) shading, round leaf puffs, pink blossom in early spring |
| `realistic` | textured bark (with normal map) and leaf cards |
| `painterly` | hand-painted: soft wrapped light, crowns of clumped painted Leaf Masses with a dark-to-sunlit gradient, painted bark; made for top-down and tycoon cameras |
| `whimsical` | a [Fantasy Style](#fantasy-styles): every tree swirls as one Corkscrew, crisp toon bands with a coloured rim light, big round pom-pom puffs in candy colours (a Leaf Palette per tree), cream bark with a candy stripe |
| `enchanted` | a [Fantasy Style](#fantasy-styles): sinuous Snake trunks and branches, deep blue-violet bark with glowing veins, sparse glowing leaf cards (teal, magenta in autumn) with an Inner Glow; cool light, made for dark and night scenes |
| `stylized-painterly` | [Enchanted's shapes in Painterly's paint](#stylized-painterly): sinuous Snake trunks and boughs with Enchanted's twists, spin and gravity, drawn with Painterly's painted light, painted bark and Leaf Masses in the Species' own colours; real sizes |

Every Style draws at real size ([ADR 0028](adr/0028-every-style-draws-every-habit-at-real-size.md)).
To draw smaller (or larger), ask `apply` for a **Target Height**, in any Style. A height range maps the
catalogue's real heights into it linearly, keeping the order between Species (the lowest Species lands a tenth
of the range above its bottom, the tallest a tenth below its top, so every Seed stays inside); a plain scale
multiplies every length. The Plant is scaled uniformly and the scaled lengths are written into the Definition,
so it keeps its size in any Style it is drawn in later (and a second Target Height scales it again):

```ts
import { oak } from '@casmo/tree.js/species';
import painterly from '@casmo/tree.js/styles/painterly';
import realistic from '@casmo/tree.js/styles/realistic';

// Trees only a little taller than people in a tycoon view: every Species within 2-4 m.
const smallOak = painterly.apply(oak, undefined, { targetHeight: [2, 4] });
const halfOak = realistic.apply(oak, undefined, { targetHeight: { scale: 0.5 } });
```

A height range maps the Trees' heights. A [Shrub](#shrubs) or a [Climber](#climbers) takes the factor of
the lowest Tree, so it keeps its size next to the Trees (a 1.5 m rose is never drawn as tall as a tree); a
Climber's Reach, Strand thickness and spacings scale with it, its Flowers, Fruit and Twist per metre inversely.

Every Style draws Trees, [Shrubs](#shrubs) and [Climbers](#climbers) (ADR 0028): its shading, bark, leaf, Flower and
Fruit looks and (Fantasy Styles) colours and Inner Glow apply to every Habit, and each Habit gets its own detail.
A Shrub's Stems take the first branch level's detail (low-poly, stylized and whimsical draw its clumps and puffs
a little smaller, so its Flowers show). A Climber gets the Style's Strand detail (`climber.sides` and
`climber.sections` per metre; Side Strands one face fewer and half the Sections) and the Style's own leaf look,
counted per metre of Strand: low-poly clumps and stylized and whimsical puffs sit half sunk against the Host,
realistic and enchanted cards lie nearly flat, and in Painterly and Stylized Painterly the Leaf Masses become
flattened cushions that hug the Host (their light bent out from it), narrow and drooping where Strands hang
free. The Fantasy Styles and Stylized Painterly also Twist a Climber, but cling wins: free parts (Curtains,
Strands strung between Attachment Points, loose shoots) twist fully, while a clinging Strand stays on its surface
(an Enchanted Snake wanders sideways along it, a Whimsical Corkscrew lies straight), so Whimsical ivy hangs in
corkscrew curls. Each Style also decides how it draws each Flower Type and the `pod` and `seedhead` Fruit
Types (`flowers.coarse`, `fruit.sides`): low-poly draws every Flower coarse; stylized, painterly, whimsical and
stylized painterly draw racemes, spikes and heads as one soft shape, and the painted Styles and whimsical a
clematis seedhead as a lumpy ball.

Painterly's own `broadleaf` and `conifer` are hand-sized at 3 m and 3.5 m. Painterly's crowns are drawn to read from above as well as from the side
([ADR 0014](adr/0014-painterly-leaf-masses-are-clumped-spray-cards.md)):

![A painterly Forest from a tycoon camera, about 55 degrees down, and a painterly broadleaf from straight above](images/painterly-views.png)

*Painterly from above: a Forest from a tycoon camera (about 55° down) and a broadleaf straight down.*

Each Style is its own small module, so you only download the ones you use. Import one statically, or load
it on demand by name:

```ts
import { createPlant, extendDefinition, loadStyle } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';

const oak = createPlant(stylized.broadleaf, { seed: 1 });
const pine = createPlant(stylized.conifer, { seed: 2 });

const realistic = await loadStyle('realistic'); // dynamic import of '@casmo/tree.js/styles/realistic'
const birch = createPlant(realistic.broadleaf, { seed: 3 });
await birch.ready; // resolves once its textures have loaded (instantly for trees without textures)

// A Style's Definitions are plain data: start from one and change what you like.
const tallPine = createPlant(extendDefinition(stylized.conifer, { tree: { trunk: { length: 9 } } }), { seed: 2 });
scene.add(oak, pine, birch, tallPine);
```

### Stylized Painterly

![Stylized Painterly: a snaking, multi-stemmed broadleaf with painted Leaf Masses, and the Oak Species drawn the same way](../e2e/__screenshots__/styles.spec.ts/stylized-painterly-broadleaf-webgpu.png)

`stylized-painterly` combines two Styles: the **shapes** of [Enchanted](#fantasy-styles), its long, sinuous
Snake trunks and boughs (Enchanted's Twist recipe: Twist, Twists, Spin Random, no Twist Curve, no Follow
Twist, milder on a conifer's trunk), and the **look** of Painterly: the painted shading, painted bark per
Bark Type, crowns of painted Leaf Masses and natural colours. Its own `broadleaf` and `conifer` are the
Enchanted ones (trunk, Stems, branch levels, gravity, Roots) in Painterly's paint; `apply` writes Enchanted's
Twist onto any Species and keeps the Species' own colours and Season (no Leaf Palettes, no Inner Glow).
Unlike Painterly it keeps real sizes. It draws with the `stylized-painted` shading, which is the `painted`
look under its own name (so a Definition's Style can be told from its shading; `isPaintedShading(shading)`
is true for both), and Snow Cover, Wetness, Detail Levels and Baked Trees treat it exactly as Painterly.

```ts
import { createPlant } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
import stylizedPainterly from '@casmo/tree.js/styles/stylized-painterly';

scene.add(createPlant(stylizedPainterly.broadleaf, { seed: 1 }));
scene.add(createPlant(stylizedPainterly.apply(oak), { seed: 2 }));
```

Its suggested Material Features, Tree Effects and Scene Effects are Painterly's. Re-styling follows the
[Fantasy Styles](#fantasy-styles) rule: from Enchanted it keeps the colours and glow Enchanted wrote.

## Fantasy Styles

![A Whimsical grove by day: corkscrewing trees with candy-striped trunks and round pom-poms in pink, mint and orange; and an Enchanted Forest at night: sinuous dark trees whose teal leaves glow, with bloom and a violet ground mist](images/fantasy.png)

*Left: a Whimsical grove by day, through `createScenePipeline(renderer, scene, camera, { style: 'whimsical' })`
(its suggested Tree Effects and Scene Effects). Right: an Enchanted Forest at night (no sun), through
`createScenePipeline(renderer, scene, camera, { style: 'enchanted' })`: its bloom makes the Inner Glow shine.*

`whimsical` and `enchanted` are the two **Fantasy Styles**: they draw trees as no real tree looks. Like
every Style they apply to any Species or Definition, keeping its Crown Shape, branch counts, Fruit and Roots
(an Oak in Whimsical is still an Oak), and they bring their own shading, colours and leaves. Unlike the
others they also wring every tree they draw with their own Twist recipe on the trunk and every branch level,
overwriting any Twist the source had ([ADR 0017](adr/0017-fantasy-styles-set-twist.md)); conifers
twist more mildly, so a Douglas Fir still reads as a fir.

- **Whimsical** is built on [Corkscrew](#tree-definitions-and-seeds): every tree swirls as one around a single Spin (Follow Twist
  on every level, a strong Twist Curve), in candy colours. Its `whimsical` shading draws crisp, bright toon
  bands with a coloured rim light; leaves are big round pom-pom puffs at the tips; the cream bark has a candy
  stripe in the tree's accent colour that winds with the Corkscrew. It writes five candy
  [Leaf Palettes](#leaf-palettes) (bubblegum, mint, lemon, lilac, tangerine): the Seed picks one per tree,
  so a Forest of one Species becomes a colourful mix. Pastel in spring, full colour in summer, warmer in autumn.
- **Enchanted** is built on Snake: long, sinuous trunks and boughs with deep blue-violet bark and sparse,
  alpha-cut leaf cards with glowing textures. Its `enchanted` shading lights them cool and dark and adds an
  **Inner Glow**: the leaves and veins in the bark give off light of their own, so the trees shine with no
  light on them, strongest at the thin edge of the crown, pulsing slowly (each tree out of step by its Seed,
  on the shared Wind clock). Leaves are teal, cyan or blue (three close Leaf Palettes), turning magenta or
  violet in autumn; evergreens stay teal all year. Made for dark and night scenes.

Both keep the source's Season timing (leaf-out, leaf drop, Flowers, Fruit) and use their own colours. Each
also ships a generic `broadleaf` and `conifer` that go fully overboard. Trees keep real-world sizes.

```ts
import { createForest, createPlant, loadStyle, type ForestPlacement } from '@casmo/tree.js';
import { createScenePipeline } from '@casmo/tree.js/scene';
import { oak } from '@casmo/tree.js/species';
import whimsical from '@casmo/tree.js/styles/whimsical';

declare const placements: ForestPlacement[];

const candyOak = createPlant(whimsical.apply(oak), { seed: 7 }); // an Oak, wrung into a Corkscrew
const lollipop = createPlant(whimsical.broadleaf, { seed: 2 }); // the Style's own showpiece
candyOak.leafPalette; // the Leaf Palette its Seed picked: { leafColor, accent }

const enchanted = await loadStyle('enchanted'); // dynamic import of '@casmo/tree.js/styles/enchanted'
const grove = createForest(enchanted.apply(oak), placements, { variants: 6, seed: 1 });
await grove.ready; // its glowing leaf cards and veined bark textures
scene.add(candyOak, lollipop, grove);

// The suggested Scene Effects (strong bloom, violet mist) make the Inner Glow shine at night.
const pipeline = createScenePipeline(renderer, scene, camera, { style: 'enchanted' });
renderer.setAnimationLoop(() => pipeline.render());
```

**Inner Glow** is the optional `materials.innerGlow: { leaf, veins }` (each 0..4; 1 = the Enchanted Style's
own glow, absent = none). Only the `enchanted` shading draws it; other shadings ignore the field. It is not a
[Material Feature](#material-features) (it has its own field and only this Style draws it) and not the Leaf Glow Tree Effect (a
screen-space bloom). The leaves glow in their own Season colour (so the glow turns magenta with them), the
bark veins in the tree's Season leaf colour. In a [Forest](#forests) the pulse phase is per placement (each
tree instance has its own), so trees that share a Variant still breathe out of step, Impostors included.
Retune it live, like a Material Feature (uniforms only):

```ts
import { createPlant, extendDefinition } from '@casmo/tree.js';
import enchanted from '@casmo/tree.js/styles/enchanted';

const calm = extendDefinition(enchanted.conifer, { materials: { innerGlow: { leaf: 0.5, veins: 2 } } });
const tree = createPlant(calm, { seed: 4 });
tree.innerGlow = { leaf: 1.5 }; // clamped to 0..4, the other strength kept; throws on a tree without one
const strengths = tree.innerGlow; // { leaf: 1.5, veins: 2 }
```

The glow pulses with the Wind clock, so pin `sceneWind.time` for reproducible screenshots (the vanilla and
forest examples take `?windTime=0`, and `?night=1` for a scene with no light at all).

Re-styling keeps what a Fantasy Style wrote: applying another Style to a whimsical or enchanted Definition
keeps its Twist, Leaf Palettes, leaf and bark colours and Inner Glow (as switching away from Painterly keeps
its size); applying the other Fantasy Style replaces them with its own. To get the real Species back, apply a
Style to the Species again. Both Fantasy Styles are drawn in their own way by [Snow Cover](#snow-cover) and
[Wetness](#wetness), keep their look (glow included) at every [Detail Level](#detail-levels), and bake to
glTF ([Fantasy Baked Trees](#fantasy-baked-trees)). Every Species in both is in the
[Species gallery](species/README.md).

## Species

[![All 31 Species, each in the low-poly, stylized, realistic, painterly, whimsical and enchanted Styles](species/contact-sheet.jpg)](species/README.md)

*Every Species in `low-poly`, `stylized`, `realistic`, `painterly`, `whimsical` and `enchanted`; the [Species gallery](species/README.md) has larger
images (with Fruit or in autumn), a code example and the JSON of each.*

29 real trees and 2 Shrubs ship with the library, each described once by its shape (Stems, Crown Shape), Leaf Type, Bark
Type, Flowers, Fruit, colours and Season Profile, and drawn in any Style:

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
scene.add(createPlant((await loadStyle('realistic')).apply(oak), { seed: 42 }));
```

- **Broadleaf**: `almond`, `apple`, `ash`, `baobab`, `beech`, `birch`, `cherry`, `chestnut`, `elm`, `hickory`, `mahogany`, `maple`, `oak`, `olive`, `peach`, `pear`, `plum`, `redOak`, `teak`, `walnut`, `whiteOak`
- **Conifer**: `cedar`, `douglasFir`, `hemlock`, `juniper`, `pine`, `redwood`, `sequoia`, `spruce`
- **Shrub**: `hydrangea`, `rugosaRose` (see [Shrubs](#shrubs))
- **Climber**: `bostonIvy`, `chineseWisteria`, `clematisMontana`, `climbingRose`, `commonIvy`, `virginiaCreeper` (see [Climbers](#climbers), [Twiners](#twiners) and [Scramblers](#scramblers); the gallery shows them on the Tree Site's stone wall Demo Host)

`style.apply(species, overrides?)` returns an ordinary, complete Plant Definition of the Species' Habit, so it works everywhere a
Definition does (`createPlant`, `createForest`, Baked Plants, the Tree Editor). Each Species is its own module:
importing two doesn't bundle the other 35.

```ts
import { createForest, createPlant } from '@casmo/tree.js';
import { apple, douglasFir, loadSpecies, SPECIES_NAMES, type SpeciesName } from '@casmo/tree.js/species';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import stylized from '@casmo/tree.js/styles/stylized';

const tallFir = createPlant(stylized.apply(douglasFir, { tree: { trunk: { length: 14 } } }), { seed: 3 });
const orchard = createForest(lowPoly.apply(apple), [
  { id: 'a', position: [0, 0, 0] },
  { id: 'b', position: [5, 0, 1] },
]);

// At runtime, e.g. from level data: a dynamic import per Species (rejects unknown ids).
const name: SpeciesName = SPECIES_NAMES.includes('birch') ? 'birch' : 'oak';
const birch = createPlant(lowPoly.apply(await loadSpecies(name)), { season: 0.6 });
scene.add(tallFir, orchard, birch);
```

`SPECIES_BY_NAME` maps every id to its Species (for a picker that lists them all; it bundles all 37).
Every Species also carries its `scientificName` (e.g. `'Quercus robur'`) and a short `description` to show in
your app; `Style.apply` keeps both on the Definition, and they never change the tree.
Every Species has a `habit` (`'tree'`, `'shrub'` or `'climber'`) and a `speciesVersion` (`1`, apart from a Definition's
`schemaVersion`). `speciesNames()` lists every Species and `speciesNames('tree')` only those of one Habit,
without loading them (`SPECIES_HABITS` maps each id to its Habit). Ids are unique across Habits.
`loadSpecies` and `Style.apply` validate a Species with `parseSpecies`, which also migrates pre-1.0 Species
data (no `speciesVersion`, no `habit`: a Tree) and throws a `SpeciesError` naming the bad field.
Without a bundler, every Species is also a plain JSON file: `@casmo/tree.js/species/<habit>/<id>.json` (for example
`https://cdn.jsdelivr.net/npm/@casmo/tree.js/dist/species/tree/douglas-fir.json`); the Tree Site publishes
them at the same `species/<habit>/<id>.json` paths. In React:
`<Plant species={oak} style={lowPoly} seed={7} />`. Try them all in [`examples/species`](../examples/species/main.ts).

## Shrubs

![Hydrangea in the realistic Style, in summer](species/images/hydrangea-realistic.jpg)

A Shrub is a Plant of Habit Shrub (ADR 0027): a clump of many thin Stems from the ground, with no trunk, Root Flare or
Roots, carrying the same branch levels, leaves, Flowers and Fruit as a Tree. Its `shrub` Habit Block holds the
`stems` (a Seed-picked `count` range, `length`, `clumpRadius` at the ground, a `fan` angle the edge Stems lean out
by, `arch` under gravity, `lengthVariation`, and the Crown Shape curves `lengthProfile` / `angleProfile` over a
Stem's place from the centre (0) to the edge (1) of the clump, for a mound or a ball), the `branches` and the
`sculpts`. The Stems sprout staggered over Growth, so a young Shrub is a sparse tuft and an old one a dense mound,
and they sway like branches from the ground. Sculpts (`cut`, `move`, `leaves`) work as on a Tree; a Stem's path is
`"0"`, `"1"`, ...

```ts
import { createPlant, type PlantDefinitionInput } from '@casmo/tree.js';
import { hydrangea, rugosaRose } from '@casmo/tree.js/species';
import realistic from '@casmo/tree.js/styles/realistic';

const rose = createPlant(realistic.apply(rugosaRose), { seed: 2, season: 0.3 }); // pink or white cups in June
const winter = createPlant(realistic.apply(hydrangea), { seed: 1, season: 0.85 }); // dried heads all winter
const mound: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'shrub',
  shrub: {
    stems: { count: [8, 12], length: 1.2, clumpRadius: 0.2, fan: 40, arch: 0.2, lengthProfile: [{ t: 0, value: 1 }, { t: 1, value: 0.7 }] },
    branches: [{ count: 4, angle: 40, length: 0.35 }],
    sculpts: [{ action: 'cut', seed: 3, path: '2' }],
  },
};
scene.add(rose, winter, createPlant(mound, { seed: 3, growth: 0.4 }));
```

**Rugosa Rose** has cup Flowers in pink or white Flower Palettes that bloom in June and again on and off until
autumn, red round hips from late summer into winter and yellow-orange autumn leaves. **Hydrangea** has mophead
`head` Flowers in white, pink or blue Palettes that fade to a papery brown and stay on the bare Stems through
winter. The other eight are Lavender, Boxwood, Lilac, Forsythia, Hazel, Rhododendron, Elderberry and Red Osier Dogwood
(see the [gallery](species/README.md)). Shrubs form [Forests](#shrub-forests-and-dressed-variants) too, and the
[Tree Editor](#tree-editor) starts a Shrub from any of them.

## Climbers

A Plant of Habit **Climber** grows over a **Host** that your app gives it at runtime: any three.js objects,
walked for meshes (Mesh, InstancedMesh, BatchedMesh, SkinnedMesh and groups of them). Invisible objects count,
so a light collision proxy can stand in for a heavy render mesh; a tree.js Plant is climbed on its wood only;
other Climbers are ignored. The Host is never part of the Definition, and the Climber never adds, moves or
alters it. The same Definition, Seed and Host always give the same Climber.

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { commonIvy } from '@casmo/tree.js/species';
import { BoxGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';

const wall = new Mesh(new BoxGeometry(4, 3, 0.3), new MeshStandardNodeMaterial());
wall.position.set(0, 1.5, -0.3);
const ivy = createPlant((await loadStyle('realistic')).apply(commonIvy), { seed: 7, host: { objects: [wall] }, reach: 4 });
scene.add(wall, ivy);
ivy.growth = 0.5; // the Leaders explore first, the Side Strands fill in later
```

- **Rooting Point**: the Climber starts at its own position (its origin when it is created), settled on the
  nearest Host surface. The first route is synchronous, inside `createPlant`.
- **Reach**: how far its Strands grow from the Rooting Point, picked by the Seed in the Species' range
  (`climber.reach`); the `reach` option lowers it per Climber, so one Species covers a porch or a facade.
- **Leaders and Side Strands**: a few Leaders (`climber.leaders`) head up the Host by its Climbing Tendency;
  Side Strands branch off every `sideSpacing` metres, as many as its Density keeps. Every Strand grows step by
  step with its own random stream from the Seed and its id.
- **Curtains**: a Strand leaves the Host only at an edge or an overhang, by the Species' Hang, and hangs down as a
  Curtain. Clinging parts ride the Host; Curtains sway in the Wind, more the further they hang from their last cling.
- **Growth** extends the tips along the Host, segment by segment (never scaled about the Rooting Point); Side
  Strands start Leader Lag after their Leader passed. **Leaves** are counted per metre (`leafSpacing`): on
  clinging parts they lie flat facing out, tilted up by Leaf Lift; on Curtains they hang free, turned to the light.
- **Flowers and Fruit** grow only on the adult part of the Strands, past `climber.adultFrom` of the Reach (the
  far, upper part): `flowers.count` and `fruit.count` are per metre of adult Strand. Common Ivy flowers in
  umbels in autumn and keeps black berries through winter; Virginia Creeper and Boston Ivy turn red and drop
  their leaves in autumn, leaving blue-black berries on the bare Strands.
- **No Host** (or nothing within Reach): it spreads as ground cover on the ground plane instead of throwing.
- **Attachment Points** (`host.points`, `{ name, position, object? }`): attractors, not waypoints. Strands that
  come near (about 1.5 m on a surface, 3 m in the air) and head their way bend toward a point and cling there, then
  head on to the next. A point is local to `object` when given (so it moves with it), else in the Climber's parent
  space. `attachmentPointsFrom(gltf.scene)` reads `attach_*` empties placed in Blender (the name without the
  prefix). With points and no surface within Reach, Strands are strung through the air from the Rooting Point
  between the points, sagging slightly.
- **Clear Zones** (`host.clear`): any Object3Ds (invisible proxies too), read by their world bounds, a box or, for a
  single sphere-geometry mesh, a sphere. A Strand stops at a zone's edge as if pruned; it does not bend round it,
  so the rest of the Climber stays as it was.
- **Climber Mode** (the `mode` option): `auto` (default) climbs, then spills over edges and trails; `climb` never
  lets go of the Host, so it only covers it; `trail` heads down, spreads across and hangs long Curtains, as from a
  balcony planter. A mode only changes weights, so each mode is stable per Seed. `CLIMBER_MODES` lists them (for a
  picker or to check input).

```ts
import { attachmentPointsFrom, createPlant, type PlantDefinition } from '@casmo/tree.js';
import type { Object3D } from 'three/webgpu';

declare const wall: Object3D, planter: Object3D, windowProxy: Object3D, gltf: { scene: Object3D };
declare const ivyDefinition: PlantDefinition;

const host = { objects: [wall], points: attachmentPointsFrom(gltf.scene), clear: [windowProxy] };
const hanging = createPlant(ivyDefinition, { seed: 3, host: { objects: [planter] }, mode: 'trail' });
```

The `climber` Habit Block holds `climbs` (`'cling'`, `'twine'` or `'scramble'`), `twining` (Twiners only, see
[Twiners](#twiners)), `reach` (`[min, max]` metres), `leaders`, `sideSpacing`, `density`, `hang`, `leaderLag`,
`climbingTendency`, `leafLift` (degrees), `leafSpacing`, `adultFrom` (the juvenile/adult split, a fraction of the
Reach), `radius`, `sides` and `sections` (Sections per metre; the Style's polygon detail), the Twist fields (set
by a Fantasy Style; `twists` counts per metre, see [Styles](#styles)) and `sculpts` (see [Sculpts on Climbers](#sculpts-on-climbers)). `plant.data.skeleton` (narrow it on
`habit === 'climber'`) has the routed `strands` with their nodes.
Host queries use [`three-mesh-bvh`](https://github.com/gkjohnson/three-mesh-bvh) (one BVH per geometry, built on
a private copy of its index, three's prototypes untouched), which only the Climber path imports.

A Climber on a wall or props stands alone: it is never instanced and has no Impostor. With `lod` (opt-in, WebGPU
only, like a Forest's) it gets Detail Levels **per Strand**: a Strand whose nearest point is `light` metres or
more from the camera (default 10) draws Light (the same routing with half the sides, half the leaves made larger,
about half the Flowers and Fruit), the others Full, so the far end of a long ivy wall thins while the near end
stays full. The levels switch without a cross-fade. `plant.lod = { light, camera }` changes them live; without
`lod` nothing changes, and on WebGPURenderer's WebGL2 fallback it is ignored with one console warning. For
example `createPlant(ivy, { host, lod: { light: 15 } })`.

### Re-routing on Host changes

A Climber follows its Host. Every frame it is drawn, its **Host Watch** compares each Host mesh's matrix (in the
Climber's space) and geometry position version, the Attachment Points, the Clear Zones and a host Tree's
`plant.version` (it changes when the Tree is regrown) with what it last routed on: a few number compares. A
difference is a Host change, and a **Re-route** follows: every Strand keeps its nodes up to the first one whose
Host queries reach the changed region (the old and new bounds of what changed), then regrows from its stored
random state, and the Side Strands spawned past that point regrow with it. A change away from the plant replays
nothing. The work runs on events only, in a Web Worker, and the old routing stays on show until the new one is
ready. While a Host is dragged, Re-routes start at most every 120 ms, and changes
that come in meanwhile are merged into one follow-up from the latest Host state.

Then a transition plays through the Growth reveal (`transition` seconds, default 1.5; 0 swaps at once): kept parts
stay, cut parts shrink back to their cut point in the first third, then the new parts grow out. Moving the Climber
together with its Host changes nothing; moving it alone is a Host change. A host Tree's Growth never re-routes.
**Guarantee**: once the Host settles, the Climber is identical to a fresh `createPlant` with the same Definition,
Seed and Host.

```ts
import { createPlant, type Host, type PlantDefinition } from '@casmo/tree.js';
import type { Object3D } from 'three/webgpu';

declare const ivyDefinition: PlantDefinition;
declare const wall: Object3D, shed: Object3D, crate: Object3D;

const host: Host = { objects: [wall] };
const ivy = createPlant(ivyDefinition, { seed: 1, host, transition: 1 });
ivy.addEventListener('rerouted', ({ replayed }) => console.log(`${replayed.length} Strands replayed`));
wall.position.x += 0.5; // seen by the Host Watch on the next frame
(host.objects as Object3D[]).push(crate);
ivy.hostChanged(); // objects added or removed: the watch cannot see those
ivy.hostChanged(wall); // vertices edited in place without `needsUpdate`
ivy.setHost({ objects: [shed] }); // a new Host: routed afresh
console.log(ivy.rerouting); // true until the Re-route is in place
ivy.settleNow(); // optional: skip the transition (the routing still finishes first)
await ivy.settled; // no Re-route waiting or running and no transition playing
```

Re-routes run in a **Web Worker** (one per Climber, made on its first Re-route), so even a change at the Rooting
Point never hitches a frame. The Worker gets the Host's matrices, Attachment Points and Clear Zones each time and its
vertices only when they change (a new geometry, positions flagged with `needsUpdate`, `hostChanged(object)`), so an
invisible low-poly proxy Host keeps that small. Where Workers are unavailable (Node, tests, a bundler that cannot
load the Worker) Re-routes run time-sliced on the main thread (about 1.5 ms per frame) on their own, with one console
warning when the Worker failed to load; `worker: false` always does. Both paths give the identical Climber, and the
first route at `createPlant` is synchronous either way. The library ships the Worker as
`dist/assets/reroute.worker-<hash>.js`, found next to the module that starts it
(`new URL('assets/…', import.meta.url)`), which Vite and webpack builds copy along. A dev server that pre-bundles
the package elsewhere loses it (Re-routes then fall back); with Vite, `optimizeDeps: { exclude: ['@casmo/tree.js'] }`
keeps it.

`createPlantAsync(definition, options)` is `createPlant` with the first route off the main thread as well: it routes
the fresh Climber in its Worker (time-sliced without one), resolves with the same Plant `createPlant` gives, and
keeps that Worker for the Climber's Re-routes. Pass `signal` (an `AbortSignal`) to drop a build that is no longer
wanted. Other Habits are grown at once. The Tree Editor uses it to rebuild a Climber after a field edit.

`watchHost: false` turns the watch off for apps that report every change themselves. The watch looks whenever the
scene's matrices are updated (each frame the renderer draws the scene), even while the Climber is out of view, and
it also sees a SkinnedMesh's new pose (its bones and morph targets) and a BatchedMesh's moved, added or removed
instances. `setHost` with a Host that Rides another Tree (or none where the Climber rode one, or one where it rode
none) switches what the Climber Rides once the new routing is in place.

Strands are stored in the Climber's own space, so moving the Climber together with its Host (in one group, say) is
free, while moving a Host object alone re-routes: the Rooting Point is the Climber's position, so a Host that moved
under it gives another Climber, and the guarantee above holds.

### Sculpts on Climbers

A Climber Sculpt names a **Strand** and a distance along it, so it follows "the same Strand" on any Host: `strand`
is a Leader (`'0'`, `'1'`, ...) or one of its Side Strands (`'0.12'`, the ids in `plant.data.skeleton.strands`) and
`distance` is metres along the Strand from its start. Like every Sculpt it applies only on its `seed`, in order.

- `cut` prunes the Strand from its point onward, together with the Side Strands growing past that point
  (`distance: 0` removes the whole Strand).
- `leaves` sets the leaf `coverage` (0..1) from its point onward, Side Strands past it included; a later
  `leaves` Sculpt further on sets its own coverage there. More coverage only ever adds leaves.
- `move` rotates (`rotation`, Euler XYZ radians in the Climber's space) and scales (`scale`) a **free** part (a
  Curtain, or a Strand strung through the air) about its last cling, with the Side Strands growing off it. The
  moved part keeps its length along the Strand, so it grows and sways from that cling as before. Clinging parts
  never move: cling wins.

Sculpts are a pure pass after every routing and every Re-route, so they are reapplied to the new Strand shapes,
cut parts never grow out in a transition, and a settled sculpted Climber still equals a fresh `createPlant`. A
Sculpt whose point does not exist on the current routing (the Strand is shorter or gone on this Host, or the part a
`move` would turn clings anywhere) is a **Dormant Sculpt**: it stays in the Definition, does nothing, and acts again
once the Strand reaches that point. `skeleton.dormant` lists the indices (into `climber.sculpts`) of the Dormant
Sculpts of the current Seed; being Dormant is never saved. To keep a window free on every Seed, give the Host a
Clear Zone instead.

```ts
import { createPlant, type ClimberDefinitionInput, type ClimberSkeleton, type Host } from '@casmo/tree.js';

declare const host: Host;

const ivy: ClimberDefinitionInput = {
  schemaVersion: 4,
  habit: 'climber',
  climber: {
    sculpts: [
      { seed: 3, strand: '0', distance: 1.5, action: 'cut' },
      { seed: 3, strand: '2.8', distance: 0, action: 'leaves', coverage: 0.3 },
      { seed: 3, strand: '1', distance: 2.4, action: 'move', rotation: [0, 0.4, 0], scale: 0.8 },
    ],
  },
};
const plant = createPlant(ivy, { seed: 3, host });
const { dormant } = plant.data.skeleton as ClimberSkeleton;
console.log(`${dormant.length} Sculpts not reached on this Host`);
```

### Twiners

Chinese Wisteria (`chineseWisteria`) and *Clematis montana* (`clematisMontana`) are **Twiners** (`climbs: 'twine'`):
they climb by winding round thin **Supports**, never by clinging to a surface. Nothing in your scene needs tagging:
where a Strand touches the Host it measures it (a ray across for the thickness, rays along for the axis), and
anything thinner than the Species' **Max Support** is a Support: slats, wires, posts, poles, pipes, a Tree's branches.

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { chineseWisteria } from '@casmo/tree.js/species';
import { CylinderGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';

const post = new Mesh(new CylinderGeometry(0.05, 0.05, 2.5), new MeshStandardNodeMaterial()); // 10 cm: a Support
post.position.set(0, 1.25, -0.2);
const wisteria = createPlant((await loadStyle('realistic')).apply(chineseWisteria), { seed: 3, host: { objects: [post] } });
scene.add(post, wisteria);
```

- A Twiner roots in the ground at its own position. A free tip searches within its Reach for the nearest Support
  above it and grows to it.
- A **stem** Twiner (wisteria) winds its shoot round the Support as a helix, by its **Twining Hand** (`'anticlockwise'`
  seen from above for *W. sinensis*) and **Pitch** (metres per turn). A **leaf-stalk** Twiner (clematis) runs along the
  Support and hooks it with curled leaf stalks (`skeleton.hooks`).
- On a level Support (a wire, a beam) a Leader follows it for a while, then lets go to look for one higher up. Past
  the top of a Support, shoots flop over as Curtains. Side Strands hang as Curtains by Hang, or twine a Support of their own.
- With **no Support in Reach** it leans up a short free length, flops over and sprawls on the ground, still searching.
  It never climbs a bare wall and is never tied in: give it a trellis, wires or a post.

`climber.twining` holds `type` (`'stem'` or `'leafStalk'`), `hand` (`'anticlockwise'` or `'clockwise'`), `pitch`
(metres) and `maxSupport` (a diameter, metres: about 0.2 for wisteria, 0.03 for clematis); a Twiner without it gets
`DEFAULT_TWINING`, and any other Climber with it is refused. A Target Height scales the Pitch but not the Max
Support (the Host keeps its size).

### Scramblers

A Climber whose Species `climbs: 'scramble'` is a **Scrambler**, like the climbing rose 'New Dawn'
(`climbingRose`). It neither clings nor twines. Its stiff canes stand up from the ground at the Plant's own
position (the Rooting Point), fanned toward the nearest Host surface, and lean on the Host where they touch it,
sliding up it but never sticking: past the top edge a cane springs over and arches down the far side (as a
Curtain, by Hang). Attachment Points are its tie-in points: a cane that reaches one holds fast there and stands
up again from it, so a rose on a tall wall needs them to climb it. With no Host its canes arch over and sprawl on
the ground. Parts leaning on the Host ride it in the Wind; standing and arching canes sway. In Climber Mode
`climb` a cane stops at the top edge instead of arching over. 'New Dawn' has shell-pink `cup` Flowers in a heavy
June flush and again through summer, red round hips and `compound` leaves.

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { climbingRose } from '@casmo/tree.js/species';
import type { Object3D } from 'three/webgpu';

declare const fence: Object3D;
const points = [1, 1.8, 2.5].map((y, i) => ({ name: `tie${i}`, position: [0, y, -0.3] as [number, number, number] }));
const rose = createPlant((await loadStyle('realistic')).apply(climbingRose), { seed: 2, host: { objects: [fence], points } });
```

### Riding a Tree

A Climber whose Host has a tree.js Tree **Rides** it (ADR 0025; the first Tree among `host.objects`, other Trees
are climbed as plain wood). It is routed once, on the full-grown Tree's wood: bark and branches, never leaves,
Fruit or Flowers. Every clinging vertex copies the Tree's Wind and Growth attributes where it clings (Curtains
copy where they last clung), so on the GPU, with no CPU work per frame:

- **Wind**: the ivy sways exactly with its branch, with the Tree's Wind Response, phase and Wind. Curtains add a
  looser sway of their own.
- **Growth**: it thins, sprouts and shrinks with its branch. Its own `growth` is capped by the Tree's
  (`plant.effectiveGrowth`), and changing the Tree's Growth never re-routes it.
- **Season**: it follows the Tree's Season unless you override it (the `season` option, or setting
  `plant.season`; `plant.followHostSeason = true` follows the Tree again). How it looks across Season comes from
  its own Season Profile, so evergreen ivy stays green on a bare winter Tree.

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { commonIvy, oak } from '@casmo/tree.js/species';

const style = await loadStyle('realistic');
const tree = createPlant(style.apply(oak), { seed: 3 });
tree.position.set(0, 0, -0.5); // place the Tree first; the ivy roots at its own origin
const ivy = createPlant(style.apply(commonIvy), { seed: 7, host: { objects: [tree] } });
scene.add(tree, ivy);
tree.growth = 0.4; // the ivy shrinks with it, no Re-route
console.log(ivy.hostTree === tree, ivy.effectiveGrowth); // true 0.4
tree.regrow({ seed: 4 }); // a regrown Tree: the ivy replays over its new wood by itself
```

`plant.regrow({ seed, definition })` regrows a Tree or Shrub in place with another Seed and/or Definition of the
same Habit: the same object (place, Growth, Season, Wind, Shader Hooks) gets the geometry and materials a fresh
`createPlant` would give. Every Climber riding it sees the new wood through `plant.version` and replays over it,
with no `hostChanged` call.

## Tree Definitions and Seeds

![Five birches grown from the same Tree Definition with Seeds 1 to 5](images/seeds.png)

*The birch Definition below with Seeds 1 to 5.*

A Plant Definition is plain JSON (what the Tree Editor exports, at `schemaVersion: 4`): a required `habit`, the
look every Habit shares (leaves, Fruit, materials, the Season Profile, the Wind response, Seed variation ranges)
and exactly one **Habit Block** named after the Habit with its shape and Sculpts. A Tree Definition has
`habit: 'tree'` and a `tree: { trunk, branches, roots, sculpts }` block; a missing, extra or mismatched Habit
Block is refused with a `DefinitionError`. Every field is documented in
[`src/definition/types.ts`](../src/definition/types.ts); missing fields get defaults, so a Definition can be
small. The Seed picks one individual tree within the Definition's ranges: the same Definition and Seed
always give exactly the same tree.

```ts
import { createPlant, fetchDefinition, parseDefinition, DefinitionError, type PlantDefinitionInput } from '@casmo/tree.js';

const birch: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'tree',
  tree: {
    trunk: { length: 6, radius: 0.15 },
    branches: [
      { count: 6, angle: 45 },
      { count: 4, length: 0.5 },
    ],
  },
  leaves: { count: 6, shape: 'card', size: 0.3 },
  materials: { bark: { color: '#d8d2c4' } },
};
const trees = [1, 2, 3].map((seed) => createPlant(birch, { seed })); // three different birches

const fromEditor = await fetchDefinition('/trees/my-oak.json'); // a Tree Editor export
const tree = createPlant(fromEditor, { seed: 7 });

try {
  parseDefinition('{"schemaVersion": 4, "habit": "tree", "tree": {"trunk": {"length": -1}}}');
} catch (error) {
  if (error instanceof DefinitionError) console.warn(error.field, error.message); // 'tree.trunk.length'
}
```

Each branch level can carry a **Crown Shape**: optional `lengthProfile` and `angleProfile` keyframe
curves over where a branch sits on its parent (0 = base .. 1 = tip) that multiply the level's `length`
and `angle` (linear between keyframes, flat = 1 when absent). A cone is
`lengthProfile: [{ t: 0.2, value: 1 }, { t: 1, value: 0.1 }]` on the first level; a ball, column, vase
or flat top are other curves.

A Tree can also have a **Crown Outline**: one shape that the whole crown grows out to, for a silhouette you can count on.
Every branch grows longer or shorter so that the last twigs, and the leaves on them, end on it:

```ts
import { createPlant, extendDefinition } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
import stylized from '@casmo/tree.js/styles/stylized';

const dome = createPlant(
  extendDefinition(stylized.apply(oak), {
    tree: {
      crownOutline: {
        height: 8, // metres, from the ground to the top
        radius: 5, // metres, at the widest
        profile: [{ t: 0.2, value: 0 }, { t: 0.35, value: 1 }, { t: 0.75, value: 0.7 }, { t: 1, value: 0 }], // width by height
        strength: 1, // 0 = every branch keeps its own length
      },
    },
  }),
);
```

A branch level's **Tip Branches** (`tipBranches`, integer 0..4) are how many of its branches grow from the
very tip of each parent (a Stem for the first level, a branch of the level above for the others), so the
parent ends in a branch instead of a flat, cut-off stump:

| `tipBranches` | The parent's tip |
| --- | --- |
| 0 | ends in a stump |
| 1 | carries on: one Tip Branch along the parent's tip direction (`angleVariation` lets it wander a little) |
| 2..4 | forks: the Tip Branches lean out by half the level's `angle` (times `angleProfile` at 1), spread evenly round the parent and turned by the Seed |

Absent, it is 1 on every branch level, so every Stem and every branch with a level below it is carried on
and only the outermost twigs keep their end (`tipBranchesOf(level)` gives that value; `MAX_TIP_BRANCHES` is
4). `count` still means the side branches: Tip Branches come on top of it and take the paths after them
(`<parent>.<count>`, ...), so turning them on or off never moves a side branch, its leaves, Fruit or
Sculpts. A Tip Branch starts a little inside its parent, the parent's tip radius back along its centre line
(never further back than its last section), as thick as the parent there, so the joint shows no gap and the
parent's end cap is hidden; it is otherwise an ordinary branch of its level: its length is the parent's
length × `length` × `lengthProfile` at 1, and it takes the level's taper, Bend, Gravity, Twist, sections and
sides, grows its own children from the next level (or leaves and Fruit on the outermost level), sways with
its parent in the Wind and starts to grow as soon as its parent is fully grown. Every Stem of a multi-Stem
tree gets its own. The Tree Editor has a Tip Branches slider in each branch level's panel.

> **Changed in this release:** branches on the third and fourth levels now end in a Tip Branch too, like
> Stems and first- and second-level branches, also in existing Species, Style starters and saved or exported
> Tree Definitions, which have no `tipBranches` yet and so take the new default
> ([ADR 0021](adr/0021-tip-branches-on-every-branch-level.md), after [ADR 0019](adr/0019-tip-branches-on-by-default.md)).
> Every Tip Branch now also starts a little inside its parent, so no gap or cap edge shows at the joint.
> Existing branches stay where they were; the trees only gain branches (and get a little taller). To keep
> the old stump, set `tipBranches: 0` on the level, e.g. on `tree.branches[0]` for the trunk.

The trunk and every branch level can also **Twist**: its Stems or branches make smooth twists and turns
along their length (unlike bark that spirals round a branch, a Twist moves where the branch goes). All the
Twist fields are optional; absent, a tree does not Twist (the [Fantasy Styles](#fantasy-styles) write their own):

| Field | Values | Absent | On |
| --- | --- | --- | --- |
| `twist` | 0..1, how far it Twists | 0: no Twist | trunk, branch levels |
| `twists` | integer 1..8, its Twists (how many times) | 2 | trunk, branch levels |
| `twistStyle` | `'snake'` or `'corkscrew'` (the **Twist Style**) | `'snake'` | trunk, branch levels |
| `spin` | `'clockwise'`, `'counterclockwise'` or `'random'` | `'random'` | trunk, branch levels; Corkscrew only |
| `twistCurve` | 0..1 | 0 | trunk, branch levels; Corkscrew only |
| `followTwist` | `true` or `false` | `false` (off) | branch levels only; Corkscrew only |

![Four bare trees with one Seed: no Twist, Snake, Corkscrew and Corkscrew with Twist Curve 0.6](images/twist-styles.png)

*From left to right: no Twist, a Snake, a Corkscrew and a Corkscrew with Twist Curve 0.6 (all `twist: 1`,
`twists: 2`, Spin clockwise; same Seed).*

A **Snake** (the default Twist Style) swings each branch out to one side and back onto its course, about
`twist` × 45° at each turn, `twists` times over its length (1 = an arc, 2 = an S); each turn goes roughly the
opposite way of the last, so the branch ends heading where it would have without Twist. The Seed picks each
turn's direction, so siblings Twist differently. On the trunk this gives winding trunks like an olive or
juniper: each Stem snakes in its own Seed-picked way, its base stays put and starts upright.

A **Corkscrew** spirals each branch around its own course like a helix: it leans `twist` × 45° off its course
while the side it leans to goes round one full turn per Twist, easing in from its start direction. Its bark
and tube facets roll with it (one full roll per Twist, the same way round), and so do the side branches,
leaves and Fruit on it, so it looks wrung as a whole; a Snake keeps its bark unrolled. **Spin** is which way
round a Corkscrew turns, seen from the branch's base: `'clockwise'`, `'counterclockwise'`, or `'random'`
(absent), where the Seed picks per branch or Stem.

A Corkscrew's **Twist Curve** (`twistCurve`) also bends its course while it spirals, eased in and out, by up
to `twistCurve` × 180° to a side the Seed picks per branch or Stem, so it ends up heading in a clearly turned
direction: 0 (absent) is a plain Corkscrew, 1 curls the branch back on itself. A Corkscrew trunk spirals each
Stem around its upright course (the base stays put and starts upright), each Stem with its own Seed-picked
Spin and Twist Curve side. Spin and Twist Curve do nothing on a Snake.

![A Corkscrew trunk with Corkscrew branches: Follow Twist off (left), on (right)](images/follow-twist.png)

*A Corkscrew trunk (Twist Curve 0.4) with Corkscrew branches of Random Spin (Twist Curve 0.6): Follow Twist
off (left), each branch spirals and curves its own way; on (right), the branches swirl on with the trunk.*

**Follow Twist** (`followTwist: true`, branch levels only, absent = off) makes a level's Corkscrew branches on a
Corkscrew parent (the trunk, for the first level) swirl on with it, so the tree swirls as one: they take the
parent's Spin (ignoring their own `spin`), start their spiral where the parent's spiral is at the point they
attach, and bend their Twist Curve the same way as the parent. Their own `twist`, `twists` and `twistCurve`
still set how much. With a Snake parent or child, or Twist 0 on either, it does nothing.

`tree.trunk.gravity`, the Stem lean, Gravity and Bend still apply on top of a Twist. A Twist adds Sections so its
turns show on low-poly trees too: max(`sections`, 3 × `twists`) for a Snake, max(`sections`, 6 × `twists`) for a
Corkscrew; Twist Curve adds none ([ADR 0015](adr/0015-twist-adds-sections.md),
[ADR 0016](adr/0016-corkscrew-rolls-bark-and-attachments.md)). Changing a Twist never moves branches,
leaves or Sculpts to other branches. The Tree Editor has every Twist field in the trunk and branch level
groups (Twist style, Twist, Twists, Spin, Twist curve, Follow twist).

![An extreme stylized Corkscrew tree: a wrung trunk arching over, with swirling branches](images/corkscrew-extreme.png)

*Taken to the extreme: the stylized broadleaf with a Corkscrew trunk with Twist Curve 0.6 and following
Corkscrew branches (the Definition below, Seed 3).*

```ts
import { createPlant, extendDefinition } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';

const [first, second] = stylized.broadleaf.tree.branches;
const follow = { bend: 0, twists: 2, twistStyle: 'corkscrew', twistCurve: 0.3, followTwist: true } as const;
const wrung = extendDefinition(stylized.broadleaf, {
  tree: {
    trunk: { length: 4.5, bend: 0, twist: 0.8, twists: 2, twistStyle: 'corkscrew', spin: 'clockwise', twistCurve: 0.6 },
    branches: [
      { ...first, ...follow, length: 0.7, twist: 0.9 },
      { ...second, ...follow, twist: 0.8 },
    ],
  },
  leaves: { count: 1, size: 0.6 },
});
const tree = createPlant(wrung, { seed: 3 });
```

A **Sweep** gives the trunk or a branch level long, smooth curves, as on a bonsai. It is part of a tree's shape: Low-poly,
Stylized and Painterly, which draw a Species without its own Twist, draw its Sweep too
([ADR 0045](adr/0045-a-sweep-is-drawn-in-every-style.md)). Both fields are optional; absent, nothing changes:

| Field | Values | Absent | On |
| --- | --- | --- | --- |
| `sweep` | 0..1, how far it leans out at the widest point of a curve (1 = 70°) | 0: no Sweep | trunk, branch levels |
| `sweeps` | integer 1..4, its Sweeps (how many curves) | 1 | trunk, branch levels |

One Sweep is one long curve out to a side and about halfway back; with 2 or more, each curve goes to about the other side
before that last way back, so the branch winds like a snake. The Seed picks the sides: any side for a Stem, sideways and
a little up for a branch, so its foliage stays level. Bend, Gravity, the Stem lean and a Twist still apply on top. A Sweep adds Sections so its curves are smooth: at
least 8 on a Stem and 5 on a branch, and 4 more for every further Sweep. On a Shrub the branch levels can Sweep; its Stems
have their Fan and Arch instead. A Climber has no Sweep. The Tree Editor has Sweep and Sweeps in the trunk and
branch level groups.

```ts
import { createPlant, type PlantDefinitionInput } from '@casmo/tree.js';

const bonsai: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'tree',
  tree: {
    trunk: { length: 4, radius: 0.3, taper: 0.35, bend: 0, sweep: 1 }, // one long curve
    branches: [{ count: 3, start: 0.8, angle: 75, length: 0.8, bend: 0, sweep: 1, sweeps: 3 }], // limbs that snake
  },
};
const tree = createPlant(bonsai, { seed: 42 });
```

A tree can grow several **Stems** from the ground: `tree: { trunk: { stems: 3, spread: 20 } }` stands three full
trunks (each with the whole branch structure) in a small ring, leaning out about 20° from vertical (the
Seed varies each lean). `tree.trunk.gravity` (−1..1) bends only the leader, the top third of each Stem: −1 makes
it nod like a hemlock's. Absent, a tree has one upright Stem without gravity.

A **Root Flare** widens each Stem towards the ground: `tree.trunk.flare` (0..1) eases the bottom ~12% of the
Stem's length out to (1 + 0.8 × `flare`) × the trunk radius at the base, so the trunk grows into the soil
instead of standing on it like a post. It is geometry only: branches, leaves, Fruit, Growth, Wind and Sculpts
stay exactly where they were. The optional `flareSections` (integer ≥ 1) is how many extra rings the flare
gets, set by `Style.apply` (2 in low-poly, 3 in the others; absent = 3). Absent `flare` means none. Every
trunk's base ring sits a tenth of its radius below the ground (also without flare), so no seam shows on
uneven terrain:

```ts
import { createPlant, extendDefinition, type PlantDefinitionInput } from '@casmo/tree.js';

const oak: PlantDefinitionInput = { schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 5, radius: 0.35, flare: 0.8 } } };
const flared = createPlant(oak, { seed: 3 });
const slender = extendDefinition(oak, { tree: { trunk: { flare: 0.15 } } }); // a hint of a flare, same crown
```

**Roots** are an optional `tree.roots` block: a few Roots grow from the Root Flare of every Stem, run outward
and down, taper to a point and vanish below the ground. `count` is Roots per Stem (0..12), `length` a
fraction of the Stem's length (`lengthVariation` is the Seed's ± range), `radius` a fraction of the trunk's
base radius, `angle` how steeply they dive (degrees below horizontal, 0..60) and `bend` how much they wander
sideways. A partial block is filled from `DEFAULT_ROOTS` (5 Roots, length 0.25, radius 0.35, angle 12°);
absent means none. A single Stem's Roots spread all round it; with several Stems each Stem's Roots cover
only the half-circle facing away from the others. Roots follow the Sculpts of their Stem: a Cut Stem has
none, a turned Stem keeps them on the ground at its base, a scaled one scales them with its length, and
another Stem's Roots never change. The optional `sides` and `sections` are their polygon detail, set by `Style.apply`
(realistic 8 / 6, stylized 6 / 4, low-poly 3 / 2). Roots are part of the wood mesh, grow with the trunk from
Growth 0, never sway in the Wind and cannot be Sculpted; adding or removing them leaves the branches,
leaves and Fruit exactly as they were. The tree data lists them in `skeleton.roots` (`SkeletonRoot` entries
with paths `0/r0`, `0/r1`, ... and their Stem as `parent`) with their Growth windows in `growth.roots`:

```ts
import { createPlant, DEFAULT_ROOTS, type SkeletonRoot } from '@casmo/tree.js';

const rooted = createPlant({ schemaVersion: 4, habit: 'tree', tree: { trunk: { flare: 0.6 }, roots: { count: 7, angle: 10 } } }, { seed: 3 });
const roots: SkeletonRoot[] = rooted.data.skeleton.roots; // 7 Roots: '0/r0' .. '0/r6', parent '0'
const tips = roots.map((root) => root.points.at(-1)!.position); // all below the ground (y < 0)
const windows = rooted.data.growth.roots; // { start: 0, end: 0 }: there from Growth 0, like the trunk
const defaults = DEFAULT_ROOTS; // { count: 5, length: 0.25, lengthVariation: 0.3, radius: 0.35, angle: 12, bend: 0.3 }
```

A **Ground Tint** darkens the bark or turns it mossy near the soil: the optional
`materials.bark.groundTint = { color, height, strength }`. At and below the ground the bark colour blends
towards `color` by `strength` (0..1); the blend fades smoothly to nothing `height` metres (> 0) up the Stem.
It works in every shading model (standard, flat, toon), is measured on the grown tree (a sapling's tint
reaches as high, in metres, as a grown tree's) and is baked into the wood's vertex colours of a Baked Tree.
A partial block is filled from `DEFAULT_GROUND_TINT` (height 0.5 m); absent means none, and no Species sets
one. Climbers draw without it (a Climber's height above its Rooting Point says nothing about the ground);
Shrubs keep it. It is not part of a Style's look, so `Style.apply` on a Definition keeps it:

```ts
import { createPlant, DEFAULT_GROUND_TINT, extendDefinition } from '@casmo/tree.js';
import realistic from '@casmo/tree.js/styles/realistic';
import { oak } from '@casmo/tree.js/species';

const mossy = extendDefinition(realistic.apply(oak), {
  materials: { bark: { groundTint: { color: '#4d6a26', height: 0.8, strength: 0.7 } } },
});
const tree = createPlant(mossy, { seed: 3 });
const wet = extendDefinition(mossy, { materials: { bark: { groundTint: { color: '#1e1610' } } } }); // dark wet bark
const defaults = DEFAULT_GROUND_TINT; // { color: '#3f4a2a', height: 0.5, strength: 0.6 }
```

The **Crown Volume** is one smooth ellipsoid around all leaves of the fully grown tree (every Stem's
together), fitted as tightly as an axis-aligned ellipsoid can be. The Generator always computes it,
deterministically per Definition and Seed, and keeps it next to the geometry as `data.crown = { center, radii }`
(tree space, metres), so the meshes and `hashPlantData` are unchanged. Use it in your own shaders or
gameplay: `crownDistance` is 0 at its centre, 1 on its shell and more outside, and `crownNormal` is the
ellipsoid's outward normal through a point. A tree without leaves gets a Volume around its branches.

```ts
import { createPlant, crownDistance, crownNormal, type CrownVolume } from '@casmo/tree.js';

const tree = createPlant({ schemaVersion: 4, habit: 'tree', tree: {} }, { seed: 3 });
const crown: CrownVolume = tree.data.crown; // { center: [x, y, z], radii: [rx, ry, rz] }
const inside = crownDistance(crown, [0, 4, 0]) <= 1; // is this point within the crown?
const outward = crownNormal(crown, [0, 4, 0]); // unit normal of the ellipsoid through the point
```

**Fruit** is an optional `fruit` block: `type` (`'round'`, `'pear'`, `'nut'`, `'cone'`, `'berry'`, `'pod'`
or `'seedhead'`), `count` per outermost twig, `size`, `sizeVariation` and `hang` (0 = sits on the twig .. 1 = hangs
straight down). A fractional `count` is a chance per twig: `0.3` puts one Fruit on about 30% of the
twigs, `1.5` one on every twig and a second on about half (the Seed picks which). The optional `sides`
(3..16) is its polygon detail, set by `Style.apply`: low-poly draws a few flat facets (5 or fewer sides
also coarsen the profile), stylized and realistic smoother shapes; absent = each Fruit Type's own detail.
A `pod` (wisteria) is a long, flat, curved bean pod, bumpy where the seeds sit (`size` is its length, e.g.
`0.13` with `hang: 1` and `count: 2`). A `seedhead` (clematis) is a small core with 16 curling tails, sitting
at its twig's end (e.g. `size: 0.05`, `hang: 0`, `count: 1`); low-poly draws it as a lumpy ball. Both are
solid geometry, and like every Fruit they ripen and stay or drop by the Season's `fruit`/`fruitColor` tracks.
Fruit is drawn in its own mesh in the Definition's shading, only on a fully grown tree, and sways with its twig:

```ts
import { createPlant } from '@casmo/tree.js';

const apple = createPlant({
  schemaVersion: 4,
  habit: 'tree',
  tree: {},
  fruit: { type: 'round', count: 2, size: 0.1, hang: 0.8 },
  season: {
    fruit: [{ t: 0.1, value: 0 }, { t: 0.35, value: 1 }, { t: 0.6, value: 1 }, { t: 0.7, value: 0 }],
    fruitColor: [{ t: 0.25, value: '#7cb342' }, { t: 0.5, value: '#c62828' }],
  },
});
```

**Flowers** are an optional `flowers` block, a fourth part next to wood, leaves and Fruit (ADR 0026):
`type` is the Flower Type, which sets the pose (`'blossom'`, `'cup'` and `'umbel'` face out or up, `'raceme'`
hangs and swings like a pendulum in the Wind, `'spike'` and `'head'` stand), `count` per outermost twig (a
fraction is a chance, as for Fruit), `size` (the diameter; a raceme's or spike's length) and `sizeVariation`.
Flowers only appear from **Flowering Growth** (`floweringGrowth`, default 0.6, `DEFAULT_FLOWERING_GROWTH`) and
never before their twig is fully grown. Season comes from the `season.flowers` (amount: each Flower opens while
the amount is above its own rank and drops when it falls below it; 1 all year when absent) and
`season.flowerColor` tracks. A track may run across the year's end (give it keyframes at both ends), and repeat
bloom is simply several peaks. The optional **Flower Palettes** (`palettes`, each a `flowerColor` track) let one
Definition bloom in several colours: the Seed picks one per Plant (`pickFlowerPalette`), as for Leaf Palettes.
Switch Flowers off with `tree.flowers.visible = false`:

```ts
import { createPlant } from '@casmo/tree.js';

const cherry = createPlant({
  schemaVersion: 4,
  habit: 'tree',
  tree: {},
  flowers: { type: 'blossom', count: 3, size: 0.04 },
  season: {
    // Opens in the last days of winter, full in early spring, dropped by mid-spring.
    flowers: [{ t: 0, value: 0.8 }, { t: 0.06, value: 1 }, { t: 0.15, value: 0 }, { t: 0.95, value: 0 }, { t: 1, value: 0.8 }],
    flowerColor: [{ t: 0, value: '#f7c9d6' }],
  },
});
cherry.flowers.visible = false; // the Flowers toggle
```

Older Definitions (`schemaVersion` 1 to 3) are migrated step by step when parsed, so the tree stays identical:
a v2 `form: 'conifer'` becomes the equivalent cone `lengthProfile`, and v3 → v4 sets `habit: 'tree'`, moves
`trunk`, `branches`, `roots` and `sculpts` into the `tree` Habit Block and renames the Sculpt action `delete`
to `cut`. The change is one-way: there is no v3 export (see [Migrating to 1.0](migrating-to-1.0.md)). `extendDefinition(base, patch)`
deep-merges a patch (arrays replace) and validates the result. Sculpts (hand edits made in the Tree Editor)
belong to one Seed: they only change the tree of that Seed.

## Growth and Season

![A tree grows from a sapling, then goes through a year: blossom, summer, autumn colours, bare in winter](images/growth-season.gif)

**Growth** goes from 0 (sapling) to 1 (fully grown); branches sprout after their parent. **Season** goes from 0 (first day of spring) to 1 (last day of winter) and sets leaf colour, leaf
coverage, Flowers and Fruit from the Definition's Season Profile (values outside 0..1 wrap around the year).
Both only write a uniform, so they are cheap to animate every frame:

```ts
import { createPlant, SEASON_PROFILES } from '@casmo/tree.js';

const tree = createPlant({ schemaVersion: 4, habit: 'tree', tree: {}, season: SEASON_PROFILES.deciduous }, { seed: 5, growth: 0, season: 0 });
scene.add(tree);

renderer.setAnimationLoop((time) => {
  tree.growth = Math.min(1, time / 10_000); // grows in 10 s
  tree.season = time / 60_000; // a year per minute
  renderer.render(scene, camera);
});
```

Each tree's Seed shifts its timing a little (`variation.growth`, `variation.season`), so trees of one
Definition don't change in lockstep. `SEASON_PROFILES.deciduous` and `.evergreen` are ready-made Season
Profiles; write your own as keyframes in the Definition's `season` (`leafColor`, `leafCoverage`,
for [Flowers](#tree-definitions-and-seeds) `flowers` and `flowerColor`, and for Fruit `fruit` (amount: each Fruit shows above its own rank and swells
with the amount; 1 all year when absent) and `fruitColor` (ripening)), and optionally
[Leaf Palettes](#leaf-palettes) for per-tree leaf colours.

Leaves begin at the Definition's **Leaf Start** (`leaves.growthStart`, 0..1, default 0.1,
`DEFAULT_LEAF_GROWTH_START`): the Growth at which the tree's first leaves may begin to unfold. Leaves
don't wait for their twig to finish: each leaf rides on its outermost twig while that twig is still
sprouting, so it stays attached and never floats, and a leaf on a small, fresh twig is small too. From
Leaf Start each leaf fills out along an ease-out curve (quick at first, slowing down towards full size),
a little staggered per leaf by its Seed and its place on the twig, until every leaf is full size at
Growth 1. So a tree at Growth 0.5 already looks leafy. Set it later for a longer bare phase (1 = the
leaves appear only at Growth 1):

```ts
import { createPlant } from '@casmo/tree.js';

const tree = createPlant({ schemaVersion: 4, habit: 'tree', tree: {}, leaves: { growthStart: 0.4 } }, { seed: 5, growth: 0.5 });
```

Flowers appear from their Flowering Growth (about 0.6) and Fruit from about Growth 0.7 (a little later
per Flower or Fruit by its Seed), never before their twig is fully grown. At Growth 1 a tree looks exactly the same whatever its Leaf Start.

### Leaf Palettes

The optional `season.leafPalettes` gives one Definition several sets of leaf colours: each Leaf Palette is
a full `leafColor` track across Season plus an `accent` colour (for the bark; the `whimsical` candy stripe
uses it, other shadings ignore it). The Seed picks one per tree (from its own random stream, so nothing else
about the tree changes), and the palette's colours replace `leafColor`; coverage, Flower and Fruit timing
stay. So a Forest of one Definition comes in several colours, one per Variant. Absent = every tree draws
`leafColor`, as before.

```ts
import { createForest, SEASON_PROFILES, type ForestPlacement } from '@casmo/tree.js';

declare const placements: ForestPlacement[];

const maples = createForest(
  {
    schemaVersion: 4,
    habit: 'tree',
    tree: {},
    season: {
      ...SEASON_PROFILES.deciduous,
      leafPalettes: [
        { leafColor: [{ t: 0, value: '#8bc34a' }, { t: 0.62, value: '#e65100' }], accent: '#6d4c41' },
        { leafColor: [{ t: 0, value: '#689f38' }, { t: 0.62, value: '#c62828' }], accent: '#4e342e' },
      ],
    },
  },
  placements,
  { variants: 4 },
);
const picked = maples.variants.map((variant) => variant.leafPalette); // as `tree.leafPalette` on a Tree
```

## Wind

![Three trees swaying in a strong wind](images/wind.gif)

Wind has a scene-wide part (direction and strength) and a per-tree part (the Definition's `wind`
response: how much the trunk, branches and leaves move). Every tree sways with the shared `sceneWind`
unless you give it another `Wind`. All of it is uniforms, so changing the wind is free:

```ts
import { createPlant, sceneWind, Wind } from '@casmo/tree.js';

sceneWind.set({ direction: [1, 0, -0.4], strength: 0.6 }); // 0 = calm (default), 1 = strong
const swaying = createPlant({ schemaVersion: 4, habit: 'tree', tree: {}, wind: { trunk: 0.4, branches: 0.8, leaves: 1 } }, { seed: 1 });

// A separate wind, e.g. for a sheltered courtyard:
const breeze = new Wind({ direction: [0, 0, 1], strength: 0.2 });
const sheltered = createPlant({ schemaVersion: 4, habit: 'tree', tree: {} }, { seed: 2, wind: breeze });

swaying.windResponse.set({ leaves: 0.5 }); // change one tree's response live
sceneWind.time = 1.5; // pin the wind clock (seconds), e.g. for screenshots; null = the renderer's clock
scene.add(swaying, sheltered);
```

A swaying tree needs a render loop (`renderer.setAnimationLoop`).

### Wind Burst

A Wind Burst is a short, local push of air from a point on the ground, e.g. where the player places a
building: trees within its radius bend away from it, the front rolls outward at 30 m/s, and the push
springs back once and fades out within 1.2 s of Wind time. It adds to the Wind on trunk, branches and
leaves, scaled by each tree's Wind response, also when the Wind is calm:

```ts
import { createPlant, sceneWind } from '@casmo/tree.js';

const tree = createPlant({ schemaVersion: 4, habit: 'tree', tree: {} }, { seed: 1 });
tree.position.set(3, 0, 0);

sceneWind.burst({ x: 1, z: 0, strength: 1, radius: 6 }); // radius defaults to 8 m per unit of strength
sceneWind.burst({ x: 1, z: 0, strength: -0.5 }); // reduced motion: lean away and settle, no swing
console.log(sceneWind.bursts.length); // the bursts running now
```

A negative strength is the reduced-motion mode, for players who turn motion down: trees within reach
lean away from the point all at once and settle, with no front travelling outward and no swing back; the
size of the value is the strength (and sets the default radius). A weaker positive strength simply
pushes less.

Up to 8 bursts (`MAX_WIND_BURSTS`) run at once per Wind; another one replaces the oldest. A burst starts
at the Wind's current time (its pinned `time`, or the renderer clock), so a pinned clock holds it still.
The Wind-aware velocity channel (TRAA, motion blur) includes burst motion.

Wind Bursts are opt-in at the material level: until a Wind has had its first `burst()`, the trees swaying
with it have no burst nodes at all, and their materials are exactly as without Wind Bursts. The first
burst on a Wind (or binding a tree or Forest to a Wind that has had one) rebuilds the node graphs of
those trees once, on Trees, every Forest Detail Level, Impostors and the velocity channel, so expect one
shader compile then; the geometry is never rebuilt. Call `burst()` once during loading (e.g. with a
small radius far away) to have that compile happen up front. After that a burst only writes uniforms,
and with no burst running the shader loop runs zero times.

Forests take the bursts of their Wind too: every Forest tree bends away from the burst point from its
own position and rotation, at every Detail Level, and Impostors sway with it, so the whole park reacts:

```ts
import { createForest, sceneWind } from '@casmo/tree.js';

const forest = createForest({ schemaVersion: 4, habit: 'tree', tree: {} }, [{ position: [0, 0, 0] }, { position: [20, 0, 0] }], { lod: true });
scene.add(forest);

sceneWind.burst({ x: 2, z: 0, strength: 1, radius: 6 }); // the first tree bends, the second does not
```

Impostors also include their sway, bursts and all, in the Wind-aware velocity channel.

## Forests

![A 400-tree instanced Forest whose trees turn to autumn towards the right](images/forest.png)

*400 trees from 4 Variants, with a per-tree Season (autumn towards the right).*

A Forest draws many trees of one Definition from a few Variants (Seeds), each instanced, so 1,000 trees
cost two draw calls per Variant (one more each with Fruit and Flowers: `variant.fruit` and `variant.flowers`
are instanced meshes too, null without Fruit or Flowers). Every tree still looks its own: its Variant, rotation, Growth delay,
Season shift and wind phase come from a hash of the forest seed and the tree's id (or position), so adding
or removing trees never changes the others.

```ts
import { Raycaster } from 'three/webgpu';
import { createForest, type ForestPlacement } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';

const placements: ForestPlacement[] = [];
for (let i = 0; i < 400; i++) {
  placements.push({ id: i, position: [(i % 20) * 4, 0, Math.floor(i / 20) * 4], rotation: i * 2.4, scale: 0.8 + (i % 5) * 0.1 });
}
const forest = createForest(lowPoly.conifer, placements, { variants: 4, seed: 1, growth: 1, season: 0.3 });
scene.add(forest);

forest.season = 0.65; // every tree, each with its own shift
forest.addPlant({ id: 'new', position: [-4, 0, 0] });
forest.removePlant(17); // by id, key or ForestPlant
const tree = forest.get('new');
if (tree) tree.growth = 0.3; // per-tree Growth and Season

// Which tree did the user click?
const raycaster = new Raycaster(); // set from the pointer: raycaster.setFromCamera(pointer, camera)
const [hit] = raycaster.intersectObject(forest);
if (hit) console.log(forest.plantAt(hit)?.key);
```

`forest.dispose()` frees everything. `forest.ready` resolves once its textures have loaded.

### Building a Forest without a long frame

`createForest` generates every Variant's tree in its constructor: about 25 to 75 ms per Variant for a realistic oak,
so 4 Variants block the main thread for 100 to 300 ms. `createForestAsync` takes the same arguments and resolves with
the same Forest. It first generates the Variants one at a time in a Web Worker, then makes the Forest from them
(about 3 ms per Variant):

```ts
import { createForestAsync, type Forest } from '@casmo/tree.js';
import realistic from '@casmo/tree.js/styles/realistic';
import { oak } from '@casmo/tree.js/species';

const controller = new AbortController(); // abort when the tile scrolls out of view
const forest: Forest = await createForestAsync(realistic.apply(oak), placements, { variants: 4, lod: true, signal: controller.signal });
scene.add(forest);
```

- With `lod`, the Worker also generates each Variant's Light tree, which `createForest` would otherwise generate in
  the first render.
- A Dressed Variant's Climber is routed on the main thread, one Variant per frame.
- Where there are no Workers (Node, tests), or with `worker: false`, the Variants are generated on the main thread,
  one per frame. If the Worker fails to load, the same happens, with one console warning.
- Every path gives the identical Forest.
- Aborting `signal` rejects the promise with its reason, and no Forest is made.
- Invalid input rejects before anything is generated.

The first render of a Forest is long too: it compiles the shaders, and with `lod` every Impostor is baked right after it.
`forest.prepare(renderer, camera)` does that `lod` work beforehand, one Variant per frame, and `compileAsync` compiles in slices:

```ts
await renderer.init();
await forest.prepare(renderer, camera); // Detail Levels and Impostors; also waits for the textures
scene.add(forest);
await renderer.compileAsync(scene, camera); // with a Scene Pipeline: await pipeline.compileAsync()
renderer.setAnimationLoop(() => renderer.render(scene, camera));
```

Don't render the scene while it compiles: a render compiles whatever is still missing at once.

The Worker ships as `dist/assets/variant.worker-<hash>.js` and is found like the Re-route Worker (see
[Climbers](#climbers)). One Worker serves every Forest and ends after 10 s idle.

### Shrub Forests and Dressed Variants

A Forest takes one Definition of Habit Tree or Shrub, never mixed: hedges and beds are **Shrub Forests**
(a hedge under trees is a second Forest), with the same Variants and Detail Levels (the Light level thins
a Shrub's Stems as it thins a trunk). A Climber never forms a Forest of its own (`createForest` refuses
one with a `DefinitionError`): it joins one by **dressing** its Variants (ADR 0032).

```ts
import { createForest, type ForestPlacement } from '@casmo/tree.js';
import { commonIvy, oak, rugosaRose } from '@casmo/tree.js/species';
import realistic from '@casmo/tree.js/styles/realistic';

declare const treeSpots: ForestPlacement[];
declare const hedgeSpots: ForestPlacement[];

// Half the Variants carry ivy: routed once per Variant, instanced with every tree drawn from it.
const woods = createForest(realistic.apply(oak), treeSpots, {
  variants: 4,
  dress: { climber: realistic.apply(commonIvy), share: 0.5 },
  climberGrowth: 0.2,
  lod: true,
});
const hedge = createForest(realistic.apply(rugosaRose), hedgeSpots, { variants: 3, lod: true });
scene.add(woods, hedge);

woods.climberGrowth = 1; // the ivy creeps over the grown woods: one uniform
const dressed = woods.variants.filter((variant) => variant.climber); // variant.climber: its data, meshes, Seed
```

- `dress: { climber, share?, reach?, mode? }` dresses `round(share × variants)` Variants (default share 0.5),
  picked by the forest seed, so the same seed dresses the same Variants. Each Dressed Variant's Climber is
  routed once over that Variant's own tree (or Shrub), from its base, in Variant space, and Rides it
  (ADR 0025): it sways with each tree's Wind phase and follows each tree's Season (its look from its own
  Season Profile). There is no Host Watch or Worker: placing, moving, adding or removing Plants never
  re-routes it, and only a new Forest (another Definition, seed or Climber) routes again. `reach` and `mode`
  are as on `createPlant`.
- **Climber Growth**: a Climber grows at each Plant's Growth times the Forest-wide `forest.climberGrowth`
  (0..1, option `climberGrowth`, default 1), so a sapling carries a little ivy and ivy can creep over a grown
  Forest. Setting it only writes a uniform.
- Dressed Variants use the Forest's Style and hooks: give the Climber the Forest's Style (`style.apply`).
  The Forest's Shader Hooks shade the Climber too, with `habit` 'climber' to tell it apart, its effective
  Growth and its Rooting Point as `plantPosition`. Material Features and the Inner Glow are the tree's only.
- The Climber's instanced meshes (`forest strands <i>`, `forest climber leaves <i>`, and Fruit and Flowers
  when it has them) are among `variant.meshes`: raycasting the ivy finds its tree, and riders share their
  Host's Plant ID.
- With Detail Levels, the **Light** Climber keeps the routing with half the sides, half the leaves (larger)
  and about half the Flowers and Fruit, and leaves out what clings to the branch level the Light tree drops
  (free-hanging parts stay). The **Impostor** bakes the Climber in, its Strands with the wood and its leaves
  with the leaves, and every texel keeps its own plant's Season: evergreen ivy stays green on a bare winter
  tree, a Virginia creeper turns red on its own schedule. A Dressed Variant's Impostor is baked at the
  current Climber Growth (one more atlas, `climber`, says which plant drew each texel); while
  `climberGrowth` animates its far Plants draw Light, and once a frame passes without a change its
  Impostor is rebaked (once per Dressed Variant) and drawn again. The `climber` atlas also makes the ivy's
  texels the Climber's in the Forest's Shader Hooks (each hook runs once more with `habit` 'climber', and
  every texel takes its own plant's result) and in `pickPart` (`habit: 'climber'`), so far ivy picks and
  shades as near ivy does. One limit: the wood layer a dropped leaf gives way to is baked from the wood and
  Strands only, so where a Host leaf that hid ivy has dropped the Impostor shows the Strand or bare wood
  behind it, not the Climber's leaves (near Plants show the ivy).

### Detail Levels

Far trees cover a few pixels but still cost their full mesh. With `lod` a Forest draws each tree at a
**Detail Level** for its distance from the camera: **Full** up close, **Light** (the same Variant
regenerated with fewer faces and larger leaves, every branch in place, and about half its Fruit and Flowers,
a stable pick, drawn coarser) in the middle distance, and an
**Impostor** far away: one camera-facing card per tree, lit by your lights from baked normals, that still
follows Season (leaf colour, leaf drop down to bare branches, Flowers) and sways in the Wind. Impostors bake
no flower geometry: as the Flowers open, the leaf texels take the flower colour by their flower rank (the
share follows the Season's flower amount). Neighbouring
levels cross-fade with an ordered dither, so trees never pop. A compute pass picks the levels on the GPU
every frame and fills indirect draws, so there is no per-tree work on the CPU. A tree that is not fully
grown is never an Impostor.

```ts
import { createForest, type ForestPlacement } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';

declare const placements: ForestPlacement[]; // thousands of trees

// Light from 30 m, Impostor from 90 m (distances are divided by a tree's placement scale),
// cross-fading over 10% of the switch distance. `lod: true` uses 6 and 20 trunk heights.
const forest = createForest(lowPoly.broadleaf, placements, { variants: 4, lod: { light: 30, impostor: 90, fade: 0.1 } });
scene.add(forest);
renderer.render(scene, camera); // the first frame finds the backend and draws every tree in full
await forest.lodReady; // Detail Levels drawn, Impostors baked (far trees draw Light until then)

forest.lod = { impostor: 120 }; // distances, fade and the camera that picks the levels are live: no rebuild
```

- `cull: true` leaves out the trees outside the view on the GPU (ADR 0041): in our bench about half to three quarters
  fewer triangles. It is off by default, because every render of the frame draws the same trees. With
  shadows, give it a margin of about a shadow's length, so a tree just outside the view still casts its shadow into it:
  `lod: { light: 30, impostor: 90, cull: { margin: 25 } }`. Leave it off when a mirror or a second camera looks elsewhere.
  It is live: `forest.lod = { cull: false }`.
- Detail Levels need WebGPU (compute and indirect draws). On WebGPURenderer's WebGL2 fallback a `lod`
  Forest draws every tree in full, exactly as without `lod`, with one console warning. Without `lod` nothing
  changes: no extra meshes, buffers or bake.
- The backend is only known when the Forest is first drawn: three.js hands it the renderer during that
  render, after the frame's draw list is made. So on WebGPU the **first frame draws every tree in full**
  (one full-cost frame), the Detail Levels take over from the next frame, and far trees switch from Light
  to Impostor once the bake is done; on the WebGL2 fallback `lodReady` resolves on that first render, not
  at once. To show neither switch, render once and `await forest.lodReady` before the forest is seen.
- One camera picks every tree's level: the first non-shadow camera that draws the Forest in a frame, or
  `lod.camera`. Shadow passes and other cameras reuse its levels.
- Raycasting, `forest.plantAt`, `addPlant`/`removePlant`, live Material Features and Tree Effects work as
  without `lod`, at every Detail Level.
- **Memory**: the Impostors are baked into atlases of `impostorAtlas.size`² pixels (default 2048, with
  `frames` 12 × 12 directions from the horizon to straight above), in render targets per Variant: the
  tree (colour, normals, Season data, Material Feature inputs when the Definition sets them, and the paint
  of painted Leaf Masses in Painterly) and the wood alone (colour, normals: shown where leaves have
  dropped). A render target holds at most four atlases (WebGPU's default per pass), so a tree with more
  channels (Painterly with Material Features) is baked in two passes, each its own render target. Each
  atlas is RGBA8 with mipmaps, about 21 MiB at 2048, and each render target has a depth buffer of the same
  size (16 MiB). That is about 139 MiB of GPU memory per Variant (five atlases, two targets), 160 MiB with
  Material Features or in Painterly (six atlases, two targets), and 197 MiB for Painterly with Material
  Features (seven atlases, three targets); so 555, 640 or 790 MiB for 4 Variants. An Enchanted Variant also
  bakes its Inner Glow (crown-edge glow and bark veins) into one more atlas per layer, so its Impostors glow
  and pulse like the Full trees. Halving `size` quarters
  it (`impostorAtlas: { size: 1024 }`: about 35 MiB per Variant); fewer `frames` keep the memory and give
  each direction more pixels. `forest.dispose()` frees them.

[`examples/large-forest`](../examples/large-forest/main.ts) draws 10,000 trees under an orbiting camera and
rebuilds the Forest with Detail Levels on or off, measuring both runs side by side. One example run
(not a guarantee; measure on your own hardware):

| 10,000 trees, 4 Variants | Detail Levels off | Detail Levels on (`lod: true`) |
| --- | --- | --- |
| frame time, average / p95 | 2,988 / 6,207 ms | 264 / 441 ms |
| draw calls | 10 | 22 |
| triangles drawn | 12,520,003 | 450,869 |
| trees Full / Light / Impostor | 10,000 / 0 / 0 | 40 / 1,639 / 8,630 |

*Measured with `?orbit=30` (camera pinned), 120 frames at 640 × 480, in headless Chromium (Playwright 1.65)
whose WebGPU runs on SwiftShader, a CPU rasterizer, on an AMD Ryzen 9 7900 that was also running other jobs.
That is why a frame takes seconds; on a GPU the frames are far faster and the ratio differs. The extra draw
calls are the indirect draws of every Variant and level, issued even when a level is empty.*

## Material Features

![The same stylized tree without (left) and with (right) the suggested Material Features: the crown is lit as one rounded shape, glows at its edge against the low sun and is darker inside](images/material-features.png)

*The same tree and lights, without (left) and with (right) the Material Features Stylized sets by default.*

Material Features make a crown read as one soft volume instead of a noise of leaf cards. There are
four, each an optional field in the Definition's `materials` section:

| Field | Range | What it does |
| --- | --- | --- |
| `materials.leaf.crownNormals` | 0..1 | **Crown Normals**: each leaf's normal is blended towards the [Crown Volume](#tree-definitions-and-seeds)'s, so the crown is lit as one rounded shape (0 = each leaf on its own .. 1 = fully). With flat shading the facets stay visible below 1. |
| `materials.leaf.boughShading` | 0..1 | **Bough Shading**: light and shade painted onto the leaves bough by bough (dark underneath and inside, light and warmer on top), so the crown reads as separate masses, near and far. Written into the vertex colours when the Plant is generated: no shader cost, and Impostors and Baked Plants carry it, but it can't be tuned live. No effect on Climbers or on painted Leaf Masses, which paint their own depth. |
| `materials.leaf.translucency` | `{ strength, edge, ambient }`, each 0..1 | **Leaf Translucency**: leaves glow in their own Season colour when you look towards a light through them. `strength` per direct light (shadowed leaves don't glow), `edge` = how much more the thin edge of the crown glows than its inside, `ambient` = the sky shining through, dimmed by occlusion. Leaves only, never bark or Fruit. |
| `materials.occlusion` | `{ strength }`, 0..1 | **Structural Occlusion**: the inside of the crown and the trunk under it get less ambient light. Worked out once from the tree's shape (baked per vertex, the same for every Season), for wood, leaves and Fruit. Changing `strength` doesn't regenerate the tree. |

**Every built-in Style sets its suggested values by default** (since 2.0), on the Species it draws and on its own
`broadleaf` and `conifer`. In the Definition absent still means off, so a saved Plant Definition keeps the look it was
saved with. **They are pass-free**: a feature only changes the tree's own node materials: your renderer, scene, lights and
post-processing are left alone, and there is no extra render pass, only some shader math per pixel. They
work in every Style (flat, standard, toon, painted, whimsical and enchanted shading), with Growth and Wind, and in Forests.

To change or drop them, `withMaterialFeatures(definition, features)` returns a new Definition whose Material Features are exactly `features` (a feature you leave out is off,
`{}` turns them all off) and leaves its input unchanged:

```ts
import { createPlant, withMaterialFeatures } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
import realistic from '@casmo/tree.js/styles/realistic';
import stylized from '@casmo/tree.js/styles/stylized';

const tree = createPlant(stylized.apply(oak), { seed: 3 }); // Stylized's Material Features

// Your own values, e.g. only a little crown shading and occlusion:
const subtle = withMaterialFeatures(realistic.apply(oak), { crownNormals: 0.4, occlusion: { strength: 0.5 } });
const off = withMaterialFeatures(subtle, {}); // none: for your own ambient occlusion, or the last bit of speed
```

The values per Style, also in `SUGGESTED_MATERIAL_FEATURES`. Re-styling a Definition that still has them gives it the new
Style's; features you changed or switched off stay as they are.

| Style | `crownNormals` | `boughShading` | `translucency` | `occlusion` |
| --- | --- | --- | --- | --- |
| `low-poly` | 0.5 | 0.8 | (off: it would soften the flat look) | `{ strength: 0.8 }` |
| `stylized` | 1 | 0.7 | `{ strength: 0.3, edge: 0.8, ambient: 0.2 }` | `{ strength: 0.9 }` |
| `realistic` | 0.6 | 0.8 | `{ strength: 0.45, edge: 0.7, ambient: 0.25 }` | `{ strength: 0.9 }` |
| `painterly` | 0.3 (on top of its own Leaf Mass normals) | (off: painted already) | `{ strength: 0.3, edge: 0.8, ambient: 0.15 }` | `{ strength: 0.35 }` (it paints its own depth) |
| `whimsical` | 1 (each pom-pom lit as one ball) | (off) | (off: the rim light does the edges) | `{ strength: 0.7 }` |
| `enchanted` | 0.4 | (off) | `{ strength: 0.6, edge: 0.8, ambient: 0.2 }` (backlit edges glow on top of the Inner Glow) | `{ strength: 0.8 }` |

The fields are plain numbers, so they are saved in the Definition JSON (the Tree Editor exports them) and
can be set with `extendDefinition` too (`{ materials: { leaf: { crownNormals: 1 } } }`). Validation
rejects values outside 0..1.

**Tuning live.** Every feature but Bough Shading that is on can be retuned on a Tree or Forest without regenerating it: the
values are uniforms, so there is no new geometry and no recompile. Values are clamped to 0..1; setting a
feature that is off throws (switching one on or off needs a new Tree or Forest). A Baked Tree is baked
with the values as tuned.

```ts
import { createPlant } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';

const tree = createPlant(stylized.broadleaf);
tree.crownNormals = 0.8;                         // number | null (null = off)
tree.translucency = { strength: 0.6 };           // any of strength, edge, ambient; the others are kept
tree.occlusionStrength = 0.5;                    // number | null
tree.materialFeatures;                           // { crownNormals?, translucency?, occlusion? } as tuned now
```

**With your SSAO/GTAO.** Structural Occlusion is the materials' built-in ambient occlusion (`aoNode`),
so it darkens ambient and indirect light only (sunlit sides stay sunlit) and three.js multiplies it
with screen-space AO the same way it does for any material. Your SSAO pass needs no changes; trees simply
bring their own occlusion, including the inside of the crown, which screen-space AO can't see:

```ts
import * as THREE from 'three/webgpu';
import { builtinAOContext, mrt, normalView, output, pass, screenUV } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

const prePass = pass(scene, camera);
prePass.setMRT(mrt({ output, normal: normalView }));
const gtao = ao(prePass.getTextureNode('depth'), prePass.getTextureNode('normal'), camera);

const scenePass = pass(scene, camera);
// GTAO and the trees' Structural Occlusion are multiplied together, for ambient light only.
scenePass.contextNode = builtinAOContext(gtao.getTextureNode().sample(screenUV).r);

const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = scenePass;
renderer.setAnimationLoop(() => pipeline.render());
```

Material Features are a different thing from [Tree Effects](#tree-effects): those are post-processing
(the "leaf glow" effect is a screen-space bloom, not Leaf Translucency). See them side by side per Style in
[`examples/material-features`](../examples/material-features/main.ts).

## Tree Shader Hook

A Tree Shader Hook is the one supported way to change how a tree's surface is shaded (snow, rain, drought
colour, a painterly foliage look) without touching its materials. You hand the library a
[TSL](https://threejs.org/docs/#api/en/nodes/TSL) function per plant part (`bark`, `leaves`, `fruit` or `flowers`),
and it applies it inside that part's node materials, which it keeps building and rewiring itself for
Growth, Season and Wind. Don't patch `tree.leaves.material` yourself; set a hook instead.

The hook gets TSL nodes for the fragment it shades and returns a colour (lit as before), or a colour and a
roughness:

| Input | What it is |
| --- | --- |
| `color` | The base colour (linear rgb): after Season, Ground Tint, textures and the Seed's tint, before lighting |
| `roughness` | The part's roughness before the hook |
| `normal` | The world-space normal the fragment is lit with, after Wind and Growth (and Crown Normals, the bark normal map) |
| `surfaceNormal` | As `normal`, without Crown Normals: which way the leaf, puff or bark itself faces. Snow Cover and Wetness read this one |
| `position`, `plantPosition` | The fragment's world position, and where the plant roots (the foot of a Tree's trunk, a Shrub's clump centre, a Climber's Rooting Point, also when it Rides a Tree) |
| `season`, `growth` | The Season and Growth (0..1) the plant is drawn with: a riding Climber's Season is its Host Tree's unless overridden, its Growth capped by the Host's |
| `part`, `shading` | The plant part, and the Style's shading (`'flat'`, `'toon'`, `'standard'`, `'painted'`, `'whimsical'` or `'enchanted'`) |
| `habit` | The plant's Habit: `'tree'`, `'climber'` or `'shrub'`. A plain string, not a node: branch on it in the hook |

A Climber's Strands are `bark` and its leaves `leaves`, as a Tree's, so one scene-wide hook shades both; branch
on `habit` to shade the ivy apart from the trunk it climbs:

```ts
import type { PlantShaderHook } from '@casmo/tree.js';
import { vec3 } from 'three/tsl';

const mossyIvy: PlantShaderHook = ({ color, habit }) => (habit === 'climber' ? color.mul(vec3(0.8, 1.05, 0.8)) : color);
```

```ts
import { createPlant, type PlantShaderHook } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';
import { mix, smoothstep, uniform, vec3 } from 'three/tsl';

const frost = uniform(0.5); // animate the hook with uniforms: no rebuild
const frosty: PlantShaderHook = ({ color, normal, roughness }) => ({
  color: mix(color, vec3(0.9, 0.95, 1), smoothstep(0.3, 0.8, normal.y).mul(frost)),
  roughness: roughness.mul(0.8),
});

const tree = createPlant(stylized.broadleaf, { seed: 3, shaderHooks: { leaves: frosty } });
tree.shaderHooks = { leaves: frosty, bark: frosty }; // set or change at runtime
tree.shaderHooks = {};                               // remove: the tree is drawn exactly as before
```

`tree.shaderHooks` holds the hooks per part of a `Plant`; a part whose hooks didn't change is left alone. A
hook is called once when it is set, to build the node graph, not per frame. Setting, changing or removing it
rebuilds the node graph of that part's material once (a shader recompile) and never the geometry. With no
hook nothing changes: same geometry, attributes and materials as before. It works on WebGPU and on the
WebGL2 fallback.

### On Forests, Detail Levels and Impostors

A `Forest` takes hooks the same way, for every tree in it, near and far:

```ts
import { createForest } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';
import { mix, vec3 } from 'three/tsl';

const forest = createForest(stylized.broadleaf, [{ position: [0, 0, 0] }, { position: [6, 0, 2] }], {
  lod: true,
  shaderHooks: { leaves: ({ color }) => mix(color, vec3(0.9, 0.6, 0.2), 0.5) },
});
forest.shaderHooks = {}; // set, change or remove at runtime, as on a Tree
```

The hook runs at every [Detail Level](#detail-levels): Full and Light trees share the Variant's materials,
and Impostors apply it while they are drawn, to their baked colour, normals and Season data, with
`part` set per texel (bark, leaves, and flowers on the leaf texels its flower rank tints; Impostors have no Fruit). So far trees follow a hook, and its
uniforms, live: changing a hook never rebakes an Impostor. `season`, `growth` and `plantPosition` are each
tree's own.

### Scene-wide default and stacking

`setSceneShaderHooks` sets hooks every Tree and Forest runs, now and when created later, the way
`sceneWind` is shared:

```ts
import { createPlant, setSceneShaderHooks, stackShaderHooks, type PlantShaderHook } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';
import { vec3 } from 'three/tsl';

const dusk: PlantShaderHook = ({ color }) => color.mul(vec3(1, 0.85, 0.7));
const pale: PlantShaderHook = ({ color }) => color.mul(1.2);
setSceneShaderHooks({ bark: dusk, leaves: dusk });

const tree = createPlant(stylized.broadleaf, {
  shaderHooks: {
    leaves: pale, // stacks: dusk, then pale
    bark: null,   // overrides: no hook on this tree's bark, not even the scene-wide one
  },
});
tree.shaderHooks = stackShaderHooks({ leaves: pale }, { leaves: dusk }); // several sets of hooks, joined per part
setSceneShaderHooks({}); // remove the scene-wide default
```

Per part, a Tree's or Forest's hooks work like this:

- **left out** (or `undefined`): only the scene-wide default's hooks run;
- **a hook or a list of hooks**: they stack after the scene-wide default's;
- **`null`**: no hook at all on that part, the scene-wide default is overridden.

Stacked hooks run in a fixed order: first the ready-made hooks the library ships (such as Snow Cover and
Wetness), then the app's own; within each group the scene-wide default's before the Tree's or Forest's,
each list in the order given. Each hook gets the colour and roughness the one before it returned. A hook
that is listed twice runs once.

### The normal after Wind

`normal` is the normal after Wind on every Style. three only moves a flat-shaded (low-poly) facet with the
swayed vertices; on smooth shading the library turns the lit normal by how the Wind turned the surface
(the facet of the unswayed positions to the swayed one, from screen-space derivatives). That costs one
varying and a few instructions, and only in a hook that reads `normal`. On an Impostor the baked normal is
turned with the card's sway the same way.

### Snow Cover

Snow Cover is a ready-made Tree Shader Hook that whitens the surfaces of trees that face up, by a
scene-wide snow amount from 0 (none) to 1 (full cover). The amount is shared the way `sceneWind` is:
`sceneSnow`, or a `Snow` of your own. It lives in its own entry point, `@casmo/tree.js/weather`, which
nothing else in the library imports, so a game without weather never loads it:

```ts
import { setSceneShaderHooks } from '@casmo/tree.js';
import { sceneSnow, snowCoverHooks } from '@casmo/tree.js/weather';

const snow = snowCoverHooks();
setSceneShaderHooks(snow); // every Tree and Forest, near and far (Impostors too); or `tree.shaderHooks = snow`
sceneSnow.amount = 0.8;    // driven by your weather: a uniform, no rebuild

// Settings are live too (uniform writes):
snow.set({
  color: '#f4f8ff',  // sRGB, like any three.js colour
  slope: 60,         // the steepest surface (degrees from level, 0..90) that still holds snow
  softness: 25,      // degrees below `slope` over which the snow thins out to none (0: a hard edge)
  strength: { bark: 1, leaves: 1, fruit: 0.5, flowers: 1 }, // how much snow each part takes (default 1 each)
});
```

It draws to suit the Style: hard flat caps on low-poly, toon bands on stylized, soft lit snow with a slight
sparkle on realistic, brushed snow with a ragged edge on painterly, sugar frosting (a thick cap whose crisp
edge runs down in drips, sparkling with sugar) on whimsical, and faintly glowing frost on enchanted (pale
rime that glitters; frosted leaves and Flowers keep glowing faintly through it, also at night). Snow is read from the `normal` after Wind, so it sways with the branches, lies on bare
winter branches when the leaves are gone, and undersides stay bare. It stacks like any hooks and always runs
before your own. At amount 0, or without the hooks set, trees look exactly as before.
`snowCoverHooks({ snow })` follows another `Snow` than `sceneSnow`. For snow of your own, start from
`snowCoverShading`, the body of the ready-made hook, which only uses the hook's inputs and the settings you
give it.

### Wetness

Wetness is a ready-made Tree Shader Hook for rain: trees get darker and get a sheen (a lower roughness),
most on surfaces that face up, by a scene-wide wetness amount from 0 (dry) to 1 (soaked). The amount is
shared the way `sceneWind` is: `sceneWetness`, or a `Wetness` of your own. It lives in its own entry
point, `@casmo/tree.js/weather`, so a game without weather never loads it:

```ts
import { createPlant, setSceneShaderHooks, stackShaderHooks, type PlantShaderHook } from '@casmo/tree.js';
import stylized from '@casmo/tree.js/styles/stylized';
import { sceneWetness, wetnessHooks } from '@casmo/tree.js/weather';

const wet = wetnessHooks({ darkening: 0.5, sheen: 0.7 });
setSceneShaderHooks(wet); // every Tree and Forest, near and far (Impostors too)
sceneWetness.amount = 0.8; // driven by your weather: a uniform, no rebuild

// Settings are live too (uniform writes):
wet.set({
  color: '#d8e0ea',  // the tint wet surfaces take on
  slope: 140,        // the steepest surface (degrees from level, 0..180: facing down) that still gets wet
  softness: 60,      // degrees below `slope` over which it dries out to none (0: a hard edge)
  strength: { bark: 1, leaves: 0.8, fruit: 0.5, flowers: 0.5 }, // how much each part takes (these are the defaults)
  darkening: 0.4,    // how much darker a soaked surface gets
  sheen: 0.6,        // how much its roughness drops
});

// Stacks with your own hooks: the ready-made ones always run first.
const mine: PlantShaderHook = ({ color }) => color.mul(1.1);
const tree = createPlant(stylized.broadleaf, { shaderHooks: stackShaderHooks({ leaves: mine }, wet) });
```

`slope` and `softness` mean the same as Snow Cover's: the angle of a surface from level (its normal from
straight up), fully wet up to `slope - softness` and dry from `slope` on. Unlike snow, rain also wets
sides and undersides, so Wetness's `slope` goes up to 180 (Snow Cover's to 90).

It draws to suit the Style: smooth on realistic, whole facets on low-poly, toon bands with a light
glint band on top on stylized (toon lighting has no highlights for the sheen to show in), deeper paint with a
brushed sheen on painterly, a candy glaze on whimsical (deeper, more saturated colour with a glossy highlight
on top), and a dark, glossy, starry sheen on enchanted (tiny drops glint like stars and glow at night). At amount 0, or
without the hooks set, trees look exactly as before. `wetnessHooks({ wetness })` follows another `Wetness`
than `sceneWetness`. For a look of your own, write your own hook instead, using this one as a model.

## Tree Effects

![A stylized tree, a rock and a crate without (left) and with (right) the stylized Tree Effects: only the tree gets an outline and colour grading](images/effects.png)

*Without (left) and with (right) the `stylized` suggestion: only the tree changes, the rock and crate don't.*

`@casmo/tree.js/effects` has opt-in post-processing (TSL nodes for three.js `RenderPipeline`) that only
changes the pixels of trees: an **outline**, a **leaf glow** and **colour grading**. Trees look fine
without them. Every tree.js material (wood, leaves, Fruit and Flowers, of Trees and Forests) is found automatically (a per-object tree mask in
an MRT output), so no tree has to be registered. Flowers count as leaves in the mask, so the leaf glow covers them.

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, { effects: 'stylized' }); // the Style's suggested combination
renderer.setAnimationLoop(() => effects.render()); // instead of renderer.render(scene, camera)
effects.set({ outline: { color: '#203018', thickness: 2 }, grade: { saturation: 1.1 } }); // or null = none
```

Each Style has a suggested combination (`SUGGESTED_PLANT_EFFECTS`): `low-poly` has a colour grade, ink
[Inner Lines](#inner-lines) and a dark outline that is also drawn [between overlapping trees](#outline-between-overlapping-trees);
`stylized` has a warm grade, a leaf glow, soft Inner Lines and a soft outline; `realistic` only a gentle
grade and a faint leaf glow (no ink); `painterly` only a gentle warm grade: it is complete in its own
materials, so an outline, Inner Lines or the Highlight are yours to add. `whimsical` has a saturation boost,
soft plum Inner Lines and a plum (not black) cartoon outline; `enchanted` a cool blue-violet grade and a teal
leaf glow over its glowing crowns, and no ink (it would cut the glow).

> **Changed in this release:** the `low-poly` and `stylized` suggestions now include Inner Lines, and
> `low-poly` also `outline.betweenPlants`. Apps that use either suggestion get a changed look (ink lines
> inside the crown, and for low-poly between overlapping trees) and extra channels in the scene pass:
> the `normal` channel for both, and for low-poly also the [Tree ID](#tree-id) channel (a scene pass with
> the Tree ID renders without MSAA). In your own pipeline, request those channels from `plantEffectsPass`
> (see below). Use your own settings, e.g. `{ ...SUGGESTED_PLANT_EFFECTS.stylized, innerLines: undefined }`,
> to keep the old look.

Pass `selection: [tree]` to outline only some trees. In your own pipeline, the effects are nodes that
compose with your other effects:

```ts
import * as THREE from 'three/webgpu';
import { float, screenUV, vec4 } from 'three/tsl';
import { applyPlantEffects, SUGGESTED_PLANT_EFFECTS, plantEffectsPass } from '@casmo/tree.js/effects';

const pipeline = new THREE.RenderPipeline(renderer);
// The low-poly suggestion's Inner Lines need the normal channel, its betweenPlants outline the Tree ID.
const input = plantEffectsPass(scene, camera, null, { normal: true, plantId: true }); // { pass, color, mask, ... }
const trees = applyPlantEffects(input, SUGGESTED_PLANT_EFFECTS['low-poly']); // or plantOutline / leafGlow / plantColorGrade
const vignette = float(1).sub(screenUV.sub(0.5).length().mul(0.9).pow(2)); // your own effect on top
pipeline.outputNode = vec4(trees.rgb.mul(vignette), 1);
renderer.setAnimationLoop(() => pipeline.render());
```

To add the tree mask to a scene pass you already have, merge `plantMaskMRT()` into its MRT and read the
mask with `scenePass.getTextureNode(PLANT_MASK)`.

### Tree ID

To tell trees apart on screen (GPU picking, your own per-tree effects), add the opt-in **Tree ID**
channel: an extra MRT target in which every tree writes its own number. Each Tree has one ID for all
its parts (wood, leaves, Fruit), and each tree of a Forest has its own. A Climber riding a Host Tree writes
its Host's ID (it is drawn, picked and highlighted as part of that Tree), and outlining a selected Host
outlines its riders too; a standalone Climber and a Shrub each have their own ID. To tell the ivy from its
Host, read the part and Habit (below). Nothing else changes: the tree
mask, its format and the `plantEffectsPass` default stay as they are.

```ts
import { mrt, output, pass } from 'three/tsl';
import { readPlantId, PLANT_ID, plantFromId, plantIdMRT, plantIdTexture, plantMaskMRT } from '@casmo/tree.js/effects';

const scenePass = pass(scene, camera);
scenePass.setMRT(mrt({ output }).merge(plantMaskMRT()).merge(plantIdMRT()));
plantIdTexture(scenePass); // makes the target one 32-bit unsigned integer per pixel
const ids = scenePass.getTextureNode(PLANT_ID); // read it with exact texel loads (ids.load(...)), never filtered

renderer.domElement.addEventListener('click', async (event) => {
  const id = await readPlantId(renderer, scenePass, event.offsetX, event.offsetY); // CSS pixels
  const tree = plantFromId(id); // the Tree or ForestPlant, or undefined (0 = no tree)
});
```

- **Encoding:** `r32uint`, 0 = not a tree. A Forest Variant reserves a block of IDs the size of its
  capacity, and its trees write block start + slot, at every Detail Level (Impostors included). The
  tree mask, outline, Inner Lines and Highlight work on far trees too; raycasting and `forest.plantAt`
  keep hitting the full meshes.
- **No MSAA:** an integer target cannot be multisampled, so turning on the Tree ID turns MSAA off on
  that scene pass: `plantIdTexture` sets `samples: 0`, also with an `antialias: true` renderer. This
  applies wherever the ID channel is on: `plantIdTexture`, `plantEffectsPass(..., { plantId: true })`,
  and in `PlantEffects` the `plantId: true` option, `outline.betweenPlants`, `highlight` and the
  `low-poly` suggestion (which uses `betweenPlants`). Add FXAA or SMAA after the pass if you need
  smooth edges there.
- **Limits:** IDs are handed out by one registry for the whole page on first use: the first time a
  tree is drawn with the channel or asked for with `plantIdOf(tree)`, whichever comes first. They are
  never reused: about 4.29 billion per session. The registry keeps no tree alive. The ID ignores the
  outline's `selection`.
- **Frame-relative:** a Forest tree's ID follows its instance slot. Removing a tree (the last tree
  moves into its slot) or a Variant growing past its capacity can change the IDs of other trees. So
  resolve an ID with `plantFromId` in the frame it was read, and ask `plantIdOf(tree)` for a tree's
  current ID; a removed tree resolves to `undefined`.
- `readPlantId` reads the pixel under a point of the canvas from the last render of the pass (it
  handles the target's index, the y flip and the device pixel ratio). It works on WebGPU and on the
  WebGL2 fallback.
- **WebGL2 fallback:** three clears every target there as floats, which is invalid for an integer
  target, so `plantIdTexture` makes the pass clear the ID target itself right before every render (a
  frame with nothing drawn reads 0). three's own clear still logs a GL warning
  (a `GL_INVALID_OPERATION` from `clearBufferfv`) in the console each frame; it is harmless.

#### Picking with `PlantEffects` and the opt-in channels

The ready-made pipeline only renders the channels its settings need. Without them (`effects: null`,
or grade, glow and outline without `betweenPlants`) the scene pass is exactly `{ output, plantMask }` with the 8-bit mask, as
always. Pass `plantId: true` to keep the Tree ID channel on without any effect needing it, then pick
with one call:

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, { effects: 'stylized', plantId: true });
renderer.domElement.addEventListener('pointermove', async (event) => {
  const tree = await effects.pick(event.offsetX, event.offsetY); // Tree, ForestPlant or undefined
});
```

`pick` reads the ID from the last render and resolves it right away (IDs are frame-relative). Without
the Tree ID channel it throws an error that names the `plantId` option. The scene pass's MRT (and with
it the compiled materials of your scene) only changes when `set()` needs a different set of channels;
switching between settings that need the same channels keeps it. When the channels do change,
`effects.scenePass` is a new pass (three cannot remove a target from a pass, nor turn MSAA back on
for it), so read `effects.scenePass` again after such a `set()` instead of keeping the old one. In your own pipeline,
`plantEffectsPass(scene, camera, selection, { plantId: true })` adds the channel and fills in the
effects' `plantId` input.

#### The part and Habit at a pixel

A riding Climber shares its Host Tree's ID, so `pick` returns the Tree for the ivy too. To tell them apart,
turn on the opt-in part channel with `plantPart: true` (it keeps the Tree ID on as well) and pick with
`pickPart`, which also says which part of a Plant of which Habit the pixel shows:

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, { effects: 'stylized', plantPart: true });
renderer.domElement.addEventListener('click', async (event) => {
  const hit = await effects.pickPart(event.offsetX, event.offsetY); // or undefined where no plant is drawn
  if (hit?.habit === 'climber') console.log('the ivy on', hit.plant); // hit.part: 'bark', 'leaves', 'fruit' or 'flowers'
});
```

`ScenePipeline` has the same `plantPart` option and `pickPart`. It is another `r32uint` target (`PLANT_PART`,
0 = no plant), with the same no-MSAA and WebGL2 notes as the Tree ID. Without it `pickPart` rejects with an
error that names the option. In your own pipeline: merge `plantPartMRT()`, call `plantPartTexture(scenePass)`,
read with `readPlantPart(renderer, scenePass, x, y)`, or decode a texel you load yourself with `plantPixelOf`;
`plantEffectsPass(..., { plantPart: true })` adds it and fills in the effects' `plantPart` input. An
Impostor's pixels say `bark` or `leaves` per texel.

#### Outline between overlapping trees

By default the outline goes around all trees together, so trees that overlap on screen merge into one
shape. With `betweenPlants` the outline is also drawn where a tree lies in front of another one, for a
Tree and a Tree, two Forest trees, or a Tree and a Forest tree:

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, {
  effects: { outline: { color: '#18230f', thickness: 2, betweenPlants: true } },
});
```

The line is drawn on a selected tree pixel when the pixel `thickness` px away is another tree (a
different Tree ID) that is further away, so it lies on the front tree's side, with the outline's own
colour, thickness and strength (with a standard, reversed or logarithmic depth buffer). It is off by
default (the outline stays as it was). It needs the Tree
ID: `PlantEffects` turns the channel on for it, and switching `betweenPlants` on or off builds a new
graph. In your own pipeline, use `plantEffectsPass(scene, camera, selection, { plantId: true })`, which
also fills in the `depth` input; `plantOutline` throws when the `plantId` or `depth` input is missing.

### Inner Lines

**Inner Lines** are ink lines inside the trees where the surface folds or steps away from the viewer,
such as around each leaf clump, on top of the outline around the tree. They come from depth edges
(a relative step `|Δz| / z`, so they look the same near and far) and normal edges (`1 − dot`), are
only drawn on tree pixels of every tree (whatever the `selection`) and only from neighbours that are
tree pixels too: the silhouette is left to the outline. They work with a standard, reversed
(`reversedDepthBuffer`) or logarithmic (`logarithmicDepthBuffer`) depth buffer.

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, {
  effects: { outline: {}, innerLines: { color: '#1d2a14', thickness: 1, strength: 1, normalThreshold: 0.4, depthThreshold: 0.02 } },
});
```

Inner Lines need view normals, so with `innerLines` the ready-made pipeline adds a `normal` channel
(RGBA8) to its scene pass; without it the pass stays `{ output, plantMask }`. Order of the effects:
grade, glow, inner lines, outline. In your own pipeline, `plantEffectsPass(scene, camera, selection, { normal: true })`
fills in the `normal`, `depth` and `camera` inputs, or merge `plantNormalMRT()` into your scene pass.
`innerLines()` throws an error naming the missing input when `normal`, `depth` or `camera` is missing.

If your pipeline already renders normals (for GTAO, SSR and the like), pass that texture instead of
rendering them twice, with its encoding: `'color'` (default, `directionToColor(normalView)` in an
RGBA8 target) or `'direction'` (the normal itself, e.g. in a float target):

```ts
import * as THREE from 'three/webgpu';
import { mrt, normalView, output, pass } from 'three/tsl';
import { innerLines, PLANT_MASK, plantMaskMRT, plantOutline } from '@casmo/tree.js/effects';

const scenePass = pass(scene, camera);
scenePass.setMRT(mrt({ output, normal: normalView }).merge(plantMaskMRT())); // your MRT, plus the tree mask
scenePass.getTexture(PLANT_MASK).type = THREE.UnsignedByteType;
const normal = scenePass.getTextureNode('normal'); // also feeds your GTAO / SSR
const input = {
  color: scenePass.getTextureNode('output'),
  mask: scenePass.getTextureNode(PLANT_MASK),
  depth: scenePass.getTextureNode('depth'),
  camera,
  normal,
  normalEncoding: 'direction' as const,
};
const lined = innerLines(input, { strength: 0.8 });
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = plantOutline({ ...input, color: lined });
```

### Highlight

**Highlight** marks the trees you point out, such as the one under the cursor: it brightens and tints
them and draws a ring just outside them, optionally pulsing. It is the one Tree Effect that also
changes pixels next to a tree (its ring). It is never on by default and in no suggestion. It needs
the Tree ID, so `highlight` turns that channel on (and with it `pick`):

```ts
import { createPlantEffects } from '@casmo/tree.js/effects';

const effects = createPlantEffects(renderer, scene, camera, {
  effects: { outline: {}, highlight: { color: '#ffe066', tint: 0.25, brightness: 1.25, outlineColor: '#ffd23f', thickness: 2, pulse: 0 } },
});
renderer.domElement.addEventListener('pointermove', async (event) => {
  const tree = await effects.pick(event.offsetX, event.offsetY);
  effects.highlighted.splice(0, effects.highlighted.length, ...(tree ? [tree] : [])); // read every frame, no recompile
});
```

- `highlighted` (an option, or the `effects.highlighted` list) holds Trees and Forest trees, not a
  Forest or a group. Change it in place; it is read every frame. At most 64 trees are highlighted at
  once (one console warning beyond that). Removed, disposed and undrawn trees are skipped.
- Options: `color` and `tint` (0..1) of the tint, `brightness` (a multiplier), `outlineColor` and
  `thickness` (px) of the ring, `strength` (0..1) and `pulse` (Hz, 0 = off): tint and brightness swing
  between their value and half of it, the ring stays solid.
- It is applied last (grade, glow, inner lines, outline, then highlight), so it is always on top. In your own
  pipeline: `plantHighlight(input, highlighted, options)`, with the `plantId` input of
  `plantEffectsPass(scene, camera, null, { plantId: true })`, or `applyPlantEffects(input, settings, highlighted)`.

### Custom Tree Effects

Add a Tree Effect of your own to `PlantEffects`, such as a brush look on the foliage only. It is built
the way the built-in ones are: from the colour so far and the tree mask, returning a colour node and an
`update()` that changes its uniforms live. The tree mask's `r` is 1 on any tree pixel, `g` on leaf
pixels only and `b` on the selected trees'.

```ts
import { mix, uniform, vec4 } from 'three/tsl';
import { createPlantEffects, type CustomPlantEffect } from '@casmo/tree.js/effects';

const foliage: CustomPlantEffect<{ strength: number }> = {
  before: 'outline', // where it runs among the built-in effects (default: last, under the Highlight; 'end': over it)
  // channels: { plantId: true, normal: true }, // only if it reads them: the scene pass adds them
  build(input, options) {
    const strength = uniform(options.strength);
    const look = input.color.rgb; // your look here (this is the bare pass-through)
    const node = vec4(mix(input.color.rgb, look, input.mask.g.mul(strength)), input.color.a);
    return { node, update: (next) => (strength.value = next.strength) };
  },
};

const effects = createPlantEffects(renderer, scene, camera, { effects: 'stylized' });
effects.addEffect(foliage, { strength: 1 });
effects.updateEffect(foliage, { strength: 0.5 }); // live: no new graph, no recompile
effects.removeEffect(foliage);
```

- `before` names a built-in effect (`'grade'`, `'glow'`, `'innerLines'`, `'outline'` or `'highlight'`);
  the custom effect runs right before it, whether that one is on or not. `'end'` runs it after every
  built-in Tree Effect, the Highlight too (so it also changes the Highlight's tint and ring). Custom
  effects at the same place run in the order they were added. The default, `'highlight'`, runs it after
  every other built-in effect and under the Highlight.
- The input has the colour so far (`color`), the tree mask (`mask`), `depth` and `camera`, plus the
  optional channels it declares in `channels` (`plantId`, `normal` with `normalEncoding`), which the scene
  pass then adds (a new scene pass, as for the built-in effects). Undeclared channels are never in its
  input, even when a built-in effect has them on.
- Custom effects stay through `effects.set()`, which rebuilds them with their latest options when it
  builds a new graph. `effects.customEffects` lists them. Adding or removing one builds a new graph.
- With no custom effect nothing changes: no channel, no pass. A custom effect itself adds no pass; it
  is part of the pipeline's output node.
- The [Scene Pipeline](#scene-pipeline) takes the same custom effects, with the same `addEffect`,
  `updateEffect`, `removeEffect` and `customEffects`: see [Custom Tree Effects in the Scene
  Pipeline](#custom-tree-effects-in-the-scene-pipeline).
- In your own pipeline, call `effect.build(input, options)` on the output of `applyPlantEffects` (or any
  colour) yourself. See [`examples/custom-effect`](../examples/custom-effect/main.ts) for the bare setup of a
  foliage-only effect.

## Scene Pipeline

![A stylized tree in front of a small Forest without (left) and with (right) the Scene Pipeline's stylized suggestion: AgX tone mapping, ground-contact AO, a soft bloom, distance fog and a low mist](images/scene-pipeline.png)

*Without (left) and with (right) `createScenePipeline(renderer, scene, camera, { style: 'stylized' })`.*

Tree Effects only change tree pixels. `@casmo/tree.js/scene` adds the whole-scene part around them,
the **Scene Effects**: tone mapping, anti-aliasing, ground-contact ambient occlusion (GTAO), bloom, fog
and god rays, plus TRAA and motion blur that see Wind. The **Scene Pipeline** renders a Style's
suggested Tree Effects and Scene Effects in one `RenderPipeline`. It is opt-in: nothing changes until
you create one. It never changes your renderer (tone mapping and the output colour space are applied
inside the pipeline; shadows and lights are yours). Its only scene change is fog (`scene.fogNode`),
and it gives your own value back.

```ts
import * as THREE from 'three/webgpu';
import { createScenePipeline } from '@casmo/tree.js/scene';

const sun = new THREE.DirectionalLight('#fff4e0', 3.5); // your own light; for god rays it casts shadows
sun.castShadow = true;
scene.add(sun);
const pipeline = createScenePipeline(renderer, scene, camera, { style: 'stylized', sun });
renderer.setAnimationLoop(() => pipeline.render()); // instead of renderer.render(scene, camera)
pipeline.set({ style: 'realistic' }); // same parts on: only uniforms change, no recompile
pipeline.dispose(); // also restores your scene.fogNode
```

`ScenePipeline` replaces `PlantEffects` (use one or the other): the same options (`selection`, `plantId`,
`highlighted`) and the same `set`, `pick`, `highlighted`, `scenePass`, `settings`, `render` and `dispose`,
plus `pipeline` (the `RenderPipeline`).
With no `style` and no overrides it adds nothing and renders exactly like `renderer.render()`.

The suggestion per Style (`SUGGESTED_SCENE_EFFECTS`, plain data). Fog is in metres, tuned for a small
forest (trees 10-30 m away); scale it up for large worlds:

| Style | Tone mapping | AA | AO | Bloom | Fog | God rays |
| --- | --- | --- | --- | --- | --- | --- |
| `low-poly` | Neutral | SMAA | light | - | distance | - |
| `stylized` | AgX | SMAA | yes | soft | distance + low mist | - |
| `realistic` | AgX | SMAA | yes | subtle | distance + mist + far haze | yes (needs `sun`) |
| `painterly` | - (the renderer's own; keeps the painted colours) | SMAA | light | - | distance | - |
| `whimsical` | Neutral (keeps the candy colours saturated) | SMAA | light | faint | far distance, light pastel pink | - |
| `enchanted` | AgX | SMAA | yes | strong, low threshold (the Inner Glow blooms) | distance + low mist, violet | - |

SMAA is in every suggestion because the [Tree ID](#tree-id) channel turns MSAA off. TRAA and motion
blur are never suggested. Override a whole group with `plantEffects` or `sceneEffects` (a Style name,
settings or `null`; no deep merge, so spread the suggestion to change a part):

```ts
import type { DirectionalLight } from 'three/webgpu';
import { createScenePipeline, SUGGESTED_SCENE_EFFECTS } from '@casmo/tree.js/scene';

const sun = scene.getObjectByName('sun') as DirectionalLight;
createScenePipeline(renderer, scene, camera, {
  plantEffects: 'low-poly', // or null: no Tree Effects
  sceneEffects: { ...SUGGESTED_SCENE_EFFECTS.realistic, antialias: 'traa', fog: { near: 60, far: 600 } },
  sun, // a DirectionalLight or PointLight that already casts shadows
});
```

- **God rays** need a `sun` that already casts shadows (with `renderer.shadowMap.enabled` and casting
  objects). Without one they are skipped with one console warning; the pipeline never turns shadows on.
  In the open they read as a faint warm haze, under a dense canopy as light shafts.
- **Fog** takes its colour from `scene.background` when that is a plain `Color`, so far trees fade into
  the sky. `fog: { near, far, color?, mist?: { height, strength, near?, far?, farLayer? } }`.
- **TRAA** (`antialias: 'traa'`) and **motion blur** (`motionBlur: { strength?, samples? }`) turn on a
  Wind-aware velocity channel in the scene pass: swaying leaves don't ghost under TRAA, and blur with
  the sway. Without them tree materials are unchanged. Pass `velocity: true` to keep the channel on for
  your own temporal effects (`pipeline.scenePass.velocity`).
- The order is fixed: scene pass (fog in the materials, AO in the ambient light) -> Tree Effects -> god
  rays -> motion blur -> bloom -> TRAA -> tone mapping and output colour space -> SMAA / FXAA.

### Custom Tree Effects in the Scene Pipeline

A [custom Tree Effect](#custom-tree-effects) goes into the Scene Pipeline the same way as into
`PlantEffects`. It runs among the Tree Effects, at the place its `before` names (`'end'`: after the
Highlight), so on tree pixels and before every Scene Effect (god rays, bloom, tone mapping and anti-aliasing see its result):

```ts
import { vec4 } from 'three/tsl';
import type { CustomPlantEffect } from '@casmo/tree.js/effects';
import { createScenePipeline } from '@casmo/tree.js/scene';

// The bare foliage-only setup of Custom Tree Effects above (put your look in place of `input.color.rgb`).
const foliage: CustomPlantEffect<{ strength: number }> = {
  before: 'outline',
  build: (input) => ({ node: vec4(input.color.rgb, input.color.a), update: () => {} }),
};

const pipeline = createScenePipeline(renderer, scene, camera, { style: 'stylized' });
pipeline.addEffect(foliage, { strength: 1 });
pipeline.updateEffect(foliage, { strength: 0.5 }); // live: no new graph, no recompile
pipeline.set({ style: 'realistic' }); // the custom effect stays, rebuilt with its latest options
pipeline.removeEffect(foliage);
```

- The channels it declares (`plantId`, `normal`) are added to the scene pass by the same rule as for the
  built-in effects, and go again when it is removed and nothing else needs them.
- With no custom effect the pipeline is unchanged. A custom effect alone (no Style, no overrides) makes
  the pipeline render through its `RenderPipeline` instead of `renderer.render()`.

### Scene Effects in your own pipeline

Every Scene Effect is also a stand-alone builder (every number and colour a uniform, every option with a
default), for apps that already have a `RenderPipeline`. Pick by what you need:

| Builder | Returns | Use it when |
| --- | --- | --- |
| `sceneToneMapping(color, { mapping, exposure })` | display colours | you want AgX / Neutral without setting `renderer.toneMapping`; set `pipeline.outputColorTransform = false` |
| `sceneAntialias(color, 'smaa' \| 'fxaa')` | display colours | edges alias (MSAA is off with the Tree ID, or you render without it); give it display colours (after `sceneToneMapping`, or `renderOutput(color)`); SMAA is sharper, FXAA cheaper |
| `sceneAntialias(color, 'traa', { depth, velocity, camera })` | linear colours | you want the smoothest still image and alpha-cut leaves; before tone mapping, velocity from `windVelocityMRT()`; sets `samples = 0` (no MSAA) on the scene pass of `depth` |
| `sceneAO(scene, camera, options)` | `{ prePass, node, context }` | trees and rocks float on the ground; set `scenePass.contextNode = context` (only ambient light darkens; the scene is drawn twice) |
| `sceneFog(options, scene.background)` | a fog node | depth and mist; set `scene.fogNode` yourself (no pipeline needed) |
| `sceneGodrays(color, depth, camera, sun, options)` | linear colours | light shafts; needs the shadow-casting `sun` and the scene pass's depth |
| `sceneMotionBlur(color, velocity, options)` | linear colours | fast camera or strong Wind; velocity from `windVelocityMRT()` |
| `sceneBloom(color, options)` | linear colours | bright skies or emissive parts should glow; before tone mapping |
| `applySceneEffects(input, settings)` | the whole stack as one node | you want a Style's look in your own pipeline (like `applyPlantEffects`) |

```ts
import * as THREE from 'three/webgpu';
import { mrt, output, pass } from 'three/tsl';
import { applyPlantEffects, SUGGESTED_PLANT_EFFECTS, plantMaskMRT, PLANT_MASK } from '@casmo/tree.js/effects';
import { sceneAntialias, sceneBloom, sceneMotionBlur, sceneToneMapping, windVelocityMRT, WIND_VELOCITY } from '@casmo/tree.js/scene';

const scenePass = pass(scene, camera);
scenePass.setMRT(mrt({ output }).merge(plantMaskMRT()).merge(windVelocityMRT())); // Wind-aware velocity
const color = scenePass.getTextureNode();
const trees = applyPlantEffects({ color, mask: scenePass.getTextureNode(PLANT_MASK) }, SUGGESTED_PLANT_EFFECTS.realistic); // grade + leaf glow: no extra channels
const blurred = sceneMotionBlur(trees, scenePass.getTextureNode(WIND_VELOCITY));
const display = sceneToneMapping(sceneBloom(blurred, { strength: 0.1 }), { mapping: 'agx' });
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = sceneAntialias(display, 'smaa');
pipeline.outputColorTransform = false; // tone mapping already output display colours
```

`applySceneEffects({ color, depth, camera, sun, velocity }, settings)` builds the same colour stack from
settings (fog and AO are not colour steps: use `sceneFog` and `sceneAO` for them). The velocity channel
(ADR 0011) is three's `velocity` (NDC per frame) plus the Wind sway since the previous frame:
`windVelocityMRT()` adds it to a scene pass under the name `WIND_VELOCITY`, and `windVelocity` is the
node for your own MRT. TRAA changes your scene pass: `sceneAntialias(color, 'traa', input)` sets its
`options.samples = 0`, because TRAA copies the depth each frame and a multisampled depth cannot be copied
(TRAA anti-aliases instead). The Scene Pipeline restores the old value when TRAA goes off.

## React Three Fiber

![Two low-poly trees rendered with React Three Fiber](images/react.png)

`@casmo/tree.js/react` has `<Plant>` (and `<Tree>`, a shortcut for it), `<Forest>`, `<Wind>` and `useStyle` (and, opt-in, the [hooks, weather, Wind Bursts and custom Tree Effects](#tree-shader-hooks-weather-wind-bursts-and-custom-tree-effects-in-react)). Trees use TSL node
materials, so give `<Canvas>` a `WebGPURenderer` (it falls back to WebGL2 by itself). R3F v9 takes an
async `gl` factory, which must `await renderer.init()` before it returns:

```tsx
import * as THREE from 'three/webgpu';
import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';
import { Forest, Plant, Wind, useStyle } from '@casmo/tree.js/react';

function Trees() {
  const lowPoly = useStyle('low-poly'); // dynamic import; suspends while it loads
  return (
    <>
      <Plant style={lowPoly} form="broadleaf" seed={1} growth={0.8} season={0.4} />
      <Plant style="low-poly" form="conifer" seed={2} position={[3, 0, 0]} castShadow={false} />
      <Plant definition={{ schemaVersion: 4, habit: 'tree', tree: {}, leaves: { count: 4 } }} seed={7} position={[-3, 0, 0]} />
      <Forest
        style={lowPoly}
        form="conifer"
        placements={[
          { id: 'a', position: [0, 0, -8] },
          { id: 'b', position: [4, 0, -9], growth: 0.5 },
        ]}
      />
    </>
  );
}

function App() {
  return (
    <Canvas
      shadows="percentage"
      camera={{ position: [9, 4, 9] }}
      gl={async (props) => {
        const renderer = new THREE.WebGPURenderer(props as THREE.WebGPURendererParameters);
        await renderer.init();
        return renderer;
      }}
    >
      <hemisphereLight args={['#ffffff', '#6a7a4a', 1.5]} />
      <directionalLight position={[5, 8, 3]} intensity={2.5} castShadow />
      <Wind direction={[1, 0, 0]} strength={0.5} />
      <Suspense fallback={null}>
        <Trees />
      </Suspense>
    </Canvas>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
```

- `growth`, `season`, `wind`, `castShadow`/`receiveShadow` and `<Wind>` props only update uniforms or flags on the same tree
  (`tree.wind = otherWind` does the same outside React).
- A new `seed`, `definition` (compared by value) or `style`/`form` regenerates the tree. Trees are disposed of on unmount.
- `style` also takes a Style name (`<Plant style="low-poly" />`), which suspends like `useStyle`. The `ref` is the tree.js `Plant` (or `Forest`) object.
- `<Forest>` diffs its `placements` by id: changing the array plants and cuts trees without touching the others; per-tree `growth`/`season` override the forest's.
- `<Forest lod>` takes `createForest`'s `lod`. Switching it on or off (or a new `impostorAtlas`/`lightDefinition`) rebuilds the forest; new distances, `fade` or `camera` only write `forest.lod`.
- `<Forest dress>` takes `createForest`'s `dress` ([Dressed Variants](#shrub-forests-and-dressed-variants)): a new dressing (compared by value) rebuilds the forest. `climberGrowth` (default 1) only writes `forest.climberGrowth`.
- A Climber's `createPlant` options are `<Plant>` props too: `host`, `reach`, `mode`, `lod`, `watchHost`, `transition` and `worker`. A new `host` (other `objects`, `points` or `clear` entries, compared entry by entry, so an inline object is fine) calls `plant.setHost(host)`, which re-routes the same Climber (a Host changed in place is found by the Host Watch); new `lod` distances or `camera` only write `plant.lod`. A new `reach`, `mode`, `watchHost`, `transition` or `worker`, or switching `lod` on or off, creates a new Climber.

```tsx
import type { Object3D } from 'three/webgpu';
import type { ForestPlacement } from '@casmo/tree.js';
import { Forest, Plant } from '@casmo/tree.js/react';
import { commonIvy, oak } from '@casmo/tree.js/species';
import realistic from '@casmo/tree.js/styles/realistic';

export function IvyScene({ wall, spots, creep }: { wall: Object3D; spots: ForestPlacement[]; creep: number }) {
  return (
    <>
      <Plant style={realistic} species={commonIvy} seed={3} host={{ objects: [wall] }} mode="climb" lod={{ light: 20 }} />
      <Forest definition={realistic.apply(oak)} placements={spots} dress={{ climber: realistic.apply(commonIvy), share: 0.5 }} climberGrowth={creep} lod />
    </>
  );
}
```
- Use `shadows="percentage"` (plain `shadows` asks for a shadow type WebGPURenderer no longer has).

`<ScenePipeline>` renders the canvas through a [Scene Pipeline](#scene-pipeline) (same options as
`createScenePipeline`). It takes over rendering (`useFrame` priority 1), follows the camera, calls `set()`
when `style`/`plantEffects`/`sceneEffects` change and disposes of the pipeline on unmount. `sun` takes a
light or a ref. The `ref` and `useScenePipeline()` (for children) give the `ScenePipeline` (`null` until
built). It lazily loads `@casmo/tree.js/scene` (so apps without it don't bundle it) and suspends on
its first render until that has loaded: put it inside a `<Suspense>` boundary (like `<Plant style>`), and
call `preloadScenePipeline()` early (e.g. at module load) to start the download before it renders.

```tsx
import { useRef } from 'react';
import type { DirectionalLight } from 'three/webgpu';
import { ScenePipeline, useScenePipeline } from '@casmo/tree.js/react';

function PickOnClick() {
  const pipeline = useScenePipeline(); // needs `plantId` for pick()
  return <mesh onClick={(e) => void pipeline?.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY)} />;
}

function Look() {
  const sun = useRef<DirectionalLight>(null);
  return (
    <>
      <directionalLight ref={sun} position={[5, 8, 3]} castShadow />
      <ScenePipeline style="realistic" sun={sun} plantId>
        <PickOnClick />
      </ScenePipeline>
    </>
  );
}
```

### Tree Shader Hooks, weather, Wind Bursts and custom Tree Effects in React

All of these are opt-in: a React app that uses none of them renders exactly as before.

```tsx
import { useState } from 'react';
import { mix, vec3, vec4 } from 'three/tsl';
import {
  SceneShaderHooks,
  ScenePipeline,
  SnowCover,
  Plant,
  PlantEffect,
  Wetness,
  useWindBurst,
  type CustomPlantEffect,
  type PlantShaderHooks,
} from '@casmo/tree.js/react';

// Module scope (or useMemo): a new function is a new hook, and a new hook rebuilds the node graph.
const autumn: PlantShaderHooks = { leaves: ({ color }) => mix(color, vec3(0.9, 0.5, 0.1), 0.5) };
const dusk: PlantShaderHooks = { bark: ({ color }) => color.mul(vec3(1, 0.85, 0.7)) };
const foliage: CustomPlantEffect<{ strength: number }> = {
  before: 'outline',
  build: (input) => ({ node: vec4(input.color.rgb, input.color.a), update: () => {} }), // your look here
};

function Park({ snow, rain }: { snow: number; rain: number }) {
  const burst = useWindBurst(); // on the scene-wide Wind, or useWindBurst(otherWind)
  const [fall, setFall] = useState(false);
  return (
    <>
      <SceneShaderHooks hooks={dusk} />
      <SnowCover amount={snow} slope={60} />
      <Wetness amount={rain} sheen={0.7} />
      <Plant style="stylized" seed={1} shaderHooks={fall ? autumn : undefined} onClick={() => setFall(!fall)} />
      <mesh rotation-x={-Math.PI / 2} onClick={(e) => burst({ x: e.point.x, z: e.point.z, strength: 1, radius: 6 })}>
        <planeGeometry args={[40, 40]} />
      </mesh>
      <ScenePipeline style="stylized">
        <PlantEffect effect={foliage} options={{ strength: 0.5 }} />
      </ScenePipeline>
    </>
  );
}
```

- `<Plant shaderHooks>` and `<Forest shaderHooks>` set the [Tree Shader Hooks](#tree-shader-hook) of that tree
  or every tree of the forest (`tree.shaderHooks`, `forest.shaderHooks`); unset is none. Only the parts
  whose hooks change rebuild their node graph; the tree is never regenerated.
- `<SceneShaderHooks hooks>` sets scene-wide default hooks while mounted (`setSceneShaderHooks`). Several
  stack in the order they mounted, after the hooks the scene already had, which the last one to unmount
  puts back. Don't call `setSceneShaderHooks` yourself while they are mounted.
- `<SnowCover>` and `<Wetness>` put the ready-made [Snow Cover](#snow-cover) and [Wetness](#wetness)
  hooks on every tree while mounted (scene-wide, before the app's own hooks). `amount` is written to
  `sceneSnow` / `sceneWetness` (or the `snow` / `wetness` prop) and put back on unmount; the settings
  (`color`, `slope`, `softness`, `strength`, and Wetness's `darkening`, `sheen`) are live, an unset one is
  its default. Their `ref` gives the hooks (`SnowCoverHooks`, `WetnessHooks`). They load
  `@casmo/tree.js/weather` with a dynamic import on first use, so apps without weather never bundle it:
  they suspend like `<ScenePipeline>` (call `preloadWeather()` to start the download early).
- `useWindBurst(wind?)` returns a stable function that starts a [Wind Burst](#wind-burst).
- `<PlantEffect effect options>` inside a `<ScenePipeline>` adds a [custom Tree
  Effect](#custom-tree-effects-in-the-scene-pipeline) while mounted. New `options` (compared by value) go
  through `updateEffect` (no new graph); it stays through Style changes, moves into a rebuilt pipeline, and
  is removed on unmount. Several at the same place run in the order they mounted.

## Without a bundler: import map (CDN)

![The import map example: dragging the Growth slider shrinks the trees to saplings and grows them back](images/cdn.gif)

*[`examples/cdn`](../examples/cdn/index.html): Growth, Season and Wind sliders, no build step.*

The package is plain ES modules, so it runs straight from a CDN with an
[import map](https://developer.mozilla.org/docs/Web/HTML/Element/script/type/importmap). Map `three`'s
entry points, `three-mesh-bvh` (the Host queries of Climbers) and the library (with a trailing-slash entry for its
subpaths):

```html
<script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.webgpu.js",
      "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.webgpu.js",
      "three/tsl": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.tsl.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/",
      "three-mesh-bvh": "https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.10.0/src/index.js",
      "@casmo/tree.js": "https://cdn.jsdelivr.net/npm/@casmo/tree.js/dist/index.js",
      "@casmo/tree.js/": "https://cdn.jsdelivr.net/npm/@casmo/tree.js/dist/"
    }
  }
</script>
<script type="module">
  import * as THREE from 'three/webgpu';
  import { createPlant, loadStyle } from '@casmo/tree.js';
  import { createPlantEffects } from '@casmo/tree.js/effects.js'; // subpaths: dist/<name>.js

  const lowPoly = await loadStyle('low-poly'); // or import '@casmo/tree.js/styles/low-poly.js'
  const tree = createPlant(lowPoly.broadleaf, { seed: 3 });
  // ...the same scene setup as in the quick start
</script>
```

Styles and the realistic textures load relative to the library's URL, so they come from the CDN too. See
[`examples/cdn/index.html`](../examples/cdn/index.html) for a complete page (with Growth, Season and Wind sliders).

## Baked Plants (glTF export)

![An autumn low-poly tree exported with exportBakedPlant and loaded back with GLTFLoader, on a turntable](images/baked.gif)

*A `.glb` from `exportBakedPlant(tree, { season: 0.6 })`, loaded back with three.js' `GLTFLoader`.*

A Baked Plant is a static copy of one Plant of any Habit at a fixed Growth and Season (no Growth, Season or
Wind left), with classic `MeshStandardMaterial`s, for other engines or tools. `bakePlant` is synchronous and
freezes what is drawn now. A mesh with nothing to show at the baked Growth and Season is left out, and every mesh
says its part in `userData.plantPart` (`wood`, `leaves`, `fruit` or `flowers`; glTF node `extras`):

| Habit | Meshes |
| --- | --- |
| Tree, Shrub | `wood` (a Shrub's Stems included), `leaves`, `fruit`, `flowers` |
| Climber | `strands`, `climberLeaves`, `climberFruit`, `climberFlowers` (so a name lookup on a baked Tree never hits its ivy) |

```ts
import { bakePlant, createPlant, disposeBakedPlant, exportBakedPlant } from '@casmo/tree.js';

const tree = createPlant({ schemaVersion: 4, habit: 'tree', tree: {} }, { seed: 4 });
const glb = await exportBakedPlant(tree, { growth: 1, season: 0.6 }); // ArrayBuffer (.glb); binary: false = glTF JSON
const url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));

const baked = bakePlant(tree, { season: 0.6 }); // a THREE.Group, e.g. for your own exporter
// ...export it, then free its geometries and materials:
disposeBakedPlant(baked);
```

**Climbers.** A Baked Climber holds the Climber only, never its Host (your Host meshes stay yours). It is baked
in the live Climber's own space, so placed where the live Climber stands it lines up with your Host. A Climber
riding a Tree clings where the Tree's wood is at the Tree's Growth: Host Growth is baked away. A baked **Tree
carries the Climbers riding it** as child groups named after each Climber, placed where they stand on it, at the
Tree's baked Growth and (unless a Climber overrides it) Season; `climbers: false` leaves them out. A Baked Climber
is frozen: it is never re-routed (re-route the live one and bake again).

**The root** is named after the Definition (`'Plant'` without a name). Its `userData` (glTF `extras`), and that
of each riding Climber's group:

| Key | Value |
| --- | --- |
| `treejs` | The tree.js version that baked it. |
| `schemaVersion` | The Plant Definition Schema Version (4). |
| `habit`, `species`, `seed` | The Plant's Habit, Species (null without one) and Seed. |
| `growth`, `season` | The baked Growth and Season. With `growthAttributes`, the Growth to start replaying from. |
| `host` | What a Climber grows over: `'tree'` (it Rides a Host Tree), `'objects'`, `'points'` (Attachment Points only) or `'none'`; always `'none'` for other Habits. |
| `hostGrowth` | The Host Tree's Growth a riding Climber was baked at, else null. |
| `windAttributes`, `growthAttributes` | Whether the attributes below are in the file. |

### Wind and Growth for other engines

Both are opt-in on every Habit (`bakePlant` and `exportBakedPlant`) and written as glTF custom attributes on every
mesh. All points and offsets are in the mesh's own space.

`windAttributes: true` adds the per-vertex Wind weights, so another engine can sway the Plant:

| Attribute | What it holds |
| --- | --- |
| `_WIND` (vec3) | x = trunk sway (0 at the ground, rising with height), y = branch sway (0..1), z = leaf flutter (0..1, more at the tip) or, negative, a raceme's pendulum swing (0 at the stalk .. −1 at the tip). Wood never flutters. |
| `_WIND_ORIGIN` (vec3) | Where the leaf, Flower or Fruit is attached: flutter and swing scale with the distance from it. |
| `_WIND_RANDOM` (float, 0..1) | A per-part random, for the flutter phase. |
| `_WIND_PHASE` (vec3) | The point the branch sway phase is taken at (the full-grown position), so touching parts sway together. |
| `_HOST_WIND` (vec3, riding Climbers) | The Host Tree's trunk (x) and branch (y) sway weights where the vertex clings; z = 1 when it rides, else 0. |
| `_HOST_PHASE` (vec3, riding Climbers) | That point in the Host Tree's space (where its `_WIND_PHASE` is). |

A riding vertex sways as the Tree's wood does there (`_HOST_WIND`, `_HOST_PHASE`, the Tree's sway turned into the
Climber's space), plus its own `_WIND` (a Climber's free parts sway loosely), so an engine sways tree and ivy together.

`growthAttributes: true` bakes the **full-grown** geometry (Growth 1, and Host Growth 1 for a riding Climber),
with what an engine needs to replay Growth `g` (0..1) per vertex:

| Attribute | What it holds |
| --- | --- |
| `_GROWTH` (vec2) | The part's Growth window (start, end). |
| `_GROWTH_ORIGIN` (vec3) | The point the part sprouts from (a leaf: where it is attached). |
| `_GROWTH_THICKEN` (vec3) | The vertex's offset from its part's centre line (normal × radius). |
| `_TWIG_GROWTH` (vec2), `_TWIG_ORIGIN` (vec3) | Leaves only: the window and base point of the twig the leaf rides on. |
| `_HOST_GROWTH` (vec3), `_HOST_ORIGIN` (vec3), `_HOST_THICKEN` (vec3) | Riding Climbers only: the Host Tree's wood where the vertex clings (window; z = 1 when it rides), and the Tree's base point in the mesh's `extras.hostBase`. |

The replay, from the full-grown `position` `p` (the same model tree.js runs on the GPU):

```
progress(g, s, e) = clamp((g - e) / max(e - s, 1e-5) + 1, 0, 1)
part(g, s, e)     = smoothstep of progress: p² (3 - 2p)
leaf(g, s, e)     = 1 - (1 - progress)²

1. thicken:  p -= _GROWTH_THICKEN * (1 - (0.4 + 0.6 g))
2. sprout:   wood, Fruit, Flowers: p = mix(_GROWTH_ORIGIN, p, part(g, _GROWTH))
             leaves: t = part(g, _TWIG_GROWTH); p = mix(_GROWTH_ORIGIN, p, leaf(g, _GROWTH) * t); p = mix(_TWIG_ORIGIN, p, t)
3. size:     p *= 0.2 + 0.8 g      (not for Climbers: they grow out along their Strands)
4. ride:     riding Climbers, where _HOST_GROWTH.z = 1, at the Host Tree's Growth h (a riding Climber's own g is at
             most h): p -= _HOST_THICKEN * (1 - (0.4 + 0.6 h)); p = mix(_HOST_ORIGIN, p, part(h, _HOST_GROWTH.xy));
             p = mix(hostBase, p, 0.2 + 0.8 h)
```

Triangles that collapse to no area have not sprouted yet: hide them. Season (leaf colour, Fruit and Flowers) stays
baked at `season`.

## Using a Baked Plant in other engines

A Baked Plant carries its Material Features (Crown Normals, Leaf Translucency, Structural Occlusion; see
`materials` in the Tree Definition) in standard glTF channels, so other engines can show them. With no
Material Feature set, the `.glb` is exactly what it was without them.

```ts
import { createPlant, exportBakedPlant, extendDefinition } from '@casmo/tree.js';

const definition = extendDefinition({ schemaVersion: 4, habit: 'tree', tree: {} }, {
  materials: { leaf: { crownNormals: 1, translucency: { strength: 0.5, edge: 0.6, ambient: 0.3 } }, occlusion: { strength: 0.7 } },
});
const tree = createPlant(definition, { seed: 4 });
const glb = await exportBakedPlant(tree, { occlusionInVertexColors: true }); // the option works for bakePlant too
```

| glTF channel | What it holds | Unity | Godot 4 | Unreal | Blender |
| --- | --- | --- | --- | --- | --- |
| `NORMAL` | Crown Normals already blended in (flat shading: the facet normals, blended by the same amount). Flat leaf cards (`leaves.shape: 'card'`) are turned (normal and winding together) to face outward of the Crown Volume, so engines that flip the normal of back faces still light every card from the crown's outside. Solid leaf shapes keep their winding. | Imported as mesh normals; keep the importer from recalculating them. | Imported as mesh normals. | Imported as mesh normals; turn "Recompute Normals" off. | Imported as custom normals. |
| `_OCCLUSION` (float, 0..1, all meshes) | Structural Occlusion as the tree shows it: `mix(1, aOcclusion, strength)`, 0 = occluded. **Final: the strength is already applied**, use it as AO as it is. Only when `materials.occlusion` is set. | Custom attributes are not imported by default: copy it into a UV channel or vertex colour in a custom importer, then feed it to the shader's occlusion. Or use `COLOR_0` (below). | Copy it into `CUSTOM0` with a `GLTFDocumentExtension` and read it as `AO` in a `ShaderMaterial`. Or use `COLOR_0`. | Not imported: use `COLOR_0`. | Imported as a mesh attribute `_OCCLUSION`: an Attribute node, multiplied into the indirect light or the Base Color. |
| `COLOR_0` | The vertex colours (Season colour, bark shading) as without the features; times `_OCCLUSION` with `occlusionInVertexColors: true`. | A shader that multiplies vertex colour into albedo (glTFast's shaders do). | `vertex_color_use_as_albedo` on the material. | Vertex Color node into Base Color. | Color Attribute node into Base Color (the importer wires it). |
| `KHR_materials_diffuse_transmission` (leaf material) | Leaf Translucency: `diffuseTransmissionFactor` = strength, `diffuseTransmissionColorFactor` = the leaf colour (linear, mean at the baked Season). | A foliage or translucent shader: transmission or thickness from the factor, colour from the colour factor. | `backlight_enabled`, `backlight` = colour × factor. | Shading model Two Sided Foliage, Subsurface Color = colour × factor. | Mix a Translucent BSDF (the colour) into the leaf shader by the factor. |
| `extras.treejs` (leaf and bark materials) | The settings `crownNormals`, `translucency { strength, edge, ambient }`, `occlusion { strength, strengthApplied: true, inVertexColors }` (only those set) and the Crown Volume `crown { center, radii }` in the Baked Tree's space (scaled by its Growth). `occlusion.strength` is for reference: `strengthApplied: true` says `_OCCLUSION` already has it, and `inVertexColors` whether `COLOR_0` has the occlusion too. | Read the glTF JSON in a custom importer to rebuild the effects in your own shader. | Imported as metadata on the material (`extras`), or read in a `GLTFDocumentExtension`. | Not imported: read the glTF JSON. | Imported as custom properties of the material. |

Importer support differs between versions; the columns show where each value goes.

**Don't apply the occlusion strength twice:** `_OCCLUSION` (and `COLOR_0` with `occlusionInVertexColors`)
already has `materials.occlusion.strength` applied. Use `_OCCLUSION` as AO directly, and only read
`extras.treejs.occlusion.strength` if you rebuild the effect from scratch.

**`occlusionInVertexColors`** (default `false`, in `bakePlant` and `exportBakedPlant`): engines that only read
vertex colours show the occlusion without a custom shader. The trade-off: `COLOR_0` darkens all light,
direct sunlight included, while Structural Occlusion in tree.js (and `_OCCLUSION` used as AO) darkens only
ambient and indirect light. Leave it off when your engine can read `_OCCLUSION`, or keep the strength lower.

### Painterly Baked Trees are an approximation

A Painterly tree (`shading: 'painted'`) bakes to a valid glTF like any other, but standard glTF materials cannot
carry its live shading (soft wrap lighting, and the crown gradient that direct light moves towards the warm tips).
The Baked Tree gets as close as standard channels allow:

- `NORMAL` of the Leaf Mass cards is bent towards their mass (as live). Live both sides of a card are lit with that
  normal, so each card is in the mesh twice, once each way round, with a single-sided leaf material (glTF
  `doubleSided: false`): engines would flip it on the back of a double-sided one.
- `COLOR_0` has the crown gradient painted in (deep and cool inside the masses, warm on the tops), as lit by a
  sun straight above; your engine's lighting then comes on top.
- The leaf texture holds the spray's brush strokes as a brightness map (alpha cut-out as live): the Painterly
  spray is a grey paint value, not a colour, and multiplying it in as is would darken every leaf.
- `_MASS_NORMAL` (vec3, the Leaf Mass normal) and `_PAINT` (vec4: height in the crown, how buried, tip light,
  random per mass) for engines that rebuild the shading, with the settings in `extras.treejs.painted`:
  `wrap`, `warm` (bark and leaf materials) and, on the leaves, `leafMasses { masses, massLayering, bend, sunlit,
  leafShadow, paintValue, paintSun }`.

Bark and Fruit are standard materials with their painted colours and textures. Expect a baked Painterly tree to
look flatter and a little darker than the live one; for the real look, render it with tree.js.

### Fantasy Baked Trees

An Enchanted tree (`shading: 'enchanted'`) bakes its Inner Glow as glTF emissive, steady (a Baked Tree has no
Wind clock to pulse with), at the pulse's mean brightness:

- Leaves glow in their own colour (the Season colour times the Seed's tint, strongest at the crown's edge,
  averaged over the tree) through the leaf card as `emissiveTexture`, as live.
- Bark veins glow in the tree's Season leaf colour (its Leaf Palette's) through a vein texture made from the
  bark map's alpha, tiled like the bark map.
- Where the glow is brighter than 1, it is written with `KHR_materials_emissive_strength`. The strengths and the
  pulse the live tree has go in `extras.treejs.innerGlow`: `{ leaf, veins, pulse: { period, low, baked } }`, for
  engines that animate it themselves. The cool Enchanted lighting is not carried.

A Whimsical tree (`shading: 'whimsical'`) bakes its candy stripes into the bark map (bark colour with stripes in
its accent colour, laid out over the bark's UVs as live, so they wind with a Corkscrew). Its toon bands and rim
light are not carried: in a standard material it looks smoother and plainer than live.

## Textures

![The realistic Style up close: textured bark and leaf cards on a broadleaf, needle cards on a conifer](images/textures.png)

Definitions with textures (the realistic Style, or your own `materials.bark.map` / `materials.leaf.map`
URLs) load them relative to the package's `dist/textures/` by default. To serve them yourself, copy that
folder and point tree.js at it, app-wide or per tree. `realistic.apply` picks a leaf card per Leaf Type
(`realistic/leaf.png`, `leaf-lobed.png`, `leaf-palmate.png`, `leaf-compound.png`, `needles.png`,
`scale.png`) and a colour + normal pair per Bark Type (`realistic/bark.png` for furrowed, `bark-smooth.png`,
`bark-papery.png`, `bark-fibrous.png`, `bark-plated.png`, each with its `-normal.png`). `painterly.apply`
draws every Leaf Type as Leaf Masses of a painted spray card (`painterly/spray-<LeafType>.png`; needle and scale
crowns in 12 flat, layered masses) and paints each Bark Type smooth (`painterly/bark-<BarkType>.png`, no
normal map). `enchanted.apply` picks a glowing leaf card per Leaf Type (`enchanted/leaf-<LeafType>.png`: the
realistic shapes with bright veins and edge and a dark centre; grey = how bright it glows) and draws every
Bark Type with one veined bark (`enchanted/bark-veins.png`, its alpha channel = the glowing veins). Whimsical
needs no textures. All are made by
`scripts/generate-textures.mjs` (MIT, reproducible):

```ts
import { createPlant, setTextureOptions } from '@casmo/tree.js';
import realistic from '@casmo/tree.js/styles/realistic';

setTextureOptions({ basePath: 'https://cdn.example.com/tree-textures/' });
const tree = createPlant(realistic.conifer, {
  seed: 1,
  textures: { urls: { 'realistic/needles.png': '/my-needles.png' } }, // per-tree overrides win
});
await tree.ready;
```

## Tree Editor

![The Tree Editor: a parameter sidebar next to a live preview of a stylized broadleaf](images/editor.png)

The Tree Editor is a web app for designing Plant Definitions of every Habit: start from a Species (or a
generic Tree Form) in a Style, change every parameter with
a live preview (Seed, Growth, Season, Wind, Tree Effects), sculpt single branches and leaf areas of one Seed
(move, cut, paint leaves), undo/redo, and save the Definition as `<name>.plant.json` (Schema Version 4) for
`createPlant(definition)` (or a Baked Tree as `.glb`). The Start picker is grouped by Habit: Trees (Generic,
Broadleaf, Conifer), then Climbers and Shrubs, which start from a Species only. A Climber grows over a **Preview
Host** picked in the Preview panel: the Wall (default) or Trellis Demo Host, a Catalogue Oak it Rides, None
(ground cover), or your own glTF (kept in the browser's IndexedDB, its `attach_*` empties as Attachment Points;
the Wall stands in when it is gone). Climber Mode, a Reach limit and, on the Tree, Follow Host Season sit beside
Seed, Growth and Season: like the Preview Host they are autosaved but never saved in the Definition, and "Copy
code" writes them as `createPlant(definition, { seed, host, mode, reach })` with a host snippet. The **Climber**
panel edits the `climber` Habit Block (how it climbs, Reach range, Leaders, Side Strand spacing, Density, Hang,
Leader Lag, Climbing Tendency, Leaf Lift, Strand detail and Twist; the Twining fields for Twiners only). A field
edit rebuilds the Climber in the Worker after a short pause, with the old one on show and a "routing…" badge
until the new one is ready; switching the Preview Host plays a Re-route. The **Host** panel lists the Preview
Host's **Attachment Points** (the Wall's and Trellis's presets, an own glTF's `attach_*` empties): add one with
"Add point" and a click on the Host (or in the air), name it, move it with the gizmo or type where it is, or remove
it; "Add Clear Zone" drops a **Clear Zone** box to move with the gizmo and size. Points and Clear Zones are autosaved,
written into the "Copy code" host snippet (`points: [...]`, or `attachmentPointsFrom` for an own glTF's untouched
empties, and `clear: [...]`) and never saved in the Definition. Each such Host edit plays a real Re-route with its
transition, and **Settle now** over the preview skips it. The Sculpt tools work on a Climber's Strands too (Cut,
Leaves and Move a free part, ADR 0031), and the Sculpt list shows its Dormant Sculpts greyed out ("not reached on
this Host") to remove. Picking a start of another Habit replaces the
design (after asking, if it was edited): a design is never converted between Habits. Only the panels a Habit has
are shown: a Shrub has a **Stems** panel (Stem count range, length, Fan, Arch, and the Crown Shape curves of
the clump outline) instead of Trunk and Roots. A **Flowers** panel next to Fruit (every Habit) holds the Flower
Type, size, count per twig, Flowering Growth and the Flower Palettes ([Flowers](#tree-definitions-and-seeds)); the flower amount and colour
tracks are in the Season Profile panel. The editor still opens a `.tree.json` (older Schema Versions migrate) or
any `.json`, and its "Copy code" snippet uses `createTree`/`<Tree>` for a Tree and `createPlant`/`<Plant>` for
any other Habit. The work is autosaved in the browser (`tree-editor:autosave`, wrapper version 2); a version 1
autosave migrates, and one the editor cannot read is kept under `tree-editor:autosave:kept` while the editor
starts fresh with a notice. The Shading field offers all six shadings. A
**Leaf Palettes** editor at the end of the Season Profile panel adds and removes [Leaf Palettes](#leaf-palettes)
(each a leaf colour keyframe track and an accent colour) and says which one the current Seed picks. While the
shading is `enchanted`, an **Inner Glow** toggle in the Materials panel turns on `materials.innerGlow`, with
Leaves and Bark veins sliders (0..4) that retune the preview live. Switching Styles follows the
[Fantasy Styles](#fantasy-styles) rule: leaving a Fantasy Style keeps its Twist, palettes, colours and glow.
It is published on GitHub Pages
([casmo.github.io/tree.js](https://casmo.github.io/tree.js/)); run it locally with `npm run dev:editor`.

## Examples

| Example | Run | What | |
| --- | --- | --- | --- |
| [`examples/vanilla`](../examples/vanilla/main.ts) | `/examples/vanilla/` | one tree in plain three.js; `?style=low-poly&form=conifer&seed=2&growth=0.6&season=0.7&wind=0.5`; from above: `?style=painterly&view=tycoon\|top`; at night (no light, only the Inner Glow shows): `?style=enchanted&night=1&windTime=0`; a Climber on its Demo Host: `?species=common-ivy&style=stylized`, `&host=wall\|trellis` (default by how it climbs), `&points=1` adds the Attachment Points | <img src="images/example-vanilla.png" alt="examples/vanilla" width="160"> |
| [`examples/cdn`](../examples/cdn/index.html) | `/examples/cdn/` | no bundler: a single HTML page with an import map | <img src="images/example-cdn.png" alt="examples/cdn" width="160"> |
| [`examples/react`](../examples/react/main.tsx) | `/examples/react/` | React Three Fiber: `<Tree>` (the `<Plant>` shortcut), `<Wind>`, `useStyle`; `?scene=forest` for `<Forest>`, `?scene=pipeline` for `<ScenePipeline>` | <img src="images/example-react.png" alt="examples/react" width="160"> |
| [`examples/forest`](../examples/forest/main.ts) | `/examples/forest/` | a 400-tree Forest; `?trees=&variants=&style=&season=`; a tycoon camera: `?style=painterly&view=tycoon`; a glowing Enchanted Forest at night: `?style=enchanted&night=1&windTime=0` | <img src="images/example-forest.png" alt="examples/forest" width="160"> |
| [`examples/large-forest`](../examples/large-forest/main.ts) | `/examples/large-forest/` | 10,000 trees with Detail Levels on and off: frame times, draw calls, triangles and trees per Detail Level; `?trees=&lod=0&frames=&orbit=` | <img src="images/example-large-forest.png" alt="examples/large-forest" width="160"> |
| [`examples/effects`](../examples/effects/main.ts) | `/examples/effects/` | Tree Effects per Style; `?style=stylized&effects=outline` | <img src="images/example-effects.png" alt="examples/effects" width="160"> |
| [`examples/custom-effect`](../examples/custom-effect/main.ts) | `/examples/custom-effect/` | a foliage-only [custom Tree Effect](#custom-tree-effects) (the bare setup); `?effect=on\|pass-through\|off&effects=style&view=mask&backend=webgl` | <img src="images/example-custom-effect.png" alt="examples/custom-effect" width="160"> |
| [`examples/material-features`](../examples/material-features/main.ts) | `/examples/material-features/` | the same tree with Material Features off and on (`SUGGESTED_MATERIAL_FEATURES`); `?style=realistic&species=oak` | <img src="images/example-material-features.png" alt="examples/material-features" width="160"> |
| [`examples/scene-pipeline`](../examples/scene-pipeline/main.ts) | `/examples/scene-pipeline/` | the opt-in [Scene Pipeline](#scene-pipeline) (`createScenePipeline`) per Style: `?style=low-poly\|stylized\|realistic\|painterly\|whimsical\|enchanted`; one Scene Effect alone through its builder: `?scene=tone-mapping\|smaa\|fxaa\|traa\|gtao\|bloom\|fog\|godrays\|motion-blur` (`&sun=back` for light shafts); `?scene=none` (adds nothing) or `plain` (`renderer.render`); the Wind-aware velocity channel: `?scene=velocity&wind=1.5&windTime=3`; motion blur: `?scene=motion-blur&wind=3&windTime=3&cameraStep=0.5`; `?backend=webgl` | <img src="images/example-scene-pipeline.png" alt="examples/scene-pipeline" width="160"> |
| [`examples/species`](../examples/species/main.ts) | `/examples/species/` | a Species x Style picker over the whole collection; `?species=douglas-fir&style=realistic` | <img src="images/example-species.png" alt="examples/species" width="160"> |

```sh
npm install
npm run dev              # then open http://localhost:5173/examples/vanilla/ (or any example above)
npm run build:examples   # production build of the bundled examples -> examples/dist
```

The examples import the library by its package name (`@casmo/tree.js`), exactly like an app would; in this
repository that name resolves to the sources. The CDN example needs no build at all: copy
`examples/cdn/index.html` anywhere and open it over http(s). (The dev server rewrites its imports to the
sources too; the e2e test serves it unmodified, with the import map answered by the built `dist/`.)

## Development

`npm test` (Vitest), `npm run typecheck`, `npm run lint`, `npm run build` (library -> `dist/`),
`npm run test:e2e` (Playwright; run `npm run build` and `npm run build:examples` first, as CI does).
The Species gallery (`docs/species/`: images, contact sheet and page) is regenerated by `npm run gallery`
(Playwright, the e2e renderer; `npm run gallery -- oak birch` redoes only those Species).
The README's screenshots and GIFs (`docs/images/`) are rendered by `npm run readme-media`
(Playwright + ffmpeg; run `npm run build` first; `npm run readme-media -- wind plants` redoes only those;
`README_MEDIA_PORT=<port>` when its dev server port 5198 is taken).
The README's hero is a slow 20 s, 60 fps loop of every Species (29 Trees in staggered rows, the Shrubs and the Climbers on
walls and trellises in front of them) in the realistic Style, seen by a camera that stands still: the garden grows from
the bare ground in spring, goes through one whole year and is taken back at the end of winter, under an npm /
GitHub banner with the install command. `npm run readme-hero` renders it frame by frame on the GPU into
`docs/images/hero.mp4` (1280x640, H.264), `docs/images/hero.webp` (720x360, 30 fps animated WebP, which the README shows inline:
GitHub does not play a video file from the repository) and `docs/images/hero-social.png` (the repository's social
preview); `-- --no-banner` for the plain background (`hero-background.*`), `-- --stills 0,5` for PNG stills,
`-- --swiftshader` without a GPU. Watch it live at `/scripts/readme-hero/?live=1` on `npm run dev` (`&banner=0` without
the banner).
The promo videos (`docs/promo/promo-video.mp4`: a 30 s loop at 1920x1080 and 60 fps, a hero tree growing through six
Styles, the Seasons, weather and Scene Pipelines on a turntable) is rendered frame by frame by `npm run promo-video`
(Playwright on the GPU + ffmpeg with libx264; `-- --format instagram` for 1080x1920 (9:16, Reels), `-- --format linkedin`
for 1080x1080 (1:1), `-- --format all` for all three; `-- --stills 3,15,24` for a few PNG stills, `-- --from 20 --to 26` for a
part, `-- --swiftshader` without a GPU). The MP4s in `docs/promo/` are stored with Git LFS (`git lfs install` before
cloning to get the videos instead of pointer files). Open `/scripts/promo-video/?live=1` on `npm run dev` to watch it play live.
The garden promo video (rendered by `npm run promo-garden` into the git-ignored `garden-x.mp4` 1920x1080 for X,
`garden-instagram.mp4` 1080x1920 for Reels and `garden-linkedin.mp4` 1080x1080; 60 s loops at 60 fps; the videos are not
committed) shows Trees, Shrubs and Climbers together: a hero tree, ivy riding
it, Boston ivy and Virginia creeper on a ruin, wisteria and clematis twining a pergola, a climbing rose on a fence, hydrangeas
and roses, through spring to winter, a storm, snow, five more Styles and an Enchanted night, on a camera that glides round
the garden. `npm run promo-garden` takes the same options as `promo-video` (`-- --format x|instagram|linkedin|all`).
Its props are temporary stand-ins from [Polyfork](https://polyfork.dev) (CC BY 4.0, see
[`scripts/promo-garden/CREDITS.md`](../scripts/promo-garden/CREDITS.md)), downloaded into the git-ignored
`scripts/promo-garden/assets/` on the first run. Watch it live at `/scripts/promo-garden/?live=1` on `npm run dev` (after
`node scripts/promo-garden/fetch-assets.mjs`).
Design decisions live in [`docs/adr`](adr), the vocabulary in [`GLOSSARY.md`](../GLOSSARY.md).

## License

MIT

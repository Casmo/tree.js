# tree.js

[![tree.js: every Species in the collection (29 trees, 2 shrubs and 6 climbers) in the realistic Style growing up and going through a year, behind the install command npm install @casmo/tree.js three](docs/images/hero.webp)](docs/images/hero.mp4)

**Procedural trees, shrubs and climbers for [three.js](https://threejs.org).** Pick a Species and a Style, give it a
Seed, and get a unique plant that grows, changes through the seasons and sways in the wind, all on the GPU.

[**Live site & catalogue**](https://casmo.github.io/tree.js/) ·
[**Tree Editor**](https://casmo.github.io/tree.js/editor/) ·
[**Full guide**](docs/guide.md) ·
[**Migrating from 0.x**](docs/migrating-to-1.0.md)

![A realistic garden: an oak with ivy climbing its trunk, wisteria on a trellis, Boston ivy turning red on a wall, and flowering hydrangea and rose shrubs](docs/images/plants.png)

- 🌳 **Trees**: 29 real Species, from oak and birch to redwood and baobab, plus generic broadleaf and conifer.
- 🌸 **Shrubs**: 10 Species, from lavender and boxwood to lilac and hazel, flowering and fruiting through the year.
- 🌿 **Climbers**: ivy, Boston ivy, Virginia creeper, wisteria, clematis and climbing rose, growing over *your* meshes.
- 🎨 **7 Styles**: low-poly, stylized, realistic, painterly, whimsical, enchanted and stylized painterly.
- ⚡ **Fast**: Growth, Season and Wind are GPU uniforms, and Forests draw thousands of plants instanced.

> **You are looking at 2.x, in beta** (`npm install @casmo/tree.js@next` once a beta is released). The stable 1.x lives on the
> [`release/v1`](https://github.com/Casmo/tree.js/tree/release/v1) branch, with [its own site](https://casmo.github.io/tree.js/v1/). 2.x may look different: see the [plan for 2.0](docs/plan-2.0.md).
>
> Using 0.x? It lives on the [`release/v0`](https://github.com/Casmo/tree.js/tree/release/v0) branch.
> 1.0 renames "tree" APIs to "plant" APIs; see [Migrating to 1.0](docs/migrating-to-1.0.md).

## Contents

- [Quick start](#quick-start)
- [Trees](#trees)
- [Shrubs](#shrubs)
- [Climbers](#climbers)
- [Styles](#styles)
- [Growth and Season](#growth-and-season)
- [Wind](#wind)
- [Forests](#forests)
- [Performance](#performance)
- [Effects and post-processing](#effects-and-post-processing)
- [React Three Fiber](#react-three-fiber)
- [No bundler? Use a CDN](#no-bundler-use-a-cdn)
- [Export to glTF](#export-to-gltf)
- [Tree Editor](#tree-editor)
- [Examples](#examples)
- [Package imports](#package-imports)
- [Development](#development)

## Quick start

### 1. Install

```sh
npm install @casmo/tree.js three
```

`three` r188 or newer. For React, also install `react` 19 and `@react-three/fiber` v9.

### 2. Grow a tree

![The low-poly broadleaf of the quick start](docs/images/quick-start.png)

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

That's it. A plant is a normal three.js `Group`: position it, add it, and call `tree.dispose()` when you're done.

> **Use `WebGPURenderer`** from `three/webgpu`, not the classic `WebGLRenderer`. Plants use TSL node materials.
> WebGPURenderer still falls back to WebGL2 by itself, so older browsers keep working.
> [More](docs/guide.md#webgpurenderer-is-required)

### 3. Try a real Species

```ts
import { loadStyle } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';

const realistic = await loadStyle('realistic');
scene.add(createPlant(realistic.apply(oak), { seed: 7 }));
```

Every Species works in every Style. Same Species, same Seed, same plant, every time.

## Trees

[![Every Species in every Style](docs/species/contact-sheet.jpg)](docs/species/README.md)

29 trees ship with the library, each described once (shape, leaves, bark, flowers, fruit, colours through the year)
and drawn in any Style:

- **Broadleaf**: `almond`, `apple`, `ash`, `baobab`, `beech`, `birch`, `cherry`, `chestnut`, `elm`, `hickory`, `mahogany`, `maple`, `oak`, `olive`, `peach`, `pear`, `plum`, `redOak`, `teak`, `walnut`, `whiteOak`
- **Conifer**: `cedar`, `douglasFir`, `hemlock`, `juniper`, `pine`, `redwood`, `sequoia`, `spruce`

Each Species is its own small module, so you only bundle the ones you import. Load one by name at runtime with
`loadSpecies('birch')`. Browse them all in the [Species gallery](docs/species/README.md) or the
[live catalogue](https://casmo.github.io/tree.js/).

Want your own tree? Write a Plant Definition (plain JSON), or design one in the [Tree Editor](#tree-editor).

→ [Species](docs/guide.md#species) · [Definitions and Seeds](docs/guide.md#tree-definitions-and-seeds)

## Shrubs

![Hydrangea and rugosa rose in flower, in the stylized and realistic Styles](docs/images/shrubs.png)

A Shrub is a clump of stems from the ground, with the same leaves, flowers and fruit as a tree. It fills out as it
grows: a sparse tuft when young, a dense mound when old.

```ts
import { hydrangea, rugosaRose } from '@casmo/tree.js/species';

const rose = createPlant(realistic.apply(rugosaRose), { seed: 2, season: 0.3 }); // pink cups in June
const hydra = createPlant(realistic.apply(hydrangea), { seed: 1, season: 0.85 }); // dried heads in winter
```

| Species | Import | Looks like |
| --- | --- | --- |
| Lavender | `lavender` | a low silver cushion with purple spikes in midsummer |
| Boxwood | `boxwood` | a dense evergreen dome, for hedges |
| Rugosa Rose | `rugosaRose` | pink or white cups through summer, red hips into winter |
| Hydrangea | `hydrangea` | white, pink or blue mopheads that dry to brown and stay all winter |
| Rhododendron | `rhododendron` | a broad evergreen mound with round flower trusses |
| Red Osier Dogwood | `redOsierDogwood` | bare crimson stems in winter |
| Forsythia | `forsythia` | arching canes, solid yellow before the leaves |
| Lilac | `lilac` | tall and upright, scented flower spikes in late spring |
| Elderberry | `elderberry` | loose and arching, cream flower plates, then black berries |
| Hazel | `hazel` | a tall vase of straight stems, yellow in autumn, with nuts |

Shrubs work in Forests too, for hedges and flower beds.

→ [Shrubs in the guide](docs/guide.md#shrubs)

## Climbers

![Boston ivy grows up a wall and spills over the top while wisteria twines up a trellis; then the wisteria flowers and the ivy turns red](docs/images/climbers.gif)

Climbers grow over **your** scene: give them any three.js meshes as a Host (a wall, a fence, a building, a tree) and
they find their own way up, cling to surfaces, spill over edges and hang down as curtains.

```ts
import { createPlant, loadStyle } from '@casmo/tree.js';
import { commonIvy } from '@casmo/tree.js/species';
import { BoxGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';

const wall = new Mesh(new BoxGeometry(4, 3, 0.3), new MeshStandardNodeMaterial());
wall.position.set(0, 1.5, -0.3);

const style = await loadStyle('realistic');
const ivy = createPlant(style.apply(commonIvy), { seed: 7, host: { objects: [wall] } });
scene.add(wall, ivy);

ivy.growth = 0.5; // half grown: the leading shoots explore first, side shoots fill in later
```

Three ways to climb, just like the real plants:

| How | Species | Needs |
| --- | --- | --- |
| **Clings** to surfaces | `commonIvy`, `bostonIvy`, `virginiaCreeper` | any surface: walls, rocks, trunks |
| **Twines** round supports | `chineseWisteria`, `clematisMontana` | something thin: a trellis, wires, posts, branches |
| **Scrambles** and leans | `climbingRose` | a wall or fence, ideally with tie-in points |

**Ivy on trees.** Give a climber a tree.js tree as its Host and it *rides* it: it sways with the branches, grows and
shrinks with the tree, and follows its season, all on the GPU.

```ts
const oakTree = createPlant(style.apply(oak), { seed: 3 });
oakTree.position.set(0, 0, -0.5); // the ivy roots at its own origin, just in front of the trunk
const ivyOnOak = createPlant(style.apply(commonIvy), { seed: 7, host: { objects: [oakTree] } });
scene.add(oakTree, ivyOnOak);
```

Also built in: re-routing when the Host moves (in a Worker), Attachment Points you place in Blender, Clear Zones to keep
windows free, and `mode: 'trail'` for plants that hang from a balcony.

→ [Climbers in the guide](docs/guide.md#climbers): [Twiners](docs/guide.md#twiners) ·
[Scramblers](docs/guide.md#scramblers) · [Riding a Tree](docs/guide.md#riding-a-tree) ·
[Re-routing](docs/guide.md#re-routing-on-host-changes)

## Styles

![Low-poly, stylized, realistic, painterly, whimsical and enchanted Styles, a broadleaf and a conifer each](docs/images/styles.png)

| Style | Look |
| --- | --- |
| `low-poly` | faceted, solid colours |
| `stylized` | soft toon shading, round leaf puffs |
| `realistic` | textured bark and leaf cards |
| `painterly` | hand-painted, made for top-down and tycoon cameras |
| `whimsical` | corkscrew trunks and candy-coloured pom-poms |
| `enchanted` | sinuous dark trees with glowing leaves, made for night |
| `stylized-painterly` | enchanted's shapes in painterly's paint |

![A Whimsical grove by day and an Enchanted Forest glowing at night](docs/images/fantasy.png)

Every Style draws trees, shrubs and climbers. Import one statically (`@casmo/tree.js/styles/stylized`) or load it
on demand with `loadStyle('stylized')`. Need smaller trees for a strategy game? Pass a Target Height:
`painterly.apply(oak, undefined, { targetHeight: [2, 4] })`.

→ [Styles](docs/guide.md#styles) · [Fantasy Styles](docs/guide.md#fantasy-styles) ·
[Stylized Painterly](docs/guide.md#stylized-painterly)

## Growth and Season

![A tree grows from a sapling, then goes through a year: blossom, summer, autumn colours, bare in winter](docs/images/growth-season.gif)

**Growth** runs from 0 (sapling) to 1 (fully grown). **Season** runs from 0 (first day of spring) to 1 (last day of
winter) and drives leaf colour, falling leaves, flowers and fruit. Both are uniforms, so animating them every frame
is free:

```ts
renderer.setAnimationLoop((time) => {
  tree.growth = Math.min(1, time / 10_000); // grows in 10 s
  tree.season = time / 60_000; // a year per minute
  renderer.render(scene, camera);
});
```

→ [Growth and Season](docs/guide.md#growth-and-season) · [Leaf Palettes](docs/guide.md#leaf-palettes)

## Wind

![Three trees swaying in a strong wind](docs/images/wind.gif)

```ts
import { sceneWind } from '@casmo/tree.js';

sceneWind.set({ direction: [1, 0, -0.4], strength: 0.6 }); // 0 = calm, 1 = strong
sceneWind.burst({ x: 1, z: 0, strength: 1 }); // a local gust, e.g. an explosion or a landing helicopter
```

Every plant sways with the shared `sceneWind`, trunk, branches and leaves each by their own amount. Hanging ivy
swings, clinging ivy moves with its wall or branch.

→ [Wind](docs/guide.md#wind) · [Wind Burst](docs/guide.md#wind-burst)

## Forests

![A 400-tree instanced Forest whose trees turn to autumn towards the right](docs/images/forest.png)

A Forest draws thousands of plants of one Definition from a few instanced Variants, so 1,000 trees cost a handful of
draw calls. Each tree still looks its own, and has its own Growth and Season.

```ts
import { createForest } from '@casmo/tree.js';

const forest = createForest(lowPoly.conifer, placements, { variants: 4, seed: 1, lod: true });
scene.add(forest);

forest.season = 0.65; // every tree, each with its own shift
forest.addPlant({ id: 'new', position: [-4, 0, 0] });
```

Dress a Forest with climbers (ivy on half the trees, still instanced), turn on Detail Levels and Impostors for
10,000+ trees, or plant a hedge as a Shrub Forest.

→ [Forests](docs/guide.md#forests) · [Shrub Forests and Dressed Variants](docs/guide.md#shrub-forests-and-dressed-variants) ·
[Detail Levels](docs/guide.md#detail-levels)

## Performance

![100,000 realistic oaks to the horizon: Full trees up front, Light behind them, Impostors to the horizon, at 17 ms a frame](docs/images/performance-forest.jpg)

What fits in one 60 fps frame (16.7 ms) on a **GeForce RTX 2080** (8 GB) with a Ryzen 9 7900, Chromium WebGPU on
Vulkan, 1920 × 1080, Realistic Style. Frame time covers the CPU and the GPU until the frame is done.

| | Plants at 60 fps | Measured |
| --- | ---: | --- |
| 🌳 **Trees**: oak Forest, `lod: true` | **~100,000** | 17.1 ms at 100k · 30 draw calls · 4.8 M triangles |
| 🍂 …with `forest.season` set every frame | **~15,000** | 13.5 ms at 10k · 21.6 ms at 25k |
| 🌱 …with Growth *and* Season every frame | **~7,500** | 12.0 ms at 5k · 20.5 ms at 10k |
| 🪵 Trees without `lod` (all Full) | ~2,000 | 13,400 triangles per oak · 10 ms at 1k |
| 🌸 **Shrubs**: hydrangea Forest, `lod`, Seasons | **~30,000** | 9.1 ms at 10k · 24.2 ms at 50k |
| 🌲 **Single Plants** (`createPlant`), growing | ~200 | 7.5 ms at 100 · ~25 ms to build each |
| 🌿 **Ivy** (`commonIvy`, each on its own wall), growing | ~100 | 11.7 ms at 100 · ~65 ms to route each |

![Frame time of a realistic oak Forest from 1,000 to 100,000 trees: without lod, with lod and Impostors, and with Seasons or Growth and Seasons animated every frame](docs/images/performance.svg)

**Impostors.** With `lod`, near trees draw Full, then Light (a reduced Definition), then Impostors: camera-facing
cards baked from 12 × 12 directions that keep the tree's Season, Wind sway and lighting. A GPU compute pass picks
every tree's level each frame and cross-fades between them, so there is no per-tree CPU work. Of 100,000 oaks,
45 draw Full, 1,146 Light and 99,031 as Impostors: 4.8 M triangles instead of about 1.3 billion.

- **Memory**: about 139 MiB of atlases per Variant at the default 2048², so 555 MiB for 4 Variants;
  `impostorAtlas: { size: 1024 }` takes ~35 MiB per Variant. The bake is a one-off (well under a second here).
- **Building a Forest**: `createForest` generates its Variants in one block (~100 to 300 ms for 4 realistic oaks).
  `createForestAsync` generates them in a Worker first, so the main thread only builds the Forest (a few ms per Variant).
- **First frame**: draws every tree Full. Render once behind a loading screen and `await forest.lodReady`.
- **Growing trees are never Impostors**, so a Forest that grows draws Light trees instead (the blue bars).
- **Animating a Forest costs CPU**: `forest.season` and `forest.growth` rewrite every tree, about 0.4 µs per tree per
  frame. For 50,000+ trees, set them a few times a second, or set only the trees that change (`plant.season`).
- **Single Plants and Climbers** each have their own geometry and draw calls: past ~100, use a Forest. Ivy routes on the
  CPU when it is created; `createPlantAsync` moves that into a Worker.

Measure your own machine with `npm run perf` ([`scripts/performance`](scripts/performance/run.mjs); these numbers are
in [`results-rtx2080.json`](scripts/performance/results-rtx2080.json)).

## Effects and post-processing

![A stylized tree, a rock and a crate without (left) and with (right) the stylized Tree Effects](docs/images/effects.png)

Plants look good without any of this; only the Material Features are on by default.

- **Tree Effects** (`@casmo/tree.js/effects`): outlines, ink lines, leaf glow and colour grading on plant pixels only.
- **Scene Pipeline** (`@casmo/tree.js/scene`): a Style's suggested look for the whole scene (tone mapping,
  anti-aliasing, AO, bloom, fog, god rays) in one line.
- **Material Features**: crowns lit as one soft volume, light glowing through leaves, darker insides. Every Style sets its own;
  `withMaterialFeatures(definition, {})` turns them off.
- **Weather** (`@casmo/tree.js/weather`): Snow Cover and Wetness, or your own Tree Shader Hook.

```ts
import { createScenePipeline } from '@casmo/tree.js/scene';

const pipeline = createScenePipeline(renderer, scene, camera, { style: 'stylized' });
renderer.setAnimationLoop(() => pipeline.render()); // instead of renderer.render(scene, camera)
```

![The same scene without (left) and with (right) the stylized Scene Pipeline](docs/images/scene-pipeline.png)

→ [Tree Effects](docs/guide.md#tree-effects) · [Scene Pipeline](docs/guide.md#scene-pipeline) ·
[Material Features](docs/guide.md#material-features) · [Tree Shader Hook](docs/guide.md#tree-shader-hook) ·
[Snow Cover](docs/guide.md#snow-cover) · [Wetness](docs/guide.md#wetness)

## React Three Fiber

![Two low-poly trees rendered with React Three Fiber](docs/images/react.png)

```tsx
import * as THREE from 'three/webgpu';
import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Plant, useStyle } from '@casmo/tree.js/react';
import { commonIvy, oak } from '@casmo/tree.js/species';

function Garden({ wall }: { wall: THREE.Object3D }) {
  const realistic = useStyle('realistic'); // suspends while it loads
  return (
    <>
      <Plant style={realistic} species={oak} seed={3} position={[0, 0, -4]} />
      <Plant style={realistic} species={commonIvy} seed={7} host={{ objects: [wall] }} />
    </>
  );
}

export function App({ wall }: { wall: THREE.Object3D }) {
  return (
    <Canvas
      gl={async (props) => {
        const renderer = new THREE.WebGPURenderer(props as THREE.WebGPURendererParameters);
        await renderer.init(); // R3F v9 accepts an async renderer factory
        return renderer;
      }}
    >
      <hemisphereLight args={['#ffffff', '#6a7a4a', 1.5]} />
      <Suspense fallback={null}>
        <Garden wall={wall} />
      </Suspense>
    </Canvas>
  );
}
```

`<Plant>` (or `<Tree>`), `<Forest>`, `<Wind>`, `<ScenePipeline>` and `useStyle` cover the same features as the
vanilla API.

→ [React Three Fiber](docs/guide.md#react-three-fiber)

## No bundler? Use a CDN

![The import map example: dragging the Growth slider shrinks the trees to saplings and grows them back](docs/images/cdn.gif)

The package is plain ES modules. Map `three`, `three-mesh-bvh` and `@casmo/tree.js` in an import map and it runs from
one HTML file. Copy [`examples/cdn/index.html`](examples/cdn/index.html) to get started.

→ [Import map setup](docs/guide.md#without-a-bundler-import-map-cdn)

## Export to glTF

![An autumn low-poly tree exported as a .glb and loaded back with GLTFLoader, on a turntable](docs/images/baked.gif)

Bake any plant, climbers included, into a static `.glb` with standard materials, for Blender, Unity, Godot or
Unreal. Wind and Growth can come along as vertex data for your own shaders.

```ts
import { exportBakedPlant } from '@casmo/tree.js';

const glb = await exportBakedPlant(tree, { growth: 1, season: 0.6 }); // an ArrayBuffer
```

→ [Baked Plants](docs/guide.md#baked-plants-gltf-export) · [Using them in other engines](docs/guide.md#using-a-baked-plant-in-other-engines)

## Tree Editor

![The Tree Editor: a parameter sidebar next to a live preview of a stylized broadleaf](docs/images/editor.png)

Design trees, shrubs and climbers in the browser: start from a Species, tweak every parameter with a live preview,
sculpt single branches, try climbers on a wall, trellis or tree, and save a `.plant.json` for
`createPlant(definition)` or a `.glb`. "Copy code" gives you the snippet to paste.

**[Open the Tree Editor](https://casmo.github.io/tree.js/editor/)**, or run it locally with `npm run dev:editor`.

→ [Tree Editor](docs/guide.md#tree-editor)

## Examples

Run them with `npm install && npm run dev`, then open `http://localhost:5173/examples/<name>/`.

| | Example | What |
| --- | --- | --- |
| <img src="docs/images/example-vanilla.png" alt="" width="160"> | [`vanilla`](examples/vanilla/main.ts) | one plant in plain three.js; climbers on a wall with `?species=common-ivy` |
| <img src="docs/images/example-species.png" alt="" width="160"> | [`species`](examples/species/main.ts) | every Species in every Style |
| <img src="docs/images/example-forest.png" alt="" width="160"> | [`forest`](examples/forest/main.ts) | a 400-tree Forest |
| <img src="docs/images/example-large-forest.png" alt="" width="160"> | [`large-forest`](examples/large-forest/main.ts) | 10,000 trees with Detail Levels |
| <img src="docs/images/example-react.png" alt="" width="160"> | [`react`](examples/react/main.tsx) | React Three Fiber |
| <img src="docs/images/example-cdn.png" alt="" width="160"> | [`cdn`](examples/cdn/index.html) | one HTML file, no build step |
| <img src="docs/images/example-effects.png" alt="" width="160"> | [`effects`](examples/effects/main.ts) | Tree Effects per Style |
| <img src="docs/images/example-scene-pipeline.png" alt="" width="160"> | [`scene-pipeline`](examples/scene-pipeline/main.ts) | the Scene Pipeline per Style |
| <img src="docs/images/example-material-features.png" alt="" width="160"> | [`material-features`](examples/material-features/main.ts) | Material Features off and on |
| <img src="docs/images/example-custom-effect.png" alt="" width="160"> | [`custom-effect`](examples/custom-effect/main.ts) | your own Tree Effect |

Every query option is listed in the [guide's Examples table](docs/guide.md#examples).

## Package imports

| Import | What |
| --- | --- |
| `@casmo/tree.js` | `createPlant` (`createTree`), `createForest`, Wind, glTF export, `loadStyle`, ... |
| `@casmo/tree.js/styles/<name>` | one Style: `low-poly`, `stylized`, `realistic`, `painterly`, `whimsical`, `enchanted`, `stylized-painterly` |
| `@casmo/tree.js/species` | the 45 Species and `loadSpecies` |
| `@casmo/tree.js/effects` | Tree Effects (post-processing on plants) |
| `@casmo/tree.js/scene` | the Scene Pipeline |
| `@casmo/tree.js/weather` | Snow Cover and Wetness |
| `@casmo/tree.js/react` | React Three Fiber components |

## Development

```sh
npm install
npm run dev          # examples at http://localhost:5173/examples/vanilla/
npm test             # unit tests (Vitest)
npm run build        # library -> dist/
```

More scripts (e2e tests, the Species gallery, README media, promo videos) are in the
[guide's Development section](docs/guide.md#development). Design decisions live in [`docs/adr`](docs/adr), the
vocabulary in [`GLOSSARY.md`](GLOSSARY.md).

## License

MIT

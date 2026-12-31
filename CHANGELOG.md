# Changelog

## 2.0.0-beta.1

2.x is developed on `main`; 1.x lives on `release/v1`. So far nothing in the 1.x API is renamed or removed; what changes is marked **Breaking**. The plan:
[docs/plan-2.0.md](docs/plan-2.0.md).

- **Breaking: the Whimsical Style is removed**: its `@casmo/tree.js/styles/whimsical` entry point, the `whimsical`
  shading value, its lighting, candy-stripe bark, Snow Cover and Wetness looks and suggested Tree and Scene Effects.
  Six Styles remain; Enchanted is the one Fantasy Style. Definitions saved with `materials.shading: 'whimsical'` no
  longer parse: re-style them in another Style.
- **Bough Shading** (`materials.leaf.boughShading`, 0..1), a new Material Feature: crowns read as separate boughs, at no
  shader cost, at every Detail Level and in Baked Plants (ADR 0040). `SUGGESTED_MATERIAL_FEATURES` includes it for
  low-poly, stylized and realistic.
- **Culling** (`lod.cull`): a Forest can leave out the trees outside the view, on the GPU (ADR 0041). Off by default.
- **Breaking: three r188 or newer** is required (1.x takes r187).
- **Breaking (looks): every Style sets its suggested Material Features** (ADR 0042). `withMaterialFeatures(definition, {})`
  gives the look without them. Saved Plant Definitions keep their look.
- **Leaner Low-poly and Stylized**: the leaves of Trees are 14 to 22% smaller, so trunks and branches show. Shrubs keep their size.
- **`surfaceNormal`** in Shader Hooks: which way a leaf or puff itself faces, without Crown Normals. Snow Cover and Wetness
  read it, so they still follow each leaf.
- **Crown Outline** (`tree.crownOutline`, a Species' `crownOutline`): one shape the whole crown grows out to (ADR 0043).
- **28 Trees rebuilt from reference photos**: every Tree Species but the Walnut, which came first, has a new shape, bark and leaves, so it
  is recognisable from a distance. The same Seed grows a different tree than before, and some sizes changed (the Ash is now about 17 m).
- **Sweep** (`sweep` and `sweeps` on `tree.trunk` and on a branch level, also in a Species): long, smooth curves, as on a bonsai,
  drawn in every Style (ADR 0045). Off by default: no existing tree changes.
- **Walnut** is redesigned from a photo with it: a broad dome on a short, thick trunk, with a low skirt, about 9.5 m tall
  instead of 7 m. A given Seed grows a different walnut than in 1.x.
- Fix: at the Light Detail Level, a Tree with a Crown Outline (the Walnut) keeps its branches where the Full tree has them.
  They came out up to 1.4 m off, so trees changed shape where the levels switch.
- **Leaf Palettes on seven Trees**: Maple, Beech, Oak, Red Oak, White Oak, Cherry and Pear come in four sets of leaf colours, one
  per Seed, so a Forest of one Species turns gold, orange and red at once, and about one Beech in four is a copper beech.
  Shapes don't change. `season.leafPalettes` in the Species data; remove it to draw every tree in `season.leafColor`.
- Fix: Flowers of type `blossom` are whole from below. Half of the triangles under their petals were turned inside out, so they looked
  like dark stars. No extra triangles.
- **Drooping twigs** in Low-poly, Stylized and Painterly slant instead of folding down (ADR 0044): they are drawn as one straight
  piece, which now gets half the Species' downward gravity. Birch and Elm change most; the others with drooping twigs a little.
- **`forest.prepare(renderer, camera)`**: builds a Forest's Detail Levels and bakes its Impostors before the first render, one
  Variant per frame, instead of all at once right after it. With `createForestAsync` and `compileAsync`, a Forest appears without
  a long frame (ADR 0046).
- **`ScenePipeline.compileAsync()`**: compiles the scene's shaders for the pipeline in slices, before the first `render()`.
- Fix: `createForestAsync` no longer stalls in a hidden tab or behind slow frames: it waits at most 100 ms for a frame between steps.
- Tree Site: the forest on the home page has Growth and Season sliders, and loads without freezing the page.
- The Tree Site shows 2.x; the 1.x site moves to `/v1/`.
- Eight new Shrubs: Lavender, Boxwood, Lilac, Forsythia, Hazel, Rhododendron, Elderberry and Red Osier Dogwood.

## 1.1.0

- `createForestAsync`: `createForest` with the Variants generated before the constructor, one at a time, in a
  shared Web Worker (one per frame on the main thread without one, or with `worker: false`). With `lod` the Light
  trees are generated there too, and Dressed Variants route their Climber one per frame. It gives the identical
  Forest and is abortable with `signal`. On the main thread, the Forest itself then takes a few ms per Variant
  (ADR 0039).
- Fix: on WebGPU a Forest Variant of more than 1,024 trees keeps its instance matrices in a storage buffer, so
  leaves with Material Features no longer exceed the 16 vertex inputs and drop the frame (#168).
- Species have natural curves: a gentle Snake Twist on the trunk (or Stems) and the first branch levels, stronger
  on the gnarled olive and juniper. Realistic draws them; Low-poly, Stylized and Painterly draw a Species straight
  (a Twist needs more Sections than their triangle budgets allow), and the Fantasy Styles write their own Twist.

## 1.0.0

tree.js grows Plants: a Plant has one Habit, Tree, Climber or Shrub. **Breaking:** read
[Migrating to 1.0](docs/migrating-to-1.0.md) for every renamed name, saved-file change, look change,
hard-coded string and Tree Site / Tree Editor change.

- `createPlant` and `Plant` (`createTree` and React `<Tree>` stay as shortcuts). The general tree names become
  plant names, with no aliases.
- Plant Definitions go to Schema Version 4 with one Habit Block. v1 to v3 Definitions and pre-1.0 Species
  migrate automatically; Species get a `speciesVersion` and move to `species/<habit>/<id>.json`.
- Climbers (clinging ivy and creepers, Twiners, Scramblers) grow over a Host given at runtime, with Attachment
  Points, Clear Zones, Climber Modes and per-Strand Detail Levels, and Ride a tree.js Tree. They follow Host
  changes (Host Watch, `hostChanged`, `setHost`) with a per-Strand Re-route and a shrink-back/grow-out
  transition, in a Web Worker (`worker: false` keeps it on the main thread); `rerouting`, the `rerouted` event
  and `await plant.settled` report it; `plant.settleNow()` skips the transition. `setHost` can switch the Tree a
  Climber Rides; `plant.regrow({ seed, definition })` regrows a Tree or Shrub in place, and its riding Climbers
  replay over the new wood by themselves. `CLIMBER_MODES` lists the Climber Modes.
- Climber Sculpts (`cut`, `leaves`, `move`) address a Strand and a distance along it, are reapplied after every
  Re-route, and lie Dormant (`skeleton.dormant`) where their point is not reached.
- Shrubs: a clump of Stems on the Tree's branch levels (Rugosa Rose, Hydrangea).
- Forests of Shrubs, and Forests dressed with a Climber (Dressed Variants, `dress` and `forest.climberGrowth`),
  with the Climber in every Detail Level.
- Flowers are their own Plant part (Flower Types, Palettes and Season tracks); blossom becomes Flowers.
- New Fruit Types `pod` and `seedhead`.
- Every Style draws every Habit at real size; the Target Height option of `Style.apply` sets another size.
- Shader Hooks get the `habit` input and a `flowers` part. Effects: the opt-in part and Habit channel
  (`plantPart: true`, `pickPart`; `PLANT_PART`, `plantPartMRT`, `plantPartTexture`, `readPlantPart`, `plantPixelOf`
  for your own pipeline), so a click can tell a riding Climber from its Host Tree.
- One `bakePlant` for every Habit, with tree.js metadata and opt-in Wind and Growth attributes.
- `createPlantAsync`: `createPlant` with a Climber's first route in its Worker, abortable with `signal`.
- React: `<Plant>` takes the Climber options (`host`, `reach`, `mode`, `lod`, `watchHost`, `transition`, `worker`),
  `<Forest>` takes `dress` and `climberGrowth`.
- New dependency `three-mesh-bvh`: an import map (no bundler) needs an entry for it.
- Examples: the vanilla example shows a Climber on its Demo Host (`?species=common-ivy`, `&host=wall|trellis`,
  `&points=1`).
- Tree Editor: every Habit, Climbers on a Preview Host (Wall, Trellis, Tree, None or an own glTF) with a Climber
  panel and runtime options, a Host panel (Attachment Points and Clear Zones, with a gizmo; Settle now) and
  Climber Sculpts on Strands with their Dormant Sculpts, `.plant.json` export, autosave version 2. Tree Site: the Catalogue is at `/plants/`.

Earlier releases (0.1.0 to 0.10.0) are listed on the
[GitHub releases page](https://github.com/Casmo/tree.js/releases).

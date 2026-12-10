# Migrating to tree.js 1.0

tree.js 1.0 grows more than trees. A **Plant** has one **Habit**: Tree, Climber or Shrub. Every general
name that said "tree" now says "plant", and Plant Definitions go to Schema Version 4 with one Habit Block
([ADR 0023](adr/0023-a-tree-is-a-kind-of-plant.md), [ADR 0035](adr/0035-plant-definitions-go-to-schema-version-4-with-habit-blocks.md)).
This page lists everything an app on 0.x (up to 0.10.0) may have to change. There is no codemod: the renames
are a find-and-replace list.

In short:

1. [Renames](#1-renames): about 80 exported names, members and options. The old names are removed, with no aliases.
2. [Saved files](#2-saved-files): v1 to v3 Definitions and pre-1.0 Species load and migrate automatically. The change is one-way.
3. [Look changes](#3-look-changes): Realistic Species have natural curves. Blossom is now Flowers, and Painterly draws at real size (pass Target Height `[2, 4]` to keep the old size).
4. [Hard-coded strings](#4-hard-coded-strings): MRT channel names, `userData` keys, mesh and node names, Species URLs.
5. [Site & Editor](#5-site--editor): `/trees/` is now `/plants/`, the editor saves `.plant.json`, and the autosave is at version 2.
6. [New in 1.0](#6-new-in-10-nothing-to-migrate): additions such as `createPlantAsync`, `plant.regrow` and `pickPart`.

## 1. Renames

Every row's old name is gone from 1.0. Search your code for the left column and replace it with the right one.
The usual pattern: `Tree` becomes `Plant` and `tree` becomes `plant` (`createTreeEffects` → `createPlantEffects`).

### Core: `@casmo/tree.js`

| 0.x | 1.0 | Note |
|---|---|---|
| `Tree` | `Plant` | The class `createPlant` and `createTree` return. Its type guard is `isPlant` (see Members). |
| `TreeOptions` | `PlantOptions` | |
| `CreateTreeOptions` | `CreatePlantOptions` | Gains `host`, `mode`, `reach` and `lod` for Climbers. |
| `TreeData` | `PlantData` | |
| `TreeAttributes` | `PlantAttributes` | |
| `hashTreeData` | `hashPlantData` | |
| `TreeDefinitionError` | `DefinitionError` | Its `name` is `'DefinitionError'`. |
| `DeleteSculpt` | `CutSculpt` | The Sculpt action `delete` is now `cut` (saved files migrate). |
| `TreeStyle` | `PlantStyle` | Its `broadleaf`/`conifer` keep their names. |
| `TreeShaderHook` | `PlantShaderHook` | |
| `TreeShaderHooks` | `PlantShaderHooks` | Takes a `flowers` hook too. |
| `TreeShaderInput` | `PlantShaderInput` | `treePosition` is now `plantPosition`; new `habit` input. |
| `TreeShaderOutput` | `PlantShaderOutput` | |
| `bakeTree` | `bakePlant` | |
| `exportBakedTree` | `exportBakedPlant` | |
| `disposeBakedTree` | `disposeBakedPlant` | |
| `ExportBakedTreeOptions` | `ExportBakedPlantOptions` | |
| `ForestTree` | `ForestPlant` | |
| `ForestTreeTraits` | `ForestPlantTraits` | |

### React: `@casmo/tree.js/react`

`<Tree>` stays as a shortcut for `<Plant>` (same props).

| 0.x | 1.0 | Note |
|---|---|---|
| `TreeProps` | `PlantProps` | The prop types of `<Plant>` and `<Tree>`. |
| `useTreeStyle` | `useStyle` | A Style is one look for every Habit. |
| `preloadTreeStyle` | `preloadStyle` | |
| `ForestTreePlacement` | `ForestPlantPlacement` | |
| `TreeEffect` | `PlantEffect` | The component (`<PlantEffect>`). |
| `TreeEffectProps` | `PlantEffectProps` | |
| `CustomTreeEffect` | `CustomPlantEffect` | |
| `TreeShaderHook` | `PlantShaderHook` | |
| `TreeShaderHooks` | `PlantShaderHooks` | |
| `TreeShaderInput` | `PlantShaderInput` | |
| `TreeShaderOutput` | `PlantShaderOutput` | |

### Effects: `@casmo/tree.js/effects`

| 0.x | 1.0 | Note |
|---|---|---|
| `TREE_ID` | `PLANT_ID` | Its value changed too: `'treeId'` → `'plantId'` (see [Hard-coded strings](#4-hard-coded-strings)). |
| `TREE_MASK` | `PLANT_MASK` | Value `'treeMask'` → `'plantMask'`. |
| `TREE_NORMAL` | `PLANT_NORMAL` | Value unchanged (`'normal'`). |
| `TreePart` | `PlantPart` | Gains `'flowers'`: `'bark' \| 'leaves' \| 'fruit' \| 'flowers'`. |
| `treePartOf` | `plantPartOf` | |
| `createTreeMask` | `createPlantMask` | |
| `treeMaskMRT` | `plantMaskMRT` | |
| `treeNormalMRT` | `plantNormalMRT` | |
| `treeIdMRT` | `plantIdMRT` | |
| `treeIdOf` | `plantIdOf` | |
| `treeIdTexture` | `plantIdTexture` | |
| `readTreeId` | `readPlantId` | |
| `treeFromId` | `plantFromId` | |
| `TreeEffectInput` | `PlantEffectInput` | Field `treeId` → `plantId`. |
| `treeEffectsPass` | `plantEffectsPass` | Option `treeId` → `plantId`. |
| `TreeEffectsChannels` | `PlantEffectsChannels` | Field `treeId` → `plantId`. |
| `TreeEffectsPass` | `PlantEffectsPass` | |
| `treeOutline` | `plantOutline` | |
| `TreeOutlineOptions` | `PlantOutlineOptions` | Option `betweenTrees` → `betweenPlants`. |
| `treeColorGrade` | `plantColorGrade` | |
| `TreeColorGradeOptions` | `PlantColorGradeOptions` | |
| `treeHighlight` | `plantHighlight` | |
| `TreeHighlightOptions` | `PlantHighlightOptions` | |
| `SUGGESTED_TREE_EFFECTS` | `SUGGESTED_PLANT_EFFECTS` | |
| `TreeEffectsSettings` | `PlantEffectsSettings` | |
| `CustomTreeEffect` | `CustomPlantEffect` | Its `channels` take `plantId`. |
| `CustomTreeEffectOptions` | `CustomPlantEffectOptions` | |
| `TreeEffectName` | `PlantEffectName` | |
| `TreeEffectPlace` | `PlantEffectPlace` | |
| `LiveTreeEffect` | `LivePlantEffect` | |
| `applyTreeEffects` | `applyPlantEffects` | |
| `createTreeEffects` | `createPlantEffects` | |
| `TreeEffects` | `PlantEffects` | |
| `TreeEffectsChoice` | `PlantEffectsChoice` | |
| `TreeEffectsOptions` | `PlantEffectsOptions` | Option `treeId` → `plantId`. |

`/scene`, `/weather`, `/species` and the seven `/styles/*` entry points removed no export. Their tree-named
members and options are in the next table.

### Members, options and fields

| 0.x | 1.0 |
|---|---|
| `tree.isTree` | `plant.isPlant` |
| `forest.addTree(placement)` | `forest.addPlant(placement)` |
| `forest.removeTree(tree)` | `forest.removePlant(plant)` |
| `forest.treeAt(intersection)` | `forest.plantAt(intersection)` |
| `forest.trees` | `forest.plants` |
| `ForestVariant.trees` | `ForestVariant.plants` |
| Shader hook input `treePosition` | `plantPosition` (a Climber's is its Rooting Point) |
| `treeId` option of `createTreeEffects`, `treeEffectsPass`, `createScenePipeline` and React `<ScenePipeline>` | `plantId` |
| `treeId` field of the effect input and of a custom effect's `channels` | `plantId` |
| `treeEffects` option and setting of the Scene Pipeline (`ScenePipelineChoice`, `ScenePipelineSettings`, `<ScenePipeline treeEffects>`) | `plantEffects` |
| `betweenTrees` (outline option) | `betweenPlants` |
| `pick()` of `TreeEffects` / `ScenePipeline`: `Tree \| ForestTree` | `pick()` of `PlantEffects` / `ScenePipeline`: `Plant \| ForestPlant` |
| `highlighted: (Tree \| ForestTree)[]` | `highlighted: (Plant \| ForestPlant)[]` |

### Names that stay tree names

These are kept on purpose. They name the Tree Habit, not every Plant:

| Name | In 1.0 |
|---|---|
| `createTree` | A shortcut for `createPlant`, typed to return a Tree. |
| React `<Tree>` | A shortcut for `<Plant>`. |
| `TreeDefinition`, `TreeDefinitionInput` | Now a Plant Definition **narrowed to Habit Tree** (`habit: 'tree'` plus the `tree` Habit Block). For "any Plant" use `PlantDefinition` / `PlantDefinitionInput`. |
| `TreeSkeleton` | The Tree's skeleton (`habit: 'tree'`), one of `PlantSkeleton`. |
| `TreeForm`, the Species and React `form` | A Tree's Form (broadleaf or conifer). |
| The Style's `broadleaf` and `conifer` | The Style's generic Trees. |
| `TrunkDefinition`, `BranchLevelDefinition`, `RootsDefinition`, `DEFAULT_ROOTS`... | The Tree's shape. |
| The package name, the `treejs` glTF extras key, material names `'tree.js bark'`..., storage keys, `window.treeEditor`/`window.treeSite` | The brand. |
| The glossary terms Tree Effect, Tree ID, Tree Shader Hook, Tree Editor, Tree Site | Prose and headings; the code names changed as above. |

### Type changes without a rename

- `PlantDefinition` is a union over the Habits. Narrow it on `definition.habit` before reading a Habit
  Block. `createPlant`, `parseDefinition`, `extendDefinition`, `Style.apply` and `loadSpecies` keep the Habit
  in their return types, so `createPlant(lowPoly.broadleaf)` is known to be a Tree.
- `Sculpt` is the union of every Habit's Sculpts (`TreeSculpt`, `ShrubSculpt`, `ClimberSculpt`).
- `SpeciesDefinition` is a union per Habit (`TreeSpeciesDefinition`, `ShrubSpeciesDefinition`, `ClimberSpeciesDefinition`).
- `PlantPart` and every per-part object (`PlantShaderHooks`, Snow Cover and Wetness `strength`) have a `flowers` key.
- `ForestLodOptions.lightDefinition` is a `DefinitionPatch`, so its shape fields go under `tree` (see below).

## 2. Saved files

### Plant Definitions: Schema Version 4

A v4 Definition has a required `habit` and exactly one **Habit Block** named after it. The shared look
(`leaves`, `fruit`, `flowers`, `materials`, `season`, `wind`, `variation`...) stays at the top level. A Tree's
shape and Sculpts move into the `tree` block:

```text
v3                                    v4
{                                     {
  "schemaVersion": 3,                   "schemaVersion": 4,
                                        "habit": "tree",
  "trunk": { ... },                     "tree": {
  "branches": [ ... ],                    "trunk": { ... },
  "roots": { ... },                       "branches": [ ... ],
  "sculpts": [                            "roots": { ... },
    { ..., "action": "delete" }           "sculpts": [{ ..., "action": "cut" }]
  ],                                    },
  "leaves": { ... },                    "leaves": { ... },
  "season": { "blossom": [...],         "flowers": { "type": "blossom" },
              "blossomColor": "#fff" }, "season": { "flowers": [...], "flowerColor": [...] },
  "styleScale": 0.3                   }
}
```

- **Old files migrate automatically.** `parseDefinition`, `fetchDefinition`, `extendDefinition`,
  `createPlant`/`createTree`, `createForest`, `Style.apply` and the Tree Editor's import read Schema
  Versions 1 to 4, and 1.0 keeps reading them. The v3 → v4 step sets `habit: 'tree'`, moves `trunk`,
  `branches`, `roots` and `sculpts` into `tree`, renames the Sculpt action `delete` to `cut`, turns
  `season.blossom`/`blossomColor` into Flowers of type `blossom` (a blossom track that is zero all year gives
  no Flowers), and drops `styleScale` while keeping the lengths stored next to it.
- **A v3 file that already has `habit` or `tree` is refused** (it is neither v3 nor v4).
- **A v4 Definition refuses the old fields**: `styleScale`, `season.blossom`, `season.blossomColor`, and a
  `trunk`/`branches`/`roots`/`sculpts` at the top level.
- **One-way.** 1.0 writes only v4. 0.x refuses a v4 file with its existing error ("newer than this version of
  @casmo/tree.js supports (3); upgrade the library"). There is no v3 export: v3 cannot hold Flowers or the
  other Habits.

### Definitions and patches in code

A Definition written out in code is v4 too: add `habit` and put the shape in its block. The same goes for
patches (`extendDefinition`, the `overrides` of `Style.apply`, `ForestLodOptions.lightDefinition`):

```ts
import { createPlant, extendDefinition } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
import lowPoly from '@casmo/tree.js/styles/low-poly';

// 0.x: createTree({ schemaVersion: 3, trunk: { length: 6 } })
const bare = createPlant({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 6 } } }, { seed: 1 });

// 0.x: extendDefinition(lowPoly.conifer, { trunk: { length: 9 } })
const tallPine = extendDefinition(lowPoly.conifer, { tree: { trunk: { length: 9 } } });

// 0.x: lowPoly.apply(oak, { branches: [...] }); the look (leaves, season...) stays at the top level
const sparseOak = lowPoly.apply(oak, { tree: { trunk: { length: 4 } }, leaves: { count: 6 } });
```

### Species: Species Version 1 and new URLs

- Every Species has `habit` and `speciesVersion: 1`. A Species without `speciesVersion` is pre-1.0 data:
  `loadSpecies`, `Style.apply` and the new `parseSpecies` migrate it (missing `habit` = `'tree'`, blossom →
  Flowers, as for Definitions). An invalid Species throws a `SpeciesError` naming the field.
- The Species JSON files moved into Habit folders. The public URL
  `@casmo/tree.js/species/<id>.json` is now **`@casmo/tree.js/species/<habit>/<id>.json`**, for example
  `species/tree/oak.json` or `species/climber/common-ivy.json`. The named exports, `SPECIES_NAMES` and
  `loadSpecies(name)` are unchanged; ids stay unique across Habits.
- `speciesNames(habit)` and `SPECIES_HABITS` list the Species of one Habit, now that the collection holds
  Climbers and Shrubs as well.

### Baked Plants

The baked root's `userData` (glTF node extras) was `{ seed, growth, season }`. It is now `BakedPlantData`:
`{ treejs, schemaVersion, habit, species, seed, growth, season, host, hostGrowth, windAttributes, growthAttributes }`,
where `treejs` is the tree.js version and `schemaVersion` the Schema Version of the Definition the Plant was
built from (4). See [Hard-coded strings](#4-hard-coded-strings) for the node and mesh names.

## 3. Look changes

Update your screenshots and golden hashes once for these. Everything else draws exactly as in 0.10.0.

- **Trees without Flowers are unchanged.** The shared back end, the rename and the new Habits keep their
  geometry byte for byte in every Style except Realistic and Painterly (next points).
- **Realistic Species curve.** The Species got natural curves: a gentle Snake Twist on the trunk (or a
  Shrub's Stems) and the first branch levels, stronger on the gnarled olive and juniper. Realistic draws it,
  so every Realistic Species grows new geometry. Low-poly, Stylized and Painterly draw a Species straight, as
  before (a Twist needs more Sections than their triangle budgets allow); the Fantasy Styles write their own Twist.
- **Painterly draws at real size.** 0.x Painterly shrank every Species to 2–4 m and recorded `styleScale`
  ([ADR 0013](adr/0013-painterly-compresses-tree-heights.md)). In 1.0 every Style draws every Habit at real
  size ([ADR 0028](adr/0028-every-style-draws-every-habit-at-real-size.md)), so a Painterly oak is about 15 m
  tall again. To get the old size back, for example in a top-down (tycoon) game, pass the Target Height
  `[2, 4]`: it gives the same tree as 0.x, byte for byte. `{ scale }` scales by a factor instead.
  Painterly's own `broadleaf` (3 m) and `conifer` (3.5 m) keep their hand-made sizes.

  ```ts
  import { oak } from '@casmo/tree.js/species';
  import painterly from '@casmo/tree.js/styles/painterly';

  const smallOak = painterly.apply(oak, undefined, { targetHeight: [2, 4] }); // the 0.x Painterly oak
  ```

  A Painterly Definition saved by 0.x already stores its small lengths, so it stays small. Do not give it a
  Target Height again: every Target Height scales.
- **Blossom is Flowers.** 0.x blossom recoloured the leaves. In 1.0, Flowers are their own Plant part with
  their own meshes (`plant.flowers`), Flower Types and Palettes
  ([ADR 0026](adr/0026-flowers-are-their-own-plant-part.md)). Every Definition or Species with blossom
  becomes Flowers of type `blossom`. The flowering Species now bloom with their own Flower Type: almond,
  apple, cherry, peach, pear and plum `blossom`, baobab `cup`, chestnut and teak `spike`, maple `umbel`,
  olive `raceme`. The Stylized Style's `broadleaf` blossoms too. Flowers show in the Light Detail Level and
  tint Impostors, take Snow Cover and Wetness, and are counted in the effects mask and Tree ID like leaves.
  Hide them with `plant.flowers.visible = false`.

## 4. Hard-coded strings

If your app spells any of these out instead of using the constant, change the string:

| What | 0.x | 1.0 |
|---|---|---|
| Tree ID MRT channel (`PLANT_ID`) | `'treeId'` | `'plantId'` |
| Mask MRT channel (`PLANT_MASK`) | `'treeMask'` | `'plantMask'` |
| Normal MRT channel (`PLANT_NORMAL`) | `'normal'` | `'normal'` (unchanged) |
| Part and Habit channel (`PLANT_PART`, opt-in) | none | `'plantPart'` |
| Material tag read by the effects mask | `material.userData.treePart` | `material.userData.plantPart`, values `'bark' \| 'leaves' \| 'fruit' \| 'flowers'`; materials also carry `userData.plantHabit` |
| The Plant object's `name` | `'Tree'` | `'Plant'` |
| Baked root node name without a Definition `name` | `'Tree'` | `'Plant'` |
| Baked mesh names | `wood`, `leaves`, `fruit` | `wood`, `leaves`, `fruit`, `flowers`; a Climber's are `strands`, `climberLeaves`, `climberFruit`, `climberFlowers`. Each mesh has `userData.plantPart` (`'wood' \| 'leaves' \| 'fruit' \| 'flowers'`). A riding Climber is a child group of its baked Tree, named after its Definition. |
| Baked root `userData` / glTF extras | `{ seed, growth, season }` | `BakedPlantData` (see [Saved files](#baked-plants)) |
| Definition error | `name` `'TreeDefinitionError'`, message `Invalid Tree Definition: ...` | `name` `'DefinitionError'`, message `Invalid Plant Definition: ...` |
| Species JSON URL | `species/<id>.json` | `species/<habit>/<id>.json` |
| Sculpt action | `'delete'` | `'cut'` |

These do **not** change: the glTF material extras key `treejs`, the material names (`'tree.js bark'`,
`'tree.js leaves'`, ...), the storage keys and the `window.treeEditor`/`window.treeSite` globals.

## 5. Site & Editor

### Tree Site

- The Catalogue moved from `/trees/` to **`/plants/`**, and each Species Page from `/trees/<id>/` to
  `/plants/<id>/`. Every old URL is a small page that forwards to the new one, keeping the query (Style,
  Viewer settings, filters) and the hash. Old thumbnail image URLs (`/trees/thumbnails/*.jpg`) are not
  forwarded: link to `/plants/thumbnails/` instead.
- The Catalogue groups the Species by Habit (Trees, Climbers, Shrubs), with a Habit filter (`?habit=tree,shrub`).
- The site publishes each Species' JSON at `species/<habit>/<id>.json`, the same path as the package.
- The remembered Style (`tree-site:style`) is kept.

### Tree Editor

- **Export JSON** saves `<name>.plant.json` (`plant.plant.json` without a name) at Schema Version 4. The
  editor still opens a `.tree.json` and any `.json`; older Schema Versions migrate on open.
- The Baked export is `<name>.glb`.
- The Sculpt tool "Delete" is now **"Cut"**.
- **Copy code** uses `createTree`/`<Tree>` for a Tree and `createPlant`/`<Plant>` for the other Habits.
- **Autosave** (`tree-editor:autosave`, key kept) is written as wrapper `version: 2` and checked on load. A
  0.x autosave (version 1 or unversioned) still loads, and its Definition migrates. An autosave the editor
  cannot read (a newer or unknown version, broken JSON, an invalid Definition) is moved to
  `tree-editor:autosave:kept`, never overwritten, and the editor starts fresh with a notice.
- The autosave also keeps a Climber's Preview Host, its Attachment Points, the Clear Zones, Climber Mode, Reach limit and Follow Host Season beside the
  Definition (an own glTF Preview Host is in IndexedDB, database `tree-editor`). None of them is ever saved in
  `.plant.json`.
- Editor links (`?start=<species>/<style>`, `seed`, `growth`, `season`) are unchanged.

### Examples

The development examples renamed their URL parameters: `?treeEffects=` is `?plantEffects=`, and
`?view=treeId` is `?view=plantId`. The vanilla example's new `?host=wall|trellis` and `?points=1` put a Climber
on its Demo Host.

### Import maps (no bundler)

1.0 depends on `three-mesh-bvh` (the Host queries of Climbers). A page that loads the library through an import
map needs an entry for it too, e.g. `"three-mesh-bvh": "https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.10.0/src/index.js"`
(see the README's CDN example). Bundlers install it with the package.

## 6. New in 1.0 (nothing to migrate)

These are additions; no 0.x code has to change for them. See the README for each.

- `createPlantAsync(definition, options)`: `createPlant` with a Climber's first route off the main thread.
- On `Plant`: `settleNow()`, `settled`, `rerouting`, `hostChanged()`, `setHost()` and the `rerouted` event for
  Climbers; `regrow({ seed, definition })` for Trees and Shrubs (riding Climbers follow by themselves); `version`.
- `CLIMBER_MODES`: the Climber Modes (`auto`, `climb`, `trail`).
- `@casmo/tree.js/effects`: the opt-in part and Habit channel, `plantPart: true` with `pickPart`, and for your
  own pipeline `PLANT_PART`, `plantPartMRT`, `plantPartTexture`, `readPlantPart` and `plantPixelOf`.
- React: Climber props on `<Plant>` (`host`, `reach`, `mode`, `lod`, `watchHost`, `transition`, `worker`) and
  `dress`/`climberGrowth` on `<Forest>`.

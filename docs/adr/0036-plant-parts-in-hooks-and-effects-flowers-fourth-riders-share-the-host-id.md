# Flowers are the fourth part in hooks and effects; a riding Climber shares its Host's Plant ID

Research for [Research: do Shader Hooks, Tree Effects, Tree ID and Highlight work on plant parts](https://github.com/Casmo/tree.js/issues/196) found that Strands, Stems and Climber leaves work in hooks and effects for free as bark and leaves. Two things do not: Flowers, because the part list `bark | leaves | fruit` is written out by hand in several places, and a Climber riding a Host Tree. Decided in [Plant parts in Shader Hooks, Tree Effects, Tree ID and Highlight](https://github.com/Casmo/tree.js/issues/203):

- **`flowers` is a fourth `PlantPart` everywhere at once**: hook stacks, the effects mask, Snow Cover and Wetness per-part strengths and fields, and React `<SnowCover>`/`<Wetness>`. Defaults: Snow 1.0 (petals hold snow like leaves, so Hydrangea's winter heads get capped) and Wetness 0.5 (like fruit). Enchanted frost treats Flowers as leaves.
- **Mask**: Flowers count as plant pixels (`r`) and as leaves (`g`), so Leaf Glow covers them. The mask format stays as ADR 0009 fixed it.
- **Impostors** get a third part weight, `flowers`, taken from the flower rank, so `flowers` hooks reach far Plants ("near or far" holds).
- **Strands and Stems stay `bark`, Climber leaves stay `leaves`**: no new parts. Instead the hook input gets a constant **`habit`** (Tree / Climber / Shrub), so a scene-wide hook can shade ivy apart from the trunk it climbs.
- **Snow on wall ivy**: clinging leaves get a per-Species **Leaf Lift**, tilting up and away from the Host by a little with some jitter. A snowy wall then gets a light dusting at the default slope, with no change to Snow Cover.
- **`plantPosition`** (formerly `treePosition`) is always the Plant's Rooting Point, standalone and in a Forest, documented as "where the plant roots". Ground Tint is off for Climbers. Shrubs keep it.
- **`season` and `growth`** given to a Climber's hooks are the values it is drawn with: its effective Season (the Host's unless overridden) and its effective Growth (capped by the Host's, and multiplied by the Forest's Climber Growth when in a Forest).
- **Dressed Variants** use the Forest's Style and the Forest's hooks. There is no separate Style or hook set per dressing; `habit` tells the two apart.
- **Plant ID**: a Climber riding a Host Tree **shares the Host's ID everywhere** (standalone, Forest, Impostor), so it is picked, highlighted and outlined with its tree, with one clean silhouette. Outline selection of a Host includes its riding Climbers. Climbers on other Hosts and Shrubs get their own ID. The marker is `isPlant` (ADR 0023); a riding Climber carries it but resolves to its Host's ID.

## Considered Options

- **A flower bit in the mask's alpha**: rejected, it changes the mask format ADR 0009 kept fixed.
- **`strands`/`stems` as their own parts**: more stacks and strengths for little gain; `habit` gives the same control.
- **Accept bare wall ivy, or a per-Habit snow slope**: the first looks wrong in a snow scene, and the second complicates Snow Cover for one case that Leaf Lift fixes at the source (and Leaf Lift also looks more natural in sunlight).
- **`plantPosition` = Host base for riding Climbers**: tree-relative hooks would treat ivy as part of its tree, but the meaning would then differ by Host.
- **Own ID for a riding Climber** (optionally linked to its Host in the registry): ivy could be picked on its own, but highlighting the Host would leave the ivy untinted with a ring around every patch, and `betweenTrees` would ink every patch. In Forests and Impostors a shared ID is forced anyway, so sharing everywhere keeps behaviour the same at every distance.

## Consequences

The ivy on a tree cannot be picked or highlighted apart from its Host. An app that needs that must use a non-Tree Host. ADR 0035's `plantPosition` note resolves to the Rooting Point.

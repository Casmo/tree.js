# Flowers are their own plant part

Climbers and Shrubs need real flowers: rose cups, ivy umbels, wisteria racemes. Today a tree's blossom only recolours its leaves, which cannot give a flower its own shape, size, pose or timing. So **Flowers are a fourth part** next to wood, leaves and Fruit, built the way Fruit is (ADR 0006): a mesh and material of their own, and their own random stream so that a Plant without Flowers stays byte-identical. They belong to the look that every Habit shares (ADR 0023), so **Trees gain them too**, and the blossom leaf recolour is retired in the 1.0 break as part of the one-time Tree re-baseline. Cherry, apple, almond and the other blossoming Species get a Flower Type.

- **Flower Type**: blossom, cup, umbel, raceme, spike and head all ship in the first release. The Flower Type sets the pose: blossom, cup and umbel face out or up, raceme hangs, spike and head stand. Each Style decides how to draw each Flower Type.
- **Season**: the Season Profile gets independent flower amount and flower colour keyframe tracks, shaped like the Fruit tracks. They may wrap across the year's end, and repeat bloom is simply several peaks. Each Flower opens and drops in rank order. **Flower Palettes** (picked by Seed, like Leaf Palettes) let one Definition bloom in several colours. Fruit is not derived from Flowers: it keeps its own tracks.
- **Growth**: Flowers only appear on fully grown twigs, from a **Flowering Growth** that each Species sets (default about 0.6, before Fruit). On a Climber they only sit on adult strands, the far and upper part of a strand past its juvenile part.
- **Placement and Wind**: Flowers sit on the outermost twigs (Trees, Shrubs) or along the adult part of a strand (Climbers), and they ride their twig in the Wind as Leaves do (ADR 0020). A raceme gets a little extra pendulum sway.
- **Detail Levels**: the Light level keeps about half of the Flowers (a stable pick) and draws them coarser, as with Fruit. Impostors bake no flower geometry: the leaf texel's blossom rank becomes a flower rank that tints a far Plant with its flower colour as its Flowers open.
- **Everything else, like Fruit**: Flowers are carried through Bake, Tree Effects, Tree ID and Highlight, and Tree Shader Hooks (a `flowers` target, so Snow Cover and Wetness reach them). The Tree Editor and the Viewer get a Flowers toggle.

## Considered Options

- **Keep blossom as recoloured leaves**: cheapest, but no flower shapes, and racemes and roses would be impossible.
- **Flower cards in the leaves mesh**: no new mesh, but Flowers would inherit leaf textures, alpha cut-out and leaf-only effects, the same reason Fruit got its own mesh.
- **Keep the leaf recolour beside the Flower part**: two ways to bloom to maintain. The recolour survives only where it is cheap and right: the Impostor tint.
- **Fruit grows where Flowers were, with a lag**: botanically neat, but hard to tune and to keyframe. Independent tracks handle ivy (autumn flowers, winter berries) and repeat roses alike.
- **Bloom windows instead of keyframes**: easier to author, but a different shape from every other Season track.
- **Baking Flower geometry into Impostors**: more faithful far away, but heavier and a new texel layout, for flowers that are a few pixels in size.

## Consequences

`Plant`, `Forest` and Baked exports gain a Flowers mesh, which is public API. The Season Profile's `blossom` and `blossomColor` are replaced by flower tracks and Flower Palettes in the 1.0 Definition schema, so every blossoming Species is re-tuned and re-baselined once.

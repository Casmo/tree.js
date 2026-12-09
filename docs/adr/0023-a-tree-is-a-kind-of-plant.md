# A Tree is a kind of Plant, and 1.0 renames the API to match

Climbers (ivy, Virginia creeper, climbing roses) and a Shrub are joining tree.js, with more plant kinds to follow. We make **Plant** the umbrella concept: every Plant has one **Habit** (Tree, Climber or Shrub), and a tree is simply a Plant with Habit Tree. A Plant Definition is a look shared by every Habit (leaves, bark, flowers, Fruit, colours, Season Profile) plus one shape block for its Habit; a Tree Definition is the Plant Definition with Habit Tree. Each Habit has its own skeleton builder (the Climber's takes a Host) feeding the shared back end: Growth, Season, Wind, materials, Tree Shader Hooks, Bake and the Forest machinery are already attribute-driven and work for any Plant (see the tree-specific audit on branch `research/tree-specific-audit`). How a Climber clings, twines or scrambles is a Species setting, not a Habit.

Because this lands right before 1.0, we make a **clean break** rather than carry tree names forever: every general API takes plant names (`createPlant`, `Plant`, `isPlant`, `PlantDefinition`, `PlantStyle`, the effects such as `plantHighlight` and `PLANT_ID`, `bakePlant`, `<Plant>` in React, and so on) and the old tree names are **removed in 1.0**, with a migration guide instead of deprecated aliases. `createTree` stays only as a shortcut that creates a Plant with Habit Tree; there is no separate Tree class. Species remain one concept with a Habit field (absent means Tree); their data moves to `src/species/data/trees/`, `climbers/` and `shrubs/`, behind one catalogue API filterable by Habit, and the Tree Editor and Tree Site group Species by Habit.

A Style stays one look for all Habits: it splits into a shared look part and a per-Habit detail part (for trees, today's trunk and level detail and Twist recipes). A Habit may ship before every Style supports it, falling back to a default Style for the rest (which one is decided with the Styles for plants).

Existing trees may change slightly for 1.0 if the shared back end needs it: snapshot and hash baselines are re-baselined once. Saved Tree Definitions still load without a schema migration, because a missing Habit means Tree. (Superseded by ADR 0035: 1.0 needs Schema Version 4 and a v3 → v4 migration.)

## Considered Options

- **Plants as siblings of Trees**: keeps Tree untouched, but every runtime feature (effects, Bake, Forest, React) would need a second code path or a shared base anyway, and "is ivy a Tree?" would be answered differently in each.
- **Climbers and Shrubs as Trees with extra parameters**: no new concept, but a host, cling and many Stems would bloat the Tree Definition with fields that mean nothing for most of its users, and it would not scale to later plant kinds.
- **Keep tree names with deprecated aliases through 1.x**: gentler for current users, but freezes a misleading vocabulary into the 1.0 API; while still in beta a one-time rename is cheapest.
- **Separate catalogues for tree and plant Species**: considered, then replaced by one catalogue filterable by Habit with per-Habit folders, so the 1.0 structure fits every later Habit the same way.
- **Byte-identical trees through the change**: safest, but ties the shared back end to every tree quirk; a single re-baseline at 1.0 was preferred.

# A Shrub is a clump of Stems on the Tree's branch levels

The Plant foundation (ADR 0023) needs a non-climbing Habit to prove it. Two Shrub Species ship first: **Rugosa Rose** (every Season track with existing types: leaf-out, cup Flowers with repeat bloom, red hips as Fruit, autumn colour, bare winter; it shares leaves, Flowers and hips with the climbing rose) and **Hydrangea** (mophead, head Flowers). A Shrub gets **its own shape block and skeleton builder**, but only its ground part is new: it grows a clump of many thin **Stems** from the ground with no trunk, no Root Flare and no Roots, fanning out and arching under gravity, and then hangs the **existing branch levels** on them (Tip Branches, Twist, leaves, Flowers, Fruit), so everything above the clump is the Tree's machinery.

- **Shape block**: Stem count range, clump radius at the ground, fan angle, arch (gravity) and length variation. The outline reuses **Crown Shape Curves** (ADR 0004), so Stems and branches fit a mound (rose) or a ball (Hydrangea) the way a Tree's crown does. The word stays Stem; there is no separate "cane".
- **Growth**: Stems sprout **staggered** across Growth, each from a Seed-picked start, so a young Shrub is a sparse tuft and an adult a dense mound; this stays deterministic per Seed and driven by the shared Growth attributes, with no re-generation.
- **Wind and Sculpts**: a Shrub's Stems are thin and sway from the ground like branches, not stiff like a trunk. A Shrub has no Host, so it is Seed-bound like a Tree and Sculpts work on it unchanged (ADR 0003).
- **Hydrangea's winter heads** are not a new part or Fruit Type: its flower colour track fades to a papery brown and its flower amount stays up through winter, so the same Flowers (ADR 0026) stay on the bare Stems until spring.
- Rose prickles are out of scope.

## Considered Options

- **A Tree with many Stems** (`stems: 12`, flare and Roots off): least new code, but ruled out by ADR 0023 (Shrub fields would bloat the Tree Definition), and its Stems would behave like little trunks: stiff, flared, all starting together.
- **A wholly new shrub generator** (cane-by-cane basal renewal with its own branching rules): truest to botany, but it would duplicate the branch levels, Tip Branches, Twist and the placement of leaves, Flowers and Fruit that Trees already do well.
- **Form from Stem fan and arch only, no outline curve**: more organic, but hard to steer into a clean mound or ball.
- **All Stems growing together**: simpler, but a young Shrub would look like a shrunk adult.
- **Dried Hydrangea heads as a Fruit Type**: a part type to build only for a different colour; the Season tracks already cover it.
- **Boxwood or Lavender as the shrub**: Boxwood barely changes across Season and proves little; Lavender needs a new needle-like Leaf Type.

## Consequences

The branch-level builder must accept Stems from any skeleton builder, not only from the Tree's trunk. Staggered Stem sprouting adds a per-Stem Growth start to the skeleton. Hydrangea's Season Profile is the first whose flower amount wraps through winter.

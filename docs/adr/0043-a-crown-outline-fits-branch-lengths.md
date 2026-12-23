# A Crown Outline fits branch lengths to one shape

The walnut's reference photo has a crown that ends on one clear shape: a broad dome with a low skirt. The Crown Shape curves (ADR 0004) set lengths and angles per branch level, relative to the parent, so where the twigs end is the sum of three levels of chance; tuning them for one outline is slow and holds for some Seeds only.

`tree.crownOutline` (a Species' `crownOutline`) describes that shape: a height, a radius and a curve of the radius from the ground to the top. After a branch has grown, it is made longer or shorter (0.35 to 1.6 times) so that it, with what its deeper levels still add, ends on the outline; `strength` blends with its own length. The outline is scaled with the Seed's trunk length, so tall individuals stay tall, and with a Target Height.

Only lengths change. Angles, bends and random draws are untouched, so branch paths stay stable (ADR 0003) and a Tree without the field is what it was, bit for bit.

## Considered Options

- **Cutting off or hiding what sticks out**: leaves stumps and gaps, and never fills a hollow.
- **Growing towards points spread in a volume (space colonisation)**: gives the best fit, but replaces the branch levels that the Definition, the editor, Sculpts and Growth are built on.
- **Bending branches to the outline as well**: changes the character of a Species' branching; lengths alone were enough for the walnut.

## Consequences

It is a solid of revolution, so a lopsided crown still comes from the Seed. Trees only, for now.

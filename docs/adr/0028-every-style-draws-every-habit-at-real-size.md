# Every Style draws every Habit, at real size

Climbers and Shrubs (ADR 0023) need a look in every Style. **All seven Styles support Tree, Climber and Shrub in 1.0.** The fallback Style that ADR 0023 allowed is kept only for Habits added later, and it is **Realistic**, the most neutral look.

**Painterly no longer shrinks plants.** ADR 0013 made Painterly map every tree into 2–4 m. That rule fits no Shrub (a 1.5 m rose would be clamped *up* to 2 m) and no Climber (its size is its Host's), and it was the only Style that set a size. In 1.0 every Style draws every Habit at real size; this **supersedes ADR 0013**. In its place, **Target Height** is an opt-in option of `Style.apply` for any Style and Habit. It takes either a height range, into which the catalogue's real heights are mapped linearly while keeping their order (today's Painterly mapping, now asked for), or a plain scale. It writes the scaled lengths into the Definition, so nothing changes at runtime. A Shrub is mapped by its height, and a Climber's Reach and strand thickness scale by the same factor. `styleScale` is dropped. Old Definitions that carry it load at their stored, already small lengths, and the migration guide tells tycoon apps to ask for `[2, 4]`.

How each Style draws the new Habits:

- **Leaves**: every Style draws a Climber with its own leaf look for that Leaf Type, the same shapes and textures as on its Trees (low-poly clumps, stylized and whimsical puffs, realistic and enchanted cards, painted sprays). On a Climber the count is per metre of adult Strand rather than per terminal twig, calibrated per Style. On clinging parts, leaves face out from the Host and lie close to it like shingles: cards lie nearly flat, and puffs and clumps sit half sunk against the surface so they don't float. On free parts they hang and turn to the light as on twigs. Shrubs carry the Tree's branch levels, so their leaves are drawn as on Trees.
- **Leaf Masses** (Painterly, Stylized Painterly; ADR 0014): on a Climber they are flattened cushions that hug the Host. Each one is wide along the surface, shallow off it, and has its normals bent outward from the Host, so a wall of ivy is lit as a few soft shapes. Where Strands hang free the masses are narrow and drooping. Shrubs use Leaf Masses unchanged.
- **Twist** (Fantasy Styles, Stylized Painterly; ADR 0017/0018): Shrubs take the recipe on their Stems and branch levels, as Trees do on their trunk and branches. On a Climber, **cling wins**. A clinging segment stays on the surface (a Snake may wander sideways along it, never off it). Free parts take the Twist fully: hanging and trailing Strands, Strands strung through the air between Attachment Points, and side shoots. So Whimsical ivy hangs in corkscrew curls and Enchanted ivy snakes through the air.
- **Per-Habit detail**: a Style's shared look (shading, bark, leaf, Flower and Fruit looks, colours) applies to every Habit. Shrub Stems use the first branch-level detail, and a Shrub has no Root or flare detail. A Climber has one Strand entry per Style (sides, sections per metre), with side shoots one step coarser and the extra Sections that Twist needs on twisted free parts (ADR 0015/0016).
- **Colours**: a Fantasy Style writes its Leaf Palettes, Season leaf colours, bark colour (Strands and Stems too) and, for Enchanted, Inner Glow onto Climbers and Shrubs as onto Trees. Stylized Painterly keeps the Species' colours.

## Considered Options

- **Ship Climbers and Shrubs in three Styles first, falling back to Realistic**: less work up front, but the map's scope is "everything Trees support", and a Style that silently draws ivy in another look surprises users.
- **Keep Painterly's compression for Trees and give Shrubs a proportional floor**: keeps ADR 0013, but needs special rules per Habit, gives nothing to Climbers, and keeps the only Style that changes size.
- **Target Height at runtime (on `createPlant`) or as a Definition field**: rejected in favour of an option of `apply`. A runtime scale would need detail and leaf sizes re-derived on every create, and a Definition field adds a value every editor and Definition must carry (the reason ADR 0013 rejected it).
- **No Twist on Climbers / Twist on clinging segments too**: the first makes Fantasy ivy only a recolour; the second lets clinging Strands loop off the wall, so they no longer cling.
- **Individual painted cards or round tree Leaf Masses on Climbers**: cards lose Painterly's "few painted shapes" read, and round masses stick out of a wall like bubbles.
- **Flat leaf shapes instead of puffs and clumps on Climbers**: would need a climber-only leaf look per Style; half-sunk puffs keep one leaf look per Style and Leaf Type.
- **Species colours or no Inner Glow for Climbers in Fantasy Styles**: would make "ivy in Whimsical" a plain green plant next to candy-coloured trees.

## Consequences

Every Painterly Tree grows back to real size in 1.0: snapshots re-baseline (once, per ADR 0023), and Painterly's own broadleaf and conifer Definitions keep their hand-sized lengths. The Tree Editor's Style switch no longer changes size, and it gets a Target Height control on apply. The Style look tables gain per-Habit entries (Shrub Stem, Climber Strand, per-metre leaf counts). The Climber builder must tell clinging from free segments, both for Twist and for how leaves sit.

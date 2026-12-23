# tree.js

A three.js library that generates trees procedurally in different Styles, plus a Tree Editor to design them.

## Language

**Plant**:
Anything tree.js grows: a tree, a Climber or a Shrub; every Plant has exactly one Habit (ADR 0023).
_Avoid_: Vegetation, foliage object, model

**Habit**:
The growth form of a Plant, which decides how its shape is grown and which shape parameters it has: Tree, Climber or Shrub (more may follow). How a Climber clings, twines or scrambles is part of its Species, not a Habit of its own.
_Avoid_: Plant kind, plant type, category

**Climber**:
A Plant whose Habit is to grow over a Host, climbing up it and trailing down and across it, such as ivy, Virginia creeper or a climbing rose.
_Avoid_: Vine, creeper (as a general term), ivy (that is one Species)

**Shrub**:
A Plant whose Habit is to grow a clump of many thin Stems from the ground, with no single trunk and no Host, such as a rose bush or a hydrangea; its Stems sway like branches and more of them sprout as it grows.
_Avoid_: Bush, hedge

**Host**:
What a Climber grows over: one or more scene objects or a tree, possibly with Attachment Points, given to each Climber by the app and never part of its Plant Definition (ADR 0024).
_Avoid_: Support, target, surface

**Attachment Point**:
A named point of a Host that draws nearby strands of a Climber toward it to cling there, like a nail or a wire on a wall; with only Attachment Points and no surfaces, strands are strung through the air between them.
_Avoid_: Waypoint, anchor, snap point

**Ride**:
How a Climber on a tree follows that tree: it is grown once over the fully grown tree's wood and then sways, grows and changes Season along with the branch it clings to, never re-grown for it.
_Avoid_: Follow, attach, parent

**Rooting Point**:
Where a Climber starts: the Plant's own position, settled on the nearest Host surface.
_Avoid_: Root (a woody tree part), start, origin, base

**Reach**:
The total length a Climber's strands may grow to when fully grown, picked by the Seed within its Species' range and optionally limited per Climber by the app.
_Avoid_: Size, length, extent

**Climbing Tendency**:
How strongly a Climber's strands seek upward along a surface rather than trailing down and across it, set by its Species.
_Avoid_: Climb factor, upwardness

**Climber Mode**:
A per-Climber choice by the app to let it climb and then trail as its Species does (auto), only climb and stop at the top (climb), or only hang down and spread across (trail).
_Avoid_: Growth mode, direction

**Strand**:
One continuous stem of a Climber, growing from its Rooting Point or from another Strand (a side shoot); where it clings it follows its Host's surface, and where it hangs, trails or is strung through the air it is free.
_Avoid_: Vine, tendril, branch

**Leader**:
One of a Climber's few long Strands that grow first from the Rooting Point and head for Attachment Points and up the Host; Side Strands branch off it.
_Avoid_: Main strand, trunk, primary

**Side Strand**:
A Strand branching off a Leader at regular spacing to fill in around it; it clings where the Host is near and hangs as a Curtain where an edge lets it go.
_Avoid_: Lateral, twig, branch

**Curtain**:
The free part of a Strand that has left the Host at an edge or overhang and hangs down under gravity, swaying in the Wind; how readily Strands do this is the Species' Hang.
_Avoid_: Drape, hanging vine

**Density**:
How full a Climber fills in around its Leaders (how many Side Strands and how often they branch), set by its Species: low reads as a few readable stems, high as a dense mat.
_Avoid_: Coverage, fullness

**Leader Lag**:
How long after its Leaders a Climber's Side Strands start growing over Growth 0..1, set by its Species: ivy explores first and thickens later, a fast scrambler fills in almost at once.
_Avoid_: Delay, branch delay

**Twiner**:
A Climber whose Species climbs by winding round thin Supports (wisteria, clematis) instead of clinging to a surface; with no Support in its Reach it cannot climb and sprawls.
_Avoid_: Vine, twisting climber

**Support**:
Any part of a Host (a slat, wire, post, pole, branch or pipe) thinner than the Twiner's Max Support where it is measured, so the Twiner can wind round it; nothing is marked by the app, the Host's shape decides.
_Avoid_: Trellis (a Demo Host), stake, prop

**Max Support**:
The thickest Support a Twiner's Species can wind round, as a diameter: about 20 cm for wisteria, about 3 cm for a leaf-stalk twiner like clematis.
_Avoid_: Support size, max thickness

**Twining Type**:
How a Twiner holds its Support, set by its Species: stem (the shoot itself winds round as a helix, like wisteria) or leaf stalk (the stem runs along and curled leaf stalks hook round, like clematis).
_Avoid_: Twine mode, climbing style

**Twining Hand**:
Which way a stem Twiner winds seen from above, set by its Species: anticlockwise (Chinese Wisteria) or clockwise (Japanese Wisteria).
_Avoid_: Direction, chirality, handedness

**Pitch**:
How far a stem Twiner climbs along its Support per full turn, set by its Species.
_Avoid_: Twist, turn length

**Scrambler**:
A Climber whose Species neither clings nor twines but leans on its Host and arches over edges and tops, holding fast only where an Attachment Point ties it in, such as a climbing rose; with nothing to lean on it arches over and sprawls.
_Avoid_: Rambler, leaner, tied climber

**Re-route**:
Re-growing the parts of a Climber that a Host change touched, so it follows a Host that moved, changed shape or was regrown; once the Host stops changing, the result is the same Climber a fresh start on that Host would give.
_Avoid_: Recompute, regrow, rebuild

**Clear Zone**:
A region of a Host that a Climber must leave free, like a window or a door, given by the app with the Host; Strands stop at its edge as if pruned rather than growing around it.
_Avoid_: Exclusion zone, mask, no-grow area

**Host Watch**:
A Climber's own cheap check, each time it is drawn, whether its Host objects have moved or changed shape since it was last routed, so the app need not report every change.
_Avoid_: Polling, change detection, listener

**Plant Definition**:
The full parameter set that describes how a Plant is generated, independent of any Seed: a look shared by every Habit (leaves, bark, flowers, Fruit, colours, Season Profile) plus one Habit Block.
_Avoid_: Config, preset, recipe

**Habit Block**:
The part of a Plant Definition that holds the shape of its Habit and the Sculpts made on it; a Plant Definition has exactly the one Habit Block of its Habit.
_Avoid_: Shape section, habit config

**Schema Version**:
The version of the saved shape of a Plant Definition; a saved Definition of an older Schema Version is migrated step by step when it loads, and one of a newer Schema Version is refused.
_Avoid_: File version, format version, library version

**Species Version**:
The version of the saved shape of a Species, kept apart from the Schema Version of Plant Definitions; a Species without one predates 1.0 and is migrated when it loads.
_Avoid_: Schema Version (only for Plant Definitions)

**Tree Definition**:
A Plant Definition whose Habit is Tree: its shape is a trunk and branch levels.
_Avoid_: Config, preset, recipe

**Seed**:
A number that, combined with a Plant Definition, picks one specific individual Plant, varying its shape, colours and how it responds to Growth and Season within the Definition's ranges; the same Definition and Seed always give the same Plant (and, for a Climber, the same Host).
_Avoid_: Random, variation id

**Style**:
A visual look shipped with the library, such as low-poly, stylized, realistic, painterly, whimsical, enchanted or stylized painterly, that can be applied to any Species whose Habit it supports (every Style supports Tree, Climber and Shrub; a later Habit may fall back to Realistic until a Style supports it): it sets how the Plant is drawn (shading, leaf shape, textures, polygon detail) and may set its Twist (a Fantasy Style, or Stylized Painterly), but never its size or anything else about what shape it grows (ADR 0028).
_Avoid_: Theme, type, kind

**Fantasy Style**:
A Style that draws Plants as no real plant looks and wrings every Plant it draws with its own Twist (on a Climber only where its strands hang free), keeping the Species' Crown Shape, branches and Fruit: Whimsical or Enchanted.
_Avoid_: Twisted style, fantasy preset

**Whimsical**:
The Fantasy Style built on Corkscrew: every tree swirls as one around a single Spin, in candy-bright colours with round puffs of leaves at its tips.
_Avoid_: Seuss, cartoon, Truffula

**Enchanted**:
The Fantasy Style built on Snake: long, sinuous trunks and branches with deep blue-violet bark, sparse leaves and an Inner Glow, made for dark scenes.
_Avoid_: Magic, glowing, bioluminescent style

**Stylized Painterly**:
The Style that draws Enchanted's shapes (its sinuous Snake trunks and boughs, its Twist recipe and gravity) with Painterly's look (painted shading, painted bark, Leaf Masses, the Species' own colours). Not a Fantasy Style: it sets Twist but brings no colours of its own.
_Avoid_: Enchanted painterly, painted enchanted

**Target Height**:
An opt-in choice when a Style draws a Species: the height range (or plain scale) the Plant is sized into, keeping its proportions and the order of heights between Species; without it every Style draws Plants at real size (ADR 0028).
_Avoid_: styleScale, painterly height, compression

**Species**:
A named kind of real plant shipped with the library, such as Oak, Birch, Common Ivy or Rugosa Rose, with one Habit, described once by its shape, foliage, colours and Season Profile, and drawn in any Style that supports its Habit.
_Avoid_: Preset, tree type

**Form**:
The broad group a Species belongs to, broadleaf or conifer, used to sort Species; it does not change how a tree grows.
_Avoid_: Tree type

**Leaf Type**:
The kind of leaf a Species has, such as broad, lobed, palmate, compound, needle or scale; each Style decides how to draw it.
_Avoid_: Leaf shape, foliage style

**Bark Type**:
The kind of bark surface a Species has, such as furrowed, smooth, papery, fibrous or plated; each Style decides how to draw it.
_Avoid_: Bark texture, bark style

**Flower**:
What a Plant blooms with on its outermost twigs, or along the adult part of a Climber's strands: its own part next to wood, leaves and Fruit, opening and dropping across Season, and only appearing from the Species' Flowering Growth, never before its twig is fully grown (ADR 0026).
_Avoid_: Blossom (the old leaf recolour), bloom

**Flower Type**:
The kind of Flower a Species bears: blossom, cup, umbel, raceme, spike or head; it sets how the Flower is posed (hanging, standing or facing out), and each Style decides how to draw it.
_Avoid_: Flower shape, inflorescence

**Flower Palette**:
One of several alternative sets of flower colours across Season in a Plant Definition; the Seed picks one per Plant, so a hedge of one Definition can bloom in many colours.
_Avoid_: Flower colour variant

**Flowering Growth**:
The Growth from which a Species may first carry Flowers, set per Species and before Fruit appears.
_Avoid_: Flower delay, maturity

**Fruit**:
What a tree bears on its outermost twigs after its Flowers, such as apples, nuts or cones; it swells, ripens and drops across Season, and only appears late in Growth (from about 0.7), never before its twig is fully grown.
_Avoid_: Produce, seeds

**Fruit Type**:
The kind of Fruit a Species bears: round, pear, nut, cone, berry, pod (a long hanging bean pod, as on wisteria) or seedhead (a puff of seeds with curling feathery tails, as on clematis); each Style decides how to draw it.
_Avoid_: Fruit shape

**Leaf Mass**:
One of the few large, ragged masses a Painterly crown is drawn as: a clump of painted leaf-spray cards whose normals are bent to the clump, so it is lit and painted as one shape, standing in for many leaves (ADR 0014). On a Climber a Leaf Mass is a flattened cushion hugging its Host, bent outward from it, or a narrow drooping one where strands hang free (ADR 0028).
_Avoid_: Blob, puff

**Leaf Lift**:
How far a Climber's clinging leaves tilt up and away from the Host instead of lying flat against it, set per Species with a little random spread, so a snowy wall of ivy catches a light dusting (ADR 0036).
_Avoid_: Leaf tilt, leaf angle

**Stem**:
One of the trunks a tree grows from the ground; most trees have a single Stem, a juniper or an olive may have several. A Shrub grows many thin Stems from a clump, with no Root Flare or Roots.
_Avoid_: Trunk copy, multi-trunk, cane

**Root Flare**:
The widening of a Stem towards the ground, where it sinks into the soil instead of standing on it like a post pushed into the ground.
_Avoid_: Buttress, trunk foot, base flare

**Root**:
A woody part growing from the Root Flare of a Stem, outwards and slightly down, that tapers to a point below the ground; it grows with its Stem, never sways in the Wind and cannot be Sculpted.
_Avoid_: Surface root, root branch

**Ground Tint**:
A darker or mossy colour of the bark close to the ground, fading out a short way up the Stem; Trees and Shrubs have it, Climbers do not.
_Avoid_: Moss, dirt, base colour

**Crown Shape**:
The outline of a tree's branches, set by how branch length and branch angle change from the base to the tip of the parent they grow from, such as a cone, a ball, a column, a vase or a flat top.
_Avoid_: Silhouette, profile

**Crown Outline**:
The shape a Tree's whole crown grows out to, set by a height, a radius and a curve of its width from the ground to the top; branches grow longer or shorter so that the last twigs and their leaves end on it.
_Avoid_: Envelope, hull, Crown Shape (that is how one level's branches differ along their parent), Crown Volume (that is measured from the grown leaves)

**Tip Branch**:
A branch that grows from the tip of its parent (a Stem or a branch) instead of from its side, starting just inside that tip so the joint shows no gap; the parent ends in a branch rather than a cut-off stump, and one Tip Branch carries the parent on, two or more fork it.
_Avoid_: Leader (that is the upper third of a Stem that Trunk gravity bends), terminal branch, continuation

**Twist**:
The smooth twists and turns a branch or Stem makes along its length, a set number of times (its Twists), in one of two Twist Styles: Snake or Corkscrew; unlike bark that spirals around a branch, a Twist moves where the branch goes.
_Avoid_: Curve (that is a Crown Shape curve), meander, wobble, bend (that is Bend, the random jitter at every Section)

**Twist Style**:
The kind of Twist a branch level or trunk makes: Snake or Corkscrew.
_Avoid_: Twist mode, twist type

**Snake**:
The Twist Style where each turn swings the branch out to one side and back onto its course, each turn roughly opposite the last, so it ends heading where it would have without Twist.
_Avoid_: Zigzag, wave

**Corkscrew**:
The Twist Style where the branch spirals around its own course, one full turn per Twists, like a helix.
_Avoid_: Helix, spiral (that is Spiral, the angle between neighbouring branches around their parent), rotation

**Spin**:
Which way round a Corkscrew turns: clockwise, counter-clockwise, or Random, where the Seed picks per branch or Stem.
_Avoid_: Handedness, direction

**Twist Curve**:
How far the course of a Corkscrew itself bends while it spirals, so the branch or Stem ends up heading in a clearly turned direction.
_Avoid_: Curve (that is a Crown Shape curve), bend (that is Bend)

**Follow Twist**:
A branch level setting by which Corkscrew branches on a Corkscrew parent take the parent's Spin, pick up its spiral where they attach and bend their Twist Curve the same way, so the tree swirls as one.
_Avoid_: Inherit twist, chain twist

**Sweep**:
The long, smooth curves a trunk or branch makes as part of a Tree's shape, as on a bonsai: a set number of them (its Sweeps, one unless set), each to about the other side, and then about halfway back. Unlike a Species' own Twist, every Style draws it.
_Avoid_: Curve (that is a Crown Shape curve), Snake (that is a Twist Style), arc, bow, S-bend

**Growth**:
How far a tree has grown, a value from 0 (sapling) to 1 (fully grown) that the app may change at any moment to animate it.
_Avoid_: Age, progress, scale

**Leaf Start**:
The Growth at which a tree's first leaves may begin to unfold; from there leaves fill out until they are full size at Growth 1.
_Avoid_: Leaf delay, leaf growth offset, leaf phase

**Season**:
The point in the yearly cycle, a value from 0 (first day of spring) to 1 (last day of winter), that sets a tree's leaf colour and leaf coverage.
_Avoid_: Weather, time of year

**Leaf Palette**:
One of several alternative sets of leaf colours across Season in a Plant Definition, with a matching accent colour for the bark; the Seed picks one per tree, so a Forest of one Definition can come in many colours.
_Avoid_: Colour scheme, theme, colour variant

**Season Profile**:
The part of a Plant Definition that says how leaf colour, leaf coverage, Flowers and Fruit change across Season, as keyframes from 0 to 1.
_Avoid_: Season preset, season style

**Wind**:
The sway of branches and leaves, set by a scene-wide direction and strength and a per-tree response.
_Avoid_: Sway, animation

**Wind Burst**:
A short, local push of air from a point on the ground, such as where a building is placed, that bends nearby trees away from it and fades out within a second or two, on top of the scene-wide Wind.
_Avoid_: Blast, gust, impulse

**Tree Effect**:
An opt-in post-processing effect that only alters the pixels of trees, such as an outline or leaf glow, either shipped with the library or written by the app; the one exception is the thin ring a Highlight draws just around its trees.
_Avoid_: Post preset, filter

**Scene Effect**:
An opt-in effect that alters the whole frame, not just the trees, such as tone mapping, anti-aliasing, ambient occlusion, bloom, fog or god rays.
_Avoid_: Post effect, filter, scene preset

**Scene Pipeline**:
The opt-in, ready-made way to render a scene with a Style's suggested Tree Effects and Scene Effects together; the app may change any part of it or use the parts on their own instead.
_Avoid_: Post stack, render preset

**Inner Lines**:
A Tree Effect that draws ink lines inside a tree where its surface folds or steps away from the viewer, such as around each leaf clump, on top of the outline around the tree.
_Avoid_: Edge detection, Sobel lines, inner outline

**Highlight**:
A Tree Effect that marks the trees the app points out, such as the one under the cursor, by brightening and tinting them and drawing a ring just outside them, optionally pulsing.
_Avoid_: Selection, hover, focus

**Tree ID**:
A number that tells which single Plant (a Plant or one plant of a Forest) drew a pixel, 0 where none did; a Climber riding a Host Tree shares that Tree's number, so it is picked and highlighted with it (ADR 0036); it is only valid for the frame it was drawn in, because a Forest may reorder its trees when one is added or removed.
_Avoid_: Object id, instance id, pick id

**Material Feature**:
A change to how a tree's own materials are lit or shaded, such as Crown Normals, Bough Shading, Leaf Translucency or Structural Occlusion, set by every built-in Style by default and removable; unlike a Tree Effect it needs no extra pass and works with the app's own lights.
_Avoid_: Shader effect, material effect, post effect

**Tree Shader Hook**:
A piece of shading the app hands to the library for one plant part (bark, leaves, fruit or flowers) that changes the surface colour of every Plant it is set on, near or far, without the app touching the Plant's materials; Strands and Stems count as bark, and the hook is told the Plant's Habit, so it can shade ivy apart from the tree it climbs (ADR 0036).
_Avoid_: Material patch, onBeforeCompile, custom material

**Snow Cover**:
A ready-made, opt-in Tree Shader Hook that whitens the upward-facing surfaces of trees by a scene-wide snow amount, drawn to suit the tree's Style.
_Avoid_: Weather, frost, winter

**Wetness**:
A ready-made, opt-in Tree Shader Hook that darkens trees and gives them a sheen by a scene-wide wetness amount, as after rain, drawn to suit the tree's Style.
_Avoid_: Rain, weather, wet look

**Inner Glow**:
Light a tree gives off by itself, from its leaves and from veins in its bark, so it shines even with no light on it, strongest at the thin edge of the crown and slowly pulsing; drawn only by the Enchanted Style. Unlike Leaf Translucency it needs no light behind the leaves.
_Avoid_: Glow, emissive, bioluminescence, Leaf Glow (that is the Tree Effect)

**Crown Volume**:
The single smooth ellipsoid that encloses a tree's leaves when fully grown, used to light and shade the crown as one shape.
_Avoid_: Crown hull, crown sphere, bounding volume

**Crown Normals**:
A Material Feature that bends each leaf's lighting direction towards the surface of the Crown Volume, from 0 (each leaf lit on its own) to 1 (the crown lit as one soft shape).
_Avoid_: Spherical normals, bent normals, foliage normals

**Bough**:
The part of a crown carried by one first-level branch of a Tree, or by one Stem of a Shrub, with all the leaves on it; the mass Bough Shading shades as one shape.
_Avoid_: Clump, cluster, Leaf Mass (that is Painterly's)

**Bough Shading**:
A Material Feature that paints light and shade onto the leaves Bough by Bough, dark underneath and inside and light on top, so a crown reads as separate masses; it is fixed when the Plant is generated.
_Avoid_: Crown gradient, fake AO, vertex paint

**Leaf Translucency**:
A Material Feature where light shining through the leaves towards the viewer makes them glow in their own colour, more at the thin edge of the crown.
_Avoid_: Subsurface, back-lighting, leaf glow

**Structural Occlusion**:
A Material Feature that darkens the ambient light on parts of a tree hidden by the tree itself, such as leaves deep in the crown and the trunk under it, worked out once from the tree's shape.
_Avoid_: Structural AO, baked AO, vertex AO

**Baked Plant**:
A static export of one Plant of any Habit at a fixed Seed, Growth and Season, as it is drawn at that moment, with no Growth, Season or Wind left to change and no Re-route; a Baked Climber holds the Climber only, never its Host, and a baked Tree carries the Climbers riding it. It may carry Wind and Growth data for another engine to animate, never to change it.
_Avoid_: Baked Tree (only for a Baked Plant of Habit Tree), static mesh, snapshot

**Sculpt**:
A hand edit made in the Tree Editor to one branch or leaf area of the Plant produced by one specific Seed, or on a Climber to one Strand from a point along it onward; it has no effect on any other Seed.
_Avoid_: Override, tweak, manual edit

**Cut**:
A Sculpt that removes part of a Plant: on a Tree or Shrub a whole branch and everything growing from it, on a Climber a Strand from a point along it onward, together with the Side Strands growing past that point.
_Avoid_: Delete, prune, trim

**Dormant Sculpt**:
A Sculpt on a Climber whose point along its Strand does not exist on the current routing, because the Strand is shorter or gone on this Host, or because the part it moves now clings; it is kept but does nothing until the Strand reaches that point again. Being dormant is never saved: it follows from the routing.
_Avoid_: Broken Sculpt, orphan, invalid Sculpt

**Forest**:
Many Plants of one Plant Definition of Habit Tree or Shrub placed together, drawn from a few shared Variants; each Plant keeps its own look when others are added or removed. Climbers never form a Forest of their own: they only join one by Dressing its Variants.
_Avoid_: Group, scatter, instances

**Variant**:
One Seed's tree shared by many trees in a Forest.
_Avoid_: Copy, clone

**Dressed Variant**:
A Variant that carries a Climber, routed once on that Variant alone and shared with it by every Plant of the Forest drawn from it; it grows with each of those Plants and with the Forest's Climber Growth.
_Avoid_: Ivy variant, decorated tree

**Detail Level**:
How finely one Plant of a Forest, or one Strand of a standalone Climber, is drawn for its distance from the camera: Full, Light (the same Variant or routing with fewer faces, leaves and Flowers) or Impostor (Forests only), cross-fading between neighbouring levels; there are only Detail Levels when the app asks for them.
_Avoid_: LOD, level of detail, quality

**Culling**:
Leaving out the trees of a Forest that lie outside the view of the camera that picks the Detail Levels, on the GPU, when the app asks for it.
_Avoid_: Frustum test, occlusion culling (hidden behind something is not outside the view)

**Impostor**:
A picture of a fully grown Variant, taken from many directions and drawn as a card turned to the camera that is still lit, follows Season and sways in the Wind; the farthest Detail Level.
_Avoid_: Billboard, sprite, card

**Tree Editor**:
The web app in which a person designs a Plant Definition of any Habit and exports it; it keeps the project's tree name as a brand.
_Avoid_: Designer, builder, playground

**Preview Host**:
What a Climber grows over in the Tree Editor while it is designed: a Demo Host, the person's own model, or nothing (ground cover), with its Attachment Points and Clear Zones; it belongs to the editing session, never to the Plant Definition.
_Avoid_: Editor host, test host, scene

## Website

**Tree Site**:
The public website of tree.js that shows every Species of every Habit, lets a visitor try them live and leads into the Tree Editor, which is part of it; it keeps the project's tree name as a brand.
_Avoid_: Docs site, landing page, demo

**Catalogue**:
The Tree Site's browsable list of every Species, grouped by Habit (trees further by Form) and narrowed by Habit, Leaf Type and Fruit, with every card drawn in the chosen Style (Realistic until the visitor picks one).
_Avoid_: Gallery (that is the generated README image page), index, library

**Species Page**:
The Catalogue's page for one Species: its names, description and facts, a Viewer, and a way into the Tree Editor.
_Avoid_: Detail page, tree page, product page

**Viewer**:
The simple live 3D look at one Plant on a Species Page, where the visitor changes its Style, Seed, Growth, Season, Time of Day, Wind, Fruit, Flowers and Snow Cover, and for a Climber its Demo Host and Climber Mode, but never its Plant Definition.
_Avoid_: Preview (that is the Tree Editor's canvas), player, sandbox

**Demo Host**:
The stand-in Host the Tree Site shows a Climber on, since a Climber has no shape without one: a wall by default, or a trellis or a tree when the visitor picks it in the Viewer.
_Avoid_: Sample host, test wall, backdrop

**Time of Day**:
The hour that sets where the sun stands and the colour of the sky and light around a tree; it never changes the tree itself, unlike Season.
_Avoid_: Time, daylight, lighting preset

**Showcase**:
The interactive Forests of many Species on the Tree Site's home page, trees with some dressed in Climbers and Shrubs beside them, drawn in one Style at a time, where clicking a Plant opens its Species Page.
_Avoid_: Hero, promo scene, demo scene

**Scientific Name**:
The Latin botanical name of a Species, such as Quercus robur for Oak.
_Avoid_: Latin name, botanical name

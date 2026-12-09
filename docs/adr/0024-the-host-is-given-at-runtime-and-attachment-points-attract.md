# The Host is given per Climber at runtime, and Attachment Points attract

A Climber needs something to grow over, and in games such as Fernweh that something is a scene object the app owns, which may also carry named points to cling at. We keep the **Host entirely out of the Plant Definition**: a Species says only how it climbs (Reach range, strand count, Climbing Tendency, cling/twine/scramble), and the app hands each Climber its Host at creation, `createPlant(definition, { seed, host: { objects, points }, reach, mode })`. The same Definition, Seed and Host always give the same Climber. The Tree Editor and Tree Site supply their own demo Hosts.

The Host is a **plain object**, not a class: `objects` are any three.js objects (walked for meshes; a tree.js Plant is just another object, climbed on its bark and branches, never its leaves or Fruit), and `points` are **Attachment Points** `{ name, position, object? }`, local to their object when one is given (so they move with it) and in the Climber's parent space otherwise. A helper reads named empties (such as `attach_*` from glTF) into Attachment Points so artists can place them in Blender. Objects stay owned by the app: the Climber never adds, moves or alters them. Invisible objects are climbable, so a game can pass simple collision proxies instead of heavy render meshes. Other Climbers and the Climber itself are ignored, so there is no ivy on ivy. Any acceleration structures are cached internally per geometry.

An Attachment Point is an **attractor**, not a waypoint: strands that come near bend toward it and cling there, but are not forced to visit every point. With points and no surfaces, strands are strung through the air between the points, sagging slightly.

The Climber's **Rooting Point** is the Plant object's own position (as a Tree stands at its origin), settled on the nearest Host surface; several starts are several Climbers sharing a Host. Its **Reach** (total strand length) comes from the Species, picked by the Seed, and the app may limit it per Climber; Growth reveals strands along their length up to the Reach. Whether a strand climbs or trails emerges from the Species' weights (Climbing Tendency, gravity once a strand runs out of surface), and the app may pick a **Climber Mode**: `auto` (default, climb then spill over and trail), `climb` (stop at the top), or `trail` (hang down and spread across, as from a balcony planter). The mode only changes the weights, so each mode is stable per Seed. With no Host, a Climber spreads as ground cover over the ground plane at its Rooting Point instead of throwing, so the Editor, Catalogue and tests can always show one.

How a Climber follows a Host that changes is decided separately (live re-routing).

## Considered Options

- **A default or demo Host in the Definition**: handy for previews, but mixes the scene into a Style-neutral, scene-independent Species; previews supply their own Host instead.
- **A `createHost()` object shared between Climbers**: explicit caching and a place to signal changes, but more API for apps; caching stays internal and change signalling is left to live re-routing.
- **Attachment Points as hard waypoints, or with roles (attract, anchor, avoid)**: more control, but forced routes look artificial and roles add API nobody has asked for yet; attraction covers nails, wires and hooks.
- **An explicit Rooting Point option or several per Climber**: the object's position matches how Trees are placed, and several Climbers on one Host cost little.
- **Reach as a bounding volume**: a length scales with Growth and Seed naturally; a box can be approximated by a smaller Reach or by the Host itself.
- **Climb versus trail purely emergent, with no mode**: simpler, but apps need ivy that only hangs from a planter or only covers a wall, without making a new Species.

# A Baked Plant freezes what is drawn and carries its riding Climbers

Decided in [Baked export of Climbers and Shrubs](https://github.com/Casmo/tree.js/issues/199), on top of a Host given at runtime (ADR 0024), a Climber riding its Host Tree (ADR 0025), Flowers as their own part (ADR 0026), Re-routes (ADR 0030) and Climber Sculpts (ADR 0031).

- **One bake for every Habit.** Trees, Shrubs and Climbers bake to standard PBR meshes with Material Features, Styles and extras as Trees do today, plus a new `flowers` mesh built like `fruit` (Season and Flower Palette in vertex colours). A mesh with nothing to show is left out.
- **Mesh names.** Trees and Shrubs: `wood` (a Shrub's Stems included), `leaves`, `fruit`, `flowers`. Climbers: `strands`, `climberLeaves`, `climberFruit`, `climberFlowers`, so a name lookup on a baked tree never hits its ivy. Every mesh says its part in `userData.plantPart` (`wood`, `leaves`, `fruit`, `flowers`); `treePart` is gone.
- **The Climber only, never its Host.** The Host belongs to the app, so a Baked Climber holds no Host meshes. It bakes in the live Climber's own space, so placed where the live one stands it lines up with the app's Host. Baking a Tree carries the Climbers riding it as child groups named after each Climber (opt-out `climbers: false`).
- **What is drawn now, synchronously.** Bake freezes the routing currently drawn, with Sculpts and Clear Zones applied and Dormant Sculpts doing nothing. It does not wait for a Re-route; `await plant.settled` (resolves when no Re-route is pending) gives the settled routing first.
- **Host Growth, Season, Wind baked away.** Clinging vertices sit where the Host's wood is at the Host's baked Growth; the Climber's own Growth and Season (by default what it shows, following its Host unless overridden) pick its Strands, leaves, Fruit and Flowers and their colours.
- **Opt-in animation data for other engines, every Habit.** `windAttributes: true` exports per-vertex Wind weights as glTF custom attributes on every mesh; a riding Climber's clinging vertices carry the weights copied from its Host, so an engine sways tree and ivy together. `growthAttributes: true` bakes the full-grown geometry plus per-vertex Growth data so an engine can replay growth. Both are off by default; the attribute layout is for the spec.
- **Frozen.** A Baked Climber has no Host Watch and is never re-routed. Re-route the live Climber and bake again.
- **Root metadata.** The root group is named after the Definition, `'Plant'` as fallback, with `userData` `{ treejs, schemaVersion, habit, species, seed, growth, season, host, hostGrowth, windAttributes, growthAttributes }` (`host`: `tree`, `objects`, `points` or `none`; `hostGrowth` for a Climber riding a Tree). The `schemaVersion` value is set by Plant Definition versioning.

## Considered Options

- **Bake the Host meshes with the Climber** (one self-contained scene): copies app-owned meshes and duplicates them in the app's scene. **Always separate bakes of Tree and ivy**: every app has to re-assemble the pair.
- **Async bake that waits for any Re-route, or a fresh route at bake time**: hides what the user sees and makes bake slow or async; `plant.settled` covers the waiting case.
- **No animation data at all** (today's Baked Tree): engines could not sway the ivy with its branch. **Wind data on riding Climbers only**: ivy would sway on a branch that stands still. **Always-on attributes**: heavier files for the many apps that want a static mesh.
- **Same mesh names for Climber parts as for Tree parts inside a Climber group**: an unscoped `getObjectByName('leaves')` would hit the ivy.
- **Keep routing data so a Baked Climber can be revived and re-routed**: a second persistence format for Strands, against "a bake is static".
- **Keep `'Tree'` and `treePart` for compatibility**: contradicts the 1.0 plant-name break (ADR 0023).

## Consequences

Baked exports change shape in 1.0: new `flowers` mesh, Climber mesh names, `plantPart`, root metadata, `'Plant'` fallback. `growthAttributes` needs a per-vertex Growth encoding that an engine can replay without tree.js shaders, and a Growth-0..1 geometry in the file, which the spec must define. `Plant` gains a `settled` promise. The glossary's Baked Tree becomes Baked Plant.

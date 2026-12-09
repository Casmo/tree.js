# Plants join the Tree Site under /plants/ with a Demo Host, and the Site and Editor keep their tree names

Decided in [Plants on the Tree Site and the names of Site and Editor](https://github.com/Casmo/tree.js/issues/200), on top of the 1.0 plant-name break (ADR 0023), the shared Pages build (ADR 0022), the Host (ADR 0024) and Forests of Climbers and Shrubs (ADR 0032).

- **Brand names stay.** "Tree Site" and "Tree Editor" keep their names, as the project stays tree.js and `createTree` stays a shortcut: they are product names, not API names, so the plant-name break does not touch them. Their storage keys (`tree-editor:autosave`, `tree-site:style`) stay too, so no visitor loses an autosave or chosen Style.
- **The Catalogue moves to `/plants/`.** Species Pages live at `/plants/<species>/` and the nav label becomes "Plants". Every old `/trees/` and `/trees/<species>/` URL is forwarded to its `/plants/` page by a static redirect page, as ADR 0022 forwards old editor links.
- **Grouped by Habit.** The Catalogue groups cards by Habit (Trees, Climbers, Shrubs; empty groups left out), with Form (Broadleaf, Conifer) as a subgroup inside Trees only, and adds a Habit filter beside Leaf Type and Fruit. Form stays a tree-only fact; a Climber's Species Page shows how it climbs (clings, twines or scrambles) as a fact instead.
- **A Demo Host for Climbers.** A Climber is shown on a standard Demo Host: a short wall section in neutral stone with Attachment Points along its top, so it shows clinging, trailing over the top and Curtains. Catalogue cards always use the wall, so cards compare fairly. The Viewer has a Host picker: Wall (default), Trellis, or Tree (a Catalogue Oak).
- **Viewer additions.** A Flowers toggle beside Fruit for every Habit; for Climbers also the Host picker and Climber Mode. All are runtime settings, so the Viewer still never changes a Plant Definition. No live Re-route demo in the Viewer; that belongs in the Tree Editor.
- **Showcase.** The home-page Showcase adds a Shrub Forest beside its trees (Forests do not mix Habits, ADR 0032) and dresses some tree Variants with Climbers, so all three Habits show. Clicking opens the Species Page of the plant clicked: a riding Climber opens the Climber's page, not its Host Tree's.
- **Editor files.** The Tree Editor saves `<name>.plant.json` from 1.0, as the file holds a Plant Definition of any Habit, and still opens `.tree.json` and any `.json`.

## Considered Options

- **Rename to "Plant Site" and "Plant Editor"** (with migrated storage keys): consistent with the API, but breaks the project's brand and every visitor's autosave for no gain.
- **`/species/` URLs, or keep `/trees/` for everything, or one URL per Habit**: `/species/` is neutral but less inviting; `/trees/` lists ivy under "trees"; per-Habit URLs split the one catalogue ADR 0023 chose.
- **Keep Form groups and extend Form with climber/shrub**: mixes two concepts; Form would no longer only sort trees.
- **A per-Species default Host** (twiners on a trellis, clingers on a wall), **Wall only**, or **always a Tree**: per-Species hosts make cards uneven; Wall only hides that a Climber can ride a Tree; a Tree hides the Climber behind leaves.
- **Trees-only or Shrubs-only Showcase**: hides the new Habits from the home page.
- **Keep `.tree.json`**: the extension describes content, not brand, and the content is now a Plant Definition.

## Consequences

The site build prerenders `/plants/` pages and redirect pages for `/trees/`. The Showcase click must tell a riding Climber from its Host Tree, which in a Forest currently shares the Host's Tree ID: this constrains [Plant parts in Shader Hooks, Tree Effects, Tree ID and Highlight](https://github.com/Casmo/tree.js/issues/203). The Demo Host meshes (wall, trellis) live in the site, not the library.

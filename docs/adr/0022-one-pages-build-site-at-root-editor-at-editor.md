# Tree Site and Tree Editor share one GitHub Pages build

GitHub Pages serves one artefact per repository, and the Tree Editor used to own its root. The Tree Site now takes the root (`/`, `/trees/`, `/trees/<species>/`, `/styles/`, `/getting-started/`) and the Tree Editor moves to `/editor/`, built together into one Pages artefact. Every Species Page is prerendered as its own static HTML file at build time from the Species data, rather than a single-page app with hash routes, because Pages has no fallback routing and real per-Species URLs are shareable and crawlable. Old links to the root with editor query parameters (`?start=`, `?seed=`, …) are forwarded to `/editor/` so they keep working.

## Considered Options

- Single-page app with hash routes (`/#/trees/oak`): simpler build, but poor sharing and indexing.
- A separate repository or Pages site for the Tree Site: splits the Tree Editor from the site the visitor came from, against the wish that the Tree Editor is part of the website.

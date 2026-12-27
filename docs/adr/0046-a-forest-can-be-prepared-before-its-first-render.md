# A Forest can be prepared before its first render

`createForestAsync` (ADR 0039) took the generation off the main thread, but the Tree Site's Showcase (10 Forests, 20 Variants) still froze the page for seconds. A Forest only learns the backend in its first render (ADR 0010). So that render drew every tree in full, and right after it the Detail Level meshes were built and every Impostor baked, all in one block, and then compiled in the next frame.

- **`forest.prepare(renderer, camera?)`** does that work before the first render, on an initialized renderer: it moves the instance matrices to storage buffers, builds the Detail Level meshes and bakes one Variant's Impostor per frame. The first render then already draws by Detail Level, with no full-cost frame. `camera` picks the first frame's levels when a shadow map is drawn before the scene.
- **`ScenePipeline.compileAsync()`** compiles the AO pre-pass and then the scene pass with three's sliced `compileAsync`. The AO itself is held meanwhile: the scene pass's materials read it, so three would draw the pre-pass again in every slice.
- Both are optional. Without `prepare`, a Forest behaves as before.

What is left is the first real frame, which still builds the shadow pass and the effects' own shaders at once: three has no sliced compile for those.

## Considered Options

- **Always bake one Variant per frame.** It would spread the bake for everyone, but the full-cost first frame and the compile after it stay, and `lodReady` would take longer for apps that show a loading screen anyway.
- **A `renderer` option on `createForestAsync`.** It would do both in one call, but ties generating a Forest to a renderer, which apps may only have later.

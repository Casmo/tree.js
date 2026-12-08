// @casmo/tree.js/react: React Three Fiber bindings. Needs react and @react-three/fiber (optional peers).
// The core entry never imports this, so vanilla users don't need react installed.
export { Plant, Tree, type PlantProps } from './Plant';
export { Wind, useWindBurst, type WindProps } from './Wind';
export type { WindBurstOptions } from '../wind';
export { useStyle, preloadStyle } from './useStyle';
export type { StyleName } from '../styles/registry';
export { Forest, type ForestProps, type ForestPlantPlacement } from './Forest';
export { ScenePipeline, PlantEffect, useScenePipeline, preloadScenePipeline, type ScenePipelineProps, type PlantEffectProps } from './ScenePipeline';
export type { CustomPlantEffect } from '../effects';
export { SceneShaderHooks, type SceneShaderHooksProps } from './SceneShaderHooks';
export type { PlantShaderHook, PlantShaderHooks, PlantShaderInput, PlantShaderOutput } from '../materials/shader-hooks';
export { SnowCover, Wetness, preloadWeather, type SnowCoverProps, type WetnessProps } from './Weather';

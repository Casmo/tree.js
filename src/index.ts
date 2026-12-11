// Core entry point of @casmo/tree.js.
export { createPlant, createPlantAsync, createTree, type CreatePlantAsyncOptions, DEFAULT_CLIMBER_LIGHT, Plant, type ClimberLodOptions, type ClimberLodSettings, type ClimberMode, type CreatePlantOptions, type Host, type PlantOptions } from './plant';
export { attachmentPointsFrom, type AttachmentPoint } from './host/points';
export * from './definition';
export * from './season';
export {
  crownDistance,
  crownNormal,
  hashGeometry,
  hashPlantData,
  type CrownVolume,
  type PlantData,
  type GrowthTiming,
  type GrowthWindow,
  type PlantSkeleton,
  type TreeSkeleton,
  type ClimberSkeleton,
  type ClimberStrand,
  type StrandNode,
  type TwinedSupport,
  type TwineState,
  type SkeletonHook,
  type ShrubSkeleton,
  type SkeletonBranch,
  type SkeletonPoint,
  type SkeletonLeaf,
  type SkeletonFlower,
  type SkeletonFruit,
  type SkeletonRoot,
  CLIMBER_MODES,
  type GeometryBuffers,
  type PlantAttributes,
  type VertexAttribute,
  type Vec3,
} from './generator';
export { createRandom, type Random } from './random';
export { createBarkMaterial, createLeafMaterial } from './materials';
export {
  getSceneShaderHooks,
  setSceneShaderHooks,
  stackShaderHooks,
  type PlantShaderHook,
  type PlantShaderHooks,
  type PlantShaderInput,
  type PlantShaderOutput,
} from './materials/shader-hooks';
export {
  DEFAULT_TEXTURE_BASE_PATH,
  getTextureOptions,
  loadTexture,
  resolveTextureUrl,
  setTextureOptions,
  textureReady,
  type TextureKind,
  type TextureOptions,
} from './textures';
export { assertWebGPURenderer, UnsupportedRendererError } from './renderer';
export {
  Wind,
  sceneWind,
  WindResponse,
  MAX_WIND_BURSTS,
  WIND_BURST_LIFETIME,
  WIND_BURST_REACH,
  type WindBurst,
  type WindBurstOptions,
  type WindDirection,
  type WindOptions,
} from './wind';
export type { PlantStyle } from './styles/types';
export type { StyleApplyOptions, StyleSource } from './styles/apply';
export type { TargetHeight } from './styles/target-height';
export { CURRENT_SPECIES_VERSION, parseSpecies, SpeciesError } from './species/parse';
export type {
  SpeciesDefinition,
  SpeciesDefinitionInput,
  TreeSpeciesDefinition,
  ShrubSpeciesDefinition,
  SpeciesStemsDefinition,
  SpeciesTrunkDefinition,
  SpeciesBranchLevelDefinition,
  SpeciesFoliageDefinition,
  SpeciesBarkDefinition,
  SpeciesFlowersDefinition,
  SpeciesFruitDefinition,
  SpeciesRootsDefinition,
} from './species/types';
export { loadStyle, STYLE_NAMES, styleLabel, styleOfShading, type StyleName } from './styles/registry';
export { materialFeaturesOf, SUGGESTED_MATERIAL_FEATURES, withMaterialFeatures } from './styles/material-features';
export {
  bakePlant,
  disposeBakedPlant,
  exportBakedPlant,
  type BakeOptions,
  type ExportBakedPlantOptions,
  type MaterialFeatureExtras,
  type PaintedExtras,
} from './bake';
export {
  createForest,
  createForestAsync,
  type CreateForestAsyncOptions,
  Forest,
  ForestPlant,
  ForestVariant,
  type ForestDefinition,
  type ForestOptions,
  type ForestPlacement,
  type ForestInstanceState,
  type ForestPlantTraits,
  DetailLevel,
  selectDetailLevel,
  type DetailLevelSelection,
  type ForestLodOptions,
  type ForestLodSettings,
  type ForestLodUpdate,
  type ImpostorAtlasOptions,
} from './forest';

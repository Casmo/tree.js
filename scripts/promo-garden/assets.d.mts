export type AssetName =
  | 'ruin' | 'pergola' | 'fence' | 'lowWall' | 'lantern' | 'bench' | 'birdbath' | 'well'
  | 'rock' | 'gardenRock' | 'pathStone' | 'grass' | 'fern' | 'toadstool';
export declare const ASSETS: Readonly<Record<AssetName, string>>;
export declare function assetPath(name: string): string;

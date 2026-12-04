export type DigMode = 'A' | 'B' | 'C';

export enum MaterialType {
  EMPTY = 0,
  GRASS = 1,
  SOIL = 2,
  CLAY = 3,
  ROCK = 4,
  SLATE = 5,
  COPPER_ORE = 6,
  GOLD_ORE = 7,
  COBALT_ORE = 8,
  CRYSTAL_SHALE = 9,
  CRYSTAL_CYAN = 10,
  CRYSTAL_AMETHYST = 11,
  FOSSIL_SANDSTONE = 12,
  FOSSIL_BONE = 13,
  FOSSIL_AMBER = 14,
  RUIN_BRICK = 15,
  RUIN_PILLAR = 16,
  ANCIENT_RELIC = 17,
  OBSIDIAN = 18,
  MAGMA_VEIN = 19,
  CORE_DIAMOND = 20,
  BEDROCK = 21,
}

export type SoundCategory = 'soil' | 'rock' | 'ore' | 'crystal' | 'obsidian';

export interface MaterialSpec {
  id: MaterialType;
  name: string;
  color: number;
  backColor: number;
  hardness: number; // Base durability multiplier (0 = indestructible)
  resistance: number; // Mode C resistance factor (0..1)
  emissive: boolean;
  emissiveColor?: number;
  valuable: boolean;
  sound: SoundCategory;
  sparkChance: number;
}

export const MATERIALS: Record<MaterialType, MaterialSpec> = {
  [MaterialType.EMPTY]: {
    id: MaterialType.EMPTY,
    name: '빈 공간',
    color: 0x000000,
    backColor: 0x11131a,
    hardness: 0,
    resistance: 0,
    emissive: false,
    valuable: false,
    sound: 'soil',
    sparkChance: 0,
  },
  [MaterialType.GRASS]: {
    id: MaterialType.GRASS,
    name: '잔디 토양',
    color: 0x4d7c41,
    backColor: 0x1e1915,
    hardness: 0.45,
    resistance: 0.22,
    emissive: false,
    valuable: false,
    sound: 'soil',
    sparkChance: 0.04,
  },
  [MaterialType.SOIL]: {
    id: MaterialType.SOIL,
    name: '표토층',
    color: 0x6e4e35,
    backColor: 0x241a13,
    hardness: 0.5,
    resistance: 0.26,
    emissive: false,
    valuable: false,
    sound: 'soil',
    sparkChance: 0.05,
  },
  [MaterialType.CLAY]: {
    id: MaterialType.CLAY,
    name: '점토층',
    color: 0x855a40,
    backColor: 0x291c15,
    hardness: 0.72,
    resistance: 0.36,
    emissive: false,
    valuable: false,
    sound: 'soil',
    sparkChance: 0.08,
  },
  [MaterialType.ROCK]: {
    id: MaterialType.ROCK,
    name: '일반 암석',
    color: 0x565c68,
    backColor: 0x1a1d24,
    hardness: 1.0,
    resistance: 0.54,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.26,
  },
  [MaterialType.SLATE]: {
    id: MaterialType.SLATE,
    name: '심층 점판암',
    color: 0x3f4654,
    backColor: 0x14171f,
    hardness: 1.35,
    resistance: 0.66,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.38,
  },
  [MaterialType.COPPER_ORE]: {
    id: MaterialType.COPPER_ORE,
    name: '구리 광맥',
    color: 0xc8743c,
    backColor: 0x1b1d24,
    hardness: 1.15,
    resistance: 0.58,
    emissive: true,
    emissiveColor: 0x5c2e12,
    valuable: true,
    sound: 'ore',
    sparkChance: 0.65,
  },
  [MaterialType.GOLD_ORE]: {
    id: MaterialType.GOLD_ORE,
    name: '황금 광맥',
    color: 0xe6b432,
    backColor: 0x1a1a1d,
    hardness: 1.3,
    resistance: 0.62,
    emissive: true,
    emissiveColor: 0x805d0d,
    valuable: true,
    sound: 'ore',
    sparkChance: 0.75,
  },
  [MaterialType.COBALT_ORE]: {
    id: MaterialType.COBALT_ORE,
    name: '코발트 광석',
    color: 0x3b78b8,
    backColor: 0x141924,
    hardness: 1.5,
    resistance: 0.7,
    emissive: true,
    emissiveColor: 0x183c66,
    valuable: true,
    sound: 'ore',
    sparkChance: 0.72,
  },
  [MaterialType.CRYSTAL_SHALE]: {
    id: MaterialType.CRYSTAL_SHALE,
    name: '수정 혈암',
    color: 0x34334d,
    backColor: 0x131221,
    hardness: 1.3,
    resistance: 0.62,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.35,
  },
  [MaterialType.CRYSTAL_CYAN]: {
    id: MaterialType.CRYSTAL_CYAN,
    name: '청수정 원석',
    color: 0x38c2c7,
    backColor: 0x131e24,
    hardness: 1.25,
    resistance: 0.55,
    emissive: true,
    emissiveColor: 0x1a7f87,
    valuable: true,
    sound: 'crystal',
    sparkChance: 0.85,
  },
  [MaterialType.CRYSTAL_AMETHYST]: {
    id: MaterialType.CRYSTAL_AMETHYST,
    name: '자수정 결정',
    color: 0x9b5fd6,
    backColor: 0x1b1326,
    hardness: 1.4,
    resistance: 0.6,
    emissive: true,
    emissiveColor: 0x5c2c8a,
    valuable: true,
    sound: 'crystal',
    sparkChance: 0.88,
  },
  [MaterialType.FOSSIL_SANDSTONE]: {
    id: MaterialType.FOSSIL_SANDSTONE,
    name: '퇴적 사암',
    color: 0x7d684c,
    backColor: 0x241d15,
    hardness: 1.15,
    resistance: 0.55,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.24,
  },
  [MaterialType.FOSSIL_BONE]: {
    id: MaterialType.FOSSIL_BONE,
    name: '고대 화석',
    color: 0xd8cdb8,
    backColor: 0x241d15,
    hardness: 1.25,
    resistance: 0.56,
    emissive: true,
    emissiveColor: 0x59503f,
    valuable: true,
    sound: 'crystal',
    sparkChance: 0.5,
  },
  [MaterialType.FOSSIL_AMBER]: {
    id: MaterialType.FOSSIL_AMBER,
    name: '호박 보석',
    color: 0xd97d1e,
    backColor: 0x261a10,
    hardness: 1.3,
    resistance: 0.58,
    emissive: true,
    emissiveColor: 0x7a4208,
    valuable: true,
    sound: 'crystal',
    sparkChance: 0.72,
  },
  [MaterialType.RUIN_BRICK]: {
    id: MaterialType.RUIN_BRICK,
    name: '고대 유적 석재',
    color: 0x60665c,
    backColor: 0x1b1e1a,
    hardness: 1.75,
    resistance: 0.74,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.52,
  },
  [MaterialType.RUIN_PILLAR]: {
    id: MaterialType.RUIN_PILLAR,
    name: '조각된 기둥',
    color: 0x7a8070,
    backColor: 0x1b1e1a,
    hardness: 1.9,
    resistance: 0.78,
    emissive: false,
    valuable: false,
    sound: 'rock',
    sparkChance: 0.6,
  },
  [MaterialType.ANCIENT_RELIC]: {
    id: MaterialType.ANCIENT_RELIC,
    name: '고대 황금 유물',
    color: 0xf5cc47,
    backColor: 0x262010,
    hardness: 1.65,
    resistance: 0.68,
    emissive: true,
    emissiveColor: 0x997312,
    valuable: true,
    sound: 'ore',
    sparkChance: 0.92,
  },
  [MaterialType.OBSIDIAN]: {
    id: MaterialType.OBSIDIAN,
    name: '화산 흑요암',
    color: 0x26222c,
    backColor: 0x140d12,
    hardness: 2.2,
    resistance: 0.84,
    emissive: false,
    valuable: false,
    sound: 'obsidian',
    sparkChance: 0.78,
  },
  [MaterialType.MAGMA_VEIN]: {
    id: MaterialType.MAGMA_VEIN,
    name: '마그마 맥',
    color: 0xe65319,
    backColor: 0x290e07,
    hardness: 1.6,
    resistance: 0.68,
    emissive: true,
    emissiveColor: 0xb8350b,
    valuable: true,
    sound: 'obsidian',
    sparkChance: 0.95,
  },
  [MaterialType.CORE_DIAMOND]: {
    id: MaterialType.CORE_DIAMOND,
    name: '심층 다이아몬드',
    color: 0x7ce6f5,
    backColor: 0x122229,
    hardness: 2.35,
    resistance: 0.82,
    emissive: true,
    emissiveColor: 0x2f9eb0,
    valuable: true,
    sound: 'crystal',
    sparkChance: 1.0,
  },
  [MaterialType.BEDROCK]: {
    id: MaterialType.BEDROCK,
    name: '기반암',
    color: 0x17181f,
    backColor: 0x0b0c10,
    hardness: 9999,
    resistance: 1.0,
    emissive: false,
    valuable: false,
    sound: 'obsidian',
    sparkChance: 0.9,
  },
};

export interface GameConfig {
  moveSpeed: number; // 3..18
  turnSpeed: number; // 3..22
  digSpeed: number; // 0.4..3.5
  digRadius: number; // 0.6..2.4
  terrainHardness: number; // 0.3..2.5
  inertia: number; // 0.1..0.95
  debrisAmount: number; // 0.2..2.5
  cameraShake: number; // 0..2.2
  pixelResolution: number; // 1..6 (pixelation divisor: 1=sharpest, 6=chunky retro)
  lightRange: number; // 6..26
}

export const DEFAULT_CONFIG: GameConfig = {
  moveSpeed: 9.5,
  turnSpeed: 12.0,
  digSpeed: 1.45,
  digRadius: 1.25,
  terrainHardness: 1.0,
  inertia: 0.68,
  debrisAmount: 1.15,
  cameraShake: 1.0,
  pixelResolution: 3,
  lightRange: 15.5,
};

export interface HudTelemetry {
  depthMeters: number;
  stratumName: string;
  mineralsFound: number;
  lastDiscovery: { name: string; color: string; id: number } | null;
  voxelsDestroyed: number;
  isDrilling: boolean;
  speedRatio: number;
  seed: number;
}

export function getStratumName(depthRow: number): string {
  if (depthRow < 1) return '지표면';
  if (depthRow < 16) return '잔디 · 표토층';
  if (depthRow < 46) return '일반 암석층';
  if (depthRow < 78) return '광물 매장층';
  if (depthRow < 116) return '수정 동굴';
  if (depthRow < 150) return '화석 지대';
  if (depthRow < 184) return '고대 유적';
  return '마그마 지대';
}

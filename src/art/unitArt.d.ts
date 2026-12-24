// Types for unitArt.js (plain JS so tools/generate-art.mjs can import it without a build step).
export interface FaceSpec {
  name: string;
  eyes: string;
  brows: string;
  mouth: string;
  nose?: string;
  facial?: string;
  lashes?: number;
  liner?: boolean;
  freckles?: boolean;
  mole?: boolean | 'lip';
  blush?: number;
  cheekbones?: boolean;
  lines?: boolean;
  dimples?: boolean;
  chinCleft?: boolean;
  scarEye?: boolean;
  noseScar?: boolean;
  bandage?: boolean;
}
export interface HeadShape { w: number; pts: [number, number][]; chin: number }
export const HEAD_SHAPES: { male: Record<string, HeadShape>; female: Record<string, HeadShape> };
export type ArtModel = Record<string, unknown>;
export const MODELS: Record<string, ArtModel>;
export const BANDITS: Record<string, ArtModel>;
export const HUMANOIDS: Record<string, ArtModel>;
export const ART_WEAPONS: string[];
/** Width of a body model's canvas: 64 for people, 96 for the humanoid foes. */
export function figureWidth(model: string): number;
export function figureSvg(id: string, model: ArtModel, weapon: string, scale?: number): string;
export function monsterSvg(kind: string, color: string): string;
export const SKIN_TONES: Record<string, string>;
export const HAIR_COLORS: Record<string, string>;
export const FACES: { male: FaceSpec[]; female: FaceSpec[] };
export const HAIR_ART: Record<string, string>;
export function lookModel(
  look: { sex: string; skin: string; face: number; faceShape?: string; facial?: string; hair: string; hairColor: string },
  clothColor: string,
  weapon: string,
  armorOutfit?: string,
): ArtModel;
export function outfitFor(model: ArtModel | null, armorOutfit: string, weapon: string): string;
export function dressedModel(id: string, armorOutfit: string, weapon: string): ArtModel;

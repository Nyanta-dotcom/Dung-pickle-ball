import tien from './assets/skill/tien.svg?inline';
import gaChoi from './assets/skill/ga-choi.svg?inline';
import nuocThanh from './assets/skill/nuoc-thanh.svg?inline';
import suySup from './assets/skill/suy-sup.svg?inline';
import thitCho from './assets/skill/thit-cho.svg?inline';
import anHoi from './assets/skill/an-hoi.svg?inline';
import type { Mark } from './constants.ts';
import { PET_ART } from './pets.ts';

type Rgb = [number, number, number];
const GOLD: Rgb = [1.5, 0.95, 0.22];
const VIOLET: Rgb = [0.42, 0.08, 0.68];
/** Dấu hiệu nhìn thấy được của từng tác dụng. art: hình bay theo người đó. glow: hào quang quanh người; bị yếu đi thì tím. */
export const MARKS: Record<Mark, { art?: string; glow?: Rgb }> = {
  puzzle: { glow: GOLD },
  rooster: { art: gaChoi, glow: [1.7, 0.42, 0.1] },
  holy: { art: nuocThanh, glow: [0.5, 1, 1.6] },
  chick: { art: PET_ART[0], glow: GOLD },
  cat: { art: PET_ART[1], glow: GOLD },
  fox: { art: PET_ART[3], glow: GOLD },
  loot: { art: anHoi },
  blame: { art: suySup },
  cave: { glow: VIOLET },
  snail: { art: PET_ART[2], glow: VIOLET },
  owl: { art: PET_ART[4], glow: VIOLET },
  meat: { art: thitCho, glow: VIOLET },
  cash: { art: tien },
};

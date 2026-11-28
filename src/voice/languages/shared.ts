import type { Unit } from '../../types';

/**
 * Unit words shared by every language. Speech engines frequently emit English
 * unit words even inside Indic sentences, so these are always active.
 */
export const SHARED_UNITS: Record<string, Unit> = {
  kilo: 'kg',
  kilos: 'kg',
  kg: 'kg',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  gram: 'g',
  grams: 'g',
  gm: 'g',
  gms: 'g',
  g: 'g',
  gr: 'g',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  ltr: 'l',
  l: 'l',
  ml: 'ml',
  millilitre: 'ml',
  packet: 'packet',
  packets: 'packet',
  pkt: 'packet',
  pack: 'packet',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  dozen: 'dozen',
  darjan: 'dozen',
};

export const SHARED_CURRENCY = ['rupaye', 'rupaya', 'rupay', 'rupee', 'rupees', 'rupiya', 'rs', 'inr'];

export const SHARED_PER = ['per', 'prati', 'har', 'each'];

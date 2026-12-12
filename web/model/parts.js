// Nama material, morph, dan angka dari data GLB (ruang geometri, meter).

// Tinggi tengah mata dan batas zona pipi.
export const EYE_Y = 1.489;
const CHEEK = { top: EYE_Y - 0.011, bottom: EYE_Y - 0.048, minX: 0.017 };

export const MORPH = {
  blink: 'まばたき', smileEyes: '笑い', smileBrow: 'にこり', smileMouth: '口角上げ',
  blush: '照れ', worry: '困る', pout: '(○｀ε´○)', glare: 'じと目',
  winceL: 'ウィンク', winceR: 'ウィンク右', stretchL: '左口横広げ', stretchR: '右口横広げ',
  calm: 'なごみ', surprise: 'びっくり', mouthA: 'あ', mouthO: 'お',
};

// Morph "hat off" di PMX hanya membuat dua material ini transparan; rambut di baliknya utuh.
export const VEIL = ['头巾1', '头巾2'];
export const HAIR = new Set(['MI_Hair', 'MI_Bangs', 'MI_Bangs+', ...VEIL]);
export const FACE = new Set(['face', 'Cheek', 'nose', 'lip', 'kou', 'teeth', 'she', 'MI_Eye', '白', 'bai2',
  'jie', 'mei', 'ear', 'hou', 'MI_Eye hi', 'MI_Eye hi2']);

// 'L' = pipi kiri karakter (+X), 'R' = pipi kanan, selain itu 'face'. g = titik di ruang geometri.
export function region(g) {
  if (g.y < CHEEK.top && g.y > CHEEK.bottom && Math.abs(g.x) > CHEEK.minX) return g.x > 0 ? 'L' : 'R';
  return 'face';
}

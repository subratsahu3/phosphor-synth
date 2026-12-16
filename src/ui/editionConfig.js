/**
 * Edition configuration separating Normal (core XY vector synth)
 * and Pro (structural biology, docking, cheminformatics, Cryo-EM).
 */

export const EDITIONS = {
  normal: {
    id: 'normal',
    label: 'Normal',
    subtitle: 'Stereo XY vector synthesizer',
    showProPanel: false,
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    subtitle: 'XY vector synth and structural biology workbench',
    showProPanel: true,
  },
};

export function resolveInitialEdition(search = '', hash = '') {
  try {
    const params = new URLSearchParams(search || '');
    const q = (params.get('edition') || '').toLowerCase();
    if (q === 'pro' || q === 'normal') return q;
  } catch {
    // Ignore malformed query string
  }
  if (typeof hash === 'string' && hash.includes('pro')) return 'pro';
  return 'normal';
}

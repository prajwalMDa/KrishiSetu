const CATEGORY_THEME = {
  Vegetables: { fg: '#15803d', bg: '#dcfce7', accent: '#86efac' },
  Fruits: { fg: '#b45309', bg: '#fef3c7', accent: '#fcd34d' },
  Grains: { fg: '#854d0e', bg: '#fef9c3', accent: '#fde047' },
  'Leafy Greens': { fg: '#166534', bg: '#d1fae5', accent: '#6ee7b7' }
};

/**
 * Generates a clean category-tinted background with a centered upload symbol when no photo is set.
 */
export function getCategoryFallbackImage(category = 'Vegetables') {
  const theme = CATEGORY_THEME[category] || {
    fg: '#1e5235',
    bg: '#e8f2ea',
    accent: '#a7f3d0'
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${theme.bg}"/>
        <stop offset="100%" stop-color="#ffffff"/>
      </linearGradient>
    </defs>
    <rect width="600" height="360" fill="url(#g)"/>
    <circle cx="95" cy="70" r="64" fill="${theme.accent}" fill-opacity="0.28"/>
    <circle cx="515" cy="295" r="82" fill="${theme.accent}" fill-opacity="0.24"/>
    <circle cx="300" cy="180" r="46" fill="${theme.fg}" fill-opacity="0.1" stroke="${theme.fg}" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="6 5"/>
    <path d="M300 193 V162 M288 174 L300 162 L312 174 M282 187 V195 C282 198.3 284.7 201 288 201 H312 C315.3 201 318 198.3 318 195 V187" fill="none" stroke="${theme.fg}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

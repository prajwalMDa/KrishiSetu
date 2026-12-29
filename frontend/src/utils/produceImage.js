const CATEGORY_THEME = {
  Vegetables: { fg: '#15803d', bg: '#dcfce7', accent: '#86efac', subtitle: 'Fresh Harvest Produce' },
  Fruits: { fg: '#b45309', bg: '#fef3c7', accent: '#fcd34d', subtitle: 'Orchard & Farm Fruit' },
  Grains: { fg: '#854d0e', bg: '#fef9c3', accent: '#fde047', subtitle: 'Millets & Direct Grains' },
  'Leafy Greens': { fg: '#166534', bg: '#d1fae5', accent: '#6ee7b7', subtitle: 'Morning Cut Greens' }
};

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a clean category-matched KrishiSetu SVG artwork URL when no photo is uploaded.
 */
export function getCategoryFallbackImage(category = 'Vegetables', cropName = '') {
  const theme = CATEGORY_THEME[category] || {
    fg: '#1e5235',
    bg: '#e8f2ea',
    accent: '#a7f3d0',
    subtitle: 'KrishiSetu Karnataka'
  };
  const safeCat = escapeXml(category || 'Produce');
  const title = escapeXml((cropName || theme.subtitle).trim().slice(0, 26));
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
    <circle cx="300" cy="142" r="54" fill="${theme.fg}" fill-opacity="0.12" stroke="${theme.fg}" stroke-opacity="0.24" stroke-width="2"/>
    <path d="M276 168 h48 M300 168 V138 M300 144 C290 132 276 132 276 142 C276 150 288 154 300 144 Z M300 140 C310 124 326 124 326 136 C326 146 314 150 300 140 Z" fill="none" stroke="${theme.fg}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="228" y="212" width="144" height="26" rx="13" fill="${theme.fg}" fill-opacity="0.12"/>
    <text x="300" y="230" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="${theme.fg}" letter-spacing="0.6">${safeCat.toUpperCase()}</text>
    <text x="300" y="274" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#0f2e1c">${title}</text>
    <text x="300" y="302" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="600" fill="#475569">KRISHISETU KARNATAKA DIRECT FARM</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

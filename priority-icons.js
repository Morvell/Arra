// SVG иконки приоритетов (в стиле Jira)
const PRIORITY_ICONS = {
  highest: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 2L12 6H9V10H7V6H4L8 2Z" fill="#DE350B"/>
    <path d="M8 6L12 10H9V14H7V10H4L8 6Z" fill="#DE350B"/>
  </svg>`,
  
  high: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 3L12 7H9V13H7V7H4L8 3Z" fill="#FF5630"/>
  </svg>`,
  
  medium: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 7H14V9H2V7Z" fill="#FF991F"/>
    <path d="M2 11H14V13H2V11Z" fill="#FF991F"/>
  </svg>`,
  
  low: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 13L4 9H7V3H9V9H12L8 13Z" fill="#00875A"/>
  </svg>`,
  
  lowest: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M8 10L4 6H7V2H9V6H12L8 10Z" fill="#0065FF"/>
    <path d="M8 14L4 10H7V6H9V10H12L8 14Z" fill="#0065FF"/>
  </svg>`
};

// Конвертация SVG в data URL
function getSvgDataUrl(svg) {
  const encoded = encodeURIComponent(svg);
  return `data:image/svg+xml,${encoded}`;
}

// Экспорт для использования в других модулях
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PRIORITY_ICONS, getSvgDataUrl };
}


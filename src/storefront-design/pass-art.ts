// Shared by every pass. Drawing the linework once avoids a separate SVG tree
// and a live noise filter for each product in the scrolling catalog.
const lines = Array.from({ length: 54 }, (_, index) => {
  const t = index / 53
  const curve = [110 + 162*t, 287, 265 + 115*t, 204 - 105*t, 191 - 43*t, 60 + 143*t,
    286 + 27*t, 75 + 68*t, 380 + 52*t, 196 + 9*t, 436, 60 + 103*t].map(Math.round)
  const d = 'M' + curve.slice(0, 2).join(' ') + 'C' + curve.slice(2, 8).join(' ') + 'S' + curve.slice(8).join(' ')
  return '<path opacity="' + (.42 + .45 * Math.sin(t * Math.PI)).toFixed(2) + '" d="' + d + '"/>'
})
const etching = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250" fill="none">
  <defs>
    <linearGradient id="foil" x1="0" y1=".1" x2="1" y2=".9">
      <stop stop-color="#90c8fc"/><stop offset=".28" stop-color="#f6fbff"/>
      <stop offset=".43" stop-color="#9bbde6"/><stop offset=".6" stop-color="#d4dcff"/>
      <stop offset=".78" stop-color="#ecfcff"/><stop offset="1" stop-color="#799bd4"/>
    </linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".83" numOctaves="3" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/></filter>
  </defs>
  <g stroke="url(#foil)" stroke-width=".76">${lines.join('')}</g>
  <rect width="400" height="250" filter="url(#grain)" opacity=".15"/>
</svg>`

export const passTexture = 'url("data:image/svg+xml,' + encodeURIComponent(etching) + '")'

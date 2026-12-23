import * as THREE from 'three';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finishTex(canvas, { repeat = true, srgb = true, maxAniso = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// Procedural grayscale luminance bump map derived from any diffuse canvas!
function makeBumpFromCanvas(srcCanvas, contrast = 1.35, maxAniso = 4) {
  const w = Math.min(256, srcCanvas.width);
  const h = Math.min(256, srcCanvas.height);
  const [c, g] = makeCanvas(w, h);
  g.drawImage(srcCanvas, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    lum = Math.max(0, Math.min(255, (lum - 128) * contrast + 128));
    d[i] = d[i + 1] = d[i + 2] = lum;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return finishTex(c, { repeat: true, srgb: false, maxAniso });
}

// =========================================================================
// GTA VC / SA STYLE CALIFORNIA COASTAL CITY TITLE KEY ART PAINTER
// =========================================================================
export function paintTitleArtwork(canvas) {
  const w = canvas.width = 960;
  const h = canvas.height = 460;
  const g = canvas.getContext('2d');

  // 1. Vibrant California Golden-Sunset Sky Gradient
  const sky = g.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0.0, '#1e1b4b');
  sky.addColorStop(0.28, '#581c87');
  sky.addColorStop(0.55, '#db2777');
  sky.addColorStop(0.78, '#f97316');
  sky.addColorStop(1.0, '#fde047');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // Subtle retro halftone / sunset glow bands
  const sunX = w * 0.63, sunY = h * 0.53;
  const sunGlow = g.createRadialGradient(sunX, sunY, 18, sunX, sunY, 240);
  sunGlow.addColorStop(0, 'rgba(255,250,210,0.95)');
  sunGlow.addColorStop(0.32, 'rgba(253,186,116,0.52)');
  sunGlow.addColorStop(1, 'rgba(251,146,60,0)');
  g.fillStyle = sunGlow;
  g.fillRect(0, 0, w, h);

  // Glowing California Sun Disc with classic Vice City horizontal slices
  g.save();
  g.beginPath();
  g.arc(sunX, sunY, 74, 0, Math.PI * 2);
  g.clip();
  const sGrad = g.createLinearGradient(0, sunY - 74, 0, sunY + 74);
  sGrad.addColorStop(0, '#fef9c3');
  sGrad.addColorStop(0.55, '#facc15');
  sGrad.addColorStop(1, '#fb7185');
  g.fillStyle = sGrad;
  g.fillRect(sunX - 80, sunY - 80, 160, 160);
  g.fillStyle = 'rgba(219,39,119,0.55)';
  for (let sy = sunY + 12; sy < sunY + 75; sy += 13) {
    g.fillRect(sunX - 80, sy, 160, 3 + (sy - sunY) * 0.06);
  }
  g.restore();

  // 2. Distant Sierra Mountain Range (Mount Theft)
  g.fillStyle = '#3b1c5a';
  g.beginPath();
  g.moveTo(0, h * 0.68);
  g.lineTo(110, h * 0.34);
  g.lineTo(225, h * 0.24);
  g.lineTo(350, h * 0.45);
  g.lineTo(485, h * 0.36);
  g.lineTo(630, h * 0.56);
  g.lineTo(800, h * 0.46);
  g.lineTo(w, h * 0.62);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();

  // Mountain sunlit ridge highlights
  g.fillStyle = 'rgba(251,146,60,0.22)';
  g.beginPath();
  g.moveTo(225, h * 0.24);
  g.lineTo(288, h * 0.44);
  g.lineTo(210, h * 0.42);
  g.closePath();
  g.fill();

  // Midground Vinewood Hills with iconic white "THEFT CITY" hillside sign!
  g.fillStyle = '#241442';
  g.beginPath();
  g.moveTo(0, h * 0.72);
  g.quadraticCurveTo(180, h * 0.48, 365, h * 0.56);
  g.quadraticCurveTo(510, h * 0.46, 670, h * 0.65);
  g.lineTo(w, h * 0.64);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();

  // Miniature Hollywood-style hillside sign on the ridge
  g.save();
  g.fillStyle = 'rgba(255,255,255,0.90)';
  g.font = '900 17px sans-serif';
  g.letterSpacing = '3px';
  g.fillText('THEFT CITY', 432, h * 0.555);
  g.restore();

  // 3. California Coastal Skyline Silhouettes (Art-Deco & Glass Towers with warm lit windows!)
  const towers = [
    [295, 196, 36, 130], [336, 165, 42, 160], [382, 212, 34, 114],
    [422, 182, 46, 144], [474, 218, 38, 108], [520, 174, 48, 152],
    [575, 205, 42, 122], [626, 224, 34, 102], [728, 218, 30, 108],
    [762, 198, 38, 128], [806, 226, 32, 100],
  ];
  const rng = makeRng(777);
  for (const [tx, ty, tw, th] of towers) {
    g.fillStyle = '#140e2b';
    g.fillRect(tx, ty, tw, th);
    // Warm sunlit edge highlight facing sun
    g.fillStyle = 'rgba(253,186,116,0.34)';
    g.fillRect(tx + tw - 3, ty, 3, th);
    // Crisp lit office window dots
    for (let wy = ty + 8; wy < ty + th - 14; wy += 9) {
      for (let wx = tx + 5; wx < tx + tw - 7; wx += 7) {
        if (rng() < 0.45) {
          g.fillStyle = rng() < 0.7 ? 'rgba(254,240,138,0.82)' : 'rgba(56,189,248,0.75)';
          g.fillRect(wx, wy, 4, 4);
        }
      }
    }
  }

  // Helicopter silhouette patrolling the sunset sky
  g.fillStyle = '#120a24';
  g.beginPath();
  g.ellipse(760, 116, 17, 7, -0.08, 0, Math.PI * 2);
  g.fill();
  g.fillRect(774, 113, 24, 3);
  g.fillRect(795, 107, 4, 10);
  g.fillRect(736, 106, 48, 2.5);

  // 4. Shimmering Pacific Ocean & Ocean Beach Boulevard
  const waterY = h * 0.71;
  const sea = g.createLinearGradient(0, waterY, 0, h);
  sea.addColorStop(0, '#be185d');
  sea.addColorStop(0.32, '#1e3a8a');
  sea.addColorStop(1, '#0b1120');
  g.fillStyle = sea;
  g.fillRect(0, waterY, w, h - waterY);

  // Golden sun shimmer stripes on ocean water
  for (let i = 0; i < 24; i++) {
    const yy = waterY + 6 + i * 5.2;
    const sw = Math.max(12, 130 - i * 4.2 + Math.sin(i * 1.9) * 16);
    g.fillStyle = `rgba(254, 240, 138, ${Math.max(0.08, 0.72 - i * 0.025)})`;
    g.fillRect(sunX - sw * 0.5, yy, sw, 2.4);
  }

  // Coastal Boulevard & Beach foreground silhouette
  g.fillStyle = '#0f1024';
  g.beginPath();
  g.moveTo(0, h * 0.79);
  g.quadraticCurveTo(w * 0.36, h * 0.72, w * 0.62, h * 0.86);
  g.lineTo(w, h * 0.80);
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.closePath();
  g.fill();

  // Neon street dash reflection along foreground boulevard
  g.strokeStyle = 'rgba(250,204,21,0.55)';
  g.lineWidth = 3;
  g.setLineDash([22, 16]);
  g.beginPath();
  g.moveTo(0, h * 0.89);
  g.quadraticCurveTo(w * 0.32, h * 0.84, w * 0.56, h * 0.96);
  g.stroke();
  g.setLineDash([]);

  // 5. Stylized California Supercar Silhouette on left coastal road
  g.save();
  g.translate(185, h * 0.835);
  g.fillStyle = '#dc2626';
  g.beginPath();
  g.moveTo(-64, 16); g.lineTo(-56, -4); g.lineTo(-22, -16); g.lineTo(24, -15);
  g.lineTo(58, -2); g.lineTo(66, 16); g.closePath();
  g.fill();
  g.fillStyle = '#0f172a';
  g.beginPath(); g.moveTo(-20, -13); g.lineTo(20, -12); g.lineTo(34, -2); g.lineTo(-32, -2); g.closePath(); g.fill();
  g.fillStyle = '#111827';
  g.beginPath(); g.arc(-36, 16, 12, 0, Math.PI * 2); g.arc(38, 16, 12, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e2e8f0';
  g.beginPath(); g.arc(-36, 16, 6, 0, Math.PI * 2); g.arc(38, 16, 6, 0, Math.PI * 2); g.fill();
  // Glowing red taillight & bright headlights
  g.fillStyle = '#fef08a'; g.fillRect(58, 1, 10, 5);
  g.fillStyle = '#ff2244'; g.fillRect(-64, 2, 10, 5);
  g.restore();

  // 6. Iconic California Palm Tree Silhouettes Framing Left & Right
  function drawPalm(bx, by, topX, topY, scale) {
    g.strokeStyle = '#090617';
    g.lineWidth = 10 * scale;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo((bx + topX) * 0.5 - 18 * scale, (by + topY) * 0.5, topX, topY);
    g.stroke();
    g.fillStyle = '#090617';
    const fronds = [-2.55, -1.95, -1.25, -0.55, 0.15, 0.72, -3.05];
    for (const a of fronds) {
      const len = (54 + (Math.abs(a) % 1) * 20) * scale;
      const ex = topX + Math.cos(a) * len;
      const ey = topY + Math.sin(a) * len + 18 * scale;
      g.beginPath();
      g.moveTo(topX, topY);
      g.quadraticCurveTo(topX + Math.cos(a) * len * 0.55, topY + Math.sin(a) * len * 0.55 - 12 * scale, ex, ey);
      g.quadraticCurveTo(topX + Math.cos(a) * len * 0.52, topY + Math.sin(a) * len * 0.52 + 6 * scale, topX, topY);
      g.fill();
    }
  }
  drawPalm(52, h + 10, 106, 142, 1.25);
  drawPalm(124, h + 10, 165, 224, 0.85);
  drawPalm(w - 58, h + 10, w - 118, 128, 1.32);
  drawPalm(w - 138, h + 10, w - 186, 218, 0.82);

  // Subtle GTA comic-poster framing border & glossy vignette
  const vig = g.createLinearGradient(0, 0, 0, h);
  vig.addColorStop(0, 'rgba(9,6,23,0.18)');
  vig.addColorStop(0.75, 'rgba(9,6,23,0)');
  vig.addColorStop(1, 'rgba(9,6,23,0.68)');
  g.fillStyle = vig;
  g.fillRect(0, 0, w, h);

  // Classic Bold GTA-Style Typography Overlay inside the Poster!
  g.save();
  g.textAlign = 'center';
  g.font = '900 14px sans-serif';
  g.fillStyle = '#fde68a';
  g.fillText('CALIFORNIA OPEN-WORLD SANDBOX', w * 0.5, 58);

  g.font = 'italic 900 84px "Arial Black", Impact, sans-serif';
  g.lineWidth = 11;
  g.strokeStyle = '#090617';
  g.strokeText('THEFT CITY', w * 0.5, 134);
  const titleGrad = g.createLinearGradient(0, 66, 0, 142);
  titleGrad.addColorStop(0, '#ffffff');
  titleGrad.addColorStop(0.55, '#fde047');
  titleGrad.addColorStop(1, '#f97316');
  g.fillStyle = titleGrad;
  g.fillText('THEFT CITY', w * 0.5, 134);
  g.restore();
}

export function createTextures(renderer) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
  const opts = (repeat = true, srgb = true) => ({ repeat, srgb, maxAniso });

  // 1. Organic Ground, Cliff & Sand Terrain Detail Texture + Bump (blends with vertex biome colors!)
  const [tdC, td] = makeCanvas(512, 512);
  {
    const rng = makeRng(55);
    td.fillStyle = '#dad8d2';
    td.fillRect(0, 0, 512, 512);
    // Soft broad organic soil/rock patches
    for (let i = 0; i < 95; i++) {
      const dark = rng() < 0.52;
      td.fillStyle = dark ? 'rgba(110,104,96,0.11)' : 'rgba(255,252,244,0.10)';
      td.beginPath();
      td.ellipse(rng() * 512, rng() * 512, 16 + rng() * 54, 10 + rng() * 34, rng() * Math.PI, 0, Math.PI * 2);
      td.fill();
    }
    // Subtle stratified coastal rock & soil micro-streaks
    for (let i = 0; i < 240; i++) {
      const x = rng() * 512, y = rng() * 512;
      td.strokeStyle = rng() < 0.5 ? 'rgba(95,90,82,0.12)' : 'rgba(248,244,234,0.10)';
      td.lineWidth = 1 + rng() * 2.5;
      td.beginPath();
      td.moveTo(x, y);
      td.lineTo(x + 12 + rng() * 36, y + (rng() - 0.5) * 8);
      td.stroke();
    }
    // Fine natural mineral / sand / turf grain
    for (let i = 0; i < 28000; i++) {
      const v = 178 + Math.floor(rng() * 76);
      td.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
      td.fillRect(rng() * 512, rng() * 512, 1.2 + rng() * 2.8, 1.2 + rng() * 2.8);
    }
    // Crisp small pebbles & rock flecks
    for (let i = 0; i < 650; i++) {
      const v = rng() < 0.55 ? 148 + Math.floor(rng() * 32) : 226 + Math.floor(rng() * 26);
      td.fillStyle = `rgba(${v},${v - 2},${v - 5},0.55)`;
      td.beginPath();
      td.arc(rng() * 512, rng() * 512, 0.9 + rng() * 2.1, 0, Math.PI * 2);
      td.fill();
    }
  }
  const terrainDetailTex = finishTex(tdC, opts(true, true));
  const terrainBumpTex = makeBumpFromCanvas(tdC, 2.2, maxAniso);

  // 2. Refined Asphalt + Bump (mineral aggregate, hairline cracks, wheel-path polish)
  const [asphC, asph] = makeCanvas(512, 512);
  {
    const rng = makeRng(101);
    asph.fillStyle = '#323740';
    asph.fillRect(0, 0, 512, 512);
    // Subtle weathered patches & repairs
    for (let i = 0; i < 18; i++) {
      asph.fillStyle = rng() < 0.5 ? 'rgba(18,22,28,0.22)' : 'rgba(68,74,84,0.14)';
      asph.beginPath();
      asph.ellipse(rng() * 512, rng() * 512, 26 + rng() * 60, 14 + rng() * 34, rng() * 3, 0, Math.PI * 2);
      asph.fill();
    }
    // Multi-scale mineral aggregate grain
    for (let i = 0; i < 28000; i++) {
      const v = 34 + Math.floor(rng() * 48);
      asph.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      asph.fillRect(rng() * 512, rng() * 512, 1.0 + rng() * 2.2, 1.0 + rng() * 2.2);
    }
    // Brighter quartz flecks for sun-baked California asphalt
    for (let i = 0; i < 1800; i++) {
      const v = 90 + Math.floor(rng() * 45);
      asph.fillStyle = `rgba(${v},${v + 1},${v + 3},0.35)`;
      asph.fillRect(rng() * 512, rng() * 512, 1.2, 1.2);
    }
    // Subtle hairline tar-sealed cracks
    asph.strokeStyle = 'rgba(16,18,22,0.45)';
    for (let c = 0; c < 6; c++) {
      asph.lineWidth = 1 + rng() * 1.1;
      asph.beginPath();
      let cx = rng() * 512, cy = rng() * 512;
      asph.moveTo(cx, cy);
      for (let s = 0; s < 6; s++) {
        cx += (rng() - 0.5) * 38;
        cy += 10 + rng() * 24;
        asph.lineTo(cx, cy);
      }
      asph.stroke();
    }
  }
  const asphaltTex = finishTex(asphC, opts(true, true));
  const asphaltBumpTex = makeBumpFromCanvas(asphC, 1.85, maxAniso);

  // 3. California 4-Lane Boulevard & 2-Lane Urban Street Textures (with tire wear, Botts dots, bike-lane edge lines)
  let texturesTwo;
  const [roadC, road] = makeCanvas(512, 512);
  {
    const rng = makeRng(137);
    road.drawImage(asphC, 0, 0);
    // Subtle gutter-side darkening/wear
    for (const [gx, gw] of [[0, 28], [484, 28]]) {
      const gr = road.createLinearGradient(gx, 0, gx + gw, 0);
      gr.addColorStop(gx === 0 ? 0 : 1, 'rgba(16,18,22,0.34)');
      gr.addColorStop(gx === 0 ? 1 : 0, 'rgba(16,18,22,0)');
      road.fillStyle = gr;
      road.fillRect(gx, 0, gw, 512);
    }
    // Draw 2-lane urban texture first
    const [twoC, two] = makeCanvas(512, 512);
    two.drawImage(roadC, 0, 0);
    // Subtle wheel-path tire polish for 2 lanes
    two.fillStyle = 'rgba(20,24,30,0.22)';
    two.fillRect(88, 0, 42, 512);
    two.fillRect(156, 0, 42, 512);
    two.fillRect(314, 0, 42, 512);
    two.fillRect(382, 0, 42, 512);
    // Double yellow California centerline + raised yellow Botts' dots
    two.fillStyle = '#f2be26';
    two.fillRect(245, 0, 7, 512);
    two.fillRect(260, 0, 7, 512);
    two.fillStyle = '#ffe58a';
    for (let y = 16; y < 512; y += 48) {
      two.beginPath(); two.arc(256, y, 2.6, 0, Math.PI * 2); two.fill();
    }
    // Crisp white outer edge lines (bike/parking edge)
    two.fillStyle = 'rgba(242,245,248,0.88)';
    two.fillRect(22, 0, 6, 512);
    two.fillRect(484, 0, 6, 512);
    texturesTwo = finishTex(twoC, opts(true, true));

    // 4-lane Boulevard wheel tracks
    road.fillStyle = 'rgba(20,24,30,0.24)';
    for (const lx of [58, 102, 166, 204, 290, 328, 392, 436]) {
      road.fillRect(lx, 0, 22, 512);
    }
    // Slight wear speckles on markings
    const addStripeWear = (ctx, x, y, w, h) => {
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(52,58,68,${0.08 + rng() * 0.14})`;
        ctx.fillRect(x + rng() * w, y + rng() * h, 1.5 + rng() * 2, 2 + rng() * 4);
      }
    };
    // Double yellow California centerline + median Botts' dots
    road.fillStyle = '#f5c22b';
    road.fillRect(244, 0, 8, 512);
    road.fillRect(260, 0, 8, 512);
    road.fillStyle = '#ffe899';
    for (let y = 20; y < 512; y += 42) {
      road.beginPath(); road.arc(256, y, 2.8, 0, Math.PI * 2); road.fill();
    }
    // Outer white edge lines
    road.fillStyle = 'rgba(244,247,252,0.90)';
    road.fillRect(18, 0, 7, 512);
    road.fillRect(487, 0, 7, 512);
    // Dashed white lane dividers + reflective white Botts' dots
    road.fillStyle = 'rgba(242,245,250,0.82)';
    for (let y = 16; y < 512; y += 96) {
      road.fillRect(132, y, 6, 48);
      road.fillRect(374, y, 6, 48);
      addStripeWear(road, 132, y, 6, 48);
      addStripeWear(road, 374, y, 6, 48);
      road.fillStyle = 'rgba(255,255,255,0.92)';
      road.beginPath(); road.arc(135, y + 72, 2.5, 0, Math.PI * 2); road.fill();
      road.beginPath(); road.arc(377, y + 72, 2.5, 0, Math.PI * 2); road.fill();
      road.fillStyle = 'rgba(242,245,250,0.82)';
    }
  }
  const roadAvenueTex = finishTex(roadC, opts(true, true));

  // 3b. Pacific Coast Highway / Mountain Road Texture (shoulders + rumble strips + double yellow)
  const [hwC, hw] = makeCanvas(512, 512);
  {
    hw.drawImage(asphC, 0, 0);
    // Slightly darker, weathered highway tarmac
    hw.fillStyle = 'rgba(20,24,30,0.18)';
    hw.fillRect(0, 0, 512, 512);
    // Lighter dust-dusted paved outer shoulders
    hw.fillStyle = 'rgba(130,124,112,0.16)';
    hw.fillRect(0, 0, 44, 512);
    hw.fillRect(468, 0, 44, 512);
    // Subtle milled shoulder rumble strips outside fog lines
    hw.fillStyle = 'rgba(16,18,22,0.48)';
    for (let y = 8; y < 512; y += 16) {
      hw.fillRect(16, y, 16, 6);
      hw.fillRect(480, y, 16, 6);
    }
    // Tire tracks
    hw.fillStyle = 'rgba(16,20,26,0.22)';
    hw.fillRect(98, 0, 36, 512);
    hw.fillRect(168, 0, 36, 512);
    hw.fillRect(308, 0, 36, 512);
    hw.fillRect(378, 0, 36, 512);
    // Crisp bright white fog lines
    hw.fillStyle = 'rgba(246,248,252,0.92)';
    hw.fillRect(40, 0, 9, 512);
    hw.fillRect(463, 0, 9, 512);
    // Double yellow California centerline
    hw.fillStyle = '#f2be26';
    hw.fillRect(244, 0, 8, 512);
    hw.fillRect(260, 0, 8, 512);
    hw.fillStyle = '#ffe588';
    for (let y = 24; y < 512; y += 64) {
      hw.beginPath(); hw.arc(256, y, 2.5, 0, Math.PI * 2); hw.fill();
    }
  }
  const highwayTex = finishTex(hwC, opts(true, true));

  // 4. Mountain Dirt Trail Texture + Bump
  const [drC, dr] = makeCanvas(512, 512);
  {
    const rng = makeRng(212);
    dr.fillStyle = '#9c7853';
    dr.fillRect(0, 0, 512, 512);
    // Tire ruts along dirt trail
    dr.fillStyle = 'rgba(112,78,44,0.34)';
    dr.fillRect(92, 0, 86, 512);
    dr.fillRect(334, 0, 86, 512);
    for (let i = 0; i < 18000; i++) {
      const sh = Math.floor((rng() - 0.5) * 44);
      dr.fillStyle = `rgb(${156 + sh},${120 + sh},${82 + Math.floor(sh * 0.7)})`;
      dr.fillRect(rng() * 512, rng() * 512, 2 + rng() * 3, 2 + rng() * 3);
    }
    // Small pebbles
    for (let i = 0; i < 320; i++) {
      dr.fillStyle = rng() < 0.5 ? '#c4b5a3' : '#6c533c';
      dr.beginPath();
      dr.arc(rng() * 512, rng() * 512, 1.5 + rng() * 3.5, 0, Math.PI * 2);
      dr.fill();
    }
  }
  const dirtRoadTex = finishTex(drC, opts(true, true));
  const dirtBumpTex = makeBumpFromCanvas(drC, 1.8, maxAniso);

  // 5. Warm Sunlit Southern California Brushed Concrete Sidewalk + Bump
  const [swC, sw] = makeCanvas(512, 512);
  {
    const rng = makeRng(202);
    sw.fillStyle = '#dcd6ca';
    sw.fillRect(0, 0, 512, 512);
    // Subtle per-slab tone variation (4x4 slabs)
    for (let ry = 0; ry < 4; ry++) {
      for (let cx = 0; cx < 4; cx++) {
        const d = Math.floor((rng() - 0.5) * 14);
        sw.fillStyle = `rgb(${219 + d},${213 + d},${201 + d})`;
        sw.fillRect(cx * 128, ry * 128, 128, 128);
      }
    }
    // Fine broom-finish horizontal streaks
    for (let y = 0; y < 512; y += 2) {
      sw.fillStyle = rng() < 0.5 ? 'rgba(255,253,248,0.08)' : 'rgba(130,124,114,0.07)';
      sw.fillRect(0, y, 512, 1);
    }
    // Mineral speckle grain
    for (let i = 0; i < 14000; i++) {
      const v = 192 + Math.floor(rng() * 44);
      sw.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
      sw.fillRect(rng() * 512, rng() * 512, 1.6, 1.6);
    }
    // Expansion joints + crisp highlight lip
    for (let k = 0; k <= 4; k++) {
      const p = k * 128;
      sw.strokeStyle = 'rgba(105,100,90,0.52)';
      sw.lineWidth = 3;
      sw.beginPath(); sw.moveTo(p, 0); sw.lineTo(p, 512); sw.stroke();
      sw.beginPath(); sw.moveTo(0, p); sw.lineTo(512, p); sw.stroke();
      sw.strokeStyle = 'rgba(255,252,245,0.38)';
      sw.lineWidth = 1.5;
      sw.beginPath(); sw.moveTo(p + 2, 0); sw.lineTo(p + 2, 512); sw.stroke();
      sw.beginPath(); sw.moveTo(0, p + 2); sw.lineTo(512, p + 2); sw.stroke();
    }
    // Subtle outer bevel edge shadow along V/U boundaries
    sw.strokeStyle = 'rgba(85,80,72,0.18)';
    sw.lineWidth = 6;
    sw.strokeRect(0, 0, 512, 512);
  }
  const sidewalkTex = finishTex(swC, opts(true, true));
  const sidewalkBumpTex = makeBumpFromCanvas(swC, 1.65, maxAniso);

  // 5b. Concrete Curbstone, Red Fire-Lane Curb, Drainage Gutter, ADA Tactile Pad & Coastal Timber Boardwalk
  function makeCurbCanvas(baseRGB, paintRed = false) {
    const [c, g] = makeCanvas(512, 128);
    const rng = makeRng(paintRed ? 411 : 409);
    g.fillStyle = `rgb(${baseRGB[0]},${baseRGB[1]},${baseRGB[2]})`;
    g.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 4500; i++) {
      const d = Math.floor((rng() - 0.5) * 28);
      g.fillStyle = `rgba(${baseRGB[0] + d},${baseRGB[1] + d},${baseRGB[2] + d},0.45)`;
      g.fillRect(rng() * 512, rng() * 128, 2, 2);
    }
    // Bottom gutter grime gradient
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, paintRed ? 'rgba(255,220,210,0.14)' : 'rgba(255,252,246,0.16)');
    gr.addColorStop(0.75, 'rgba(60,55,48,0.0)');
    gr.addColorStop(1, 'rgba(42,38,34,0.34)');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
    // Scuffed chips on red paint
    if (paintRed) {
      for (let i = 0; i < 65; i++) {
        g.fillStyle = `rgba(196,190,178,${0.18 + rng() * 0.25})`;
        g.fillRect(rng() * 512, rng() * 128, 3 + rng() * 10, 2 + rng() * 5);
      }
    }
    // Vertical stone expansion joints every 128px
    g.strokeStyle = 'rgba(60,55,48,0.52)';
    g.lineWidth = 3;
    for (let x = 0; x <= 512; x += 128) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke();
    }
    return finishTex(c, opts(true, true));
  }
  const curbTex = makeCurbCanvas([204, 198, 186], false);
  const curbRedTex = makeCurbCanvas([196, 59, 51], true);

  const [gtC, gt] = makeCanvas(256, 256);
  {
    const rng = makeRng(421);
    gt.fillStyle = '#beb8ac';
    gt.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4000; i++) {
      const v = 165 + Math.floor(rng() * 42);
      gt.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
      gt.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
    // Gutter asphalt-side darkening & center drainage flow seam
    const gr = gt.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(34,38,44,0.34)');
    gr.addColorStop(0.28, 'rgba(70,68,62,0.08)');
    gr.addColorStop(0.8, 'rgba(255,252,245,0.08)');
    gr.addColorStop(1, 'rgba(60,56,50,0.28)');
    gt.fillStyle = gr; gt.fillRect(0, 0, 256, 256);
    gt.strokeStyle = 'rgba(78,74,66,0.42)';
    gt.lineWidth = 3;
    gt.beginPath(); gt.moveTo(0, 128); gt.lineTo(256, 128); gt.stroke();
  }
  const gutterTex = finishTex(gtC, opts(true, true));

  // Yellow ADA truncated-dome tactile warning pad
  const [tcC, tc] = makeCanvas(256, 128);
  {
    tc.fillStyle = '#eab308';
    tc.fillRect(0, 0, 256, 128);
    tc.strokeStyle = '#ca8a04';
    tc.lineWidth = 6;
    tc.strokeRect(3, 3, 250, 122);
    for (let y = 16; y < 120; y += 20) {
      for (let x = 16; x < 248; x += 20) {
        tc.fillStyle = '#a16207';
        tc.beginPath(); tc.arc(x + 1, y + 1.5, 5.2, 0, Math.PI * 2); tc.fill();
        tc.fillStyle = '#fde047';
        tc.beginPath(); tc.arc(x, y, 4.6, 0, Math.PI * 2); tc.fill();
      }
    }
  }
  const tactileTex = finishTex(tcC, opts(false, true));

  // Sun-bleached California Coastal Timber Boardwalk + Bump
  const [bwC, bw] = makeCanvas(512, 512);
  {
    const rng = makeRng(431);
    bw.fillStyle = '#c4a67d';
    bw.fillRect(0, 0, 512, 512);
    const plankH = 32;
    for (let y = 0; y < 512; y += plankH) {
      const d = Math.floor((rng() - 0.5) * 24);
      bw.fillStyle = `rgb(${194 + d},${162 + Math.floor(d * 0.85)},${120 + Math.floor(d * 0.7)})`;
      bw.fillRect(0, y + 2, 512, plankH - 4);
      // Subtle wood grain lines
      for (let g = 0; g < 6; g++) {
        bw.fillStyle = rng() < 0.5 ? 'rgba(110,82,52,0.12)' : 'rgba(245,232,210,0.12)';
        bw.fillRect(0, y + 4 + rng() * (plankH - 8), 512, 1.5);
      }
      // Gap seam between planks
      bw.fillStyle = '#5c4630';
      bw.fillRect(0, y, 512, 2.5);
      // Nail heads along stringer lines
      bw.fillStyle = '#47392d';
      for (const nx of [44, 256, 468]) {
        bw.beginPath(); bw.arc(nx, y + 10, 2, 0, Math.PI * 2); bw.fill();
        bw.beginPath(); bw.arc(nx, y + 22, 2, 0, Math.PI * 2); bw.fill();
      }
    }
  }
  const boardwalkTex = finishTex(bwC, opts(true, true));
  const boardwalkBumpTex = makeBumpFromCanvas(bwC, 1.9, maxAniso);

  // 6. Terracotta Spanish Roof Tiles + Bump (Iconic California & GTA SA/VC!)
  const [trC, tr] = makeCanvas(512, 512);
  {
    const rng = makeRng(319);
    tr.fillStyle = '#b85035';
    tr.fillRect(0, 0, 512, 512);
    const rowH = 32, colW = 32;
    for (let r = 0; r < 16; r++) {
      for (let c = 0; c < 16; c++) {
        const x = c * colW, y = r * rowH;
        const sh = Math.floor((rng() - 0.5) * 28);
        const gr = tr.createLinearGradient(x, y, x + colW, y);
        gr.addColorStop(0, `rgb(${156 + sh},${64 + Math.floor(sh * 0.5)},${42 + Math.floor(sh * 0.3)})`);
        gr.addColorStop(0.5, `rgb(${208 + sh},${96 + Math.floor(sh * 0.5)},${62 + Math.floor(sh * 0.3)})`);
        gr.addColorStop(1, `rgb(${142 + sh},${56 + Math.floor(sh * 0.5)},${38 + Math.floor(sh * 0.3)})`);
        tr.fillStyle = gr;
        tr.fillRect(x, y, colW, rowH - 3);
        tr.fillStyle = 'rgba(40,12,6,0.45)';
        tr.fillRect(x, y + rowH - 3, colW, 3);
      }
    }
  }
  const terracottaTex = finishTex(trC, opts(true, true));
  const terracottaBumpTex = makeBumpFromCanvas(trC, 2.0, maxAniso);

  // 7. California Facade Generator (Diffuse + Emissive + Bump!)
  function makeFacadePair({
    seed, bg, trim, cols, rows, winPadX, winPadY, darkWin, litWarm, litCool,
    brick = false, deco = false, modern = false, glass = false, spanish = false,
  }) {
    const [dc, d] = makeCanvas(512, 512);
    const [ec, e] = makeCanvas(512, 512);
    const rng = makeRng(seed);
    d.fillStyle = bg;
    d.fillRect(0, 0, 512, 512);
    e.fillStyle = '#000000';
    e.fillRect(0, 0, 512, 512);

    const cw = 512 / cols;
    const ch = 512 / rows;

    // Fine plaster/stucco surface grain
    for (let i = 0; i < 6500; i++) {
      d.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,30,22,0.06)';
      d.fillRect(rng() * 512, rng() * 512, 3, 3);
    }

    if (brick) {
      d.fillStyle = 'rgba(65,28,20,0.22)';
      for (let y = 0; y < 512; y += 10) {
        d.fillRect(0, y, 512, 1.5);
        const shift = (y / 10) % 2 === 0 ? 0 : 12;
        for (let x = shift; x < 512; x += 24) d.fillRect(x, y, 1.5, 10);
      }
    }

    if (deco) {
      d.fillStyle = trim;
      for (let c = 0; c <= cols; c++) {
        d.fillRect(c * cw - 4, 0, 8, 512);
        d.fillStyle = 'rgba(255,250,240,0.28)';
        d.fillRect(c * cw - 1, 0, 2, 512);
        d.fillStyle = trim;
      }
    }

    for (let r = 0; r < rows; r++) {
      const aoGrad = d.createLinearGradient(0, r * ch, 0, r * ch + 16);
      aoGrad.addColorStop(0, 'rgba(20,24,34,0.24)');
      aoGrad.addColorStop(1, 'rgba(20,24,34,0)');
      d.fillStyle = aoGrad;
      d.fillRect(0, r * ch, 512, 16);

      for (let c = 0; c < cols; c++) {
        const x = c * cw + winPadX;
        const y = r * ch + winPadY;
        const w = cw - winPadX * 2;
        const h = ch - winPadY * 2;

        d.fillStyle = 'rgba(18,22,30,0.24)';
        d.fillRect(x - 1, y - 1, w + 3, h + 3);
        d.fillStyle = trim;
        d.fillRect(x - 2, y - 2, w + 4, h + 4);
        if (spanish) {
          // Warm dark-wood shutter accents & arched top trim
          d.fillStyle = '#5c3c24';
          d.fillRect(x - 7, y, 5, h);
          d.fillRect(x + w + 2, y, 5, h);
        }

        const isLit = rng() < (glass ? 0.34 : 0.28);
        const warm = rng() < 0.72;
        if (isLit) {
          const grad = d.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, warm ? litWarm : litCool);
          grad.addColorStop(1, warm ? '#e5b864' : '#7abbe0');
          d.fillStyle = grad;
          d.fillRect(x, y, w, h);
          e.fillStyle = warm ? '#ffde99' : '#9ee0ff';
          e.fillRect(x + 1, y + 1, w - 2, h - 2);
        } else {
          const grad = d.createLinearGradient(x, y, x + w, y + h);
          grad.addColorStop(0, glass ? '#72acd4' : '#537ea3');
          grad.addColorStop(0.5, darkWin);
          grad.addColorStop(1, '#1e3044');
          d.fillStyle = grad;
          d.fillRect(x, y, w, h);
          d.fillStyle = 'rgba(210,242,255,0.25)';
          d.beginPath();
          d.moveTo(x, y); d.lineTo(x + w * 0.68, y); d.lineTo(x, y + h * 0.65); d.closePath();
          d.fill();
        }
        d.fillStyle = glass ? 'rgba(215,232,248,0.52)' : 'rgba(24,32,44,0.42)';
        d.fillRect(x + w * 0.5 - 1, y, 2, h);
        if (!glass) d.fillRect(x, y + h * 0.5 - 1, w, 2);
      }
    }

    if (modern) {
      for (let r = 0; r < rows; r++) {
        d.fillStyle = '#f8f6f2';
        d.fillRect(0, r * ch - 3, 512, 8);
        d.fillStyle = 'rgba(85,98,116,0.42)';
        d.fillRect(0, r * ch + 5, 512, 3);
      }
    }

    return {
      map: finishTex(dc, opts(true, true)),
      emissiveMap: finishTex(ec, opts(true, true)),
      bumpMap: makeBumpFromCanvas(dc, 1.35, maxAniso),
    };
  }

  const glassTower = makeFacadePair({
    seed: 303, bg: '#3e6280', trim: '#c7d8e8',
    cols: 8, rows: 8, winPadX: 4, winPadY: 5,
    darkWin: '#264968', litWarm: '#fff3c4', litCool: '#c2ecff', glass: true,
  });
  const spanishVilla = makeFacadePair({
    seed: 414, bg: '#f2e4cc', trim: '#d9c5a3',
    cols: 5, rows: 4, winPadX: 22, winPadY: 18,
    darkWin: '#263a4d', litWarm: '#ffe9b0', litCool: '#b8e3fa', spanish: true,
  });
  const coralDeco = makeFacadePair({
    seed: 515, bg: '#efb8a5', trim: '#f8ebe3',
    cols: 6, rows: 6, winPadX: 13, winPadY: 11,
    darkWin: '#2c465e', litWarm: '#fff0c4', litCool: '#c4e9ff', deco: true,
  });
  const coastalCondo = makeFacadePair({
    seed: 616, bg: '#e6f0ee', trim: '#8fb4b0',
    cols: 6, rows: 6, winPadX: 7, winPadY: 9,
    darkWin: '#25435e', litWarm: '#ffefb8', litCool: '#b5e5ff', modern: true,
  });
  const redBrick = makeFacadePair({
    seed: 404, bg: '#a85a46', trim: '#e5dac7',
    cols: 6, rows: 6, winPadX: 16, winPadY: 14,
    darkWin: '#233547', litWarm: '#ffe9b0', litCool: '#b8e3fa', brick: true,
  });

  // 8. Warm California Plaster Stucco + Bump
  const [stC, st] = makeCanvas(512, 512);
  {
    const rng = makeRng(1555);
    st.fillStyle = '#f2e8d8';
    st.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 14000; i++) {
      const v = rng() < 0.5 ? 252 : 216;
      st.fillStyle = `rgba(${v},${v - 8},${v - 18},0.22)`;
      st.fillRect(rng() * 512, rng() * 512, 2 + rng() * 3, 2 + rng() * 3);
    }
    st.strokeStyle = 'rgba(165,148,124,0.20)';
    st.lineWidth = 2;
    for (let y = 0; y <= 512; y += 64) {
      st.beginPath(); st.moveTo(0, y); st.lineTo(512, y); st.stroke();
    }
  }
  const stuccoWarmTex = finishTex(stC, opts(true, true));
  const stuccoBumpTex = makeBumpFromCanvas(stC, 1.5, maxAniso);

  // 9. California Coastal Retail Storefront
  const [rfC, rf] = makeCanvas(512, 256);
  const [rfeC, rfe] = makeCanvas(512, 256);
  {
    const signs = ['SUNSET CAFE', 'PACIFIC SURF'];
    const awningCols = ['#e15249', '#0f9488'];
    rf.fillStyle = '#eee3d1';
    rf.fillRect(0, 0, 512, 256);
    rfe.fillStyle = '#000000';
    rfe.fillRect(0, 0, 512, 256);
    rf.fillStyle = '#c9bba4'; rf.fillRect(0, 0, 512, 20);
    rf.fillStyle = '#7e838c'; rf.fillRect(0, 214, 512, 42);
    for (let s = 0; s < 2; s++) {
      const bx = s * 256;
      const g = rf.createLinearGradient(bx + 18, 92, bx + 18, 214);
      g.addColorStop(0, '#fff5d1'); g.addColorStop(1, '#d9bf86');
      rf.fillStyle = g; rf.fillRect(bx + 18, 94, 220, 120);
      rfe.fillStyle = '#e0b86e'; rfe.fillRect(bx + 22, 98, 212, 112);
      rf.strokeStyle = '#333a44'; rf.lineWidth = 6;
      rf.strokeRect(bx + 18, 94, 220, 120);
      rf.beginPath(); rf.moveTo(bx + 128, 94); rf.lineTo(bx + 128, 214); rf.stroke();
      rf.fillStyle = awningCols[s]; rf.fillRect(bx + 10, 54, 236, 42);
      rf.fillStyle = 'rgba(255,255,255,0.34)';
      for (let ax = bx + 20; ax < bx + 236; ax += 26) rf.fillRect(ax, 54, 11, 42);
      rf.fillStyle = '#18202c'; rf.fillRect(bx + 20, 24, 216, 26);
      rf.fillStyle = '#fde047'; rf.font = 'bold 16px sans-serif'; rf.textAlign = 'center';
      rf.fillText(signs[s], bx + 128, 42);
      rfe.fillStyle = '#927328'; rfe.fillRect(bx + 38, 28, 180, 18);
    }
  }
  const retailStorefront = {
    map: finishTex(rfC, opts(true, true)),
    emissiveMap: finishTex(rfeC, opts(true, true)),
  };

  // 10. Pacific Ocean Animated Water + Bump
  const [wtC, wt] = makeCanvas(512, 512);
  {
    const rng = makeRng(909);
    wt.fillStyle = '#1686b8';
    wt.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 240; i++) {
      const x = rng() * 512, y = rng() * 512, w = 24 + rng() * 68;
      wt.fillStyle = rng() < 0.5 ? 'rgba(135,232,255,0.28)' : 'rgba(10,76,122,0.28)';
      wt.fillRect(x, y, w, 4 + rng() * 5);
    }
    wt.strokeStyle = 'rgba(220,248,255,0.28)';
    wt.lineWidth = 2.2;
    for (let y = 16; y < 512; y += 28) {
      wt.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        const wy = y + Math.sin((x / 512) * Math.PI * 6 + y * 0.22) * 5;
        if (x === 0) wt.moveTo(x, wy); else wt.lineTo(x, wy);
      }
      wt.stroke();
    }
  }
  const waterTex = finishTex(wtC, opts(true, true));
  const waterBumpTex = makeBumpFromCanvas(wtC, 1.9, maxAniso);

  // 11. Marble Floor, Wood Planks, Corrugated Steel, Hazard, Checkered Trim, Chain-link Fence
  const [mfC, mf] = makeCanvas(256, 256);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    mf.fillStyle = (r + c) % 2 === 0 ? '#f5f1e8' : '#b8b2a6';
    mf.fillRect(c * 64, r * 64, 64, 64);
  }
  const marbleFloorTex = finishTex(mfC, opts(true, true));

  const [wdC, wd] = makeCanvas(512, 512);
  {
    const rng = makeRng(1111);
    wd.fillStyle = '#b48352'; wd.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      const sh = Math.floor((rng() - 0.5) * 26);
      wd.fillStyle = `rgb(${178 + sh},${128 + sh},${80 + Math.floor(sh * 0.6)})`;
      wd.fillRect(0, y + 3, 512, 58);
      wd.fillStyle = '#5c3c20'; wd.fillRect(0, y, 512, 4);
    }
  }
  const woodPlankTex = finishTex(wdC, opts(true, true));
  const woodBumpTex = makeBumpFromCanvas(wdC, 1.6, maxAniso);

  const [ctC, ct] = makeCanvas(256, 256);
  ct.fillStyle = '#cfd5de'; ct.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ct.fillStyle = '#9aa4b4'; ct.fillRect(x, 0, 7, 256);
    ct.fillStyle = '#eef2f7'; ct.fillRect(x + 7, 0, 3, 256);
  }
  ct.strokeStyle = '#586270'; ct.lineWidth = 8; ct.strokeRect(4, 4, 248, 248);
  const containerTex = finishTex(ctC, opts(true, true));

  const [hzC, hz] = makeCanvas(256, 256);
  hz.fillStyle = '#facc15'; hz.fillRect(0, 0, 256, 256);
  hz.fillStyle = '#18181b';
  for (let k = -256; k < 512; k += 48) {
    hz.beginPath(); hz.moveTo(k, 0); hz.lineTo(k + 22, 0); hz.lineTo(k + 22 - 256, 256); hz.lineTo(k - 256, 256); hz.closePath(); hz.fill();
  }
  const hazardRampTex = finishTex(hzC, opts(true, true));

  const [ckC, ck] = makeCanvas(256, 64);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
    ck.fillStyle = (r + c) % 2 === 0 ? '#ef4444' : '#f8fafc';
    ck.fillRect(c * 32, r * 32, 32, 32);
  }
  const garageCheckTex = finishTex(ckC, opts(true, true));

  const [fnC, fn] = makeCanvas(128, 128);
  fn.clearRect(0, 0, 128, 128);
  fn.strokeStyle = 'rgba(180,192,206,0.85)'; fn.lineWidth = 3;
  for (let i = -128; i < 256; i += 16) {
    fn.beginPath(); fn.moveTo(i, 0); fn.lineTo(i + 128, 128); fn.stroke();
    fn.beginPath(); fn.moveTo(i + 128, 0); fn.lineTo(i, 128); fn.stroke();
  }
  const fenceTex = finishTex(fnC, opts(true, true));

  // Crosswalk (High-visibility California continental thermoplastic stripes)
  const [cwC, cw] = makeCanvas(512, 128);
  {
    const rng = makeRng(441);
    cw.clearRect(0, 0, 512, 128);
    // Thin top & bottom guide border + bold ladder bars
    cw.fillStyle = 'rgba(246,248,252,0.94)';
    cw.fillRect(0, 4, 512, 6);
    cw.fillRect(0, 118, 512, 6);
    for (let x = 18; x < 498; x += 58) {
      cw.fillRect(x, 12, 32, 104);
      // Subtle tire wear scuffs
      for (let i = 0; i < 18; i++) {
        cw.fillStyle = `rgba(52,58,68,${0.06 + rng() * 0.14})`;
        cw.fillRect(x + rng() * 32, 12 + rng() * 104, 2 + rng() * 4, 6 + rng() * 14);
      }
      cw.fillStyle = 'rgba(246,248,252,0.94)';
    }
  }
  const crosswalkTex = finishTex(cwC, opts(false, true));

  // Painted white straight lane arrow for signalized intersection approaches
  const [arC, ar] = makeCanvas(128, 256);
  {
    ar.clearRect(0, 0, 128, 256);
    ar.fillStyle = 'rgba(244,247,252,0.90)';
    ar.beginPath();
    ar.moveTo(64, 18);
    ar.lineTo(106, 104);
    ar.lineTo(78, 104);
    ar.lineTo(78, 238);
    ar.lineTo(50, 238);
    ar.lineTo(50, 104);
    ar.lineTo(22, 104);
    ar.closePath();
    ar.fill();
  }
  const laneArrowTex = finishTex(arC, opts(false, true));

  // Billboards
  function makeBillboard(bg1, bg2, border, l1, l2, sub, accent) {
    const [c, g] = makeCanvas(512, 256);
    const gr = g.createLinearGradient(0, 0, 512, 256);
    gr.addColorStop(0, bg1); gr.addColorStop(1, bg2);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = border; g.lineWidth = 14; g.strokeRect(7, 7, 498, 242);
    g.fillStyle = '#fff'; g.font = '900 58px sans-serif'; g.textAlign = 'center';
    g.fillText(l1, 256, 94);
    g.fillStyle = accent; g.font = '900 68px sans-serif';
    g.fillText(l2, 256, 174);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = 'bold 21px sans-serif';
    g.fillText(sub, 256, 222);
    return finishTex(c, opts(false, true));
  }
  const billboardTexA = makeBillboard('#be123c', '#f97316', '#fde047', 'WELCOME TO', 'THEFT CITY', 'SUNSHINE • PALMS • CHAOS', '#fef08a');
  const billboardTexB = makeBillboard('#0f172a', '#0284c7', '#38bdf8', 'SUNSET', 'MOTORS', 'SUPERCARS • BIKES • BOATS', '#7dd3fc');
  const billboardTexC = makeBillboard('#064e3b', '#10b981', '#6ee7b7', 'AMMU-', 'NATION', '15 WEAPONS • OPEN 24/7', '#fef08a');

  // Blood Splatter, Scorch, Muzzle Glow
  const [blC, bl] = makeCanvas(256, 256);
  {
    const rng = makeRng(1414);
    bl.clearRect(0, 0, 256, 256);
    const blob = (x, y, r, col) => {
      bl.fillStyle = col; bl.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = (i / 14) * Math.PI * 2, rr = r * (0.7 + rng() * 0.55);
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i === 0) bl.moveTo(px, py); else bl.lineTo(px, py);
      }
      bl.closePath(); bl.fill();
    };
    blob(128, 128, 56, 'rgba(130,8,16,0.92)');
    blob(122, 134, 40, 'rgba(168,12,22,0.95)');
    for (let i = 0; i < 22; i++) {
      const a = rng() * Math.PI * 2, d = 38 + rng() * 74, r = 4 + rng() * 15;
      blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, r, i % 3 === 0 ? 'rgba(98,5,10,0.88)' : 'rgba(162,14,22,0.86)');
    }
  }
  const bloodSplatTex = finishTex(blC, opts(false, true));

  const [scC, sc] = makeCanvas(256, 256);
  {
    const grad = sc.createRadialGradient(128, 128, 12, 128, 128, 122);
    grad.addColorStop(0, 'rgba(12,12,14,0.92)');
    grad.addColorStop(0.55, 'rgba(28,24,22,0.65)');
    grad.addColorStop(1, 'rgba(28,24,22,0)');
    sc.fillStyle = grad; sc.fillRect(0, 0, 256, 256);
  }
  const scorchTex = finishTex(scC, opts(false, true));

  const [glC, gctx] = makeCanvas(128, 128);
  {
    const gr = gctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(255,255,240,1)');
    gr.addColorStop(0.4, 'rgba(255,210,110,0.75)');
    gr.addColorStop(1, 'rgba(255,140,20,0)');
    gctx.fillStyle = gr; gctx.fillRect(0, 0, 128, 128);
  }
  const glowTex = finishTex(glC, opts(false, true));

  // Stylized Faces (including Military & Cartel Gang roles!)
  function makeFaceTex(role) {
    const [c, g] = makeCanvas(128, 128);
    g.clearRect(0, 0, 128, 128);
    if (role === 'swat' || role === 'military') {
      g.fillStyle = role === 'military' ? '#2c3824' : '#181c22';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = role === 'military' ? '#ca8a04' : '#2563eb';
      g.fillRect(14, 38, 100, 32);
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.fillRect(22, 42, 34, 10);
    } else if (role === 'gang') {
      // Tough red bandana + dark shades
      g.fillStyle = '#0f172a';
      g.fillRect(14, 38, 42, 24); g.fillRect(72, 38, 42, 24); g.fillRect(54, 44, 20, 6);
      g.fillStyle = '#b91c1c';
      g.fillRect(12, 74, 104, 54);
    } else if (role === 'cop' || role === 'guard') {
      g.fillStyle = '#0b1220';
      g.beginPath(); g.roundRect(14, 38, 42, 26, 8); g.fill();
      g.beginPath(); g.roundRect(72, 38, 42, 26, 8); g.fill();
      g.fillRect(54, 44, 20, 6);
      g.fillStyle = 'rgba(170,224,255,0.5)';
      g.fillRect(20, 42, 14, 6); g.fillRect(78, 42, 14, 6);
      g.fillStyle = '#3b2416';
      g.beginPath(); g.roundRect(40, 80, 48, 11, 5); g.fill();
    } else {
      g.fillStyle = '#ffffff';
      g.beginPath(); g.ellipse(38, 48, 13, 15, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(90, 48, 13, 15, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#111827';
      g.beginPath(); g.arc(38, 50, 7, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(90, 50, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(35, 46, 2.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(87, 46, 2.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3b2618';
      g.beginPath(); g.roundRect(22, 24, 32, 7, 3); g.fill();
      g.beginPath(); g.roundRect(74, 24, 32, 7, 3); g.fill();
      g.strokeStyle = '#6d3022'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.arc(64, 76, 18, 0.25, Math.PI - 0.25); g.stroke();
    }
    return finishTex(c, opts(false, true));
  }

  // 12. Mega-City Architectural, Industrial, Farm, Civic & Facility Textures
  // Corrugated industrial steel cladding + bump
  const [csC, cs] = makeCanvas(256, 256);
  {
    const rng = makeRng(1501);
    cs.fillStyle = '#c5cdd8'; cs.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 8) {
      cs.fillStyle = '#9aa4b2'; cs.fillRect(x, 0, 3, 256);
      cs.fillStyle = '#e5ebf2'; cs.fillRect(x + 3, 0, 2, 256);
      cs.fillStyle = '#b4becb'; cs.fillRect(x + 5, 0, 3, 256);
    }
    for (let y = 64; y < 256; y += 64) {
      cs.fillStyle = 'rgba(42,48,58,0.34)'; cs.fillRect(0, y, 256, 2);
      for (let x = 4; x < 256; x += 16) {
        cs.fillStyle = 'rgba(30,36,44,0.45)'; cs.fillRect(x, y - 3, 2, 2);
      }
    }
    for (let i = 0; i < 1600; i++) {
      cs.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(30,36,44,0.06)';
      cs.fillRect(rng() * 256, rng() * 256, 2, 3);
    }
  }
  const corrugatedSteelTex = finishTex(csC, opts(true, true));
  const corrugatedBumpTex = makeBumpFromCanvas(csC, 1.8, maxAniso);

  // Translucent polycarbonate greenhouse roof/wall paneling
  const [ghC, gh] = makeCanvas(256, 256);
  {
    gh.fillStyle = '#dceee9'; gh.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      gh.fillStyle = 'rgba(255,255,255,0.42)'; gh.fillRect(x + 2, 0, 10, 256);
      gh.fillStyle = 'rgba(92,118,112,0.38)'; gh.fillRect(x, 0, 2, 256);
    }
    gh.strokeStyle = 'rgba(72,94,90,0.65)'; gh.lineWidth = 4;
    for (let y = 0; y <= 256; y += 64) {
      gh.beginPath(); gh.moveTo(0, y); gh.lineTo(256, y); gh.stroke();
    }
  }
  const greenhouseTex = finishTex(ghC, opts(true, true));

  // California red vertical barn timber planks
  const [brC, br] = makeCanvas(256, 256);
  {
    const rng = makeRng(1517);
    br.fillStyle = '#9c2c26'; br.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const sh = Math.floor((rng() - 0.5) * 20);
      br.fillStyle = `rgb(${156 + sh},${44 + Math.floor(sh * 0.4)},${38 + Math.floor(sh * 0.4)})`;
      br.fillRect(x + 1, 0, 14, 256);
      br.fillStyle = 'rgba(40,10,8,0.52)'; br.fillRect(x, 0, 2, 256);
    }
  }
  const barnRedTex = finishTex(brC, opts(true, true));

  // Warm California civic limestone / travertine ashlar stone + bump
  const [cvC, cv] = makeCanvas(512, 512);
  {
    const rng = makeRng(1523);
    cv.fillStyle = '#e7dfd0'; cv.fillRect(0, 0, 512, 512);
    const rh = 64, cw = 128;
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= 4; c++) {
        const d = Math.floor((rng() - 0.5) * 14);
        cv.fillStyle = `rgb(${232 + d},${224 + d},${208 + d})`;
        cv.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
      cv.fillStyle = 'rgba(130,118,100,0.42)';
      cv.fillRect(0, r * rh, 512, 2.5);
    }
    for (let i = 0; i < 6000; i++) {
      cv.fillStyle = rng() < 0.5 ? 'rgba(255,252,245,0.08)' : 'rgba(110,98,82,0.08)';
      cv.fillRect(rng() * 512, rng() * 512, 2, 2);
    }
  }
  const civicStoneTex = finishTex(cvC, opts(true, true));
  const civicStoneBumpTex = makeBumpFromCanvas(cvC, 1.5, maxAniso);

  // Architectural roof shingles (slate/charcoal/earth residential roof alternative to terracotta)
  const [rsC, rs] = makeCanvas(256, 256);
  {
    const rng = makeRng(1531);
    rs.fillStyle = '#4e5259'; rs.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 16; r++) {
      const off = (r % 2) * 16;
      for (let c = -1; c < 9; c++) {
        const d = Math.floor((rng() - 0.5) * 24);
        rs.fillStyle = `rgb(${82 + d},${84 + d},${88 + d})`;
        rs.fillRect(c * 32 + off + 1, r * 16 + 1, 30, 14);
      }
      rs.fillStyle = 'rgba(20,22,26,0.52)'; rs.fillRect(0, r * 16, 256, 2);
    }
  }
  const roofShingleTex = finishTex(rsC, opts(true, true));
  const roofShingleBumpTex = makeBumpFromCanvas(rsC, 1.8, maxAniso);

  // Mid-rise Southern California ribbon-window office & coastal motel facades (diffuse + emissive + bump)
  const officeMid = makeFacadePair({
    seed: 1543, bg: '#dfd8cc', trim: '#b8afa0', cols: 4, rows: 4, winPadX: 6, winPadY: 16,
    darkWin: '#1e354d', litWarm: '#ffdf9e', litCool: '#a5e1ff', modern: true,
  });
  const motelFacade = makeFacadePair({
    seed: 1559, bg: '#f2e2ce', trim: '#c78c62', cols: 4, rows: 2, winPadX: 14, winPadY: 16,
    darkWin: '#283d4d', litWarm: '#ffe29c', litCool: '#c8f0ff', spanish: true,
  });

  // Solar photovoltaic panel grid
  const [spC, sp] = makeCanvas(256, 256);
  {
    sp.fillStyle = '#152d52'; sp.fillRect(0, 0, 256, 256);
    sp.strokeStyle = '#93c5fd'; sp.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      sp.beginPath(); sp.moveTo(i, 0); sp.lineTo(i, 256); sp.stroke();
      sp.beginPath(); sp.moveTo(0, i); sp.lineTo(256, i); sp.stroke();
    }
    sp.strokeStyle = '#cbd5e1'; sp.lineWidth = 6; sp.strokeRect(3, 3, 250, 250);
  }
  const solarPanelTex = finishTex(spC, opts(true, true));

  // Painted asphalt surface parking lot with stalls & ADA blue bays
  const [pkC, pk] = makeCanvas(512, 512);
  {
    pk.drawImage(asphC, 0, 0);
    pk.fillStyle = 'rgba(240,244,248,0.88)';
    // Center driving aisle lines & stall dividers top/bottom
    pk.fillRect(0, 172, 512, 5);
    pk.fillRect(0, 336, 512, 5);
    for (let x = 32; x < 512; x += 64) {
      pk.fillRect(x, 12, 5, 162);
      pk.fillRect(x, 338, 5, 162);
    }
    // Blue ADA stall highlight on first bay
    pk.fillStyle = 'rgba(37,99,235,0.65)';
    pk.fillRect(42, 42, 48, 96);
    pk.fillStyle = '#f8fafc';
    pk.fillRect(58, 74, 16, 30);
  }
  const parkingTex = finishTex(pkC, opts(true, true));

  // School athletic sports field with mowed grass stripes, pitch lines & running track
  const [sfC, sf] = makeCanvas(512, 512);
  {
    sf.fillStyle = '#a44a38'; sf.fillRect(0, 0, 512, 512);
    // White oval running track lane lines
    sf.strokeStyle = 'rgba(250,248,244,0.72)'; sf.lineWidth = 2.5;
    for (let r = 0; r < 4; r++) {
      sf.strokeRect(18 + r * 12, 18 + r * 12, 476 - r * 24, 476 - r * 24);
    }
    // Mowed green turf infield
    for (let y = 76; y < 436; y += 30) {
      sf.fillStyle = ((y - 76) / 30) % 2 === 0 ? '#3c8c3f' : '#4a9e48';
      sf.fillRect(76, y, 360, 30);
    }
    // Crisp white field markings
    sf.strokeStyle = '#f8fafc'; sf.lineWidth = 4;
    sf.strokeRect(86, 86, 340, 340);
    sf.beginPath(); sf.moveTo(86, 256); sf.lineTo(426, 256); sf.stroke();
    sf.beginPath(); sf.arc(256, 256, 42, 0, Math.PI * 2); sf.stroke();
    sf.strokeRect(186, 86, 140, 48);
    sf.strokeRect(186, 378, 140, 48);
  }
  const sportsFieldTex = finishTex(sfC, opts(false, true));

  // Farm Valley alternating tilled soil & irrigated crop orchard rows
  const [ocC, oc] = makeCanvas(256, 256);
  {
    const rng = makeRng(1579);
    oc.fillStyle = '#8b6a47'; oc.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) {
      oc.fillStyle = '#4e7c36'; oc.fillRect(x + 4, 0, 20, 256);
      for (let i = 0; i < 45; i++) {
        oc.fillStyle = rng() < 0.5 ? '#659642' : '#3a6128';
        oc.fillRect(x + 4 + rng() * 18, rng() * 256, 4, 5);
      }
    }
  }
  const orchardTex = finishTex(ocC, opts(true, true));

  // Helipad Landing Pad Texture (concrete apron + yellow safety ring + bold H + directional ticks)
  const [hpC, hp] = makeCanvas(512, 512);
  {
    const rng = makeRng(2099);
    hp.fillStyle = '#3b424d'; hp.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4800; i++) {
      const v = 50 + Math.floor(rng() * 28);
      hp.fillStyle = `rgba(${v},${v + 4},${v + 9},0.28)`;
      hp.fillRect(rng() * 512, rng() * 512, 2 + rng() * 3, 2 + rng() * 3);
    }
    // Concrete expansion joint grid
    hp.strokeStyle = 'rgba(22,26,32,0.42)'; hp.lineWidth = 3;
    for (let p = 64; p < 512; p += 64) {
      hp.beginPath(); hp.moveTo(p, 0); hp.lineTo(p, 512); hp.stroke();
      hp.beginPath(); hp.moveTo(0, p); hp.lineTo(512, p); hp.stroke();
    }
    // Outer yellow/white safety perimeter border
    hp.strokeStyle = '#facc15'; hp.lineWidth = 12;
    hp.strokeRect(20, 20, 472, 472);
    // Corner hazard stripes
    hp.fillStyle = '#facc15';
    for (const [cx, cy] of [[24, 24], [448, 24], [24, 448], [448, 448]]) {
      hp.fillRect(cx, cy, 40, 40);
    }
    // Bold yellow circular landing ring
    hp.strokeStyle = '#facc15'; hp.lineWidth = 22;
    hp.beginPath(); hp.arc(256, 256, 178, 0, Math.PI * 2); hp.stroke();
    hp.strokeStyle = '#f8fafc'; hp.lineWidth = 5;
    hp.beginPath(); hp.arc(256, 256, 158, 0, Math.PI * 2); hp.stroke();
    // Large central crisp 'H'
    hp.fillStyle = '#facc15';
    hp.fillRect(166, 140, 38, 232);
    hp.fillRect(308, 140, 38, 232);
    hp.fillRect(166, 237, 180, 38);
    // Subtle white outline on H
    hp.strokeStyle = 'rgba(255,255,255,0.85)'; hp.lineWidth = 4;
    hp.strokeRect(166, 140, 38, 232);
    hp.strokeRect(308, 140, 38, 232);
    hp.strokeRect(204, 237, 104, 38);
  }
  const helipadTex = finishTex(hpC, opts(false, true));

  return {
    terrainDetailTex, terrainBumpTex,
    asphaltTex, asphaltBumpTex, texturesTwo, roadAvenueTex, highwayTex, dirtRoadTex, dirtBumpTex,
    sidewalkTex, sidewalkBumpTex, curbTex, curbRedTex, gutterTex, tactileTex,
    boardwalkTex, boardwalkBumpTex, crosswalkTex, laneArrowTex,
    terracottaTex, terracottaBumpTex,
    glassTower, spanishVilla, coralDeco, coastalCondo, redBrick,
    stuccoWarmTex, stuccoBumpTex, retailStorefront,
    corrugatedSteelTex, corrugatedBumpTex, greenhouseTex, barnRedTex,
    civicStoneTex, civicStoneBumpTex, roofShingleTex, roofShingleBumpTex,
    officeMid, motelFacade, solarPanelTex, parkingTex, sportsFieldTex, orchardTex, helipadTex,
    waterTex, waterBumpTex,
    marbleFloorTex, woodPlankTex, woodBumpTex,
    containerTex, hazardRampTex, garageCheckTex, fenceTex,
    billboardTexA, billboardTexB, billboardTexC,
    bloodSplatTex, scorchTex, glowTex,
    faces: {
      civilian: makeFaceTex('civilian'),
      civilianDark: makeFaceTex('civilian'),
      cop: makeFaceTex('cop'),
      guard: makeFaceTex('guard'),
      swat: makeFaceTex('swat'),
      military: makeFaceTex('military'),
      gang: makeFaceTex('gang'),
    },
  };
}

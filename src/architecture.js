import { getTerrainHeight } from './terrain.js';

export function createArchitect({
  addBox,
  addCollider,
  addSignCanvas,
  addTerracottaRoof,
  interiors,
  buildingMinimap,
  ramps,
}) {
  return function buildEnterable({
    id,
    name,
    cx,
    cz,
    w,
    d,
    h,
    accentKey,
    accentHex,
    upperFloors = 0,
    upperMat = 'coralDeco',
    extMat = 'stuccoWarm',
    signTitle,
    signSub,
    tag,
    terracotta = false,
    style = 'shop',
    billboard,
  }) {
    const y = getTerrainHeight(cx, cz);
    const garage = id === 'garage',
      house = style === 'house',
      high = upperFloors >= 5;
    const door = garage ? 9.2 : house ? 3 : 5.6;
    const front = d / 2,
      half = w / 2,
      floor = 0.2,
      roof = h + 0.47;
    const box = (mat, x, bottom, z, width, height, depth, scale = 0.12, solid = false) => {
      addBox(mat, cx + x, y + bottom + height / 2, cz + z, width, height, depth, scale);
      if (solid) addCollider(cx + x, cz + z, width, depth, y + bottom + height, y + bottom);
    };
    const furniture = (mat, x, z, width, height, depth) => box(mat, x, floor, z, width, height, depth, 0.2, true);
    const wall = (x, z, width, depth) => box(extMat, x, 0.12, z, width, h - 0.12, depth, 0.1, true);
    box('concrete', 0, -1.3, 0, w + 0.52, 1.42, d + 0.52);
    box(house ? 'wood' : garage ? 'garageCheck' : 'marble', 0, 0.12, 0, w, 0.08, d, 0.22);
    ramps.push({
      x0: cx - half - 0.26,
      x1: cx + half + 0.26,
      z0: cz - front - 0.26,
      z1: cz + front + 0.26,
      y0: y + floor,
      y1: y + floor,
      dir: 'flat',
    });
    // Flat threshold and a shallow approach to the porch.
    box('limestoneTrim', 0, 0, front + 0.83, door + 1.2, floor, 1.68);
    ramps.push({
      x0: cx - door / 2 - 0.6,
      x1: cx + door / 2 + 0.6,
      z0: cz + front,
      z1: cz + front + 1.67,
      y0: y + floor,
      y1: y + floor,
      dir: 'flat',
    });
    wall(0, -front + 0.24, w, 0.48);
    for (const side of [-1, 1]) {
      wall(side * (half - 0.24), 0, 0.48, d - 0.96);
      const section = half - door / 2,
        center = side * (door / 2 + section / 2);
      wall(center, front - 0.24, section, 0.48);
      // Inset storefront glazing, framed bays on all four faces.
      const win = section - 1.7,
        sill = house ? 1.1 : 0.64,
        wh = Math.min(3, h - sill - 1.25);
      for (const face of [-1, 1]) {
        const pz = face * (front + 0.055);
        box('storeGlass', center, sill, pz, win, wh, 0.12, 0);
        box('limestoneTrim', center, sill - 0.15, pz, win + 0.4, 0.18, 0.39);
        for (const m of [-0.5, 0, 0.5])
          box('brushedSteel', center + win * m, sill, pz + face * 0.067, 0.085, wh, 0.095);
        box('darkMetal', center, sill + wh * 0.76, pz + face * 0.08, win, 0.08, 0.08);
        box('limestoneTrim', side * (half - 0.29), 0.19, face * front, 0.6, h - 0.19, 0.42);
      }
      for (let row = -1; row <= 1; row++) {
        const wz = row * d * 0.3;
        box('storeGlass', side * (half + 0.036), 1.05, wz, 0.1, 2.45, d * 0.23, 0);
        box('limestoneTrim', side * (half + 0.1), 0.88, wz, 0.3, 0.18, d * 0.25);
        box('brushedSteel', side * (half + 0.105), 1.04, wz, 0.1, 2.47, 0.095);
      }
      box('darkMetal', side * (door / 2 + 0.065), floor, front, 0.15, h - 0.22, 0.44);
      box('ceilingLight', side * w * 0.24, h - 0.095, 0, 0.64, 0.11, d * 0.58);
      box('limestoneTrim', side * (half - 0.55), floor, 0, 0.17, 0.18, d - 1);
      box('limestoneTrim', side * (half - 0.55), h - 0.31, 0, 0.21, 0.32, d - 1);
    }
    const head = garage ? 4.4 : house ? 3 : 3.65;
    box(extMat, 0, head, front - 0.24, door, h - head, 0.48, 0.1, true);
    box('limestoneTrim', 0, h, 0, w + 0.86, 0.47, d + 0.86, 0.12, true);
    for (const side of [-1, 1]) {
      box(accentKey, 0, h - 0.21, side * front, w + 0.19, 0.16, 0.19);
      box(accentKey, side * half, h - 0.21, 0, 0.19, 0.16, d);
      // An interior window frame and sill in each side bay.
      for (let i = -1; i <= 1; i++) {
        box('storeGlass', side * (half - 0.49), 1.11, i * d * 0.3, 0.08, 2.34, d * 0.22, 0);
        box('limestoneTrim', side * (half - 0.52), 0.94, i * d * 0.3, 0.32, 0.18, d * 0.24);
        box('brushedSteel', side * (half - 0.56), 1.1, i * d * 0.3, 0.08, 2.4, 0.1);
      }
    }
    box('darkMetal', 0, head - 0.08, front + 0.88, door + 1.55, 0.2, 2.16);
    box(accentKey, 0, head - 0.07, front + 1.95, door + 1.56, 0.15, 0.08);
    if (signTitle) {
      const sw = Math.min(w - 2, Math.max(door + 4, 11.6));
      const sh = 1.86;
      // The case rests on the lintel. Its front face supports the text plane.
      box('darkMetal', 0, head + 0.12, front + 0.21, sw + 0.23, sh + 0.2, 0.58);
      addSignCanvas(
        signTitle,
        signSub,
        '#101c30',
        accentHex,
        cx,
        y + head + 0.22 + sh / 2,
        cz + front + 0.512,
        sw,
        sh,
      );
    }
    let top = roof;
    if (upperFloors) {
      const rise = house ? 3.6 : 4.1;
      const tier = high ? Math.ceil(upperFloors * 0.72) : upperFloors;
      for (const [base, count, setback] of [
        [0, tier, 0.38],
        [tier, upperFloors - tier, 2.6],
      ]) {
        if (!count) continue;
        const width = w - 2 * setback,
          depth = d - 2 * setback,
          height = count * rise;
        const bottom = roof + base * rise;
        box(upperMat, 0, bottom, 0, width, height, depth, 0.047, true);
        for (let k = 1; k <= count; k++) {
          const level = bottom + k * rise;
          box(
            k === count ? 'limestoneTrim' : upperMat === 'glassTower' ? 'darkMetal' : 'concrete',
            0,
            level - 0.22,
            0,
            width + 0.55,
            0.22,
            depth + 0.55,
          );
          if (['coastalCondo', 'spanishVilla', 'coralDeco'].includes(upperMat) && k < count && k % 2 === 1) {
            for (const side of [-1, 1]) {
              const x = side * width * 0.265,
                z = depth / 2 + 0.64;
              box('limestoneTrim', x, level - 0.23, z, width * 0.33, 0.23, 1.32);
              box('darkMetal', x, level + 0.86, z + 0.6, width * 0.33, 0.09, 0.1);
              for (const f of [-0.16, -0.08, 0, 0.08, 0.16])
                box('darkMetal', x + width * f, level, z + 0.6, 0.075, 0.89, 0.08);
            }
          }
        }
        for (const side of [-1, 1])
          for (const col of [-0.47, 0.47]) {
            box('limestoneTrim', width * col, bottom, (side * depth) / 2, 0.43, height, 0.49);
            box('limestoneTrim', (side * width) / 2, bottom, col * depth, 0.49, height, 0.43);
          }
        top = bottom + height;
      }
      if (billboard) {
        box('darkMetal', 0, roof + 5, front - 0.09, w * 0.77, 5.58, 0.68);
        box(billboard, 0, roof + 5.17, front + 0.28, w * 0.75, 5.22, 0.1, 0);
      }
    }
    if (terracotta) {
      addTerracottaRoof(cx, y + top, cz, w + 1, d + 1, 3.15);
      box('redBrick', -w * 0.32, top, -d * 0.27, 1.55, 2.82, 1.48);
      box('limestoneTrim', -w * 0.32, top + 2.8, -d * 0.27, 1.8, 0.3, 1.74);
    } else if (!garage) {
      box('roofGray', 0, top, 0, w * 0.59, 0.24, d * 0.57);
      for (const dir of [-1, 1]) {
        box('brushedSteel', dir * 2.4, top + 0.24, -1, 3.1, 1.36, 2.55);
        for (let j = 0; j < 4; j++) box('darkMetal', dir * 2.4, top + 0.44 + j * 0.25, 0.29, 2.5, 0.11, 0.07);
      }
    }
    if (!house && !garage && style !== 'hangar') {
      // Lit wall panels sit on the inside face of the rear wall.
      box('darkMetal', 0, 2.3, -front + 0.56, w * 0.63, 2.27, 0.2);
      for (const side of [-1, 1]) {
        box(
          id === 'diner' ? 'billboardB' : id === 'cardealer' ? 'billboardA' : 'billboardC',
          side * w * 0.151,
          2.45,
          -front + 0.69,
          w * 0.293,
          1.98,
          0.08,
          0,
        );
      }
      box(accentKey, 0, 2.27, -front + 0.7, w * 0.63, 0.085, 0.11);
    }
    const couch = (x, z, mat) => {
      furniture(mat, x, z, 3.8, 0.58, 1.48);
      box(mat, x, 0.78, z - 0.56, 3.8, 0.78, 0.36);
      for (const side of [-1, 1]) box(mat, x + side * 1.71, 0.78, z, 0.38, 0.4, 1.42);
    };
    const counter = (x, z, length) => {
      furniture('wood', x, z, length, 1.05, 1.2);
      box('marble', x, 1.25, z, length + 0.24, 0.14, 1.4);
      box('darkMetal', x, 1.39, z, 0.22, 0.22, 0.33);
      box('storeGlass', x, 1.6, z, 0.98, 0.64, 0.15);
    };
    const shelves = (x, z, mat) => {
      furniture('darkMetal', x, z, 4.8, 2.9, 0.68);
      for (let j = 0; j < 4; j++) {
        box('wood', x, 0.45 + j * 0.64, z + 0.49, 4.9, 0.1, 0.6);
        for (let k = -3; k <= 3; k++)
          box(k % 2 ? mat : 'white', x + k * 0.62, 0.55 + j * 0.64, z + 0.48, 0.45, 0.42, 0.32);
      }
    };
    if (house || id === 'safehouse') {
      couch(-half + 3.8, -front + 3.9, 'dinerRed');
      furniture('wood', -half + 3.8, -front + 6.5, 3.1, 0.52, 1.55);
      shelves(-half + 4, -front + 1, 'roofGray');
      if (house) {
        furniture('wood', half - 3.4, -front + 4.4, 4.1, 0.42, 5.1);
        box('white', half - 3.4, 0.62, -front + 4.4, 3.9, 0.36, 4.94);
        box('stuccoMint', half - 3.4, 0.98, -front + 3, 3.7, 0.25, 1.35);
      }
      box('wood', half - 0.65, 1.18, 2, 0.22, 2.84, 4.74);
      box('storeGlass', half - 0.8, 1.34, 2, 0.13, 2.52, 4.45);
    } else if (id === 'mart' || id === 'gunshop') {
      shelves(-5, -front + 1.1, id === 'mart' ? 'dinerRed' : 'roofGray');
      shelves(5, -front + 1.1, id === 'mart' ? 'bunGold' : 'roofGray');
      if (id === 'mart') {
        counter(3.5, -3, 5);
        furniture('storeGlass', -5, -4.4, 3.8, 3, 1.6);
        box('neonCyan', -5, 2.85, -3.54, 3.84, 0.36, 0.16);
      }
    } else if (id === 'diner') {
      counter(0, -3, 10);
      box('dinerRed', 0, 0.26, -2.38, 10, 0.87, 0.12);
      for (const side of [-1, 1]) {
        for (const x of [2.3, 4.3]) {
          box('white', x * side, 1.39, -2.98, 0.24, 0.38, 0.24);
          box('dinerRed', x * side, 1.77, -2.98, 0.3, 0.09, 0.3);
        }
        box('darkMetal', side * 3.5, h - 1.65, -3, 0.07, 1.65, 0.07);
        box('ceilingLight', side * 3.5, h - 1.86, -3, 1.4, 0.24, 0.76);
      }
      for (const side of [-1, 1])
        for (const z of [-6, 0, 6]) {
          const x = side * (half - 3.2);
          couch(x, z, 'dinerRed');
          furniture('brushedSteel', x, z + 1.6, 0.34, 0.9, 0.34);
          box('white', x, 1.1, z + 1.6, 3.46, 0.16, 1.14);
        }
    } else if (id === 'bank') {
      for (const side of [-1, 1]) {
        counter(side * 8, 1.3, 5.8);
        furniture('steel', side * 5.9, -7.6, 6.7, 4.08, 0.72);
      }
    } else if (garage) {
      for (const side of [-1, 1]) {
        furniture('steelRed', side * 5.7, 0, 0.69, 4.05, 0.81);
        furniture('darkMetal', side * 8.6, -2, 2.7, 1.5, 5.12);
        for (let k = 0; k < 4; k++) box('brushedSteel', side * 7.22, 0.4 + k * 0.34, -2, 0.1, 0.09, 4.5);
        box('neonCyan', side * 3.15, 0.205, 1, 0.18, 0.02, d - 3);
      }
    } else if (style === 'hangar') {
      for (const side of [-1, 1]) furniture('steelOlive', side * (half - 3), -front + 4, 4, 3.4, 5);
    } else {
      counter(0, -front + 3.8, 8.6);
      if (id === 'cardealer') {
        for (const sign of [-1, 1]) {
          box('brushedSteel', sign * 1.52, 0.6, -2, 0.16, 0.9, 0.25);
        }
        box('darkMetal', 0, 1.42, -2, 4.5, 1.86, 0.2);
        box('billboardA', 0, 1.53, -1.885, 4.28, 1.64, 0.05, 0);
        addCollider(cx, cz - 2, 4.55, 0.6, y + 3.3, y + 0.6);
      }
      for (const side of [-1, 1]) {
        couch(side * (half - 3.5), 1.3, id === 'hospital' ? 'stuccoMint' : 'roofGray');
        furniture('wood', side * (half - 3.5), 3.5, 3, 0.62, 1.05);
        if (id === 'hospital') {
          furniture('white', side * 8, -6, 2.6, 0.95, 4.4);
          box('stuccoMint', side * 8, 1.15, -6, 2.45, 0.23, 4.2);
        } else shelves(side * (half - 3.7), -front + 1.2, 'steelBlue');
      }
      if (id === 'hospital') {
        box('neonRed', 0, h + 3, front - 0.08, 5.8, 1.4, 0.65);
        box('neonRed', 0, h + 0.8, front - 0.08, 1.4, 5.8, 0.66);
      }
    }
    interiors.push({
      id,
      name,
      x0: cx - half,
      x1: cx + half,
      z0: cz - front,
      z1: cz + front,
      door,
      ground: y + floor,
    });
    buildingMinimap.push({ x: cx, z: cz, w, h: d, col: accentHex, tag });
  };
}

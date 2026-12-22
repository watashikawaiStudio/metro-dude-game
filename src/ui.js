import { paintTitleArtwork } from './textures.js';
import { WEAPON_CATEGORIES } from './combat.js';
import { VEHICLE_SPECS, VEHICLE_ORDER } from './models.js';
import { LANDMARKS, ROAD_PATHS, RESTRICTED_ZONES, OCEAN_Y, getTerrainHeight } from './terrain.js';

const $ = (id) => document.getElementById(id);

export function createUI(state, cb) {
  const titleScreen = $('titleScreen');
  const hud = $('hud');
  const radarCanvas = $('radarCanvas');
  const rctx = radarCanvas.getContext('2d');
  const hpFill = $('hpFill');
  const armorFill = $('armorFill');
  const cashDisplay = $('cashDisplay');
  const wepNameHud = $('wepNameHud');
  const ammoText = $('ammoText');
  const reloadTrack = $('reloadTrack');
  const reloadFill = $('reloadFill');
  const wantedStars = $('wantedStars');
  const starEls = wantedStars.querySelectorAll('.star');
  const missionBadge = $('missionBadge');
  const speedoHud = $('speedoHud');
  const speedVal = $('speedVal');
  const vehNameHud = $('vehNameHud');
  const vehHpFill = $('vehHpFill');
  const districtBanner = $('districtBanner');
  const distName = $('distName');
  const distSub = $('distSub');
  const trespassAlert = $('trespassAlert');
  const trespassTitle = $('trespassTitle');
  const trespassBarFill = $('trespassBarFill');
  const promptBar = $('promptBar');
  const toastStack = $('toastStack');
  const reticle = $('reticle');
  const hitMarker = $('hitMarker');
  const speedLines = $('speedLines');
  const bloodVignette = $('bloodVignette');

  const weaponWheel = $('weaponWheel');
  const wheelSvg = $('wheelSvg');
  const wheelWepName = $('wheelWepName');
  const wheelWepSub = $('wheelWepSub');
  const wheelAmmo = $('wheelAmmo');
  const stDmg = $('stDmg');
  const stRate = $('stRate');
  const stAcc = $('stAcc');
  const stRange = $('stRange');

  const shopModal = $('shopModal');
  const shopBody = $('shopBody');
  const shopCashBadge = $('shopCashBadge');
  const settingsModal = $('settingsModal');
  const settingsBody = $('settingsBody');
  const pauseModal = $('pauseModal');
  const exitModal = $('exitModal');
  const wastedOverlay = $('wastedOverlay');
  const wastedTitle = $('wastedTitle');
  const wastedSub = $('wastedSub');

  let activeShopTab = 'guns';
  let bannerTimer = 0;

  // Pre-render static California Island Mini-Map background once for blazing 60fps radar!
  const mapBgSize = 240;
  const mapBg = document.createElement('canvas');
  mapBg.width = mapBgSize;
  mapBg.height = mapBgSize;
  const mctx = mapBg.getContext('2d');
  const MAP_SPAN = 420; // covers -420..+420
  {
    const img = mctx.createImageData(mapBgSize, mapBgSize);
    for (let py = 0; py < mapBgSize; py++) {
      for (let px = 0; px < mapBgSize; px++) {
        const wx = ((px / mapBgSize) * 2 - 1) * MAP_SPAN;
        const wz = ((py / mapBgSize) * 2 - 1) * MAP_SPAN;
        const h = getTerrainHeight(wx, wz);
        let r = 14, g = 79, b = 120; // Pacific Ocean
        if (h > OCEAN_Y + 0.1) {
          if (h < 2.2) { r = 212; g = 186; b = 132; }       // Beach sand
          else if (h > 44) { r = 124; g = 132; b = 114; }   // Mount Theft rocky peak
          else if (h > 18) { r = 112; g = 126; b = 74; }    // Foothills
          else { r = 74; g = 126; b = 68; }                 // Downtown / Suburbs green
        }
        const i = (py * mapBgSize + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    mctx.putImageData(img, 0, 0);

    // Draw Roads onto static radar backdrop
    const toPx = (v) => ((v / MAP_SPAN) * 0.5 + 0.5) * mapBgSize;
    for (const path of ROAD_PATHS) {
      mctx.strokeStyle = path.type === 'dirt' ? '#a68256' : '#334155';
      mctx.lineWidth = path.type === 'dirt' ? 2.2 : 3.2;
      mctx.lineCap = 'round';
      mctx.beginPath();
      path.pts.forEach(([x, z], idx) => {
        if (idx === 0) mctx.moveTo(toPx(x), toPx(z));
        else mctx.lineTo(toPx(x), toPx(z));
      });
      mctx.stroke();
    }

    // Draw Restricted Zones (red tinted boxes!)
    for (const rz of RESTRICTED_ZONES) {
      const x0 = toPx(rz.cx - rz.rx), y0 = toPx(rz.cz - rz.rz);
      const w = toPx(rz.cx + rz.rx) - x0, h = toPx(rz.cz + rz.rz) - y0;
      mctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      mctx.strokeStyle = '#ef4444';
      mctx.lineWidth = 1.5;
      mctx.fillRect(x0, y0, w, h);
      mctx.strokeRect(x0, y0, w, h);
    }
  }

  // Build GTA V 6-Slice Radial Weapon Wheel SVG once
  const cx = 220, cy = 220, rOut = 204, rIn = 104;
  function buildWheelSVG() {
    let html = '';
    for (let i = 0; i < 6; i++) {
      const a0 = -Math.PI * 0.5 + (i - 0.5) * (Math.PI / 3);
      const a1 = a0 + Math.PI / 3;
      const pad = 0.025;
      const sa = a0 + pad, ea = a1 - pad;
      const x1 = cx + Math.cos(sa) * rOut, y1 = cy + Math.sin(sa) * rOut;
      const x2 = cx + Math.cos(ea) * rOut, y2 = cy + Math.sin(ea) * rOut;
      const x3 = cx + Math.cos(ea) * rIn,  y3 = cy + Math.sin(ea) * rIn;
      const x4 = cx + Math.cos(sa) * rIn,  y4 = cy + Math.sin(sa) * rIn;
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${rOut} ${rOut} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} A ${rIn} ${rIn} 0 0 0 ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;

      const midA = (sa + ea) * 0.5;
      const lx = cx + Math.cos(midA) * 154;
      const ly = cy + Math.sin(midA) * 154;
      const cat = WEAPON_CATEGORIES[i];
      html += `
        <g class="wheel-seg" data-cat="${i}">
          <path id="wSlice${i}" class="wheel-slice" d="${d}" />
          <text x="${lx.toFixed(1)}" y="${(ly - 14).toFixed(1)}" text-anchor="middle" font-size="22" pointer-events="none">${cat.icon}</text>
          <text x="${lx.toFixed(1)}" y="${(ly + 6).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="900" fill="#f8fafc" pointer-events="none">${cat.label}</text>
          <text id="wLbl${i}" x="${lx.toFixed(1)}" y="${(ly + 23).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#facc15" pointer-events="none"></text>
        </g>
      `;
    }
    wheelSvg.innerHTML = html;
    wheelSvg.querySelectorAll('.wheel-seg').forEach((g) => {
      const idx = parseInt(g.dataset.cat, 10);
      g.addEventListener('mouseenter', () => cb.onWheelHoverCat(idx));
      g.addEventListener('click', (e) => { e.stopPropagation(); cb.onWheelHoverCat(idx); cb.onWheelConfirm(); });
    });
  }
  buildWheelSVG();

  $('wheelPrev').addEventListener('click', (e) => { e.stopPropagation(); cb.onWheelCycleSub(-1); });
  $('wheelNext').addEventListener('click', (e) => { e.stopPropagation(); cb.onWheelCycleSub(1); });

  function setWheelOpen(open, catIdx = state.wheelCatIdx, subMap = state.wheelSubIdx) {
    weaponWheel.style.display = open ? 'flex' : 'none';
    if (!open) return;

    for (let i = 0; i < 6; i++) {
      const cat = WEAPON_CATEGORIES[i];
      const ownedList = cat.weapons.filter((id) => state.weapons[id].owned);
      const slice = $(`wSlice${i}`);
      const lbl = $(`wLbl${i}`);
      const active = i === catIdx;
      slice.classList.toggle('active', active);
      slice.classList.toggle('locked', ownedList.length === 0);

      if (ownedList.length === 0) {
        lbl.textContent = '미보유';
        lbl.setAttribute('fill', '#64748b');
      } else {
        let wid = cat.weapons[subMap[i]];
        if (!state.weapons[wid]?.owned) wid = ownedList[0];
        const shortName = state.weapons[wid].name.split(' ')[0];
        lbl.textContent = ownedList.length > 1 ? `${shortName} (${ownedList.indexOf(wid) + 1}/${ownedList.length})` : shortName;
        lbl.setAttribute('fill', active ? '#fef08a' : '#cbd5e1');
      }
    }

    const activeCat = WEAPON_CATEGORIES[catIdx];
    const ownedInCat = activeCat.weapons.filter((id) => state.weapons[id].owned);
    let wid = activeCat.weapons[subMap[catIdx]];
    if (!state.weapons[wid]?.owned) wid = ownedInCat[0] ?? activeCat.weapons[0];
    const w = state.weapons[wid];
    if (w) {
      wheelWepName.textContent = w.owned ? w.name : `${w.name} (미보유)`;
      wheelWepSub.textContent = w.sub;
      wheelAmmo.textContent = !w.owned ? `$${w.price}` : w.magSize > 0 ? `${w.mag} / ${w.reserve}` : '무제한';
      stDmg.style.width = `${w.statDmg}%`;
      stRate.style.width = `${w.statRate}%`;
      stAcc.style.width = `${w.statAcc}%`;
      stRange.style.width = `${w.statRange}%`;
    }
  }

  // =========================================================================
  // SHOP MODAL RENDERER (15 WEAPONS + 11 VEHICLES + QUICK TRAVEL)
  // =========================================================================
  function renderShop() {
    shopCashBadge.textContent = `$${Math.floor(state.cash).toLocaleString()}`;
    shopModal.querySelectorAll('.shop-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeShopTab);
    });

    if (activeShopTab === 'guns') {
      $('shopHeaderTitle').textContent = 'AMMU-NATION 총포상 (15종 무기)';
      let html = `
        <div class="supply-bar">
          <button class="supply-btn" data-act="ammo">🔋 전체 탄약 보충 ($60)</button>
          <button class="supply-btn" data-act="armor">🛡️ 방탄복 100% ($150)</button>
          <button class="supply-btn" data-act="grenade">💣 수류탄 +5발 ($120 · 보유 ${state.player.grenades})</button>
        </div>
        <div class="item-grid">
      `;
      for (const w of state.weapons) {
        const isEq = state.player.weaponIdx === w.id;
        html += `
          <div class="item-card ${w.owned ? 'owned' : ''} ${isEq ? 'equipped' : ''}">
            <div class="item-top">
              <div>
                <div class="item-title">${w.name}</div>
                <div class="item-sub">${w.sub}</div>
              </div>
              <div class="item-price">${w.owned ? (isEq ? '장착중' : '보유') : '$' + w.price.toLocaleString()}</div>
            </div>
            <div class="wheel-stats">
              <div class="wstat-row"><span>데미지</span><div class="wstat-bar"><div class="wstat-fill" style="width:${w.statDmg}%"></div></div></div>
              <div class="wstat-row"><span>연사력</span><div class="wstat-bar"><div class="wstat-fill" style="width:${w.statRate}%"></div></div></div>
            </div>
            <button class="item-btn ${isEq ? 'equipped' : w.owned ? 'equip' : ''}" data-buy-wep="${w.id}">
              ${isEq ? '✓ 장착 완료' : w.owned ? '장착하기' : `구매하기 ($${w.price.toLocaleString()})`}
            </button>
          </div>
        `;
      }
      html += '</div>';
      shopBody.innerHTML = html;

      shopBody.querySelector('[data-act="ammo"]').onclick = () => { cb.onBuyAmmo(); renderShop(); };
      shopBody.querySelector('[data-act="armor"]').onclick = () => { cb.onBuyArmor(); renderShop(); };
      shopBody.querySelector('[data-act="grenade"]').onclick = () => { cb.onBuyGrenades(); renderShop(); };
      shopBody.querySelectorAll('[data-buy-wep]').forEach((btn) => {
        btn.onclick = () => { cb.onBuyWeapon(parseInt(btn.dataset.buyWep, 10)); renderShop(); };
      });
    } else if (activeShopTab === 'vehicles') {
      $('shopHeaderTitle').textContent = 'SUNSET AUTO 차량 & 보트 대리점 (11종)';
      let html = '<div class="item-grid">';
      for (const key of VEHICLE_ORDER) {
        const sp = VEHICLE_SPECS[key];
        const hex = '#' + sp.color.toString(16).padStart(6, '0');
        const spdPct = Math.min(100, Math.round((sp.maxSpd / 56) * 100));
        const accPct = Math.min(100, Math.round((sp.accel / 48) * 100));
        const badge = sp.isBoat ? '🌊 해상 보트' : sp.isMoto ? '🏍️ 바이크' : sp.isOffroad ? '🏔️ 산악 오프로드' : sp.isPolice ? '🚓 경찰 특수' : '🚗 스트리트';
        html += `
          <div class="item-card">
            <div class="item-top">
              <div>
                <div class="item-title"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${hex};margin-right:6px;border:1px solid #fff;"></span>${sp.label}</div>
                <div class="item-sub">${badge} · ${sp.desc}</div>
              </div>
              <div class="item-price">$${sp.price.toLocaleString()}</div>
            </div>
            <div class="wheel-stats">
              <div class="wstat-row"><span>최고속</span><div class="wstat-bar"><div class="wstat-fill" style="width:${spdPct}%"></div></div></div>
              <div class="wstat-row"><span>가속력</span><div class="wstat-bar"><div class="wstat-fill" style="width:${accPct}%"></div></div></div>
            </div>
            <button class="item-btn buyveh" data-buy-veh="${key}">구매 & 즉시 배달 ($${sp.price.toLocaleString()})</button>
          </div>
        `;
      }
      html += '</div>';
      shopBody.innerHTML = html;

      shopBody.querySelectorAll('[data-buy-veh]').forEach((btn) => {
        btn.onclick = () => { cb.onBuyVehicle(btn.dataset.buyVeh); renderShop(); };
      });
    } else {
      $('shopHeaderTitle').textContent = '시프트 시티 빠른 이동 · 미션 · 테스트';
      const tpList = [
        ['safehouse', '🏠 시프트 빌라 (안전가옥)'],
        ['gunShop', '🔫 AMMU-NATION 총포상'],
        ['carDealer', '🏎️ SUNSET AUTO 대리점'],
        ['bank', '💰 시프트 중앙은행'],
        ['marina', '⛵ 산타 크루즈 마리나 (보트)'],
        ['summit', '⛰️ 마운트 시프트 정상 (72m)'],
        ['signHill', '🌴 바인우드 힐 THEFT CITY 사인'],
        ['fortMesa', '⚠️ 포트 메사 군사기지 앞'],
        ['cartelDock', '⚠️ 카르텔 화물 부두 앞'],
      ];
      shopBody.innerHTML = `
        <div class="set-group">
          <h3>미션 & 시간대</h3>
          <div class="supply-bar">
            <button class="supply-btn" id="qMission">📦 특급 배송 미션 시작 (+$320~$750)</button>
            <button class="supply-btn" id="qTime">☀️ 시간대 전환 (낮 / 선셋 / 야경)</button>
          </div>
        </div>
        <div class="set-group">
          <h3>캘리포니아 섬 랜드마크 빠른 이동</h3>
          <div class="item-grid">
            ${tpList.map(([k, lbl]) => `<button class="supply-btn" data-tp="${k}" style="text-align:left;">${lbl}</button>`).join('')}
          </div>
        </div>
        <div class="set-group">
          <h3>샌드박스 빠른 테스트 치트</h3>
          <div class="supply-bar">
            <button class="supply-btn" id="cCash">💵 자금 +$5,000</button>
            <button class="supply-btn" id="cAllWep">🔫 15종 무기 전체 해금</button>
            <button class="supply-btn" id="cClear">⭐ 경찰 수배 즉시 해제</button>
          </div>
        </div>
      `;
      $('qMission').onclick = () => cb.onStartMission();
      $('qTime').onclick = () => cb.onCycleTime();
      $('cCash').onclick = () => { cb.onCheatCash(); renderShop(); };
      $('cAllWep').onclick = () => { cb.onCheatUnlockAll(); renderShop(); };
      $('cClear').onclick = () => cb.onCheatClearWanted();
      shopBody.querySelectorAll('[data-tp]').forEach((b) => {
        b.onclick = () => cb.onTeleportLandmark(b.dataset.tp);
      });
    }
  }

  // =========================================================================
  // GRAPHICS & CONTROLS SETTINGS RENDERER
  // =========================================================================
  function renderSettings() {
    const s = state.settings;
    const mkSeg = (key, opts) => `
      <div class="seg-group">
        ${opts.map(([val, lbl]) => `<button class="seg-btn ${s[key] === val ? 'active' : ''}" data-skey="${key}" data-sval="${val}">${lbl}</button>`).join('')}
      </div>
    `;
    settingsBody.innerHTML = `
      <div class="set-group">
        <h3>그래픽 품질 (실시간 적용)</h3>
        <div class="set-row"><span>렌더링 해상도</span>${mkSeg('resScale', [[0.75, '낮음 (0.75x)'], [1.0, '보통 (1.0x)'], [1.5, '높음 (1.5x)']])}</div>
        <div class="set-row"><span>실시간 그림자</span>${mkSeg('shadows', [['off', '끄기'], ['med', '보통'], ['high', '높음']])}</div>
        <div class="set-row"><span>환경 반사 (차량/바다/유리)</span>${mkSeg('reflections', [['low', '낮음'], ['med', '보통'], ['high', '높음']])}</div>
        <div class="set-row"><span>시야 거리 (Draw Distance)</span>${mkSeg('drawDist', [['near', '가까움'], ['med', '보통'], ['far', '멀리']])}</div>
        <div class="set-row"><span>식생 · 오브젝트 밀도</span>${mkSeg('detailDensity', [['med', '보통'], ['high', '높음']])}</div>
      </div>
      <div class="set-group">
        <h3>카메라 · 조작 · 사운드</h3>
        <div class="set-row">
          <span>1인칭 시야각 (FOV)</span>
          <div class="set-slider"><input type="range" id="slFov" min="65" max="95" step="1" value="${s.fov}" /><span id="valFov">${s.fov}°</span></div>
        </div>
        <div class="set-row">
          <span>마우스 감도</span>
          <div class="set-slider"><input type="range" id="slSens" min="0.4" max="2.2" step="0.1" value="${s.sens}" /><span id="valSens">${s.sens.toFixed(1)}x</span></div>
        </div>
        <div class="set-row">
          <span>마스터 음량</span>
          <div class="set-slider"><input type="range" id="slVol" min="0" max="1" step="0.05" value="${s.volume}" /><span id="valVol">${Math.round(s.volume * 100)}%</span></div>
        </div>
        <div class="set-row"><span>시점 조작 모드</span>${mkSeg('lookMode', [['auto', '포인터락+호버'], ['lock', '포인터락 전용']])}</div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:10px;margin-top:8px;">
        <button id="btnResetSet" class="gta-btn secondary" style="min-width:120px;padding:10px 16px;font-size:13.5px;">기본값 복원</button>
        <button id="btnCloseSet" class="gta-btn primary" style="min-width:120px;padding:10px 16px;font-size:13.5px;">적용 후 닫기</button>
      </div>
    `;

    settingsBody.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.skey;
        const raw = btn.dataset.sval;
        const val = key === 'resScale' ? parseFloat(raw) : raw;
        cb.onApplySettings({ [key]: val });
        renderSettings();
      };
    });
    $('slFov').oninput = (e) => { const v = parseInt(e.target.value, 10); $('valFov').textContent = `${v}°`; cb.onApplySettings({ fov: v }); };
    $('slSens').oninput = (e) => { const v = parseFloat(e.target.value); $('valSens').textContent = `${v.toFixed(1)}x`; cb.onApplySettings({ sens: v }); };
    $('slVol').oninput = (e) => { const v = parseFloat(e.target.value); $('valVol').textContent = `${Math.round(v * 100)}%`; cb.onApplySettings({ volume: v }); };
    $('btnResetSet').onclick = () => { cb.onResetSettings(); renderSettings(); };
    $('btnCloseSet').onclick = () => { settingsModal.style.display = 'none'; if (state.started && !state.paused) cb.onResumeGame(); };
  }

  // =========================================================================
  // BUTTON WIRING (TITLE, SHOP TABS, PAUSE, EXIT)
  // =========================================================================
  $('btnStart').onclick = () => {
    $('btnStart').blur();
    titleScreen.style.display = 'none';
    hud.style.display = 'block';
    cb.onStart();
  };
  $('btnTitleSettings').onclick = () => { $('btnTitleSettings').blur(); renderSettings(); settingsModal.style.display = 'flex'; };
  $('btnTitleExit').onclick = () => { $('btnTitleExit').blur(); cb.onExitGame(); };
  $('btnResume').onclick = () => { $('btnResume').blur(); cb.onResumeGame(); };
  $('btnPauseShop').onclick = () => { pauseModal.style.display = 'none'; openShop('guns'); };
  $('btnPauseSettings').onclick = () => { pauseModal.style.display = 'none'; renderSettings(); settingsModal.style.display = 'flex'; };
  $('btnPauseTime').onclick = () => cb.onCycleTime();
  $('btnPauseExit').onclick = () => { pauseModal.style.display = 'none'; hud.style.display = 'none'; cb.onExitGame(); };
  $('btnReturnTitle').onclick = () => {
    exitModal.style.display = 'none';
    hud.style.display = 'none';
    titleScreen.style.display = 'flex';
    state.exited = false;
    state.started = false;
  };

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.onclick = () => {
      closeAllModals();
      if (state.started) cb.onResumeGame();
    };
  });
  shopModal.querySelectorAll('.shop-tab').forEach((btn) => {
    btn.onclick = () => { activeShopTab = btn.dataset.tab; renderShop(); };
  });

  function isModalOpen() {
    return (
      shopModal.style.display === 'flex' ||
      settingsModal.style.display === 'flex' ||
      pauseModal.style.display === 'flex' ||
      exitModal.style.display === 'flex'
    );
  }
  function closeAllModals() {
    shopModal.style.display = 'none';
    settingsModal.style.display = 'none';
    pauseModal.style.display = 'none';
    exitModal.style.display = 'none';
  }
  function openShop(tab = 'guns') {
    closeAllModals();
    activeShopTab = tab;
    renderShop();
    shopModal.style.display = 'flex';
  }
  function openSettings() { closeAllModals(); renderSettings(); settingsModal.style.display = 'flex'; }
  function openPause() { closeAllModals(); pauseModal.style.display = 'flex'; }
  function openExit() { closeAllModals(); titleScreen.style.display = 'none'; exitModal.style.display = 'flex'; }

  function toast(msg, color = '#f8fafc') {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.style.color = color;
    el.textContent = msg;
    toastStack.appendChild(el);
    setTimeout(() => el.remove(), 2900);
  }

  function showDistrictBanner(name, sub) {
    distName.textContent = name;
    distSub.textContent = sub;
    districtBanner.classList.add('show');
    bannerTimer = 2.6;
  }

  function showWasted(title, sub, color) {
    wastedTitle.textContent = title;
    wastedTitle.style.color = color;
    wastedSub.textContent = sub;
    wastedOverlay.style.display = 'flex';
  }
  function hideWasted() { wastedOverlay.style.display = 'none'; }

  // =========================================================================
  // REAL-TIME MINIMAL HUD & CIRCULAR CALIFORNIA RADAR RENDERER
  // =========================================================================
  function drawRadar(entities) {
    const p = state.player;
    const W = 150, H = 150, half = 75;
    const scale = 0.34; // world meters -> radar pixels (shows ~220m radius around player!)
    const heading = p.vehicle ? (p.vehicle.yaw + Math.PI) : p.yaw;

    rctx.clearRect(0, 0, W, H);
    rctx.save();
    rctx.translate(half, half);
    // Rotate map so "UP" on radar is always forward in front of player!
    rctx.rotate(heading);

    // Draw pre-baked California island terrain + roads + restricted zones!
    const bgScale = (MAP_SPAN * 2 * scale) / mapBgSize;
    const pxInBg = ((p.x / MAP_SPAN) * 0.5 + 0.5) * mapBgSize;
    const pzInBg = ((p.z / MAP_SPAN) * 0.5 + 0.5) * mapBgSize;
    rctx.drawImage(mapBg, -pxInBg * bgScale, -pzInBg * bgScale, mapBgSize * bgScale, mapBgSize * bgScale);

    // Landmark Pips
    const pins = [
      [LANDMARKS.safehouse, '#38bdf8', 'S'],
      [LANDMARKS.gunShop,   '#4ade80', 'A'],
      [LANDMARKS.carDealer, '#22d3ee', 'C'],
      [LANDMARKS.bank,      '#facc15', 'B'],
      [LANDMARKS.garage,    '#60a5fa', 'P'],
      [LANDMARKS.marina,    '#7dd3fc', '⚓'],
      [LANDMARKS.summit,    '#e2e8f0', '⛰'],
    ];
    rctx.font = 'bold 9px sans-serif';
    rctx.textAlign = 'center';
    rctx.textBaseline = 'middle';
    for (const [lm, col, txt] of pins) {
      const rx = (lm.x - p.x) * scale;
      const rz = (lm.z - p.z) * scale;
      if (Math.hypot(rx, rz) > 68) continue;
      rctx.save();
      rctx.translate(rx, rz);
      rctx.rotate(-heading);
      rctx.fillStyle = '#0f172a';
      rctx.beginPath(); rctx.arc(0, 0, 6.5, 0, Math.PI * 2); rctx.fill();
      rctx.fillStyle = col;
      rctx.fillText(txt, 0, 0.5);
      rctx.restore();
    }

    // Mission beacon
    if (state.mission) {
      const rx = (state.mission.x - p.x) * scale;
      const rz = (state.mission.z - p.z) * scale;
      const d = Math.hypot(rx, rz);
      const cl = d > 64 ? 64 / d : 1;
      rctx.fillStyle = '#22c55e';
      rctx.beginPath(); rctx.arc(rx * cl, rz * cl, 5, 0, Math.PI * 2); rctx.fill();
    }

    // Hostile NPCs / Active Cops ONLY (no cluttering peaceful civilians!)
    for (const n of entities.npcs) {
      if (n.dead) continue;
      const isThreat = n.hostile || (n.isCop && state.wanted >= 1);
      if (!isThreat) continue;
      const rx = (n.x - p.x) * scale, rz = (n.z - p.z) * scale;
      if (Math.hypot(rx, rz) > 68) continue;
      rctx.fillStyle = n.isCop ? (Math.floor(state.time * 8) % 2 === 0 ? '#ef4444' : '#3b82f6') : '#f97316';
      rctx.beginPath(); rctx.arc(rx, rz, 3.2, 0, Math.PI * 2); rctx.fill();
    }

    // Own/parked nearby vehicles as tiny crisp dots
    for (const v of entities.vehicles) {
      if (v.dead || v === p.vehicle || v.isAi) continue;
      const rx = (v.x - p.x) * scale, rz = (v.z - p.z) * scale;
      if (Math.hypot(rx, rz) > 66) continue;
      rctx.fillStyle = v.spec.isBoat ? '#38bdf8' : '#e2e8f0';
      rctx.fillRect(rx - 2, rz - 2, 4, 4);
    }

    rctx.restore();

    // Rotating North 'N' indicator on circular rim
    const nAng = heading - Math.PI * 0.5;
    const nx = half + Math.cos(nAng) * 63;
    const ny = half + Math.sin(nAng) * 63;
    rctx.fillStyle = '#0f172a';
    rctx.beginPath(); rctx.arc(nx, ny, 7, 0, Math.PI * 2); rctx.fill();
    rctx.fillStyle = '#facc15';
    rctx.font = '900 9px sans-serif';
    rctx.textAlign = 'center';
    rctx.textBaseline = 'middle';
    rctx.fillText('N', nx, ny + 0.5);

    // Center Player Forward Arrow
    rctx.fillStyle = '#ffffff';
    rctx.strokeStyle = '#0f172a';
    rctx.lineWidth = 1.6;
    rctx.beginPath();
    rctx.moveTo(half, half - 7);
    rctx.lineTo(half + 5, half + 5);
    rctx.lineTo(half, half + 2.5);
    rctx.lineTo(half - 5, half + 5);
    rctx.closePath();
    rctx.fill();
    rctx.stroke();
  }

  function updateHUD(dt, entities) {
    const p = state.player;

    // Vitals
    hpFill.style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    hpFill.style.background = p.hp < 32 ? '#ef4444' : 'linear-gradient(90deg, #22c55e, #4ade80)';
    armorFill.style.width = `${Math.max(0, (p.armor / p.maxArmor) * 100)}%`;

    // Cash & Active Weapon
    cashDisplay.textContent = `$${Math.floor(state.cash).toLocaleString()}`;
    const w = state.weapons[p.weaponIdx];
    wepNameHud.textContent = w ? w.name : '';
    ammoText.textContent = w && w.magSize > 0 ? `${w.mag} / ${w.reserve}` : '근접';

    if (p.reloadTimer > 0 && w && w.reload > 0) {
      reloadTrack.style.display = 'block';
      reloadFill.style.width = `${Math.min(100, (1 - p.reloadTimer / w.reload) * 100)}%`;
    } else {
      reloadTrack.style.display = 'none';
    }

    // On-Demand Wanted Stars (hidden at 0!)
    if (state.wanted > 0) {
      wantedStars.style.display = 'flex';
      wantedStars.classList.toggle('pulse', state.policeSpotted);
      starEls.forEach((s, i) => s.classList.toggle('lit', i < state.wanted));
    } else {
      wantedStars.style.display = 'none';
    }

    // On-Demand Mission Badge
    if (state.mission) {
      missionBadge.style.display = 'block';
      missionBadge.textContent = `📦 ${state.mission.label} · ${Math.ceil(state.mission.timer)}초`;
    } else {
      missionBadge.style.display = 'none';
    }

    // Driving-Only Speedometer
    if (p.vehicle) {
      speedoHud.style.display = 'flex';
      const kmh = Math.round(Math.abs(p.vehicle.speed) * 3.6);
      speedVal.textContent = kmh;
      speedVal.style.color = p.vehicle.boost ? '#facc15' : '#f8fafc';
      vehNameHud.textContent = p.vehicle.spec.label;
      const vPct = Math.max(0, (p.vehicle.hp / p.vehicle.maxHp) * 100);
      vehHpFill.style.width = `${vPct}%`;
      vehHpFill.style.background = vPct < 30 ? '#ef4444' : vPct < 60 ? '#facc15' : '#4ade80';
      reticle.style.display = 'none';
    } else {
      speedoHud.style.display = 'none';
      reticle.style.display = state.wheelOpen ? 'none' : 'block';
    }

    // Reticle bloom & Hitmarker
    if (state.hitMarkerTimer > 0) {
      hitMarker.style.opacity = Math.min(1, state.hitMarkerTimer * 6);
      hitMarker.style.color = state.hitHeadshot ? '#f43f5e' : '#ffffff';
    } else {
      hitMarker.style.opacity = 0;
    }

    // Restricted Zone Trespass Alert
    if (state.trespassZone) {
      trespassAlert.style.display = 'flex';
      const rem = Math.max(0, state.trespassZone.warnSec - state.trespassTimer);
      if (rem > 0) {
        trespassTitle.textContent = `⚠️ ${state.trespassZone.name} — ${rem.toFixed(1)}초 내 이탈하세요!`;
        trespassBarFill.style.width = `${(state.trespassTimer / state.trespassZone.warnSec) * 100}%`;
      } else {
        trespassTitle.textContent = `🚨 ${state.trespassZone.name} — 경비 병력 교전 중!`;
        trespassBarFill.style.width = '100%';
      }
    } else {
      trespassAlert.style.display = 'none';
    }

    // On-Demand Interaction Prompt
    if (state.promptText && !state.wheelOpen) {
      promptBar.style.display = 'block';
      promptBar.textContent = state.promptText;
    } else {
      promptBar.style.display = 'none';
    }

    // Temporary Region Banner decay
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) districtBanner.classList.remove('show');
    }

    // Speed lines & Damage vignette
    speedLines.style.opacity = state.speedLines.toFixed(2);
    bloodVignette.style.opacity = (state.bloodFlash * 0.85).toFixed(2);

    drawRadar(entities);
  }

  return {
    initTitleArt: () => paintTitleArtwork($('titleArtCanvas')),
    isModalOpen,
    openShop,
    closeAllModals,
    openSettings,
    openPause,
    openExit,
    setWheelOpen,
    toast,
    showDistrictBanner,
    showWasted,
    hideWasted,
    updateHUD,
  };
}

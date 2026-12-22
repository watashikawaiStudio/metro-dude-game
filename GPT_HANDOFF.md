# THEFT CITY v5.0 — GPT 인수인계 문서 (`GPT_HANDOFF.md`)

이 저장소는 **Three.js (v0.188.0) + esbuild**로 단일 HTML(`index.html`)로 번들링되는 **캘리포니아 해안 섬 오픈월드 1인칭 샌드박스 게임**입니다.

- **라이브 실행 주소**: https://watashikawaistudio.github.io/metro-dude-game/
- **소스 전체 ZIP 다운로드**: https://github.com/watashikawaiStudio/metro-dude-game/archive/refs/heads/main.zip

---

## 1. 로컬 빌드 방법

```bash
npm install
npm run build
```

- `build.mjs`가 `src/main.js`를 번들링·압축하여 `template.html`의 `<!-- __BUNDLE_SCRIPT__ -->` 자리에 삽입하고 **`index.html`** 과 **`dist/index.html`** 을 생성합니다.
- **주의**: `template.html`에 코드를 넣을 때 반드시 콜백 치환(`replace(..., () => ...)`)을 유지해야 합니다. 일반 문자열 치환은 번들 내 `$&` 등으로 깨질 수 있습니다.
- **GitHub Pages 배포**: 루트 `index.html`이 그대로 라이브 사이트로 서빙됩니다. `.nojekyll` 유지 필요.

---

## 2. 파일 구조 및 역할

| 파일 | 줄 수 | 역할 |
|---|---:|---|
| `template.html` | ~470 | HTML/CSS 전체. GTA 스타일 타이틀 포스터 화면(`#titleScreen`), 미니멀 HUD(`#hud`), 6분할 GTA 원형 무기 휠(`#weaponWheel`), 총포상/차량 대리점 모달(`#shopModal`), 그래픽 설정 모달(`#settingsModal`), 일시정지/종료/`WASTED`/`BUSTED` 오버레이. |
| `src/terrain.js` | 250 | 880m × 880m 캘리포니아 해안 섬 높이맵(`getTerrainHeight`, `getTerrainNormal`), 도로 폴리라인(`ROAD_PATHS`, `ROAD_SEGMENTS`), `LANDMARKS`(14곳), `RESTRICTED_ZONES`(`fort_mesa`, `cartel_dock`), 지역 정보(`getRegionInfo`). |
| `src/textures.js` | 830 | 절차적 Canvas 텍스처 + 소벨 범프맵 생성기(`makeBumpFromCanvas`), 건물 외벽/기와/스타코/아스팔트/흙길/바다/간판/빌보드/혈흔/얼굴 텍스처, 타이틀 포스터 일러스트(`paintTitleArtwork`). |
| `src/world.js` | 986 | 태평양 바다, 128×128 버텍스 컬러+범프맵 섬 지형, 도로 리본, 입장 가능한 6개 거점(안전가옥·총포상·대리점·중앙은행 금고·마트·다이너), 정비소, 경찰서, 병원, 오션 비치 부두·회전 관람차, 바인우드 힐 `THEFT CITY` 대형 사인, 마운트 시프트 정상 전망대·라디오타워·스턴트 링, 포트 메사 군사기지, 카르텔 부두, 마리나·등대. 버킷 머지로 드로우콜 최소화. |
| `src/models.js` | 1360 | `VEHICLE_SPECS` / `VEHICLE_ORDER`(11종), `createVehicleMesh()`(세단·택시·슈퍼카·머슬·SUV·바이크·밴·버기·순찰차·SWAT·보트), `createCockpitMesh()`(1인칭 핸들·계기판·손·보닛/바이크 바/보트 조타륜), `createCharacterRig()` / `poseCharacterRig()`, `createWeaponMesh()`(15종 무기 + 1인칭 팔 + 회전 6총열 미니건/소음기/슬라이드/펌프/탄창), `createChopperMesh()`. |
| `src/combat.js` | 396 | `WEAPON_CATEGORIES`(6개 휠 카테고리), `createWeaponDefs()`(15종 무기 스탯·가격·사거리·탄창·반동·소음 여부), `createVFXSystem()`(혈흔 버스트+데칼, 탄피, 스파크, 물보라, 연기, 화염, 폭발 충격파, 트레이서, 로켓, 수류탄). |
| `src/audio.js` | 236 | Web Audio API 기반 무에셋 사운드 엔진. 15종 무기별 개별 효과음, 발소리, 경고 사이렌, 차량/바이크/스포츠카/보트/헬기/미니건 회전 연속 합성음. |
| `src/entities.js` | 465 | 차량·보트·NPC·현금 픽업·바리케이드·경찰 헬기 스폰 및 관리. 도로 폴리라인 주행 트래픽, 제한구역 경비(군인/카르텔)·은행 경비, 65~95m 밖 도로 경찰 증원 스포너(`spawnPoliceReinforcement`), 경사면 법선 정렬(`updateVehicleVisuals`). |
| `src/ui.js` | 486 | 사전 렌더링된 캘리포니아 섬 원형 레이더, 6분할 SVG 원형 무기 휠 UI, 총포상(15종)·차량 대리점(11종)·빠른 이동/미션/치트 탭, 실시간 그래픽/조작 설정 패널(`localStorage` 저장), 토스트/지역 배너/속도계/침입 경고. |
| `src/main.js` | 2346 | 메인 루프, 1인칭 고정 카메라 + 콕핏 마운트, 네이티브 포인터 락 + 호버/드래그 폴백, `Tab` 슬로우모션(0.22x) 원형 무기창, 헤드샷/몸통/다리 판정, 제한구역 3초 경고 카운트다운 및 원인 기반 AI, `WASTED`/`BUSTED`, 실시간 그래픽 설정 적용(`applyGraphicsSettings`). |
| `build.mjs` | 33 | 상대 경로 기반 포터블 esbuild 단일 HTML 번들러. |

---

## 3. 반드시 지켜야 할 핵심 좌표 / 규칙 (버그 방지)

1. **전방 벡터 부호 차이 (중요!)**
   - **도보 1인칭 카메라(`camera.rotation.y = p.yaw`)**: Three.js 카메라는 `-Z`를 바라보므로 전방 벡터는 `(-Math.sin(p.yaw), -Math.cos(p.yaw))`.
   - **차량 메쉬(`v.visual.root.rotation.y = v.yaw`)**: 차량 모델은 `+Z`가 앞이므로 전방 벡터는 `(+Math.sin(v.yaw), +Math.cos(v.yaw))`.
   - 운전석 카메라에서는 `camera.rotation.y = v.yaw + Math.PI`, 하차 시 `p.yaw = v.yaw + Math.PI`로 맞춥니다.
2. **환경 반사(`envMap`) 최적화**
   - 전역 `scene.environment`를 켜지 말고, `material.userData.reflective = true`가 붙은 재질(차량 도장, 크롬, 유리 빌딩, 바다, 금속 총기)에만 `applyEnvMapToScene()`으로 PMREM 텍스처를 입힙니다. (저사양 GPU 및 헤드리스 렌더링 속도 보호)
3. **동적 `PointLight` 개수 제한**
   - `flashLight`, `sirenLight` 2개만 유지합니다.
4. **스카이돔 반경**
   - `skyDome` 반경은 `400`으로 최소 `camera.far`(`460`, 시야 거리 '가까움')보다 작게 유지해야 합니다.
5. **지형 높이 및 바다**
   - `OCEAN_Y = 0.0`, `DOWNTOWN_Y = 2.6`. 도보/차량 높이 판정은 `world.getGroundHeight(x, z, curY)` 사용(램프·부두 포함). 보트는 `getTerrainHeight(x, z) < OCEAN_Y - 0.12` 영역에만 머물도록 제한.
6. **15종 무기 ID 매핑**
   - `0`: 스트리트 피스트 / `1`: 캘리 슬러거 배트
   - `2`: M9 리버티 / `3`: 글록-19 택티컬 / `4`: 사일런트 VIP(소음기) / `5`: 데저트 매그넘 .50
   - `6`: 마이크로 우지-X / `7`: MP5 메트로
   - `8`: 레밍턴 870 펌프 / `9`: 스파스-12 벅샷
   - `10`: M4A1 카빈 / `11`: AK-47 바이스 / `12`: SCAR-H 마크스맨
   - `13`: 벌컨 M134 미니건 / `14`: RPG-7 디스트로이어

---

## 4. 현재 구현 완료 vs. 다음 작업(Turn 2) 후보

### 완료 (v5.0)
- 캘리포니아 해안 섬 지형 + 산(마운트 시프트 72m) + 다운타운 + 교외 + 해변 + 부두/관람차 + 마리나/등대 + `THEFT CITY` 사인
- 1인칭 고정 FPS 조작(포인터 락 + 호버 폴백), 도보 헤드밥/착지/스트레이프 롤/앉기/ADS, 바다 수영
- 차량 11종(오토바이·버기·SUV·보트 포함) + 1인칭 콕핏(회전 핸들/손/계기판/보닛)
- 15종 무기 3D 모델 + `Tab` 슬로우모션 GTA 원형 휠 + 총포상/차량 대리점(`B` 키 및 실제 건물 입장)
- GTA 포스터 타이틀(`시작`·`설정`·`종료`) + 실시간 그래픽/조작 설정(`localStorage` 저장)
- 원인 기반 적 AI(제한구역 3초 경고, 공격/강도/탈취 시 수배, 원거리 경찰 증원)
- 부위별 데미지(헤드샷 2.25x, 몸통 1.0x, 다리 0.68x), 방탄복 흡수, `WASTED`/`BUSTED`

### 다음 확장 추천 (GPT에 이어서 시킬 만한 항목)
1. **비행 이동수단**: 조종 가능한 헬리콥터 / 경비행기 + 활주로
2. **운전 중 드라이브바이 사격 & 차량 라디오 채널**
3. **고품질 3D 모델링 / GLB 에셋 교체 또는 쉐이더 개선** (현재 전부 코드 기반 절차적 지오메트리)
4. **더 많은 건물 내부 입장 & NPC 차량 탑승/하차 애니메이션**
5. **스토리 미션 체인 / 갱단 세력전 / 세이브·로드(보유 무기·차량·현금 저장)**
6. **맵 확장 및 도로·건물 디테일 보강** (고속도로 분기점, 교량, 가로등/신호등/차선 개선)

---

## 5. GPT에게 그대로 붙여넣을 시작 프롬프트 예시

```text
첨부한 THEFT CITY v5.0 프로젝트(ZIP)를 이어서 개발하려고 해.
먼저 GPT_HANDOFF.md를 읽고 파일 구조와 좌표 규칙(도보 -Z / 차량 +Z, reflective envMap, single-file esbuild 빌드)을 파악해줘.
그 다음 내가 요청하는 수정/확장 작업을 기존 기능을 망가뜨리지 않고 적용하고, 바뀐 파일들을 반영해 index.html까지 다시 빌드할 수 있게 코드로 줘.

이번에 먼저 고치고 싶은 것:
1. [여기에 원하는 수정사항 입력]
2. [예: 모델링/텍스쳐 퀄리티 개선, 조작감 보완, 비행기 추가 등]
```

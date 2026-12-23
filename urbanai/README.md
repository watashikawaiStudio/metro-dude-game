# UrbanAI v1.0.0

**엔진 독립형 창발적 NPC 인공지능 및 도시 생활 시뮬레이션 엔진 (Pure C++20)**

UrbanAI는 오픈월드(특히 GTA식 오픈월드)에서 정형화되고 반복적인 NPC 행동을 탈피하기 위해 설계된 **독립형 C++20 시뮬레이션 엔진**입니다.  
그래픽·모델링·외부 생성형 AI(LLM) API 의존성 없이 독자적으로 실행·검증할 수 있으며, 분리된 **Unreal Engine 5 플러그인(`ue5_plugin/UrbanAI_UE5`)** 과 깔끔한 **`extern "C"` ABI**를 통해 어떤 게임 프로젝트에도 연결할 수 있습니다.

## 핵심 설계 특성
- **4단계 연속 LOD (경계 티 안 남 보장)**: `LOD0`(0–65m/해제 78m) · `LOD1`(65–190m/해제 220m) · `LOD2`(190m+/실내 그래프 이동) · `LOD3`(수면 지연 평가). 진행 중 행동·동행 그룹·진행도를 무손실 인계하며 승격 직후 **8초 유예(Promotion Grace Window)**로 경계 미시 사건 폭주를 차단합니다.
- **독립 도시 리듬(Independent World Rhythm)**: NPC 유무와 무관하게 버스 배차·교차로 신호등·영업시간·혼잡도·날씨가 자체 순환합니다.
- **GTA식 실용 최적화 메모리**: 핵심 관계 최대 **12명**(친밀도·호감도·신뢰도 3축) + 중요도 기반 일화 기억 **링 버퍼 20건** + 장기 요약 태그.
- **치안/수배 깔끔한 분리**: UrbanAI Core는 목격·회피·대피·전화 신고(`OnCrimeReported`)와 경찰 NPC 인계 훅(`RequestTacticalTakeover`)까지 담당하고, 수배 별(★)·전투·추격은 UE5 게임 계층이 담당합니다.
- **2단계 결정론 병렬 틱**: `Parallel Read/Think -> Deterministic Ascending-ID Commit` + `SplitMix64` 에이전트별 시드로 1스레드와 멀티스레드 결과가 100% 동일합니다.
- **외부 의존성 0개**: 자체 RFC-8259 JSON 파서/직렬화기 포함, 표준 C++20 + CMake만으로 어디서나 빌드됩니다.

## 빠른 시작

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j

# 13개 정량 검증 테스트 스위트 실행
./build/urbanai_tests ./configs

# 대규모 성능/메모리 벤치마크 실행 (500 / 2,000 / 5,000 NPC)
./build/urbanai_bench ./configs/city_california.json

# 독립 실행 시뮬레이터 (2,000명 × 게임 내 24시간)
./build/urbanai_sim --npcs 2000 --hours 24 --seed 42 --threads 4 --out-dir ./sample_output
```

2D 리플레이 및 Why-Trace 디버거는 `viewer/index.html`을 브라우저에서 열어 확인합니다 (`sample_output/sample_replay.js` 자동 로드 또는 `replay.json` 직접 업로드).

## 문서 안내
- [아키텍처 설계서](docs/ARCHITECTURE.md)
- [API 및 UE5 통합 가이드](docs/API_AND_UE5_INTEGRATION.md)
- [빌드 및 실행 안내서](docs/BUILD_AND_RUN.md)
- [실증 검증 및 벤치마크 보고서](docs/VERIFICATION_REPORT.md)
- [의존성 및 라이선스 목록](docs/LICENSES_AND_DEPENDENCIES.md)
- [변경 기록](CHANGELOG.md)

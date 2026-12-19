# 11. 내부 생물학적 월드모델 코어 설계 (Biological World Model Blueprint)

본 문서는 3D 시각화 레이어(Astra 3D Explorer & WebGL2 Renderer)와 명확히 분리된 **내부 생물학적 월드모델 코어(`src/human_worldmodel/biology/`)**의 수리생리학·다중스케일 아키텍처를 정의합니다.

---

## 1. 설계 철학: 시각화(View)와 생물학(Model)의 깔끔한 경계

인체 월드모델이 10년간 확장되면서 수많은 연구자·임상의·AI 모델·그래픽 엔진이 충돌 없이 협업하려면 **생물학 시뮬레이션 코어**와 **3D 렌더링 프론트엔드**가 엄격한 데이터 계약으로 분리되어야 합니다.

```mermaid
flowchart LR
    subgraph BIO["Biological World Model Core (src/human_worldmodel/biology/)"]
        B1["OrganCrosstalkGraph<br/>16개 장기 간 신호 축"]
        B2["CircadianClockEngine<br/>24시간 SCN & 말초 시계"]
        B3["EndocrineSystemEngine<br/>HPA / HPT / 동화·이화 / RAAS"]
        B4["PharmacokineticsEngine<br/>PGx CYP450 / eGFR PK-PD"]
        B5["HallmarksAgingEngine<br/>6대 세포 노화 표지 & 면역"]
    end

    subgraph PLUG["9 Mechanistic BioPlugins & Kalman Assimilation"]
        P1["Bergman ODE · Windkessel · Banister/Hill/FEM<br/>Borbély/Kuramoto · 7-Node Cellular Graph"]
    end

    subgraph BRIDGE["Zero-PHI Biological Telemetry Contract (/api/state)"]
        C1["biological_telemetry<br/>FMA-Anchored Flux · Circadian · Endocrine · Aging · PK/PD"]
    end

    subgraph GFX["3D Visual Explorer (Astra Domain)"]
        G1["2,234-Part BodyParts3D Explorer<br/>L1-L5 Multiscale Studio"]
    end

    PLUG <--> BIO
    BIO --> BRIDGE
    BRIDGE --> GFX
```

---

## 2. 5대 핵심 생물학 서브시스템

### 2.1 장기 간 체액·신경 상호작용 그래프 (`biology/crosstalk.py`)
인체의 10대 기관계는 고립된 장기가 아니라 호르몬·사이토카인·자율신경·기계적 압력으로 촘촘히 연결되어 있습니다. `OrganCrosstalkGraph`는 16개 핵심 경로의 유향 플럭스(Signed Flux $\in [-1, +1]$)와 각 FMA 해부학 앵커를 계산합니다.

- **근골격 ↔ 뇌·간·뼈**: 마이오카인(`Irisin/Lactate → BDNF`), 항염 `Myokine IL-6`, 기계적 변형 `Piezo1 → Wolff 골리모델링`, `Osteocalcin → 췌장 베타세포`
- **장내 미생물 ↔ 간·면역**: 문맥 `SCFA(부티르산)` 인슐린 감수성 보호 vs. `Portal LPS` 저등급 염증, 간 `Fetuin-A/FGF21`
- **신경·내분비 ↔ 심혈관·신장**: `HPA 코르티솔` 간 당신생 및 면역 억제, 미주신경 `Vagal Tone → HRV`, 교감신경 `Norepinephrine → 혈압`, 신장 `RAAS` ↔ `MAP → eGFR`
- **면역 ↔ 대사·근골격**: `TNF-α/IL-1β → IRS-1` 인슐린 저항성, `NF-κB → MuRF1/Atrogin-1` 근단백 분해
- **호흡·심폐 ↔ 세포**: `VO2max / O2 Delivery → 미토콘드리아 OXPHOS`

### 2.2 24시간 생체시계 마스터 클럭 (`biology/circadian.py`)
- 시교차상핵(SCN) 마스터 클럭과 간·근육·췌장 말초 시계의 위상차를 모델링합니다.
- **시간별(0~23시) 곡선**: 코르티솔 각성 반응(CAR), 멜라토닌 분비 개시(DLMO), 심부체온(CBT), 시간대별 인슐린 감수성 배수(아침 최고 vs. 심야 멜라토닌 구간 저하), 인지 각성도
- **부조화 정량화**: 사회적 시차(`social_jetlag_hours`), 야간 광노출, DLMO 직전/이후 야식(`last_meal_hour`)이 유발하는 말초 시계 탈동기화(`peripheral_desynchrony_index`)와 식후 혈당 패널티 계산

### 2.3 다축 내분비 항상성 피드백 엔진 (`biology/endocrine.py`)
- **HPA 축**: 만성 스트레스·염증 시 글루코코르티코이드 음성 피드백 둔화(`hpa_feedback_gain`) 및 유효 코르티솔 상승
- **HPT 축**: TSH·Free T4 기반 갑상선 기초대사율 배수(`bmr_thyroid_multiplier`)
- **동화/이화 균형 축**: 서파 수면 기반 야간 성장호르몬(GH) 펄스 + 저항운동 + 단백질 충족도 대비 코르티솔 비율(`anabolic_catabolic_ratio`)
- **RAAS·체액 축**: 탈수·교감 긴장·수축기 혈압과 연동된 레닌-안지오텐신-알도스테론 활성도(`raas_activity_index`)

### 2.4 PGx 유전체 연동 다구획 PK/PD 엔진 (`biology/pkpd.py`)
> **비진단 연구 전용:** 본 모듈은 임상 처방이나 투약 지시가 아닌 연구용 동태 시뮬레이터입니다.
- 1차 경구 흡수($k_a$) + 체중 기반 분포용적($V_d$) + 간 CYP450/수송체 유전체 표현형(`poor` 0.35x ~ `ultrarapid` 1.70x) + 간 지방(PDFF) + 신장 여과율(eGFR) 청소율로 혈중 농도 $C(t)$ 와 Hill $E_{\max}$ 약력학 효과를 계산합니다.
- 내장 연구 화합물: `caffeine` (`CYP1A2` — 취침 시 잔존 아데노신 차단량 계산), `omega3_epa_dha`, `vitamin_d3`, `metformin` (`OCT2`/eGFR), `atorvastatin` (`CYP3A4`)

### 2.5 세포 노화 표지(Hallmarks of Aging) & 면역 동역학 (`biology/hallmarks_aging.py`)
- 6대 정량화 가능 노화 표지: 미토콘드리아 생체에너지학, 자가포식/미토파지 플럭스, 노화세포 SASP 부하, 단백질 항상성(ER), 유전체·후성유전 안정성, 만성 염증노화(Inflammaging)
- 급성 면역 자극(`immune_challenge_load`)에 대한 IL-6 반응 및 IL-10 회복 톤 모델링
- **10년 다년 생체나이 궤적 예측**: 90% 신뢰구간(시간에 따라 확대되는 인식론적 불확실성 포함)과 `Abstract / Surrogate` 충실도 라벨 명시

---

## 3. CLI & 3D Studio 표준 계약

```bash
# 전신 통합 생물학적 월드모델 스냅샷 조회
hwm bio inspect --days 7 --age 35

# 16개 장기 간 체액·신경 상호작용 플럭스 분석
hwm bio crosstalk

# 24시간 생체시계(CAR·멜라토닌·야식 혈당 패널티) 시뮬레이션
hwm bio circadian --wake-hour 7.0 --last-meal-hour 21.5 --jetlag 1.5

# PGx 유전체 표현형별 PK/PD 동태 비교 (예: CYP1A2 느린 대사자 vs 빠른 대사자)
hwm bio pkpd --compound caffeine --dose-mg 150 --dose-hour 14 --pgx CYP1A2=intermediate

# 10년 세포 노화 표지 & 생체나이 궤적 예측
hwm bio aging --age 35 --years 10
```

모든 결과는 `StudioStatePayload["biological_telemetry"]`를 통해 로컬 `/api/state`에 Zero-PHI 형태로 자동 노출되며, Astra 3D Explorer가 프론트엔드 충돌 없이 즉시 참조할 수 있습니다.

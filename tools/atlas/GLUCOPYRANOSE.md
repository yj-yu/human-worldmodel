# 혈장 포도당을 분자 크기로 보기

## 무엇을 세는가

혈장 전체에서 같은 농도가 유지된다는 가정 아래 정육면체 안의 포도당 **기대 개수**를 계산한다. 혈구, 다른 용질, 단백질의 배제 부피와 혈장 수분 보정은 포함하지 않는다. 실제 채혈 표본을 확대하거나 추적자 신호로 조직 안의 개별 분자 위치를 찾은 결과가 아니다.

- 한 변이 L nm인 상자의 부피는 L³ × 10⁻²⁴ L다. [아보가드로 상수](https://physics.nist.gov/cgi-bin/cuu/Value?na)는 정확히 6.02214076 × 10²³ mol⁻¹이다.
- 농도 c mmol/L에서 평균은 **0.000602214076 × c × L³**개다. L = 50이고 c = 5라면 376.3837975개다. 분자 수가 정수인 한 장면은 반올림한 예시다.
- 하루 경로와 직접 입력은 성분 사전의 180.156 g/mol을 사용한다. 1 mmol/L는 18.0156 mg/dL다. [외부 연구 비교](../evidence/APPEARANCE.md)에서는 원 논문의 mmol/L 수치를 그대로 사용하고 모형 변화량 변환에만 사전에 고정한 18.0182를 쓴다.
- 혈장 농도는 이미 들어 있는 포도당과 몸에서 만든 포도당도 반영한다. 먹은 포도당의 전신 유입 속도, 혈장 농도와 요당은 단위와 의미가 서로 다르다. 특정 시점의 혈당만으로 방금 먹은 음식의 비율을 결정할 수 없다.

## α형과 β형

[wwPDB 화학 성분 사전](https://doi.org/10.1093/bioinformatics/btu789)의 [GLC](https://www.rcsb.org/ligand/GLC)와 [BGC](https://www.rcsb.org/ligand/BGC)에서 각각 CORINA로 생성한 이상 좌표를 사용한다. 고리의 C1–C5와 O5를 기준으로 평행 이동과 회전만 적용했다. 반사 변환은 허용하지 않았다. 고리의 최소제곱 평면에서 C6 쪽이 +y다. C1에 연결된 O1이 반대쪽에 있는 α형과 같은 쪽에 있는 β형을 구분할 수 있다.

| 성분 | C1 입체 표기 | C1–O1 (Å) | 고리 평면에서 O1의 높이 (Å) |
|---|---|---:|---:|
| GLC · α-D-glucopyranose | S | 1.4280 | −1.663 |
| BGC · β-D-glucopyranose | R | 1.4284 | +0.274 |

각각 C₆H₁₂O₆, 원자 24개, 결합 24개다. 두 고리를 맞춘 뒤 여섯 원자의 RMSD는 약 0.00051 Å이다. 이는 두 이상 구조의 기하학적 유사도를 뜻한다. [4J3W 결합 구조](GLUCAN.md)는 다른 물질과 측정 방법을 사용한다.

[용액 실험의 가정](https://doi.org/10.1039/d3ra00101f)을 따라 20 °C의 α형 36%, β형 64%를 두 형태의 예시로 사용한다. [온도와 용액의 조성](https://doi.org/10.1016/j.carres.2018.04.012)에 따라 비율이 달라진다. [NMR에서 보고된 소량의 다른 고리 구조](https://doi.org/10.1016/j.foodchem.2018.05.100), 사슬형과 변광회전 동역학은 생략한다. 이 비율을 사람의 혈장 분석값으로 해석할 수 없다.

## 별도의 미시 시간

[Koyama와 Seki가 인용한 물속 포도당 확산계수](https://pubmed.ncbi.nlm.nih.gov/16233675/)는 6.7 × 10⁻¹⁰ m²/s로 0.67 nm²/ns에 해당한다. 세 직교축마다 한 시간 간격 Δt에 대해 분산 2DΔt의 독립 정규 변위를 준다. 자유 공간에서 평균 제곱 변위는 6DΔt다. 물속 확산 예시는 식후 수분에서 수시간의 변화를 나타내는 인체 시계와 독립적이다. 혈류 속도, 혈장 속 분자 간 힘이나 세포막 수송을 추정하지 않는다.

## 재현

공개 [wwPDB CCD](https://www.wwpdb.org/data/ccd) 분자 좌표의 출처와 SHA-256은 [변환기](build_glucopyranose.py)에 기록했다. 원본의 첫 번째 원자는 GLC에서 C1, BGC에서 C2이므로 순번 대신 원자 이름으로 대응시킨다. 원본 두 파일은 저장소 밖에 둔다.

```sh
work=$(mktemp -d)
curl -fsSL https://files.rcsb.org/ligands/download/GLC.cif -o "$work/GLC.cif"
curl -fsSL https://files.rcsb.org/ligands/download/BGC.cif -o "$work/BGC.cif"
python -m pip install --target "$work/reader" gemmi==0.7.3
PYTHONPATH="$work/reader" python tools/atlas/build_glucopyranose.py "$work" --check
python -m pytest tests/test_glucopyranose.py
```

The only CCD edits are atom ordering and rigid placement of ideal coordinates. Solution ratios and the free-water diffusion reference are illustrations. The display cannot identify meal-derived molecules, recover an individual sample or model mutarotation.

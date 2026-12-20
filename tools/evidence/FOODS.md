# 식품의 중량에서 시뮬레이션 입력까지

[식약처 식품영양성분 데이터베이스](https://various.foodsafetykorea.go.kr/nutrient/)에서
2026-12-20에 확인한 식용부 100 g당 수치다. 가공식품 및 음식은 식품의약품안전처,
원재료성 식품은 국립식량과학원이 출처다. 표에는 사실값과 이 프로젝트가 붙인 짧은 이름,
기본 중량만 넣었다. 제품 사진이나 원문 페이지는 배포하지 않는다.
아래 코드로 선택한 식품과 조리법을 확인할 수 있다. 같은 이름의 다른 제품과 지역별 조리법은 값이 다를 수 있다.

| 입력 | 기본량 | 식약처 레코드 |
|---|---:|---|
| 초코파이 정 | 39 g/개 | [P103-103020500-0053](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=P103-103020500-0053&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 쌀밥 | 200 g/공기 | [D301-022000000-0001](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=D301-022000000-0001&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 김밥 | 230 g/줄 | [D101-007000000-0001](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=D101-007000000-0001&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 비빔밥 | 450 g/그릇 | [D101-018000000-0001](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=D101-018000000-0001&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 라면 · 국물 포함 | 550 g/그릇 | [D103-148000000-0001](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=D103-148000000-0001&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 찐 고구마 | 120 g/개 | [R102-006000049-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R102-006000049-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 우유 식빵 | 35 g/장 | [R121-016160500-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R121-016160500-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 바나나 | 100 g/개 | [R108-037000001-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R108-037000001-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 사과 | 180 g/개 | [R108-050000001-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R108-050000001-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 오렌지 | 140 g/개 | [R108-069000001-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R108-069000001-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 삶은 달걀 | 50 g/개 | [R110-003000046-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R110-003000046-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 우유 | 200 g/잔 | [R113-009000000-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R113-009000000-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 오렌지 주스 | 200 g/잔 | [R121-034060000-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R121-034060000-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |
| 콜라 | 250 g/잔 | [R121-045110000-0000](https://various.foodsafetykorea.go.kr/nutrient/general/food/detail.do?searchFoodCd=R121-045110000-0000&searchRegionCd=ZZ&searchMonthCd=AVG) |

## 섭취량과 가정

- [오리온 제품 페이지](https://www.orionworld.com/goods/view/26?page=1&goodsno=5&category=0101)의
  468 g, 12개입 포장을 사용했다. 한 개는 39 g이다. 다른 용량은 개수나 g으로 직접 입력한다.
  원본 표의 100 g당 탄수화물 64.1 g, 당류 35.9 g, 지방 17.95 g, 단백질 5.13 g을 환산하면
  468 g에 300.0 g, 168.0 g, 84.0 g, 24.0 g이다. 열량은 438 kcal/100 g에서
  2,050 kcal로 환산된다. 제조사 표시값은 2,052 kcal다. 라벨의 반올림 단위가 다르므로
  두 수치를 구분한다. 1,170 g 제품에 있는 수분·식이섬유 값은 가져오지 않았다.
- 가정식 김밥 230 g, 비빔밥 450 g, 국물을 포함한 라면 550 g은 해당 자료의 총 내용량을 사용했다.
  그 외 한 개·한 그릇·한 잔의 기본량은 표의 **수정 가능한 가정**이다.
  먹지 않는 부분은 제외한다. 우유·주스·콜라는 부피로 입력하면 1 mL를 1 g으로 근사한다.
  `밥`처럼 음식 종류가 모호한 표현은 기존의 가정인 탄수화물 60 g을 쓴다. `쌀밥`은 표의 외식 항목이다.
- 한 끼에 최대 8개 항목을 합친다. 성분별로 100 g당 값에 중량/100을 곱해 모두 더한 뒤
  0.1 g까지, 열량은 1 kcal, 나트륨은 1 mg까지 반올림한다. 한 항목에서 누락된 성분은
  합산에 기여하지 않으며 누락 표시를 남긴다. 보고된 0과 미기재를 구별한다.
- `초코파이 2개와 바나나 한 개`는 한 식사다. `사과 1개 먹고 30분 뒤 달걀 2개`는 두 식사다.
  섭취 시간이 없으면 식용부 125 g당 5분으로 올림하고 5–60분 안에서 정한다.
  섭취 시간을 직접 지정할 수 있다. `먹고 한 시간 뒤`는 마지막 입 기준,
  `먹기 시작한 지 한 시간 뒤`는 첫 입 기준이다. 시간표는 절대 시각으로 저장한다.
  나중에 식사 시간을 바꿔도 이미 정한 배뇨 시각이 함께 움직이지는 않는다.
- 식품 이름과 식품 코드는 숫자를 구하는 데만 쓴다. GI는 공통 가정 65에서 출발하며 바꿀 수 있다.
  총 탄수화물에서 알려진 식이섬유만 뺀다. 당류는 그 안에 들어 있어 중복 투입하지 않는다.
  당의 종류와 포도당·과당 전환은 구별하지 않는다. 열량·나트륨은 확인용이다.
  혼합식을 순수 포도당 음료로 자동 해석하지 않는다. 식품 수분은 물 1 g을 1 mL로 계산하고
  섭취 곡선에 따라 추가한다. 흡수 시정수는 18분에 식사의 조성 지연 계수를 곱한 가정으로,
  식품 수분 자료로 보정하지 않았다. 별도 물 입력은 같은 양을 반복해 넣지 않도록 한다.
  카페인을 계산하려면 함량을 별도 입력해야 한다.
- `식품으로 입력`에서 제품과 중량을 바꿀 수 있다. 총 탄수화물·당류·지방·단백질·식이섬유·수분을
  직접 변경하면 라벨 연결을 끊고 편집한 숫자로 계산한다. 저장 파일의 식품 ID와 중량이
  저장된 영양성분과 일치해야 불러온다. 자유 입력 문장이나 영수증·사진은 파일에 담지 않는다.

## 해석 범위

위와 장에 남은 양은 **모형에 입력된 이용 가능 탄수화물**이다. 음식 전체의 질량이 아니다.
소변의 당은 포도당으로 표시한다. 혈액으로 들어오는 속도와 재흡수, 요량, 방광에 남아 있던
소변이 모두 영향을 준다. 어느 음식의 설탕이 소변으로 얼마나 나왔는지는 이 모델로 알 수 없다.
특히 12개입 전체를 먹는 조건은 공개 자료로 검토한 범위를 크게 넘는다. 섭취 실험이나
의학적 판단의 근거로 사용하지 않는다. [클램프 비교와 오차](RENAL_GLUCOSE.md)를 참고한다.

## 원본 대조

```sh
python tools/evidence/food_facts.py /tmp/hwm-food --download --check
node tests/world_dynamics.cjs
```

저장한 상세 페이지가 있으면 `--download`를 빼고 대조한다. 위치와 월은 전국 대표(ZZ),
평균(AVG)으로 고정한다. 코드별 영양성분의 단위와 100 g 기준, 명칭과 포장 정보를 검사한다.
출처 수정이 감지되면 제품과 버전을 확인한다. 새 수치에 기존 ID를 재사용하면 이전에 저장한
식사를 재현할 수 없으므로 기존 항목을 유지하고 새 키를 추가한다.

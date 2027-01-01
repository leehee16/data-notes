# 카테고리: 늘리고 갈아 끼우는 규칙

## 값과 이름

| 항목 | 규칙 |
| --- | --- |
| 원본 | `purchase.custom_category`. 한 줄 = 카테고리 하나. hojin-dw 의 `bronze.apps_input_custom_category` 는 복사본 |
| 값 | `my-번호`. 영어·숫자로만 적고, 한 번 쓴 번호는 다시 쓰지 않는다 |
| 이름 | 한국어. 화면에만 보인다. 이름을 바꿔도 값은 그대로다 |
| 갈래 | `parent` 는 비워 두는 것이 기본. 나눌 필요가 생기면 위 카테고리의 값을 적는다 |
| 만드는 사람 | 카테고리는 호진 님이 만든다 |
| 만들기 | 위 갈래 없이는 `purchase.add_category`, 갈래 아래에는 hojin-dw 의 `data-fill` |
| 지우기 | `purchase.remove_category`. 담긴 프로덕트나 아래 카테고리가 있으면 지우지 않는다. 상세정보의 키와 `category_map` 의 짝도 같이 지운다 |

## 갈아 끼우기

1. 새 카테고리를 만든다.
2. 쓰던 값에서 새 값으로 가는 짝을 `purchase.category_map` 에 적는다.
3. 그 값을 가리키는 곳을 모두 옮긴다: `purchase.product_category_pick`, `purchase.category_attributes`, hojin-dw 의 `rules.product_category_word`.
4. 확인한 뒤에 옛 줄을 지운다. 옮기기와 지우기는 따로 올린다.

3번은 지금 마이그레이션 파일로 한다.

## 표준 분류

2027-01-01에 Shopify 표준 분류를 버렸다. 쓰던 482개를 마지막 층 이름 그대로 `my-1001` ~ `my-1482` 로 옮겼다(`20270101080000_category_standard_to_own.sql`). `rules.product_category` 표와 옮기기 전의 상세정보 키 줄은 확인한 뒤에 지운다.

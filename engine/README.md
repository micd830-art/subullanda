# Splendor 기본판 엔진 v1.0.0

2014년 기본판(확장 제외)용 독립 TypeScript 엔진. 브라우저, Node.js, Cloudflare Workers에서 동일한 규칙 모듈을 사용하도록 작성했다. UI와 네트워크/방 관리는 독립 계층이다. AI 전략은 ai.ts에 구현되어 있다.

## 실행

Node.js 20 이상 권장(검증: Node 22.16.0, TypeScript 5.8.3).

```sh
npm install
npm test
npm run build
```

`dist/`에 빌드한 ESM JavaScript와 타입 선언을 함께 제공한다. 런타임 의존성 없음. 이미 빌드된 JS는 설치 없이 Node에서 import할 수 있다.

## API 예시

```ts
import { createGame, applyCommand, viewFor, legalActions } from './dist/index.js';
let state = createGame([
  { id: 'p1', name: '나' },
  { id: 'p2', name: '친구' },
], { firstPlayer: 0 });
const result = applyCommand(state, 'p1', {
  expectedVersion: state.version,
  action: { type: 'takeDifferent', colors: ['white', 'blue', 'green'] },
});
if (result.ok) state = result.state;
else console.log(result.code, result.message);
console.log(viewFor(state, 'p2'));
console.log(legalActions(state)); // 서버 전용 전체 상태 기반
```

`createGame`의 입력 배열은 시계 방향 자리 순서다. 실물 규칙상 가장 어린 플레이어의 인덱스를 `firstPlayer`로 지정한다. 생년월일을 수집하지 않으므로 미지정 시 0번 자리부터 시작한다. 기본 셔플은 Web Crypto를 사용하며, 테스트에는 `random: () => number`를 주입한다. 서버에서 시드를 공개하지 않는다.

## 명령

| type | 필드 | 의미 |
|---|---|---|
| takeDifferent | colors: Color[] | 가능한 서로 다른 색 최대 3종 |
| takeDouble | color: Color | 공급처에 4개 이상인 색 2개 |
| reserveMarket | cardId: string | 공개 카드 예약 |
| reserveDeck | level: 1/2/3 | 비공개 덱 상단 예약 |
| buy | cardId, payment? | 공개 또는 자신의 예약 카드 구매 |
| returnTokens | tokens: Partial<Tokens> | 10개를 넘긴 정확한 초과분 반환 |
| chooseNoble | nobleId: string | 복수 귀족 중 1명 선택 |
| pass | 없음 | 법적 행동이 전혀 없을 때만 허용하는 디지털 예외 |

모든 명령은 `{ expectedVersion, action }` 형태. `payment` 생략 시 일반 보석을 우선 사용하고 부족분을 황금으로 낸다. 직접 지정하면 보유 일반 보석이 있어도 황금으로 대체 가능하다. 생략된 색상은 0으로 처리한다. `paymentOptions(player, cardId)`로 모든 정확한 지불 조합을 구할 수 있다. `legalActions`는 구매당 기본 지불 한 가지를 제공하며, 다른 지불은 `paymentOptions`로 선택한다.

## 상태 전이

`action` → 필요시 `returnTokens` → 필요시 `chooseNoble` → 다음 플레이어 또는 `finished`.

한 차례에 기본 행동은 한 번만 가능하다. 후속 토큰 반환/귀족 선택은 추가 차례가 아니다. 획득 가능한 귀족이 하나이면 자동으로 받는다. 복수일 때만 선택한다. 귀족 확인은 기본 행동 종류와 무관하게 매 차례 말에 수행한다. 점수와 할인은 구매 카드/귀족 ID에서 계산해 중복 캐시를 두지 않는다. 15점 이상은 차례 종료 시 판정하고 선 플레이어 직전 자리까지 진행한다. 최다 점수, 최소 구매 카드 수, 공동 승리 순서로 판정한다.

`applyCommand`는 원본 상태를 수정하지 않으며 성공할 때만 새 상태와 증가한 버전을 반환한다. 실패 시 오류 코드와 한국어 메시지를 반환한다. `assertInvariants`는 토큰 및 카드 보존, 귀족 중복, 예약 제한, 시장 슬롯, 차례 카운트를 검사한다. 신뢰 가능한 저장소 복원 후에도 호출할 수 있다. 저장 상태는 JSON 직렬화 가능하다.

## Cloudflare 연동 (v6.0에서 `server/`로 구현)

- 방 하나를 Durable Object 하나로 관리한다. WebSocket 세션 또는 재접속용 비밀 토큰으로 플레이어 자리를 서버에서 인증한다. 클라이언트가 제공하는 플레이어 ID를 그대로 신뢰하지 않는다.
- 서버에서 전체 `State`를 소유하고 요청을 직렬화한다. 저장소의 상태 버전 확인, `applyCommand`, 저장을 원자적으로 처리한다. 저장 성공 후에만 갱신을 전송한다. 중복 명령은 이전 버전으로 거절한다. 네트워크 재시도 응답 캐시는 추후 서버에서 처리한다.
- 전체 `State`를 클라이언트에 보내지 않는다. 연결별 인증된 ID를 사용하여 `viewFor(state, playerId)`를 호출한다. 이 함수는 덱 순서와 상대의 비공개 예약 카드 ID를 숨긴다. 공개 시장에서 예약한 카드도 예약 후에는 상대에게 앞면 ID를 전송하지 않는다. 예약 출처와 단계만 공개한다. 방 서버의 인증/인가 자체는 아직 구현하지 않았다.
- 재접속 시 최신 `viewFor`를 전송한다. `returnTokens` 및 `chooseNoble` 중에도 저장할 수 있다.

## 데이터와 규칙 출처

- [2014년 기본판 규칙서 텍스트](https://www.rulespal.com/splendor/rulebook)
- [제작사 공식 규칙서 (2024 리뉴얼판, 세부 예외 확인)](https://cdn.svc.asmodee.net/production-spacecowboys/uploads/2025/10/SCSPL01EN_SPLENDOR_RULES_LIGHT.pdf)
- [실물 사진 기반 카드 90장 검증 CSV](https://github.com/anicolao/splendor/blob/main/data/verified_card_properties.csv): 카드 ID, 비용 및 점수 기준. 다른 공개 CSV와 값이 다른 사례가 있어 실물 사진을 검증했다고 명시한 전사본을 우선했다. 본 엔진 제작 과정에서 실물 카드 사진 90장을 독립적으로 다시 판독하지는 않았다.
- [귀족 조건 참고](https://github-wiki-see.page/m/eric0324/slack-gamebuddy/wiki/Splendor-Rules), [2014년 귀족 목록 참고](https://themindcafe.sg/wp-content/uploads/2018/05/Splendor.pdf): 2색 4개씩 5종, 3색 3개씩 5종. 귀족 ID는 엔진 자체 ID이다.

원작 일러스트/로고는 포함하지 않는다. 모든 엔진 로직은 독립 작성했다. 기본판 규칙서에 모든 행동이 불가능한 상황의 절차가 명시되어 있지 않아 강제 패스만 허용했다. 무승부 강제 종료/턴 제한/AI 대체 등의 하우스룰은 추가하지 않았다. 반복적으로 토큰을 가져왔다 돌려주는 플레이는 공식 규칙상 허용하므로 강제 게임 종료하지 않는다.

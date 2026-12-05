# 놓치면 지각

광명 철산역 ↔ (7호선) 가산디지털단지 ↔ (1호선) 성균관대·화서 ↔ (버스) 경기도동물위생시험소 출퇴근용 개인 웹앱.
현재 위치를 기준으로 **지금 몇 분 안에 나가야 탈 수 있는지**, 내가 탈 열차·버스가 **얼마나 다가왔는지**를 실시간으로 보여 줍니다.

## 구성
| 경로 | 내용 |
|---|---|
| `src/Code.gs` | Google Apps Script 서버. 서울 지하철 실시간 위치, 경기 버스 도착·위치 API로 경로 계산 |
| `src/Index.html` | 화면(모바일 우선). 카운트다운, 다가오는 중 띠, 늦게 나가면? 그래프, 설정 |
| `test/` | 실제 API 대신 가짜 응답으로 경로 계산을 확인하는 테스트 (`node --test test/plan.test.js`) |
| `tools/check.sh` | 린트 · 타입 검사 · 테스트 한 번에 |
| `docs/설치방법.md` | Apps Script에 올리고 배포하는 방법 |

## 필요한 키 (저장소에 넣지 않음)
Apps Script 편집기 → 프로젝트 설정 → **스크립트 속성**에 저장합니다.
- `SEOUL_KEY` — 서울 열린데이터광장 실시간 지하철 위치
- `GG_KEY` — 공공데이터포털 경기도 버스 도착·위치·노선 정보

## 테스트
```bash
node --test test/plan.test.js   # Node 20 이상
```

## GitHub Pages로 열기 (위쪽 "Apps Script 사용자가 만들었습니다" 줄 숨기기)
1. 이 저장소의 **Settings → Pages**에서 Branch를 `main` / `/ (root)`로 정하고 저장해요.
2. 1~2분 뒤 나오는 주소(`https://<아이디>.github.io/late-or-not/`)를 휴대폰에서 열어요.
3. 처음 한 번 Apps Script의 **배포 관리 → 웹 앱 주소(…/exec)**를 붙여 넣으면 이 휴대폰에 저장돼요. 주소는 저장소에 적지 않아서 남이 내 API 사용량을 쓸 수 없어요.
4. 주소를 바꾸려면 끝에 `?reset`을 붙여 열어요.

`index.html`(맨 위 폴더)은 앱을 화면 가득 띄우는 껍데기예요. 실제 앱은 `src/`의 Code.gs·Index.html을 Apps Script에 올려 배포해요.

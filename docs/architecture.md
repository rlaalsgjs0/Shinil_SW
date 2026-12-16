# 팀타임 개발 구조

팀타임은 Node.js 24 내장 HTTP 서버와 SQLite를 사용합니다. 브라우저는 빌드 없이 ES 모듈을 로드합니다. 로컬 실행은 `node server.mjs`, 테스트는 `npm test`입니다.

## 코드 위치

| 경로 | 역할 |
| --- | --- |
| [`server.mjs`](../server.mjs), [`server/`](../server/) | 서버 시작과 공통 라우팅, 프로젝트 접근 확인, 기능별 API와 SQLite 도우미 |
| [`server/meetings.mjs`](../server/meetings.mjs), [`public/shared/meeting-recommendation.js`](../public/shared/meeting-recommendation.js) | 회의 API, 참석 가능 여부 계산, 후보 추천 |
| [`server/tasks.mjs`](../server/tasks.mjs), [`server/task-progress.mjs`](../server/task-progress.mjs) | 과제·역할 API, 과제 상태와 진행률 계산 |
| [`server/projects.mjs`](../server/projects.mjs), [`server/member-cleanup.mjs`](../server/member-cleanup.mjs) | 프로젝트 설정과 멤버 관리 API, 탈퇴·제외 기록 정리 |
| [`public/app.js`](../public/app.js) | 브라우저 상태, 데이터 로딩과 자동 갱신, 화면 전환과 공통 팝업 |
| [`public/features/access.js`](../public/features/access.js) | 첫 화면, 프로젝트 생성, 초대 확인·참여, 계정 복구 |
| [`public/features/`](../public/features/) | 개인 시간표, 팀 시간표·회의, 과제 트리·역할 편집·내 할 일의 화면과 동작 |
| [`public/shared/availability.js`](../public/shared/availability.js) | 브라우저와 서버가 함께 쓰는 일정 적용과 가능 시간 판정 |
| [`public/calendar.js`](../public/calendar.js), [`public/style.css`](../public/style.css) | 일정 막대 렌더링과 화면 스타일 |
| [`db.mjs`](../db.mjs), [`db/migrate.mjs`](../db/migrate.mjs), [`db/migrations/`](../db/migrations/) | SQLite 연결, 마이그레이션 실행기, 버전별 스키마 변경 |
| [`scripts/`](../scripts/), [`deploy/`](../deploy/) | 백업·복원 명령과 서버의 백업 타이머 |
| [`Dockerfile`](../Dockerfile), [`compose.yaml`](../compose.yaml), [`Caddyfile`](../Caddyfile) | 운영용 컨테이너 빌드, 앱과 Caddy 실행, HTTPS 프록시 설정 |
| [`test/`](../test/), [`.github/workflows/test.yml`](../.github/workflows/test.yml) | 순수 규칙·HTTP·DB 테스트와 GitHub Actions 실행 설정 |

## 요청과 데이터의 흐름

1. 브라우저는 같은 주소의 `/api/`로 요청하고 세션 쿠키를 보냅니다.
2. `server.mjs`는 프로젝트 API에 들어가기 전에 현재 세션과 프로젝트 소속을 확인합니다. 방장 권한과 개별 일정 소유권은 해당 기능 모듈에서 확인합니다.
3. 일정 변경과 회의 확정은 서버에서 검증합니다. 생성 시 재시도 기록을 쓰는 API는 해당 변경과 재시도 기록을 한 트랜잭션에서 저장합니다. 회의 확정에서는 추천 이후 일정이 바뀌었을 수 있으므로 참석 가능 여부를 다시 계산합니다.
4. 정적 파일은 `server.mjs`의 허용 목록으로 제공합니다. 브라우저 모듈을 새로 만들면 허용 목록, 서버나 DB 모듈을 추가하면 `.dockerignore`의 빌드 포함 범위를 확인합니다.

일정 API의 `start_date`와 `end_date`는 화면에 표시할 기간입니다. 기간을 생략하면 기존처럼 전체 일정을 반환합니다. 내 시간표는 `include_own=1`로 편집과 일괄 삭제에 필요한 본인 일정을 모두 받습니다. 추천 결과의 변경 여부는 달력에 표시하는 주와 별도로 추천 검색 기간을 기준으로 판정합니다. 15초 자동 갱신은 세션과 프로젝트를 확인하고 현재 화면에 필요한 데이터만 요청합니다. 다른 화면을 열면 그 화면의 데이터를 다시 읽습니다. 주 메뉴는 대시보드, 내 일정, 팀 일정, 설정이며 팀 일정 안에서 시간표·회의, 과제·역할, 진행 현황을 전환합니다. 이전 과제·진행 현황 해시 링크도 동일한 보기를 복원합니다. 브라우저 주소의 해시는 최근 화면 또는 특정 회의를 가리키며, 회의는 현재 세션의 프로젝트에서만 찾습니다.

## 인증·재시도·동시 수정

- [인증 모듈](../server/auth.mjs)은 초대·복구 코드의 해시를 저장하고, 접속 IP를 기준으로 초대 확인·참여·복구를 제한합니다. 세션 쿠키는 `HttpOnly`, `SameSite=Lax`이고 HTTPS 운영에서는 `Secure`를 사용합니다. Compose에서 신뢰할 프록시 주소는 [운영 문서](operations.md)에 정리돼 있습니다.
- 프로젝트·과제·회의 생성은 요청 ID와 변경을 같은 트랜잭션에서 기록합니다. 프로젝트 생성은 유효한 세션과 코드에 한해 10분 안에 기존 응답을 재구성합니다. 참여·복구도 10분 재시도를 지원하며, HTTP 브라우저에서는 해당 페이지 메모리에 접속 요청 ID를 유지합니다.
- 버전 검사를 적용하는 편집에서 오래된 버전을 보내면 API가 HTTP `409`를 반환합니다. 일정 일괄 삭제는 소유권과 버전을 모두 검사한 뒤 같은 트랜잭션에서 처리합니다.
- [알림 모듈](../server/activity.mjs)은 저장된 알림을 조회합니다. [서버 시작 코드](../server.mjs)가 마감 알림 생성 작업을 시작하고 이후 1분마다 실행합니다.

## 시간표 규칙을 수정할 때

날짜 예외는 해당 날짜에 시작하는 반복 일정에 적용합니다. 자정을 넘는 일정은 시작한 날의 규칙을 따릅니다. 확정 회의와 불가능 시간, 기피 시간, 입력하지 않은 시간은 공통 슬롯 판정에서 처리합니다. 빨간색 막대의 제목이나 겹친 막대의 너비처럼 표현에 관한 동작은 캘린더에서 처리합니다.

30분 슬롯 판정은 공통 모듈에, 여러 슬롯에서 같은 참석자가 끝까지 가능한지 판단하는 일은 [회의 추천 모듈](../public/shared/meeting-recommendation.js)에 둡니다. 후보끼리 겹치는 30분 슬롯은 추천 요청 안에서 날짜와 참석자별로 한 번 계산합니다. 날짜를 바꾸는 변경은 자정 경계, 날짜 예외, 일부만 입력한 슬롯, 확정 회의와의 충돌을 테스트합니다.

## DB 스키마와 테스트

`db/migrations/`의 파일은 버전 순서대로 적용됩니다. 스키마를 변경할 때 다음 번호의 파일을 추가하고 `db/migrate.mjs`에 등록합니다. 각 파일은 주어진 DB에서 변경만 적용하고, 트랜잭션과 `PRAGMA user_version` 갱신은 실행기가 담당합니다. 이미 배포한 마이그레이션의 내용을 바꾸면 기존 DB에는 다시 적용되지 않습니다.

`test/support/http.mjs`는 테스트마다 루프백 주소의 임시 포트를 사용합니다. 참여·회의·권한 같은 동작은 HTTP 요청으로 확인하고, 스키마를 고칠 때는 이전 버전 DB를 열어 데이터와 외래 키가 유지되는지 확인합니다. GitHub Actions는 Node.js 24로 같은 테스트를 실행합니다. 별도 작업에서는 Docker 이미지를 빌드하고 임시 DB로 실행해 상태 확인, 첫 화면, 스타일과 브라우저 모듈 응답을 검사합니다. 실패하면 작업 로그에서 컨테이너 로그를 확인할 수 있습니다.


## 브라우저 테스트

PR의 Chromium 테스트는 모바일 390px과 PC 1440px에서 데모, 베타 팀 생성, 탭 복원, 회의 링크 권한, 팀 전환, 계정 복구를 확인합니다. 테스트가 임시 메모리 DB로 서버를 시작합니다. Node.js 24와 Python 3.12 환경에서 저장소 루트 기준으로 실행합니다.

```sh
python -m pip install -r test/browser/requirements.txt
python -m playwright install chromium
python test/browser/teamtime.py
```

설치된 Chromium을 사용하려면 실행 시 `CHROMIUM_PATH`에 실행 파일 경로를 지정합니다.

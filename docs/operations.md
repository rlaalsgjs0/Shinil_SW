# 배포와 운영

## 환경변수

### Node.js 앱

| 환경변수 | 기본값 | 용도 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 포트 |
| `DB_PATH` | `./data/teamtime.sqlite` | SQLite DB 파일 경로. 첫 실행 시 테이블을 생성합니다. |
| `COOKIE_SECURE` | `0` | HTTPS 배포에서는 `1`로 설정해 세션 쿠키에 `Secure` 속성을 붙입니다. |
| `TRUSTED_PROXY_IP` | 미설정 | 접속 IP 헤더를 신뢰할 프록시 주소. Compose가 Caddy 주소로 설정합니다. |

로컬 개발 DB는 기본적으로 `data/`에 저장되며 Git에서 제외됩니다. 새 DB로 실행하려면 별도 `DB_PATH`를 지정하세요. 기존 DB를 교체하기 전에는 백업을 만드세요.

직접 Node.js로 실행할 때 팀 생성은 기본적으로 열려 있습니다. `TEAMTIME_REQUIRE_BETA_CODE=1`을 지정하거나 `TEAMTIME_BETA_CODE`를 설정하면 서버가 팀 생성 코드를 확인합니다. 코드를 요구하면서 값이 비어 있으면 생성 요청을 거절합니다.

### Docker Compose

| 환경변수 | 기본값 | 용도 |
| --- | --- | --- |
| `TEAMTIME_DOMAIN` | 필수 | Caddy가 HTTPS를 제공할 도메인 |
| `TEAMTIME_DB_FILE` | `teamtime.sqlite` | `/data` 볼륨에서 앱이 열 DB 파일 이름 |
| `TEAMTIME_PROXY_SUBNET` | `172.29.48.0/24` | Compose 네트워크 서브넷 |
| `TEAMTIME_DYNAMIC_RANGE` | `172.29.48.128/25` | 컨테이너 주소 자동 할당 범위 |
| `TEAMTIME_PROXY_IP` | `172.29.48.2` | Caddy 고정 주소. 같은 서브넷의 자동 할당 범위 밖에 둡니다. |

### 자동 백업

| 환경변수 | 기본값 | 용도 |
| --- | --- | --- |
| `TEAMTIME_BACKUP_DIR` | 필수 | 앱 서버 밖의 쓰기 가능한 백업 마운트 경로 |
| `TEAMTIME_BACKUP_ALERT_COMMAND` | 미설정 | 실패 알림을 받을 실행 파일의 절대 경로 |

백업 서비스에는 실행 중인 앱과 같은 Compose 환경을 적용합니다. 원격 마운트와 systemd 설정은 아래 ‘매일 자동 백업’을 참고하세요.

## 단일 서버에서 HTTPS로 운영

Docker Compose 구성이 Node.js 24 앱과 Caddy 역방향 프록시를 실행합니다. 앱은 내부 네트워크에서 요청을 받고 Caddy가 80·443 포트와 TLS를 처리합니다. SQLite는 `teamtime-db` 볼륨에 저장되고 세션 쿠키는 `Secure`로 발급됩니다. 앱은 지정된 Caddy 주소에서 들어온 접속 IP 헤더만 신뢰합니다. 기본 Docker 서브넷이 기존 네트워크와 겹치면 `TEAMTIME_PROXY_SUBNET`, 자동 할당 범위인 `TEAMTIME_DYNAMIC_RANGE`, 범위 밖의 `TEAMTIME_PROXY_IP`를 같은 서브넷 안에서 설정하세요.

서버를 가리키는 도메인을 준비하고 외부에서 80·443 포트에 접속할 수 있게 한 뒤 실행하세요. Caddy는 해당 도메인의 인증서를 자동으로 발급·갱신합니다.

```sh
export TEAMTIME_DOMAIN=teamtime.example.com
docker compose up -d --build
```

`docker compose down -v`는 SQLite와 인증서 볼륨을 삭제합니다.

앱의 `GET /healthz`는 DB 읽기가 가능할 때 200, 실패하면 503을 반환합니다. Compose는 앱 상태를 확인한 후 Caddy를 시작합니다. 배포 뒤에는 도메인의 `https://<도메인>/healthz`도 외부에서 확인합니다.

## 공개 데모와 베타 팀

Compose는 운영 프로젝트 생성에 팀 생성 코드를 요구합니다. 승인된 방장에게만 운영용 `TEAMTIME_BETA_CODE`를 전달하고, 스테이징에는 별도 코드를 설정하세요. 무작위 코드가 필요하면 로컬에서 `openssl rand -hex 24`로 생성해 배포 시스템의 비밀 설정에 저장합니다. 운영 코드가 비어 있으면 새 팀 생성이 닫히고, 기존 팀의 참여와 복구, 공개 데모는 계속 사용할 수 있습니다.

`/demo`는 가상 팀 데이터와 공통 추천 로직을 브라우저에서 실행합니다. 운영 계정이나 SQLite 데이터를 만들지 않습니다.

## 업데이트와 롤백

1. 업데이트 전에 현재 앱 버전과 `TEAMTIME_DB_FILE`을 기록하고, ‘백업과 복원’ 절차로 현재 DB의 스냅샷을 앱 서버 밖에 보관합니다.
2. 같은 Compose 프로젝트 이름을 사용해 새 버전에서 `docker compose up -d --build`를 실행합니다. 앱 시작 시 필요한 DB 마이그레이션이 적용됩니다.
3. 아래 ‘배포 후 검사’의 외부 읽기 검사를 실행한 뒤 기존 프로젝트를 열어 시간표와 회의가 표시되는지 확인합니다. 쓰기 경로는 별도 임시 DB를 사용하는 스테이징에서 확인합니다.
4. 이전 앱 버전으로 돌아가야 하면 그 버전의 코드 또는 이미지를 사용합니다. **업데이트 전 백업**을 이전 버전의 복원 명령으로 별도 DB 파일에 복원한 후 `TEAMTIME_DB_FILE`을 해당 파일로 지정하고 앱을 다시 시작합니다. 이전 앱이 지원하는 스키마 버전의 DB가 필요합니다. 업데이트 이후의 변경을 조사할 수 있도록 전환 전 DB 파일도 보관합니다.

## 배포 후 검사와 외부 상태 확인

운영 주소는 Node.js 24 환경에서 다음처럼 검사할 수 있습니다. TLS 연결, `/healthz`의 DB 읽기 응답, 팀타임 첫 화면을 확인합니다. 실패하면 5초 간격으로 총 세 번까지 시도합니다.

```sh
node scripts/check-deployment.mjs https://teamtime.example.com
```

스테이징은 별도의 임시 DB로 시작한 뒤 쓰기 검사를 실행합니다. 테스트 프로젝트를 만들고 조원으로 참여해, 그 조원의 일정 저장·재조회부터 두 사람의 가능 시간 제출, 회의 추천·확정, 캘린더 파일 다운로드까지 확인합니다. 코드가 필요한 스테이징은 실행 환경의 `TEAMTIME_STAGING_BETA_CODE`에 스테이징 코드를 지정합니다. 프로젝트와 일정이 해당 DB에 남으므로 검사 종료 후 스테이징 DB와 함께 정리하세요.

```sh
node scripts/check-deployment.mjs https://staging.teamtime.example.com --write-test
```

GitHub 저장소의 **Settings → Secrets and variables → Actions**에서 다음 값을 관리합니다.

| 종류 | 이름 | 용도 |
| --- | --- | --- |
| 변수 | `TEAMTIME_PUBLIC_URL` | 외부에서 접속할 운영 HTTPS 주소. 설정하면 예약 읽기 검사가 활성화됩니다. |
| 변수 | `TEAMTIME_STAGING_URL` | 임시 DB를 사용하는 스테이징 HTTPS 주소. 수동 쓰기 검사에만 사용합니다. |
| 시크릿 | `TEAMTIME_STAGING_BETA_CODE` | 팀 생성이 제한된 스테이징의 검사 전용 생성 코드 |
| 시크릿 | `TEAMTIME_ALERT_WEBHOOK` | 선택 사항. HTTPS 웹훅에 `{"text":"…"}` 형식의 메시지와 실패한 Actions 실행 링크를 보냅니다. |

**Deployment checks** 워크플로는 약 10분마다 외부 읽기 검사를 실행합니다. 예약 실행은 GitHub 처리 상황에 따라 지연될 수 있습니다. 세 번 모두 실패하면 작업이 실패하고, 웹훅을 설정한 경우 운영 채널에도 알림이 전송됩니다. **Run workflow**에서 기본 읽기 검사를 즉시 실행할 수 있습니다. `write_test`를 선택하면 스테이징 주소로 쓰기 검사를 실행합니다.

### 검사 실패 시

1. Actions 로그에서 실패한 단계와 HTTP 상태를 확인합니다. 연결·TLS 단계에서 실패하면 도메인 연결과 Caddy 로그를 확인합니다. 앱이 `503`을 반환하거나 쓰기 검사에서 실패하면 `docker compose logs --tail=100 app caddy`로 앱 로그와 DB 오류를 확인합니다.
2. 스키마 변경 후 롤백이 필요하면 ‘업데이트와 롤백’ 절차에 따라 이전 앱 버전과 **업데이트 전 스냅샷으로 만든 별도 DB 파일**을 함께 사용합니다. 전환 전 DB는 보존합니다.
3. 복구 후 외부 읽기 검사와 스테이징 쓰기 검사를 다시 실행하고 정상 화면을 확인합니다.

## 운영 작업

### 마감 알림

서버가 시작할 때와 이후 1분마다 미완료 역할의 마감일을 확인합니다. 프로젝트 시간대로 오늘부터 3일 이내에 마감되는 역할은 담당자에게 알립니다. 같은 담당자·역할·마감일의 알림은 재시작 후에도 한 번만 생성됩니다. 작업이 실패하면 서버 로그에 남기고 다음 실행 때 다시 확인합니다.

### 백업과 복원

백업 명령은 실행 중인 SQLite의 커밋된 데이터와 WAL에 남아 있는 변경을 일관된 사본으로 저장합니다. 파일 이름은 백업할 때마다 새 이름으로 지정합니다. 백업에는 팀 데이터와 인증 정보가 들어 있으므로 접근이 제한된 별도 저장소에 보관하고, 서비스 데이터 삭제 정책에 맞춰 백업 보관 기간도 관리하세요.

```sh
docker compose exec app node scripts/database.mjs backup /data/teamtime.sqlite /data/backup-2026-12-15.sqlite
docker compose cp app:/data/backup-2026-12-15.sqlite ./backup-2026-12-15.sqlite
```

복원 명령은 무결성과 외래 키를 검사하고, 필요한 마이그레이션을 적용한 새 파일을 만듭니다. 별도 환경에서 복원 파일로 접속해 프로젝트·일정·회의를 확인한 뒤 운영 파일을 전환합니다. 아래 예시에서 기존 운영 DB는 롤백용으로 볼륨에 남습니다.

```sh
# 백업을 서버 밖에서 가져온 경우에만 실행합니다.
# docker compose exec -T app sh -c 'umask 077; set -C; cat > /data/backup-2026-12-15.sqlite' < ./backup-2026-12-15.sqlite
docker compose exec app node scripts/database.mjs restore /data/backup-2026-12-15.sqlite /data/restored-2026-12-15.sqlite
export TEAMTIME_DB_FILE=restored-2026-12-15.sqlite
docker compose up -d app
```

전환 뒤에도 `TEAMTIME_DB_FILE` 값이 유지되도록 배포 환경에 저장합니다. 이후 백업 명령의 원본 경로에도 현재 파일 이름을 사용하세요. Docker 없이 실행하는 경우에도 같은 스크립트를 사용하며, 복원 파일을 가리키도록 `DB_PATH`를 설정해 서버를 시작합니다.

### 매일 자동 백업

배포 서버에서 `deploy/teamtime-backup.service`와 `deploy/teamtime-backup.timer`를 설치하면 매일 03:00 UTC에 실행됩니다. 저장소 경로가 `/opt/teamtime`과 다르면 서비스 파일의 작업 디렉터리와 스크립트 경로를 맞춥니다. `/etc/teamtime/backup.env`에는 실제 운영 서비스와 같은 Compose 환경, 쓰기 가능한 원격 마운트를 지정합니다.

```dotenv
TEAMTIME_DOMAIN=teamtime.example.com
TEAMTIME_BACKUP_DIR=/mnt/teamtime-offsite
```

기존 컨테이너의 DB 경로를 읽어 검증한 스냅샷을 생성하고, 전체 전송에 성공한 뒤에만 백업 파일을 표시합니다. 원격 저장소 마운트를 쓰는 경우 서비스 유닛에 `RequiresMountsFor=/mnt/teamtime-offsite`를 설정하면 마운트보다 백업이 먼저 실행되는 것을 막을 수 있습니다. 실패 시 유닛이 실패 상태로 표시되고 저널에 기록됩니다. 실제 알림 시스템을 쓰려면 환경 파일에 `TEAMTIME_BACKUP_ALERT_COMMAND`로 실행 파일의 절대 경로를 지정하세요. 훅에는 실패 안내 메시지 한 개만 전달됩니다.

```sh
sudo install -m 644 deploy/teamtime-backup.service deploy/teamtime-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start teamtime-backup.service
sudo systemctl enable --now teamtime-backup.timer
```

### 백업 최신성 확인과 복원 훈련

`node scripts/check-backup.mjs`는 백업 디렉터리에서 완료된 파일 이름과 시각을 검사합니다. `TEAMTIME_BACKUP_MAX_AGE_HOURS` 기본값은 26이며, 파일 누락이나 초과 시 실패로 종료하고 설정된 알림 훅을 호출합니다. `deploy/teamtime-backup-check.service`와 `deploy/teamtime-backup-check.timer`를 백업 서비스와 같은 환경 파일로 설치할 수 있습니다. 이 검사는 백업 시각을 확인하며, 데이터 읽기와 복구 검증은 별도 복원 훈련에서 합니다.

1. 운영에 연결하기 전에 백업 저장소의 보관 기간을 정하고 액세스를 제한합니다. 운영자와 삭제 정책을 확인한 뒤 저장소의 수명 주기 정책으로 만료를 설정합니다.
2. 운영과 다른 경로에 복원합니다. 스냅샷 이후 삭제된 멤버가 있다면 운영자가 확인한 목록을 제한된 임시 파일로 준비합니다. 형식은 `[{"project_id":"프로젝트 ID","member_ids":["멤버 ID"]}]`입니다. 이전 스냅샷에서 예전 세션이 되살아나는 것을 막기 위해 `--revoke-sessions`를 함께 사용합니다.
3. 별도 서버에서 복원 파일을 연결해 프로젝트·시간표·회의와 삭제된 멤버를 확인합니다. 스냅샷의 방장과 삭제 목록이 충돌하면 복원 파일을 게시하기 전에 이전 권한 기록을 검토합니다. 검증한 파일로 전환한 뒤 접근이 제한된 임시 목록을 정리합니다.

```sh
node scripts/check-backup.mjs
node scripts/database.mjs restore ./backup.sqlite ./isolated-restored.sqlite --erasures ./verified-erasures.json --revoke-sessions
```

### 실기기 출시 점검

iPhone Safari와 Android Chrome에서 팀 초대 링크를 채팅 앱에서 열고, 조원 참여 → 가능 시간 제출 → 별도 방장 기기에서 회의 확정 → 공유 복사·캘린더 다운로드 순서로 확인합니다. 운영팀은 대상 기기·브라우저 버전과 결과를 기록합니다. 스테이징 CLI 검사는 이 흐름의 HTTP 동작을 확인하며, 채팅 앱에서 브라우저로 전환하거나 캘린더 앱에서 파일을 가져오는 조작은 실기기에서 확인합니다.

## DB와 데이터 보관 범위

- SQLite 스키마 버전은 `PRAGMA user_version`에 기록됩니다. 버전 정보가 없는 기존 DB는 서버 시작 시 과제·회의 작성자 연결을 삭제 가능한 구조로 전환하고, 무결한 참조를 확인합니다. 버전 2에서는 초대·복구 해시 인덱스와 프로젝트 생성 요청 기록을, 버전 3에서는 참여·복구 응답 재시도 기록을, 버전 4에서는 프로젝트의 가능 시간 요청 기간을 추가합니다. 버전 5는 일정의 날짜·요일과 시작·종료 시간에 제약을 추가합니다. 기존 일정이 규칙에 어긋나면 서버 시작이 중단되고 로그에 해당 일정 ID와 위반 규칙이 표시됩니다. 마이그레이션은 롤백되므로 백업을 보관하고 원인을 확인한 뒤 다시 실행하세요. 버전 6은 프로젝트별 일정, 제출 기간, 회의 조회에 사용하는 인덱스를 추가합니다. 버전 7~13은 차례로 과제 선행 관계, 회의록·후속 과제, 프로젝트 상태·마일스톤, 과제 체크리스트, 알림 유형별 설정, 프로젝트 진행률 기록, 회의 협업 데이터를 추가합니다. 앱보다 높은 버전의 DB로는 시작하지 않습니다.
- 멤버 영구 삭제는 앱이 관리하는 개인정보와 연결 기록에 적용됩니다. 다른 사람이 공동 문서 본문에 직접 적은 이름, 외부에 보관한 DB 백업이나 이미 열린 브라우저의 사본까지 삭제하지는 않습니다. SQLite `secure_delete`를 사용하지만 저장장치·WAL·백업의 포렌식 삭제를 보장하지 않습니다.

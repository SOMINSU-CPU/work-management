# PMTool — Claude 작업 규칙

## 🚨 절대 규칙 (MUST)

### R0. 배포는 명시적 지시가 있을 때만
- **자동 배포 절대 금지.** 사용자가 "배포해줘", "서비스에 배포", "운영 반영" 같이 **명확히** 지시할 때만 `deploy_update.py` 실행.
- 그 외 모든 경우: 로컬 빌드/재시작/검증까지만 수행 후 결과 보고하고 정지.
- **"배포할까요?" 같은 확인 질문도 하지 않는다.** 사용자가 필요 시 직접 배포를 요청함. 매 기능 후 배포 여부를 묻지 말 것.
- **개발은 기본적으로 로컬(`localhost:8765`)에서만** 진행. 사용자가 "운영서버에서 직접 작업" 이라고 명시하지 않는 한 운영 서버(172.16.4.197)에 절대 변경을 가하지 않음.
- 파일 전송/원격 systemctl 등 운영 영향 명령은 "배포" 지시 없이 실행하지 않음.

### R1. 운영 데이터 보존 원칙
- **서비스 배포 시 이전 DB 데이터는 반드시 보존되어야 함.**
- 사용자가 **명시적으로** "데이터 삭제", "DB 초기화", "clean install" 등을 요청한 경우 **만** 예외.
- 의심스러울 땐 **반드시 사용자에게 재확인**한다. "데이터 유지인가요, 초기화인가요?"
- **금지 작업 (사용자 명시 허가 없이 절대 실행 금지)**
  - `DROP TABLE`, `TRUNCATE TABLE`
  - `docker volume rm`, `docker run -v ...:/var/lib/mysql` 로 볼륨 초기화
  - `init.sql`로 DB 재생성 (신규 설치가 아닌 이상)
  - `DELETE FROM <table>` (WHERE 없는 전체 삭제)

### R2. 배포 전 백업 의무
- **운영 배포 직전에 항상 DB 백업 + JAR 백업 수행.**
- 백업은 **자동**이어야 하며 배포 스크립트가 실행하는 것이 원칙.
- 백업 위치: `~/pmtool/backups/` (타임스탬프 포함), **직전 1셋만 보관** (디스크 공간 절약).
- 백업 파일:
  - `db-YYYYMMDD-HHMMSS.sql.gz` — mariadb-dump 전체
  - `jar-YYYYMMDD-HHMMSS.jar` — 이전 JAR
- 문제가 예상되거나 위험이 있는 변경(스키마 변경 포함)이면 **추가 수동 백업** 후 배포.
- 롤백 절차 요약을 **배포 완료 메시지에 포함**해 사용자에게 안내한다.

### R3. 스키마 변경 배포 시 추가 규칙
- **신규 테이블/컬럼/인덱스 추가 시, 데이터 보존 방식으로** 운영 DB에 적용.
  - `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` 등 idempotent SQL 사용.
  - 운영 DB를 재생성하지 않는다.
- 스키마 마이그레이션 파일은 `spring-boot/src/main/resources/db/migration/V*.sql` 에 작성.
- 배포 스크립트가 **JAR 교체 전에 스키마 마이그레이션 SQL을 적용**해야 함.
- 마이그레이션 실패 시 배포 중단 + 롤백.

### R5. 성능 개선 이력 검토 필수 (과거 오류 재발 방지)
성능 최적화 작업을 시작할 때는 **반드시 아래 "⚠️ 금지 영역"을 먼저 확인**한다.
절대 같은 실수를 반복하지 않는다.

#### ⚠️ 금지 영역 (과거 최적화에서 버그 유발)

| # | 영역 | 과거 시도 | 발생 오류 | 최종 조치 |
|---|---|---|---|---|
| 1 | `TasksPage.shiftTaskDates` 리프 patch | `Promise.all` 병렬화 | 백엔드 `recalculateParentDates` race — 부모 MIN/MAX가 구값으로 덮어쓰기 | **직렬 for..await 유지** |
| 2 | 간트 드래그 `onMove`/`onUp` 리프 patch | `Promise.all` 병렬화 | 동일 race | **직렬 유지** |
| 3 | `visibleWorkerIds` / `editableWorkerIds` | 로직 분리 (조회·편집 다르게) | 편집 권한 있어도 목록 안 보이는 불일치 | **동일 로직 유지** |
| 4 | `effectiveRole` 판정 | `role` 값 먼저 체크 | `authRole='admin'` + `role='그룹장'` 계정이 관리자로 인식되지 않음 | **`authRole==='admin'` 최우선** |
| 5 | `parentCandidates` 범위 축소 | root만 반환 | 수정 모달에서 현재 parent 안 보임 | **root + 현재 parent 포함** |
| 6 | 작업 생성 후 `setAssignments(self)` | 무조건 본인을 기본 담당자로 | 사용자가 명시 선택한 담당자가 본인으로 덮어써짐 | **assignments 있으면 유지** |
| 7 | "같은 그룹" 정의 | 내 조직 + 하위 | 팀(leaf) 소속이면 같은 팀만 보임 | **그룹 레벨 조상 → 그 하위 전체** |

#### 🛡️ 안전한 최적화 영역
- React 렌더 메모 (`useMemo` / `useCallback` 누락 보강)
- 인라인 style 객체 → CSS 클래스
- 루프 단축 (`.find()` → `Map.get()`, 다회 순회 → 단일 for)
- CSS 리페인트 (유니버설 셀렉터 제거, `transition: all` 명시화)
- 불필요한 state 제거, 조건부 `Set` 호출
- DB 건드리지 않는 순수 렌더/계산 레이어

#### 성능 개선 시 체크리스트
- [ ] 이번 변경이 **금지 영역 7가지** 중 하나를 건드리는가? 그렇다면 중단
- [ ] DB에 영향 주는 API 호출의 **병렬화/순서 변경** 없음?
- [ ] 권한 로직(`visibleWorkerIds`/`editableWorkerIds`/`effectiveRole`) 건드리지 않음?
- [ ] 기능 동일 동작 유지 (비회귀)?
- [ ] CHANGELOG에 "기능 변경 없음" 명시

---


## 📚 프로젝트 문서

| 문서 | 용도 |
|---|---|
| `CHANGELOG.md` | 버전별 변경 이력 |
| `RELEASE_NOTES.md` | 배포본 vs 현버전 diff 정리 |
| **`DB_SCHEMA.md`** | **DB 스키마 문서** (테이블/뷰/인덱스/관계) |

## 🔧 버전/배포 규칙

### R4. 모든 코드 변경 시 버전업 의무
- **프론트/백엔드 어느 쪽이든 코드 수정이 발생하면 반드시 버전업** (로컬 실행만 해도 빌드 = 버전업)
- 여러 사용자 요청을 연달아 처리할 때도 **각 변경 단위로 build 번호 증가** (로컬 재시작 직전에 반드시 업데이트)
- CSS 조정, 텍스트 변경, 색상 변경 등 **작은 변경도 예외 없음**
- 문서만 변경(CHANGELOG, CLAUDE, DB_SCHEMA 등)은 예외 가능
- 변경 항목은 모두 `CHANGELOG.md` 맨 위에 신규 섹션으로 기록
- 운영 배포 시 `RELEASE_NOTES.md`에 "배포 전 버전 → 현재 버전" 목록 업데이트

### 버전 포맷
- 버전: `v{major}.{minor}.{patch}_{build}` — 수정 시마다 `build` 자동 증가
- 동기화 대상:
  - `frontend/src/components/Layout.tsx` 푸터 문자열 (`ver X.Y.Z_N · YYYY-MM-DD`)
  - `CHANGELOG.md` 맨 위에 해당 버전 섹션 추가
- 배포: `python deploy_update.py` (JAR 교체만) / 최초: `deploy_remote.py`

## 🗄️ DB 스키마 변경 시 필수 작업

**아래 작업 중 어느 하나를 하면 `DB_SCHEMA.md`도 반드시 업데이트할 것:**

1. 새 테이블/뷰 생성 (`CREATE TABLE`, `CREATE VIEW`)
2. 컬럼 추가/삭제/변경 (`ALTER TABLE ... ADD/DROP/MODIFY COLUMN`)
3. 인덱스 추가/삭제 (`CREATE INDEX`, `DROP INDEX`, `ADD KEY`)
4. 외래키 추가/삭제/변경 (`ADD/DROP FOREIGN KEY`)
5. Flyway 마이그레이션 `V*.sql` 새 파일 추가
6. 테이블 제약 조건 변경 (`UNIQUE`, `CHECK`)

### 업데이트 체크리스트

- [ ] `DB_SCHEMA.md`의 해당 테이블 섹션 컬럼 표 수정
- [ ] "인덱스" 줄 최신화
- [ ] 관계 요약 테이블(맨 아래) 수정 (FK 변경 시)
- [ ] 페이지 상단 "마지막 업데이트" 날짜 갱신
- [ ] 하단 "변경 이력" 표에 버전/변경 내용 추가
- [ ] `CHANGELOG.md`에 "DB 스키마 변경" 항목 명시

### 스키마 변경 확인 방법

```bash
# 전체 테이블 구조 dump
docker exec pm-mariadb mariadb -uroot -p<DB_PASSWORD> pm_tool -e "SHOW CREATE TABLE <테이블>\G"

# 모든 테이블 목록
docker exec pm-mariadb mariadb -uroot -p<DB_PASSWORD> pm_tool -e "SHOW TABLES;"

# 컬럼 정보
docker exec pm-mariadb mariadb -uroot -p<DB_PASSWORD> pm_tool -e "SHOW COLUMNS FROM <테이블>;"
```

## 🚀 빌드/배포 워크플로

```bash
# 1. 프론트 빌드
cd /c/dev/pmtool/frontend && npx vite build

# 2. Spring Boot JAR 빌드
cd /c/dev/pmtool/spring-boot && ./gradlew bootJar -x test -PskipFrontend

# 3. 로컬 재시작 (kill → start)
PID=$(netstat -ano | grep "LISTENING" | grep ":8765" | head -1 | awk '{print $NF}')
taskkill.exe //PID $PID //F
PM_DB_PASS=<DB_PASSWORD> java -jar build/libs/pm-tool.jar --spring.profiles.active=dev

# 4. 운영 배포 — 스키마 변경 없는 경우
python /c/dev/pmtool/deploy_update.py

# 4-a. 스키마 변경이 있는 경우 (idempotent SQL 동반)
#      migrations/ensure_schema.sql 을 업데이트한 후:
python /c/dev/pmtool/deploy_update.py --migrate /c/dev/pmtool/migrations/ensure_schema.sql
```

### 배포 스크립트가 자동으로 하는 일 (R1/R2/R3 준수)

1. DB 전체 dump → `~/pmtool/backups/db-YYYYMMDD-HHMMSS.sql.gz` (gzip)
2. 현재 JAR 백업 → `~/pmtool/backups/jar-YYYYMMDD-HHMMSS.jar`
3. 직전 1셋만 유지 (자동 정리, 디스크 공간 절약)
4. `--migrate` 로 지정된 idempotent SQL 적용 (JAR 교체 **전**)
5. JAR 교체 + systemd restart + 헬스체크
6. 실패 시 롤백 명령 출력
7. 성공 후 tasks/workers 행 수 표시 (데이터 보존 확인)

### 롤백 방법

```bash
# JAR 롤백
ssh intellivix@172.16.4.197
cp ~/pmtool/backups/jar-YYYYMMDD-HHMMSS.jar ~/pmtool/pm-tool.jar
sudo systemctl restart pmtool

# DB 롤백 (꼭 필요한 경우만 — 배포 후 사용자 편집 내역도 함께 되돌아감)
zcat ~/pmtool/backups/db-YYYYMMDD-HHMMSS.sql.gz | \
  docker exec -i pmtool-db mariadb -uroot -p<DB_PASSWORD> pm_tool
```

## 🌐 환경

| 환경 | 주소 | DB |
|---|---|---|
| 로컬 개발 | `http://localhost:8765` | `pm-mariadb` Docker:33306 (<DB_PASSWORD>) |
| 운영 | `http://172.16.4.197:8765` | `pmtool-db` Docker:33306 (<DB_PASSWORD>) |

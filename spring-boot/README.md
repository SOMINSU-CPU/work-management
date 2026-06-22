# PM Tool — Spring Boot 4.0 / JDK 21 / Gradle 9.4.1

기존 Flask + JavaScript 단일 HTML 프로젝트를 **Spring Boot 4.0.x** 기반으로 재구현한 버전입니다. JPA + Flyway + HikariCP + MariaDB 조합으로 운영 배포를 전제로 합니다.

## 📋 기술 스택

| 레이어          | 기술                                                    |
| --------------- | ------------------------------------------------------- |
| Runtime         | **JDK 21** (LTS)                                        |
| Framework       | **Spring Boot 4.0.x** (Web, Data JPA, Validation, Actuator) |
| Build           | **Gradle 9.4.1** (Kotlin DSL, toolchain)                |
| DB              | **MariaDB 11.x** / MySQL 8.x 호환                       |
| Migration       | **Flyway** (`src/main/resources/db/migration`)          |
| Connection Pool | **HikariCP** (Spring Boot 기본)                         |
| ORM             | **Hibernate 6** (JPA 3.1)                               |
| Frontend        | **SPA — React 18 + Vite + TypeScript** (`../frontend/`) → `src/main/resources/static/` 로 빌드 배포 |
| Deploy          | Docker / docker-compose / systemd unit / nginx         |

## 📁 디렉터리 구조

```
spring-boot/
├── build.gradle.kts                    # Gradle (Kotlin DSL, Spring Boot 4)
├── settings.gradle.kts
├── gradle.properties
├── gradle/wrapper/
├── Dockerfile                          # Multi-stage (JDK21 → JRE)
├── docker-compose.yml                  # 앱 + MariaDB
├── .env.example
├── deploy/
│   ├── pm-tool.service                 # systemd unit
│   ├── env.example                     # EnvironmentFile
│   └── nginx-pm-tool.conf              # 리버스 프록시
└── src/
    ├── main/
    │   ├── java/com/pmtool/
    │   │   ├── PmToolApplication.java
    │   │   ├── config/
    │   │   │   ├── WebConfig.java      # CORS, SPA 포워딩
    │   │   │   └── GlobalExceptionHandler.java
    │   │   ├── domain/                 # JPA 엔티티
    │   │   │   ├── Worker.java
    │   │   │   ├── Task.java
    │   │   │   ├── TaskAssignment.java
    │   │   │   ├── TaskAttachment.java
    │   │   │   └── TaskProgressHistory.java
    │   │   ├── repository/             # Spring Data JPA
    │   │   ├── dto/                    # 요청/응답 레코드
    │   │   ├── service/                # 비즈니스 로직
    │   │   │   ├── WorkerService.java
    │   │   │   ├── TaskService.java
    │   │   │   ├── AttachmentService.java
    │   │   │   └── AnalyticsService.java
    │   │   └── controller/             # REST 컨트롤러
    │   │       ├── WorkerController.java
    │   │       ├── TaskController.java
    │   │       ├── AttachmentController.java
    │   │       ├── AnalyticsController.java
    │   │       └── HealthController.java
    │   └── resources/
    │       ├── application.yml         # 공통
    │       ├── application-dev.yml     # 개발
    │       ├── application-prod.yml    # 운영
    │       ├── db/migration/
    │       │   └── V1__init_schema.sql # Flyway 마이그레이션
    │       └── static/
    │           └── index.html          # 프론트엔드 (SPA)
    └── test/
        ├── java/com/pmtool/PmToolApplicationTests.java
        └── resources/application-test.yml  # H2 in-memory
```

## 🔌 REST API (Flask 버전과 동일)

| Method | Path | 설명 |
| ------ | ---- | ---- |
| GET    | `/api/health` | DB 연결 확인 |
| GET    | `/api/workers` | 작업자 목록 |
| POST   | `/api/workers` | 작업자 생성 |
| PUT    | `/api/workers/{id}` | 수정 |
| DELETE | `/api/workers/{id}` | 삭제 |
| GET    | `/api/tasks` | 작업 목록 (`status,priority,search,assignee,start_from,...,include_ancestors` 쿼리) |
| POST   | `/api/tasks` | 생성 |
| PUT    | `/api/tasks/{id}` | 전체 수정 (낙관적 동시성 409) |
| PATCH  | `/api/tasks/{id}` | 부분 수정 |
| DELETE | `/api/tasks/{id}` | 삭제 |
| POST   | `/api/tasks/{id}/assignments` | 담당자 교체 |
| POST   | `/api/tasks/reorder` | 드래그 정렬 |
| GET    | `/api/tasks/{id}/history` | 진행 이력 |
| GET    | `/api/tasks/{taskId}/attachments` | 첨부 목록 |
| POST   | `/api/tasks/{taskId}/attachments` (multipart) | 파일 업로드 |
| POST   | `/api/tasks/{taskId}/attachments` (JSON) | 노트/링크 추가 |
| GET    | `/api/attachments/{id}/download` | 다운로드 |
| PUT    | `/api/attachments/{id}` | 노트 수정 |
| DELETE | `/api/attachments/{id}` | 삭제 |
| GET    | `/api/attachments/counts` | 작업별 첨부 개수 |
| GET    | `/api/analytics/workload` | 작업자 부하 |
| GET    | `/api/analytics/overdue` | 지연 작업 |
| GET    | `/api/analytics/summary` | 대시보드 집계 |

프론트엔드 (`index.html`) 는 수정 없이 그대로 호환됩니다.

## 🧩 프론트엔드 (SPA)

React 18 + Vite + TypeScript 로 구성. 소스는 레포 루트의 `frontend/` 디렉터리에 위치.

```
frontend/
├── package.json / vite.config.ts / tsconfig.json
├── index.html
└── src/
    ├── main.tsx
    ├── App.tsx                    # 라우팅
    ├── api/
    │   ├── client.ts              # axios 기반 REST 클라이언트
    │   └── types.ts               # 백엔드 DTO 매핑 타입
    ├── stores/auth.ts             # zustand 인증 store
    ├── components/Layout.tsx
    ├── pages/
    │   ├── LoginPage.tsx
    │   ├── TasksPage.tsx
    │   ├── GanttPage.tsx
    │   ├── WorkersPage.tsx
    │   └── AnalyticsPage.tsx
    └── styles/global.css
```

### 개발 (hot reload)
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173  (Vite dev server — /api 는 8765 로 프록시)
```
동시에 `cd spring-boot && ./gradlew bootRun` 으로 백엔드 기동.

### 프로덕션 빌드
```bash
cd spring-boot
./gradlew bootJar    # frontendInstall → frontendBuild → processResources → bootJar 자동 체인
```
`vite build` 결과물이 `spring-boot/src/main/resources/static/` 으로 직접 떨어지므로 단일 jar 에 SPA 가 동봉됩니다.

프론트 빌드를 건너뛰려면 `-PskipFrontend`:
```bash
./gradlew bootJar -PskipFrontend
```

### SPA deep-link
React Router(`BrowserRouter`) 사용. `/tasks`, `/workers` 등 클라이언트 라우트에 직접 접근해도 Spring 의 `WebConfig` 가 `index.html` 로 forward 합니다 (`/api`, `/actuator`, `/assets`, 확장자 있는 파일은 제외).

---

## 🚀 로컬 실행 (개발)

### 1) MariaDB 준비
```bash
docker run -d --name pm-mariadb -p 33306:3306 \
  -e MARIADB_ROOT_PASSWORD=<DB_PASSWORD> \
  -e MARIADB_DATABASE=pm_tool \
  mariadb:11.4
```

### 2) 실행
```bash
cd spring-boot
# 환경변수로 DB 접속 정보 주입
export PM_DB_HOST=localhost
export PM_DB_PORT=33306
export PM_DB_USER=root
export PM_DB_PASS=<DB_PASSWORD>
./gradlew bootRun
```

브라우저에서 <http://localhost:8765/> 접속 → 프론트엔드 자동 로드.

Flyway 가 기동 시 `V1__init_schema.sql` 을 자동 적용해 모든 테이블/뷰를 생성합니다.

## 🐳 Docker 로 배포

```bash
cd spring-boot
cp .env.example .env     # 비밀번호 수정
docker compose up -d --build
```

- 앱: <http://서버IP:8765>
- DB: 컨테이너 `pm-tool-db` (volume `pm_db_data`)
- 업로드 파일: volume `pm_uploads`
- 로그: volume `pm_logs`

## 🏢 운영 서버 배포 (systemd + nginx)

### 1) JDK 21 설치
```bash
sudo apt install -y openjdk-21-jre-headless
```

### 2) jar 배포
```bash
./gradlew bootJar
sudo mkdir -p /opt/pm-tool /var/lib/pm-tool/uploads /var/log/pm-tool /etc/pm-tool
sudo cp build/libs/pm-tool.jar /opt/pm-tool/
sudo useradd -r -s /usr/sbin/nologin pmtool
sudo chown -R pmtool:pmtool /opt/pm-tool /var/lib/pm-tool /var/log/pm-tool
```

### 3) 환경 변수
```bash
sudo cp deploy/env.example /etc/pm-tool/env
sudo vi /etc/pm-tool/env      # DB 접속 정보 설정
sudo chmod 600 /etc/pm-tool/env
```

### 4) systemd 등록
```bash
sudo cp deploy/pm-tool.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now pm-tool
sudo systemctl status pm-tool
```

### 5) nginx 리버스 프록시 + TLS
```bash
sudo cp deploy/nginx-pm-tool.conf /etc/nginx/sites-available/pm-tool
sudo ln -s /etc/nginx/sites-available/pm-tool /etc/nginx/sites-enabled/
sudo certbot --nginx -d pm.example.com
sudo systemctl reload nginx
```

## ⚙️ 환경 변수

| 이름 | 기본값 | 설명 |
| ---- | ------ | ---- |
| `SPRING_PROFILES_ACTIVE` | `dev` | `dev` / `prod` / `test` |
| `PM_DB_HOST` | `localhost` | MariaDB 호스트 |
| `PM_DB_PORT` | `33306` | DB 포트 (기본값 변경됨 — 3306 충돌 회피) |
| `PM_DB_NAME` | `pm_tool` | DB 이름 |
| `PM_DB_USER` | `root` | DB 사용자 |
| `PM_DB_PASS` | (빈값) | DB 비밀번호 |
| `PM_POOL_SIZE` | `30` | HikariCP max pool |
| `PM_PORT` | `8765` | HTTP 포트 |
| `PM_UPLOAD_DIR` | `./uploads` | 업로드 저장 디렉터리 |
| `PM_MAX_UPLOAD_MB` | `50` | 최대 업로드 크기(MB) |
| `PM_LOG_DIR` | `/var/log/pm-tool` | 로그 경로 (prod) |

## 🔍 모니터링

Actuator endpoints: `/actuator/health`, `/actuator/metrics`, `/actuator/prometheus`

Prometheus + Grafana 연동 예:
```yaml
scrape_configs:
  - job_name: pm-tool
    metrics_path: /actuator/prometheus
    static_configs:
      - targets: ['pm.example.com:8765']
```

## 🧪 테스트

```bash
./gradlew test
```

테스트는 H2 in-memory (`application-test.yml`) 로 기동되어 DB 없이 실행 가능.

## 🔐 보안 체크리스트 (운영 전)

- [ ] `/etc/pm-tool/env` 권한 600, DB 비밀번호 강도
- [ ] nginx TLS (Let's Encrypt) 설정
- [ ] MariaDB 바인드 주소 내부망 한정
- [ ] 방화벽 8765 포트 외부 차단 (nginx 만 노출)
- [ ] Spring Security 추가 (현재는 permitAll — JWT/세션 도입 권장)
- [ ] CORS `allowedOriginPatterns` 를 실제 도메인으로 좁힐 것
- [ ] Actuator endpoints 인증 적용
- [ ] 정기 DB 백업 크론 구성

## 📝 마이그레이션 노트 (Flask → Spring Boot)

1. **DB 스키마**: `db/schema.sql` → `V1__init_schema.sql` 로 이전. ENUM 을 VARCHAR 로 변경하여 Hibernate 호환 개선.
2. **API 응답**: 동일한 JSON 키를 유지 (`parentId`, `sortOrder`, `assignments[]` 등). 프론트 수정 불필요.
3. **동시성 제어**: Flask 의 `expectedUpdatedAt` 기반 409 응답을 그대로 구현.
4. **첨부 저장소**: 업로드 디렉터리 경로는 `pmtool.upload-dir` 로 외부화.
5. **뷰 `v_leaf_tasks / v_worker_load / v_overdue_tasks`**: Flyway 에 그대로 포함.

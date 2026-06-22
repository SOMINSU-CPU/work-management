// ============================================================================
// PM Tool — Spring Boot 4.0.x / JDK 21 / Gradle 9.4.1
// ============================================================================
plugins {
    java
    id("org.springframework.boot") version "4.0.0"
    id("io.spring.dependency-management") version "1.1.7"
}

group = "com.pmtool"
version = "1.0.0"

java {
    toolchain {
        languageVersion.set(JavaLanguageVersion.of(21))
    }
}

repositories {
    mavenCentral()
    // Spring Boot 4 가 아직 milestone 상태일 경우 아래 저장소 사용
    maven { url = uri("https://repo.spring.io/milestone") }
    maven { url = uri("https://repo.spring.io/snapshot") }
}

dependencies {
    // ---- Spring Boot 코어 ----
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-actuator")

    // ---- DB: MariaDB (MySQL 호환) ----
    runtimeOnly("org.mariadb.jdbc:mariadb-java-client:3.5.2")

    // ---- DB 마이그레이션 (Flyway) ----
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-mysql")

    // ---- Connection Pool (HikariCP 는 Spring Boot 에 기본 포함) ----
    // 별도 의존성 필요 없음

    // ---- JSON, Utilities ----
    implementation("com.fasterxml.jackson.datatype:jackson-datatype-jsr310")

    // ---- Lombok (선택적, 보일러플레이트 축소) ----
    compileOnly("org.projectlombok:lombok")
    annotationProcessor("org.projectlombok:lombok")

    // ---- 개발 편의 ----
    developmentOnly("org.springframework.boot:spring-boot-devtools")

    // ---- 테스트 ----
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:mariadb")
    testImplementation("org.testcontainers:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<JavaCompile> {
    options.encoding = "UTF-8"
    options.compilerArgs.addAll(listOf("-parameters"))
}

tasks.withType<Test> {
    useJUnitPlatform()
    systemProperty("file.encoding", "UTF-8")
}

tasks.bootJar {
    archiveFileName.set("pm-tool.jar")
}

// ============================================================================
// SPA 프론트엔드 빌드 (Vite + React + TypeScript)
//   - `frontend/` 에서 npm ci && npm run build 실행
//   - 빌드 산출물은 src/main/resources/static/ 으로 바로 떨어지도록 vite.config.ts 에 설정되어 있음
//   - bootJar 전에 자동 실행 (-PskipFrontend 로 스킵 가능)
// ============================================================================
val skipFrontend = providers.gradleProperty("skipFrontend").orNull != null
val frontendDir = file("../frontend")

tasks.register<Exec>("frontendInstall") {
    group = "frontend"
    description = "npm ci (frontend dependencies)"
    workingDir = frontendDir
    val npmCmd = if (System.getProperty("os.name").lowercase().contains("win")) "npm.cmd" else "npm"
    commandLine(npmCmd, "ci")
    onlyIf { !skipFrontend && frontendDir.exists() }
    inputs.file(file("../frontend/package.json"))
    inputs.file(file("../frontend/package-lock.json").takeIf { it.exists() } ?: file("../frontend/package.json"))
    outputs.dir(file("../frontend/node_modules"))
}

tasks.register<Exec>("frontendBuild") {
    group = "frontend"
    description = "vite build → static/"
    workingDir = frontendDir
    val npmCmd = if (System.getProperty("os.name").lowercase().contains("win")) "npm.cmd" else "npm"
    commandLine(npmCmd, "run", "build")
    dependsOn("frontendInstall")
    onlyIf { !skipFrontend && frontendDir.exists() }
    inputs.dir(file("../frontend/src"))
    inputs.file(file("../frontend/vite.config.ts"))
    inputs.file(file("../frontend/index.html"))
    outputs.dir(file("src/main/resources/static"))
}

tasks.named("processResources") {
    dependsOn("frontendBuild")
}

// 프로덕션 배포용: 기본 프로필, JVM 옵션
tasks.bootRun {
    jvmArgs = listOf(
        "-Xms512m", "-Xmx1024m",
        "-Dfile.encoding=UTF-8",
        "-Duser.timezone=Asia/Seoul",
        "-Dspring.profiles.active=dev"
    )
}

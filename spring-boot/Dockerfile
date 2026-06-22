# ================================================================
# PM Tool — Multi-stage Dockerfile (JDK 21)
# ================================================================

# ---- Build stage ----
FROM eclipse-temurin:21-jdk AS build
WORKDIR /workspace
COPY settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle ./gradle
COPY gradlew gradlew.bat ./
COPY src ./src
# 의존성만 먼저 다운로드 (캐시 최적화)
RUN chmod +x ./gradlew && ./gradlew --no-daemon dependencies || true
RUN ./gradlew --no-daemon clean bootJar

# ---- Runtime stage ----
FROM eclipse-temurin:21-jre
LABEL org.opencontainers.image.source="pm-tool"
LABEL org.opencontainers.image.description="PM Tool Spring Boot application"

# UTF-8 + Asia/Seoul
ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    TZ=Asia/Seoul \
    SPRING_PROFILES_ACTIVE=prod \
    JAVA_OPTS="-XX:+UseG1GC -XX:MaxRAMPercentage=75 -Dfile.encoding=UTF-8"

RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata curl fonts-noto-cjk \
 && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime \
 && echo $TZ > /etc/timezone \
 && rm -rf /var/lib/apt/lists/*

# 비-root 사용자
RUN useradd -r -u 10001 -s /usr/sbin/nologin pmtool \
 && mkdir -p /app /var/lib/pm-tool/uploads /var/log/pm-tool \
 && chown -R pmtool:pmtool /app /var/lib/pm-tool /var/log/pm-tool

WORKDIR /app
COPY --from=build /workspace/build/libs/pm-tool.jar /app/pm-tool.jar

USER pmtool
EXPOSE 8765

ENV PM_UPLOAD_DIR=/var/lib/pm-tool/uploads \
    PM_LOG_DIR=/var/log/pm-tool

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://localhost:8765/api/health || exit 1

ENTRYPOINT ["sh","-c","exec java $JAVA_OPTS -jar /app/pm-tool.jar"]

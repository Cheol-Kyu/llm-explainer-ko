# LLM 작동 원리 탐험기 — 앱 이미지(프런트 정적 빌드 + Spring Boot). 모델 파일(artifacts/)은 이미지에 넣지 않고 볼륨으로 붙인다.
# 빌드: docker compose build   (저장소 루트에서)

# 1) 프런트엔드 정적 빌드 (+ onnxruntime-web WASM 을 build/ort/<버전>/ 에 복사)
FROM node:22-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci --ignore-scripts && npm rebuild esbuild
COPY frontend/ ./
RUN npm run build

# 2) 백엔드 jar
FROM eclipse-temurin:21-jdk AS backend
WORKDIR /src/backend
COPY backend/gradlew backend/settings.gradle.kts backend/build.gradle.kts ./
COPY backend/gradle ./gradle
RUN ./gradlew --no-daemon -q dependencies > /dev/null
COPY backend/src ./src
RUN ./gradlew --no-daemon -q bootJar -x test

# 3) 실행 이미지
FROM eclipse-temurin:21-jre
RUN useradd --system --uid 10001 app
WORKDIR /app
COPY --from=backend /src/backend/build/libs/*.jar /app/app.jar
COPY --from=frontend /src/frontend/build /app/static
COPY LICENSE-MODEL.md THIRD_PARTY_NOTICES.md /app/
ENV APP_STATIC_DIR=/app/static \
    APP_ARTIFACTS_DIR=/app/artifacts \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60"
USER app
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=40s CMD wget -qO- http://localhost:8080/api/config >/dev/null 2>&1 || exit 1
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

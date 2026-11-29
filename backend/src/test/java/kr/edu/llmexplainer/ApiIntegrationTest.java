package kr.edu.llmexplainer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 실제 Tomcat + MySQL 8(Testcontainers)로 API·정적 자원 제공을 검사한다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Testcontainers
class ApiIntegrationTest {
    @Container
    @ServiceConnection
    static MySQLContainer<?> mysql = new MySQLContainer<>("mysql:8.4").withCommand("--character-set-server=utf8mb4");

    static Path staticDir;
    static Path artifactsDir;
    static final byte[] CHUNK = new byte[1000];

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) throws Exception {
        staticDir = Files.createTempDirectory("static");
        artifactsDir = Files.createTempDirectory("artifacts");
        Files.writeString(staticDir.resolve("index.html"), "<!doctype html><title>앱</title>");
        Files.createDirectories(staticDir.resolve("ort/1.20.1"));
        Files.write(staticDir.resolve("ort/1.20.1/ort-wasm-simd-threaded.wasm"), new byte[]{0, 97, 115, 109});
        Files.createDirectories(staticDir.resolve("_app/immutable/chunks"));
        Files.writeString(staticDir.resolve("_app/immutable/chunks/a.js"), "export{}");
        Files.createDirectories(artifactsDir.resolve("model/1.1.0"));
        for (int i = 0; i < CHUNK.length; i++) CHUNK[i] = (byte) i;
        Files.write(artifactsDir.resolve("model/1.1.0/kogpt2-explainer.w8.onnx.part00"), CHUNK);
        Files.createDirectories(artifactsDir.resolve("data/presets"));
        Files.writeString(artifactsDir.resolve("data/presets/index.json"), "{\"presets\":[]}");
        r.add("app.static-dir", staticDir::toString);
        r.add("app.artifacts-dir", artifactsDir::toString);
        r.add("app.rate-limit-per-minute", () -> "60");
    }

    @Autowired TestRestTemplate http;
    @Autowired ObjectMapper json;

    private JsonNode body(ResponseEntity<String> r) throws Exception {
        return json.readTree(r.getBody());
    }

    private ResponseEntity<String> send(HttpMethod m, String url, Object body, Map<String, String> headers) {
        HttpHeaders h = new HttpHeaders();
        h.setContentType(MediaType.APPLICATION_JSON);
        headers.forEach(h::add);
        return http.exchange(url, m, new HttpEntity<>(body, h), String.class);
    }

    private ResponseEntity<String> post(String url, Object body, Map<String, String> headers) {
        return send(HttpMethod.POST, url, body, headers);
    }

    // ---------- 공개 API + seed ----------

    @Test
    void config_presets_blockedWords_activities() throws Exception {
        JsonNode c = body(http.getForEntity("/api/config", String.class));
        assertThat(c.get("modelVersion").asText()).isEqualTo("1.1.0");
        assertThat(c.get("manifestPath").asText()).isEqualTo("/models/1.1.0/manifest.json");
        assertThat(c.get("serverInference").asBoolean()).isFalse();
        assertThat(c.get("defaultRunMode").asText()).isEqualTo("AUTO");

        JsonNode presets = body(http.getForEntity("/api/presets", String.class));
        assertThat(presets).hasSize(8);
        assertThat(presets.toString()).contains("달면 삼키고 쓰면", "/data/presets/attn-1.json");

        JsonNode bw = body(http.getForEntity("/api/blocked-words", String.class));
        assertThat(bw.get("version").asText()).hasSize(12);
        assertThat(bw.get("words").toString()).contains("시발");

        JsonNode acts = body(http.getForEntity("/api/activities", String.class));
        assertThat(acts.size()).isGreaterThanOrEqualTo(13);
        assertThat(acts.toString()).contains("A4-1", "A5-2");
    }

    // ---------- 학급 → 입장 → 응답 → 교사 조회·CSV·설정 ----------

    @Test
    void classroomFlow() throws Exception {
        ResponseEntity<String> created = post("/api/classes", Map.of("name", "2학년 3반", "teacherPin", "4821"), Map.of());
        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String code = body(created).get("code").asText();
        String teacher = body(created).get("teacherToken").asText();
        assertThat(code).matches("[A-Z2-9]{6}");

        // 로그인: 틀린 PIN 거절, 맞는 PIN 토큰
        assertThat(post("/api/teacher/login", Map.of("code", code, "pin", "0000"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(body(post("/api/teacher/login", Map.of("code", code.toLowerCase(), "pin", "4821"), Map.of())).get("teacherToken").asText()).isNotBlank();

        // 학생 입장: 닉네임만. 전화번호·이메일 모양은 거절
        assertThat(post("/api/sessions", Map.of("classCode", code, "nickname", "010-1234-5678"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(post("/api/sessions", Map.of("classCode", code, "nickname", "a@b.kr"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(post("/api/sessions", Map.of("classCode", "ZZZZZZ", "nickname", "별"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        ResponseEntity<String> joined = post("/api/sessions", Map.of("classCode", code, "nickname", "푸른별"), Map.of());
        assertThat(joined.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        String session = body(joined).get("sessionToken").asText();
        assertThat(body(joined).at("/classInfo/runMode").asText()).isEqualTo("AUTO");

        // 응답 제출
        assertThat(post("/api/responses", Map.of("activityCode", "A4-1", "answerText", "소설책"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        ResponseEntity<String> sub = post("/api/responses",
                Map.of("activityCode", "A4-1", "answerText", "=소설책, \"그것\"", "payload", Map.of("choice", "소설책을"), "runMode", "preset"),
                Map.of("X-Session-Token", session));
        assertThat(sub.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(post("/api/responses", Map.of("activityCode", "A4-1"), Map.of("X-Session-Token", session)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(post("/api/responses", Map.of("activityCode", "NOPE", "answerText", "x"), Map.of("X-Session-Token", session)).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        // 교사 조회(JSON)
        ResponseEntity<String> list = send(HttpMethod.GET, "/api/teacher/classes/" + code + "/responses", null, Map.of("X-Teacher-Token", teacher));
        JsonNode rows = body(list);
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("nickname").asText()).isEqualTo("푸른별");
        assertThat(rows.get(0).get("runMode").asText()).isEqualTo("PRESET");
        assertThat(rows.get(0).get("payloadJson").asText()).contains("소설책을");

        // CSV: BOM, 한글, 수식 주입 방지
        ResponseEntity<byte[]> csv = http.exchange("/api/teacher/classes/" + code + "/responses?format=csv", HttpMethod.GET,
                new HttpEntity<>(headers("X-Teacher-Token", teacher)), byte[].class);
        String text = new String(csv.getBody(), StandardCharsets.UTF_8);
        assertThat(text).startsWith("﻿닉네임,");
        assertThat(text).contains("\"푸른별\"", "\"'=소설책, \"\"그것\"\"\"");
        assertThat(csv.getHeaders().getContentDisposition().getFilename()).isEqualTo("responses-" + code + ".csv");

        // 다른 학급 교사는 볼 수 없음, 토큰 없으면 401
        String other = body(post("/api/classes", Map.of("name", "다른 반", "teacherPin", "1111"), Map.of())).get("teacherToken").asText();
        assertThat(send(HttpMethod.GET, "/api/teacher/classes/" + code + "/responses", null, Map.of("X-Teacher-Token", other)).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(send(HttpMethod.GET, "/api/teacher/classes/" + code + "/responses", null, Map.of()).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(send(HttpMethod.GET, "/api/teacher/classes/" + code + "/responses", null, Map.of("X-Teacher-Token", code + ".9999999999.forged")).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // 설정: 실행 모드·시드·공개할 절 → /api/config?classCode 에 반영
        ResponseEntity<String> set = send(HttpMethod.PUT, "/api/teacher/classes/" + code + "/settings",
                Map.of("runMode", "PRESET", "fixedSeed", 42, "visibleSections", new int[]{4, 2, 2}), Map.of("X-Teacher-Token", teacher));
        assertThat(set.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode cfg = body(http.getForEntity("/api/config?classCode=" + code.toLowerCase(), String.class));
        assertThat(cfg.get("defaultRunMode").asText()).isEqualTo("PRESET");
        assertThat(cfg.get("fixedSeed").asLong()).isEqualTo(42);
        assertThat(cfg.get("visibleSections").toString()).isEqualTo("[2,4]");
        assertThat(send(HttpMethod.PUT, "/api/teacher/classes/" + code + "/settings", Map.of("runMode", "TURBO"), Map.of("X-Teacher-Token", teacher)).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    // ---------- 금칙어 관리 ----------

    @Test
    void blockedWordCrud() throws Exception {
        String teacher = body(post("/api/classes", Map.of("name", "관리반", "teacherPin", "2222"), Map.of())).get("teacherToken").asText();
        String v0 = body(http.getForEntity("/api/blocked-words", String.class)).get("version").asText();
        Map<String, String> t = Map.of("X-Teacher-Token", teacher);
        assertThat(post("/api/teacher/blocked-words", Map.of("word", "시발"), t).getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        ResponseEntity<String> added = post("/api/teacher/blocked-words", Map.of("word", " 테스트 금칙 "), t);
        assertThat(added.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long id = body(added).get("id").asLong();
        assertThat(body(added).get("word").asText()).isEqualTo("테스트금칙");
        JsonNode after = body(http.getForEntity("/api/blocked-words", String.class));
        assertThat(after.get("version").asText()).isNotEqualTo(v0);
        assertThat(after.get("words").toString()).contains("테스트금칙");
        assertThat(body(send(HttpMethod.PUT, "/api/teacher/blocked-words/" + id, Map.of("word", "수정됨"), t)).get("word").asText()).isEqualTo("수정됨");
        assertThat(send(HttpMethod.DELETE, "/api/teacher/blocked-words/" + id, null, t).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(body(http.getForEntity("/api/blocked-words", String.class)).get("version").asText()).isEqualTo(v0);
        assertThat(post("/api/teacher/blocked-words", Map.of("word", "x"), Map.of()).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    // ---------- 집계 ----------

    @Test
    void telemetryAggregatesOnly() throws Exception {
        assertThat(post("/api/telemetry/load", Map.of("result", "OK", "deviceTier", "low", "loadMs", 1000), Map.of()).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        post("/api/telemetry/load", Map.of("result", "OK", "deviceTier", "low", "loadMs", 3000), Map.of());
        post("/api/telemetry/load", Map.of("result", "FAIL", "deviceTier", "weird", "loadMs", 10), Map.of());
        assertThat(post("/api/telemetry/load", Map.of("result", "MAYBE", "loadMs", 1), Map.of()).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        String teacher = body(post("/api/classes", Map.of("name", "집계반", "teacherPin", "3333"), Map.of())).get("teacherToken").asText();
        JsonNode stats = body(send(HttpMethod.GET, "/api/teacher/load-stats", null, Map.of("X-Teacher-Token", teacher)));
        assertThat(stats.toString()).contains("\"result\":\"OK\",\"deviceTier\":\"low\",\"avgLoadMs\":2000.0,\"count\":2");
        assertThat(stats.toString()).contains("\"result\":\"FAIL\",\"deviceTier\":\"unknown\"");
    }

    // ---------- 요청 제한 ----------

    @Test
    void rateLimitPerSession() {
        String token = "rate-" + UUID.randomUUID();
        int ok = 0, limited = 0;
        for (int i = 0; i < 61; i++) {
            HttpStatusCode s = send(HttpMethod.GET, "/api/config", null, Map.of("X-Session-Token", token)).getStatusCode();
            if (s.value() == 429) limited++;
            else ok++;
        }
        assertThat(ok).isEqualTo(60);
        assertThat(limited).isEqualTo(1);
    }

    // ---------- 정적 자원 ----------

    private HttpHeaders headers(String k, String v) {
        HttpHeaders h = new HttpHeaders();
        h.add(k, v);
        return h;
    }

    @Test
    void modelChunk_immutableCache_etag_range_isolationHeaders() {
        String url = "/models/1.1.0/kogpt2-explainer.w8.onnx.part00";
        ResponseEntity<byte[]> full = http.getForEntity(url, byte[].class);
        assertThat(full.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(full.getBody()).isEqualTo(CHUNK);
        HttpHeaders h = full.getHeaders();
        assertThat(h.getCacheControl()).contains("max-age=31536000", "immutable", "public");
        assertThat(h.getETag()).isNotBlank();
        assertThat(h.getFirst("Accept-Ranges")).isEqualTo("bytes");
        assertThat(h.getFirst("Cross-Origin-Opener-Policy")).isEqualTo("same-origin");
        assertThat(h.getFirst("Cross-Origin-Embedder-Policy")).isEqualTo("require-corp");

        ResponseEntity<byte[]> part = http.exchange(url, HttpMethod.GET, new HttpEntity<>(headers("Range", "bytes=10-19")), byte[].class);
        assertThat(part.getStatusCode()).isEqualTo(HttpStatus.PARTIAL_CONTENT);
        assertThat(part.getBody()).hasSize(10).startsWith((byte) 10);

        ResponseEntity<byte[]> again = http.exchange(url, HttpMethod.GET, new HttpEntity<>(headers("If-None-Match", h.getETag())), byte[].class);
        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.NOT_MODIFIED);
    }

    @Test
    void wasmMime_appImmutable_dataNoCache_spaFallback() {
        ResponseEntity<byte[]> wasm = http.getForEntity("/ort/1.20.1/ort-wasm-simd-threaded.wasm", byte[].class);
        assertThat(wasm.getHeaders().getContentType().toString()).isEqualTo("application/wasm");
        assertThat(wasm.getHeaders().getCacheControl()).contains("immutable");

        assertThat(http.getForEntity("/_app/immutable/chunks/a.js", String.class).getHeaders().getCacheControl()).contains("immutable");

        ResponseEntity<String> data = http.getForEntity("/data/presets/index.json", String.class);
        assertThat(data.getHeaders().getCacheControl()).contains("no-cache");
        assertThat(data.getHeaders().getETag()).isNotBlank();

        ResponseEntity<String> root = http.getForEntity("/", String.class);
        assertThat(root.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(root.getBody()).contains("<title>앱</title>");
        assertThat(root.getHeaders().getFirst("Cross-Origin-Opener-Policy")).isEqualTo("same-origin");

        ResponseEntity<String> spa = http.getForEntity("/teacher/dashboard", String.class);
        assertThat(spa.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(spa.getBody()).contains("<title>앱</title>");
        assertThat(spa.getHeaders().getFirst("Cross-Origin-Embedder-Policy")).isEqualTo("require-corp");

        assertThat(http.getForEntity("/missing.js", String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(http.getForEntity("/models/9.9.9/manifest.json", String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(http.getForEntity("/api/nope", String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void openApiDocs() {
        ResponseEntity<String> docs = http.getForEntity("/api/docs", String.class);
        assertThat(docs.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(docs.getBody()).contains("/api/sessions", "/api/teacher/classes/{code}/responses");
    }
}

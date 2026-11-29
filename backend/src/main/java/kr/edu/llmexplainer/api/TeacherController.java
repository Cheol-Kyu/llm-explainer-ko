package kr.edu.llmexplainer.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import kr.edu.llmexplainer.auth.Auth;
import kr.edu.llmexplainer.config.RateLimitInterceptor;
import kr.edu.llmexplainer.domain.*;
import kr.edu.llmexplainer.web.ApiException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/teacher")
@Tag(name = "교사", description = "헤더 X-Teacher-Token 필요")
public class TeacherController {
    private static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss").withZone(ZoneId.of("Asia/Seoul"));
    private final Auth auth;
    private final ActivityResponseRepository responses;
    private final ClassRoomRepository classes;
    private final BlockedWordRepository blocked;
    private final LoadStatRepository loadStats;

    public TeacherController(Auth auth, ActivityResponseRepository responses, ClassRoomRepository classes,
                             BlockedWordRepository blocked, LoadStatRepository loadStats) {
        this.auth = auth;
        this.responses = responses;
        this.classes = classes;
        this.blocked = blocked;
        this.loadStats = loadStats;
    }

    public record ResponseRow(long id, String nickname, int sectionNo, String activityCode, String activityTitle,
                              String answerText, String payloadJson, String runMode, String createdAt) {}

    @GetMapping("/classes/{code}/responses")
    @Operation(summary = "학급 응답 조회(닉네임만), CSV 내보내기는 ?format=csv")
    @Transactional(readOnly = true)
    public ResponseEntity<?> responses(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token,
                                       @PathVariable String code, @RequestParam(defaultValue = "json") String format) {
        ClassRoom c = auth.teacherOf(token, code);
        List<ResponseRow> rows = responses.findBySessionClassRoomIdOrderByCreatedAtAsc(c.getId()).stream()
                .map(r -> new ResponseRow(r.getId(), r.getSession().getNickname(), r.getActivity().getSectionNo(),
                        r.getActivity().getCode(), r.getActivity().getTitle(), r.getAnswerText(), r.getPayloadJson(),
                        r.getRunMode() == null ? null : r.getRunMode().name(), TS.format(r.getCreatedAt())))
                .toList();
        if (!"csv".equalsIgnoreCase(format)) return ResponseEntity.ok(rows);
        String header = "닉네임,절,활동 코드,활동,응답,추가 자료(JSON),실행 모드,제출 시각";
        String body = rows.stream().map(r -> String.join(",", csv(r.nickname()), String.valueOf(r.sectionNo()), csv(r.activityCode()),
                        csv(r.activityTitle()), csv(r.answerText()), csv(r.payloadJson()), csv(r.runMode()), csv(r.createdAt())))
                .collect(Collectors.joining("\r\n"));
        byte[] bytes = ("﻿" + header + "\r\n" + body + "\r\n").getBytes(StandardCharsets.UTF_8); // 엑셀용 BOM
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"responses-" + c.getCode() + ".csv\"")
                .body(bytes);
    }

    /** CSV 셀: 따옴표 처리 + 수식 주입 방지(=,+,-,@ 로 시작하면 앞에 ' ) */
    static String csv(String s) {
        if (s == null) return "";
        if (!s.isEmpty() && "=+-@".indexOf(s.charAt(0)) >= 0) s = "'" + s;
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    public record SettingsReq(String runMode, Long fixedSeed, List<Integer> visibleSections) {}

    public record SettingsRes(String code, String runMode, Long fixedSeed, List<Integer> visibleSections) {}

    @PutMapping("/classes/{code}/settings")
    @Operation(summary = "학급 설정: 기본 실행 모드(AUTO|PRESET|RULE), 시드 고정(null 이면 해제), 공개할 절(1~5)")
    @Transactional
    public SettingsRes settings(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token,
                                @PathVariable String code, @RequestBody SettingsReq req) {
        ClassRoom c = auth.teacherOf(token, code);
        if (req.runMode() != null) {
            try {
                c.setRunMode(ClassRoom.RunMode.valueOf(req.runMode().toUpperCase()));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("runMode 는 AUTO, PRESET, RULE 중 하나예요");
            }
        }
        c.setFixedSeed(req.fixedSeed());
        if (req.visibleSections() != null) {
            if (req.visibleSections().stream().anyMatch(s -> s == null || s < 1 || s > 5)) throw ApiException.badRequest("절 번호는 1~5");
            c.setVisibleSections(req.visibleSections().stream().distinct().sorted().toList());
        }
        classes.save(c);
        return new SettingsRes(c.getCode(), c.getRunMode().name(), c.getFixedSeed(), c.getVisibleSections());
    }

    // ---- 금칙어 관리 ----
    public record WordDto(long id, String word, String createdBy) {}

    public record WordReq(@NotBlank @Size(max = 40) String word) {}

    @GetMapping("/blocked-words")
    @Operation(summary = "금칙어 목록(관리용)")
    public List<WordDto> words(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token) {
        auth.teacher(token);
        return blocked.findAllByOrderByWordAsc().stream().map(w -> new WordDto(w.getId(), w.getWord(), w.getCreatedBy())).toList();
    }

    @PostMapping("/blocked-words")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "금칙어 추가")
    @Transactional
    public WordDto add(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token,
                       @Valid @RequestBody WordReq req) {
        ClassRoom c = auth.teacher(token);
        String w = normalize(req.word());
        if (blocked.existsByWord(w)) throw ApiException.conflict("이미 있는 금칙어예요");
        BlockedWord b = blocked.save(new BlockedWord(w, c.getCode()));
        return new WordDto(b.getId(), b.getWord(), b.getCreatedBy());
    }

    @PutMapping("/blocked-words/{id}")
    @Operation(summary = "금칙어 수정")
    @Transactional
    public WordDto update(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token,
                          @PathVariable long id, @Valid @RequestBody WordReq req) {
        auth.teacher(token);
        BlockedWord b = blocked.findById(id).orElseThrow(() -> ApiException.notFound("없는 금칙어예요"));
        String w = normalize(req.word());
        if (!w.equals(b.getWord()) && blocked.existsByWord(w)) throw ApiException.conflict("이미 있는 금칙어예요");
        b.setWord(w);
        return new WordDto(b.getId(), b.getWord(), b.getCreatedBy());
    }

    @DeleteMapping("/blocked-words/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "금칙어 삭제")
    @Transactional
    public void delete(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token,
                       @PathVariable long id) {
        auth.teacher(token);
        if (!blocked.existsById(id)) throw ApiException.notFound("없는 금칙어예요");
        blocked.deleteById(id);
    }

    private static String normalize(String w) {
        return w.trim().replaceAll("\\s+", "");
    }

    // ---- 모델 로딩 집계 ----
    public record LoadStatDto(String date, String result, String deviceTier, double avgLoadMs, int count) {}

    @GetMapping("/load-stats")
    @Operation(summary = "모델 로딩 집계(날짜·결과·기기 등급별)")
    public List<LoadStatDto> loadStats(@RequestHeader(value = RateLimitInterceptor.TEACHER_HEADER, required = false) String token) {
        auth.teacher(token);
        return loadStats.findAllByOrderByStatDateDescDeviceTierAsc().stream()
                .map(s -> new LoadStatDto(s.getStatDate().toString(), s.getResult().name(), s.getDeviceTier(), Math.round(s.getAvgLoadMs()), s.getCount()))
                .toList();
    }
}

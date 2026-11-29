package kr.edu.llmexplainer.api;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import kr.edu.llmexplainer.auth.Auth;
import kr.edu.llmexplainer.config.RateLimitInterceptor;
import kr.edu.llmexplainer.domain.*;
import kr.edu.llmexplainer.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
@Tag(name = "활동")
public class ResponseController {
    private final Auth auth;
    private final ActivityRepository activities;
    private final ActivityResponseRepository responses;
    private final ObjectMapper json;

    public ResponseController(Auth auth, ActivityRepository activities, ActivityResponseRepository responses, ObjectMapper json) {
        this.auth = auth;
        this.activities = activities;
        this.responses = responses;
        this.json = json;
    }

    public record ActivityDto(String code, int sectionNo, String title, String promptText, String answerType) {}

    @GetMapping("/activities")
    @Operation(summary = "교재 활동 목록")
    public List<ActivityDto> list() {
        return activities.findAllByOrderBySectionNoAscSortOrderAsc().stream()
                .map(a -> new ActivityDto(a.getCode(), a.getSectionNo(), a.getTitle(), a.getPromptText(), a.getAnswerType().name()))
                .toList();
    }

    public record SubmitReq(@NotBlank String activityCode, @Size(max = 4000) String answerText, JsonNode payload, String runMode) {}

    public record SubmitRes(long id) {}

    @PostMapping("/responses")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "활동 응답 저장", description = "헤더 X-Session-Token 필요. 학생이 제출한 응답만 저장한다(입력 문장 자체는 서버로 오지 않음).")
    @Transactional
    public SubmitRes submit(@RequestHeader(value = RateLimitInterceptor.SESSION_HEADER, required = false) String token,
                            @Valid @RequestBody SubmitReq req) throws Exception {
        StudentSession s = auth.student(token);
        Activity a = activities.findByCode(req.activityCode()).orElseThrow(() -> ApiException.notFound("없는 활동이에요"));
        if ((req.answerText() == null || req.answerText().isBlank()) && (req.payload() == null || req.payload().isNull()))
            throw ApiException.badRequest("응답이 비어 있어요");
        String payload = req.payload() == null || req.payload().isNull() ? null : json.writeValueAsString(req.payload());
        if (payload != null && payload.length() > 20_000) throw ApiException.badRequest("응답이 너무 커요");
        ActivityResponse.RunMode mode = null;
        if (req.runMode() != null) {
            try {
                mode = ActivityResponse.RunMode.valueOf(req.runMode().toUpperCase());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("runMode 는 LIVE, PRESET, RULE 중 하나예요");
            }
        }
        return new SubmitRes(responses.save(new ActivityResponse(s, a, req.answerText(), payload, mode)).getId());
    }
}

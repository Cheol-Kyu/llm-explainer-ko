package kr.edu.llmexplainer.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import kr.edu.llmexplainer.domain.LoadStat;
import kr.edu.llmexplainer.domain.LoadStatRepository;
import kr.edu.llmexplainer.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;

@RestController
@RequestMapping("/api/telemetry")
@Tag(name = "집계")
public class TelemetryController {
    private static final Set<String> TIERS = Set.of("high", "mid", "low", "unknown");
    private final LoadStatRepository stats;

    public TelemetryController(LoadStatRepository stats) {
        this.stats = stats;
    }

    /** 결과·기기 등급·로딩 시간만 받는다. 입력 문장·기기 식별자·IP 는 저장하지 않는다. */
    public record LoadReq(@NotNull String result, String deviceTier, @Min(0) @Max(600_000) double loadMs) {}

    @PostMapping("/load")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "(선택) 모델 로딩 성공 여부·시간·기기 등급 집계")
    @Transactional
    public void load(@Valid @RequestBody LoadReq req) {
        LoadStat.Result r;
        try {
            r = LoadStat.Result.valueOf(req.result().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("result 는 OK, FAIL, SKIPPED 중 하나예요");
        }
        String tier = req.deviceTier() == null || !TIERS.contains(req.deviceTier()) ? "unknown" : req.deviceTier();
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));
        LoadStat s = stats.findById(new LoadStat.Key(today, r, tier)).orElseGet(() -> new LoadStat(today, r, tier));
        s.add(req.loadMs());
        stats.save(s);
    }
}

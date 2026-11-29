package kr.edu.llmexplainer.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import kr.edu.llmexplainer.domain.*;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
@Tag(name = "공개", description = "로그인 없이 쓰는 설정·예문·금칙어")
public class PublicController {
    public static final String ORT_VERSION = "1.20.1";
    private final ModelReleaseRepository releases;
    private final PresetExampleRepository presets;
    private final BlockedWordRepository blocked;
    private final ClassRoomRepository classes;

    public PublicController(ModelReleaseRepository releases, PresetExampleRepository presets,
                            BlockedWordRepository blocked, ClassRoomRepository classes) {
        this.releases = releases;
        this.presets = presets;
        this.blocked = blocked;
        this.classes = classes;
    }

    public record ConfigDto(String modelVersion, String manifestPath, String ortWasmPath, String quantMethod,
                            long modelSizeBytes, String defaultRunMode, Long fixedSeed, List<Integer> visibleSections,
                            String blockedWordsVersion, boolean serverInference) {}

    @GetMapping("/config")
    @Operation(summary = "현재 모델 버전·manifest 경로·기본 실행 모드", description = "classCode 를 주면 그 학급 설정(실행 모드·시드·공개할 절)을 함께 준다. serverInference 는 항상 false.")
    public ConfigDto config(@RequestParam(required = false) String classCode) {
        ModelRelease r = releases.findFirstByActiveTrueOrderByReleasedAtDesc()
                .orElseThrow(() -> kr.edu.llmexplainer.web.ApiException.notFound("배포된 모델이 없어요"));
        ClassRoom c = classCode == null ? null : classes.findByCode(classCode.toUpperCase()).orElse(null);
        return new ConfigDto(r.getVersion(), r.getManifestPath(), "/ort/" + ORT_VERSION + "/", r.getQuantMethod(), r.getSizeBytes(),
                c == null ? "AUTO" : c.getRunMode().name(), c == null ? null : c.getFixedSeed(),
                c == null ? List.of(1, 2, 3, 4, 5) : c.getVisibleSections(), blockedVersion(), false);
    }

    public record PresetDto(long id, int sectionNo, String title, String prompt, String assetPath,
                            List<Map<String, Integer>> recommendedHeads, String modelVersion) {}

    @GetMapping("/presets")
    @Operation(summary = "사전 계산 예문 목록", description = "본문은 assetPath 의 정적 JSON 으로 받는다.")
    public List<PresetDto> presets() {
        return presets.findAllByOrderBySectionNoAscIdAsc().stream()
                .map(p -> new PresetDto(p.getId(), p.getSectionNo(), p.getTitle(), p.getPrompt(), p.getAssetPath(),
                        p.getRecommendedHeads(), p.getModelVersion()))
                .toList();
    }

    public record BlockedWordsDto(String version, List<String> words) {}

    @GetMapping("/blocked-words")
    @Operation(summary = "금칙어 목록(버전 포함)", description = "브라우저가 토큰 ID 집합으로 바꿔 확률 표에서 가리고 샘플링에서 뺀다.")
    public BlockedWordsDto blockedWords() {
        return new BlockedWordsDto(blockedVersion(), blocked.findAllByOrderByWordAsc().stream().map(BlockedWord::getWord).toList());
    }

    private String blockedVersion() {
        try {
            String all = String.join("\n", blocked.findAllByOrderByWordAsc().stream().map(BlockedWord::getWord).toList());
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(all.getBytes(StandardCharsets.UTF_8))).substring(0, 12);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}

package kr.edu.llmexplainer.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import kr.edu.llmexplainer.auth.TokenService;
import kr.edu.llmexplainer.domain.*;
import kr.edu.llmexplainer.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.SecureRandom;
import java.util.List;

@RestController
@RequestMapping("/api")
@Tag(name = "학급·입장")
public class ClassController {
    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 0/O, 1/I 제외
    private static final java.util.regex.Pattern PERSONAL =
            java.util.regex.Pattern.compile("@|\\d{3,4}[- ]?\\d{3,4}[- ]?\\d{4}|\\d{6}[- ]?\\d{7}");
    private final ClassRoomRepository classes;
    private final StudentSessionRepository sessions;
    private final TokenService tokens;
    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public ClassController(ClassRoomRepository classes, StudentSessionRepository sessions, TokenService tokens) {
        this.classes = classes;
        this.sessions = sessions;
        this.tokens = tokens;
    }

    public record CreateClassReq(@NotBlank @Size(max = 60) String name,
                                 @NotBlank @Pattern(regexp = "\\d{4,8}", message = "숫자 4~8자리") String teacherPin) {}

    public record CreateClassRes(String code, String name, String teacherToken) {}

    @PostMapping("/classes")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "학급 코드 생성(교사 PIN)", description = "PIN 은 BCrypt 로 저장한다. 교사 토큰을 함께 돌려준다.")
    @Transactional
    public CreateClassRes create(@Valid @RequestBody CreateClassReq req) {
        String code;
        do {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 6; i++) sb.append(CODE_CHARS.charAt(random.nextInt(CODE_CHARS.length())));
            code = sb.toString();
        } while (classes.existsByCode(code));
        ClassRoom c = classes.save(new ClassRoom(code, req.name().trim(), bcrypt.encode(req.teacherPin())));
        return new CreateClassRes(c.getCode(), c.getName(), tokens.issueTeacherToken(c.getCode()));
    }

    public record LoginReq(@NotBlank String code, @NotBlank String pin) {}

    public record LoginRes(String code, String name, String teacherToken) {}

    @PostMapping("/teacher/login")
    @Operation(summary = "교사 로그인(학급 코드 + PIN)")
    public LoginRes login(@Valid @RequestBody LoginReq req) {
        ClassRoom c = classes.findByCode(req.code().trim().toUpperCase())
                .filter(x -> bcrypt.matches(req.pin(), x.getTeacherPinHash()))
                .orElseThrow(() -> ApiException.unauthorized("학급 코드 또는 PIN 이 맞지 않아요"));
        return new LoginRes(c.getCode(), c.getName(), tokens.issueTeacherToken(c.getCode()));
    }

    public record JoinReq(@NotBlank String classCode, @NotBlank @Size(min = 1, max = 20) String nickname) {}

    public record ClassInfo(String code, String name, String runMode, Long fixedSeed, List<Integer> visibleSections) {}

    public record JoinRes(String sessionToken, long sessionId, String nickname, ClassInfo classInfo) {}

    @PostMapping("/sessions")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "학생 입장(학급 코드 + 닉네임)", description = "실명·이메일·전화번호는 받지 않는다. 이메일·전화번호처럼 보이는 닉네임은 거절한다.")
    @Transactional
    public JoinRes join(@Valid @RequestBody JoinReq req) {
        String nick = req.nickname().trim();
        if (PERSONAL.matcher(nick).find()) throw ApiException.badRequest("닉네임에 이메일이나 전화번호를 쓰지 마세요");
        ClassRoom c = classes.findByCode(req.classCode().trim().toUpperCase())
                .orElseThrow(() -> ApiException.notFound("학급 코드를 찾을 수 없어요"));
        StudentSession s = sessions.save(new StudentSession(c, nick, tokens.newSessionToken()));
        return new JoinRes(s.getToken(), s.getId(), nick,
                new ClassInfo(c.getCode(), c.getName(), c.getRunMode().name(), c.getFixedSeed(), c.getVisibleSections()));
    }
}

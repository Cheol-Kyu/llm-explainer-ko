package kr.edu.llmexplainer.auth;

import kr.edu.llmexplainer.domain.ClassRoom;
import kr.edu.llmexplainer.domain.ClassRoomRepository;
import kr.edu.llmexplainer.domain.StudentSession;
import kr.edu.llmexplainer.domain.StudentSessionRepository;
import kr.edu.llmexplainer.web.ApiException;
import org.springframework.stereotype.Component;

/** 요청 헤더의 토큰으로 학생 세션·교사 학급을 확인한다. */
@Component
public class Auth {
    private final TokenService tokens;
    private final StudentSessionRepository sessions;
    private final ClassRoomRepository classes;

    public Auth(TokenService tokens, StudentSessionRepository sessions, ClassRoomRepository classes) {
        this.tokens = tokens;
        this.sessions = sessions;
        this.classes = classes;
    }

    public StudentSession student(String sessionToken) {
        if (sessionToken == null || sessionToken.isBlank()) throw ApiException.unauthorized("학급에 먼저 입장해 주세요");
        return sessions.findByToken(sessionToken).orElseThrow(() -> ApiException.unauthorized("세션이 만료됐어요. 다시 입장해 주세요"));
    }

    /** 교사 토큰이 유효한지 확인하고 그 학급을 돌려준다. */
    public ClassRoom teacher(String teacherToken) {
        String code = tokens.verifyTeacherToken(teacherToken);
        if (code == null) throw ApiException.unauthorized("교사 로그인이 필요해요");
        return classes.findByCode(code).orElseThrow(() -> ApiException.unauthorized("학급을 찾을 수 없어요"));
    }

    /** 교사 토큰의 학급과 경로의 학급 코드가 같은지 확인 */
    public ClassRoom teacherOf(String teacherToken, String code) {
        ClassRoom c = teacher(teacherToken);
        if (!c.getCode().equalsIgnoreCase(code)) throw ApiException.forbidden("다른 학급의 정보는 볼 수 없어요");
        return c;
    }
}

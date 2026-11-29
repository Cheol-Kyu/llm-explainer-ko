package kr.edu.llmexplainer.auth;

import kr.edu.llmexplainer.config.AppProperties;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

/**
 * 교사 토큰: "학급코드.만료시각.서명"(HMAC-SHA256). 서버에 저장하지 않는다.
 * 학생 세션 토큰: 무작위 32바이트(DB student_session.token).
 */
@Service
public class TokenService {
    static final Duration TEACHER_TTL = Duration.ofHours(12);
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private final SecureRandom random = new SecureRandom();
    private final byte[] secret;

    public TokenService(AppProperties props) {
        if (props.tokenSecret() != null && !props.tokenSecret().isBlank()) {
            secret = props.tokenSecret().getBytes(StandardCharsets.UTF_8);
        } else {
            secret = new byte[32];
            random.nextBytes(secret);
        }
    }

    public String newSessionToken() {
        byte[] b = new byte[32];
        random.nextBytes(b);
        return B64.encodeToString(b); // 43자
    }

    public String issueTeacherToken(String classCode) {
        long exp = Instant.now().plus(TEACHER_TTL).getEpochSecond();
        String body = classCode + "." + exp;
        return body + "." + sign(body);
    }

    /** @return 토큰이 유효하면 학급 코드, 아니면 null */
    public String verifyTeacherToken(String token) {
        if (token == null) return null;
        String[] p = token.split("\\.");
        if (p.length != 3) return null;
        String body = p[0] + "." + p[1];
        if (!MessageDigest.isEqual(sign(body).getBytes(StandardCharsets.UTF_8), p[2].getBytes(StandardCharsets.UTF_8))) return null;
        try {
            if (Long.parseLong(p[1]) < Instant.now().getEpochSecond()) return null;
        } catch (NumberFormatException e) {
            return null;
        }
        return p[0];
    }

    private String sign(String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return B64.encodeToString(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}

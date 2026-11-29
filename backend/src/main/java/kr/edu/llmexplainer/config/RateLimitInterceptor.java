package kr.edu.llmexplainer.config;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * /api/** 요청 제한(Bucket4j). 학생 세션 토큰 또는 교사 토큰마다 분당 N회(기본 60).
 * 토큰이 없는 요청은 IP 기준으로 더 넉넉하게 제한한다(학교는 학급 전체가 한 공인 IP 를 쓸 수 있음).
 */
@Component
public class RateLimitInterceptor implements HandlerInterceptor {
    public static final String SESSION_HEADER = "X-Session-Token";
    public static final String TEACHER_HEADER = "X-Teacher-Token";
    private final AppProperties props;
    private final Map<String, Bucket> buckets = new LinkedHashMap<>(1024, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Bucket> e) { return size() > 20_000; }
    };

    public RateLimitInterceptor(AppProperties props) {
        this.props = props;
    }

    @Override
    public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) throws Exception {
        String token = req.getHeader(SESSION_HEADER);
        if (token == null) token = req.getHeader(TEACHER_HEADER);
        String key;
        int perMinute;
        if (token != null && !token.isBlank()) {
            key = "t:" + token;
            perMinute = props.rateLimitPerMinute();
        } else {
            key = "ip:" + req.getRemoteAddr();
            perMinute = props.anonymousRateLimitPerMinute();
        }
        Bucket b;
        synchronized (buckets) {
            b = buckets.computeIfAbsent(key, k -> Bucket.builder()
                    .addLimit(Bandwidth.builder().capacity(perMinute).refillGreedy(perMinute, Duration.ofMinutes(1)).build())
                    .build());
        }
        if (b.tryConsume(1)) return true;
        res.setStatus(429);
        res.setHeader("Retry-After", "10");
        res.setContentType("application/json;charset=UTF-8");
        res.getWriter().write("{\"error\":\"TOO_MANY_REQUESTS\",\"message\":\"요청이 너무 많아요. 잠시 후 다시 해 주세요.\"}");
        return false;
    }
}

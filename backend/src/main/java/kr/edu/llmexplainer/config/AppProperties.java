package kr.edu.llmexplainer.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param staticDir    프런트 빌드 결과(frontend/build)
 * @param artifactsDir model-tools 결과(artifacts): model/, data/
 * @param tokenSecret  교사 토큰 서명 키(비우면 시작할 때마다 새로 만듦 → 재시작하면 다시 로그인)
 * @param rateLimitPerMinute 세션(또는 교사 토큰)당 분당 요청 수
 * @param anonymousRateLimitPerMinute 토큰 없는 요청의 IP 당 분당 요청 수(학교는 학급 전체가 한 IP 를 쓸 수 있음)
 */
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        String staticDir,
        String artifactsDir,
        String tokenSecret,
        int rateLimitPerMinute,
        int anonymousRateLimitPerMinute) {
}

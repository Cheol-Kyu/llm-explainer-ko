package kr.edu.llmexplainer;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * LLM 작동 원리 탐험기 백엔드.
 * 모델 추론을 하지 않는다(CLAUDE.md 불변 규칙 1). 정적 앱·모델 청크·사전 계산 파일 제공과
 * 학급·세션·활동 응답·금칙어·설정 관리만 맡는다.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class LlmExplainerApplication {
    public static void main(String[] args) {
        SpringApplication.run(LlmExplainerApplication.class, args);
    }
}

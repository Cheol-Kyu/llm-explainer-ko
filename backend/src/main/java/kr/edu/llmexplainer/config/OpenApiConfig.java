package kr.edu.llmexplainer.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {
    @Bean
    OpenAPI api() {
        return new OpenAPI().info(new Info()
                .title("LLM 작동 원리 탐험기 API")
                .description("학급·세션·활동 응답·금칙어·설정 관리. 서버는 모델 추론을 하지 않는다.")
                .version("0.1.0")
                .license(new License().name("코드: 저장소 LICENSE / 모델: CC BY-NC-SA 4.0")));
    }
}

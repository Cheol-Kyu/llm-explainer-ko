package kr.edu.llmexplainer.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.function.Function;

/**
 * 정적 자원 제공(PROMPT 6-1). Range 요청은 ResourceHttpRequestHandler 가 기본 지원한다.
 * <ul>
 *   <li>/models/{버전}/**  모델 청크·manifest·토크나이저 — 경로에 버전이 있으므로 1년 immutable</li>
 *   <li>/ort/{버전}/**     onnxruntime-web WASM — 1년 immutable</li>
 *   <li>/_app/immutable/** 프런트 빌드(파일 이름에 해시) — 1년 immutable</li>
 *   <li>/data/**           사전 계산·n-gram·임베딩 지도 — 매번 ETag 로 확인(no-cache)</li>
 *   <li>그 밖              프런트 앱. 파일이 없으면 index.html (SPA)</li>
 * </ul>
 */
@Configuration
public class StaticResourceConfig implements WebMvcConfigurer {
    private static final CacheControl IMMUTABLE = CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
    private final AppProperties props;

    public StaticResourceConfig(AppProperties props) {
        this.props = props;
    }

    /** 파일 이름·크기·수정 시각으로 만든 약한 ETag (큰 파일을 읽지 않고 계산) */
    static final Function<Resource, String> ETAG = r -> {
        try {
            return "W/\"" + Long.toHexString(r.contentLength()) + "-" + Long.toHexString(r.lastModified()) + "\"";
        } catch (IOException e) {
            return null;
        }
    };

    private String dir(String base, String sub) {
        return Path.of(base, sub).toAbsolutePath().toUri().toString();
    }

    private void etag(ResourceHandlerRegistration r) {
        r.setEtagGenerator(ETAG);
        r.setUseLastModified(true);
    }

    /** 빈 경로("/")는 리소스 처리기가 거절하므로 index.html 로 넘긴다 */
    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addViewController("/").setViewName("forward:/index.html");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        etag(registry.addResourceHandler("/models/**")
                .addResourceLocations(dir(props.artifactsDir(), "model/"))
                .setCacheControl(IMMUTABLE));
        etag(registry.addResourceHandler("/data/**")
                .addResourceLocations(dir(props.artifactsDir(), "data/"))
                .setCacheControl(CacheControl.noCache()));
        etag(registry.addResourceHandler("/ort/**")
                .addResourceLocations(dir(props.staticDir(), "ort/"))
                .setCacheControl(IMMUTABLE));
        etag(registry.addResourceHandler("/_app/immutable/**")
                .addResourceLocations(dir(props.staticDir(), "_app/immutable/"))
                .setCacheControl(IMMUTABLE));
        // 앱(SPA): 있는 파일이면 그대로, 없으면 index.html
        ResourceHandlerRegistration app = registry.addResourceHandler("/**")
                .addResourceLocations(dir(props.staticDir(), ""))
                .setCacheControl(CacheControl.noCache());
        etag(app);
        app.resourceChain(true).addResolver(new PathResourceResolver() {
            @Override
            protected Resource getResource(String path, Resource location) throws IOException {
                if (path.startsWith("api/")) return null;
                Resource r = location.createRelative(path);
                if (!path.isEmpty() && r.exists() && r.isReadable() && r.isFile() && !r.getFile().isDirectory()) return r;
                if (path.contains(".") && !path.endsWith(".html")) return null; // 없는 파일은 404
                Resource index = new FileSystemResource(Path.of(props.staticDir(), "index.html"));
                return index.exists() ? index : null;
            }
        });
    }
}

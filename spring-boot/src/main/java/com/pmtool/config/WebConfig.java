package com.pmtool.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.time.Duration;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    /** 개발/운영 공통 CORS — 배포 시 origins 를 실제 도메인으로 좁힐 것 */
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns("*")
                .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
                .allowedHeaders("*")
                .allowCredentials(true)
                .maxAge(3600);
    }

    /**
     * SPA deep-link fallback.
     * React Router(BrowserRouter) 의 /tasks, /workers, /analytics 등
     * 클라이언트 라우트에 브라우저가 새로고침 또는 직접 접근해도
     * Spring 이 404 대신 index.html 을 서빙하도록 포워드.
     *
     *  /api/**, /actuator/**, 정적 자산(/assets/**), 점(.) 포함 파일은 제외.
     */
    /**
     * Hashed static assets (vite output: /assets/index-XXXX.js 등) — 1 년 immutable 캐시
     * 빌드마다 파일명 해시가 바뀌므로 안전. index.html 은 기본 정책(no-cache 비슷) 유지.
     */
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/assets/**")
                .addResourceLocations("classpath:/static/assets/")
                .setCacheControl(CacheControl.maxAge(Duration.ofDays(365)).immutable());
        // [v0.9.7_144] index.html 은 brand-new 마다 다른 bundle hash 를 참조 → no-cache 강제.
        //   기본 정적 리소스 서빙은 Cache-Control 미설정 → 브라우저 heuristic 캐시 발생 → 옛 bundle hash 참조 버그.
        registry.addResourceHandler("/index.html")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(CacheControl.noCache().mustRevalidate());
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addViewController("/").setViewName("forward:/index.html");
        registry.addViewController("/{path:[^\\.]*}").setViewName("forward:/index.html");
        registry.addViewController("/{path:^(?!api|actuator|assets).*}/**/{sub:[^\\.]*}")
                .setViewName("forward:/index.html");
    }
}

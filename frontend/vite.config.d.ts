/**
 * Vite 설정
 *  - 빌드 산출물은 spring-boot 의 static 디렉터리로 직접 배포
 *  - dev 모드에서는 /api 호출을 스프링부트(8765)로 프록시
 */
declare const _default: import("vite").UserConfig;
export default _default;

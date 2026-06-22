package com.pmtool.controller;

import com.pmtool.service.PresenceService;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/presence")
@EnableScheduling
public class PresenceController {

    private final PresenceService service;

    public PresenceController(PresenceService service) { this.service = service; }

    /** SSE 스트림 — 접속 직후 1회 + 이후 변경 시 presence 이벤트 수신 */
    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        return service.subscribe();
    }

    /**
     * heartbeat — 부분 업데이트.
     *   필드가 JSON 본문에 **없으면** 기존 값 유지
     *   필드가 **명시적으로 `null`** 이면 해당 값을 비움 (예: 페이지 이탈 시 taskId 해제)
     */
    @PostMapping("/heartbeat")
    public Map<String, Object> heartbeat(@RequestBody Map<String, Object> body) {
        Integer userId   = body.get("userId")   == null ? null : ((Number) body.get("userId")).intValue();
        String  userName = body.get("userName") == null ? null : String.valueOf(body.get("userName"));
        String  mode     = body.get("mode")     == null ? null : String.valueOf(body.get("mode"));
        boolean taskIdPresent    = body.containsKey("taskId");
        boolean articleIdPresent = body.containsKey("articleId");
        Integer taskId    = taskIdPresent    && body.get("taskId")    != null ? ((Number) body.get("taskId")).intValue() : null;
        Integer articleId = articleIdPresent && body.get("articleId") != null ? ((Number) body.get("articleId")).intValue() : null;
        service.heartbeat(userId, userName, taskId, taskIdPresent, mode, articleId, articleIdPresent);
        return Map.of("ok", true);
    }

    /** 페이지 이탈/로그아웃 시 즉시 제거 */
    @PostMapping("/leave")
    public Map<String, Object> leave(@RequestBody Map<String, Object> body) {
        Integer userId = body.get("userId") == null ? null : ((Number) body.get("userId")).intValue();
        service.leave(userId);
        return Map.of("ok", true);
    }

    /** 관리/디버깅용 — 현재 스냅샷 REST 조회 */
    @GetMapping("/snapshot")
    public List<PresenceService.Entry> snapshot() {
        return service.snapshot();
    }

    /** 10초마다 만료 청소 + 30초마다 전체 스냅샷 강제 브로드캐스트(구독자 동기화 보정) */
    @Scheduled(fixedDelay = 10_000)
    public void sweep() { service.sweep(); }

    @Scheduled(fixedDelay = 30_000)
    public void periodicBroadcast() { service.forceBroadcast(); }
}

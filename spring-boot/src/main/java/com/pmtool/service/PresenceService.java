package com.pmtool.service;

import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * 단순 인메모리 presence(현재 접속 사용자 + 어느 자원을 보고/편집 중인지) 서비스.
 * - heartbeat 로 갱신, 30초 이상 미갱신 시 자동 만료
 * - 변경 발생 시 SSE 로 전체 구독자에게 브로드캐스트
 * - 단일 인스턴스 기준 (멀티 인스턴스 배포 시 Redis/pubsub 로 확장 필요)
 */
@Service
public class PresenceService {

    public record Entry(
        Integer userId, String userName,
        Integer taskId, String mode,           // "view" | "edit"
        Integer articleId,                     // 기술자료 작업자 표시 확장용 (현재는 task 만)
        long lastSeenMs
    ) {}

    private final Map<Integer, Entry> byUserId = new ConcurrentHashMap<>();
    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    private static final long EXPIRE_MS = 90_000; // 탭 백그라운드 throttle 내성을 위해 넉넉히

    public SseEmitter subscribe() {
        SseEmitter em = new SseEmitter(0L); // no timeout
        emitters.add(em);
        em.onCompletion(() -> emitters.remove(em));
        em.onTimeout(() -> emitters.remove(em));
        em.onError((t) -> emitters.remove(em));
        // 연결 직후 현재 스냅샷 1회 송신
        try { em.send(SseEmitter.event().name("presence").data(snapshot())); }
        catch (IOException e) { emitters.remove(em); }
        return em;
    }

    /**
     * heartbeat — 부분 업데이트(merge).
     *   `taskIdPresent`/`articleIdPresent` == false  → 기존 값 유지
     *   `taskIdPresent`/`articleIdPresent` == true   → 값 그대로 설정 (null 포함 → 비움)
     */
    public void heartbeat(Integer userId, String userName,
                          Integer taskId, boolean taskIdPresent,
                          String mode,
                          Integer articleId, boolean articleIdPresent) {
        if (userId == null) return;
        Entry prev = byUserId.get(userId);
        Integer mergedTaskId    = taskIdPresent    ? taskId    : (prev != null ? prev.taskId()    : null);
        Integer mergedArticleId = articleIdPresent ? articleId : (prev != null ? prev.articleId() : null);
        String  mergedMode      = mode      != null ? mode      : (prev != null ? prev.mode()      : "view");
        String  mergedName      = userName  != null ? userName  : (prev != null ? prev.userName()  : "#" + userId);
        Entry next = new Entry(userId, mergedName, mergedTaskId, mergedMode, mergedArticleId,
            Instant.now().toEpochMilli());
        byUserId.put(userId, next);
        if (prev == null || !Objects.equals(prev.taskId(), next.taskId())
                || !Objects.equals(prev.articleId(), next.articleId())
                || !Objects.equals(prev.mode(), next.mode())) {
            broadcast();
        }
    }

    public void leave(Integer userId) {
        if (userId == null) return;
        if (byUserId.remove(userId) != null) broadcast();
    }

    public List<Entry> snapshot() {
        long cutoff = Instant.now().toEpochMilli() - EXPIRE_MS;
        return byUserId.values().stream().filter(e -> e.lastSeenMs() >= cutoff).toList();
    }

    /** Spring 스케줄러에서 주기 호출 — 만료 청소 */
    public void sweep() {
        long cutoff = Instant.now().toEpochMilli() - EXPIRE_MS;
        boolean changed = byUserId.entrySet().removeIf(e -> e.getValue().lastSeenMs() < cutoff);
        if (changed) broadcast();
    }

    /** 주기 동기화용 — 강제로 현재 스냅샷을 모든 구독자에게 푸시 */
    public void forceBroadcast() { broadcast(); }

    private void broadcast() {
        var snap = snapshot();
        List<SseEmitter> dead = new ArrayList<>();
        for (SseEmitter em : emitters) {
            try { em.send(SseEmitter.event().name("presence").data(snap)); }
            catch (Exception e) { dead.add(em); }
        }
        emitters.removeAll(dead);
    }
}

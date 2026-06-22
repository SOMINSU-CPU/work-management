package com.pmtool.schedule;

import com.pmtool.repository.TaskProgressHistoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import jakarta.annotation.PostConstruct;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * 변경이력(task_progress_history) 보관 정책 — 기본 60일
 * - 매일 03:10 KST 실행 (하루 1회)
 * - 애플리케이션 기동 직후에도 1회 실행해 누적분 즉시 정리
 * - 보관일은 application property `pmtool.history.retentionDays` 로 조정 (기본 60)
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class TaskHistoryRetentionJob {

    private final TaskProgressHistoryRepository historyRepo;

    @Value("${pmtool.history.retentionDays:60}")
    private int retentionDays;

    @PostConstruct
    public void onStartup() {
        try {
            purgeOnce("startup");
        } catch (Exception e) {
            log.warn("history retention startup purge failed: {}", e.getMessage());
        }
    }

    /** 매일 03:10 KST */
    @Scheduled(cron = "0 10 3 * * *", zone = "Asia/Seoul")
    public void daily() {
        purgeOnce("daily-cron");
    }

    private void purgeOnce(String trigger) {
        Instant cutoff = Instant.now().minus(retentionDays, ChronoUnit.DAYS);
        int deleted = historyRepo.deleteByChangedAtBefore(cutoff);
        if (deleted > 0) {
            log.info("[history-retention] {} — purged {} rows older than {} ({} days)",
                trigger, deleted, cutoff, retentionDays);
        } else {
            log.debug("[history-retention] {} — nothing to purge (cutoff={})", trigger, cutoff);
        }
    }
}

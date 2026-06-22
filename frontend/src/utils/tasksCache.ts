/**
 * 작업 목록 IndexedDB 캐시 — Stale-While-Revalidate 패턴.
 * - 첫 진입: 캐시 hit 시 즉시 setTasks → 첫 paint 빠름
 * - 백그라운드: 서버 fetch → 응답 도착 시 캐시 + state 갱신
 * - 캐시 무효화: 서버 version (latestVersion) 변경 시 stale 처리 (force fetch)
 *
 * 캐시 키: filter JSON 직렬화 + userId (사용자별 권한 다름)
 */

import type { Task, TaskListResponse } from '../api/types';

const DB_NAME = 'pmtool_cache_v1';
const STORE = 'tasks_list';
const STORE_AUX = 'aux_data'; // workers / summary / orgs 등 보조 데이터
// [v0.9.7_132] DB_VERSION 3 — Task DTO 에 nameColor / hasDesc 등 새 필드 추가됨.
//   기존 캐시(이전 스키마)는 onupgradeneeded 에서 stores 비워 자동 무효화.
const DB_VERSION = 3;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // [v0.9.7_132] 기존 stores 가 있으면 제거 후 재생성 → 이전 스키마 캐시 자동 폐기
      if (db.objectStoreNames.contains(STORE)) {
        db.deleteObjectStore(STORE);
      }
      if (db.objectStoreNames.contains(STORE_AUX)) {
        db.deleteObjectStore(STORE_AUX);
      }
      db.createObjectStore(STORE, { keyPath: 'key' });
      db.createObjectStore(STORE_AUX, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** 보조 데이터(workers/summary/orgs/dashboard 등) SWR 캐시 — TTL 기반 */
export interface AuxCacheEntry<T = unknown> {
  key: string;
  cachedAt: number;
  data: T;
}

export async function loadAux<T = unknown>(key: string): Promise<AuxCacheEntry<T> | null> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_AUX, 'readonly');
      const req = tx.objectStore(STORE_AUX).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch { return null; }
}

export async function saveAux<T = unknown>(key: string, data: T): Promise<void> {
  try {
    const db = await openDb();
    const entry: AuxCacheEntry<T> = { key, cachedAt: Date.now(), data };
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_AUX, 'readwrite');
      tx.objectStore(STORE_AUX).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* noop */ }
}

/**
 * SWR for generic data (workers/summary/orgs).
 * - 캐시 hit 즉시 onData(cached)
 * - 백그라운드 fresh fetch → 데이터 변경 시에만 onData(fresh)
 * - TTL 기반 (기본 30분); 만료된 캐시도 즉시 표시 후 갱신
 */
export async function withAuxSWR<T>(opts: {
  key: string;
  fetchFn: () => Promise<T>;
  onData: (data: T, fromCache: boolean) => void;
  /** 캐시 데이터 == fresh 데이터 비교 (deep diff 회피용 가벼운 비교). default: JSON.stringify 길이 비교 */
  isSame?: (a: T, b: T) => boolean;
}): Promise<void> {
  const cached = await loadAux<T>(opts.key);
  if (cached) {
    opts.onData(cached.data, true);
  }
  try {
    const fresh = await opts.fetchFn();
    const same = cached && (
      opts.isSame
        ? opts.isSame(cached.data, fresh)
        : (JSON.stringify(cached.data).length === JSON.stringify(fresh).length
            && JSON.stringify(cached.data) === JSON.stringify(fresh))
    );
    if (!same) {
      opts.onData(fresh, false);
    }
    void saveAux(opts.key, fresh);
  } catch { /* fetch 실패 시 cache 유지 */ }
}

export interface CachedTasks {
  key: string;
  version: string;       // 서버 latestVersion 시점
  cachedAt: number;      // ms
  items: Task[];
  total: number;
}

export async function loadCache(key: string): Promise<CachedTasks | null> {
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch { return null; }
}

export async function saveCache(key: string, version: string, response: TaskListResponse): Promise<void> {
  try {
    const db = await openDb();
    const entry: CachedTasks = {
      key,
      version,
      cachedAt: Date.now(),
      items: response.items,
      total: response.total ?? response.items.length,
    };
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch { /* noop */ }
}

/** 캐시 키 빌더 — filter + userId 로 사용자/필터별 격리 */
export function makeCacheKey(filter: unknown, userId: number | undefined): string {
  return `u${userId ?? 'anon'}::${JSON.stringify(filter)}`;
}

/** 캐시 TTL 초과 또는 버전 불일치 시 stale */
export function isStale(cached: CachedTasks, currentVersion: string | null, maxAgeMs = 30 * 60 * 1000): boolean {
  if (!cached) return true;
  if (currentVersion && cached.version !== currentVersion) return true;
  if (Date.now() - cached.cachedAt > maxAgeMs) return true;
  return false;
}

/**
 * SWR 패턴 통합 헬퍼 — 페이지에서 한 줄로 캐시 + fetch 적용.
 * @param filter listAll 에 전달할 필터
 * @param userId 사용자 ID (캐시 키 격리)
 * @param fetchFn 실제 서버 fetch (async () => Task[])
 * @param onData 데이터 도착 시 호출 (캐시 hit 1회 + fresh fetch 1회 총 2번 호출 가능)
 * @param versionFn server version 조회 함수 (optional, 없으면 TTL 만으로 stale 판정)
 * @returns Promise<void> — fresh fetch 완료 시 resolve
 */
export async function withTasksSWR(opts: {
  filter: unknown;
  userId: number | undefined;
  fetchFn: () => Promise<TaskListResponse>;
  onData: (items: Task[], fromCache: boolean) => void;
  versionFn?: () => Promise<string | null>;
}): Promise<void> {
  const { filter, userId, fetchFn, onData, versionFn } = opts;
  const key = makeCacheKey(filter, userId);
  // 1) 캐시 hit 즉시 onData (cache)
  const cached = await loadCache(key);
  if (cached && cached.items.length > 0) {
    onData(cached.items, true);
  }
  // 2) 서버 version 먼저 체크 — 캐시와 동일하면 fresh fetch skip (불필요 재렌더 방지)
  if (cached && versionFn) {
    try {
      const currentVer = await versionFn();
      if (currentVer && cached.version === currentVer) {
        // version 동일 → 데이터 변경 없음 → fetch skip
        return;
      }
    } catch { /* version 조회 실패 시 fetch 진행 */ }
  }
  // 3) 캐시 miss 또는 version 변경 → 실제 fetch
  const [r, ver] = await Promise.all([
    fetchFn(),
    versionFn ? versionFn().catch(() => null) : Promise.resolve(null),
  ]);
  // [v0.9.7_132] id 만 비교하던 same 최적화 제거 — 중간 row 의 비-id 필드(nameColor 등) 변경 미반영 버그 수정
  //   fetch 가 일어난 시점에는 어떤 변경이든 발생한 것으로 간주 → 항상 onData 호출.
  onData(r.items, false);
  // 4) cache 갱신 (background)
  void saveCache(key, ver ?? '', r);
}

// 원천별 정규화: CISA KEV(Known Exploited Vulnerabilities) 카탈로그 원본 → 정규화된 조회 한 건.
// 추적하는 값은 하나 — "실제 공격에 쓰인 것으로 확인된 취약점의 누적 건수".
import { kstDate, RECORD_TIMEZONE } from './core.mjs';

export const SIGNAL_ID = 'cisa-kev-count';
export const UNIT = '건';
export const SOURCES = Object.freeze([
  { name: 'CISA KEV 카탈로그 (cisa.gov)', url: 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json' },
  { name: 'CISA KEV 카탈로그 (CISA 공식 GitHub 미러)', url: 'https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json' }
]);
/** 브라우저의 "지금 원천 확인"은 교차 출처 요청을 허용하는 공식 미러만 쓴다. */
export const BROWSER_SOURCE = SOURCES[1];

const CVE_RE = /^CVE-\d{4}-\d{4,}$/;
const short = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');

/**
 * KEV 원본(JSON으로 읽은 객체)을 정규화한다. 형식이 약속과 다르면 던진다 → 호출한 쪽이 schema_error로 기록.
 * 방어적 검사: count가 정수인지, 실제 목록 길이와 같은지, 항목 ID가 CVE 형식이고 겹치지 않는지.
 * 돌려주는 값: { reading(9개 키), evidence(원본 발췌), ids(이번 원본의 CVE ID 전체) }
 */
export function normalizeKev(raw, { source, fetchedAt, previousIds = null, rawSha256 = null, rawBytes = null }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('KEV 원본이 객체가 아님');
  if (!Number.isInteger(raw.count) || raw.count < 0) throw new TypeError('count가 0 이상의 정수가 아님');
  if (!Array.isArray(raw.vulnerabilities)) throw new TypeError('vulnerabilities가 배열이 아님');
  if (raw.vulnerabilities.length !== raw.count) throw new TypeError(`count(${raw.count})와 목록 길이(${raw.vulnerabilities.length})가 다름`);
  if (typeof raw.dateReleased !== 'string' || Number.isNaN(new Date(raw.dateReleased).getTime())) throw new TypeError('dateReleased가 시각 형식이 아님');
  const ids = [];
  const seen = new Set();
  for (const v of raw.vulnerabilities) {
    if (!v || typeof v.cveID !== 'string' || !CVE_RE.test(v.cveID)) throw new TypeError('항목의 cveID 형식이 다름');
    if (seen.has(v.cveID)) throw new TypeError(`cveID 중복: ${v.cveID}`);
    seen.add(v.cveID);
    ids.push(v.cveID);
  }
  const reading = {
    signal_id: SIGNAL_ID,
    normalized_value: raw.count,
    unit: UNIT,
    source_name: source.name,
    source_url: source.url,
    source_time: new Date(raw.dateReleased).toISOString(),
    fetched_at: fetchedAt,
    record_timezone: RECORD_TIMEZONE,
    record_date: kstDate(fetchedAt)
  };
  // 전날 기록에 없던 항목 = 새로 확인된 "창". 숫자(+N)가 무엇인지 설명하는 맥락이며, 변화값 자체는 저장된 두 값으로만 계산한다.
  const brief = (v) => ({
    cveID: v.cveID, vendorProject: short(v.vendorProject, 60), product: short(v.product, 80),
    vulnerabilityName: short(v.vulnerabilityName, 140), dateAdded: short(v.dateAdded, 10),
    ransomware: short(v.knownRansomwareCampaignUse, 12)
  });
  // 가장 최근에 등재된 항목 몇 건(첫날처럼 비교할 전날 기록이 없을 때도 "지금 날아온 창"을 보여 주기 위한 맥락).
  const latest = [...raw.vulnerabilities].sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded))).slice(0, 5).map(brief);
  let added = null, removedCount = null;
  if (previousIds) {
    const prev = new Set(previousIds);
    added = raw.vulnerabilities.filter((v) => !prev.has(v.cveID)).map(brief);
    removedCount = previousIds.filter((id) => !seen.has(id)).length;
  }
  const evidence = {
    raw_excerpt: {
      title: short(raw.title, 120), catalogVersion: short(String(raw.catalogVersion ?? ''), 40),
      dateReleased: raw.dateReleased, count: raw.count, vulnerabilities_length: raw.vulnerabilities.length
    },
    raw_sha256: rawSha256, raw_bytes: rawBytes,
    added, removed_count: removedCount, latest
  };
  return { reading, evidence, ids };
}

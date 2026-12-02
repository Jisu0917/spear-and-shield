// 창과 방패 스튜디오 — 공개 전 점검(DLP: 정보 유출 방지)
//
// 카드를 내보내기 전에, 사람이 적어 넣은 글자(태그·문구·보조 문구·템플릿 이름)에서
// 개인정보와 비밀값 패턴을 찾는다. 그림 속 글자는 읽지 않는다(글자 인식은 하지 않음).
// 찾은 값은 화면·로그 어디에도 원문 그대로 남기지 않고 가린 형태(mask)로만 다룬다.
// 순수 함수만 있다 — Node에서 그대로 단위 검사한다.

const luhn = d => {
  let s = 0, alt = false;
  for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; }
  return s % 10 === 0;
};
// 주민등록번호: 월·일 범위와 끝자리 검증 숫자가 맞을 때만 (주문번호 같은 13자리 숫자를 잘못 잡지 않게)
const rrnOk = d => {
  if (d.length !== 13) return false;
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let s = 0; for (let i = 0; i < 12; i++) s += +d[i] * w[i];
  const m = +d.slice(2, 4), day = +d.slice(4, 6);
  return m >= 1 && m <= 12 && day >= 1 && day <= 31 && (11 - (s % 11)) % 10 === +d[12];
};

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
export function ipClass(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 10 && b === 66) return 'lab';                                      // 창과 방패 실습 대역
  if ((a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return 'doc'; // RFC 5737 문서용 예시
  if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';
  return 'public';
}
const IP_LABEL = { lab: '실습 대역(10.66.0.0/16) — 안내만', doc: '문서용 예시 대역 — 안내만', private: '내부망 주소', public: '공인 IP' };
const IP_SEV = { lab: 'info', doc: 'info', private: 'med', public: 'high' };

export const DLP_RULES = [
  { id: 'D-01', name: 'IPv4 주소', re: new RegExp(`(?<![\\d.])${OCTET}(?:\\.${OCTET}){3}(?![\\d.])`, 'g'), sev: m => IP_SEV[ipClass(m)], note: m => IP_LABEL[ipClass(m)] },
  { id: 'D-02', name: '이메일 주소', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  { id: 'D-03', name: '전화번호', re: /(?<!\d)(?:01[016789]|0(?:2|[3-6][1-5]|70))[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g },
  { id: 'D-04', name: '주민등록번호', re: /(?<!\d)\d{6}[- ]?[1-4]\d{6}(?!\d)/g, check: m => rrnOk(m.replace(/\D/g, '')) },
  { id: 'D-05', name: '카드 번호', re: /(?<!\d)(?:\d[ -]?){13,19}(?!\d)/g, check: m => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19 && luhn(d); } },
  { id: 'D-06', name: 'AWS 액세스 키', re: /(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])/g },
  { id: 'D-07', name: 'JWT 토큰', re: /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { id: 'D-08', name: '개인 키 블록', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g },
  { id: 'D-09', name: 'API 토큰', re: /(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,})/g },
  { id: 'D-10', name: '비밀번호 표기', re: /(?:password|passwd|pwd|pass|비밀번호|비번|암호)\s*[:=]\s*\S{3,}/gi }
];

/** 앞뒤 두 글자만 남기고 가린다. 원문 길이도 다 드러나지 않게 가운데는 최대 12개 별표. */
export function mask(s) {
  const t = Array.from(String(s));
  if (t.length <= 4) return '*'.repeat(t.length);
  return t.slice(0, 2).join('') + '*'.repeat(Math.min(t.length - 4, 12)) + t.slice(-2).join('');
}

/**
 * @param {Record<string,string>} fields  { '문구': '...', '태그': '...' } 처럼 사람이 읽는 칸 이름 → 글자
 * @returns {{rule,name,field,sev,note,masked}[]}  sev: high · med · info (info는 안내만, 저장을 막지 않음)
 */
export function scanFields(fields) {
  const out = [];
  for (const [field, text] of Object.entries(fields)) {
    if (typeof text !== 'string' || !text) continue;
    for (const r of DLP_RULES) {
      for (const m of text.matchAll(r.re)) {
        if (r.check && !r.check(m[0])) continue;
        out.push({ rule: r.id, name: r.name, field, sev: r.sev ? r.sev(m[0]) : 'high', note: r.note ? r.note(m[0]) : '', masked: mask(m[0]) });
      }
    }
  }
  return out;
}

export const blocking = findings => findings.filter(f => f.sev !== 'info');
export const summarize = findings => findings.map(f => `${f.rule} ${f.name} ${f.masked} (${f.field})`).join(' · ');

// 공개 전 점검(DLP) 단위 검사 — 브라우저 없이:  node --test studio/test/*.test.mjs
// 모든 값은 가짜다(테스트용 카드 번호 · AWS 문서 예시 키 · 검증 숫자만 맞춘 주민번호 등).
import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFields, blocking, mask, ipClass, summarize } from '../js/dlp.js';

const SHOULD_FIND = [
  ['공인 IP', '공격 대상 8.8.8.8 확인', 'D-01', 'high'], ['내부망 IP', 'db는 192.168.0.12', 'D-01', 'med'], ['실습 대역(안내만)', 'ubuntu-arena 10.66.1.100', 'D-01', 'info'],
  ['문서용 예시 IP(안내만)', '예: 203.0.113.7', 'D-01', 'info'],
  ['이메일', '연락 test.user@example.com', 'D-02', 'high'], ['휴대폰', '010-1234-5678로', 'D-03', 'high'], ['휴대폰 붙여 씀', '01012345678', 'D-03', 'high'], ['서울 번호', '02-123-4567', 'D-03', 'high'],
  ['주민번호(검증 숫자만 맞춘 가짜)', '900101-1234568', 'D-04', 'high'], ['카드(Luhn 테스트 번호)', '4111 1111 1111 1111', 'D-05', 'high'],
  ['AWS 문서 예시 키', 'AKIAIOSFODNN7EXAMPLE', 'D-06', 'high'], ['JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcdefghijkl', 'D-07', 'high'],
  ['개인 키', '-----BEGIN OPENSSH PRIVATE KEY-----', 'D-08', 'high'], ['GitHub 토큰', 'ghp_' + 'a'.repeat(36), 'D-09', 'high'],
  ['비밀번호 표기', 'admin 비밀번호: test1234', 'D-10', 'high'], ['password=', 'password=hunter2', 'D-10', 'high']
];
const SHOULD_PASS = [
  '웹 입력을 통한\n서버 명령 실행', '경로 B · T1190 · T1059.004 · 초기 침투', 'OpenSSH 7.6p1 Ubuntu', 'Apache httpd 2.4.29', 'BIND 9.11 (AXFR 거부)',
  'nmap -sV ubuntu-arena', '22/tcp open ssh', 'CVE-2017-7494', '소요 3분 12초 · 2026-12-02', '버전 1.2.3', '1080×1350px', '창이 성문을 두드리면 방패는 로그를 읽는다.',
  '주문번호 900101-1234567', '1234 5678 9012 3456', 'TRAPPED · 미끼 탐지', '#record=eyJ2IjoxLCJhdCI6MTc5', '비밀번호를 바꾸세요', 'MySQL 5.7.33 · db-backup', '포트 3306, 8080, 443',
  '가장자리와 줄바꿈을 확인하는 검사용 문구입니다 EDGE-CHECK 1234567890'
];

for (const [name, text, rule, sev] of SHOULD_FIND) {
  test(`찾아야 함: ${name}`, () => {
    const f = scanFields({ '문구': text }).find(x => x.rule === rule);
    assert.ok(f, JSON.stringify(scanFields({ '문구': text })));
    assert.equal(f.sev, sev);
    assert.equal(f.field, '문구');
  });
}
test('잘못 잡으면 안 됨: 평범한 보안 문구 20종', () => {
  for (const text of SHOULD_PASS) assert.deepEqual(blocking(scanFields({ '문구': text })), [], text);
});
test('결과와 요약 어디에도 원문 값이 남지 않는다', () => {
  const secrets = ['010-1234-5678', 'test.user@example.com', 'AKIAIOSFODNN7EXAMPLE', '8.8.8.8', 'hunter2'];
  const found = scanFields({ '문구': secrets.join(' / ').replace('hunter2', 'password=hunter2') });
  const dump = JSON.stringify(found) + summarize(found);
  for (const s of secrets) assert.ok(!dump.includes(s), s);
  assert.equal(found.length, 5);
});
test('가리기: 앞뒤 두 글자만, 가운데 별표는 최대 12개', () => {
  assert.equal(mask('010-1234-5678'), '01*********78');
  assert.equal(mask('abc'), '***');
  assert.equal(mask('A'.repeat(40)), 'AA' + '*'.repeat(12) + 'AA');
});
test('IP 분류: 실습 · 예시 · 내부망 · 공인', () => {
  assert.equal(ipClass('10.66.10.20'), 'lab'); assert.equal(ipClass('198.51.100.9'), 'doc');
  assert.equal(ipClass('172.20.0.1'), 'private'); assert.equal(ipClass('172.32.0.1'), 'public');
  assert.equal(ipClass('127.0.0.1'), 'private'); assert.equal(ipClass('1.1.1.1'), 'public');
});
test('여러 칸을 함께 검사하고 칸 이름을 돌려준다', () => {
  const f = scanFields({ '태그': '8.8.8.8', '보조 문구': '연락 a.b@example.com', '빈 칸': '' });
  assert.deepEqual(f.map(x => x.field).sort(), ['보조 문구', '태그']);
});

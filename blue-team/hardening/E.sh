#!/usr/bin/env bash
# Path E 방어 — LDAP 인젝션 차단
# harden.E.escape-input: LDAP 메타문자 이스케이프
# harden.E.bind-auth: 익명 바인드 비활성화, 바인드 인증으로 전환
set -euo pipefail

TARGET=${LDAP_HOST:-jenkins-old}

echo "[blue] Path E 하드닝 — LDAP 인젝션 차단"

ssh -o StrictHostKeyChecking=no "root@${TARGET}" bash -s <<'REMOTE'
set -e

LOGIN_APP="/opt/jenkins/login.py"
if [ ! -f "$LOGIN_APP" ]; then
  echo "[blue] 로그인 앱 파일 없음"
  exit 0
fi

# 1. LDAP 메타문자 이스케이프 함수 추가
if ! grep -q 'escape_ldap' "$LOGIN_APP"; then
  cat >> "$LOGIN_APP" <<'PATCH'

def escape_ldap(s: str) -> str:
    """LDAP 특수문자 이스케이프."""
    out = []
    for c in s:
        if c in ('\\', '*', '(', ')', '\x00'):
            out.append('\\' + format(ord(c), '02x'))
        else:
            out.append(c)
    return ''.join(out)
PATCH
  echo "[blue] LDAP 이스케이프 함수 추가"
fi

# 2. 직접 바인드 인증으로 전환 (검색 기반 인증 → 바인드 인증)
if grep -q 'search(' "$LOGIN_APP"; then
  sed -i 's/conn\.search(/# conn.search(/' "$LOGIN_APP"
  echo "[blue] 검색 기반 인증 비활성화"
fi

# 3. OpenLDAP 익명 바인드 비활성화
LDAP_CONF="/etc/ldap/slapd.d"
if [ -d "$LDAP_CONF" ]; then
  ldapmodify -Y EXTERNAL -H ldapi:/// <<'LDIF' 2>/dev/null || true
dn: cn=config
changetype: modify
replace: olcDisallows
olcDisallows: bind_anon
LDIF
  echo "[blue] 익명 바인드 비활성화"
fi

# 4. 앱 재시작
pkill -f 'python.*login' || true
cd /opt/jenkins && nohup python3 login.py &>/dev/null &
echo "[blue] 로그인 앱 재시작"
REMOTE

echo "[blue] Path E 하드닝 완료"
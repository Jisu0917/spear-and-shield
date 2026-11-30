#!/usr/bin/env bash
set -e

echo "FLAG{ldap_injection_bypass}" > /root/flag.txt
chmod 600 /root/flag.txt

# LDAP 초기화
echo "[jenkins-old] initializing OpenLDAP"
service slapd start 2>/dev/null || slapd -h "ldap:///" &
sleep 2

# 가짜 사용자 추가
ldapadd -x -D "cn=admin,dc=arena,dc=lab" -w admin_pass -H ldap://localhost <<'LDIF' 2>/dev/null || true
dn: dc=arena,dc=lab
objectClass: top
objectClass: dcObject
objectClass: organization
o: Arena Lab
dc: arena

dn: cn=admin,dc=arena,dc=lab
objectClass: organizationalRole
cn: admin
description: LDAP administrator
LDIF

echo "[jenkins-old] starting login app on :8080"
cd /opt/jenkins && python3 login.py

# 취약점 카탈로그 (VULN-CATALOG)

> 🚧 Phase 0 작성 예정 — 서로 독립적인 침투 경로를 여러 겹 정의한다.

| 경로 | 취약점 | 단계 | ATT&CK | 수비 대응 (하드닝) | 연계 미끼 |
|---|---|---|---|---|---|
| A | (예) 약한 SSH 비밀번호 | Initial Access | T1110 | 비밀번호 정책 · fail2ban | HT-06 |
| B | (예) 웹앱 RCE | Initial Access | T1190 | 패치 · WAF | HT-02, HT-04 |
| C | (예) sudo 오설정 | Privilege Escalation | T1548.003 | sudoers 정리 | HT-03 |

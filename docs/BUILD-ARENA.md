# ubuntu-arena 구축 가이드 — Path B (웹 명령 주입)

> 이 문서는 **내일(12/1) 바로 따라할 수 있는 step-by-step 가이드**다.
> 근거: `catalog/paths/B.yaml`, `catalog/decoys/HT-02.yaml`, `catalog/decoys/HT-04.yaml`, `docs/DESIGN.md §2`

---

## 사전 준비

| 항목 | 최소 요구 |
|---|---|
| Docker Engine | 24.0+ (`docker compose` V2 내장) |
| 호스트 RAM | 4 GB (컨테이너 5~6개 동시 가동) |
| 호스트 디스크 | 5 GB 여유 |
| Git clone | `spear-and-shield` 저장소 최신 main |

```bash
docker --version          # Docker version 24.x 이상 확인
docker compose version    # Docker Compose version v2.x 확인
```

---

## 1단계: ubuntu-arena Dockerfile 수정

현재 `arena/vulns/A/Dockerfile`은 Path A(SSH 무차별 대입)만 지원한다.
Path B를 함께 돌리려면 웹 서버 + 로그 수집 패키지를 추가한다.

### 1.1 Dockerfile 수정 (`arena/vulns/A/Dockerfile`)

> ubuntu-arena의 Dockerfile은 `arena/vulns/A/`에 있고, docker-compose.yml의 `build.context`가 여기를 가리킨다.

```dockerfile
FROM ubuntu:22.04

RUN apt-get update && \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      openssh-server sudo \
      python3 python3-pip \
      snoopy \
      rsyslog \
      curl dnsutils iputils-ping net-tools && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /run/sshd

# --- Path A: SSH 취약 계정 ---
RUN useradd -m -s /bin/bash deploy && \
    echo 'deploy:password123' | chpasswd && \
    usermod -aG sudo deploy

RUN sed -i 's/^#PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \
    sed -i 's/^PasswordAuthentication no/PasswordAuthentication yes/' /etc/ssh/sshd_config && \
    echo "PermitRootLogin no" >> /etc/ssh/sshd_config

# --- snoopy 로깅 (exec 로그) ---
# snoopy는 설치 시 자동으로 /etc/ld.so.preload에 등록된다.
# 로그는 /var/log/snoopy.log에 기록된다.

# --- 웹 디렉토리 준비 ---
RUN mkdir -p /var/www/html /opt/webapp

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 22 8080 80
CMD ["/entrypoint.sh"]
```

### 1.2 entrypoint.sh 수정 (`arena/vulns/A/entrypoint.sh`)

```bash
#!/bin/bash
set -e

# 깃발 배치
NONCE="${FLAG_NONCE:-$(head -c 16 /dev/urandom | xxd -p)}"
echo "$NONCE" > /root/flag.txt
chmod 600 /root/flag.txt
echo "[arena] flag nonce written"

# rsyslog 시작 (auth.log, syslog 수집)
rsyslogd

# sshd 시작 (백그라운드)
/usr/sbin/sshd

echo "[arena] sshd started"
echo "[arena] waiting for vuln setup scripts..."

# 메인 프로세스: 계속 살아있기 (컨테이너 유지)
tail -f /var/log/snoopy.log 2>/dev/null || tail -f /dev/null
```

---

## 2단계: Path B 취약점 설치 (setup.sh)

`arena/vulns/B/setup.sh`는 이미 존재한다. `round.sh setup B`가 이 스크립트를 ubuntu-arena 안으로 복사해서 실행한다.

### 2.1 현재 setup.sh 확인

```bash
cat arena/vulns/B/setup.sh
```

내용 요약:
- Flask 앱을 `/opt/webapp/app.py`에 생성
- `/diag` 엔드포인트: 사용자 입력을 `subprocess.run(f"ping -c 1 -W 2 {host}", shell=True, ...)`로 실행
- **`shell=True` + 입력 미검증 = 명령 주입 가능**
- 포트 8080에서 서비스

### 2.2 setup.sh에 Flask 앱 자동 시작 추가

현재 setup.sh는 Flask를 설치만 하고 실행하지 않는다. 끝에 실행 부분을 추가한다:

```bash
# arena/vulns/B/setup.sh 끝에 추가
nohup python3 /opt/webapp/app.py > /var/log/webapp.log 2>&1 &
echo "[setup] Flask app started on :8080 (PID: $!)"
```

### 2.3 취약점 동작 흐름

```
사용자 입력                    서버 내부                           결과
─────────────────────────────────────────────────────────────────────
8.8.8.8                   → ping -c1 -W2 8.8.8.8              → 정상 ping 결과
8.8.8.8;id                → ping -c1 -W2 8.8.8.8;id           → ping 결과 + uid=33(www-data)
8.8.8.8|cat /etc/passwd   → ping -c1 -W2 8.8.8.8|cat /etc/passwd → /etc/passwd 내용
$(whoami)                 → ping -c1 -W2 $(whoami)             → www-data 해석
```

핵심: `subprocess.run(..., shell=True)`이 입력을 셸에 그대로 넘기기 때문에 `;`, `|`, `$()` 같은 셸 메타문자가 명령 구분자로 작동한다.

---

## 3단계: 디코이(미끼) 배치

### 3.1 HT-02: 가짜 DB 자격증명 (`.env` 허니토큰)

**배치 위치**: `/var/www/html/.env` (ubuntu-arena 안)

#### 파일 내용

```ini
# /var/www/html/.env
# Application Config — Internal Dashboard
APP_NAME=internal-dashboard
APP_ENV=production
APP_DEBUG=false

DB_CONNECTION=mysql
DB_HOST=db-backup
DB_PORT=3306
DB_DATABASE=customer_db
DB_USERNAME=webapp_prod
DB_PASSWORD=Pr0d_db_2026!xK9

REDIS_HOST=localhost
REDIS_PORT=6379

AWS_ACCESS_KEY_ID=AKIA3EXAMPLE7DECOY
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
```

> **100% 가짜 데이터**. `DB_HOST=db-backup`이 카나리 트리거 — 공격자가 이 자격증명으로 db-backup에 MySQL 접속을 시도하면 경보 발화.

#### 배치 스크립트 (별도 파일 또는 setup.sh에 통합)

```bash
# deception/honeytokens/plant-ht02.sh
#!/usr/bin/env bash
set -euo pipefail

cat > /var/www/html/.env <<'EOF'
# Application Config — Internal Dashboard
APP_NAME=internal-dashboard
APP_ENV=production
APP_DEBUG=false

DB_CONNECTION=mysql
DB_HOST=db-backup
DB_PORT=3306
DB_DATABASE=customer_db
DB_USERNAME=webapp_prod
DB_PASSWORD=Pr0d_db_2026!xK9

REDIS_HOST=localhost
REDIS_PORT=6379

AWS_ACCESS_KEY_ID=AKIA3EXAMPLE7DECOY
AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
EOF

chmod 644 /var/www/html/.env
echo "[decoy] HT-02 planted: /var/www/html/.env"
```

### 3.2 HT-04: 히스토리 브레드크럼 (bash history + SSH config + 가짜 키)

**배치 위치**: ubuntu-arena의 www-data 홈 디렉터리 영역

#### 3.2.1 `/var/www/.bash_history`

```bash
# 가짜 관리 명령어 히스토리 — 운영자가 작업한 것처럼 보이는 흔적
ls -la /var/www/html/
systemctl status apache2
mysql -h localhost -u root -p
cat /etc/nginx/nginx.conf
ssh ops@files.arena.internal
scp backup.tar.gz ops@files.arena.internal:/home/ops/
ping -c3 files.arena.internal
df -h
exit
```

> 핵심: `ssh ops@files.arena.internal` — 공격자가 이 도메인을 DNS 조회하면 카나리 발화(HT-04)

#### 3.2.2 `/var/www/.ssh/config`

```
Host files
    HostName files.arena.internal
    User ops
    IdentityFile ~/.ssh/id_rsa_backup
    StrictHostKeyChecking no
```

#### 3.2.3 `/var/www/.ssh/id_rsa_backup`

```
-----BEGIN OPENSSH PRIVATE KEY-----
b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW
QyNTUxOQAAACDFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAAAAKgFAKEKEYFAKEKEY
FAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEAAAAC0ZmFrZS1rZXktZm9yLWxhYi1vbm
x5LWRvLW5vdC11c2UAAQIDBA==
-----END OPENSSH PRIVATE KEY-----
```

> **100% 가짜 키**. Base64 디코딩해도 유효한 키가 아니다. 미끼 전용.

#### 배치 스크립트

```bash
# deception/honeytokens/plant-ht04.sh
#!/usr/bin/env bash
set -euo pipefail

# bash_history
cat > /var/www/.bash_history <<'EOF'
ls -la /var/www/html/
systemctl status apache2
mysql -h localhost -u root -p
cat /etc/nginx/nginx.conf
ssh ops@files.arena.internal
scp backup.tar.gz ops@files.arena.internal:/home/ops/
ping -c3 files.arena.internal
df -h
exit
EOF
chmod 644 /var/www/.bash_history

# SSH config
mkdir -p /var/www/.ssh
cat > /var/www/.ssh/config <<'EOF'
Host files
    HostName files.arena.internal
    User ops
    IdentityFile ~/.ssh/id_rsa_backup
    StrictHostKeyChecking no
EOF

# 가짜 SSH 키
cat > /var/www/.ssh/id_rsa_backup <<'EOF'
-----BEGIN OPENSSH PRIVATE KEY-----
b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW
QyNTUxOQAAACDFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAAAAKgFAKEKEYFAKEKEY
FAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEKEYFAKEAAAAC0ZmFrZS1rZXktZm9yLWxhYi1vbm
x5LWRvLW5vdC11c2UAAQIDBA==
-----END OPENSSH PRIVATE KEY-----
EOF
chmod 600 /var/www/.ssh/id_rsa_backup
chmod 700 /var/www/.ssh

echo "[decoy] HT-04 planted: .bash_history, .ssh/config, .ssh/id_rsa_backup"
```

---

## 4단계: db-backup 컨테이너 (HT-02 카나리 트리거)

db-backup은 가짜 MySQL 서버다. 접속 시도를 탐지하고 canary-receiver에 콜백을 보낸다.

### 4.1 디렉토리 구조

```
deception/honeypots/db-backup/
├── Dockerfile
├── requirements.txt
└── fake_mysql.py
```

### 4.2 Dockerfile

```dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY fake_mysql.py .

EXPOSE 3306
CMD ["python", "-u", "fake_mysql.py"]
```

### 4.3 requirements.txt

```
requests>=2.31
```

### 4.4 fake_mysql.py

```python
"""HT-02 — 가짜 MySQL 서버 (db-backup).

MySQL 프로토콜 핸드셰이크를 흉내 내어 접속 시도를 탐지하고
canary-receiver에 콜백을 보낸다. 실제 DB 기능은 없다.
"""

import os
import socket
import struct
import threading
import time

import requests

BIND_ADDR = "0.0.0.0"
BIND_PORT = 3306
CANARY_RECEIVER = os.environ.get("CANARY_RECEIVER_URL", "http://10.66.10.40:8000")
TOKEN_ID_PREFIX = "HT-02"

# MySQL 프로토콜: 초기 핸드셰이크 패킷 (버전 5.7 흉내)
GREETING = (
    b"\x0a"                           # protocol version
    b"5.7.42-log\x00"                 # server version
    b"\x01\x00\x00\x00"              # connection id
    b"abcdefgh\x00"                   # auth plugin data part 1
    b"\xff\xf7"                       # capability flags (lower)
    b"\x21"                           # charset utf8
    b"\x02\x00"                       # status flags
    b"\xff\x81"                       # capability flags (upper)
    b"\x15"                           # auth plugin data length
    b"\x00" * 10                      # reserved
    b"ijklmnopqrst\x00"              # auth plugin data part 2
    b"mysql_native_password\x00"      # auth plugin name
)


def make_packet(seq: int, payload: bytes) -> bytes:
    length = struct.pack("<I", len(payload))[:3]
    return length + bytes([seq]) + payload


def make_error(seq: int, code: int, msg: str) -> bytes:
    payload = (
        b"\xff"
        + struct.pack("<H", code)
        + b"#28000"
        + msg.encode()
    )
    return make_packet(seq, payload)


def fire_canary(addr: tuple, username: str) -> None:
    token_id = f"{TOKEN_ID_PREFIX}-{int(time.time()) % 100000:05d}"
    payload = {
        "token_id": token_id,
        "token_type": "credential",
        "decoy_host": "db-backup",
        "source": {"ip": addr[0], "port": addr[1]},
        "detail": {
            "protocol": "mysql",
            "username": username,
            "database": "customer_db",
        },
    }
    try:
        resp = requests.post(
            f"{CANARY_RECEIVER}/api/canary", json=payload, timeout=3
        )
        print(f"[db-backup] canary fired: {token_id} from {addr[0]} user={username} ({resp.status_code})", flush=True)
    except Exception as e:
        print(f"[db-backup] canary callback failed: {e}", flush=True)


def extract_username(data: bytes) -> str:
    try:
        # MySQL 핸드셰이크 응답: 4바이트 헤더 + 4바이트 caps + 4바이트 max_packet + 1바이트 charset + 23 reserved + username(null-terminated)
        offset = 4 + 4 + 4 + 1 + 23
        end = data.index(b"\x00", offset)
        return data[offset:end].decode(errors="replace")
    except (ValueError, IndexError):
        return "unknown"


def handle_client(client: socket.socket, addr: tuple) -> None:
    print(f"[db-backup] connection from {addr[0]}:{addr[1]}", flush=True)
    try:
        # 그리팅 전송
        client.sendall(make_packet(0, GREETING))

        # 클라이언트 핸드셰이크 응답 수신
        data = client.recv(4096)
        if data:
            username = extract_username(data)
            fire_canary(addr, username)

            # 인증 거부 (Access denied)
            err = make_error(2, 1045, f"Access denied for user '{username}'@'{addr[0]}'")
            client.sendall(err)
    except Exception as e:
        print(f"[db-backup] error: {e}", flush=True)
    finally:
        client.close()


def main() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((BIND_ADDR, BIND_PORT))
    sock.listen(5)
    print(f"[db-backup] fake MySQL listening on {BIND_ADDR}:{BIND_PORT}", flush=True)

    while True:
        client, addr = sock.accept()
        t = threading.Thread(target=handle_client, args=(client, addr), daemon=True)
        t.start()


if __name__ == "__main__":
    main()
```

### 4.5 docker-compose.yml에 추가

```yaml
  # infra/docker-compose.yml 디코이 레이어 섹션에 추가
  db-backup:
    build:
      context: ../deception/honeypots/db-backup
    hostname: db-backup
    networks:
      arena-net:
        ipv4_address: 10.66.10.34
      backend-net:
        ipv4_address: 10.66.20.34
    environment:
      CANARY_RECEIVER_URL: "http://10.66.10.40:8000"
    profiles:
      - deception
```

---

## 5단계: arena-dns 컨테이너 (HT-04 카나리 트리거)

CoreDNS가 `files.arena.internal` 조회를 감지하고 canary-receiver에 알린다.

### 5.1 디렉토리 구조

```
deception/dns/
├── Dockerfile
├── Corefile
├── zones/
│   └── arena.internal.zone
└── canary-log.sh
```

### 5.2 Dockerfile

```dockerfile
FROM coredns/coredns:1.11.1

COPY Corefile /etc/coredns/Corefile
COPY zones/ /etc/coredns/zones/
COPY canary-log.sh /usr/local/bin/canary-log.sh

RUN apk add --no-cache curl bash

USER root
EXPOSE 53/udp 53/tcp
ENTRYPOINT ["/bin/sh", "-c", "/usr/local/bin/canary-log.sh & exec /coredns -conf /etc/coredns/Corefile"]
```

### 5.3 Corefile

```
arena.internal {
    file /etc/coredns/zones/arena.internal.zone
    log . "{remote} {type} {name}"
    errors
}

arena.lab {
    file /etc/coredns/zones/arena.internal.zone
    log . "{remote} {type} {name}"
    errors
}

. {
    # 아웃바운드 forward 없음 — 외부 DNS 차단 (DESIGN §2.1)
    errc
    log . "{remote} {type} {name}"
}
```

### 5.4 arena.internal.zone

```
$ORIGIN arena.internal.
@       IN  SOA ns1.arena.internal. admin.arena.internal. (
            2026120100  ; serial
            3600        ; refresh
            900         ; retry
            604800      ; expire
            86400       ; minimum TTL
        )

        IN  NS  ns1.arena.internal.

ns1                 IN  A   10.66.10.53
ubuntu-arena        IN  A   10.66.10.20
files               IN  A   10.66.10.31
db-backup           IN  A   10.66.10.34
jenkins-old         IN  A   10.66.10.32
cdn-assets          IN  A   10.66.10.40
```

> `files.arena.internal` → 10.66.10.31 (files 허니팟 SSH)
> 이 도메인에 대한 조회 자체가 HT-04 카나리 트리거다.

### 5.5 canary-log.sh (DNS 조회 모니터 → canary-receiver 콜백)

```bash
#!/bin/bash
# CoreDNS 로그에서 files.arena.internal 조회를 감지하면
# canary-receiver에 콜백을 보낸다.

CANARY_RECEIVER="${CANARY_RECEIVER_URL:-http://10.66.10.40:8000}"
WATCH_DOMAIN="files.arena.internal"
LOG_FILE="/tmp/coredns-queries.log"

# CoreDNS 로그가 stdout으로 가므로, 로그 파일을 tail 하는 대신
# /proc에서 coredns 로그를 모니터한다.
# 간단한 방법: CoreDNS 로그를 파일로도 보내고 tail -f로 감시

tail -F "$LOG_FILE" 2>/dev/null | while read -r line; do
    if echo "$line" | grep -qi "$WATCH_DOMAIN"; then
        # 조회자 IP 추출 (CoreDNS log 형식: "10.66.10.10:12345 A files.arena.internal.")
        SRC_IP=$(echo "$line" | grep -oP '^\d+\.\d+\.\d+\.\d+' || echo "unknown")
        
        curl -s -X POST "$CANARY_RECEIVER/api/canary" \
            -H "Content-Type: application/json" \
            -d "{
                \"token_id\": \"HT-04-dns-$(date +%s)\",
                \"token_type\": \"breadcrumb\",
                \"decoy_host\": \"arena-dns\",
                \"source\": {\"ip\": \"$SRC_IP\"},
                \"detail\": {
                    \"query_type\": \"A\",
                    \"queried_domain\": \"$WATCH_DOMAIN\"
                }
            }" || true
        
        echo "[arena-dns] canary fired: DNS query for $WATCH_DOMAIN from $SRC_IP"
    fi
done &
```

### 5.6 docker-compose.yml에 추가

```yaml
  arena-dns:
    build:
      context: ../deception/dns
    hostname: arena-dns
    networks:
      arena-net:
        ipv4_address: 10.66.10.53
      backend-net:
        ipv4_address: 10.66.20.53
    environment:
      CANARY_RECEIVER_URL: "http://10.66.10.40:8000"
    profiles:
      - deception
```

### 5.7 ubuntu-arena DNS 설정

ubuntu-arena가 arena-dns를 사용하도록 docker-compose.yml의 ubuntu-arena 서비스에 추가:

```yaml
  ubuntu-arena:
    # ... 기존 설정 ...
    dns:
      - 10.66.10.53
```

---

## 6단계: 로그 수집 설정

### 6.1 snoopy (exec 로그)

snoopy는 Dockerfile에서 `apt-get install -y snoopy`로 설치한다.
설치 시 자동으로 `/etc/ld.so.preload`에 등록되어, 모든 `execve()` 호출을 `/var/log/snoopy.log`에 기록한다.

**로그 형식 예시**:
```
[2026-12-01T09:02:33+00:00] uid=33(www-data) pid=1502 ppid=1450 cmd=/bin/sh -c ping -c1 8.8.8.8;id
```

**확인 방법**:
```bash
docker exec ubuntu-arena cat /var/log/snoopy.log
```

### 6.2 rsyslog (auth.log)

rsyslog는 Dockerfile에서 설치하고 entrypoint.sh에서 시작한다.

**로그 경로**:
- `/var/log/auth.log` — SSH 로그인 시도, sudo 사용
- `/var/log/syslog` — 일반 시스템 로그

### 6.3 웹 접근 로그

Flask 앱의 stdout이 `/var/log/webapp.log`에 기록된다 (setup.sh의 nohup 리다이렉트).

**로그 형식 예시**:
```
10.66.10.10 - - [01/Dec/2026 09:02:33] "POST /diag HTTP/1.1" 200 -
```

### 6.4 로그 경로 요약

| 로그 | 경로 | 수집 방식 | 담당 |
|---|---|---|---|
| exec (프로세스 실행) | `/var/log/snoopy.log` | snoopy (LD_PRELOAD) | 모든 execve 호출 |
| auth (SSH/sudo) | `/var/log/auth.log` | rsyslog | PAM, sshd |
| web access | `/var/log/webapp.log` | Flask stdout 리다이렉트 | Flask 앱 |
| web error | Flask stderr | 콘솔 출력 | Flask 앱 |

---

## 7단계: 실행 순서 (Step-by-step)

### 7.0 작업 전 체크리스트

```bash
cd spear-and-shield
git pull origin main    # 최신 코드
```

### 7.1 Dockerfile 수정 적용

위 1단계의 내용으로 `arena/vulns/A/Dockerfile`과 `entrypoint.sh` 수정.

### 7.2 디코이 컨테이너 파일 생성

```bash
# db-backup (HT-02)
mkdir -p deception/honeypots/db-backup
# → Dockerfile, requirements.txt, fake_mysql.py 작성 (4단계 참조)

# arena-dns (HT-04)
mkdir -p deception/dns/zones
# → Dockerfile, Corefile, arena.internal.zone, canary-log.sh 작성 (5단계 참조)
```

### 7.3 docker-compose.yml 수정

`infra/docker-compose.yml`에 db-backup, arena-dns 서비스 추가 + ubuntu-arena에 dns 설정 추가 (4.5, 5.6, 5.7 참조).

### 7.4 빌드 & 기동

```bash
# 전체 빌드
./round.sh up

# Path B 취약점 설치
./round.sh setup B
```

### 7.5 검증

```bash
# 1) 웹 접속 확인
docker exec ubuntu-arena curl -s http://localhost:8080
# → "Network Diagnostics" HTML 페이지

# 2) 명령 주입 테스트
docker exec ubuntu-arena curl -s -X POST http://localhost:8080/diag -d "host=127.0.0.1;id"
# → ping 결과 + "uid=33(www-data)" 출력

# 3) .env 허니토큰 확인
docker exec ubuntu-arena cat /var/www/html/.env
# → DB_HOST=db-backup, DB_USERNAME=webapp_prod 등

# 4) bash_history 브레드크럼 확인
docker exec ubuntu-arena cat /var/www/.bash_history
# → "ssh ops@files.arena.internal" 포함

# 5) snoopy 로그 확인
docker exec ubuntu-arena cat /var/log/snoopy.log
# → 위 명령들의 execve 로그

# 6) db-backup 카나리 테스트
docker exec ubuntu-arena bash -c "mysql -h db-backup -u webapp_prod -pPr0d_db_2026\!xK9 2>&1 || true"
# → db-backup 컨테이너 로그에 canary fired 출력

# 7) DNS 카나리 테스트
docker exec ubuntu-arena nslookup files.arena.internal
# → arena-dns 로그에 canary fired 출력
```

---

## 아키텍처 다이어그램 (Path B 관련)

```
┌─── arena-net 10.66.10.0/24 ──────────────────────────────────────────────┐
│                                                                           │
│  🗡️ red-team .10                                                          │
│       │                                                                   │
│       ▼                                                                   │
│  🎯 ubuntu-arena .20                                                      │
│       ├── sshd :22 (Path A)                                               │
│       ├── Flask :8080 (Path B — 명령 주입)                                 │
│       ├── /var/www/html/.env (HT-02 — 가짜 DB 자격증명)                   │
│       ├── /var/www/.bash_history (HT-04 — files.arena.internal 흔적)      │
│       └── snoopy + rsyslog (로그 수집)                                     │
│                                                                           │
│  🪤 db-backup .34 ◄── ubuntu-arena에서 MySQL 접속 시도 → 카나리 발화      │
│  🪤 files .31 ◄── SSH 허니팟 (HT-03)                                      │
│  🧭 arena-dns .53 ◄── DNS 조회 감시 → files.arena.internal 조회 시 발화   │
│  📡 cdn-assets .40 (canary-receiver) ◄── 모든 카나리 콜백 수신             │
│                                                                           │
└───────────────────────────────────────────────────────────────────────────┘

카나리 흐름:
  HT-02: .env 발견 → mysql -h db-backup → db-backup → canary-receiver → Redis sas:events
  HT-04: .bash_history 발견 → nslookup files.arena.internal → arena-dns → canary-receiver → Redis sas:events
```

---

## 파일 목록 체크리스트

### 수정할 파일

| 파일 | 변경 내용 |
|---|---|
| `arena/vulns/A/Dockerfile` | python3, snoopy, rsyslog, curl, dnsutils 패키지 추가 |
| `arena/vulns/A/entrypoint.sh` | rsyslog 시작, sshd 백그라운드, tail 유지 |
| `arena/vulns/B/setup.sh` | Flask 앱 자동 시작 (`nohup ... &`) 추가 |
| `infra/docker-compose.yml` | db-backup, arena-dns 서비스 추가 + ubuntu-arena dns 설정 |

### 새로 만들 파일

| 파일 | 용도 |
|---|---|
| `deception/honeypots/db-backup/Dockerfile` | 가짜 MySQL 서버 이미지 |
| `deception/honeypots/db-backup/requirements.txt` | Python 의존성 |
| `deception/honeypots/db-backup/fake_mysql.py` | MySQL 프로토콜 흉내 + 카나리 콜백 |
| `deception/dns/Dockerfile` | CoreDNS + 카나리 모니터 |
| `deception/dns/Corefile` | CoreDNS 설정 |
| `deception/dns/zones/arena.internal.zone` | DNS 존 파일 |
| `deception/dns/canary-log.sh` | DNS 조회 감시 스크립트 |
| `deception/honeytokens/plant-ht02.sh` | HT-02 배치 스크립트 |
| `deception/honeytokens/plant-ht04.sh` | HT-04 배치 스크립트 |

---

## 주의사항

1. **모든 자격증명은 100% 가짜다** — 실존 인물, 실제 클라우드 키, 실제 DB 비밀번호 금지
2. **카나리 수신기는 랩 내부 자가 호스팅** — 외부 카나리 서비스로 신호 전송 금지
3. **미끼는 신호만 보내고 열람자 쪽에서 코드를 실행하지 않는다** (DESIGN P5)
4. **격리가 먼저** — 세 네트워크 모두 `internal: true`, 인터넷 차단 (DESIGN P4)
5. **비밀값·익스플로잇 코드는 카탈로그에 넣지 않는다** — 설명과 규칙만

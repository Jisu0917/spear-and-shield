#!/usr/bin/env bash
# round.sh — 창과 방패 라운드 CLI (Phase 2)
# 사용법:
#   ./round.sh up              인프라 기동 (redis + ubuntu-arena + orchestrator + deception)
#   ./round.sh attack <PATH>   공격 실행 (A, B, C, D, E, M1, M2, M3, N1, N2, N3, P1, P2, P3, L1, L2)
#   ./round.sh harden <PATH>   하드닝 적용
#   ./round.sh replay <PATH>   재공격 (하드닝 검증)
#   ./round.sh explore         Post-foothold 탐색 (디코이 발동 테스트)
#   ./round.sh setup <PATH>    취약점 셋업 (ubuntu-arena 내부 경로용)
#   ./round.sh status          현재 라운드 상태
#   ./round.sh down            인프라 종료
set -euo pipefail

COMPOSE="docker compose -f infra/docker-compose.yml"
PROJECT="sas"
REDIS_CMD="$COMPOSE exec -T redis redis-cli"

ctrl_publish() {
    local json="$1"
    $REDIS_CMD PUBLISH sas:control "$json" >/dev/null
}

# 경로별 추가 프로필/서비스 기동
ensure_path_infra() {
    local path_id="$1"
    case "$path_id" in
        D)
            echo "--- files-smb 서비스 기동 (Samba) ---"
            $COMPOSE -p "$PROJECT" --profile path-d up -d files-smb
            sleep 2
            ;;
        E)
            echo "--- jenkins-old 서비스 기동 (LDAP) ---"
            $COMPOSE -p "$PROJECT" --profile path-e up -d jenkins-old
            sleep 2
            ;;
        M2)
            echo "--- ml-api 서비스 기동 (ML 예측 API) ---"
            $COMPOSE -p "$PROJECT" --profile path-m2 up -d ml-api
            sleep 2
            ;;
        L1|L2)
            echo "--- arena-internal 서비스 기동 (backend-net) ---"
            $COMPOSE -p "$PROJECT" --profile lateral up -d arena-internal
            sleep 2
            ;;
    esac
}

# ubuntu-arena 내부 경로의 취약점 셋업
setup_vuln() {
    local path_id="$1"
    local setup_script="arena/vulns/${path_id}/setup.sh"

    if [ ! -f "$setup_script" ]; then
        echo "WARN: $setup_script 없음 — 셋업 건너뛰"
        return 0
    fi

    case "$path_id" in
        B|C|M1|M3|N1|N2|N3|P1|P2|P3|L1)
            echo "--- ubuntu-arena에 Path $path_id 취약점 설치 ---"
            CONTAINER=$($COMPOSE -p "$PROJECT" ps -q ubuntu-arena)
            docker cp "$setup_script" "$CONTAINER:/tmp/setup_${path_id}.sh"
            docker exec "$CONTAINER" bash "/tmp/setup_${path_id}.sh"
            ;;
        *)
            echo "--- Path $path_id: 별도 컨테이너 사용 (셋업 불필요) ---"
            ;;
    esac
}

# 하드닝 적용 대상 호스트 결정
harden_target() {
    local path_id="$1"
    case "$path_id" in
        A|B|C|M1|M3|N1|N2|N3|P1|P2|P3)
            echo "ubuntu-arena"
            ;;
        D)
            echo "files-smb"
            ;;
        E)
            echo "jenkins-old"
            ;;
        M2)
            echo "ml-api"
            ;;
        L1)
            echo "ubuntu-arena"
            ;;
        L2)
            echo "arena-internal"
            ;;
    esac
}

case "${1:-help}" in
    up)
        echo "=== 아레나 기동 ==="
        $COMPOSE -p "$PROJECT" up -d redis ubuntu-arena orchestrator dashboard
        echo "redis, ubuntu-arena, orchestrator, dashboard 시작됨"

        echo "디코이 레이어 기동..."
        $COMPOSE -p "$PROJECT" --profile deception up -d files canary-receiver auto-responder
        echo "files(SSH honeypot), canary-receiver, auto-responder 시작됨"
        echo "대시보드: http://localhost:8080"

        echo "서비스 준비 대기..."
        sleep 3
        echo "ready."
        ;;

    setup)
        PATH_ID="${2:?경로 ID 필요 (예: B)}"
        echo "=== Path $PATH_ID 취약점 셋업 ==="
        ensure_path_infra "$PATH_ID"
        setup_vuln "$PATH_ID"
        echo "=== 셋업 완료 ==="
        ;;

    attack)
        PATH_ID="${2:?경로 ID 필요 (예: A)}"
        CAMPAIGN=$(uuidgen 2>/dev/null || cat /proc/sys/kernel/random/uuid)
        ROUND=$($REDIS_CMD GET sas:current_round 2>/dev/null | tr -d '"' || echo "0")
        ROUND=$((ROUND + 1))

        echo "=== ROUND $ROUND — Path $PATH_ID 공격 ==="

        # 경로별 추가 인프라 보장
        ensure_path_infra "$PATH_ID"

        ctrl_publish "{\"cmd\":\"round.start\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        sleep 1

        NONCE=$($REDIS_CMD GET sas:current_nonce | tr -d '"')
        echo "flag nonce: $NONCE"

        # ubuntu-arena에 nonce 주입
        docker compose -f infra/docker-compose.yml exec -T ubuntu-arena \
            bash -c "echo '$NONCE' > /root/flag.txt && chmod 600 /root/flag.txt"

        echo "--- red-team 실행 (Path $PATH_ID) ---"
        $COMPOSE -p "$PROJECT" run --rm \
            -e "CAMPAIGN_ID=$CAMPAIGN" \
            -e "ROUND_NUM=$ROUND" \
            -e "ATTEMPT_MODE=attack" \
            --entrypoint "python -m playbooks.${PATH_ID}" \
            red-team || true

        echo "=== 공격 완료 ==="
        ctrl_publish "{\"cmd\":\"round.verdict\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        ;;

    harden)
        PATH_ID="${2:?경로 ID 필요 (예: A)}"
        echo "=== Path $PATH_ID 하드닝 적용 ==="

        ensure_path_infra "$PATH_ID"

        TARGET_SVC=$(harden_target "$PATH_ID")
        CONTAINER=$($COMPOSE -p "$PROJECT" ps -q "$TARGET_SVC")
        if [ -z "$CONTAINER" ]; then
            echo "ERROR: $TARGET_SVC 컨테이너가 실행 중이 아닙니다. './round.sh up' 먼저 실행하세요."
            exit 1
        fi
        docker cp "blue-team/hardening/${PATH_ID}.sh" "$CONTAINER:/tmp/harden_${PATH_ID}.sh"
        docker exec "$CONTAINER" bash "/tmp/harden_${PATH_ID}.sh"

        echo "=== 하드닝 완료 ==="
        ;;

    replay)
        PATH_ID="${2:?경로 ID 필요 (예: A)}"
        CAMPAIGN=$($REDIS_CMD GET sas:current_campaign 2>/dev/null | tr -d '"' || echo "unknown")
        ROUND=$($REDIS_CMD GET sas:current_round 2>/dev/null | tr -d '"' || echo "0")
        ROUND=$((ROUND + 1))

        echo "=== ROUND $ROUND — Path $PATH_ID 재공격 (하드닝 검증) ==="

        ensure_path_infra "$PATH_ID"

        ctrl_publish "{\"cmd\":\"round.start\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        sleep 1

        NONCE=$($REDIS_CMD GET sas:current_nonce | tr -d '"')
        docker compose -f infra/docker-compose.yml exec -T ubuntu-arena \
            bash -c "echo '$NONCE' > /root/flag.txt && chmod 600 /root/flag.txt"

        echo "--- red-team 재공격 (Path $PATH_ID) ---"
        $COMPOSE -p "$PROJECT" run --rm \
            -e "CAMPAIGN_ID=$CAMPAIGN" \
            -e "ROUND_NUM=$ROUND" \
            -e "ATTEMPT_MODE=replay" \
            --entrypoint "python -m playbooks.${PATH_ID}" \
            red-team || true

        echo "=== 재공격 완료 ==="
        ctrl_publish "{\"cmd\":\"round.verdict\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        ;;

    explore)
        CAMPAIGN=$($REDIS_CMD GET sas:current_campaign 2>/dev/null | tr -d '"' || echo "unknown")
        ROUND=$($REDIS_CMD GET sas:current_round 2>/dev/null | tr -d '"' || echo "0")

        echo "=== Post-foothold 탐색 (디코이 발동 테스트) ==="
        $COMPOSE -p "$PROJECT" run --rm \
            -e "CAMPAIGN_ID=$CAMPAIGN" \
            -e "ROUND_NUM=$ROUND" \
            --entrypoint "python -m playbooks.explore" \
            red-team || true

        echo "=== 탐색 완료 — verdict 확인 ==="
        ctrl_publish "{\"cmd\":\"round.verdict\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        ;;

    status)
        echo "=== 아레나 상태 ==="
        $COMPOSE -p "$PROJECT" ps
        echo ""
        echo "current_campaign: $($REDIS_CMD GET sas:current_campaign 2>/dev/null || echo 'N/A')"
        echo "current_round:    $($REDIS_CMD GET sas:current_round 2>/dev/null || echo 'N/A')"
        echo "current_nonce:    $($REDIS_CMD GET sas:current_nonce 2>/dev/null || echo 'N/A')"
        ;;

    down)
        echo "=== 아레나 종료 ==="
        $COMPOSE -p "$PROJECT" --profile deception --profile attack --profile path-d --profile path-e --profile path-m2 --profile lateral down -v
        echo "정리 완료"
        ;;

    *)
        echo "사용법: $0 {up|attack|harden|replay|setup|explore|status|down} [PATH_ID]"
        echo ""
        echo "  up              인프라 기동 (core + deception)"
        echo "  setup  <PATH>   취약점 셋업 (B, C, M1, M3, N1~N3, P1~P3, L1)"
        echo "  attack <PATH>   공격 실행 (A~E, M1~M3, N1~N3, P1~P3, L1, L2)"
        echo "  harden <PATH>   하드닝 적용"
        echo "  replay <PATH>   재공격 (하드닝 검증)"
        echo "  explore         Post-foothold 탐색 (디코이 발동)"
        echo "  status          현재 상태"
        echo "  down            인프라 종료"
        echo ""
        echo "지원 경로:"
        echo "  A   SSH 무차별 대입        B   웹 명령 주입"
        echo "  C   설정 파일 노출          D   SambaCry"
        echo "  E   LDAP 인젝션            M1  ML WAF 우회"
        echo "  M2  모델 추출              M3  학습 데이터 오염"
        echo "  N1  Promiscuous 스니핑      N2  ARP 스푸핑"
        echo "  N3  DNS 포이즈닝"
        echo "  P1  sudo NOPASSWD          P2  SUID PATH hijack"
        echo "  P3  Cron 쓰기              L1  SSH 키 측면이동"
        echo "  L2  무인증 API"
        exit 1
        ;;
esac

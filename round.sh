#!/usr/bin/env bash
# round.sh — 창과 방패 라운드 CLI
# 사용법:
#   ./round.sh up              인프라 기동 (redis + ubuntu-arena + orchestrator)
#   ./round.sh attack A        Path A 공격 실행
#   ./round.sh harden A        Path A 하드닝 적용
#   ./round.sh replay A        Path A 재공격 (하드닝 검증)
#   ./round.sh explore         Post-foothold 탐색 (디코이 발동 테스트)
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

case "${1:-help}" in
    up)
        echo "=== 아레나 기동 ==="
        $COMPOSE -p "$PROJECT" up -d redis ubuntu-arena orchestrator
        echo "redis, ubuntu-arena, orchestrator 시작됨"

        echo "디코이 레이어 기동..."
        $COMPOSE -p "$PROJECT" --profile deception up -d files canary-receiver auto-responder
        echo "files(SSH honeypot), canary-receiver, auto-responder 시작됨"

        echo "서비스 준비 대기..."
        sleep 3
        echo "ready."
        ;;

    attack)
        PATH_ID="${2:?경로 ID 필요 (예: A)}"
        CAMPAIGN=$(uuidgen 2>/dev/null || cat /proc/sys/kernel/random/uuid)
        ROUND=$($REDIS_CMD GET sas:current_round 2>/dev/null | tr -d '"' || echo "0")
        ROUND=$((ROUND + 1))

        echo "=== ROUND $ROUND — Path $PATH_ID 공격 ==="
        ctrl_publish "{\"cmd\":\"round.start\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        sleep 1

        NONCE=$($REDIS_CMD GET sas:current_nonce | tr -d '"')
        echo "flag nonce: $NONCE"

        # ubuntu-arena에 nonce 주입
        docker compose -f infra/docker-compose.yml exec -T ubuntu-arena \
            bash -c "echo '$NONCE' > /root/flag.txt && chmod 600 /root/flag.txt"

        echo "--- red-team 실행 ---"
        $COMPOSE -p "$PROJECT" run --rm \
            -e "CAMPAIGN_ID=$CAMPAIGN" \
            -e "ROUND_NUM=$ROUND" \
            -e "ATTEMPT_MODE=attack" \
            red-team || true

        echo "=== 공격 완료 ==="
        ;;

    harden)
        PATH_ID="${2:?경로 ID 필요 (예: A)}"
        echo "=== Path $PATH_ID 하드닝 적용 ==="

        CONTAINER=$($COMPOSE -p "$PROJECT" ps -q ubuntu-arena)
        if [ -z "$CONTAINER" ]; then
            echo "ERROR: ubuntu-arena 컨테이너가 실행 중이 아닙니다. './round.sh up' 먼저 실행하세요."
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
        ctrl_publish "{\"cmd\":\"round.start\",\"campaign\":\"$CAMPAIGN\",\"round\":$ROUND}"
        sleep 1

        NONCE=$($REDIS_CMD GET sas:current_nonce | tr -d '"')
        docker compose -f infra/docker-compose.yml exec -T ubuntu-arena \
            bash -c "echo '$NONCE' > /root/flag.txt && chmod 600 /root/flag.txt"

        echo "--- red-team 재공격 ---"
        $COMPOSE -p "$PROJECT" run --rm \
            -e "CAMPAIGN_ID=$CAMPAIGN" \
            -e "ROUND_NUM=$ROUND" \
            -e "ATTEMPT_MODE=replay" \
            red-team || true

        echo "=== 재공격 완료 ==="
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
        $COMPOSE -p "$PROJECT" down -v
        echo "정리 완료"
        ;;

    *)
        echo "사용법: $0 {up|attack|harden|replay|status|down} [PATH_ID]"
        echo ""
        echo "  up              인프라 기동"
        echo "  attack <PATH>   공격 실행 (예: attack A)"
        echo "  harden <PATH>   하드닝 적용 (예: harden A)"
        echo "  replay <PATH>   재공격 (하드닝 검증)"
        echo "  explore         Post-foothold 탐색 (디코이 발동)"
        echo "  status          현재 상태"
        echo "  down            인프라 종료"
        exit 1
        ;;
esac

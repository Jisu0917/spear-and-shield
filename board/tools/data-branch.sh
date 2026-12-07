#!/usr/bin/env bash
# 일별 기록 원장이 사는 board-data 브랜치를 _data 폴더로 꺼내거나(checkout), 바뀐 원장을 올린다(push).
# main에는 코드만, board-data에는 기록만 둔다 — 기록 한 번이 커밋 한 번이라 언제 무엇이 저장됐는지 Git 이력으로 남는다.
#   bash board/tools/data-branch.sh checkout   # 브랜치가 없으면 빈 폴더로 시작
#   bash board/tools/data-branch.sh push
set -euo pipefail
BRANCH=board-data
DIR=_data
case "${1:-}" in
  checkout)
    rm -rf "$DIR"
    if git fetch --depth=1 origin "$BRANCH" 2>/dev/null; then
      git worktree prune
      git worktree add --force --detach "$DIR" FETCH_HEAD >/dev/null
      echo "sha=$(git -C "$DIR" rev-parse HEAD)"
    else
      mkdir -p "$DIR"
      echo "sha="
    fi
    ;;
  push)
    if [ ! -e "$DIR/.git" ]; then
      # 첫 기록: 코드 이력과 이어지지 않는 빈 브랜치로 시작한다.
      tmp=$(mktemp -d)
      git worktree add --force --detach "$tmp/wt" >/dev/null
      git -C "$tmp/wt" checkout -q --orphan "$BRANCH"
      git -C "$tmp/wt" rm -rfq . >/dev/null 2>&1 || true
      cp -r "$DIR"/. "$tmp/wt"/
      rm -rf "$DIR"
      git worktree move "$tmp/wt" "$DIR"
    fi
    git -C "$DIR" add -A
    if git -C "$DIR" diff --cached --quiet; then echo "바뀐 기록 없음"; exit 0; fi
    git -C "$DIR" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
      commit -qm "data(board): $(TZ=Asia/Seoul date +%F) KST 조회 기록"
    git -C "$DIR" push -q origin "HEAD:refs/heads/$BRANCH"
    echo "sha=$(git -C "$DIR" rev-parse HEAD)"
    ;;
  *) echo "사용법: $0 checkout|push" >&2; exit 2 ;;
esac

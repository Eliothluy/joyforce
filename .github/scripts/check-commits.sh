#!/usr/bin/env bash
# Valida Conventional Commits no título do PR e nos commits base..head.
# Uso: check-commits.sh <BASE_SHA> <HEAD_SHA> "<título do PR>"
set -euo pipefail

BASE="${1:-}"
HEAD="${2:-}"
TITLE="${3:-}"

PATTERN='^(feat|fix|docs|chore|refactor|style|test|perf|build|ci|revert)(\([a-z0-9-]+\))?!?: .+'
fail=0

if [[ -n "$TITLE" ]] && ! printf '%s\n' "$TITLE" | grep -Eq "$PATTERN"; then
  echo "::error::Título do PR não segue Conventional Commits: $TITLE"
  fail=1
fi

if [[ -n "$BASE" && -n "$HEAD" ]]; then
  while IFS= read -r subject; do
    [[ -z "$subject" ]] && continue
    [[ "$subject" == Merge* ]] && continue
    if ! printf '%s\n' "$subject" | grep -Eq "$PATTERN"; then
      echo "::error::Commit fora do padrão: $subject"
      fail=1
    fi
  done < <(git log --format=%s "${BASE}..${HEAD}")
fi

if [[ "$fail" -ne 0 ]]; then
  echo "Formato aceito: tipo(escopo opcional): descrição — ex.: feat(api): adiciona cadastro de pacientes"
  exit 1
fi

echo "Conventional Commits: OK"

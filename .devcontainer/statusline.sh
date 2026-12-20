#!/bin/bash
# Claude Code の status line（コンテナ用）: repo | branch | ctx:NN% | 5h:NN% 週:NN%
# ctx は 70% で黄、85% で赤（コンパクションの見当）。
input=$(cat)

command -v jq >/dev/null 2>&1 || { printf 'statusline: jq が無い'; exit 0; }
j() { printf '%s' "$input" | jq -r "$1" 2>/dev/null; }

cwd=$(j '.workspace.current_dir // .cwd // empty')
[ -n "$cwd" ] || cwd=$PWD

repo=$(git -C "$cwd" remote get-url origin 2>/dev/null | sed -E 's#(\.git)?$##; s#.*[:/]([^/]+/[^/]+)$#\1#')
[ -n "$repo" ] || repo=$(basename "$cwd")
branch=$(git -C "$cwd" branch --show-current 2>/dev/null)
[ -n "$branch" ] || branch=$(git -C "$cwd" rev-parse --short HEAD 2>/dev/null)

# 文脈の使用率: 渡る値にあればそれ。無ければ current_usage、さらに無ければ会話の記録の最後の使用量から出す。
ctx=$(j '.context_window.used_percentage // empty')
if [ -z "$ctx" ]; then
    size=$(j '.context_window.context_window_size // empty')
    if [ -z "$size" ]; then
        case "$(j '.model.id // empty')" in *1m*) size=1000000 ;; *) size=200000 ;; esac
    fi
    used=$(j '.context_window.current_usage | if . then ((.input_tokens // 0) + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0)) else empty end')
    if [ -z "$used" ]; then
        tp=$(j '.transcript_path // empty')
        if [ -n "$tp" ] && [ -f "$tp" ]; then
            used=$(tail -n 400 "$tp" | jq -rs '[.[] | select(.message.usage? and (.isSidechain != true)) | .message.usage] | last
                | if . then ((.input_tokens // 0) + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0)) else empty end' 2>/dev/null)
        fi
    fi
    [ -n "$used" ] && ctx=$(( used * 100 / size ))
fi

out="${repo} | ${branch:-?}"
if [ -n "$ctx" ]; then
    pct=${ctx%.*}
    if [ "$pct" -ge 85 ] 2>/dev/null; then color='\033[31m'
    elif [ "$pct" -ge 70 ] 2>/dev/null; then color='\033[33m'
    else color=''; fi
    if [ -n "$color" ]; then out="${out} | ${color}ctx:${pct}%\033[0m"; else out="${out} | ctx:${pct}%"; fi
fi
s=$(j '.rate_limits.five_hour.used_percentage // empty')
w=$(j '.rate_limits.seven_day.used_percentage // empty')
lim=""
[ -n "$s" ] && lim="5h:${s%.*}%"
[ -n "$w" ] && lim="${lim:+$lim }週:${w%.*}%"
[ -n "$lim" ] && out="${out} | ${lim}"
printf '%b' "$out"

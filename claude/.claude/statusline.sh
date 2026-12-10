#!/bin/bash
input=$(cat)
# Save the latest status-line input (includes rate-limit usage) for usage monitoring.
{ mkdir -p "$HOME/.cache/kartengine/usage" && umask 077 && printf '%s' "$input" > "$HOME/.cache/kartengine/usage/statusline.json.tmp" && mv -f "$HOME/.cache/kartengine/usage/statusline.json.tmp" "$HOME/.cache/kartengine/usage/statusline.json"; } 2>/dev/null
{ sid=$(printf '%s' "$input" | jq -r '.session_id // empty'); [ -n "$sid" ] && mkdir -p "$HOME/.cache/kartengine/usage/by-session" && umask 077 && printf '%s' "$input" | jq -c '{t: now, sid: .session_id, cwd: .cwd, seven_day: .rate_limits.seven_day}' > "$HOME/.cache/kartengine/usage/by-session/$sid.json"; } 2>/dev/null
model=$(echo "$input" | jq -r '.model.display_name // "?"')
dir=$(echo "$input" | jq -r '.workspace.current_dir // .cwd // empty')
[ -z "$dir" ] && dir=$PWD
root=$(git --no-optional-locks -C "$dir" rev-parse --show-toplevel 2>/dev/null)
if [ -n "$root" ]; then
  repo=$(basename "$root")
  branch=$(git --no-optional-locks -C "$dir" branch --show-current 2>/dev/null)
  [ -z "$branch" ] && branch=$(git --no-optional-locks -C "$dir" rev-parse --short HEAD 2>/dev/null)
  [ -z "$branch" ] && branch="-"
else
  repo=$(basename "$dir")
  branch="-"
fi
pct=$(echo "$input" | jq -r '(.context_window.used_percentage
  // (if (.context_window.current_usage != null and .context_window.context_window_size != null)
      then ((.context_window.current_usage.input_tokens + .context_window.current_usage.cache_creation_input_tokens + .context_window.current_usage.cache_read_input_tokens) * 100 / .context_window.context_window_size)
      else 0 end)) | floor')
cost=$(echo "$input" | jq -r '.cost.total_cost_usd // 0')
printf '%s | %s | %s | %s%% | $%.2f\n' "$model" "$repo" "$branch" "$pct" "$cost"

---
name: subtask
description: Turn a user message into a started task. Use when the user invokes /subtask (or /skill:subtask) with a message, or asks to spawn a task from a description and begin working on it immediately.
---

# Subtask

Convert the user's message into a running task in three steps:

1. **Summarize the title.** Distill the user's message into a short, imperative task title of 3–8 words (e.g. "Fix login redirect loop"). Reuse the user's own words where possible; do not invent scope beyond the message.
2. **Create the task.** Call TaskCreate with:
   - `subject`: the summarized title
   - `description`: the user's original message verbatim, followed by the goal state, the done condition, and the first action to take.
3. **Start the task.** Immediately call TaskClaim on the new task's `id`, keep the returned `claimId`, and begin the described work. Finish with TaskUpdate (status `completed`, passing `claimId`); if the work spans turns, persist progress in the task description and heartbeat the claim before its lease expires.

## Notes

- Create exactly one task per invocation unless the message clearly requests several.
- Claim the task immediately as part of step 3: if a `tasks:created` backlog worker is armed, an unclaimed task can be auto-claimed when the agent goes idle, and an immediate claim avoids a duplicate-work race.
- If the task is blocked and cannot start now, leave it pending with the blocker noted in the description rather than claiming it.

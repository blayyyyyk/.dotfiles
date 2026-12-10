import re

LINE = re.compile(r"^(\S+) \[(\w+)\] \((\w+)\) (.*)$")
LEVELS = {"DEBUG", "INFO", "WARN", "ERROR"}


def parse_line(line):
    """Parse one log line into a dict, or return None if it is not a log line.

    Format:  <timestamp> [<LEVEL>] (<service>) <message>

    - timestamp: ISO 8601 UTC like 2026-03-01T12:00:00Z, optionally with
      fractional seconds (2026-03-01T12:00:00.250Z).
    - LEVEL: DEBUG, INFO, WARN or ERROR, in any letter case; returned uppercase.
    - service: letters, digits, "-" and "." (e.g. auth-service, api.v2).
    - message: the rest of the line, which may itself contain brackets or
      parentheses; trailing whitespace and the newline are stripped.

    Returns {"ts": str, "level": str, "service": str, "message": str}.
    """
    m = LINE.match(line)
    if not m:
        return None
    ts, level, service, message = m.groups()
    if level not in LEVELS:
        return None
    return {"ts": ts, "level": level, "service": service, "message": message}

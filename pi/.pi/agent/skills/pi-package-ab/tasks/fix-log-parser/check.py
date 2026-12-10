import sys

sys.path.insert(0, sys.argv[1])
from logparse import parse_line  # noqa: E402


def rec(ts, level, service, message):
    return {"ts": ts, "level": level, "service": service, "message": message}


cases = [
    ("2026-03-01T12:00:00Z [INFO] (api) started\n", rec("2026-03-01T12:00:00Z", "INFO", "api", "started")),
    ("2026-03-01T12:00:00Z [warn] (auth-service) token [abc] expired (retrying)  \n",
     rec("2026-03-01T12:00:00Z", "WARN", "auth-service", "token [abc] expired (retrying)")),
    ("2026-03-01T12:00:00.250Z [Error] (api.v2) boom", rec("2026-03-01T12:00:00.250Z", "ERROR", "api.v2", "boom")),
    ("2026-03-01T12:00:00Z [DEBUG] (db-1) x=(1, 2) [ok]", rec("2026-03-01T12:00:00Z", "DEBUG", "db-1", "x=(1, 2) [ok]")),
    ("2026-03-01T12:00:00Z [TRACE] (api) nope", None),
    ("not a log line", None),
    ("2026-03-01 12:00:00 [INFO] (api) wrong timestamp", None),
    ("2026-03-01T12:00:00Z [INFO] (bad service) spaces", None),
]
bad = []
for line, want in cases:
    try:
        got = parse_line(line)
    except Exception as e:  # noqa: BLE001
        got = f"raised {e!r}"
    if got != want:
        bad.append(f"{line!r}: got {got!r}")
if bad:
    sys.exit("\n".join(bad))
print("ok")

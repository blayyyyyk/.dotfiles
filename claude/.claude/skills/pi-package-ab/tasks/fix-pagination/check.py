import sys

sys.path.insert(0, sys.argv[1])
from pagination import page_count, paginate  # noqa: E402

items = list(range(1, 24))  # 23 items
cases = [
    (paginate(items, 1, 10), list(range(1, 11))),
    (paginate(items, 3, 10), [21, 22, 23]),
    (paginate(items, 4, 10), []),
    (paginate(items, 0, 10), []),
    (paginate(items, -1, 10), []),
    (paginate([], 1, 5), []),
    (page_count(23, 10), 3),
    (page_count(20, 10), 2),
    (page_count(0, 10), 0),
    (page_count(1, 10), 1),
]
bad = [i for i, (got, want) in enumerate(cases) if got != want]
if bad:
    sys.exit(f"failed cases: {bad}")
print("ok")

import sys

sys.path.insert(0, sys.argv[1])
from text_utils import slugify  # noqa: E402

cases = [
    (("Hello, World!",), "hello-world"),
    (("  Café au lait  ",), "cafe-au-lait"),
    (("Rock & Roll",), "rock-and-roll"),
    (("Crème brûlée — 2nd edition",), "creme-brulee-2nd-edition"),
    (("日本語 tokyo",), "tokyo"),
    (("!!!",), ""),
    (("a--b__c",), "a-b-c"),
    (("Ångström Über naïve",), "angstrom-uber-naive"),
    (("abc def ghi", 7), "abc-def"),
    (("abcdefghij", 4), "abcd"),
    (("x" * 70,), "x" * 60),
]
bad = []
for args, want in cases:
    try:
        got = slugify(*args)
    except Exception as e:  # noqa: BLE001
        got = f"raised {e!r}"
    if got != want:
        bad.append(f"slugify{args!r} = {got!r}, want {want!r}")
if bad:
    sys.exit("\n".join(bad))
print("ok")

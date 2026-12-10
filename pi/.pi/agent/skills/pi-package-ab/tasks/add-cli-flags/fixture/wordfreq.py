"""Print the most common words in a text file.

    python3 wordfreq.py FILE [--top N]

Words are runs of letters and apostrophes, compared case-insensitively. Output is
one "word count" line per word, most common first; ties are broken alphabetically.
"""

import argparse
import re
from collections import Counter


def count_words(text):
    return Counter(w.lower() for w in re.findall(r"[A-Za-z']+", text))


def top_words(counts, n):
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:n]


def main(argv=None):
    ap = argparse.ArgumentParser(description="Most common words in a file")
    ap.add_argument("file")
    ap.add_argument("--top", type=int, default=10)
    args = ap.parse_args(argv)
    with open(args.file, encoding="utf-8") as f:
        counts = count_words(f.read())
    for word, n in top_words(counts, args.top):
        print(f"{word} {n}")


if __name__ == "__main__":
    main()

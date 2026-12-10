def slugify(title: str, max_length: int = 60) -> str:
    """Turn a title into a URL slug.

    Rules, in order:
      1. Accented Latin letters become their plain ASCII letter ("Café" -> "cafe");
         any other non-ASCII character is dropped.
      2. Lowercase everything.
      3. "&" becomes the word "and".
      4. Every run of characters that are not a-z or 0-9 becomes a single "-".
      5. No "-" at the start or end.
      6. If longer than max_length, cut at max_length, then remove any "-" left
         at the end.

    An input with no letters or digits gives "".
    """
    raise NotImplementedError

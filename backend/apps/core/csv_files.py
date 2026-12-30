"""CSV files that open safely in a spreadsheet."""

FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def safe_cell(value):
    """A spreadsheet runs a cell that starts like a formula, and names come from
    people and imported files. An apostrophe makes it plain text."""
    text = "" if value is None else str(value)
    return f"'{text}" if text.startswith(FORMULA_STARTS) else text


def plain_cell(text):
    """What ``safe_cell`` was given, for a file that comes back."""
    return text[1:] if text[:1] == "'" and text[1:].startswith(FORMULA_STARTS) else text

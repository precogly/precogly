"""Links people type: a list of ``{"label": ..., "url": ...}``.

Every link must start with http:// or https://, whether it was typed, sent
through the API or imported, so a page never shows one that runs code.
"""

from urllib.parse import urlsplit

from django.core.exceptions import ValidationError


def is_web_link(url) -> bool:
    if not isinstance(url, str) or url != url.strip():
        return False
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and bool(parts.netloc)


def validate_web_link(url):
    if url and not is_web_link(url):
        raise ValidationError("A link must start with http:// or https://.")


def validate_links(links):
    if not isinstance(links, list):
        raise ValidationError("Links are a list.")
    for link in links:
        if not isinstance(link, dict) or set(link) - {"label", "url"}:
            raise ValidationError("Each link has a label and a url.")
        if not isinstance(link.get("label", ""), str):
            raise ValidationError("A link's label is text.")
        if not is_web_link(link.get("url")):
            raise ValidationError("A link must start with http:// or https://.")

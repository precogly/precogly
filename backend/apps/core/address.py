"""The address that starts every link Precogly gives out."""

from urllib.parse import urlsplit

from django.conf import settings


def address_open_in(request) -> str:
    """The address the person has open: what their browser says, and it is right
    whatever proxy sits in between.

    Only for links in what a signed-in Admin asks for. A request that anyone can
    make could name any address, and Precogly would email a link to a stranger's site.
    """
    for header in ("Origin", "Referer"):
        address = urlsplit(request.headers.get(header, ""))
        if address.scheme in ("http", "https") and address.netloc:
            return f"{address.scheme}://{address.netloc}"
    return settings.FRONTEND_URL or f"{request.scheme}://{request.get_host()}"

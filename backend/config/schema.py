"""The generated API schema (drf-spectacular)."""


def mark_version_for_release_please(result, generator, request, public):
    """A release raises the version in the settings, so it has to raise the one in the
    committed `openapi.yml` too. release-please's generic updater only touches lines
    between these markers, and a generated file can't carry them as comments. The
    schema a running Precogly serves is made for a request, and doesn't need them."""
    if request is None:
        marked_info = {}
        for key, value in result["info"].items():
            if key == "version":
                marked_info["x-release-please-start-version"] = True
                marked_info["version"] = value
                marked_info["x-release-please-end"] = True
            else:
                marked_info[key] = value
        result["info"] = marked_info
    return result

"""Reading what a request asks for."""

from rest_framework.exceptions import ValidationError


def id_from(values, name) -> int | None:
    """The id called ``name`` in a query string or a body. None without one, and a
    400 when it isn't a number, which the database would answer with an error."""
    value = values.get(name)
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not str(value).isdecimal():
        raise ValidationError({name: ["Must be a number."]})
    return int(value)

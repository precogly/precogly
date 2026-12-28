"""The one way to delete what someone signed."""

from contextlib import contextmanager

from django.db import connection, transaction


@contextmanager
def deleting_signed_records():
    """The database refuses to delete a signed version or an approved assessment,
    except in here. Only for a delete that an Admin asked for by name.

    The setting belongs to the transaction, so it can't stay on by accident.
    """
    with transaction.atomic():
        _allow("on")
        yield
        _allow("off")


def _allow(value: str) -> None:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT set_config('precogly.deletes_signed', %s, true)", [value]
        )

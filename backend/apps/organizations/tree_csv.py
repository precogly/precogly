"""The OU tree and the portfolio tree as CSV files.

A row says where it sits by its path, "Engineering/Payments", without the
organization itself. An import adds and changes. It never deletes, moves or
renames, and it saves every row or none. The preview is the same import, undone.
"""

import csv
import io
import re
from dataclasses import dataclass

from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.csv_files import plain_cell, safe_cell
from apps.core.permissions import IsAdmin

from .trees import lock_trees

MAX_ROWS = 500
MAX_BYTES = 1024 * 1024
ROOT_PATH = "/"
STANDARD_OU_TYPES = ("Department", "Team")


@dataclass
class Row:
    number: int
    """As the spreadsheet counts: the header is row 1."""
    names: tuple[str, ...]
    cells: dict[str, str]

    @property
    def key(self) -> tuple[str, ...]:
        return key_of(self.names)


def key_of(names) -> tuple[str, ...]:
    return tuple(name.casefold() for name in names)


def path_text(names) -> str:
    """A slash inside a name is written as ``\\/``."""
    return "/".join(name.replace("/", "\\/") for name in names) or ROOT_PATH


def names_in(path) -> tuple[str, ...]:
    if path == ROOT_PATH:
        return ()
    return tuple(
        part.replace("\\/", "/").strip() for part in re.split(r"(?<!\\)/", path)
    )


def nodes_by_names(model, *related) -> dict:
    """Every node by the names from below the root down to it. The root is ``()``."""
    nodes = model.objects.select_related("type", *related).in_bulk()

    def names_of(node):
        names = []
        while node.parent_id is not None:
            names.append(node.name)
            node = nodes[node.parent_id]
        return tuple(reversed(names))

    return {names_of(node): node for node in nodes.values()}


def nodes_by_key(model) -> dict:
    return {key_of(names): node for names, node in nodes_by_names(model).items()}


def read_file(upload, columns) -> tuple[list[Row], list[str]]:
    """The rows, and the headers of columns that mean nothing here."""
    if upload is None:
        raise ValidationError({"file": _("Choose a CSV file.")})
    if upload.size > MAX_BYTES:
        raise ValidationError({"file": _("The file is larger than 1 MB.")})
    try:
        text = upload.read().decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ValidationError(
            {
                "file": _(
                    "This is not a UTF-8 CSV file. In Excel, save it as "
                    '"CSV UTF-8 (Comma delimited)".'
                )
            }
        ) from error
    first_line = text.partition("\n")[0]
    # Excel separates with semicolons where the comma is the decimal sign.
    delimiter = max(",;\t", key=first_line.count)
    try:
        lines = list(csv.reader(io.StringIO(text, newline=""), delimiter=delimiter))
    except csv.Error as error:
        raise ValidationError({"file": _("This is not a CSV file.")}) from error

    given = [cell.strip() for cell in lines[0]] if lines else []
    headers = [header.casefold().replace(" ", "_") for header in given]
    if "path" not in headers:
        raise ValidationError(
            {
                "file": _("The first row has to name the columns: %(columns)s.")
                % {"columns": ", ".join(columns)}
            }
        )
    rows = []
    for number, line in enumerate(lines[1:], start=2):
        cells = {
            header: plain_cell(cell.strip())
            for header, cell in zip(headers, line, strict=False)
            if header in columns
        }
        if any(cells.values()):
            rows.append(Row(number, names_in(cells.get("path", "")), cells))
    if not rows:
        raise ValidationError({"file": _("The file has no rows.")})
    if len(rows) > MAX_ROWS:
        raise ValidationError(
            {
                "file": _("The file has more than %(limit)s rows. Split it up.")
                % {"limit": MAX_ROWS}
            }
        )
    ignored = [
        name
        for name, header in zip(given, headers, strict=True)
        if name and header not in columns
    ]
    return rows, ignored


def new_types(rows, known) -> list[tuple[str, bool]]:
    """The types the file uses and the tree doesn't have, highest level first, and
    whether each has to be allowed inside itself."""
    by_key = {row.key: row for row in rows}
    names, above, nests = {}, {}, set()
    for row in rows:
        name = row.cells.get("type", "")
        type_key = name.casefold()
        if not name or type_key in known or len(name) > 100:
            continue
        names.setdefault(type_key, name)
        parent_key = row.key[:-1]
        while parent_key:
            parent = by_key.get(parent_key)
            parent_type = parent.cells.get("type", "").casefold() if parent else ""
            if parent_type:
                if parent_type == type_key:
                    nests.add(type_key)
                else:
                    above.setdefault(type_key, set()).add(parent_type)
                break
            parent_key = parent_key[:-1]

    ordered, waiting = [], list(names)
    while waiting:
        # Two types that sit under each other have no right order. The rows say so.
        following = next(
            (key for key in waiting if not above.get(key, set()) & set(waiting)),
            waiting[0],
        )
        waiting.remove(following)
        ordered.append((names[following], following in nests))
    return ordered


def example_nodes(type_model, standard_types) -> list[tuple[tuple[str, ...], str]]:
    """Names and type of the nodes in the example: one below the other for every
    type, and a second one at the top."""
    types = list(type_model.objects.order_by("position").values_list("name", flat=True))
    types = types or list(standard_types)
    names = tuple(f"{type_name} A" for type_name in types)
    chain = [(names[: level + 1], type_name) for level, type_name in enumerate(types)]
    return [*chain, ((f"{types[0]} B",), types[0])]


def words_of(detail) -> str:
    if isinstance(detail, dict):
        return " ".join(words_of(value) for value in detail.values())
    if isinstance(detail, list):
        return " ".join(words_of(value) for value in detail)
    return str(detail)


class TreeCsvMixin:
    """Export and import of one tree. Goes with ``TreeNodeMixin``, whose rules and
    records every row passes through."""

    type_model = None
    csv_name = ""
    csv_columns = ("path", "type")
    csv_types = ()
    """The types of the example, for an organization that has named none."""

    def csv_cells(self, node) -> list[str]:
        """The cells of a node after its path and type."""
        raise NotImplementedError

    def csv_example_cells(self, names) -> list[str]:
        """The cells after path and type of a node in the example."""
        raise NotImplementedError

    def csv_values(self, cells) -> dict:
        """The fields the cells after path and type fill in. Blank ones say nothing."""
        raise NotImplementedError

    def _csv_file(self, name, rows) -> HttpResponse:
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{name}.csv"'
        # Without this mark Excel misreads letters such as é.
        response.write("\ufeff")
        writer = csv.writer(response)
        writer.writerow(self.csv_columns)
        writer.writerows([safe_cell(cell) for cell in row] for row in rows)
        return response

    @extend_schema(responses={(200, "text/csv"): OpenApiTypes.STR})
    @action(
        detail=False,
        methods=["get"],
        url_path="export-csv",
        permission_classes=[IsAuthenticated, IsAdmin],
    )
    def export_csv(self, request):
        """The whole tree as a CSV file that can be imported again."""
        nodes = nodes_by_names(self.node_model)
        return self._csv_file(
            f"{self.csv_name}-{timezone.localdate()}",
            (
                [
                    path_text(names),
                    nodes[names].type.name if nodes[names].type else "",
                    *self.csv_cells(nodes[names]),
                ]
                for names in sorted(nodes, key=key_of)
                if names
            ),
        )

    @extend_schema(responses=dict)
    @action(
        detail=False,
        methods=["get"],
        url_path="example-csv",
        permission_classes=[IsAuthenticated, IsAdmin],
    )
    def example_csv(self, request):
        """The cells of a small file, to show what one looks like, with the organization's own types if it has
        named any."""
        rows = [
            (path_text(names), type_name, *self.csv_example_cells(names))
            for names, type_name in example_nodes(self.type_model, self.csv_types)
        ]
        return Response(
            {
                "columns": self.csv_columns,
                "rows": [[safe_cell(cell) for cell in row] for row in rows],
            }
        )

    @extend_schema(
        request={
            "multipart/form-data": {
                "type": "object",
                "properties": {
                    "file": {"type": "string", "format": "binary"},
                    "confirm": {"type": "boolean"},
                },
                "required": ["file"],
            }
        },
        responses=dict,
    )
    @action(
        detail=False,
        methods=["post"],
        url_path="import-csv",
        permission_classes=[IsAuthenticated, IsAdmin],
    )
    def import_csv(self, request):
        """What the file would do. With ``confirm`` it is also saved, unless a row
        has an error."""
        rows, ignored = read_file(request.FILES.get("file"), self.csv_columns)
        confirmed = request.data.get("confirm") == "true"
        with transaction.atomic():
            found = self._import_rows(rows)
            saved = confirmed and not found["errors"]
            if not saved:
                transaction.set_rollback(True)
        return Response({**found, "ignored_columns": ignored, "saved": saved})

    def _import_rows(self, rows) -> dict:
        organization = lock_trees()
        types = {row.name.casefold(): row for row in self.type_model.objects.all()}
        last = max((row.position for row in types.values()), default=0)
        added_types = new_types(rows, types)
        for position, (name, can_nest) in enumerate(added_types, start=last + 1):
            types[name.casefold()] = self.type_model.objects.create(
                organization=organization,
                name=name,
                can_nest=can_nest,
                position=position,
            )

        nodes = nodes_by_key(self.node_model)
        added, changed, unchanged, errors = [], [], 0, []
        first_seen = {}
        # Parents first, wherever they are in the file.
        for row in sorted(rows, key=lambda row: len(row.names)):
            try:
                if row.key in first_seen:
                    raise ValidationError(
                        _("The same path as row %(number)s.")
                        % {"number": first_seen[row.key]}
                    )
                first_seen[row.key] = row.number
                with transaction.atomic():
                    outcome = self._import_row(row, nodes, types)
            except ValidationError as error:
                errors.append({"row": row.number, "message": words_of(error.detail)})
                continue
            if outcome is None:
                unchanged += 1
            else:
                (added if outcome == "added" else changed).append(path_text(row.names))
        return {
            "added": added,
            "changed": changed,
            "unchanged": unchanged,
            "new_types": [name for name, _can_nest in added_types],
            "errors": sorted(errors, key=lambda error: error["row"]),
        }

    def _import_row(self, row, nodes, types) -> str | None:
        if not row.names or not all(row.names):
            raise ValidationError(
                _("The path needs a name, or names with a / between them.")
            )
        parent = nodes.get(row.key[:-1])
        if parent is None:
            raise ValidationError(
                _(
                    "There is no %(parent)s to put it under. Add a row for it, or fix it."
                )
                % {"parent": path_text(row.names[:-1])}
            )
        values = self.csv_values(row.cells)
        type_name = row.cells.get("type")
        if type_name:
            node_type = types.get(type_name.casefold())
            if node_type is None:
                raise ValidationError(_("The name of the type is too long."))
            values["type"] = node_type.pk

        node = nodes.get(row.key)
        if node is None:
            serializer = self.get_serializer(
                data={"name": row.names[-1], "parent": parent.pk, **values}
            )
            serializer.is_valid(raise_exception=True)
            self.perform_create(serializer)
            nodes[row.key] = serializer.instance
            return "added"

        changes = {
            field: value
            for field, value in values.items()
            if getattr(node, self.node_model._meta.get_field(field).attname) != value
        }
        if not changes:
            return None
        serializer = self.get_serializer(node, data=changes, partial=True)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        return "changed"

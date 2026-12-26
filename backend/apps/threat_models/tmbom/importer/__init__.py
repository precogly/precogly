"""Import: a CycloneDX 2.0 TM-BOM document into a new threat model."""

from .document import import_document
from .state import TmBomImportError

__all__ = ["TmBomImportError", "import_document"]

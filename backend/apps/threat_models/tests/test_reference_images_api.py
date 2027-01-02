"""Reference images: who may add, see and delete one, and what is taken."""

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.test import APIClient

from apps.threat_models import serializers
from apps.threat_models.models import ThreatModelReferenceImage
from apps.threats.tests.test_threat_api import ThreatSetup

pytestmark = pytest.mark.django_db


@pytest.fixture
def setup(tmp_path):
    with override_settings(MEDIA_ROOT=tmp_path):
        yield ThreatSetup()


def client_of(actor):
    client = APIClient()
    if actor is not None:
        client.force_authenticate(getattr(actor, "user", actor))
    return client


def picture(name="board.png", image_format="PNG"):
    content = io.BytesIO()
    Image.new("RGB", (4, 4)).save(content, image_format)
    return SimpleUploadedFile(name, content.getvalue())


def upload(setup, actor, file):
    return client_of(actor).post(
        f"/api/threat-models/{setup.model.pk}/reference-images/upload/",
        {"image": file, "filename": "board"},
        format="multipart",
    )


def test_only_people_who_can_read_the_model_get_the_picture(setup):
    added = upload(setup, setup.engineer, picture())
    assert added.status_code == 201, added.data
    url = f"/api/reference-images/{added.data['id']}/"
    assert added.data["image_url"] == f"{url}file/"

    seen = client_of(setup.person("reader", "auditor")).get(f"{url}file/")
    assert seen.status_code == 200
    assert seen["Content-Type"] == "image/png"
    assert seen["X-Content-Type-Options"] == "nosniff"
    assert "private" in seen["Cache-Control"]
    b"".join(seen.streaming_content)

    assert client_of(None).get(f"{url}file/").status_code == 401
    outsider = client_of(setup.outsider())
    for address in (url, f"{url}file/"):
        assert outsider.get(address).status_code == 404
    assert outsider.get("/api/reference-images/").data["results"] == []
    nested = f"/api/threat-models/{setup.other_model.pk}/reference-images/"
    assert (
        client_of(setup.engineer).get(f"{nested}{added.data['id']}/file/").status_code
        == 404
    )


def test_writing_needs_write_on_the_model(setup):
    reader = setup.person("reader", "auditor")
    outsider = setup.outsider()
    assert upload(setup, reader, picture()).status_code == 403
    assert upload(setup, outsider, picture()).status_code == 404
    added = upload(setup, setup.engineer, picture()).data
    url = f"/api/reference-images/{added['id']}/"
    for actor, status in ((reader, 403), (outsider, 404)):
        client = client_of(actor)
        assert client.patch(url, {"description": "x"}).status_code == status
        assert client.delete(url).status_code == status
    assert client_of(setup.engineer).delete(url).status_code == 204
    assert not ThreatModelReferenceImage.objects.exists()


def test_the_content_decides_the_type_and_the_name_is_our_own(setup):
    added = upload(setup, setup.engineer, picture("../../evil.gif", "JPEG"))
    assert added.status_code == 201, added.data
    stored = ThreatModelReferenceImage.objects.get().image.name
    assert stored.endswith(".jpg") and "evil" not in stored and ".." not in stored


@pytest.mark.parametrize(
    "file",
    [
        picture("a.gif", "GIF"),
        SimpleUploadedFile("a.png", b"<svg onload='alert(1)'/>"),
        SimpleUploadedFile("a.png", b""),
    ],
)
def test_other_files_are_refused(setup, file):
    file.seek(0)
    assert upload(setup, setup.engineer, file).status_code == 400
    assert not ThreatModelReferenceImage.objects.exists()


def test_a_picture_over_the_limit_is_refused(setup, monkeypatch):
    monkeypatch.setattr(serializers, "IMAGE_MAX_BYTES", 10)
    response = upload(setup, setup.engineer, picture())
    assert response.status_code == 400
    assert "larger" in str(response.data)

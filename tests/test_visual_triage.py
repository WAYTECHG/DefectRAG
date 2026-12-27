"""Unit and API tests for the optional Qwen3.5-4B visual second-check module."""

from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from backend.config import Settings
from backend.main import create_app
from backend.visual_triage import (
    ANOMALY_OPTIONS,
    LOCATION_OPTIONS,
    LocalVisualTriage,
    VisualTriageUnavailable,
    format_question_prompt,
    load_reference_photo,
    parse_vlm_choice,
    resize_for_vlm,
)
from tests.test_application import SoftwareDetector, SoftwareWorkflow


class SoftwareVisualTriage:
    """Fast deterministic visual-triage stub for API route tests."""

    def __init__(self, configured: bool = True, fail_unavailable: bool = False):
        self.configured = configured
        self.fail_unavailable = fail_unavailable
        self.calls: list[dict] = []

    def is_configured(self) -> bool:
        return self.configured

    def inspect(self, image: Image.Image, record: dict) -> dict:
        if self.fail_unavailable:
            raise VisualTriageUnavailable("Adapter weights not installed")
        self.calls.append({"size": image.size, "category": record["category"], "id": record["id"]})
        return {
            "status": "ok",
            "category": record["category"],
            "reference_id": "ref-001",
            "used_reference": True,
            "defect_detected": True,
            "defect_type": "Chip around edge or corner",
            "location": "Top left.",
            "checks": [
                {"step": "anomaly", "answer": "A", "choice": "Yes.", "json_valid": True},
                {"step": "defect_type", "answer": "A", "choice": "Chip around edge or corner", "json_valid": True},
                {"step": "location", "answer": "A", "choice": "Top left.", "json_valid": True},
            ],
            "device": "software-fixture",
            "inference_ms": 42,
        }


def _sample_jpeg_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (96, 96), color=(140, 120, 100)).save(buf, format="JPEG")
    return buf.getvalue()


def test_parse_vlm_choice_handles_strict_json_fences_thinking_and_fallbacks():
    letter, choice, strict = parse_vlm_choice('{"answer": "A", "choice": "Yes."}', ANOMALY_OPTIONS)
    assert (letter, choice, strict) == ("A", "Yes.", True)

    fenced = '<think>\n\n</think>\n```json\n{"answer": "c", "choice": "Center."}\n```'
    letter, choice, strict = parse_vlm_choice(fenced, LOCATION_OPTIONS)
    assert (letter, choice, strict) == ("C", "Center.", True)

    letter, choice, strict = parse_vlm_choice("I think the answer is B.", ANOMALY_OPTIONS)
    assert (letter, choice, strict) == ("B", "No.", False)

    letter, choice, strict = parse_vlm_choice("unsure", ANOMALY_OPTIONS)
    assert (letter, choice, strict) == (None, "", False)


def test_resize_and_prompt_formatting():
    tall = Image.new("RGB", (400, 896), color=(50, 60, 70))
    resized = resize_for_vlm(tall, max_edge=448)
    assert max(resized.size) == 448
    assert resized.size == (200, 448)

    prompt = format_question_prompt("macaroni1", "Is there any defect in the object?", ANOMALY_OPTIONS, True)
    assert "Image 1 is a normal reference photo" in prompt
    assert "A. Yes." in prompt
    assert "B. No." in prompt


def test_load_reference_photo_uses_bundled_library_when_present():
    root = Path(__file__).resolve().parents[1]
    ref_file = root / "frontend" / "public" / "assets" / "references" / "candle.json"
    if ref_file.is_file():
        image, ref_id = load_reference_photo(root, "candle", {"references": []})
        assert image is not None
        assert ref_id != ""

    missing_img, missing_id = load_reference_photo(root, "nonexistent_product", {"references": []})
    assert missing_img is None
    assert missing_id == ""


def test_local_visual_triage_unconfigured_by_default(tmp_path):
    settings = Settings(data=tmp_path, vlm_adapter=str(tmp_path / "missing_adapter"))
    engine = LocalVisualTriage(settings)
    assert engine.is_configured() is False


def test_visual_triage_endpoint_roundtrip_and_health_flag(tmp_path):
    stub = SoftwareVisualTriage(configured=True)
    app = create_app(
        Settings(data=tmp_path),
        SoftwareDetector(),
        SoftwareWorkflow(),
        visual_triage=stub,
    )
    with TestClient(app) as client:
        health = client.get("/api/health").json()["data"]
        assert health["visual_triage_enabled"] is True

        created = client.post(
            "/api/inspect",
            data={"category": "macaroni1", "batch": "vlm-test"},
            files={"file": ("sample.jpg", _sample_jpeg_bytes(), "image/jpeg")},
        )
        assert created.status_code == 200
        inspection_id = created.json()["data"]["id"]

        triage = client.post(f"/api/inspections/{inspection_id}/visual-triage")
        assert triage.status_code == 200
        payload = triage.json()["data"]
        assert payload["inspection_id"] == inspection_id
        assert payload["defect_detected"] is True
        assert payload["defect_type"] == "Chip around edge or corner"
        assert payload["location"] == "Top left."
        assert len(stub.calls) == 1

        bad_id = client.post("/api/inspections/not-valid-id/visual-triage")
        assert bad_id.status_code == 422

        missing = client.post(f"/api/inspections/{'a' * 32}/visual-triage")
        assert missing.status_code == 404


def test_visual_triage_endpoint_returns_503_when_unconfigured(tmp_path):
    stub = SoftwareVisualTriage(configured=False)
    app = create_app(
        Settings(data=tmp_path),
        SoftwareDetector(),
        SoftwareWorkflow(),
        visual_triage=stub,
    )
    with TestClient(app) as client:
        health = client.get("/api/health").json()["data"]
        assert health["visual_triage_enabled"] is False

        created = client.post(
            "/api/inspect",
            data={"category": "candle", "batch": "vlm-off"},
            files={"file": ("sample.jpg", _sample_jpeg_bytes(), "image/jpeg")},
        )
        inspection_id = created.json()["data"]["id"]

        triage = client.post(f"/api/inspections/{inspection_id}/visual-triage")
        assert triage.status_code == 503

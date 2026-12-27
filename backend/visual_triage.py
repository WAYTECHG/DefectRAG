"""Visual second-check engine powered by the fine-tuned Qwen3.5-4B LoRA adapter.

Takes a saved inspection photo and the closest normal reference photo (from
frontend/public/assets/references/<category>.json) and runs structured visual
checks matching the MMAD prompt format used during fine-tuning.

Loading is completely lazy: when the adapter folder is absent or optional
dependencies (transformers >= 5.2, peft) are not installed, the rest of
DefectRAG continues to run normally and this feature simply reports unavailable.
"""

from __future__ import annotations

import base64
from io import BytesIO
import json
import re
import threading
import time
from pathlib import Path
from typing import Any

from PIL import Image

from .config import Settings

SYSTEM_PROMPT = (
    "You are an industrial visual inspection assistant. "
    "Examine the product photo carefully and answer the multiple-choice inspection question. "
    'Respond with valid JSON only, using exact keys: {"answer": "<letter>", "choice": "<option text>"}.'
)

MAX_IMAGE_EDGE = 448
MAX_NEW_TOKENS = 64

ANOMALY_OPTIONS: dict[str, str] = {
    "A": "Yes.",
    "B": "No.",
}

LOCATION_OPTIONS: dict[str, str] = {
    "A": "Top left.",
    "B": "Top right.",
    "C": "Center.",
    "D": "Bottom area.",
}

# Common VisA defect patterns per product (4 choices matching MMAD training structure).
PRODUCT_DEFECT_OPTIONS: dict[str, dict[str, str]] = {
    "candle": {
        "A": "Irregular piece missing or broken wax",
        "B": "Weird or damaged candle wick",
        "C": "Surface stain, discoloration, or foreign spot",
        "D": "Crack or melted deformation",
    },
    "capsules": {
        "A": "Scratch or surface scuff",
        "B": "Discoloration or dark spot",
        "C": "Crack, leak, or broken shell",
        "D": "Deformed or dented capsule",
    },
    "cashew": {
        "A": "Broken or chipped piece",
        "B": "Dark spot or burnt mark",
        "C": "Small hole or surface pit",
        "D": "Surface scratch or discoloration",
    },
    "chewinggum": {
        "A": "Corner missing or chipped edge",
        "B": "Surface scratch or crack",
        "C": "Discoloration or smudge",
        "D": "Small hole or indentation",
    },
    "fryum": {
        "A": "Broken or missing piece",
        "B": "Burnt spot or discoloration",
        "C": "Crack or split edge",
        "D": "Deformed or irregular shape",
    },
    "macaroni1": {
        "A": "Chip around edge or corner",
        "B": "Crack or split surface",
        "C": "Small hole or pit",
        "D": "Dark spot or discoloration",
    },
    "macaroni2": {
        "A": "Small chip around edge",
        "B": "Crack or broken end",
        "C": "Small hole or dent",
        "D": "Surface stain or discoloration",
    },
    "pcb1": {
        "A": "Missing component",
        "B": "Bent or misaligned pin",
        "C": "Surface scratch or smudge",
        "D": "Solder defect or bridge",
    },
    "pcb2": {
        "A": "Missing component",
        "B": "Bent or misaligned component",
        "C": "Scratch or surface damage",
        "D": "Solder bridge or contamination",
    },
    "pcb3": {
        "A": "Missing component",
        "B": "Bent or misaligned part",
        "C": "Surface scratch or smudge",
        "D": "Solder flaw or burnt mark",
    },
    "pcb4": {
        "A": "Missing component",
        "B": "Extra or misplaced component",
        "C": "Scratch, crack, or surface mark",
        "D": "Solder bridge or wrong alignment",
    },
    "pipe_fryum": {
        "A": "Broken or missing section",
        "B": "Crack or split wall",
        "C": "Dark spot or discoloration",
        "D": "Deformed or crushed shape",
    },
}

DEFAULT_DEFECT_OPTIONS: dict[str, str] = {
    "A": "Missing part or edge chip",
    "B": "Crack or structural break",
    "C": "Surface scratch or dent",
    "D": "Stain or discoloration",
}


class VisualTriageUnavailable(RuntimeError):
    """Raised when the visual second-check model or adapter is not ready."""


def resize_for_vlm(image: Image.Image, max_edge: int = MAX_IMAGE_EDGE) -> Image.Image:
    rgb = image.convert("RGB")
    width, height = rgb.size
    longest = max(width, height)
    if longest <= max_edge:
        return rgb
    scale = max_edge / float(longest)
    new_width = max(32, int(round(width * scale)))
    new_height = max(32, int(round(height * scale)))
    return rgb.resize((new_width, new_height), Image.Resampling.LANCZOS)


def format_question_prompt(
    category: str,
    question: str,
    options: dict[str, str],
    has_reference: bool,
) -> str:
    option_lines = []
    for letter, text in sorted(options.items()):
        option_lines.append(f"{letter}. {text}")
    options_block = "\n".join(option_lines)
    product_name = category.replace("_", " ")

    if has_reference:
        intro = (
            f"Product category: {product_name}.\n"
            "Image 1 is a normal reference photo of this product. "
            "Image 2 is the inspection photo to evaluate."
        )
    else:
        intro = f"Product category: {product_name}.\nInspect the photo carefully."

    return (
        f"{intro}\n\n"
        f"Question: {question}\n"
        f"Options:\n{options_block}\n\n"
        'Return JSON only: {"answer": "<letter>", "choice": "<option text>"}'
    )


def parse_vlm_choice(raw_text: str, options: dict[str, str]) -> tuple[str | None, str, bool]:
    """Return (letter, option_text, strict_json_valid)."""
    valid_letters = {letter.upper() for letter in options}
    text = raw_text.strip()
    if "</think>" in text:
        text = text.split("</think>", 1)[1].strip()

    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    candidate = fence_match.group(1) if fence_match else text

    try:
        parsed = json.loads(candidate)
        if isinstance(parsed, dict) and "answer" in parsed:
            letter = str(parsed["answer"]).strip().upper()
            if letter in valid_letters:
                return letter, options[letter], True
    except json.JSONDecodeError:
        pass

    brace_match = re.search(r"\{.*?\}", text, flags=re.DOTALL)
    if brace_match:
        try:
            parsed = json.loads(brace_match.group(0))
            if isinstance(parsed, dict) and "answer" in parsed:
                letter = str(parsed["answer"]).strip().upper()
                if letter in valid_letters:
                    return letter, options[letter], False
        except json.JSONDecodeError:
            pass

    field_match = re.search(r'"answer"\s*:\s*"([A-D])"', text, flags=re.IGNORECASE)
    if field_match:
        letter = field_match.group(1).upper()
        if letter in valid_letters:
            return letter, options[letter], False

    letter_match = re.search(r"\b([A-D])\b", text)
    if letter_match:
        letter = letter_match.group(1).upper()
        if letter in valid_letters:
            return letter, options[letter], False

    return None, "", False


def load_reference_photo(
    root: Path,
    category: str,
    record: dict[str, Any],
    extra_dirs: list[Path] | None = None,
) -> tuple[Image.Image | None, str]:
    """Load the closest normal reference thumbnail stored in assets/references/."""
    references = record.get("references") or []
    wanted_id = ""
    if references and isinstance(references[0], dict):
        wanted_id = str(references[0].get("id") or "")

    candidates: list[Path] = []
    if extra_dirs:
        for directory in extra_dirs:
            candidates.append(directory / f"{category}.json")
    candidates.extend(
        [
            root / "frontend" / "public" / "assets" / "references" / f"{category}.json",
            root / "frontend" / "dist" / "assets" / "references" / f"{category}.json",
        ]
    )
    library_path = None
    for path in candidates:
        if path.is_file():
            library_path = path
            break

    if library_path is None:
        return None, ""

    try:
        payload = json.loads(library_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None, ""

    items = payload.get("items") or []
    selected = None
    if wanted_id:
        for item in items:
            if str(item.get("id") or "") == wanted_id:
                selected = item
                break
    if selected is None and items:
        selected = items[0]
    if selected is None:
        return None, ""

    thumb_uri = str(selected.get("thumb") or "")
    if "," not in thumb_uri:
        return None, ""

    encoded = thumb_uri.split(",", 1)[1]
    try:
        raw_bytes = base64.b64decode(encoded)
        with Image.open(BytesIO(raw_bytes)) as opened:
            ref_image = opened.convert("RGB")
            ref_image.load()
        return ref_image, str(selected.get("id") or "")
    except (ValueError, OSError):
        return None, ""


class LocalVisualTriage:
    """Lazy-loading Qwen3.5-4B + LoRA visual triage engine."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.lock = threading.Lock()
        self.model: Any = None
        self.processor: Any = None
        self.device_label = "unloaded"

    def adapter_path(self) -> Path:
        return Path(self.settings.vlm_adapter)

    def is_configured(self) -> bool:
        adapter_dir = self.adapter_path()
        return adapter_dir.is_dir() and (adapter_dir / "adapter_config.json").is_file()

    def _ensure_loaded(self) -> None:
        if self.model is not None and self.processor is not None:
            return
        if not self.is_configured():
            raise VisualTriageUnavailable(
                "Visual second check is not configured on this computer yet. "
                "Place the trained adapter folder at models/vlm_qwen35_adapter/ to enable it."
            )

        try:
            import torch
            import transformers
            from peft import PeftModel
            from transformers import AutoModelForImageTextToText, AutoProcessor
        except ImportError as exc:
            raise VisualTriageUnavailable(
                "Visual second check requires transformers >= 5.2, peft, and accelerate in this Python environment."
            ) from exc

        major_version = int(transformers.__version__.split(".", 1)[0])
        if major_version < 5:
            raise VisualTriageUnavailable(
                f"Visual second check requires transformers >= 5.2 (found {transformers.__version__})."
            )

        has_cuda = torch.cuda.is_available()
        quant_mode = self.settings.vlm_quantization.strip().lower()
        use_4bit = False
        if quant_mode == "4bit":
            use_4bit = True
        elif quant_mode == "auto" and has_cuda:
            vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)
            use_4bit = vram_gb < 14.0

        dtype = torch.bfloat16 if (has_cuda and torch.cuda.is_bf16_supported()) else torch.float16
        load_kwargs: dict[str, Any] = {
            "device_map": "auto" if has_cuda else "cpu",
            "dtype": dtype if has_cuda else torch.float32,
        }

        if use_4bit:
            try:
                from transformers import BitsAndBytesConfig
            except ImportError as exc:
                raise VisualTriageUnavailable(
                    "4-bit loading on an 8 GB GPU requires bitsandbytes to be installed."
                ) from exc
            load_kwargs["quantization_config"] = BitsAndBytesConfig(
                load_in_4bit=True,
                bnb_4bit_quant_type="nf4",
                bnb_4bit_use_double_quant=True,
                bnb_4bit_compute_dtype=dtype,
            )

        adapter_dir = self.adapter_path()
        processor_source = (
            str(adapter_dir) if (adapter_dir / "preprocessor_config.json").is_file() else self.settings.vlm_model_id
        )
        processor = AutoProcessor.from_pretrained(processor_source)
        base_model = AutoModelForImageTextToText.from_pretrained(self.settings.vlm_model_id, **load_kwargs)
        peft_model = PeftModel.from_pretrained(base_model, str(adapter_dir))
        peft_model.eval()

        self.processor = processor
        self.model = peft_model
        if has_cuda:
            self.device_label = f"cuda:{'4bit' if use_4bit else 'bf16'}"
        else:
            self.device_label = "cpu"

    def _ask_one(
        self,
        category: str,
        question: str,
        options: dict[str, str],
        query_image: Image.Image,
        ref_image: Image.Image | None,
    ) -> dict[str, Any]:
        import torch

        images: list[Image.Image] = []
        user_content: list[dict[str, Any]] = []

        if ref_image is not None:
            images.append(ref_image)
            user_content.append({"type": "text", "text": "Reference normal photo:"})
            user_content.append({"type": "image"})

        images.append(query_image)
        user_content.append({"type": "text", "text": "Inspection photo:"})
        user_content.append({"type": "image"})
        prompt_body = format_question_prompt(category, question, options, has_reference=ref_image is not None)
        user_content.append({"type": "text", "text": prompt_body})

        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_content},
        ]
        prompt_text = self.processor.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
            enable_thinking=False,
        )
        inputs = self.processor(
            text=[prompt_text],
            images=images,
            return_tensors="pt",
        )
        device = next(self.model.parameters()).device
        inputs = {key: value.to(device) for key, value in inputs.items()}
        input_len = inputs["input_ids"].shape[1]

        with torch.inference_mode():
            output_ids = self.model.generate(
                **inputs,
                max_new_tokens=MAX_NEW_TOKENS,
                do_sample=False,
                pad_token_id=self.processor.tokenizer.pad_token_id,
            )
        generated_ids = output_ids[0, input_len:]
        raw_output = self.processor.tokenizer.decode(generated_ids, skip_special_tokens=True).strip()
        letter, choice_text, json_valid = parse_vlm_choice(raw_output, options)

        return {
            "question": question,
            "answer": letter,
            "choice": choice_text,
            "json_valid": json_valid,
            "raw_output": raw_output,
        }

    def inspect(self, image: Image.Image, record: dict[str, Any]) -> dict[str, Any]:
        started = time.perf_counter()
        category = str(record.get("category") or "")
        verdict = str(record.get("verdict") or "")

        query_resized = resize_for_vlm(image, MAX_IMAGE_EDGE)
        ref_raw, ref_id = load_reference_photo(self.settings.root, category, record)
        ref_resized = resize_for_vlm(ref_raw, MAX_IMAGE_EDGE) if ref_raw is not None else None

        with self.lock:
            self._ensure_loaded()
            anomaly_check = self._ask_one(
                category,
                "Is there any defect in the object?",
                ANOMALY_OPTIONS,
                query_resized,
                ref_resized,
            )
            defect_detected = anomaly_check["answer"] == "A"
            checks = [{"step": "anomaly", **anomaly_check}]

            defect_type = ""
            location = ""
            should_detail = defect_detected or verdict in ("Anomalous", "Uncertain")
            if should_detail:
                defect_options = PRODUCT_DEFECT_OPTIONS.get(category, DEFAULT_DEFECT_OPTIONS)
                type_check = self._ask_one(
                    category,
                    "There is a defect in the object. What is the type of the defect?",
                    defect_options,
                    query_resized,
                    ref_resized,
                )
                loc_check = self._ask_one(
                    category,
                    "There is a defect in the object. Where is the defect?",
                    LOCATION_OPTIONS,
                    query_resized,
                    ref_resized,
                )
                defect_type = str(type_check["choice"] or "")
                location = str(loc_check["choice"] or "")
                checks.append({"step": "defect_type", **type_check})
                checks.append({"step": "location", **loc_check})

        elapsed_ms = int(round((time.perf_counter() - started) * 1000))
        return {
            "status": "ok",
            "category": category,
            "reference_id": ref_id,
            "used_reference": ref_resized is not None,
            "defect_detected": defect_detected,
            "defect_type": defect_type,
            "location": location,
            "checks": checks,
            "device": self.device_label,
            "inference_ms": elapsed_ms,
        }

"""ZeroGPU runner for the unified Qwen3.5-4B LoRA adapter (Visual second check + Evidence Assistant)."""

import os
import re
import time
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
import spaces
import torch

from backend.visual_triage import (
    ANOMALY_OPTIONS,
    DEFAULT_DEFECT_OPTIONS,
    LOCATION_OPTIONS,
    MAX_IMAGE_EDGE,
    MAX_NEW_TOKENS,
    PRODUCT_DEFECT_OPTIONS,
    SYSTEM_PROMPT,
    format_question_prompt,
    load_reference_photo,
    parse_vlm_choice,
    resize_for_vlm,
)

BASE_MODEL_ID = os.getenv("DEFECTRAG_VLM_MODEL", "Qwen/Qwen3.5-4B")
ADAPTER_REPO_ID = os.getenv("DEFECTRAG_VLM_ADAPTER_ID", "Wizzas/defectrag-qwen35-4b-unified-adapter")
ADAPTER_REVISION = os.getenv("DEFECTRAG_VLM_ADAPTER_REVISION", "ba6627dc1ab1e5544a1a68594c03ce40c213875c")
# Adapter repo is public; avoid sending a repo-scoped Space HF_TOKEN that lacks access to other repos.
ADAPTER_TOKEN: str | bool = os.getenv("DEFECTRAG_VLM_TOKEN") or False
ENABLED = os.getenv("DEFECTRAG_VLM_ENABLED", "1") == "1" and bool(ADAPTER_REVISION)

EVIDENCE_SYSTEM_PROMPT = (
    "Follow the application instructions. Return only valid JSON matching the supplied schema. "
    "No markdown fences or commentary."
)
MAX_EVIDENCE_INPUT_TOKENS = 4096
MAX_EVIDENCE_NEW_TOKENS = 384

VLM_PROCESSOR: Any = None
VLM_MODEL: Any = None
VLM_LOAD_ERROR: str = ""

if os.getenv("SPACES_ZERO_GPU") == "1" and ENABLED:
    try:
        from peft import PeftConfig, get_peft_model, set_peft_model_state_dict
        from peft.utils.save_and_load import load_peft_weights
        from transformers import AutoModelForImageTextToText, AutoProcessor

        VLM_PROCESSOR = AutoProcessor.from_pretrained(
            ADAPTER_REPO_ID,
            revision=ADAPTER_REVISION,
            token=ADAPTER_TOKEN,
        )
        base_model = AutoModelForImageTextToText.from_pretrained(
            BASE_MODEL_ID,
            dtype=torch.bfloat16,
            attn_implementation="sdpa",
            token=False,
        )
        peft_config = PeftConfig.from_pretrained(
            ADAPTER_REPO_ID,
            revision=ADAPTER_REVISION,
            token=ADAPTER_TOKEN,
        )
        peft_model = get_peft_model(base_model, peft_config)
        # Force CPU safetensors read so ZeroGPU's startup CUDA stub is never called by safetensors.
        adapter_weights = load_peft_weights(
            ADAPTER_REPO_ID,
            device="cpu",
            revision=ADAPTER_REVISION,
            token=ADAPTER_TOKEN,
        )
        set_peft_model_state_dict(peft_model, adapter_weights)
        VLM_MODEL = peft_model.merge_and_unload().eval().to("cuda")
        VLM_MODEL.requires_grad_(False)
        print("[visual_triage_gpu] Loaded and merged Qwen3.5-4B LoRA adapter into ZeroGPU.", flush=True)
    except Exception as exc:  # noqa: BLE001 - never break Space startup if optional VLM fails to load
        VLM_PROCESSOR = None
        VLM_MODEL = None
        VLM_LOAD_ERROR = f"{type(exc).__name__}: {exc}"
        print(f"[visual_triage_gpu] Disabled on startup: {VLM_LOAD_ERROR}", flush=True)


def is_available() -> bool:
    return VLM_MODEL is not None and VLM_PROCESSOR is not None


def _ask_batch(
    category: str,
    items: list[tuple[str, dict[str, str]]],
    query_image: Image.Image,
    ref_image: Image.Image | None,
) -> list[dict[str, Any]]:
    """Run one or more inspection questions against the same image pair in a single batched generate()."""
    prompt_texts: list[str] = []
    batch_images: list[list[Image.Image]] = []

    for question, options in items:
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
        prompt_text = VLM_PROCESSOR.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
            enable_thinking=False,
        )
        prompt_texts.append(prompt_text)
        batch_images.append(images)

    VLM_PROCESSOR.tokenizer.padding_side = "left"
    inputs = VLM_PROCESSOR(text=prompt_texts, images=batch_images, padding=True, return_tensors="pt")
    inputs = {key: value.to("cuda") for key, value in inputs.items()}
    input_len = inputs["input_ids"].shape[1]

    output_ids = VLM_MODEL.generate(
        **inputs,
        max_new_tokens=MAX_NEW_TOKENS,
        do_sample=False,
        use_cache=True,
        pad_token_id=VLM_PROCESSOR.tokenizer.pad_token_id,
    )
    generated_ids = output_ids[:, input_len:]
    decoded_list = VLM_PROCESSOR.tokenizer.batch_decode(generated_ids, skip_special_tokens=True)

    results: list[dict[str, Any]] = []
    for (question, options), raw_text in zip(items, decoded_list):
        raw_output = raw_text.strip()
        letter, choice_text, json_valid = parse_vlm_choice(raw_output, options)
        results.append(
            {
                "question": question,
                "answer": letter,
                "choice": choice_text,
                "json_valid": json_valid,
                "raw_output": raw_output,
            }
        )
    return results


def _ask_one(
    category: str,
    question: str,
    options: dict[str, str],
    query_image: Image.Image,
    ref_image: Image.Image | None,
) -> dict[str, Any]:
    return _ask_batch(category, [(question, options)], query_image, ref_image)[0]


@spaces.GPU(duration=60)
@torch.inference_mode()
def run_visual_triage_gpu(
    query_rgb: np.ndarray,
    ref_rgb: np.ndarray | None,
    category: str,
    verdict: str,
    ref_id: str,
) -> dict[str, Any]:
    if not is_available():
        raise RuntimeError("Visual second check model is not loaded on this Space")

    started = time.perf_counter()
    if next(VLM_MODEL.parameters()).device.type != "cuda":
        VLM_MODEL.to("cuda")
    query_image = resize_for_vlm(Image.fromarray(query_rgb), MAX_IMAGE_EDGE)
    ref_image = resize_for_vlm(Image.fromarray(ref_rgb), MAX_IMAGE_EDGE) if ref_rgb is not None else None

    anomaly_check = _ask_one(
        category,
        "Is there any defect in the object?",
        ANOMALY_OPTIONS,
        query_image,
        ref_image,
    )
    defect_detected = anomaly_check["answer"] == "A"
    checks = [{"step": "anomaly", **anomaly_check}]

    defect_type = ""
    location = ""
    should_detail = defect_detected or verdict in ("Anomalous", "Uncertain")
    if should_detail:
        defect_options = PRODUCT_DEFECT_OPTIONS.get(category, DEFAULT_DEFECT_OPTIONS)
        type_check, loc_check = _ask_batch(
            category,
            [
                ("There is a defect in the object. What is the type of the defect?", defect_options),
                ("There is a defect in the object. Where is the defect?", LOCATION_OPTIONS),
            ],
            query_image,
            ref_image,
        )
        defect_type = str(type_check["choice"] or "")
        location = str(loc_check["choice"] or "")
        checks.append({"step": "defect_type", **type_check})
        checks.append({"step": "location", **loc_check})

    torch.cuda.synchronize()
    elapsed_ms = int(round((time.perf_counter() - started) * 1000))
    return {
        "status": "ok",
        "category": category,
        "reference_id": ref_id,
        "used_reference": ref_image is not None,
        "defect_detected": defect_detected,
        "defect_type": defect_type,
        "location": location,
        "checks": checks,
        "device": torch.cuda.get_device_name(),
        "inference_ms": elapsed_ms,
    }


def _clean_json_text(raw_text: str) -> str:
    text = raw_text.strip()
    if "</think>" in text:
        text = text.split("</think>", 1)[1].strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    if fence_match:
        return fence_match.group(1).strip()
    return text


@spaces.GPU(duration=45)
@torch.inference_mode()
def generate_evidence_gpu(prompt: str, schema: dict) -> dict[str, Any]:
    """Generate grounded evidence citations using the same unified Qwen3.5-4B model in VRAM."""
    del schema  # Unified adapter was trained on the exact EvidenceWorkflow prompt contract.
    if not is_available():
        raise RuntimeError("Unified Qwen3.5-4B model is not loaded on this Space")

    if next(VLM_MODEL.parameters()).device.type != "cuda":
        VLM_MODEL.to("cuda")

    messages = [
        {"role": "system", "content": EVIDENCE_SYSTEM_PROMPT},
        {"role": "user", "content": prompt},
    ]
    prompt_text = VLM_PROCESSOR.apply_chat_template(
        messages,
        tokenize=False,
        add_generation_prompt=True,
        enable_thinking=False,
    )
    inputs = VLM_PROCESSOR.tokenizer(
        [prompt_text],
        return_tensors="pt",
    )
    input_len = int(inputs["input_ids"].shape[-1])
    if input_len > MAX_EVIDENCE_INPUT_TOKENS:
        raise ValueError("Evidence request exceeds the bounded generation context")

    inputs = {key: value.to("cuda") for key, value in inputs.items()}
    torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()

    output_ids = VLM_MODEL.generate(
        **inputs,
        max_new_tokens=MAX_EVIDENCE_NEW_TOKENS,
        do_sample=False,
        use_cache=True,
        pad_token_id=VLM_PROCESSOR.tokenizer.pad_token_id,
    )
    torch.cuda.synchronize()

    generated_ids = output_ids[0, input_len:]
    raw_text = VLM_PROCESSOR.tokenizer.decode(generated_ids, skip_special_tokens=True).strip()
    cleaned_json = _clean_json_text(raw_text)

    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    peak_gpu_mb = round(torch.cuda.max_memory_allocated() / 1024**2, 2)
    return {
        "json": cleaned_json,
        "metadata": {
            "provider": "in_space_unified_qwen35",
            "model": ADAPTER_REPO_ID,
            "base_model": BASE_MODEL_ID,
            "revision": ADAPTER_REVISION,
            "device": torch.cuda.get_device_name(),
            "zero_gpu": True,
            "generation_ms": elapsed_ms,
            "input_tokens": input_len,
            "output_tokens": int(generated_ids.shape[-1]),
            "peak_gpu_mb": peak_gpu_mb,
        },
    }


def inspect_record(root: Path, ui_dir: Path, image: Image.Image, record: dict[str, Any]) -> dict[str, Any]:
    category = str(record.get("category") or "")
    verdict = str(record.get("verdict") or "")
    ref_image, ref_id = load_reference_photo(
        root,
        category,
        record,
        extra_dirs=[ui_dir / "assets" / "references"],
    )
    query_rgb = np.asarray(image.convert("RGB"))
    ref_rgb = np.asarray(ref_image.convert("RGB")) if ref_image is not None else None
    return run_visual_triage_gpu(query_rgb, ref_rgb, category, verdict, ref_id)

"""AnomalyDINO-inspired frozen DINOv2 profile; independent of the legacy banks.

Uses a rectangular high-resolution grid and label-free PCA foreground selection.
This is an adaptation, not an exact reproduction of the paper's implementation.
"""

import math
import json
import threading
import time
import numpy as np
from PIL import Image
import torch
import torch.nn.functional as F
from transformers import AutoModel
from .vision import distances, ModelUnavailable, sha256, display_map
from .config import CATEGORIES
from .calibration import calibrated_card, tuned_card
from .references import ReferenceIndex


class HighResolutionEncoder:
    def __init__(self, source, device="auto", resolution=448):
        self.device: torch.device = torch.device(
            ("cuda" if torch.cuda.is_available() else "cpu") if device == "auto" else device
        )
        self.resolution = resolution
        torch.set_num_threads(min(4, torch.get_num_threads()))
        self.model = AutoModel.from_pretrained(str(source), local_files_only=True).eval().to(self.device)
        self.model.requires_grad_(False)
        if self.device.type == "cuda":
            self.model.half()
        self.dtype = next(self.model.parameters()).dtype
        self.patch_size = int(self.model.config.patch_size)
        self.mean = torch.tensor([0.485, 0.456, 0.406], device=self.device, dtype=self.dtype)[:, None, None]
        self.std = torch.tensor([0.229, 0.224, 0.225], device=self.device, dtype=self.dtype)[:, None, None]

    @torch.inference_mode()
    def encode(self, image):
        image = image.convert("RGB")
        width, height = image.size
        factor = self.resolution / min(width, height)
        resized = (int(width * factor), int(height * factor))
        cropped = tuple(v - v % self.patch_size for v in resized)
        pixels = np.array(image.resize(resized, Image.Resampling.BICUBIC).crop((0, 0, *cropped)), copy=True)
        values = torch.from_numpy(pixels).permute(2, 0, 1).to(self.device, dtype=self.dtype) / 255
        tokens = self.model(pixel_values=((values - self.mean) / self.std)[None]).last_hidden_state[0, 1:].float()
        grid = (cropped[1] // self.patch_size, cropped[0] // self.patch_size)
        if len(tokens) != grid[0] * grid[1]:
            raise ModelUnavailable("Unexpected DINOv2 feature grid")
        return tokens, {"grid": grid, "resized": resized, "cropped": cropped, "original": (width, height)}


def foreground_mask_tensor(tokens, grid, enabled=True):
    """GPU/CPU-native unsupervised foreground mask (no sklearn/scipy host roundtrip)."""
    if isinstance(tokens, torch.Tensor):
        values = tokens.detach().float()
    else:
        values = torch.as_tensor(tokens, dtype=torch.float32)

    num_tokens = len(values)
    if not enabled or num_tokens == 0:
        return torch.ones(num_tokens, device=values.device, dtype=torch.bool)

    centered = values - values.mean(dim=0, keepdim=True)
    cov = centered.T @ centered
    max_abs = cov.abs().amax()
    if float(max_abs) < 1e-12:
        return torch.ones(num_tokens, device=values.device, dtype=torch.bool)

    # Repeated squaring (A -> A^8) + 2 matvecs = 16 power iterations in 6 ops (no dense eigh).
    mat = cov / max_abs
    mat = mat @ mat
    mat = mat / mat.abs().amax().clamp_min(1e-12)
    mat = mat @ mat
    mat = mat / mat.abs().amax().clamp_min(1e-12)
    mat = mat @ mat

    eigvec = mat.sum(dim=1)
    eigvec = mat @ eigvec
    eigvec = eigvec / eigvec.norm().clamp_min(1e-12)

    component = (centered @ eigvec).reshape(grid)
    height, width = grid
    mask = component > 10.0
    center = mask[int(height * 0.2) : int(height * 0.8), int(width * 0.2) : int(width * 0.8)]
    if float(center.float().mean()) <= 0.35:
        mask = (-component) > 10.0

    # 3x3 binary_dilation(border=0) followed by 3x3 binary_closing(border=1).
    grid_mask = mask.to(torch.float32)[None, None]
    grid_mask = F.max_pool2d(grid_mask, kernel_size=3, stride=1, padding=1)
    padded_dilate = F.pad(grid_mask, (1, 1, 1, 1), mode="constant", value=1.0)
    grid_mask = F.max_pool2d(padded_dilate, kernel_size=3, stride=1, padding=0)
    padded_erode = F.pad(1.0 - grid_mask, (1, 1, 1, 1), mode="constant", value=0.0)
    grid_mask = 1.0 - F.max_pool2d(padded_erode, kernel_size=3, stride=1, padding=0)

    flat = (grid_mask[0, 0] > 0.5).reshape(-1)
    if float(flat.float().mean()) < 0.01:
        return torch.ones(num_tokens, device=values.device, dtype=torch.bool)
    return flat


def foreground_mask(tokens, grid, enabled=True):
    """Unsupervised foreground heuristic; never reads a defect annotation."""
    return foreground_mask_tensor(tokens, grid, enabled=enabled).cpu().numpy()


def score_tokens(tokens, bank, mask):
    features = F.normalize(tokens.float(), dim=-1)
    raw = distances(features, bank)
    if isinstance(mask, torch.Tensor):
        mask_tensor = mask.to(device=raw.device, dtype=torch.bool)
    else:
        mask_tensor = torch.as_tensor(mask, device=raw.device, dtype=torch.bool)
    selected = raw[mask_tensor]
    score = float(selected.topk(max(1, math.ceil(len(selected) * 0.01))).values.mean())
    raw = raw.masked_fill(~mask_tensor, 0)
    return raw.cpu().numpy(), score


def restore_map(raw, geometry, size=None):
    grid = tuple(geometry["grid"])
    cropped = tuple(geometry["cropped"])
    resized = tuple(geometry["resized"])
    patch = Image.fromarray(np.asarray(raw, dtype="float32").reshape(grid)).resize(cropped, Image.Resampling.BILINEAR)
    canvas = Image.new("F", resized)
    canvas.paste(patch, (0, 0))
    return np.asarray(canvas.resize(size or tuple(geometry["original"]), Image.Resampling.BILINEAR))


PROFILES = {
    "dinov2_highres_v1": {"directory": "models/highres", "encoder": "models/encoder_dinov2"},
    "dinov2_tuned_v1": {"directory": "models/highres_tuned", "encoder": "models/encoder_dinov2_tuned"},
}


def profile_card(root, profile, original):
    """The decision card for a profile: the frozen profile goes through its versioned policy chain."""
    return tuned_card(root, original) if profile == "dinov2_tuned_v1" else calibrated_card(root, original)


class HighResolutionDetector:
    """DINOv2 nearest-neighbour detector. The profile decides which encoder weights, banks and cards it uses."""

    profile_name = "dinov2_highres_v1"

    def __init__(self, settings):
        self.settings = settings
        self.directory = settings.root / PROFILES[self.profile_name]["directory"]
        self.encoder: HighResolutionEncoder | None = None
        self.banks = {}
        self.lock = threading.Lock()

    def cards(self):
        return [self.card(category) for category in CATEGORIES]

    def references(self, category, tokens, mask):
        """Closest normal reference photos; only profiles that ship a reference index return any."""
        return []

    def card(self, category):
        original = json.loads((self.directory / f"{category}.json").read_text())
        return profile_card(self.settings.root, self.profile_name, original)

    def load(self, category):
        if category not in CATEGORIES:
            raise ValueError("Unsupported product category")
        card = self.card(category)
        encoder = self.encoder
        if encoder is None:
            source = self.settings.root / PROFILES[self.profile_name]["encoder"]
            if sha256(source / "model.safetensors") != card["encoder_sha256"]:
                raise ModelUnavailable("DINOv2 checkpoint checksum mismatch")
            encoder = HighResolutionEncoder(source, self.settings.device)
            self.encoder = encoder
        if category not in self.banks:
            path = self.directory / f"{category}.npz"
            if sha256(path) != card["bank_sha256"]:
                raise ModelUnavailable("High-resolution memory checksum mismatch")
            with np.load(path, allow_pickle=False) as saved:
                bank = saved["patches"].astype("float32")
            bank_tensor = F.normalize(torch.from_numpy(bank).to(encoder.device), dim=-1)
            if encoder.device.type == "cuda":
                bank_tensor = bank_tensor.half()
            self.banks[category] = bank_tensor
        return card, self.banks[category]

    def predict(self, image, category):
        with self.lock:
            start = time.perf_counter()
            card, bank = self.load(category)
            encoder = self.encoder
            if encoder is None:
                raise ModelUnavailable("High-resolution encoder did not initialize")
            if encoder.device.type == "cuda":
                torch.cuda.reset_peak_memory_stats()
            inference = time.perf_counter()
            tokens, geometry = encoder.encode(image)
            mask = foreground_mask_tensor(tokens, geometry["grid"])
            raw, score = score_tokens(tokens, bank, mask)
            if encoder.device.type == "cuda":
                torch.cuda.synchronize()
            elapsed = (time.perf_counter() - inference) * 1000
            foreground_fraction = float(mask.float().mean())
            threshold, margin = card["threshold"], card["uncertainty_margin"]
            verdict = "Uncertain" if abs(score - threshold) <= margin else "Anomalous" if score >= threshold else "Good"
            preview = image.copy()
            preview.thumbnail((1000, 1000))
            full = restore_map(raw, geometry, preview.size)
            result = {
                "category": category,
                "verdict": verdict,
                "score": score,
                "threshold": threshold,
                "uncertainty_margin": margin,
                "defect_category": None,
                "model_id": card["model_id"],
                "model_sha256": card["bank_sha256"],
                "inference_ms": round(elapsed, 2),
                "total_model_ms": round((time.perf_counter() - start) * 1000, 2),
                "peak_gpu_mb": round(torch.cuda.max_memory_allocated() / 1024**2, 2)
                if encoder.device.type == "cuda"
                else None,
                "device": str(encoder.device),
                "localization": f"{geometry['grid'][0]} x {geometry['grid'][1]} DINOv2 patch distances with PCA foreground heuristic; interpolated, not supervised segmentation",
                "scope": "VisA appearance anomaly screening; operator-selected category is not verified; foreground heuristic can fail.",
                "calibration": card["calibration"],
                "foreground_fraction": foreground_fraction,
                "profile": self.profile_name,
            }
            references = self.references(category, tokens, mask)
            if references:
                result["references"] = references
            return result, display_map(full, preview, card["heatmap_scale"])


class TunedDetector(HighResolutionDetector):
    """Same detector with the fine-tuned DINOv2 encoder and 32,768-patch coreset banks (profile dinov2_tuned_v1)."""

    profile_name = "dinov2_tuned_v1"
    reference_index: ReferenceIndex | None = None

    def references(self, category, tokens, mask):
        if self.reference_index is None:
            self.reference_index = ReferenceIndex(self.directory / "references")
        return self.reference_index.nearest(category, tokens, mask)

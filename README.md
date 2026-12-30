# DefectRAG

**Industrial visual inspection with a fine-tuned vision model and an evidence-grounded assistant.**

Inspect product photos for unusual appearance, highlight where differences appear, ask questions answered from attributed documents, and track confirmed defects through team review and Corrective Actions.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Hugging_Face-FFD21E?style=flat-square&logo=huggingface&logoColor=black)](https://huggingface.co/spaces/Wizzas/DefectRAG)
[![CI](https://github.com/WAYTECHG/DefectRAG/actions/workflows/ci.yml/badge.svg)](https://github.com/WAYTECHG/DefectRAG/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/WAYTECHG/DefectRAG?style=flat-square)](https://github.com/WAYTECHG/DefectRAG/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-171717?style=flat-square)](LICENSE)

[Live Demo](https://huggingface.co/spaces/Wizzas/DefectRAG) · [Saved-Example Showcase](https://defectrag.duckdns.org) · [Quick Start](#quick-start) · [Documentation](#documentation)

---

## Core Capabilities

- **Visual inspection:** Fine-tuned DINOv2 ViT-S/14 + farthest-point coreset memory across 12 VisA products, producing difference scores, patch-level highlight overlays, side-by-side comparison, and nearest normal reference photos.
- **Visual second check & evidence assistant:** A single unified **Qwen3.5-4B LoRA** adapter (Apache-2.0) serves both the optional visual second check (comparing the photo against its closest normal reference) and the evidence-grounded assistant (BGE retrieval + LangGraph routing + quote, citation, and number checks). Score/verdict questions are answered directly from saved measurements.
- **Team review & Corrective Actions:** Supabase Auth with developer approval, native TOTP MFA, row-level security, private personal workspaces, explicit team sharing, structured human reviews (`Accept` / `Hold` / `Reject`), and Corrective Action cases with automated email notifications via n8n.

> **Operating scope:** Appearance screening aid on benchmark products. Scores are distances from normal references, not defect probabilities; a person makes the final product decision.

## Key Results

| Component | Benchmark / Scope | Result | Full Report |
|---|---|---|---|
| **Visual detector** *(deployed)* | VisA official test split (12 products, 2,162 photos, uniform q95 rule) | **0.971** AUROC · **90.7%** caught · **7.0%** normal flagged *(baseline: 0.950)* | [Detector Model Card](docs/model-cards/DETECTOR_MODEL_CARD.md) |
| **Generalisation check** | MVTec AD (15 unseen products, 1,725 photos, single run) | **0.992** image AUROC *(coreset gain confirmed; VisA fine-tune neutral)* | [MVTec AD Evaluation](docs/MVTEC_EVALUATION.md) |
| **Unified VLM & assistant** *(deployed)* | VisA MMAD (1,070 MCQ, 215 open) + 100 held-out evidence QA | **93.3%** MCQ · **94.0%** open detection · **92.5%** exact citation *(74/80, 0/20 false, 100% JSON)* | [Colab Summary](colab/result/comparison_summary_unified.json) |
| **VLM zero-shot transfer** | MMAD DS-MVTec (15 unseen products, 1,472 QA pairs) | **87.3% → 91.4%** *(+4.1 pts, 95% CI [+2.3%, +5.9%], 12/15 products improved)* | [MVTec Transfer Summary](colab/result/mvtec_transfer_summary.json) |
| **Prior evidence model** *(replaced)* | 100 held-out questions (Qwen2.5-3B QLoRA, rollback flag available) | **89%** exact citation *(4-bit, 0/20 false)* · **92%** on Space *(16-bit)* | [Language Model Card](docs/model-cards/QWEN_MODEL_CARD.md) |

Full per-product breakdowns, ablations, negative results, and caveats live in [Detector Experiments](docs/ENCODER_DIAGNOSTIC.md) and [Qwen Fine-Tuning Results](docs/QWEN_FINETUNING_RESULTS.md).

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/diagrams/architecture-dark.svg" />
    <img src="docs/assets/diagrams/architecture-light.svg" alt="DefectRAG system architecture" width="100%" />
  </picture>
</p>

- **Stack:** FastAPI, PyTorch 2.8, DINOv2, Qwen3.5-4B LoRA, BGE, LangGraph, React 19, Vite 6, Supabase (Auth, Postgres RLS, Storage, Edge Functions), n8n, Hugging Face Spaces (ZeroGPU), AWS Lightsail + Lambda + CloudWatch.
- **Details:** See [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), and [Operations](docs/OPERATIONS.md).

## Quick Start

**Online:** Open the [Hugging Face Space](https://huggingface.co/spaces/Wizzas/DefectRAG) (shared ZeroGPU; anonymous demo history is temporary).

**Local (Python 3.11 + Node 22):**

```bash
git clone https://github.com/WAYTECHG/DefectRAG.git
cd DefectRAG
python3.11 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m scripts.fetch_public_assets
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
```

Open `http://127.0.0.1:8765` (GPU optional). For local Ollama explanations, Supabase sign-in, and n8n email notifications, see [Setup](docs/SETUP.md).

**Checks:**

```bash
python -m ruff check .
python -m mypy backend
python -m pytest tests -q
npm test --prefix frontend
```

## Documentation

| Area | Document |
|---|---|
| Setup & deployment | [Setup](docs/SETUP.md) · [Operations Runbook](docs/OPERATIONS.md) · [AWS Deployment](deployment/aws/README.md) · [Space Adapter](deployment/space/README.md) |
| Architecture & security | [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) |
| User guides | [Staff Quick Guide](docs/STAFF_QUICK_GUIDE.md) · [Guided Practice](docs/GUIDED_PRACTICE.md) |
| Vision detector | [Detector Model Card](docs/model-cards/DETECTOR_MODEL_CARD.md) · [Detector Experiments](docs/ENCODER_DIAGNOSTIC.md) · [MVTec AD Evaluation](docs/MVTEC_EVALUATION.md) · [Training & Evaluation](docs/TRAINING_AND_EVALUATION.md) |
| Evidence assistant | [Language Model Card](docs/model-cards/QWEN_MODEL_CARD.md) · [Qwen Fine-Tuning Guide](docs/QWEN_FINETUNING_GUIDE.md) · [Qwen Fine-Tuning Results](docs/QWEN_FINETUNING_RESULTS.md) |
| Notices & licences | [Third-Party Notices](docs/THIRD_PARTY_NOTICES.md) |

## Repository Layout

```text
backend/            FastAPI API, visual scoring, RAG workflow, persistence
frontend/           React 19 + Vite dashboard and showcase build
knowledge/          Attributed reference documents quoted by the assistant
deployment/         Hugging Face Space, Supabase SQL/Edge Functions, n8n, AWS
scripts/            Training, evaluation, calibration, and export utilities
tests/              Backend API, calibration, security, and workflow tests
docs/               Guides, model cards, experiment logs, and runbooks
results/            Published evaluation summaries
```

## License & Credits

Application code is licensed under [MIT](LICENSE). Models and datasets retain their respective licences — see [Third-Party Notices](docs/THIRD_PARTY_NOTICES.md).

- **Datasets:** [VisA](https://github.com/amazon-science/spot-diff) (CC BY 4.0) · [MVTec AD](https://www.mvtec.com/company/research/datasets/mvtec-ad) (CC BY-NC-SA 4.0, evaluation only).
- **Models:** [DINOv2](https://github.com/facebookresearch/dinov2) (Apache-2.0, modified fine-tuned weights) · [Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B) (Apache-2.0, unified LoRA adapter) · [Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct) (**Improved using Qwen**, prior fallback model, Qwen Research License) · [BGE-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5).

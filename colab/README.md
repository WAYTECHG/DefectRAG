# DefectRAG — Google Colab VLM Fine-Tuning

Isolated Google Colab experiment for fine-tuning a compact Vision-Language Model (**Qwen3.5-4B**, Apache-2.0) on real industrial inspection VQA (**MMAD — VisA subset**, 12 products, 2,141 images, 10,622 expert-annotated questions).

This folder does **not** modify the live DefectRAG backend, frontend, or Hugging Face Space.

## Files

- [qwen35_vlm_defect_inspection.ipynb](qwen35_vlm_defect_inspection.ipynb) — visual multiple-choice training, before/after VisA evaluation, Drive checkpointing, and visual comparison notebook.
- [qwen35_vlm_mvtec_zeroshot_eval.ipynb](qwen35_vlm_mvtec_zeroshot_eval.ipynb) — zero-shot generalization check of the saved VisA LoRA adapter (`final_adapter/`) vs base `Qwen/Qwen3.5-4B` across 15 unseen MVTec products (`DS-MVTec`), with image-clustered paired bootstrap 95% CIs.
- [qwen35_unified_defectrag.ipynb](qwen35_unified_defectrag.ipynb) — unified single-adapter Qwen3.5-4B LoRA training combining MMAD VisA visual MCQ, grounded open-ended visual summaries, and DefectRAG's 400 evidence-citation examples (`colab/data/evidence_train_v2.jsonl`, evaluated on the 100 held-out items in `colab/data/evidence_test.jsonl`). Uses a modality-grouped batch sampler so pure-multimodal and pure-text micro-batches train together cleanly.
- [result/comparison_summary.json](result/comparison_summary.json) — saved held-out VisA before/after benchmark summary (`76.26% → 93.36%`).
- [result/mvtec_transfer_summary.json](result/mvtec_transfer_summary.json) — saved zero-shot MVTec transfer summary (`87.30% → 91.44%`).
- [result/comparison_summary_unified.json](result/comparison_summary_unified.json) — saved unified Qwen3.5-4B LoRA benchmark across all 3 tasks (Visual MCQ `76.17% → 93.27%`, Visual Open detection `65.12% → 93.95%`, Evidence citations `72.50% → 92.50%` with `0.0%` false answers on 20 unanswerable questions and `100%` strict JSON). Adapter: `Wizzas/defectrag-qwen35-4b-unified-adapter` @ `ba6627dc1ab1e5544a1a68594c03ce40c213875c`.

### Unified Notebook Data Setup

Regenerate or refresh the evidence JSONL files locally with:

```bash
python -m scripts.export_unified_evidence_data
```

Before running `qwen35_unified_defectrag.ipynb` on Colab, upload `colab/data/evidence_train_v2.jsonl` and `colab/data/evidence_test.jsonl` to `MyDrive/DefectRAG/evidence_data/` (or upload them when Cell 5 prompts you).

## Recommended Colab Runtime

1. Open [Google Colab](https://colab.research.google.com/) → **File → Upload notebook** → choose `qwen35_vlm_defect_inspection.ipynb` (or upload it to Google Drive and open it from there).
2. Click **Runtime → Change runtime type**:
   - **A100 GPU + High-RAM** (best for `RUN_MODE = "full"` or trying `Qwen/Qwen3.5-9B`).
   - **L4 GPU + High-RAM** (cheaper compute units; works smoothly for `Qwen/Qwen3.5-4B` in `bf16` LoRA).
3. In Cell 3 (`Experiment Configuration`):
   - Set `RUN_MODE = "smoke"` for a quick ~5–8 minute end-to-end check first.
   - Switch to `RUN_MODE = "full"` for the full stratified VisA split (~8,400 train / ~1,050 val / ~1,050 test QA pairs).
4. Click **Runtime → Run all** and monitor live progress bars, step losses, and accuracy tables directly in the notebook.

## Persistence & Resuming

- Checkpoints, `split_manifest.json`, `eval_before.json`, `eval_after.json`, `comparison_summary.json`, and charts are saved automatically to Google Drive under `MyDrive/DefectRAG/colab_runs/<RUN_NAME>/`.
- If Colab disconnects mid-run, re-run the cells from top to bottom: the notebook skips already-completed baseline evaluation and automatically resumes training from the latest Drive checkpoint.

## Dataset & License Notes

- **Base model:** `Qwen/Qwen3.5-4B` (Apache-2.0).
- **Benchmark data:** `jiang-cc/MMAD` (research use only; wraps VisA under CC BY 4.0 and related industrial datasets under their original terms).
- Do not hardcode Hugging Face tokens in the notebook; if you enable `PUSH_TO_HUB = True`, store `HF_TOKEN` in Colab's **Secrets** panel (key icon on the left sidebar).

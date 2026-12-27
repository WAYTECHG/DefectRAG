"""Export DefectRAG evidence-citation train and held-out test sets for Colab.

Creates two self-contained JSONL files under colab/data/:
  - evidence_train_v2.jsonl : the 400 training examples from experiments/qwen_lora_v1/data/train_v2.jsonl
  - evidence_test.jsonl     : the 100 held-out test items (80 answerable + 20 unanswerable)
                              with precomputed retrieval prompts and allowed quote maps,
                              so Colab can run the exact same citation evaluation without
                              needing the local BGE embedding index.

Usage:
    python -m scripts.export_unified_evidence_data
"""

from __future__ import annotations

import json
import re
import shutil

from backend.config import ROOT, Settings
from backend.rag import EvidenceWorkflow, KnowledgeIndex
from scripts.qwen_eval import OUT, build_items

TRAIN_SOURCE = OUT / "data" / "train_v2.jsonl"
COLAB_DATA_DIR = ROOT / "colab" / "data"


def build_test_record(workflow: EvidenceWorkflow, item: dict) -> dict:
    """Run deterministic routing + retrieval on one held-out test item."""
    state = {
        "question": item["question"],
        "inspection": item["inspection"],
        "history": [],
    }
    state.update(workflow.route(state))

    routed_abstain = state["mode"] == "abstained"
    evidence: list[dict] = []
    prompt = ""
    quotes: dict[str, dict] = {}

    if not routed_abstain:
        state.update(workflow.retrieve(state))
        state.update(workflow.validate_evidence(state))
        evidence = state.get("evidence") or []
        if evidence:
            prompt, quotes = workflow.build_prompt(state)

    retrieval_hit = False
    if item["kind"] == "answerable" and item["pattern"]:
        pattern = re.compile(item["pattern"], re.I)
        for chunk in evidence:
            if pattern.search(chunk.get("text", "")):
                retrieval_hit = True
                break

    return {
        "id": item["id"],
        "kind": item["kind"],
        "topic": item["topic"],
        "question": item["question"],
        "pattern": item["pattern"],
        "routed_abstain": routed_abstain,
        "has_evidence": bool(quotes),
        "retrieval_hit": retrieval_hit,
        "prompt": prompt,
        "quotes": quotes,
    }


def main() -> None:
    if not TRAIN_SOURCE.is_file():
        raise SystemExit(f"Missing training file: {TRAIN_SOURCE}")

    COLAB_DATA_DIR.mkdir(parents=True, exist_ok=True)

    train_dest = COLAB_DATA_DIR / "evidence_train_v2.jsonl"
    shutil.copyfile(TRAIN_SOURCE, train_dest)
    train_lines = [line for line in train_dest.read_text(encoding="utf-8").splitlines() if line.strip()]

    workflow = EvidenceWorkflow(Settings(), KnowledgeIndex(ROOT, OUT / "index"))
    test_items = build_items("test")

    test_records = []
    for item in test_items:
        record = build_test_record(workflow, item)
        test_records.append(record)

    test_dest = COLAB_DATA_DIR / "evidence_test.jsonl"
    serialized = "\n".join(json.dumps(row) for row in test_records) + "\n"
    test_dest.write_text(serialized, encoding="utf-8")

    answerable = [r for r in test_records if r["kind"] == "answerable"]
    unanswerable = [r for r in test_records if r["kind"] == "unanswerable"]
    retrieved = [r for r in answerable if r["retrieval_hit"]]
    needs_llm = [r for r in test_records if not r["routed_abstain"] and r["has_evidence"]]

    print(f"Copied {len(train_lines)} training examples -> {train_dest}")
    print(f"Wrote  {len(test_records)} held-out test items -> {test_dest}")
    print(f"  answerable: {len(answerable)} (retrieval_hit: {len(retrieved)}/{len(answerable)})")
    print(f"  unanswerable: {len(unanswerable)}")
    print(f"  items reaching LLM generation: {len(needs_llm)}/{len(test_records)}")


if __name__ == "__main__":
    main()

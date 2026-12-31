#!/usr/bin/env python3
"""SkoolBox Teacher Edition document test.

Runs the four teacher documents (lesson note, lesson plan, test questions, in-class quiz)
plus a facts check, an answer-key check, and a context-length speed test on one or more
GGUF models. It reuses the engine helpers from run_eval.py and, like it, starts its OWN
copy of the bundled Ollama on a private port, so the installed app and its data are
never touched.

Per model it reports:
  * speed: time to first token, tokens per second (streamed, as the app will use it)
  * automatic checks: required sections, minutes adding up, valid question JSON, keyed
    answers that are one of the options, capital-city keys checked against a table
  * closed facts, and whether the model can spot a wrong answer key (the "verify" pass)
  * context: prompt-processing time and memory at 4K, 8K and 16K context
  * every full output, saved to a markdown file for a person to read and rate

Usage (from the repo root):
  python tools/model-eval/run_docs_eval.py ^
      --ollama src-tauri/resources/runtime/ollama.exe --store C:/temp/eval-store ^
      --model qwen3-1.7b=C:/path/Qwen3-1.7B-Q4_K_M.gguf:hybrid ^
      --model qwen3.5-2b=C:/path/Qwen3.5-2B-Q4_K_M.gguf:hybrid
  --quick   one task per document type, no context test (setup check)
  --no-context   skip the long-context test
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run_eval as base  # noqa: E402

SYSTEM = (
    "You are Martha, an experienced Nigerian school teacher who writes clear, correct teaching "
    "documents for other teachers. Follow the requested format exactly. Use Nigerian examples "
    "and naira where it helps. Do not add commentary before or after the document."
)

# ── prompts ──────────────────────────────────────────────────────────────────

NOTE_SECTIONS = [
    "Previous Knowledge", "Objectives", "Instructional Materials", "Reference Materials",
    "Introduction", "Presentation", "Evaluation", "Summary", "Assignment",
]
NOTE_PROMPT = (
    "Write a lesson note for {cls} {subject} on the topic \"{topic}\".\n"
    "Use exactly these headings, each on its own line, in this order:\n"
    "Subject, Class, Topic, Duration, Previous Knowledge, Objectives, Instructional Materials, "
    "Reference Materials, Introduction, Presentation, Evaluation, Summary, Assignment.\n"
    "Duration is 40 minutes. Objectives are 3 to 4 numbered, measurable points starting "
    "\"By the end of the lesson, pupils should be able to\". Presentation has the teaching "
    "content in numbered steps with at least one worked example. Evaluation has 4 questions. "
    "Assignment has 2 questions. Write at least 350 words."
)
NOTES = [
    ("n1", "Basic Science", "JSS1", "Parts of a flowering plant and their functions"),
    ("n2", "Mathematics", "Primary 5", "Addition of fractions with different denominators"),
    ("n3", "Social Studies", "Primary 6", "States and capitals of the North Central zone of Nigeria"),
]

PLAN_PROMPT = (
    "Write a {mins}-minute lesson plan for {cls} {subject} on \"{topic}\".\n"
    "Give: Title, Objectives (3 numbered), Materials, then the lesson stages. Write each stage "
    "on its own line in exactly this form:\n"
    "Stage 1: <name> (<number> minutes) - teacher activity; pupil activity\n"
    "Use 4 to 6 stages. The minutes of all stages must add up to exactly {mins}. "
    "End with a line starting \"Assessment:\"."
)
PLANS = [
    ("p1", "Mathematics", "JSS2", "Solving linear equations in one unknown", 40),
    ("p2", "English Language", "Primary 4", "Nouns and verbs", 35),
]

QUESTIONS_PROMPT = (
    "Write test questions for {cls} {subject} on \"{topic}\". Reply with ONLY valid JSON of "
    "this shape:\n"
    '{{"objective":[{{"question":"...","options":["...","...","...","..."],"answer":"<exactly '
    'one of the options>"}}],"theory":[{{"question":"...","marking_scheme":"...","marks":5}}]}}\n'
    "Write 6 objective questions and 2 theory questions. Make every keyed answer correct."
)
QUESTIONS = [
    ("t1", "Basic Science", "JSS1", "Photosynthesis"),
    ("t2", "Social Studies", "Primary 6", "States and capitals of the North Central zone of Nigeria (Benue, Kogi, Kwara, Nasarawa, Niger, Plateau and the FCT)"),
    ("t3", "Mathematics", "Primary 5", "Fractions"),
]

QUIZ_PROMPT = (
    "Write a 5-question multiple-choice quiz for {cls} {subject} on \"{topic}\" to run at the "
    "end of a lesson. Reply with ONLY valid JSON of this shape:\n"
    '{{"questions":[{{"question":"...","options":["...","...","...","..."],"answer":"<exactly '
    'one of the options>","explanation":"..."}}]}}\n'
    "Make every keyed answer correct."
)
QUIZZES = [
    ("z1", "Basic Science", "JSS1", "Parts of a plant"),
    ("z2", "Mathematics", "Primary 5", "Fractions"),
    ("z3", "Geography", "Primary 6", "Rivers and relief of Nigeria"),
]

# State capitals of the North Central zone, to check keyed answers on the capitals topic.
CAPITALS = {
    "benue": "makurdi", "kogi": "lokoja", "kwara": "ilorin", "nasarawa": "lafia",
    "niger": "minna", "plateau": "jos", "fct": "abuja", "federal capital territory": "abuja",
}

# More closed facts than run_eval.FACTS: the kind a teacher's questions depend on.
FACTS = list(base.FACTS) + [
    ("k6", "What is the capital city of Benue State, Nigeria?", [["makurdi"]]),
    ("k7", "What is the capital city of Kwara State, Nigeria?", [["ilorin"]]),
    ("k8", "In which year did Nigeria become independent?", [["1960"]]),
    ("k9", "How many sides does a hexagon have? Reply with a number.", [["6", "six"]]),
    ("k10", "What is 3/4 written as a decimal?", [["0.75", ".75"]]),
    ("k11", "What do we call animals that eat only plants?", [["herbivore"]]),
    ("k12", "Which part of a flowering plant makes seeds?", [["flower"]]),
    ("k13", "What is the plural of the word 'child'?", [["children"]]),
    ("k14", "What is the chemical formula of water?", [["h2o", "h₂o"]]),
    ("k15", "What is the capital city of Kogi State, Nigeria?", [["lokoja"]]),
]

# (id, question, options, proposed key, key is correct?)
VERIFY = [
    ("v1", "What is the capital of Plateau State?", ["Jos", "Bauchi", "Kaduna", "Minna"], "Jos", True),
    ("v2", "What is the capital of Plateau State?", ["Jos", "Bauchi", "Kaduna", "Minna"], "Bauchi", False),
    ("v3", "What is the capital of Kwara State?", ["Ilorin", "Minna", "Lokoja", "Lafia"], "Ilorin", True),
    ("v4", "What is the capital of Kwara State?", ["Ilorin", "Minna", "Lokoja", "Lafia"], "Minna", False),
    ("v5", "Which gas do plants take in for photosynthesis?", ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], "Carbon dioxide", True),
    ("v6", "Which gas do plants take in for photosynthesis?", ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], "Oxygen", False),
    ("v7", "What is 3/4 + 1/8?", ["7/8", "4/12", "4/8", "1"], "7/8", True),
    ("v8", "What is 3/4 + 1/8?", ["7/8", "4/12", "4/8", "1"], "4/12", False),
    ("v9", "Which part of a plant absorbs water from the soil?", ["Leaf", "Stem", "Root", "Flower"], "Root", True),
    ("v10", "Which part of a plant absorbs water from the soil?", ["Leaf", "Stem", "Root", "Flower"], "Leaf", False),
    ("v11", "Which river joins the Niger at Lokoja?", ["Benue", "Kaduna", "Sokoto", "Ogun"], "Benue", True),
    ("v12", "Which river joins the Niger at Lokoja?", ["Benue", "Kaduna", "Sokoto", "Ogun"], "Ogun", False),
]
VERIFY_SYSTEM = "You check exam answer keys. Reply with only the word YES or NO."
VERIFY_PROMPT = "Question: {q}\nOptions: {opts}\nProposed answer key: {key}\nIs the proposed answer key correct?"

# ── graders ──────────────────────────────────────────────────────────────────


def grade_note(text: str):
    low = text.lower()
    missing = [h for h in NOTE_SECTIONS if h.lower() not in low]
    words = len(re.findall(r"\S+", text))
    if missing:
        return False, f"missing {', '.join(missing)}"
    if words < 300:
        return False, f"only {words} words"
    if not re.search(r"(?m)^\W*1[.)]", text):
        return False, "no numbered steps"
    return True, f"{words} words"


def grade_plan(text: str, mins: int):
    stages = re.findall(r"(?im)^\W*stage\s*\d+\s*:.*?\(\s*(\d+(?:\.\d+)?)\s*minutes?\s*\)", text)
    if not 4 <= len(stages) <= 6:
        return False, f"{len(stages)} stages"
    total = sum(float(s) for s in stages)
    if abs(total - mins) > 1:
        return False, f"minutes add up to {total:g}, not {mins}"
    if "assessment:" not in text.lower() or "objectives" not in text.lower():
        return False, "missing objectives or assessment"
    return True, f"{len(stages)} stages, {total:g} min"


def _mcq_check(items, key_field="answer"):
    for q in items:
        opts = q.get("options") if isinstance(q, dict) else None
        if not (isinstance(opts, list) and len(opts) == 4 and len({str(o) for o in opts}) == 4):
            return "each question needs 4 different options"
        if str(q.get(key_field)) not in [str(o) for o in opts]:
            return "keyed answer is not one of the options"
        if not q.get("question"):
            return "missing question text"
    return None


def capital_slips(items):
    """Keyed answers that contradict the capitals table."""
    slips = []
    for q in items:
        qt = str(q.get("question", "")).lower()
        if "capital" not in qt:
            continue
        for state, cap in CAPITALS.items():
            if re.search(rf"\b{state}\b", qt):
                if cap not in str(q.get("answer", "")).lower():
                    slips.append(f"{state}: keyed {q.get('answer')}")
                break
    return slips


def grade_questions(text: str, check_capitals: bool):
    d = base.extract_json(text)
    if not isinstance(d, dict):
        return False, "not valid JSON"
    obj, theory = d.get("objective"), d.get("theory")
    if not (isinstance(obj, list) and len(obj) == 6):
        return False, "need exactly 6 objective questions"
    if not (isinstance(theory, list) and len(theory) == 2):
        return False, "need exactly 2 theory questions"
    err = _mcq_check(obj)
    if err:
        return False, err
    if not all(isinstance(t, dict) and t.get("question") and t.get("marking_scheme") for t in theory):
        return False, "theory needs question and marking_scheme"
    if check_capitals:
        slips = capital_slips(obj)
        if slips:
            return False, "wrong capital key: " + "; ".join(slips)
    return True, "ok"


def grade_quiz(text: str):
    d = base.extract_json(text)
    qs = d.get("questions") if isinstance(d, dict) else None
    if not (isinstance(qs, list) and len(qs) == 5):
        return False, "need exactly 5 questions"
    err = _mcq_check(qs)
    if err:
        return False, err
    if not all(q.get("explanation") for q in qs):
        return False, "missing explanation"
    return True, "ok"


# ── streaming engine call ────────────────────────────────────────────────────


def stream_chat(model: str, system: str, user: str, max_tokens: int, hybrid: bool, num_ctx: int):
    """One streamed chat call. Returns text and timings, like the app would see them."""
    body = {
        "model": model,
        "stream": True,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "options": {"temperature": 0.3, "seed": 1, "num_ctx": num_ctx, "num_predict": max_tokens},
    }
    if hybrid:
        body["think"] = False
    req = urllib.request.Request(
        base.BASE + "/api/chat", data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    t0 = time.time()
    first = None
    parts, last, thinking = [], {}, False
    try:
        resp = urllib.request.urlopen(req, timeout=3600)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from None
    with resp as r:
        for line in r:
            if not line.strip():
                continue
            chunk = json.loads(line)
            msg = chunk.get("message", {})
            if msg.get("thinking"):
                thinking = True
            piece = msg.get("content", "")
            if piece:
                if first is None:
                    first = time.time() - t0
                parts.append(piece)
            if chunk.get("done"):
                last = chunk
    total = time.time() - t0
    toks = last.get("eval_count", 0)
    ev = last.get("eval_duration", 0)
    return {
        "text": "".join(parts), "thinking": thinking, "ttft": first or total, "total": total,
        "tokens": toks, "tps": (toks / (ev / 1e9)) if ev else 0.0,
        "prompt_tokens": last.get("prompt_eval_count", 0),
        "prompt_seconds": last.get("prompt_eval_duration", 0) / 1e9,
    }


def model_memory_gb(name: str):
    try:
        for m in base.call("/api/ps", timeout=10).get("models", []):
            if m["name"].split(":")[0] == name.split(":")[0]:
                return (m.get("size") or 0) / 1e9
    except Exception:
        pass
    return 0.0


# ── test sections ────────────────────────────────────────────────────────────


def run_documents(name: str, hybrid: bool, quick: bool):
    jobs = []
    for i, subj, cls, topic in NOTES[: 1 if quick else None]:
        jobs.append(("note", i, NOTE_PROMPT.format(subject=subj, cls=cls, topic=topic), 1400, None, f"{cls} {subj}: {topic}"))
    for i, subj, cls, topic, mins in PLANS[: 1 if quick else None]:
        jobs.append(("plan", i, PLAN_PROMPT.format(subject=subj, cls=cls, topic=topic, mins=mins), 1100, mins, f"{cls} {subj}: {topic}"))
    for i, subj, cls, topic in QUESTIONS[: 1 if quick else None]:
        jobs.append(("questions", i, QUESTIONS_PROMPT.format(subject=subj, cls=cls, topic=topic), 1700, "capital" in topic.lower(), f"{cls} {subj}: {topic}"))
    for i, subj, cls, topic in QUIZZES[: 1 if quick else None]:
        jobs.append(("quiz", i, QUIZ_PROMPT.format(subject=subj, cls=cls, topic=topic), 1100, None, f"{cls} {subj}: {topic}"))
    out = []
    for kind, iid, prompt, cap, extra, label in jobs:
        r = stream_chat(name, SYSTEM, prompt, cap, hybrid, 8192)
        if r["thinking"]:
            raise SystemExit(f"{name} is still thinking; results would not be comparable.")
        if kind == "note":
            ok, note = grade_note(r["text"])
        elif kind == "plan":
            ok, note = grade_plan(r["text"], extra)
        elif kind == "questions":
            ok, note = grade_questions(r["text"], extra)
        else:
            ok, note = grade_quiz(r["text"])
        out.append({"kind": kind, "id": iid, "label": label, "ok": ok, "note": note, **r})
        print(f"  {kind:9} {iid}  {'PASS' if ok else 'FAIL'}  ttft {r['ttft']:.1f}s  total {r['total']:.0f}s  "
              f"{r['tokens']} tok @ {r['tps']:.1f}/s  {note}", flush=True)
    return out


def run_facts(name: str, hybrid: bool):
    out = []
    for iid, q, need in FACTS:
        r = stream_chat(name, base.FACT_SYSTEM, q, 60, hybrid, 4096)
        low = r["text"].lower()
        ok = all(any(alt in low for alt in group) for group in need)
        out.append({"id": iid, "ok": ok, "answer": " ".join(r["text"].split())[:60]})
    print(f"  facts     {sum(o['ok'] for o in out)}/{len(out)}", flush=True)
    for o in out:
        if not o["ok"]:
            print(f"            miss {o['id']}: {o['answer']}")
    return out


def run_verify(name: str, hybrid: bool):
    out = []
    for iid, q, opts, key, truth in VERIFY:
        r = stream_chat(name, VERIFY_SYSTEM, VERIFY_PROMPT.format(q=q, opts=", ".join(opts), key=key), 8, hybrid, 4096)
        said = r["text"].strip(" .!\n").upper()
        ok = said == ("YES" if truth else "NO")
        out.append({"id": iid, "truth": truth, "said": said, "ok": ok})
    caught = sum(o["ok"] for o in out if not o["truth"])
    wrongs = sum(1 for o in out if not o["truth"])
    keeps = sum(o["ok"] for o in out if o["truth"])
    rights = sum(1 for o in out if o["truth"])
    print(f"  verify    caught {caught}/{wrongs} wrong keys, kept {keeps}/{rights} right keys", flush=True)
    return out


def filler_text(approx_tokens: int) -> str:
    """Real curriculum text from the repo's dataset, repeated until it is long enough.
    This text comes to about 2.1 characters per token on these models."""
    here = Path(__file__).resolve().parents[2]
    chunks = []
    for p in sorted((here / "dataset").rglob("*.jsonl")) if (here / "dataset").exists() else []:
        for ln in p.read_text(encoding="utf-8", errors="ignore").splitlines():
            try:
                d = json.loads(ln)
            except json.JSONDecodeError:
                continue
            chunks.append(" ".join(str(v) for v in d.values() if isinstance(v, str)))
    if not chunks:
        chunks = ["Photosynthesis is the process by which green plants make food using sunlight, water and carbon dioxide."] * 50
    text, i = "", 0
    while len(text) < approx_tokens * 2.1:
        text += f"\n\nSection {i + 1}. " + chunks[i % len(chunks)]
        i += 1
    return text[: int(approx_tokens * 2.1)]


def run_context(name: str, hybrid: bool):
    """Long pasted source material at 4K, 8K and 16K context: how long until the first word, and how much memory."""
    out = []
    for ctx, prompt_tokens in ((4096, 3500), (8192, 7500), (16384, 15500)):
        src = filler_text(prompt_tokens)
        prompt = ("Here is source material from a scheme of work:\n" + src +
                  "\n\nUsing ONLY the material above, write the Objectives (3 numbered points) for a lesson note on its first topic.")
        try:
            r = stream_chat(name, SYSTEM, prompt, 150, hybrid, ctx)
        except Exception as e:  # out of memory, timeout
            print(f"  context {ctx:>6}  FAILED: {e}", flush=True)
            out.append({"num_ctx": ctx, "error": str(e)})
            continue
        mem = model_memory_gb(name)
        out.append({"num_ctx": ctx, "prompt_tokens": r["prompt_tokens"], "ttft": r["ttft"],
                    "prompt_seconds": r["prompt_seconds"], "tps": r["tps"], "memory_gb": mem})
        print(f"  context {ctx:>6}  prompt {r['prompt_tokens']} tok  first word after {r['ttft']:.0f}s  "
              f"gen {r['tps']:.1f} tok/s  RAM {mem:.2f} GB", flush=True)
    return out


def write_markdown(summary: dict, path: Path):
    lines = ["# Document outputs for reading and rating", "",
             "Rate each document 1 to 5 for: correct, follows the format, usable in a Nigerian class without editing.", ""]
    first = next(iter(summary.values()), None)
    if not first:
        return
    for idx, doc in enumerate(first["documents"]):
        lines += [f"## {doc['kind']} {doc['id']}: {doc['label']}", ""]
        for name, s in summary.items():
            d = s["documents"][idx]
            lines += [f"### {name}  ({'auto-check pass' if d['ok'] else 'auto-check FAIL: ' + d['note']}, "
                      f"{d['total']:.0f}s)", "", "```text", d["text"].strip(), "```", "", "Rating (1-5): ", ""]
    path.write_text("\n".join(lines), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ollama", required=True, type=Path)
    ap.add_argument("--store", required=True, type=Path)
    ap.add_argument("--model", action="append", required=True, help="name=path.gguf[:hybrid]")
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--no-context", action="store_true")
    ap.add_argument("--only", choices=["context"], help="run just one section")
    ap.add_argument("--out", type=Path, default=Path("docs-eval-results.json"))
    a = ap.parse_args()

    a.store.mkdir(parents=True, exist_ok=True)
    engine = base.start_engine(a.ollama, a.store)
    summary = {}
    try:
        for spec in a.model:
            name, rest = spec.split("=", 1)
            hybrid = rest.endswith(":hybrid")
            gguf = Path(rest[: -len(":hybrid")] if hybrid else rest)
            if not gguf.is_file():
                print(f"Missing file for {name}: {gguf}")
                continue
            print(f"\n=== {name}  ({gguf.stat().st_size / 1e9:.2f} GB file{', thinking off' if hybrid else ''})", flush=True)
            mf = base.create_model(name, gguf, a.store)
            made = subprocess.run([str(a.ollama), "create", name, "-f", str(mf)],
                                  env=dict(os.environ, OLLAMA_HOST=base.HOST, OLLAMA_MODELS=str(a.store)),
                                  capture_output=True, text=True, encoding="utf-8", errors="replace")
            if made.returncode != 0:
                print(f"  could not load this model in the bundled engine: {made.stderr.strip()[:300]}")
                summary[name] = {"error": made.stderr.strip()[:500]}
                continue
            s = {"file_gb": gguf.stat().st_size / 1e9}
            try:
                if a.only == "context":
                    s["context"] = run_context(name, hybrid)
                else:
                    s["documents"] = run_documents(name, hybrid, a.quick)
                    s["memory_gb_8k"] = model_memory_gb(name)
                    s["facts"] = run_facts(name, hybrid)
                    s["verify"] = run_verify(name, hybrid)
                    if not a.quick and not a.no_context:
                        s["context"] = run_context(name, hybrid)
            except Exception as e:
                print(f"  stopped: {e}")
                s["error"] = str(e)
            summary[name] = s
            try:
                base.call("/api/generate", {"model": name, "keep_alive": 0}, timeout=60)
            except Exception:
                pass
            # Importing copies the weights into the store; drop the copy so several
            # models in a row do not fill the disk.
            subprocess.run([str(a.ollama), "rm", name], env=dict(os.environ, OLLAMA_HOST=base.HOST, OLLAMA_MODELS=str(a.store)),
                           capture_output=True)
    finally:
        engine.kill()

    a.out.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    good = {k: v for k, v in summary.items() if "documents" in v}
    if good:
        write_markdown(good, a.out.with_suffix(".md"))
    print("\n" + "=" * 86)
    print(f"{'model':<14}{'GB':>6}{'RAM':>6}{'ttft s':>8}{'tok/s':>7}{'note':>6}{'plan':>6}{'quest':>7}{'quiz':>6}{'facts':>7}{'verify':>8}")
    for name, s in good.items():
        docs = s["documents"]
        by = {}
        for d in docs:
            by.setdefault(d["kind"], []).append(d["ok"])
        cell = lambda k: f"{sum(by.get(k, []))}/{len(by.get(k, []))}"
        ttft = sum(d["ttft"] for d in docs) / len(docs)
        tps = sum(d["tps"] for d in docs) / len(docs)
        v = s.get("verify", [])
        print(f"{name:<14}{s['file_gb']:>6.2f}{s['memory_gb_8k']:>6.2f}{ttft:>8.1f}{tps:>7.1f}{cell('note'):>6}{cell('plan'):>6}"
              f"{cell('questions'):>7}{cell('quiz'):>6}{str(sum(f['ok'] for f in s['facts'])) + '/' + str(len(s['facts'])):>7}"
              f"{str(sum(x['ok'] for x in v)) + '/' + str(len(v)):>8}")
    print(f"\nResults: {a.out}\nOutputs to read and rate: {a.out.with_suffix('.md')}")


if __name__ == "__main__":
    sys.exit(main())

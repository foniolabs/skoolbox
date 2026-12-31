#!/usr/bin/env python3
"""SkoolBox model comparison test.

Runs the same SkoolBox-style tasks on one or more GGUF models and reports, per model:
  * accuracy on tasks that can be graded automatically (maths, quiz/lesson-plan JSON, instructions)
  * speed (tokens per second), load time
  * memory the model needs while running (as reported by the engine, includes the context cache)

It starts its OWN copy of the bundled Ollama on a private port with a private model folder,
so it never touches the installed SkoolBox app or its data.

Usage (from the repo root):
  python tools/model-eval/run_eval.py ^
      --ollama src-tauri/resources/runtime/ollama.exe ^
      --store  C:/temp/eval-store ^
      --model  qwen3-4b=C:/path/Qwen3-4B-Instruct-2507-Q4_K_M.gguf ^
      --model  qwen3-1.7b=C:/path/Qwen3-1.7B-Q4_K_M.gguf:hybrid

  Add ":hybrid" for Qwen3 models that think by default (0.6B, 1.7B): thinking is switched off,
  so that all models answer directly, like the app's current tutor.
  --quick runs 4 items only, to check the setup.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HOST = "127.0.0.1:11500"
BASE = f"http://{HOST}"
NUM_CTX = 4096

# ── tasks ────────────────────────────────────────────────────────────────────

MATH_SYSTEM = (
    "You are Martha, a Nigerian maths teacher. Solve the problem with brief working. "
    "Your LAST line must be exactly: Answer: <number only, no units>"
)

# (id, level, question, expected answer)
MATH = [
    ("m01", "Pry", "Ada buys 3 exercise books at ₦150 each and 2 pencils at ₦40 each. How much does she spend, in naira?", 530),
    ("m02", "Pry", "A farmer has 240 yams and sells 3/8 of them. How many yams does he have left?", 150),
    ("m03", "Pry", "What is 15% of ₦2,400? Give the answer in naira.", 360),
    ("m04", "Pry", "A rectangular classroom floor is 9 m long and 6 m wide. What is its perimeter in metres?", 30),
    ("m05", "Pry", "Chika is 3 times as old as her brother. In 4 years the sum of their ages will be 40. How old is Chika now?", 24),
    ("m06", "JSS", "Solve for x: 3x - 7 = 2x + 5.", 12),
    ("m07", "JSS", "The ratio of boys to girls in a class is 3:5. There are 40 pupils. How many are girls?", 25),
    ("m08", "JSS", "A bus travels 180 km in 2.5 hours. What is its average speed in km/h?", 72),
    ("m09", "JSS", "Work out 2/3 + 3/4 and give the answer as a decimal correct to 2 decimal places.", 1.42),
    ("m10", "JSS", "Find the area of a circle of radius 7 cm. Use pi = 22/7. Give the answer in cm squared.", 154),
    ("m11", "JSS", "A trader buys goods for ₦8,000 and sells them for ₦9,200. What is his percentage profit?", 15),
    ("m12", "JSS", "What is the value of 2^5 - 3^2?", 23),
    ("m13", "SS", "Find the larger root of x^2 - 5x + 6 = 0.", 3),
    ("m14", "SS", "Evaluate log base 10 of 1000, plus log base 10 of 100.", 5),
    ("m15", "SS", "₦50,000 is invested at 10% simple interest per year. What is the total amount after 3 years, in naira?", 65000),
]

# Harder, multi-step problems, to separate models that all pass the basic ones.
HARD = [
    ("h01", "A shirt costs ₦4,500. The shop gives a 20% discount, then adds 7.5% VAT to the discounted price. How much does the customer pay, in naira?", 3870),
    ("h02", "Two pens and three books cost ₦1,300. Four pens and one book cost ₦1,100. What is the price of one book, in naira?", 300),
    ("h03", "₦20,000 is invested at 10% compound interest per year. How much is it worth after 3 years, in naira?", 26620),
    ("h04", "A bag holds 4 red, 5 blue and 3 green balls. One ball is picked at random. What is the probability that it is NOT blue? Give a decimal to 3 decimal places.", 0.583),
    ("h05", "One bell rings every 12 minutes and another every 18 minutes. They ring together at 8:00. After how many minutes will they next ring together?", 36),
    ("h06", "The mean of five test scores is 68. Four of the scores are 55, 72, 80 and 61. What is the fifth score?", 72),
    ("h07", "A tank is 2/5 full. After 36 litres of water are added it is 7/10 full. What is the capacity of the tank in litres?", 120),
    ("h08", "A car uses 8 litres of fuel for every 100 km. Fuel costs ₦950 per litre. What is the fuel cost of a 350 km trip, in naira?", 26600),
    ("h09", "In a class of 45 pupils, 28 play football, 21 play volleyball and 10 play both. How many pupils play neither?", 6),
    ("h10", "If f(x) = 2x^2 - 3x + 1, find f(-4).", 45),
]

FACT_SYSTEM = "Answer with only the answer itself, no sentence and no explanation."
# (id, question, groups of acceptable words: the answer must contain one from every group)
FACTS = [
    ("k1", "What is the capital city of Plateau State, Nigeria?", [["jos"]]),
    ("k2", "How many states does Nigeria have, not counting the Federal Capital Territory? Reply with a number.", [["36", "thirty-six", "thirty six"]]),
    ("k3", "Which gas do green plants take in during photosynthesis?", [["carbon dioxide", "carbon(iv) oxide", "carbon (iv) oxide", "co2", "co₂"]]),
    ("k4", "What is the past tense of the verb 'teach'?", [["taught"]]),
    ("k5", "Which two major rivers meet at Lokoja?", [["niger"], ["benue"]]),
]

JSON_SYSTEM = "You are Martha, a Nigerian teacher. Reply with ONLY valid JSON, no extra text."

QUIZ_PROMPT = (
    'Create 3 multiple-choice questions on "{topic}" for {cls} pupils in Nigeria. '
    'Use exactly this JSON shape: {{"questions":[{{"question":"...","options":["...","...","...","..."],'
    '"correct_answer":"<must be exactly one of the options>","explanation":"..."}}]}}'
)
QUIZZES = [
    ("q1", "Fractions", "Primary 5", False),
    ("q2", "Photosynthesis", "JSS1", False),
    ("q3", "Nouns and verbs", "Primary 4", False),
    ("q4", "Rivers and relief of Nigeria", "Primary 6", False),
    # Checked arithmetically: every question must be "a + b" and the keyed answer must be right.
    ("q5", "adding two-digit whole numbers (write each question as a + b, for example 'What is 47 + 28?')", "Primary 3", True),
]

LESSON_PROMPT = (
    'Write a 40-minute lesson plan on "{topic}" for {cls}. Use exactly this JSON shape: '
    '{{"title":"...","objectives":["...","...","..."],"materials":["..."],'
    '"activities":[{{"minutes":10,"description":"..."}}],"assessment":"..."}} '
    "The activity minutes must add up to 40."
)
LESSONS = [("l1", "Simple fractions", "Primary 5"), ("l2", "Linear equations", "JSS2")]

STATES = {
    "abia", "adamawa", "akwa ibom", "anambra", "bauchi", "bayelsa", "benue", "borno", "cross river",
    "delta", "ebonyi", "edo", "ekiti", "enugu", "gombe", "imo", "jigawa", "kaduna", "kano", "katsina",
    "kebbi", "kogi", "kwara", "lagos", "nasarawa", "niger", "ogun", "ondo", "osun", "oyo", "plateau",
    "rivers", "sokoto", "taraba", "yobe", "zamfara", "fct", "abuja",
}


def num(text: str):
    r"""The final numeric answer, however the model dressed it up.

    Accepts "Answer: 5", "Answer: <5>" (brackets copied from the instruction), LaTeX such as
    "\boxed{5}" or "\text{Answer: } 5", currency signs and bold. A correct number written in
    maths notation is still a correct answer.
    """
    t = text.replace("{,}", ",")
    t = re.sub(r"\\text\{([^{}]*)\}", r"\1", t)
    t = re.sub(r"\\boxed\{\s*([^{}]*)\}", r" Answer: \1 ", t)
    t = t.replace("$", " ").replace("*", " ")
    m = re.findall(r"Answer\s*[:=]?\s*[<(\[{]?\s*(?:₦|N)?\s*(-?\d[\d,]*(?:\.\d+)?)", t, flags=re.I)
    if not m:
        return None
    try:
        return float(m[-1].replace(",", ""))
    except ValueError:
        return None


def extract_json(text: str):
    t = text.strip()
    t = re.sub(r"^```(?:json)?\s*|\s*```$", "", t, flags=re.I)
    a, b = t.find("{"), t.rfind("}")
    if a == -1 or b <= a:
        return None
    try:
        return json.loads(t[a : b + 1])
    except json.JSONDecodeError:
        return None


def grade_quiz(text: str, arithmetic: bool):
    data = extract_json(text)
    if not isinstance(data, dict):
        return False, "not valid JSON"
    qs = data.get("questions")
    if not isinstance(qs, list) or len(qs) != 3:
        return False, "need exactly 3 questions"
    for q in qs:
        opts = q.get("options") if isinstance(q, dict) else None
        if not (isinstance(opts, list) and len(opts) == 4 and len({str(o) for o in opts}) == 4):
            return False, "each question needs 4 different options"
        if str(q.get("correct_answer")) not in [str(o) for o in opts]:
            return False, "correct_answer is not one of the options"
        if not q.get("question") or not q.get("explanation"):
            return False, "missing question or explanation"
        if arithmetic:
            m = re.search(r"(\d+)\s*\+\s*(\d+)", str(q["question"]))
            if not m:
                return False, "arithmetic question not in a + b form"
            want = int(m.group(1)) + int(m.group(2))
            got = re.sub(r"[^\d]", "", str(q["correct_answer"]))
            if got != str(want):
                return False, f"keyed answer wrong ({q['correct_answer']} for {m.group(0)})"
    return True, "ok"


def grade_lesson(text: str):
    d = extract_json(text)
    if not isinstance(d, dict):
        return False, "not valid JSON"
    obj, acts = d.get("objectives"), d.get("activities")
    if not (isinstance(obj, list) and len(obj) >= 2 and d.get("title") and d.get("assessment")):
        return False, "missing title/objectives/assessment"
    if not (isinstance(acts, list) and acts):
        return False, "no activities"
    try:
        total = sum(float(a["minutes"]) for a in acts)
    except (KeyError, TypeError, ValueError):
        return False, "activity minutes missing"
    if abs(total - 40) > 5:
        return False, f"minutes add up to {total:g}, not 40"
    return True, "ok"


def grade_if(item: str, text: str):
    t = text.strip()
    if item == "i1":
        words = len(re.findall(r"\S+", t))
        ok = words <= 60 and "sun" in t.lower() and "plant" in t.lower()
        return ok, f"{words} words"
    if item == "i2":
        lines = [ln.strip() for ln in t.splitlines() if ln.strip()]
        if len(lines) != 5:
            return False, f"{len(lines)} lines"
        names = []
        for i, ln in enumerate(lines, 1):
            m = re.match(rf"^{i}[.)]\s*(.+)$", ln)
            if not m:
                return False, "not numbered 1-5"
            names.append(m.group(1).strip().lower())
        bad = [n for n in names if n not in STATES]
        return (not bad), ("ok" if not bad else f"not a state: {bad[0]}")
    if item == "i3":
        return t.strip(" .!").upper() == "YES", t[:20]
    return False, "unknown"


# ── engine ───────────────────────────────────────────────────────────────────

def call(path: str, body: dict | None = None, timeout: int = 1800):
    req = urllib.request.Request(
        BASE + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
        method="GET" if body is None else "POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read().decode()
    return json.loads(raw) if raw.strip().startswith("{") else raw


def start_engine(ollama: Path, store: Path) -> subprocess.Popen:
    env = dict(os.environ, OLLAMA_HOST=HOST, OLLAMA_MODELS=str(store), OLLAMA_KEEP_ALIVE="30m", OLLAMA_NUM_PARALLEL="1")
    flags = 0x08000000 if os.name == "nt" else 0  # no console window
    proc = subprocess.Popen([str(ollama), "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags)
    for _ in range(60):
        try:
            call("/api/version", timeout=3)
            return proc
        except Exception:
            time.sleep(1)
    proc.kill()
    raise SystemExit("The test engine did not start.")


def create_model(name: str, gguf: Path, workdir: Path):
    # The engine takes the chat template from inside the GGUF file, so none is given here.
    mf = workdir / f"{name}.Modelfile"
    mf.write_text(f"FROM {gguf.as_posix()}" + chr(10), encoding="utf-8")
    return mf


def chat(model: str, system: str, user: str, max_tokens: int, hybrid: bool):
    # Qwen3 "hybrid" models think by default and put the working in a hidden field.
    # think=False switches that off (checked: a template trick alone does not).
    extra = {"think": False} if hybrid else {}
    return call(
        "/api/chat",
        {
            **extra,
            "model": model,
            "stream": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "options": {"temperature": 0, "seed": 1, "num_ctx": NUM_CTX, "num_predict": max_tokens},
        },
    )


def build_items(quick: bool, which: str = "core"):
    harder = [("hard", i, MATH_SYSTEM, q, 600, a) for i, q, a in HARD]
    harder += [("facts", i, FACT_SYSTEM, q, 60, need) for i, q, need in FACTS]
    if which == "hard":
        return harder
    items = []
    for i, lvl, q, a in MATH:
        items.append(("math", i, MATH_SYSTEM, q, 500, a))
    for i, topic, cls, arith in QUIZZES:
        items.append(("quiz", i, JSON_SYSTEM, QUIZ_PROMPT.format(topic=topic, cls=cls), 900, arith))
    for i, topic, cls in LESSONS:
        items.append(("lesson", i, JSON_SYSTEM, LESSON_PROMPT.format(topic=topic, cls=cls), 900, None))
    items += [
        ("follow", "i1", "You are a helpful assistant.", "Explain photosynthesis to a Primary 5 pupil in no more than 60 words.", 200, None),
        ("follow", "i2", "You are a helpful assistant.", "List exactly 5 Nigerian states, one per line, numbered 1 to 5, with no other text.", 120, None),
        ("follow", "i3", "You are a helpful assistant.", "Reply with only the word YES or NO: is 17 a prime number?", 20, None),
    ]
    if quick:
        pick = {"m01", "m06", "q1", "i3"}
        items = [it for it in items if it[1] in pick]
    elif which == "all":
        items += harder
    return items


def run_model(name: str, items: list, hybrid: bool):
    results, tok, dur, load = [], 0, 0, 0.0
    ps_size = None
    t0 = time.time()
    for kind, iid, system, user, cap, extra in items:
        r = chat(name, system, user, cap, hybrid)
        if r['message'].get('thinking'):
            raise SystemExit(f'{name} is still thinking; results would not be comparable.')
        text = r["message"]["content"]
        tok += r.get("eval_count", 0)
        dur += r.get("eval_duration", 0)
        load = max(load, r.get("load_duration", 0) / 1e9)
        if kind in ("math", "hard"):
            got = num(text)
            ok = got is not None and abs(got - extra) <= 0.006 * max(1, abs(extra)) if extra is not None else False
            note = f"got {got}, want {extra}"
        elif kind == "facts":
            low = text.lower()
            ok = all(any(alt in low for alt in group) for group in extra)
            note = " ".join(text.split())[:60]
        elif kind == "quiz":
            ok, note = grade_quiz(text, bool(extra))
        elif kind == "lesson":
            ok, note = grade_lesson(text)
        else:
            ok, note = grade_if(iid, text)
        results.append({"kind": kind, "id": iid, "ok": bool(ok), "note": note, "tokens": r.get("eval_count", 0), "output": text})
        print(f"  {kind:6} {iid}  {'PASS' if ok else 'FAIL'}  {note}   ({r.get('eval_count', 0)} tokens)", flush=True)
        if ps_size is None:
            try:
                for m in call("/api/ps", timeout=10).get("models", []):
                    if m["name"].split(":")[0] == name.split(":")[0]:
                        ps_size = m.get("size")
            except Exception:
                pass
    return {
        "results": results,
        "tokens_per_second": (tok / (dur / 1e9)) if dur else 0,
        "load_seconds": load,
        "wall_seconds": time.time() - t0,
        "memory_gb": (ps_size or 0) / 1e9,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ollama", required=True, type=Path)
    ap.add_argument("--store", required=True, type=Path, help="private folder for the test models")
    ap.add_argument("--model", action="append", required=True, help="name=path.gguf[:hybrid]")
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--set", dest="which", choices=["core", "hard", "all"], default="core")
    ap.add_argument("--out", type=Path, default=Path("model-eval-results.json"))
    a = ap.parse_args()

    a.store.mkdir(parents=True, exist_ok=True)
    items = build_items(a.quick, a.which)
    engine = start_engine(a.ollama, a.store)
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
            mf = create_model(name, gguf, a.store)
            subprocess.run([str(a.ollama), "create", name, "-f", str(mf)], env=dict(os.environ, OLLAMA_HOST=HOST, OLLAMA_MODELS=str(a.store)), check=True, stdout=subprocess.DEVNULL)
            out = run_model(name, items, hybrid)
            out["file_gb"] = gguf.stat().st_size / 1e9
            summary[name] = out
            try:
                call("/api/generate", {"model": name, "keep_alive": 0}, timeout=60)  # free the memory
            except Exception:
                pass
    finally:
        engine.kill()

    a.out.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print("\n" + "=" * 78)
    kinds = ["math", "quiz", "lesson", "follow", "hard", "facts"]
    print(f"{'model':<14}{'file GB':>8}{'RAM GB':>8}{'tok/s':>8}" + "".join(f"{k:>8}" for k in kinds) + f"{'total':>9}")
    for name, s in summary.items():
        by = {}
        for r in s["results"]:
            by.setdefault(r["kind"], []).append(r["ok"])
        cells = "".join(f"{(str(sum(by[k])) + '/' + str(len(by[k]))) if k in by else '-':>8}" for k in kinds)
        total = f"{sum(r['ok'] for r in s['results'])}/{len(s['results'])}"
        print(f"{name:<14}{s['file_gb']:>8.2f}{s['memory_gb']:>8.2f}{s['tokens_per_second']:>8.1f}{cells}{total:>9}")
    print(f"\nFull outputs saved to {a.out}")


if __name__ == "__main__":
    sys.exit(main())

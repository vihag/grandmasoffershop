#!/usr/bin/env python3
"""PostToolUse: after any edit to bandit.js, run the numerical tests and tell Droid the result."""
import json
import os
import shutil
import subprocess

from _common import REPO_ROOT, log, read_input

JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"

data = read_input()
tool = data.get("tool_name", "")
tin = data.get("tool_input") or {}
path = tin.get("file_path", "")
patch = tin.get("patch") or tin.get("input") or ""

touched = os.path.basename(path) == "bandit.js" or (tool == "ApplyPatch" and "bandit.js" in patch)
if not touched:
    log("PostToolUse", f"{tool} {path or '(patch)'}: not bandit.js, tests skipped")
    raise SystemExit(0)

if shutil.which("node"):
    cmd, label = ["node", "tests.js"], "node tests.js"
else:
    cmd, label = [JSC, "bandit.js", "tests.js"], "jsc bandit.js tests.js"

try:
    proc = subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True, timeout=45)
    output, code = (proc.stdout + proc.stderr).strip(), proc.returncode
except Exception as exc:  # missing runtime or timeout
    output, code = f"could not run tests: {exc}", 1

lines = [l for l in output.splitlines() if l.strip()]
passed = sum(1 for l in lines if l.startswith("ok "))
if code == 0 and passed:
    summary = f"PostToolUse hook ran `{label}` after the bandit.js edit: PASS ({passed} tests ok)."
    log("PostToolUse", f"{tool} bandit.js -> tests PASS ({passed} ok, {label})")
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": summary}}))
else:
    tail = "\n".join(lines[-8:])
    log("PostToolUse", f"{tool} bandit.js -> tests FAIL (exit {code}, {label})")
    print(json.dumps({
        "decision": "block",
        "reason": f"PostToolUse hook ran `{label}` after the bandit.js edit and the tests FAILED "
                  f"(exit {code}). Fix bandit.js before continuing. Last output:\n{tail}",
    }))

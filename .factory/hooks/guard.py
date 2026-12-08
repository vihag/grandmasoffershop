#!/usr/bin/env python3
"""PreToolUse: refuse risky actions with a reason Droid can act on.

Exit code 2 blocks the tool call and sends stderr back to Droid as the reason.
"""
import os
import re
import sys

from _common import log, read_input

GENERATED = re.compile(r"(^|/)(experiments|baseline)(-summary)?\.csv$")
GENERATED_IN_PATCH = re.compile(r"(experiments|baseline)(-summary)?\.csv")
# rm with both a recursive and a force flag, in any order or spelling (-rf, -fr, -r -f, --recursive --force).
RM_RF = re.compile(
    r"\brm\b(?=[^;&|]*\s-(?:[a-zA-Z]*r[a-zA-Z]*f|[a-zA-Z]*f[a-zA-Z]*r)\b"
    r"|[^;&|]*\s(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)\s[^;&|]*(?:-[a-zA-Z]*f[a-zA-Z]*|--force)\b"
    r"|[^;&|]*\s(?:-[a-zA-Z]*f[a-zA-Z]*|--force)\s[^;&|]*(?:-[a-zA-Z]*r[a-zA-Z]*|--recursive)\b)"
)


def block(reason, detail):
    log("PreToolUse", f"BLOCKED {detail}")
    print(reason, file=sys.stderr)
    sys.exit(2)


data = read_input()
tool = data.get("tool_name", "")
tin = data.get("tool_input") or {}

if tool == "Execute":
    command = tin.get("command", "")
    if RM_RF.search(command):
        block(
            "House rule: `rm -rf` is not allowed in Grandma's Offer Shop, because it deletes "
            "files with no way back. Delete only the specific files you mean with plain `rm <file>`, "
            "or ask the user first.",
            f"Execute: {command}",
        )
    log("PreToolUse", f"allowed Execute: {command}")
elif tool in ("Create", "Edit"):
    path = tin.get("file_path", "")
    if GENERATED.search(path.replace(os.sep, "/")):
        block(
            f"House rule: {os.path.basename(path)} is generated output. Do not edit it by hand; "
            "regenerate it with `node experiments.js` (see README.md for the exact commands).",
            f"{tool}: {path}",
        )
    log("PreToolUse", f"allowed {tool}: {path}")
elif tool == "ApplyPatch":
    patch = tin.get("patch") or tin.get("input") or ""
    if GENERATED_IN_PATCH.search(patch):
        block(
            "House rule: the experiment CSV files are generated output. Regenerate them with "
            "`node experiments.js` instead of patching them.",
            "ApplyPatch touching a generated CSV",
        )
    log("PreToolUse", "allowed ApplyPatch")
else:
    log("PreToolUse", f"allowed {tool}")
sys.exit(0)

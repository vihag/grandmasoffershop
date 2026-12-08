"""Shared helpers for the Grandma's Offer Shop Droid hooks."""
import datetime
import json
import os
import sys

HOOKS_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(HOOKS_DIR))
LOG_PATH = os.path.join(HOOKS_DIR, "hook-log.txt")


def read_input():
    try:
        return json.load(sys.stdin)
    except Exception:
        return {}


def log(event, detail):
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = f"{stamp} [{event}] {detail}".replace("\n", " ")
    with open(LOG_PATH, "a", encoding="utf-8") as fh:
        fh.write(line[:400] + "\n")

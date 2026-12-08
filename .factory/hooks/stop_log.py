#!/usr/bin/env python3
"""Stop: write one line to the hook log every time Droid finishes a turn. Never blocks."""
from _common import log, read_input

data = read_input()
log("Stop", f"turn finished: {data.get('tool_execution_count', '?')} tool calls, "
            f"{data.get('elapsed_time', '?')} ms, session={data.get('session_id', '?')}")

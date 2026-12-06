"""
Early stopping for `mlx_lm lora`, which has none of its own.

Follows the training log, records every validation loss (written as
"<iter>  val <loss>"), and stops the training process when validation loss has
not improved on its best for PATIENCE evaluations in a row. Checkpoints are
saved every 100 steps (lora.yaml), so the best one is still on disk.

Writes val_history.json: [{"iter": 100, "val_loss": 0.21}, ...], plus the best
iteration and why training ended.

    .venv/bin/python early_stop.py train.log
"""

import json
import re
import subprocess
import sys
import time
from pathlib import Path

PATIENCE = 2
MIN_DELTA = 0.002  # smaller changes count as "not improved"
ANSI = re.compile(r"\x1b\[[0-9;]*m")
VAL = re.compile(r"^\s*(\d+)\s+val\s+([0-9.]+)")
TRAIN = re.compile(r"^\s*(\d+)\s+([0-9.]+)\s")


def main(log_path: str) -> None:
    log = Path(log_path)
    out = log.with_name("val_history.json")
    history, train_history = [], []
    best, best_iter, bad = float("inf"), None, 0
    reason = "finished"
    while not log.exists():
        time.sleep(1)
    with log.open(errors="replace") as f:
        while True:
            line = f.readline()
            if not line:
                if "exit " in log.read_text(errors="replace")[-200:]:
                    break
                time.sleep(2)
                continue
            line = ANSI.sub("", line)
            m = VAL.match(line)
            if m:
                it, loss = int(m.group(1)), float(m.group(2))
                history.append({"iter": it, "val_loss": loss})
                if loss < best - MIN_DELTA:
                    best, best_iter, bad = loss, it, 0
                elif it > 1:
                    bad += 1
                print(f"val iter={it} loss={loss:.4f} best={best:.4f}@{best_iter} bad={bad}", flush=True)
                write(out, history, train_history, best_iter, best, reason)
                if bad >= PATIENCE:
                    reason = f"early stop: no validation improvement for {PATIENCE} evaluations"
                    subprocess.run(["pkill", "-f", "mlx_lm lora"])
                    print(reason, flush=True)
                    break
                continue
            t = TRAIN.match(line)
            if t:
                train_history.append({"iter": int(t.group(1)), "train_loss": float(t.group(2))})
    write(out, history, train_history, best_iter, best, reason)


def write(out, history, train_history, best_iter, best, reason):
    out.write_text(json.dumps({"best_iter": best_iter, "best_val_loss": best, "ended": reason, "val": history, "train": train_history}, indent=1))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "train.log")

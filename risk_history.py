"""Keep the forecasts of the last days in history/, for the day menu on the map.

history/<forecast date>.json has the same contents as risk.json. Every update
overwrites the file of its forecast date, so the last forecast before each day
is the one that stays. history/index.json lists the dates, newest first.
"""
import json
import re
from datetime import date, timedelta
from pathlib import Path

FOLDER = Path("history")
KEEP_DAYS = 7  # days before the current forecast date


def save(result, folder=FOLDER):
    folder = Path(folder)
    folder.mkdir(exist_ok=True)
    current = result["forecast_date"]
    write(folder / f"{current}.json", result)

    oldest = (date.fromisoformat(current) - timedelta(days=KEEP_DAYS)).isoformat()
    dates = []
    for path in folder.glob("*.json"):
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", path.stem):
            continue
        if path.stem < oldest:
            path.unlink()
        else:
            dates.append(path.stem)
    write(folder / "index.json", {"dates": sorted(dates, reverse=True)})


def write(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)

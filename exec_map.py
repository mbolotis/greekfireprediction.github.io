"""Write risk.json: next-day wildfire risk for selected areas of Greece.

For each area, fetch tomorrow's hourly forecast (07:00-18:00) from WeatherAPI,
run the neural network on every hour and keep the highest risk. map.html and
the landing page read risk.json and draw the map and summary from it. A copy
goes to history/ (see risk_history.py), which keeps the last 7 days.

Requires the WEATHERAPI_KEY environment variable (a GitHub Actions secret in CI).
Exits with an error, without touching risk.json, if too many areas fail.
"""
import json
import math
import os
import sys
from datetime import datetime, timezone

import numpy as np
import requests
import tensorflow as tf
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

import risk_history

API_KEY = os.getenv("WEATHERAPI_KEY", "").strip()
if not API_KEY:
    sys.exit("WEATHERAPI_KEY is not set")

FORECAST_URL = "https://api.weatherapi.com/v1/forecast.json"
MODEL_PATH = "working_model/nn_model_1.h5"
OUTPUT = "risk.json"
TARGET_HOURS = {f"{h:02d}:00" for h in range(7, 19)}  # 07:00..18:00
MIN_WIND_MS = 2.0          # the model was not trained on calmer wind
MAX_FAILURE_RATIO = 0.5    # above this, keep the previous risk.json instead
MAX_DISTANCE_KM = 60       # WeatherAPI's match must be this close to the marker

# Marker position on the map for each area (tuned for display, not exact).
CITIES = {
    "AGRINIO": (38.62139, 21.40778),
    "ALIARTOS": (38.36667, 23.1),
    "ANDRAVIDA": (37.90588, 21.26936),
    "ARTA": (39.16014, 21.02561),
    "ATTICA": (37.97025, 23.72247),
    "THESSALONIKI": (40.416665, 23.499998),
    "CHANIA": (35.48717, 23.9),
    "CHIOS": (38.36778, 26.13583),
    "PAROS": (37.08333, 25.15),
    "DRAMA": (41.2883, 24.1473),
    "EDESSA": (40.8026, 22.04751),
    "ELEFSINA": (38.04135, 23.54295),
    "ORESTIADA": (41.433, 26.25),
    "FILIATES": (39.36, 20.49),
    "FLORINA": (40.78197, 21.40981),
    "GREVENA": (40.0, 21.32744),
    "IRAKLEION": (35.12, 25.12985),
    "AGIOS NIKOLAOS": (35.01186, 25.74234),
    "IOANNINA": (39.76486, 20.85189),
    "KARDITSA": (39.35485, 21.92191),
    "KARPENISI": (38.91218, 21.79836),
    "KASTORIA": (40.32165, 21.11),
    "KATERINI": (40.26956, 22.50608),
    "KAVALA": (40.93959, 24.40687),
    "KEFALONIA": (38.249999, 20.499998),
    "KERKYRA": (39.62069, 19.91975),
    "KILKIS": (40.99302, 22.87433),
    "KOMOTINI": (41.11917, 25.40535),
    "KOS": (36.8499966, 27.2333324),
    "KOZANI": (40.30069, 21.78896),
    "LAMIA": (38.9, 22.43333),
    "LARISA": (39.643452, 22.413208),
    "LEFKADA": (38.7166638, 20.6499974),
    "METHONI": (37.249999, 21.83333),
    "MYTILINI": (39.11, 26.25472),
    "NAFPLIO": (37.76, 22.78749685),
    "NEA ANCHIALOS": (39.28015, 22.81819),
    "PATRA": (37.94444, 21.93444),
    "PREVEZA": (38.95617, 20.7505),
    "RETHYMNO": (35.36555, 24.48232),
    "TRIKALA": (39.75493, 21.76837),
    "TRIPOLI": (37.50889, 22.37944),
    "VEROIA": (40.52437, 22.20242),
    "XANTHI": (41.13488, 24.888),
    "ZAKYNTHOS": (37.7999968, 20.749997),
    "CHALKIDA": (38.499998, 24.0),
    "RHODES": (36.08083, 28.0225),
    "SERRES": (41.08499, 23.54757),
    "ALEXANDROUPOLI": (41.04995, 25.97644),
    "KOSMAS": (37.06, 22.64),
}

# Areas left off the map (kept in CITIES so they are easy to re-enable).
SKIP = {"PREVEZA", "ELEFSINA", "VEROIA"}

# WeatherAPI is queried by "<NAME>,GR". Where that name matches the wrong
# place, query real coordinates instead. ("NEA ANCHIALOS,GR" resolves to
# Anchialos near Thessaloniki, not Nea Anchialos near Volos.)
QUERY_OVERRIDES = {
    "NEA ANCHIALOS": "39.28015,22.81819",
}

# Names shown on the map: (English, Greek). Titles describe the whole area
# (see utilities/build_areas.py), not the town of the forecast point.
NAMES = {
    "AGRINIO": ("Aetolia-Acarnania", "Αιτωλοακαρνανία"), "ALIARTOS": ("Boeotia", "Βοιωτία"),
    "ANDRAVIDA": ("Ilia", "Ηλεία"), "ARTA": ("South Epirus", "Νότια Ήπειρος"),
    "ATTICA": ("Attica", "Αττική"), "THESSALONIKI": ("Thessaloniki", "Θεσσαλονίκη"),
    "CHANIA": ("Chania", "Χανιά"), "CHIOS": ("East Aegean", "Ανατολικό Αιγαίο"),
    "PAROS": ("Cyclades", "Κυκλάδες"), "DRAMA": ("Drama", "Δράμα"),
    "EDESSA": ("Pella", "Πέλλα"), "ELEFSINA": ("Elefsina", "Ελευσίνα"),
    "ORESTIADA": ("North Evros", "Βόρειος Έβρος"), "FILIATES": ("Thesprotia", "Θεσπρωτία"),
    "FLORINA": ("Florina", "Φλώρινα"), "GREVENA": ("Grevena", "Γρεβενά"),
    "IRAKLEION": ("Heraklion", "Ηράκλειο"), "AGIOS NIKOLAOS": ("Lasithi", "Λασίθι"),
    "IOANNINA": ("Ioannina", "Ιωάννινα"), "KARDITSA": ("Karditsa", "Καρδίτσα"),
    "KARPENISI": ("Evrytania", "Ευρυτανία"), "KASTORIA": ("Kastoria", "Καστοριά"),
    "KATERINI": ("Pieria", "Πιερία"), "KAVALA": ("Kavala", "Καβάλα"),
    "KEFALONIA": ("Kefalonia", "Κεφαλονιά"), "KERKYRA": ("Corfu", "Κέρκυρα"),
    "KILKIS": ("Kilkis", "Κιλκίς"), "KOMOTINI": ("Rhodope", "Ροδόπη"),
    "KOS": ("North Dodecanese", "Βόρεια Δωδεκάνησα"), "KOZANI": ("Kozani", "Κοζάνη"), "LAMIA": ("Phthiotis", "Φθιώτιδα"),
    "LARISA": ("Larisa", "Λάρισα"), "LEFKADA": ("Lefkada", "Λευκάδα"),
    "METHONI": ("Messinia", "Μεσσηνία"), "MYTILINI": ("North Aegean", "Βόρειο Αιγαίο"),
    "NAFPLIO": ("Argolis", "Αργολίδα"), "NEA ANCHIALOS": ("Magnesia", "Μαγνησία"),
    "PATRA": ("Achaia", "Αχαΐα"), "PREVEZA": ("Preveza", "Πρέβεζα"),
    "RETHYMNO": ("Rethymno", "Ρέθυμνο"), "TRIKALA": ("Trikala", "Τρίκαλα"),
    "TRIPOLI": ("Arcadia", "Αρκαδία"), "VEROIA": ("Veroia", "Βέροια"),
    "XANTHI": ("Xanthi", "Ξάνθη"), "ZAKYNTHOS": ("Zakynthos", "Ζάκυνθος"),
    "CHALKIDA": ("Evia", "Εύβοια"), "RHODES": ("South Dodecanese", "Νότια Δωδεκάνησα"),
    "SERRES": ("Serres", "Σέρρες"), "ALEXANDROUPOLI": ("South Evros", "Νότιος Έβρος"),
    "KOSMAS": ("Laconia", "Λακωνία"),
}

# (upper bound of the model score, level key), checked in order.
RISK_LEVELS = [
    (0.15, "very-low"),
    (0.30, "low"),
    (0.50, "medium"),
    (0.60, "high"),
    (1.00, "very-high"),
]


def make_session():
    """HTTP session that retries brief network and server errors."""
    retry = Retry(total=3, backoff_factor=1.5, status_forcelist=[429, 500, 502, 503, 504],
                  allowed_methods=["GET"])
    session = requests.Session()
    session.mount("https://", HTTPAdapter(max_retries=retry))
    return session


def km(lat1, lon1, lat2, lon2):
    """Great-circle distance in kilometres."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def get_forecast(session, city):
    """Return (forecast date, hours, model input rows, raw weather per hour) for tomorrow."""
    params = {
        "key": API_KEY,
        "q": QUERY_OVERRIDES.get(city, f"{city},GR"),
        "days": 2,
        "aqi": "no",
        "alerts": "no",
    }
    response = session.get(FORECAST_URL, params=params, timeout=15)
    response.raise_for_status()
    data = response.json()

    # WeatherAPI never says "not found": it returns the closest match anywhere
    # in the world, so check the match really is this area.
    loc = data["location"]
    distance = km(loc["lat"], loc["lon"], *CITIES[city])
    if loc["country"] != "Greece" or distance > MAX_DISTANCE_KM:
        raise ValueError(f"matched {loc['name']}, {loc['country']} ({distance:.0f} km away)")

    forecast_days = data["forecast"]["forecastday"]
    if len(forecast_days) < 2:
        raise ValueError("no forecast for tomorrow")
    tomorrow = forecast_days[1]

    hours, rows, weather = [], [], []
    for hour in tomorrow["hour"]:
        hhmm = hour["time"].split(" ")[1]
        if hhmm in TARGET_HOURS:
            wind_kph = float(hour["wind_kph"])
            rows.append([float(hour["temp_c"]), max(wind_kph / 3.6, MIN_WIND_MS), float(hour["dewpoint_c"])])
            weather.append({"temp_c": hour["temp_c"], "wind_kmh": round(wind_kph), "dew_c": hour["dewpoint_c"]})
            hours.append(hhmm)
    if not rows:
        raise ValueError("no target hours in forecast")
    return tomorrow["date"], hours, np.array(rows, dtype=np.float32), weather


def risk_level(score):
    for upper, key in RISK_LEVELS:
        if score <= upper:
            return key
    return RISK_LEVELS[-1][1]


def main():
    model = tf.keras.models.load_model(MODEL_PATH, compile=False)
    session = make_session()

    names = [c for c in CITIES if c not in SKIP]
    areas, failed, dates = [], [], set()
    for city in names:
        try:
            date, hours, x, weather = get_forecast(session, city)
        except Exception as e:
            # Request errors include the URL; never print the key (CI logs are public).
            print(f"ERROR {city}: {str(e).replace(API_KEY, '***')}")
            failed.append(city)
            continue

        scores = model.predict(x, verbose=0)[:, 0]
        worst = int(np.argmax(scores))
        score = float(scores[worst])
        dates.add(date)
        name_en, name_el = NAMES.get(city, (city.title(), city.title()))
        areas.append({
            "id": city,
            "name_en": name_en,
            "name_el": name_el,
            "lat": CITIES[city][0],
            "lon": CITIES[city][1],
            "level": risk_level(score),
            "_score": score,  # used only for ordering; not published
            "hour": hours[worst],
            **weather[worst],
        })
        print(f"{name_en}: worst hour {hours[worst]}, {risk_level(score)}")

    if len(failed) > MAX_FAILURE_RATIO * len(names):
        sys.exit(f"{len(failed)}/{len(names)} areas failed; keeping the previous {OUTPUT}")

    # Highest risk first. The raw scores and class thresholds stay internal:
    # only the level is published.
    areas.sort(key=lambda a: -a["_score"])
    for a in areas:
        del a["_score"]

    result = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "forecast_date": max(dates),
        "hours": "07:00-18:00",
        "levels": [key for _, key in RISK_LEVELS],
        "areas": areas,
        "failed": failed,
    }
    with open(OUTPUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    risk_history.save(result)
    print(f"Saved {OUTPUT}: {len(areas)}/{len(names)} areas, forecast for {result['forecast_date']}")


if __name__ == "__main__":
    main()

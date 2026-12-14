"""Build map.html: next-day wildfire risk for selected areas of Greece.

For each area, fetch tomorrow's hourly forecast (07:00-18:00) from WeatherAPI,
run the neural network on every hour and keep the highest risk.

Requires the WEATHERAPI_KEY environment variable (a GitHub Actions secret in CI).
Exits with an error, without touching map.html, if too many areas fail.
"""
import os
import sys
from datetime import datetime, timezone

import folium
import numpy as np
import requests
import tensorflow as tf

API_KEY = os.getenv("WEATHERAPI_KEY")
if not API_KEY:
    sys.exit("WEATHERAPI_KEY is not set")

FORECAST_URL = "https://api.weatherapi.com/v1/forecast.json"
MODEL_PATH = "working_model/nn_model_1.h5"
OUTPUT = "map.html"
TARGET_HOURS = {f"{h:02d}:00" for h in range(7, 19)}  # 07:00..18:00
MIN_WIND_MS = 2.0          # the model was not trained on calmer wind
MAX_FAILURE_RATIO = 0.5    # above this, keep the previous map instead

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

# Shown in tooltips instead of the query name.
DISPLAY_NAMES = {
    "PAROS": "CYCLADES ISLANDS",
    "PATRA": "ACHAIA",
}

# (upper probability bound, label, colour, fill opacity), checked in order.
RISK_LEVELS = [
    (0.15, "Very Low Risk", "darkgreen", 0.3),
    (0.30, "Low Risk", "darkgreen", 0.6),
    (0.50, "Medium Risk", "orange", 0.6),
    (0.60, "High Risk", "darkred", 0.6),
    (1.00, "Very High Risk", "darkred", 0.8),
]


def get_weather_hours(city):
    """Return tomorrow's target hours as rows of [temperature °C, wind m/s, dew point °C]."""
    params = {
        "key": API_KEY,
        "q": QUERY_OVERRIDES.get(city, f"{city},GR"),
        "days": 2,
        "aqi": "no",
        "alerts": "no",
    }
    response = requests.get(FORECAST_URL, params=params, timeout=10)
    response.raise_for_status()
    forecast_days = response.json()["forecast"]["forecastday"]
    if len(forecast_days) < 2:
        raise ValueError("no forecast for tomorrow")

    hours, rows = [], []
    for hour in forecast_days[1]["hour"]:
        hhmm = hour["time"].split(" ")[1]
        if hhmm in TARGET_HOURS:
            wind_ms = max(float(hour["wind_kph"]) / 3.6, MIN_WIND_MS)
            rows.append([float(hour["temp_c"]), wind_ms, float(hour["dewpoint_c"])])
            hours.append(hhmm)
    if not rows:
        raise ValueError("no target hours in forecast")
    return hours, np.array(rows, dtype=np.float32)


def risk_level(probability):
    for upper, label, color, opacity in RISK_LEVELS:
        if probability <= upper:
            return label, color, opacity
    return RISK_LEVELS[-1][1:]


def main():
    model = tf.keras.models.load_model(MODEL_PATH, compile=False)
    m = folium.Map(
        location=[37.97025, 24.12247],
        zoom_start=6,
        no_touch=True,
        zoom_control=False,
        doubleClickZoom=False,
        scrollWheelZoom=False,
        dragging=False,
    )

    areas = [c for c in CITIES if c not in SKIP]
    failed = []
    for city in areas:
        try:
            hours, x = get_weather_hours(city)
        except Exception as e:
            # Request errors include the URL; never print the key (CI logs are public).
            print(f"ERROR {city}: {str(e).replace(API_KEY, '***')}")
            failed.append(city)
            continue

        probs = model.predict(x, verbose=0)[:, 0]
        worst = int(np.argmax(probs))
        probability = float(probs[worst])
        label, color, opacity = risk_level(probability)
        name = DISPLAY_NAMES.get(city, city)

        folium.CircleMarker(
            location=CITIES[city],
            radius=12,
            fill=True,
            fill_opacity=opacity,
            fill_color=color,
            color=color,
            tooltip=f"{name}: {label}",
        ).add_to(m)
        print(f"{name}: worst hour {hours[worst]}, probability {probability:.3f} ({label})")

    if len(failed) > MAX_FAILURE_RATIO * len(areas):
        sys.exit(f"{len(failed)}/{len(areas)} areas failed; keeping the previous {OUTPUT}")

    updated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    m.get_root().html.add_child(folium.Element(
        '<div style="position:absolute;bottom:6px;left:6px;z-index:1000;'
        'background:rgba(255,255,255,.85);padding:2px 6px;border-radius:3px;'
        f'font:12px sans-serif;color:#333">Updated {updated} · forecast for tomorrow</div>'
    ))
    m.save(OUTPUT)
    print(f"Saved {OUTPUT}: {len(areas) - len(failed)}/{len(areas)} areas")


if __name__ == "__main__":
    main()

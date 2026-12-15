/* FiRadar map: draws risk.json (written by exec_map.py) with Leaflet.
   map.html?lang=en for English, &embed=1 inside the landing page,
   &date=YYYY-MM-DD for one of the past forecasts kept in history/. */
(function () {
  "use strict";

  var params = new URLSearchParams(location.search);
  var lang = params.get("lang") === "en" ? "en" : "el";
  var embed = params.get("embed") === "1";
  document.documentElement.lang = lang;
  if (embed) document.body.classList.add("embed");

  var T = {
    el: {
      title: "Κίνδυνος πυρκαγιάς",
      legend: "Επίπεδο κινδύνου",
      forecastFor: "Πρόγνωση για",
      offseason: "Εκτός αντιπυρικής περιόδου (1 Μαΐου – 31 Οκτωβρίου) ο κίνδυνος ίσως να υπερεκτιμάται.",
      updated: "Ενημέρωση",
      day: "Ημέρα",
      near: { "1": "αύριο", "0": "σήμερα", "-1": "χθες" },
      areas: "περιοχές",
      hour: "Πιο επικίνδυνη ώρα",
      temp: "Θερμοκρασία",
      wind: "Άνεμος",
      dew: "Σημείο δρόσου",
      level: "Επίπεδο κινδύνου",
      error: "Δεν ήταν δυνατή η φόρτωση των δεδομένων του χάρτη. Δοκιμάστε ξανά σε λίγο.",
      region: "Χάρτης κινδύνου πυρκαγιάς",
      risk: " κίνδυνος",
      levels: { "very-low": "Πολύ χαμηλός", "low": "Χαμηλός", "medium": "Μέτριος", "high": "Υψηλός", "very-high": "Πολύ υψηλός" },
      locale: "el-GR"
    },
    en: {
      title: "Wildfire risk",
      legend: "Risk level",
      forecastFor: "Forecast for",
      offseason: "Outside the fire season (1 May – 31 October), the risk may be overestimated.",
      updated: "Updated",
      day: "Day",
      near: { "1": "tomorrow", "0": "today", "-1": "yesterday" },
      areas: "areas",
      hour: "Riskiest hour",
      temp: "Temperature",
      wind: "Wind",
      dew: "Dew point",
      level: "Risk level",
      error: "The map data could not be loaded. Please try again shortly.",
      region: "Wildfire risk map",
      risk: " risk",
      levels: { "very-low": "Very low", "low": "Low", "medium": "Medium", "high": "High", "very-high": "Very high" },
      locale: "en-GB"
    }
  }[lang];

  var ORDER = ["very-high", "high", "medium", "low", "very-low"];
  var RADIUS = { "very-low": 7, "low": 8, "medium": 9.5, "high": 11, "very-high": 12.5 };
  var COLOR = {};
  ORDER.forEach(function (k) {
    COLOR[k] = getComputedStyle(document.documentElement).getPropertyValue("--r-" + k).trim();
  });

  document.querySelectorAll("[data-i18n]").forEach(function (n) { n.textContent = T[n.getAttribute("data-i18n")]; });
  document.getElementById("map").setAttribute("aria-label", T.region);
  document.getElementById("legend").setAttribute("aria-label", T.legend);
  document.title = "FiRadar · " + T.title;
  document.querySelector(".brand").href = lang === "en" ? "index_en.html" : "index.html";

  var GREECE = L.latLngBounds([34.85, 19.4], [41.75, 28.25]);
  var map = L.map("map", {
    zoomSnap: 0.25,
    zoomControl: false,
    scrollWheelZoom: false,
    dragging: !(embed && L.Browser.mobile),
    tap: !L.Browser.mobile || !embed,
    maxBounds: GREECE.pad(0.6),
    attributionControl: true
  });
  L.control.zoom({ position: "topright" }).addTo(map);
  map.attributionControl.setPrefix(false);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    className: "fr-tiles",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);

  // Fit Greece in the space the floating panels leave free, then let the
  // visitor zoom one step in and one step out from there
  function fit() {
    var title = document.getElementById("title");
    var legend = document.getElementById("legend");
    var narrow = window.innerWidth <= 560;
    var titleShown = !title.hidden && getComputedStyle(title).display !== "none";
    var topLeft = [16, 16], bottomRight = [16, 16];
    if (titleShown) {
      if (narrow) topLeft[1] = title.offsetHeight + 18;
      else topLeft[0] = title.offsetWidth + 24;
    }
    if (!legend.hidden && narrow) bottomRight[1] = legend.offsetHeight + 26;
    map.options.minZoom = 0;   // lift the old limits, or they would restrict the new fit
    map.options.maxZoom = 19;
    map.fitBounds(GREECE, { paddingTopLeft: topLeft, paddingBottomRight: bottomRight, animate: false });
    var start = map.getZoom();
    map.setMinZoom(start - 1);
    map.setMaxZoom(start + 1);
  }
  fit();
  var resizeTimer;
  window.addEventListener("resize", function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(fit, 150); });

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function num(v, digits) {
    return Number(v).toLocaleString(T.locale, { maximumFractionDigits: digits || 0 });
  }

  function popupHtml(a) {
    var name = lang === "en" ? a.name_en : a.name_el;
    var rank = 5 - ORDER.indexOf(a.level);   // 1 = very low … 5 = very high
    var steps = "";
    for (var i = 1; i <= 5; i++) steps += '<span class="' + (i <= rank ? "on" : "") + '"></span>';
    return '<div class="pop ' + a.level + '">' +
      "<h3>" + esc(name) + "</h3>" +
      '<span class="chip">' + esc(T.levels[a.level] + T.risk) + "</span>" +
      // The oldest forecasts were kept without their weather values
      (a.hour == null ? "" : "<dl>" +
      "<dt>" + T.hour + "</dt><dd>" + esc(a.hour) + "</dd>" +
      "<dt>" + T.temp + "</dt><dd>" + num(a.temp_c, 1) + " °C</dd>" +
      "<dt>" + T.wind + "</dt><dd>" + num(a.wind_kmh) + " km/h</dd>" +
      "<dt>" + T.dew + "</dt><dd>" + num(a.dew_c, 1) + " °C</dd>" +
      "</dl>") +
      '<div class="meter" role="img" aria-label="' + esc(T.level + ": " + T.levels[a.level]) + '">' + steps + "</div>" +
      "</div>";
  }

  function showError() {
    var m = document.getElementById("message");
    m.textContent = T.error;
    m.hidden = false;
  }

  function getJson(url) {
    return fetch(url, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  var fitted = false;
  var current;                       // the latest forecast (risk.json)
  var markers = L.layerGroup().addTo(map);
  var daySelect = document.getElementById("day");
  var days = document.getElementById("days");
  if (embed && days) {
    // The title panel is hidden there, so the menu floats on the map by itself
    days.classList.add("panel");
    document.body.appendChild(days);
  }

  getJson("risk.json").then(function (data) {
    current = data;
    draw(data);
    return getJson("history/index.json").then(function (index) {
      var past = (index.dates || []).filter(function (d) { return d < data.forecast_date; }).slice(0, 7);
      if (past.length && days) addDays([data.forecast_date].concat(past));
    }).catch(function () { /* no history: the map works without the menu */ });
  }).catch(showError);

  // Day menu: the current forecast and up to 7 past ones
  function addDays(dates) {
    var today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
    var fmt = new Intl.DateTimeFormat(T.locale, { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Athens" });
    dates.forEach(function (d) {
      var diff = Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
      var near = T.near[diff];
      daySelect.add(new Option(fmt.format(new Date(d + "T12:00:00Z")) + (near ? " · " + near : ""), d));
    });
    daySelect.addEventListener("change", function () { showDay(daySelect.value); });
    days.hidden = false;
    var wanted = params.get("date");
    if (dates.indexOf(wanted) > 0) { daySelect.value = wanted; showDay(wanted); }
    else fit();   // the menu made the title panel taller
  }

  function showDay(date) {
    var isPast = date !== current.forecast_date;
    (isPast ? getJson("history/" + date + ".json") : Promise.resolve(current)).then(function (data) {
      if (daySelect.value !== date) return;   // another day was picked meanwhile
      document.getElementById("message").hidden = true;
      days.classList.toggle("past", isPast);
      draw(data);
      // The landing page shows the same day in the card next to the map
      if (embed && window.parent !== window) {
        window.parent.postMessage({ type: "firadar-day", data: data, past: isPast }, location.origin);
      }
    }).catch(function () { if (daySelect.value === date) showError(); });
  }

  function draw(data) {
    var areas = (data.areas || []).filter(function (a) { return COLOR[a.level]; });
    if (!areas.length) return showError();

    map.closePopup();
    markers.clearLayers();
    // Lowest risk first, so higher-risk markers sit on top
    areas.sort(function (a, b) { return ORDER.indexOf(b.level) - ORDER.indexOf(a.level); });
    areas.forEach(function (a) {
      var name = lang === "en" ? a.name_en : a.name_el;
      var r = RADIUS[a.level];
      var marker = L.circleMarker([a.lat, a.lon], {
        radius: r,
        color: "#fff",
        weight: 2,
        fillColor: COLOR[a.level],
        fillOpacity: 0.95,
        className: "fr-marker"
      }).addTo(markers);
      marker.bindTooltip(esc(name) + '<span class="lvl">' + esc(T.levels[a.level] + T.risk) + "</span>",
        { className: "fr-tip", direction: "top", offset: [0, -r], opacity: 1 });
      marker.bindPopup(popupHtml(a), {
        closeButton: true,
        autoPanPaddingTopLeft: [20, 170],   // keep clear of the title card
        autoPanPaddingBottomRight: [20, 20]
      });
      marker.on("mouseover", function () { marker.setRadius(r + 2.5); });
      marker.on("mouseout", function () { marker.setRadius(r); });
      marker.on("popupopen", function () { marker.closeTooltip(); });
    });

    // Title: forecast date and update time (Greek time)
    var day = new Date(data.forecast_date + "T12:00:00Z");
    document.getElementById("forecast-date").textContent = T.forecastFor + " " +
      new Intl.DateTimeFormat(T.locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Athens" }).format(day);
    var updated = new Date(data.generated_at);
    document.getElementById("updated").textContent = T.updated + ": " +
      new Intl.DateTimeFormat(T.locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Athens" }).format(updated) +
      " · " + areas.length + " " + T.areas;
    // Outside the fire season (1 May – 31 October) the model overstates risk
    var month = parseInt(data.forecast_date.slice(5, 7), 10);
    var off = document.getElementById("offseason");
    off.textContent = T.offseason;
    off.hidden = month >= 5 && month <= 10;
    document.getElementById("title").hidden = false;

    // Legend with counts
    var counts = {};
    areas.forEach(function (a) { counts[a.level] = (counts[a.level] || 0) + 1; });
    var list = document.getElementById("legend-list");
    list.textContent = "";
    ORDER.forEach(function (k) {
      var li = document.createElement("li");
      li.className = k + (counts[k] ? "" : " zero");
      li.innerHTML = '<span class="dot"></span><span>' + esc(T.levels[k]) + '</span><span class="n">' + (counts[k] || 0) + "</span>";
      list.appendChild(li);
    });
    document.getElementById("legend").hidden = false;
    if (data === current && !fitted) { fitted = true; fit(); }   // keep the visitor's view when the day changes
  }
})();

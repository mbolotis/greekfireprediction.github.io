/* FiRadar map: draws risk.json (written by exec_map.py) with Leaflet.
   map.html?lang=en for English, &embed=1 inside the landing page. */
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
      "<dl>" +
      "<dt>" + T.hour + "</dt><dd>" + esc(a.hour) + "</dd>" +
      "<dt>" + T.temp + "</dt><dd>" + num(a.temp_c, 1) + " °C</dd>" +
      "<dt>" + T.wind + "</dt><dd>" + num(a.wind_kmh) + " km/h</dd>" +
      "<dt>" + T.dew + "</dt><dd>" + num(a.dew_c, 1) + " °C</dd>" +
      "</dl>" +
      '<div class="meter" role="img" aria-label="' + esc(T.level + ": " + T.levels[a.level]) + '">' + steps + "</div>" +
      "</div>";
  }

  function showError() {
    var m = document.getElementById("message");
    m.textContent = T.error;
    m.hidden = false;
  }

  fetch("risk.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(draw)
    .catch(showError);

  function draw(data) {
    var areas = (data.areas || []).filter(function (a) { return COLOR[a.level]; });
    if (!areas.length) return showError();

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
      }).addTo(map);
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
    if (month < 5 || month > 10) {
      var off = document.getElementById("offseason");
      off.textContent = T.offseason;
      off.hidden = false;
    }
    document.getElementById("title").hidden = false;

    // Legend with counts
    var counts = {};
    areas.forEach(function (a) { counts[a.level] = (counts[a.level] || 0) + 1; });
    var list = document.getElementById("legend-list");
    ORDER.forEach(function (k) {
      var li = document.createElement("li");
      li.className = k + (counts[k] ? "" : " zero");
      li.innerHTML = '<span class="dot"></span><span>' + esc(T.levels[k]) + '</span><span class="n">' + (counts[k] || 0) + "</span>";
      list.appendChild(li);
    });
    document.getElementById("legend").hidden = false;
    fit();
  }
})();

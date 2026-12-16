/* FiRadar map: colours the areas of assets/data/areas.json by the risk levels
   in risk.json (written by exec_map.py), with Leaflet and no basemap.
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
      noData: "Χωρίς δεδομένα",
      credit: "Όρια περιοχών κατά προσέγγιση · ",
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
      noData: "No data",
      credit: "Approximate area borders · ",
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
  map.attributionControl.addAttribution(T.credit +
    '<a href="https://www.geoboundaries.org/" target="_blank" rel="noopener">geoBoundaries</a>');

  // Fit Greece in the space the floating panels leave free, then let the
  // visitor zoom one step in and one step out from there
  var home;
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
    home = { center: map.getCenter(), zoom: start };
    map.setMinZoom(start - 1);
    map.setMaxZoom(start + 1);
  }
  fit();
  if (embed && L.Browser.mobile) {
    // Dragging is off there so that the page can scroll. Allow it once zoomed
    // in, and undo the shift that a popup near the edge causes.
    map.on("zoomend", function () {
      if (map.getZoom() > home.zoom) map.dragging.enable(); else map.dragging.disable();
    });
    var open = 0;
    map.on("popupopen", function () { open++; });
    map.on("popupclose", function () {
      open--;
      setTimeout(function () { if (!open && map.getZoom() === home.zoom) map.panTo(home.center); }, 50);
    });
  }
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
  var areaLayer;                     // one shape per area, coloured by draw()
  var labels = [];                   // area names on the map
  var daySelect = document.getElementById("day");
  var days = document.getElementById("days");
  if (embed && days) {
    // The title panel is hidden there, so the menu floats on the map by itself
    days.classList.add("panel");
    document.body.appendChild(days);
  }

  Promise.all([getJson("risk.json"), getJson("assets/data/areas.json")]).then(function (files) {
    var data = files[0];
    current = data;
    addAreas(files[1]);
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

  var BORDER = { color: "#fff", weight: 1.2 };

  function addAreas(geo) {
    // A soft rim along the coast, under the areas
    map.createPane("coast").style.zIndex = 350;
    L.geoJSON(geo, {
      pane: "coast", interactive: false,
      style: { color: "#c9d6dd", weight: 7, opacity: 1, fill: false, lineJoin: "round" }
    }).addTo(map);

    map.createPane("islets").style.zIndex = 420;
    map.createPane("names").style.zIndex = 450;
    areaLayer = L.geoJSON(geo, {
      style: { color: BORDER.color, weight: BORDER.weight, fillOpacity: 1, lineJoin: "round", className: "fr-area" },
      onEachFeature: function (feature, shape) {
        shape.bindTooltip("", { className: "fr-tip", sticky: true, direction: "top", offset: [0, -8], opacity: 1 });
        shape.on("mouseover", function () { highlight(shape, true); });
        shape.on("mouseout", function () { highlight(shape, false); });
        shape.on("popupopen", function () { shape.closeTooltip(); shape.picked = true; highlight(shape, true); });
        shape.on("popupclose", function () { shape.picked = false; highlight(shape, false); });

        // Small islands again on top, outlined in their own colour: the white
        // border would cover most of them
        var small = feature.geometry.coordinates.filter(function (c) {
          var b = L.latLngBounds(L.GeoJSON.coordsToLatLngs(c[0]));
          return (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth()) < 0.06;
        });
        shape.islets = L.geoJSON({ type: "MultiPolygon", coordinates: small }, {
          pane: "islets", interactive: false, style: { weight: 1.2, fillOpacity: 1, lineJoin: "round" }
        }).addTo(map);

        var at = feature.properties.label;
        var name = L.marker([at[1], at[0]], {
          pane: "names", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "fr-name", html: "<span></span>", iconSize: [0, 0] })
        }).addTo(map);
        shape.nameText = name.getElement().firstChild;
        labels.push(shape);
      }
    }).addTo(map);

    // Keyboard: Tab moves through the areas, Enter or Space opens one
    areaLayer.eachLayer(function (shape) {
      var node = shape.getElement();
      var at = shape.feature.properties.label;
      node.setAttribute("tabindex", "0");
      node.setAttribute("role", "button");
      node.addEventListener("focus", function () { if (node.matches(":focus-visible")) highlight(shape, true); });
      node.addEventListener("blur", function () { highlight(shape, false); });
      node.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        shape.openPopup([at[1], at[0]]);
      });
    });
    map.on("zoomend", placeLabels);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeLabels);
  }

  function highlight(shape, on) {
    on = on || shape.picked;
    shape.setStyle(on ? { color: "#1f1a16", weight: 2.2 } : BORDER);
    shape.islets.setStyle({ color: on ? "#1f1a16" : shape.options.fillColor });
    // Not while it has the focus: moving the node in the page would drop it
    if (on && document.activeElement !== shape.getElement()) shape.bringToFront();
  }

  function paint(shape, a) {
    var name = a ? (lang === "en" ? a.name_en : a.name_el) : "";
    var level = a ? T.levels[a.level] + T.risk : T.noData;
    shape.area = a;
    var fill = a ? COLOR[a.level] : "#d9d4cc";
    shape.setStyle({ fillColor: fill });
    shape.islets.setStyle({ color: fill, fillColor: fill });
    shape.setTooltipContent(esc(name) + '<span class="lvl">' + esc(level) + "</span>");
    shape.getElement().setAttribute("aria-label", (name ? name + ": " : "") + level);
    shape.nameText.textContent = name;
    shape.unbindPopup();
    if (a) {
      shape.bindPopup(popupHtml(a), {
        closeButton: true,
        autoPanPaddingTopLeft: embed ? [20, 64] : [20, 170],   // keep clear of the panels
        autoPanPaddingBottomRight: [20, 20]
      });
    }
  }

  // Show the names that fit without touching: highest risk first, then largest
  function placeLabels() {
    var taken = [];
    labels.filter(function (s) { return s.area; }).sort(function (x, y) {
      return ORDER.indexOf(x.area.level) - ORDER.indexOf(y.area.level) ||
        y.feature.properties.km2 - x.feature.properties.km2;
    }).forEach(function (s) {
      var b = s.nameText.getBoundingClientRect();
      var free = taken.every(function (t) {
        return b.right + 4 < t.left || b.left - 4 > t.right || b.bottom + 1 < t.top || b.top - 1 > t.bottom;
      });
      s.nameText.style.visibility = free ? "" : "hidden";
      if (free) taken.push(b);
    });
  }

  function draw(data) {
    var areas = (data.areas || []).filter(function (a) { return COLOR[a.level]; });
    if (!areas.length) return showError();

    map.closePopup();
    var byId = {};
    areas.forEach(function (a) { byId[a.id] = a; });
    areaLayer.eachLayer(function (shape) { paint(shape, byId[shape.feature.properties.id]); });
    placeLabels();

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

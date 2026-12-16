/* FiRadar map: colours the areas of assets/data/areas.json by the risk levels
   in risk.json (written by exec_map.py), over a terrain image, with Leaflet.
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
      credit: "Όρια περιοχών κατά προσέγγιση: ",
      terrain: "Ανάγλυφο: ",
      seas: ["Ιόνιο Πέλαγος", "Αιγαίο Πέλαγος", "Κρητικό Πέλαγος"],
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
      credit: "Approximate area borders: ",
      terrain: "Terrain: ",
      seas: ["Ionian Sea", "Aegean Sea", "Sea of Crete"],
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
    maxBounds: GREECE.pad(1.3),   // popups near the edge need this room to clear the panels
    attributionControl: true
  });
  L.control.zoom({ position: "topright" }).addTo(map);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(T.credit +
    '<a href="https://www.geoboundaries.org/" target="_blank" rel="noopener">geoBoundaries</a>');
  map.attributionControl.addAttribution(T.terrain +
    '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a>');

  // Terrain and sea depth (utilities/build_relief.py prints these bounds)
  map.createPane("relief").style.zIndex = 200;
  L.imageOverlay("assets/img/relief.webp", [[33.13755, 16.875], [43.06889, 30.9375]],
    { pane: "relief", interactive: false, alt: "" }).addTo(map);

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

  // The landing page asks for an area picked in its "highest risk" list
  window.addEventListener("message", function (e) {
    if (!embed || e.source !== window.parent || e.origin !== location.origin) return;
    if (!e.data || e.data.type !== "firadar-area" || !areaLayer) return;
    areaLayer.eachLayer(function (shape) {
      var at = shape.feature.properties.label;
      if (shape.feature.properties.id === e.data.id) shape.openPopup([at[1], at[0]]);
    });
  });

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

  var BORDER = { color: "#fff", weight: 1.1, opacity: .9 };

  function seaName(text, at) {
    L.marker(at, {
      pane: "names", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "fr-sea", html: "<span>" + esc(text).replace(" ", "<br>") + "</span>", iconSize: [0, 0] })
    }).addTo(map);
  }

  function addAreas(geo) {
    // The colours are multiplied with the terrain below, so it shows through;
    // the borders are drawn on top, in a pane of their own
    map.getPane("overlayPane").classList.add("fr-tint");
    map.createPane("borders").style.zIndex = 430;
    map.createPane("names").style.zIndex = 450;
    [[37.35, 19.75], [38.3, 25.1], [35.95, 25.0]].forEach(function (at, i) { seaName(T.seas[i], at); });

    areaLayer = L.geoJSON(geo, {
      style: { weight: 1.2, fillOpacity: 1, lineJoin: "round", className: "fr-area" },
      onEachFeature: function (feature, shape) {
        shape.bindTooltip("", { className: "fr-tip", sticky: true, direction: "top", offset: [0, -8], opacity: 1 });
        shape.on("mouseover", function () { highlight(shape, true); });
        shape.on("mouseout", function () { highlight(shape, false); });
        shape.on("popupopen", function () { shape.closeTooltip(); shape.picked = true; highlight(shape, true); });
        shape.on("popupclose", function () { shape.picked = false; highlight(shape, false); });

        // No white border on small islands: it would cover most of them
        var small = [], large = [];
        feature.geometry.coordinates.forEach(function (c) {
          var b = L.latLngBounds(L.GeoJSON.coordsToLatLngs(c[0]));
          ((b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth()) < 0.06 ? small : large).push(c);
        });
        var line = function (polygons, style) {
          return L.geoJSON({ type: "MultiPolygon", coordinates: polygons },
            { pane: "borders", interactive: false, style: L.extend({ fill: false, lineJoin: "round" }, style) }).addTo(map);
        };
        shape.border = line(large, BORDER);
        shape.islets = line(small, { color: "#1f1a16", weight: 1.4, opacity: 0 });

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
    shape.border.setStyle(on ? { color: "#1f1a16", weight: 2.4, opacity: 1 } : BORDER);
    shape.islets.setStyle({ opacity: on ? 1 : 0 });
    if (on) shape.border.bringToFront();
  }

  function paint(shape, a) {
    var name = a ? (lang === "en" ? a.name_en : a.name_el) : "";
    var level = a ? T.levels[a.level] + T.risk : T.noData;
    shape.area = a;
    var fill = a ? COLOR[a.level] : "#d9d4cc";
    shape.setStyle({ fillColor: fill, color: fill });
    shape.setTooltipContent(esc(name) + '<span class="lvl">' + esc(level) + "</span>");
    shape.getElement().setAttribute("aria-label", (name ? name + ": " : "") + level);
    shape.nameText.textContent = name.replace(/^(\S+) (?=\S)/, "$1\n");   // long titles take two lines
    shape.unbindPopup();
    if (a) {
      shape.bindPopup(popupHtml(a), {
        closeButton: true,
        autoPanPaddingBottomRight: [20, 20]
      });
      // Read when the popup opens, because the panel changes height
      Object.defineProperty(shape.getPopup().options, "autoPanPaddingTopLeft",
        { get: function () { return [20, panelHeight()]; } });
    }
  }

  // Room that popups leave at the top for the floating panels
  function panelHeight() {
    if (embed) return 64;
    return window.innerWidth <= 560 ? document.getElementById("title").offsetHeight + 24 : 170;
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
    document.querySelectorAll(".fr-sea span").forEach(function (n) {
      var b = n.getBoundingClientRect();
      var free = taken.every(function (t) {
        return b.right + 2 < t.left || b.left - 2 > t.right || b.bottom < t.top || b.top > t.bottom;
      });
      n.style.visibility = free ? "" : "hidden";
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

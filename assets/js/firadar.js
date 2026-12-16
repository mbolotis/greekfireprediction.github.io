/* FiRadar landing page: summarise tomorrow's risk from risk.json
   (written by exec_map.py; map.html draws the same file). */
(function () {
  "use strict";

  var lang = document.documentElement.lang === "el" ? "el" : "en";
  var locale = lang === "el" ? "el-GR" : "en-GB";

  var ORDER = ["very-high", "high", "medium", "low", "very-low"];
  var LABELS = {
    el: { "very-high": "Πολύ υψηλός", "high": "Υψηλός", "medium": "Μέτριος", "low": "Χαμηλός", "very-low": "Πολύ χαμηλός" },
    en: { "very-high": "Very high", "high": "High", "medium": "Medium", "low": "Low", "very-low": "Very low" }
  }[lang];
  var TEXT = {
    el: { past: "Παλαιότερη πρόβλεψη", show: "Δείτε την στον χάρτη", updated: "Τελευταία ενημέρωση:", highest: "Υψηλότερο επίπεδο αύριο", highestShort: "Αύριο",
      offseason: "Εκτός αντιπυρικής περιόδου (1 Μαΐου – 31 Οκτωβρίου) ο κίνδυνος ίσως να υπερεκτιμάται." },
    en: { past: "Past forecast", show: "Show on the map", updated: "Last updated:", highest: "Tomorrow's highest level", highestShort: "Tomorrow",
      offseason: "Outside the fire season (1 May – 31 October), the risk may be overestimated." }
  }[lang];

  // Level with the word "risk", e.g. "Μέτριος κίνδυνος" / "Medium risk"
  function riskLabel(level) { return LABELS[level] + (lang === "el" ? " κίνδυνος" : " risk"); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Current year in the footer
  var year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();

  // Header border once the page scrolls
  var header = document.querySelector(".site-header");
  if (header) {
    var onScroll = function () { header.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  var summary = document.getElementById("risk-summary");
  if (!summary || !window.fetch) return;

  fetch("risk.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(render)
    .catch(function () { /* keep the static legend (e.g. when opened as a file) */ });

  // The visitor picked another day in the map's menu: show it here too
  var frame = document.querySelector(".map-card iframe");
  var open = document.querySelector(".map-open");
  var openHref = open && open.getAttribute("href");
  window.addEventListener("message", function (e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return;
    if (!e.data || e.data.type !== "firadar-day") return;
    render(e.data.data, e.data.past);
    if (open) {
      open.href = openHref + (e.data.past ? (openHref.indexOf("?") < 0 ? "?" : "&") + "date=" + e.data.data.forecast_date : "");
    }
  });

  // Open an area of the list on the map
  function showArea(id) {
    if (!frame) return;
    var box = frame.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) frame.parentElement.scrollIntoView({ block: "nearest" });
    frame.contentWindow.postMessage({ type: "firadar-area", id: id }, location.origin);
  }

  function render(data, past) {
    var areas = (data.areas || []).filter(function (a) { return LABELS[a.level]; });
    if (!areas.length) return;

    // Counts per level
    var counts = {};
    ORDER.forEach(function (k) { counts[k] = 0; });
    areas.forEach(function (a) { counts[a.level]++; });
    ORDER.forEach(function (k) {
      var n = summary.querySelector('[data-count="' + k + '"]');
      if (n) n.textContent = counts[k];
    });

    var dist = summary.querySelector(".dist");
    if (dist) {
      dist.textContent = "";
      ORDER.slice().reverse().forEach(function (k) {
        if (!counts[k]) return;
        var s = el("span");
        s.style.flexGrow = counts[k];
        s.style.background = "var(--r-" + k + ")";
        s.title = LABELS[k] + ": " + counts[k];
        dist.appendChild(s);
      });
      dist.hidden = false;
    }

    // Live number of areas wherever the page mentions it
    document.querySelectorAll("[data-total]").forEach(function (n) { n.textContent = areas.length; });

    // Highest-risk areas: highest level first; within a level, keep the
    // order of risk.json (already highest risk first)
    areas.sort(function (a, b) { return ORDER.indexOf(a.level) - ORDER.indexOf(b.level); });

    // Mark tomorrow's highest level on the risk scale (centre of its segment)
    var pin = document.getElementById("scale-pin");
    if (pin && pin.hidden && !past) {
      var top = areas[0];
      // Phones get a shorter lead-in so the label fits on one line
      pin.textContent = "";
      [["pin-long", TEXT.highest], ["pin-short", TEXT.highestShort]].forEach(function (t) {
        var lead = document.createElement("span");
        lead.className = t[0];
        lead.textContent = t[1];
        pin.appendChild(lead);
      });
      pin.appendChild(document.createTextNode(": " + riskLabel(top.level) + " · " + (lang === "el" ? top.name_el : top.name_en)));
      pin.hidden = false;
      // Centre the label on its level, but keep it inside the scale on any
      // screen; only the arrow follows the exact position
      var placePin = function () {
        var width = pin.parentElement.clientWidth;
        var centre = width * (90 - ORDER.indexOf(top.level) * 20) / 100;
        var left = Math.max(0, Math.min(centre - pin.offsetWidth / 2, width - pin.offsetWidth));
        pin.style.left = left + "px";
        pin.style.setProperty("--arrow", (centre - left) + "px");
      };
      placePin();
      if (window.ResizeObserver) new ResizeObserver(placePin).observe(pin.parentElement);
      else window.addEventListener("resize", placePin);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(placePin);
    }

    var list = summary.querySelector(".top ol");
    if (list) {
      list.textContent = "";
      areas.slice(0, 5).forEach(function (a) {
        var li = el("li");
        var name = el("button", "area", lang === "el" ? a.name_el : a.name_en);
        name.type = "button";
        name.title = TEXT.show;
        name.addEventListener("click", function () { showArea(a.id); });
        li.appendChild(name);
        li.appendChild(el("span", "chip " + a.level, riskLabel(a.level)));
        list.appendChild(li);
      });
      summary.querySelector(".top").hidden = false;
    }

    // Outside the fire season (1 May – 31 October) the model, which has no
    // notion of season, tends to overstate risk: say so.
    var off = summary.querySelector(".offseason");
    if (off && data.forecast_date) {
      var month = parseInt(data.forecast_date.slice(5, 7), 10);
      off.querySelector("span").textContent = TEXT.offseason;
      off.hidden = month >= 5 && month <= 10;
    }

    // Hero title: the forecast date, e.g. "για τις 15 Δεκεμβρίου 2026"
    var heroDate = document.querySelector("[data-hero-date]");
    if (heroDate && data.forecast_date) {
      var full = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Athens" })
        .format(new Date(data.forecast_date + "T12:00:00Z"));
      // Keep the date on one line (no break between day, month and year)
      heroDate.textContent = (lang === "el" ? "για τις " : "for ") + full.replace(/ /g, "\u00a0");
    }

    // Last update at the bottom of the card, in Greek time
    var stamp = summary.querySelector(".stamp");
    if (stamp && data.generated_at) {
      var at = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Athens" })
        .format(new Date(data.generated_at));
      stamp.querySelector("span").textContent = (past ? TEXT.past + " · " : "") + TEXT.updated + " " + at;
      stamp.classList.toggle("past", !!past);
      stamp.hidden = false;
    }
  }
})();

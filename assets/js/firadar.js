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
    el: { forecast: "Πρόγνωση για", updated: "ενημέρωση" },
    en: { forecast: "Forecast for", updated: "updated" }
  }[lang];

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

  function render(data) {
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

    // Highest-risk areas by model score
    areas.sort(function (a, b) { return b.score - a.score; });
    var list = summary.querySelector(".top ol");
    if (list) {
      list.textContent = "";
      areas.slice(0, 6).forEach(function (a) {
        var li = el("li");
        li.appendChild(el("span", "", lang === "el" ? a.name_el : a.name_en));
        li.appendChild(el("span", "chip " + a.level, LABELS[a.level]));
        list.appendChild(li);
      });
      summary.querySelector(".top").hidden = false;
    }

    // Forecast date and update time, in Greek time
    var updated = summary.querySelector(".updated");
    if (updated && data.forecast_date && data.generated_at) {
      var day = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Athens" })
        .format(new Date(data.forecast_date + "T12:00:00Z"));
      var at = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Athens" })
        .format(new Date(data.generated_at));
      updated.textContent = TEXT.forecast + " " + day + " · " + TEXT.updated + " " + at;
      updated.hidden = false;
    }
  }
})();

/* FiRadar: cookie consent for Google Analytics.
   Analytics is not loaded at all until the visitor accepts. The choice is
   kept in localStorage; [data-cookie-settings] links reopen the bar. */
(function () {
  "use strict";

  var GA_ID = "G-5FWRG1N3TB";
  var KEY = "firadar-consent";          // "granted" | "denied"
  var lang = document.documentElement.lang === "el" ? "el" : "en";

  var TEXT = {
    el: {
      label: "Συγκατάθεση για cookies",
      text: "Με τη συγκατάθεσή σας χρησιμοποιούμε το Google Analytics (Google) για ανώνυμα στατιστικά επισκεψιμότητας, το οποίο αποθηκεύει cookies στη συσκευή σας. Μπορείτε να αλλάξετε την επιλογή σας οποτεδήποτε από τον σύνδεσμο «Ρυθμίσεις cookies» στο κάτω μέρος της σελίδας.",
      accept: "Αποδοχή",
      reject: "Απόρριψη"
    },
    en: {
      label: "Cookie consent",
      text: "With your consent we use Google Analytics (Google) for anonymous visit statistics, which stores cookies on your device. You can change your choice at any time from the “Cookie settings” link at the bottom of the page.",
      accept: "Accept",
      reject: "Reject"
    }
  }[lang];

  function getChoice() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function setChoice(v) {
    try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: ask again next visit */ }
  }

  var loaded = false;
  function loadAnalytics() {
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID);
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(s);
  }

  // Remove Google Analytics cookies (_ga, _ga_XXXX) after a withdrawal
  function clearAnalyticsCookies() {
    var host = location.hostname;
    var domains = ["", host, "." + host, "." + host.replace(/^www\./, "")];
    document.cookie.split(";").forEach(function (c) {
      var name = c.split("=")[0].trim();
      if (!/^_ga/.test(name)) return;
      domains.forEach(function (d) {
        document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }

  var bar;
  function showBar() {
    if (bar) { bar.hidden = false; bar.querySelector("button").focus(); return; }
    bar = document.createElement("div");
    bar.className = "consent";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", TEXT.label);
    bar.innerHTML =
      '<div class="consent-inner">' +
        '<p></p>' +
        '<div class="consent-actions">' +
          '<button type="button" class="btn btn-ghost" data-choice="denied"></button>' +
          '<button type="button" class="btn btn-ghost" data-choice="granted"></button>' +
        "</div>" +
      "</div>";
    bar.querySelector("p").textContent = TEXT.text;
    bar.querySelector('[data-choice="denied"]').textContent = TEXT.reject;
    bar.querySelector('[data-choice="granted"]').textContent = TEXT.accept;
    bar.addEventListener("click", function (e) {
      var choice = e.target.getAttribute && e.target.getAttribute("data-choice");
      if (!choice) return;
      var before = getChoice();
      setChoice(choice);
      bar.hidden = true;
      if (choice === "granted") {
        loadAnalytics();
      } else if (before === "granted" || loaded) {
        // Withdrawn: stop the tag from writing again, delete its cookies and
        // reload so it no longer runs
        window["ga-disable-" + GA_ID] = true;
        clearAnalyticsCookies();
        location.reload();
      }
    });
    document.body.appendChild(bar);
  }

  // "Cookie settings" links in the footer
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-cookie-settings]");
    if (!link) return;
    e.preventDefault();
    showBar();
  });

  var choice = getChoice();
  if (choice === "granted") loadAnalytics();
  else if (choice === "denied") clearAnalyticsCookies();   // leftovers from an earlier "accept"
  else showBar();
})();

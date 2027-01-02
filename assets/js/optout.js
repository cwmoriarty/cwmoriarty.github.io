(function () {
  "use strict";

  var STORAGE_KEY = "optout_guide_v2";
  var THEME_KEY = "optout_theme_v1";
  var STALE_MS = 365 * 86400000;

  var boxes = Array.prototype.slice.call(document.querySelectorAll("input.chk[data-item-id]"));
  var checklists = Array.prototype.slice.call(document.querySelectorAll(".checklist"));
  var brokerGroups = Array.prototype.slice.call(document.querySelectorAll(".broker-group"));
  var highImpactBtn = document.querySelector("[data-toggle-high-impact]");
  var hideDoneBtn = document.querySelector("[data-toggle-hide-done]");
  var exportBtn = document.querySelector("[data-export-btn]");
  var importBtn = document.querySelector("[data-import-btn]");
  var importFile = document.getElementById("import-file");
  var reminderBtn = document.querySelector("[data-reminder-btn]");
  var printBtn = document.querySelector("[data-print-btn]");
  var resetBtn = document.querySelector("[data-open-reset]");
  var resetDialog = document.getElementById("reset-dialog");
  var liveStatus = document.getElementById("live-status");
  var toastEl = document.getElementById("toast");

  var mobileBar = document.querySelector(".mobile-bar");
  var mobileToggle = document.getElementById("mobile-nav-toggle");
  var sidebar = document.getElementById("site-sidebar");

  var state = {};
  var hideCompleted = false;
  var highImpactOnly = false;
  var announceTimer = null;
  var toastTimer = null;

  var canStore = (function () {
    try {
      var k = "__optout_probe__";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  })();

  function todayIso() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  function isStaleDate(val) {
    if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
    var t = new Date(val + "T00:00:00").getTime();
    return Number.isFinite(t) && Date.now() - t > STALE_MS;
  }

  function announce(msg) {
    if (!liveStatus) return;
    if (announceTimer) clearTimeout(announceTimer);
    announceTimer = setTimeout(function () {
      liveStatus.textContent = "";
      requestAnimationFrame(function () {
        liveStatus.textContent = msg;
      });
    }, 140);
  }

  function showToast(msg, isError) {
    if (!toastEl) {
      announce(msg);
      return;
    }
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.toggle("is-error", Boolean(isError));
    toastEl.hidden = false;
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2800);
  }

  function loadState() {
    if (!canStore) return {};
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object" && parsed.done && typeof parsed.done === "object") {
        return parsed.done;
      }
    } catch (e) {}
    return {};
  }

  function saveState(nextState) {
    if (!canStore) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 2, updatedAt: new Date().toISOString(), done: nextState })
      );
    } catch (e) {}
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function syncUI() {
    var total = 0;
    var doneTotal = 0;
    var phaseTotals = {};
    var phaseDone = {};

    boxes.forEach(function (box) {
      var id = box.dataset.itemId;
      var phase = box.dataset.phase;
      var isHigh = box.dataset.highImpact === "true";
      var val = state[id];
      var isDone = Boolean(val);
      var stale = isDone && isStaleDate(val);

      box.checked = isDone;
      var row = box.closest(".check-row");
      if (row) {
        row.classList.toggle("is-done", isDone);
        row.hidden = (hideCompleted && isDone) || (highImpactOnly && !isHigh);

        var openTag = row.querySelector(".opened-tag");
        if (openTag && isDone) openTag.remove();

        var titleHost = row.querySelector(".row-title-line, .broker-name-col");
        var recheckTag = row.querySelector(".recheck-tag");
        if (stale && titleHost) {
          if (!recheckTag) {
            recheckTag = document.createElement("span");
            recheckTag.className = "recheck-tag";
            recheckTag.textContent = "Re-check";
            titleHost.appendChild(recheckTag);
          }
          recheckTag.title = "Checked " + val;
        } else if (recheckTag) {
          recheckTag.remove();
        }
      }

      if (!highImpactOnly || isHigh) {
        total += 1;
        phaseTotals[phase] = (phaseTotals[phase] || 0) + 1;
        if (isDone) {
          doneTotal += 1;
          phaseDone[phase] = (phaseDone[phase] || 0) + 1;
        }
      }
    });

    checklists.forEach(function (list) {
      list.hidden = !list.querySelector(".check-row:not([hidden])");
    });
    brokerGroups.forEach(function (group) {
      var list = group.querySelector(".checklist");
      group.hidden = Boolean(list && list.hidden);
    });
    document.body.classList.toggle("high-impact-only", highImpactOnly);
    document.body.classList.toggle("hide-completed", hideCompleted);

    var pctRaw = total > 0 ? (doneTotal / total) * 100 : 0;
    var pct = Math.round(pctRaw);
    var pctText =
      doneTotal === 0 ? "0%" :
      doneTotal === total ? "100%" :
      pctRaw < 0.5 ? "<1%" :
      pct >= 100 ? "99%" : pct + "%";
    var ariaPct = doneTotal > 0 && pct === 0 ? 1 : (doneTotal < total && pct === 100 ? 99 : pct);
    var visualRatio = doneTotal > 0 ? Math.max(doneTotal / total, 0.015) : 0;

    document.querySelectorAll("[data-progress-label]").forEach(function (el) {
      el.textContent = highImpactOnly ? "High-impact progress" : "Checklist progress";
    });
    document.querySelectorAll("[data-progress-count]").forEach(function (el) {
      el.textContent = doneTotal + " / " + total;
    });
    document.querySelectorAll("[data-progress-pct]").forEach(function (el) {
      el.textContent = pctText;
    });
    document.querySelectorAll("[data-progress-bar]").forEach(function (el) {
      el.setAttribute("aria-valuenow", String(ariaPct));
    });
    document.querySelectorAll("[data-progress-fill]").forEach(function (el) {
      el.style.transform = "scaleX(" + visualRatio + ")";
    });

    Object.keys(phaseTotals).forEach(function (phase) {
      var d = phaseDone[phase] || 0;
      var t = phaseTotals[phase];
      var complete = t > 0 && d === t;
      document.querySelectorAll('[data-phase-count="' + phase + '"]').forEach(function (el) {
        el.textContent = d + "/" + t;
        el.classList.toggle("is-complete", complete);
      });
    });
  }

  // Checkbox toggling (stores ISO date for annual re-check awareness)
  boxes.forEach(function (box) {
    box.addEventListener("change", function () {
      var id = box.dataset.itemId;
      if (box.checked) {
        state[id] = todayIso();
      } else {
        delete state[id];
      }
      saveState(state);
      syncUI();
    });
  });

  // Mark external link opened in current session until checked
  document.querySelectorAll("[data-track-open]").forEach(function (link) {
    link.addEventListener("click", function () {
      var id = link.dataset.trackOpen;
      if (state[id]) return;
      var host = link.closest(".row-title-line, .broker-name-col");
      if (host && !host.querySelector(".opened-tag")) {
        var tag = document.createElement("span");
        tag.className = "opened-tag";
        tag.textContent = "Opened";
        host.appendChild(tag);
      }
    });
  });

  // Responsive mobile sidebar menu
  function closeMobileMenu(restoreFocus) {
    if (!sidebar || !mobileToggle || !sidebar.classList.contains("is-open")) return;
    sidebar.classList.remove("is-open");
    sidebar.style.top = "";
    mobileToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) mobileToggle.focus();
  }

  if (mobileToggle && sidebar) {
    mobileToggle.addEventListener("click", function () {
      var open = !sidebar.classList.contains("is-open");
      if (open && mobileBar) {
        sidebar.style.top = mobileBar.offsetHeight + "px";
      } else {
        sidebar.style.top = "";
      }
      sidebar.classList.toggle("is-open", open);
      mobileToggle.setAttribute("aria-expanded", String(open));
    });
    sidebar.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        closeMobileMenu(false);
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeMobileMenu(true);
    });
    var desktopMq = window.matchMedia("(min-width: 961px)");
    var onDesktop = function (e) {
      if (e.matches) closeMobileMenu(false);
    };
    if (desktopMq.addEventListener) desktopMq.addEventListener("change", onDesktop);
  }

  // Filters & utility actions
  if (highImpactBtn) {
    highImpactBtn.addEventListener("click", function () {
      highImpactOnly = !highImpactOnly;
      highImpactBtn.setAttribute("aria-pressed", String(highImpactOnly));
      syncUI();
      announce(highImpactOnly ? "Showing high-impact items only." : "Showing all items.");
    });
  }

  if (hideDoneBtn) {
    hideDoneBtn.addEventListener("click", function () {
      hideCompleted = !hideCompleted;
      hideDoneBtn.setAttribute("aria-pressed", String(hideCompleted));
      syncUI();
      announce(hideCompleted ? "Checked items hidden." : "Showing all items.");
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener("click", function () {
      closeMobileMenu(false);
      var completed = {};
      var count = 0;
      Object.keys(state).sort().forEach(function (k) {
        if (state[k]) {
          completed[k] = state[k];
          count += 1;
        }
      });
      var payload = JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), completed: completed }, null, 2);
      downloadFile("optout-guide-" + todayIso() + ".json", payload, "application/json");
      showToast("Exported " + count + " check" + (count === 1 ? "" : "s") + ".");
    });
  }

  if (importBtn && importFile) {
    importBtn.addEventListener("click", function () {
      closeMobileMenu(false);
      importFile.click();
    });
    importFile.addEventListener("change", function () {
      var file = importFile.files && importFile.files[0];
      importFile.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result || ""));
          var validIds = Object.create(null);
          boxes.forEach(function (b) { validIds[b.dataset.itemId] = true; });
          var next = {};
          var count = 0;
          if (parsed && Array.isArray(parsed.completed)) {
            parsed.completed.forEach(function (id) {
              if (typeof id === "string" && validIds[id]) { next[id] = true; count += 1; }
            });
          } else {
            var map = (parsed && parsed.completed && typeof parsed.completed === "object")
              ? parsed.completed
              : (parsed && parsed.done && typeof parsed.done === "object" ? parsed.done : null);
            if (!map) throw new Error("Invalid format");
            Object.keys(map).forEach(function (id) {
              var v = map[id];
              if (!validIds[id] || !v) return;
              next[id] = (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : true;
              count += 1;
            });
          }
          state = next;
          saveState(state);
          syncUI();
          showToast("Imported " + count + " check" + (count === 1 ? "" : "s") + ".");
        } catch (e) {
          showToast("Could not read backup JSON.", true);
        }
      };
      reader.readAsText(file);
    });
  }

  if (reminderBtn) {
    reminderBtn.addEventListener("click", function () {
      closeMobileMenu(false);
      var start = new Date();
      start.setFullYear(start.getFullYear() + 1);
      var end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      var fmt = function (d) {
        return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
      };
      var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
      var ics = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//cwmoriarty//optout-guide//EN",
        "BEGIN:VEVENT",
        "UID:optout-recheck-" + fmt(start) + "@cwmoriarty.com",
        "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + fmt(start),
        "DTEND;VALUE=DATE:" + fmt(end),
        "SUMMARY:Re-check data broker opt-outs",
        "DESCRIPTION:Review and renew data broker opt-outs: https://cwmoriarty.com/optout-guide",
        "URL:https://cwmoriarty.com/optout-guide",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Re-check data broker opt-outs",
        "TRIGGER:-PT0M",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
        ""
      ].join("\r\n");
      downloadFile("optout-recheck-reminder.ics", ics, "text/calendar;charset=utf-8");
      showToast("Downloaded annual reminder (.ics).");
    });
  }

  if (printBtn) {
    printBtn.addEventListener("click", function () {
      closeMobileMenu(false);
      window.print();
    });
  }

  // Light-dismiss fallback for browsers without native closedby (Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    var isOutside = function (e, dialog) {
      var r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach(function (dialog) {
      var pressedOutside = false;
      dialog.addEventListener("pointerdown", function (e) { pressedOutside = isOutside(e, dialog); });
      dialog.addEventListener("pointerup", function (e) { if (pressedOutside && isOutside(e, dialog)) dialog.close(); });
    });
  }

  if (resetBtn && resetDialog) {
    resetBtn.addEventListener("click", function () {
      closeMobileMenu(false);
      if (typeof resetDialog.showModal === "function") resetDialog.showModal();
    });
    resetDialog.addEventListener("close", function () {
      var choice = resetDialog.returnValue;
      resetDialog.returnValue = "";
      if (choice === "confirm") {
        state = {};
        if (canStore) {
          try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        }
        document.querySelectorAll(".opened-tag, .recheck-tag").forEach(function (el) { el.remove(); });
        syncUI();
        showToast("Checks reset.");
      }
    });
  }

  // Theme switcher synced through <meta name="color-scheme">
  var themeButtons = Array.prototype.slice.call(document.querySelectorAll(".theme-btn[data-theme-value]"));
  var metaColorScheme = document.querySelector('meta[name="color-scheme"]');

  function applyTheme(mode, shouldPersist) {
    var resolved = mode === "light" || mode === "dark" ? mode : "system";
    if (metaColorScheme) {
      metaColorScheme.content = resolved === "system" ? "light dark" : resolved;
    }
    if (shouldPersist && canStore) {
      try { localStorage.setItem(THEME_KEY, resolved); } catch (e) {}
    }
    themeButtons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeValue === resolved));
    });
  }

  themeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyTheme(btn.dataset.themeValue, true);
    });
  });

  var savedTheme = canStore ? (function () { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } })() : null;
  applyTheme(savedTheme === "light" || savedTheme === "dark" || savedTheme === "system" ? savedTheme : "dark", false);

  window.addEventListener("storage", function (e) {
    if (e.key === THEME_KEY) {
      var next = e.newValue === "light" || e.newValue === "dark" || e.newValue === "system" ? e.newValue : "dark";
      applyTheme(next, false);
    } else if (e.key === STORAGE_KEY) {
      state = loadState();
      syncUI();
    }
  });

  // Scrollspy: native CSS scroll-target-group + IntersectionObserver fallback
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".side-nav .nav-row[data-nav-target]"));
  if (navLinks.length > 0) {
    if (typeof CSS !== "undefined" && CSS.supports && CSS.supports("scroll-target-group: auto")) {
      var syncAriaCurrent = function () {
        var current = document.querySelector(".side-nav .nav-row:target-current");
        navLinks.forEach(function (link) {
          if (link === current) {
            link.setAttribute("aria-current", "location");
          } else {
            link.removeAttribute("aria-current");
          }
        });
      };
      syncAriaCurrent();
      document.addEventListener("scrollend", syncAriaCurrent);
      window.addEventListener("hashchange", syncAriaCurrent);
    } else if ("IntersectionObserver" in window) {
      var sections = navLinks.map(function (l) { return document.getElementById(l.dataset.navTarget); }).filter(Boolean);
      var setActive = function (id) {
        navLinks.forEach(function (link) {
          var match = link.dataset.navTarget === id;
          link.classList.toggle("is-active", match);
          if (match) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        });
      };
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      }, { rootMargin: "-15% 0px -75% 0px", threshold: 0 });
      sections.forEach(function (sec) { observer.observe(sec); });
      if (sections[0]) setActive(sections[0].id);
    }
  }

  state = loadState();
  syncUI();
})();

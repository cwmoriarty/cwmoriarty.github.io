(function () {
  "use strict";

  var STORAGE_KEY = "optout_guide_v2";
  var LEGACY_PREFIX = "optout_guide_v1:";
  var THEME_KEY = "optout_theme_v1";

  var boxes = Array.prototype.slice.call(document.querySelectorAll("input.chk[data-item-id]"));
  var fundamentalCards = Array.prototype.slice.call(document.querySelectorAll(".fundamental-card[data-fundamental-id]"));
  var serviceToggleBtns = Array.prototype.slice.call(document.querySelectorAll(".card-toggle-hit[data-toggle-card]"));
  var brokerRows = Array.prototype.slice.call(document.querySelectorAll(".broker-row"));
  var brokerSearch = document.getElementById("broker-search");
  var brokerVisibleCount = document.getElementById("broker-visible-count");
  var brokerEmpty = document.getElementById("broker-empty");
  var brokerEmptyText = document.getElementById("broker-empty-text");
  var clearBrokerBtn = document.getElementById("clear-broker-filters");
  var hideDoneBtns = Array.prototype.slice.call(document.querySelectorAll("[data-toggle-hide-done]"));
  var printBtns = Array.prototype.slice.call(document.querySelectorAll("[data-print-btn]"));
  var liveStatus = document.getElementById("live-status");

  var resetDialog = document.getElementById("reset-dialog");
  var backupDialog = document.getElementById("backup-dialog");
  var backupTextarea = document.getElementById("backup-json");
  var backupStatus = document.getElementById("backup-status");
  var copyBackupBtn = document.getElementById("copy-backup");
  var downloadBackupBtn = document.getElementById("download-backup");
  var restoreBackupBtn = document.getElementById("restore-backup");

  var mobileToggle = document.getElementById("mobile-nav-toggle");
  var mobileDrawer = document.getElementById("mobile-nav-drawer");

  var state = {};
  var dimmedFundamentals = {};
  var hideCompleted = false;
  var announceTimer = null;

  function storageAvailable() {
    try {
      var k = "__optout_probe__";
      localStorage.setItem(k, "1");
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  var canStore = storageAvailable();

  function announce(msg) {
    if (!liveStatus) return;
    if (announceTimer) clearTimeout(announceTimer);
    announceTimer = setTimeout(function () {
      liveStatus.textContent = "";
      requestAnimationFrame(function () {
        liveStatus.textContent = msg;
      });
    }, 180);
  }

  function loadState() {
    var next = {};
    if (!canStore) {
      return next;
    }

    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.done && typeof parsed.done === "object") {
          next = parsed.done;
        }
        if (parsed && typeof parsed === "object" && parsed.fundamentals && typeof parsed.fundamentals === "object") {
          dimmedFundamentals = parsed.fundamentals;
        }
      }
    } catch (e) {
      next = {};
      dimmedFundamentals = {};
    }

    // Seamless migration from v1 keys (optout_guide_v1:<section>:<url>)
    var migrated = false;
    boxes.forEach(function (box) {
      var id = box.dataset.itemId;
      if (next[id]) return;
      var phase = box.dataset.phase || "";
      var legacyUrl = box.dataset.legacyUrl || "";
      if (legacyUrl && localStorage.getItem(LEGACY_PREFIX + phase + ":" + legacyUrl) === "1") {
        next[id] = true;
        migrated = true;
      }
    });

    if (migrated) {
      saveState(next);
    }
    return next;
  }

  function saveState(nextState) {
    if (!canStore) return;
    try {
      var payload = {
        version: 2,
        updatedAt: new Date().toISOString(),
        done: nextState,
        fundamentals: dimmedFundamentals
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  function syncFundamentals() {
    fundamentalCards.forEach(function (card) {
      var id = card.dataset.fundamentalId;
      var dimmed = Boolean(dimmedFundamentals[id]);
      card.setAttribute("aria-pressed", String(dimmed));
    });
    serviceToggleBtns.forEach(function (btn) {
      var id = btn.dataset.toggleCard;
      var dimmed = Boolean(dimmedFundamentals[id]);
      btn.setAttribute("aria-pressed", String(dimmed));
      var card = btn.closest(".service-card");
      if (card) card.classList.toggle("is-dimmed", dimmed);
    });
  }

  function syncUI() {
    var total = boxes.length;
    var doneTotal = 0;
    var phaseTotals = {};
    var phaseDone = {};

    boxes.forEach(function (box) {
      var id = box.dataset.itemId;
      var phase = box.dataset.phase;
      var isDone = Boolean(state[id]);

      box.checked = isDone;
      var row = box.closest(".check-row");
      if (row) {
        row.classList.toggle("is-done", isDone);
        var openTag = row.querySelector("[data-opened-tag]");
        if (openTag && isDone) openTag.hidden = true;
      }

      phaseTotals[phase] = (phaseTotals[phase] || 0) + 1;
      if (isDone) {
        doneTotal += 1;
        phaseDone[phase] = (phaseDone[phase] || 0) + 1;
      }
    });

    var pctRaw = total > 0 ? (doneTotal / total) * 100 : 0;
    var pct = Math.round(pctRaw);
    var pctText;
    if (doneTotal === 0) {
      pctText = "0%";
    } else if (doneTotal === total) {
      pctText = "100%";
    } else if (pctRaw < 0.5) {
      pctText = "<1%";
    } else if (pct >= 100) {
      pctText = "99%";
    } else {
      pctText = pct + "%";
    }
    var ariaPct = doneTotal > 0 && pct === 0 ? 1 : (doneTotal < total && pct === 100 ? 99 : pct);
    var ratio = total > 0 ? doneTotal / total : 0;
    var visualRatio = doneTotal > 0 ? Math.max(ratio, 0.015) : 0;

    document.querySelectorAll("[data-progress-count]").forEach(function (el) {
      el.textContent = doneTotal + " / " + total;
    });
    document.querySelectorAll("[data-progress-compact]").forEach(function (el) {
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

    applyBrokerFilter(false);
    syncFundamentals();
  }

  function applyBrokerFilter(shouldAnnounce) {
    var query = brokerSearch ? brokerSearch.value.trim().toLowerCase() : "";
    var visible = 0;

    brokerRows.forEach(function (row) {
      var id = row.dataset.rowId;
      var isDone = Boolean(state[id]);
      var name = row.dataset.brokerName || "";

      var matchesQuery = !query || name.indexOf(query) !== -1;
      var hiddenByGlobal = hideCompleted && isDone;
      var show = matchesQuery && !hiddenByGlobal;
      row.hidden = !show;
      if (show) visible += 1;
    });

    if (brokerVisibleCount) {
      brokerVisibleCount.textContent = "Showing " + visible + " of " + brokerRows.length;
    }
    if (brokerEmpty) {
      brokerEmpty.hidden = visible !== 0;
      if (visible === 0 && brokerEmptyText && clearBrokerBtn) {
        if (!query && hideCompleted) {
          brokerEmptyText.textContent = "All brokers are checked and hidden.";
          clearBrokerBtn.textContent = "Show checked";
        } else {
          brokerEmptyText.textContent = "No brokers match the current search.";
          clearBrokerBtn.textContent = "Clear search";
        }
      }
    }
    if (shouldAnnounce) {
      announce("Showing " + visible + " of " + brokerRows.length + " brokers.");
    }
  }

  // Bind checkboxes
  boxes.forEach(function (box) {
    box.addEventListener("change", function () {
      var id = box.dataset.itemId;
      if (box.checked) {
        state[id] = true;
      } else {
        delete state[id];
      }
      saveState(state);
      syncUI();
    });
  });

  // Bind fundamentals & paid service cards (click to dim / restore)
  fundamentalCards.forEach(function (card) {
    card.addEventListener("click", function () {
      var id = card.dataset.fundamentalId;
      if (dimmedFundamentals[id]) {
        delete dimmedFundamentals[id];
      } else {
        dimmedFundamentals[id] = true;
      }
      saveState(state);
      syncFundamentals();
    });
  });

  serviceToggleBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.dataset.toggleCard;
      if (dimmedFundamentals[id]) {
        delete dimmedFundamentals[id];
      } else {
        dimmedFundamentals[id] = true;
      }
      saveState(state);
      syncFundamentals();
    });
  });

  // Track opened external links in-session so returning users know which row they just visited
  document.querySelectorAll("[data-track-open]").forEach(function (link) {
    link.addEventListener("click", function () {
      var id = link.dataset.trackOpen;
      var tag = document.querySelector('[data-opened-tag="' + id + '"]');
      if (tag && !state[id]) {
        tag.hidden = false;
      }
    });
  });

  // Broker search
  if (brokerSearch) {
    brokerSearch.addEventListener("input", function () {
      applyBrokerFilter(true);
    });
  }

  function setHideCompleted(nextVal) {
    hideCompleted = Boolean(nextVal);
    hideDoneBtns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(hideCompleted));
    });
    document.body.classList.toggle("hide-completed", hideCompleted);
  }

  if (clearBrokerBtn) {
    clearBrokerBtn.addEventListener("click", function () {
      if (brokerSearch) brokerSearch.value = "";
      if (hideCompleted) {
        setHideCompleted(false);
      }
      applyBrokerFilter(true);
    });
  }

  // Global hide completed toggle
  hideDoneBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      setHideCompleted(!hideCompleted);
      applyBrokerFilter(false);
      announce(hideCompleted ? "Checked items hidden." : "Showing all items.");
    });
  });

  // Print buttons
  printBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (mobileDrawer && !mobileDrawer.hidden) closeMobileDrawer();
      window.print();
    });
  });

  // Keyboard shortcut `/` to focus broker search
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    var active = document.activeElement;
    if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)) {
      return;
    }
    if ((resetDialog && resetDialog.open) || (backupDialog && backupDialog.open)) return;
    if (brokerSearch) {
      e.preventDefault();
      brokerSearch.focus();
      brokerSearch.select();
    }
  });

  // Light-dismiss fallback for browsers without native closedby (Safari)
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    var isOutside = function (e, dialog) {
      var r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach(function (dialog) {
      var pressedOutside = false;
      dialog.addEventListener("pointerdown", function (e) {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", function (e) {
        if (pressedOutside && isOutside(e, dialog)) dialog.close();
      });
    });
  }

  // Reset confirmation dialog
  document.querySelectorAll("[data-open-reset]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (mobileDrawer && !mobileDrawer.hidden) closeMobileDrawer();
      if (resetDialog && typeof resetDialog.showModal === "function") {
        resetDialog.showModal();
      }
    });
  });

  if (resetDialog) {
    resetDialog.addEventListener("close", function () {
      var choice = resetDialog.returnValue;
      resetDialog.returnValue = "";
      if (choice === "confirm") {
        state = {};
        dimmedFundamentals = {};
        if (canStore) {
          try {
            localStorage.removeItem(STORAGE_KEY);
            Object.keys(localStorage).forEach(function (k) {
              if (k.indexOf(LEGACY_PREFIX) === 0) localStorage.removeItem(k);
            });
          } catch (e) {}
        }
        document.querySelectorAll("[data-opened-tag]").forEach(function (t) {
          t.hidden = true;
        });
        syncUI();
        announce("Checks reset.");
      }
    });
  }

  // Backup / Restore dialog
  function setBackupMessage(msg, isError) {
    if (!backupStatus) return;
    backupStatus.textContent = msg;
    backupStatus.classList.toggle("is-error", Boolean(isError));
  }

  function buildExportJSON() {
    var ids = Object.keys(state).filter(function (k) {
      return state[k];
    }).sort();
    var fIds = Object.keys(dimmedFundamentals).filter(function (k) {
      return dimmedFundamentals[k];
    }).sort();
    var data = { version: 2, completed: ids };
    if (fIds.length > 0) data.fundamentals = fIds;
    return JSON.stringify(data, null, 2);
  }

  document.querySelectorAll("[data-open-backup]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (mobileDrawer && !mobileDrawer.hidden) closeMobileDrawer();
      if (backupTextarea) backupTextarea.value = buildExportJSON();
      setBackupMessage("", false);
      if (backupDialog && typeof backupDialog.showModal === "function") {
        backupDialog.showModal();
      }
    });
  });

  if (backupDialog) {
    backupDialog.addEventListener("close", function () {
      backupDialog.returnValue = "";
    });
  }

  if (copyBackupBtn) {
    copyBackupBtn.addEventListener("click", function () {
      if (!backupTextarea) return;
      var text = backupTextarea.value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          setBackupMessage("Copied JSON to clipboard.", false);
        }, function () {
          backupTextarea.select();
          setBackupMessage("Select and copy the JSON above.", false);
        });
      } else {
        backupTextarea.select();
        setBackupMessage("Select and copy the JSON above.", false);
      }
    });
  }

  if (downloadBackupBtn) {
    downloadBackupBtn.addEventListener("click", function () {
      var blob = new Blob([buildExportJSON()], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "optout-guide-progress.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupMessage("Downloaded optout-guide-progress.json.", false);
    });
  }

  if (restoreBackupBtn) {
    restoreBackupBtn.addEventListener("click", function () {
      if (!backupTextarea) return;
      try {
        var parsed = JSON.parse(backupTextarea.value);
        var validIds = Object.create(null);
        boxes.forEach(function (b) {
          validIds[b.dataset.itemId] = true;
        });

        var restored = {};
        var count = 0;
        if (parsed && Array.isArray(parsed.completed)) {
          parsed.completed.forEach(function (id) {
            if (typeof id === "string" && validIds[id]) {
              restored[id] = true;
              count += 1;
            }
          });
        } else if (parsed && parsed.done && typeof parsed.done === "object") {
          Object.keys(parsed.done).forEach(function (id) {
            if (parsed.done[id] && validIds[id]) {
              restored[id] = true;
              count += 1;
            }
          });
        } else {
          throw new Error("Invalid format");
        }

        state = restored;
        var nextFundamentals = {};
        var validFundIds = Object.create(null);
        fundamentalCards.forEach(function (c) {
          validFundIds[c.dataset.fundamentalId] = true;
        });
        serviceToggleBtns.forEach(function (b) {
          validFundIds[b.dataset.toggleCard] = true;
        });
        if (parsed && Array.isArray(parsed.fundamentals)) {
          parsed.fundamentals.forEach(function (id) {
            if (typeof id === "string" && validFundIds[id]) nextFundamentals[id] = true;
          });
        } else if (parsed && parsed.fundamentals && typeof parsed.fundamentals === "object") {
          Object.keys(parsed.fundamentals).forEach(function (id) {
            if (parsed.fundamentals[id] && validFundIds[id]) nextFundamentals[id] = true;
          });
        }
        dimmedFundamentals = nextFundamentals;
        saveState(state);
        syncUI();
        setBackupMessage("Restored " + count + " completed step" + (count === 1 ? "" : "s") + ".", false);
      } catch (e) {
        setBackupMessage("Could not parse backup JSON. Paste a valid exported backup.", true);
      }
    });
  }

  // Theme switcher (Dark default, plus Light and Auto/System)
  var themeButtons = Array.prototype.slice.call(document.querySelectorAll(".theme-btn[data-theme-value]"));
  var metaColorScheme = document.querySelector('meta[name="color-scheme"]');
  function applyTheme(mode, shouldPersist) {
    if (mode === "light" || mode === "dark") {
      document.documentElement.dataset.theme = mode;
      if (metaColorScheme) metaColorScheme.content = mode;
    } else {
      delete document.documentElement.dataset.theme;
      if (metaColorScheme) metaColorScheme.content = "light dark";
      mode = "system";
    }
    if (shouldPersist && canStore) {
      try { localStorage.setItem(THEME_KEY, mode); } catch (e) {}
    }
    themeButtons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeValue === mode));
    });
  }

  themeButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyTheme(btn.dataset.themeValue, true);
    });
  });

  var savedTheme = null;
  if (canStore) {
    try { savedTheme = localStorage.getItem(THEME_KEY); } catch (e) {}
  }
  var initialTheme = (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") ? savedTheme : "dark";
  applyTheme(initialTheme, false);

  // Sync theme and checklist progress across open tabs
  window.addEventListener("storage", function (e) {
    if (e.key === THEME_KEY) {
      var nextTheme = (e.newValue === "light" || e.newValue === "dark" || e.newValue === "system") ? e.newValue : "dark";
      applyTheme(nextTheme, false);
    } else if (e.key === STORAGE_KEY) {
      state = loadState();
      syncUI();
    }
  });

  // Mobile nav drawer
  function closeMobileDrawer(restoreFocus) {
    if (!mobileDrawer || !mobileToggle) return;
    mobileDrawer.hidden = true;
    mobileToggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) mobileToggle.focus();
  }

  if (mobileToggle && mobileDrawer) {
    mobileToggle.addEventListener("click", function () {
      var open = mobileDrawer.hidden;
      mobileDrawer.hidden = !open;
      mobileToggle.setAttribute("aria-expanded", String(open));
    });
    mobileDrawer.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { closeMobileDrawer(false); });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !mobileDrawer.hidden) {
        closeMobileDrawer(true);
      }
    });
  }

  // Active sidebar section indicator via rAF-throttled scroll-spy
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav-row[data-nav-target]"));
  if (navLinks.length > 0) {
    var sections = navLinks.map(function (l) {
      return document.getElementById(l.dataset.navTarget);
    }).filter(Boolean);
    var spyRaf = null;
    var lockedNavId = null;
    var lockSettledY = null;
    var lockSettleTimer = null;

    function setActiveNav(activeId) {
      navLinks.forEach(function (link) {
        var match = link.dataset.navTarget === activeId;
        link.classList.toggle("is-active", match);
        if (match) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }

    function updateActiveSection() {
      spyRaf = null;
      if (sections.length === 0) return;
      if (lockedNavId) {
        if (lockSettledY !== null && Math.abs(window.scrollY - lockSettledY) > 24) {
          lockedNavId = null;
          lockSettledY = null;
        } else {
          setActiveNav(lockedNavId);
          return;
        }
      }
      var activeId = sections[0].id;
      var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        activeId = sections[sections.length - 1].id;
      } else {
        var threshold = 140;
        for (var i = 0; i < sections.length; i++) {
          if (sections[i].getBoundingClientRect().top <= threshold) {
            activeId = sections[i].id;
          } else {
            break;
          }
        }
      }
      setActiveNav(activeId);
    }

    function scheduleSpy() {
      if (!spyRaf) spyRaf = requestAnimationFrame(updateActiveSection);
    }

    function unlockNav() {
      if (lockedNavId) {
        lockedNavId = null;
        lockSettledY = null;
        if (lockSettleTimer) clearTimeout(lockSettleTimer);
        scheduleSpy();
      }
    }

    function lockNav(id) {
      lockedNavId = id;
      lockSettledY = null;
      if (lockSettleTimer) clearTimeout(lockSettleTimer);
      setActiveNav(id);
      lockSettleTimer = setTimeout(function () {
        if (lockedNavId === id) {
          lockSettledY = window.scrollY;
        }
      }, 900);
    }

    navLinks.forEach(function (link) {
      link.addEventListener("click", function () {
        lockNav(link.dataset.navTarget);
      });
    });

    window.addEventListener("wheel", unlockNav, { passive: true });
    window.addEventListener("touchstart", unlockNav, { passive: true });
    window.addEventListener("keydown", function (e) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].indexOf(e.key) !== -1) {
        unlockNav();
      }
    });
    window.addEventListener("scroll", scheduleSpy, { passive: true });
    window.addEventListener("resize", scheduleSpy, { passive: true });
    window.addEventListener("hashchange", function () {
      var hashId = window.location.hash ? window.location.hash.slice(1) : "";
      if (hashId && document.getElementById(hashId)) {
        lockNav(hashId);
      } else {
        unlockNav();
      }
    });
    updateActiveSection();
  }

  // Initialize state and render
  state = loadState();
  syncUI();
})();

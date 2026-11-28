(function () {
  "use strict";
  window.addEventListener("error", function (e) {
    document.title = "ERR " + (e.message || "script");
  });

  var A = window.__NAIFROG_ASSETS__ || {};
  var params = new URLSearchParams(location.search);
  var SHOT = params.get("shot");
  var BARE = params.get("bare") === "1";
  var AUTO = params.get("auto") === "1";
  var DEBUG = params.get("debug") === "1";

  var canvas = document.getElementById("pet");
  var layer = document.getElementById("petLayer");
  var chip = document.getElementById("stateChip");
  var streakBar = document.getElementById("streakBar");
  var idleBar = document.getElementById("idleBar");
  var streakTxt = document.getElementById("streakTxt");
  var idleTxt = document.getElementById("idleTxt");
  var kCount = document.getElementById("kCount");
  var kpmEl = document.getElementById("kpm");
  var logList = document.getElementById("logList");
  var typed = null;
  var vcur = document.getElementById("vcur");
  var autoOn = false;
  var fastOn = false;

  var NAMES = {
    idle: "待机", typing: "打字", look: "转头", angry: "愤怒",
    tired: "疲惫", doze: "打瞌睡", pet: "被摸头", hop: "蹦起来", side: "侧身"
  };
  var CHIP_CLASS = { angry: "warn", tired: "warn", doze: "cool", pet: "warn" };

  function load(src) {
    return new Promise(function (resolve) {
      if (!src) return resolve(null);
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = src;
    });
  }

  function boot(sheet, stills) {
    var pet = new window.NaiFrogPet(canvas, { sheet: sheet, typing: stills.typing, sleep: stills.sleep, angryTyping: stills.angryTyping, tiredTyping: stills.tiredTyping, stills: stills });
    window.__pet = pet;

    if (BARE) document.getElementById("panel").style.display = "none";

    // thumbnails + avatar
    var avatar = document.getElementById("avatar");
    if (stills.side) avatar.src = stills.side.src;
    document.querySelectorAll("[data-thumb]").forEach(function (img) {
      var key = img.getAttribute("data-thumb");
      if (stills[key]) img.src = stills[key].src;
    });

    logged(pet, "启动", "奶蛙已就位");

    // ---------------------------------------------------------- pointer
    function toCanvas(e) {
      var r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (pet.w / r.width),
        y: (e.clientY - r.top) * (pet.h / r.height)
      };
    }

    // track the pointer anywhere on the page so the pet keeps turning with it
    window.addEventListener("pointermove", function (e) {
      var r = canvas.getBoundingClientRect();
      var x = (e.clientX - r.left) * (pet.w / r.width);
      var y = (e.clientY - r.top) * (pet.h / r.height);
      var inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      pet.setPointer(x, y, inside);
      layer.style.cursor = inside && (pet.inHead(x, y) || pet.inBody(x, y)) ? "pointer" : "default";
    });
    canvas.addEventListener("pointerdown", function (e) {
      var p = toCanvas(e);
      if (pet.forceState) setForce("auto");
      pet.setPointer(p.x, p.y, true);
      var r = pet.pointerDown(p.x, p.y);
      if (r !== "none") {
        logged(pet, r === "hop" ? "点击" : "摸头", r === "hop" ? "从图五蹦起来 → 图三侧身" : "眯起眼睛蹭了蹭你的手");
      }
    });

    // ---------------------------------------------------------- keyboard
    document.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey) return;
      var label = e.key === " " ? "␣" : (e.key.length === 1 ? e.key : e.key.replace("Arrow", ""));
      if (pet.forceState) setForce("auto");
      pet.feedKey(label);
      typeInEditor(e);
      if (autoOn) stopAuto();
    });

    var careted = document.getElementById("caret");
    typed = document.createElement("span");
    typed.id = "typedText";
    careted.parentNode.insertBefore(typed, careted);
    var typedStr = "";

    function typeInEditor(e) {
      if (e.key === "Backspace") {
        typedStr = typedStr.slice(0, -1);
      } else if (e.key === "Enter") {
        typedStr += "\n";
      } else if (e.key.length === 1) {
        typedStr += e.key;
      } else {
        return;
      }
      typed.textContent = typedStr;
    }
    document.getElementById("clearLog").addEventListener("click", function () {
      logList.innerHTML = "";
    });

    // ---------------------------------------------------------- buttons
    document.querySelectorAll("[data-action]").forEach(function (b) {
      b.addEventListener("click", function () {
        var act = b.getAttribute("data-action");
        if (act === "pet") {
          pet.petHead(2.4);
          logged(pet, "摸头", "呼噜呼噜");
        } else if (act === "click") {
          if (pet.forceState) setForce("auto");
          pet.hop();
          logged(pet, "点击", "从图五蹦起来 → 图三侧身");
        }
      });
    });

    function setForce(name) {
      document.querySelectorAll("[data-force]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-force") === name);
      });
      if (name === "hop") {
        pet.force(null);
        pet.hop();
        logged(pet, "预览", "从图五蹦起来 → 图三侧身");
        return;
      }
      if (name !== "pet") pet.petBoostUntil = 0;
      if (name === "auto") {
        pet.force(null);
        logged(pet, "自动", "开始跟随真实输入");
      } else {
        pet.force(name);
        logged(pet, "预览", NAMES[name] || name);
        if (name === "pet") pet.forcePet(999);
      }
    }
    document.querySelectorAll("[data-force]").forEach(function (b) {
      b.addEventListener("click", function () { setForce(b.getAttribute("data-force")); });
    });

    function applySize(s) {
      pet.setViewScale(s);
      layer.style.width = pet.w + "px";
      layer.style.height = pet.h + "px";
      canvas.style.width = pet.w + "px";
      canvas.style.height = pet.h + "px";
      document.querySelectorAll("#sizeSeg button").forEach(function (b) {
        b.classList.toggle("on", Math.abs(parseFloat(b.getAttribute("data-size")) - s) < 0.01);
      });
      try { localStorage.setItem("naifrog.size", String(s)); } catch (e) {}
    }
    document.querySelectorAll("#sizeSeg button").forEach(function (b) {
      b.addEventListener("click", function () { applySize(parseFloat(b.getAttribute("data-size"))); });
    });
    var savedSize = 1;
    try { savedSize = parseFloat(localStorage.getItem("naifrog.size") || "1") || 1; } catch (e) {}
    if (savedSize !== 1) applySize(savedSize);
    var sizeParam = parseFloat(params.get("size") || "0");
    if (sizeParam > 0) applySize(sizeParam);

    var fast = document.getElementById("fast");
    fast.addEventListener("change", function () {
      fastOn = fast.checked;
      pet.setTimeScale(fastOn ? 10 : 1);
    });

    var auto = document.getElementById("auto");
    auto.addEventListener("change", function () {
      autoOn = auto.checked;
      if (autoOn) startAuto(); else stopAuto();
    });
    if (params.get("fast") === "1") { document.getElementById("fast").checked = true; pet.setTimeScale(10); }
    if (AUTO) { auto.checked = true; autoOn = true; startAuto(); }
    var autoAfter = parseFloat(params.get("autoafter") || "0");
    if (autoAfter > 0) {
      setTimeout(function () { auto.checked = true; autoOn = true; startAuto(); }, autoAfter * 1000);
    }
    if (DEBUG) {
      setInterval(function () {
        document.body.setAttribute("data-state", pet.displayState());
        document.body.setAttribute("data-t", pet.t.toFixed(1));
        document.body.setAttribute("data-click", pet.click ? pet.click.start.toFixed(1) : "-");
        document.body.setAttribute("data-track", pet.particles.length + "|" + pet.keyboardAmt.value.toFixed(2));
        document.body.setAttribute("data-auto", (autoOn ? "1" : "0") + "|" + autoIdx + "|" + cycleStart.toFixed(1) + "|" + (typingTimer ? "1" : "0"));
        document.body.setAttribute("data-sheets", (pet.typingSheet ? "1" : "0") + "|" + (pet.sleepSheet ? "1" : "0"));
      }, 250);
    }

    // ---------------------------------------------------------- status UI
    pet.onStatus(function (s) { renderStatus(s); });
    setInterval(function () { renderStatus(pet.status()); }, 100);

    function renderStatus(s) {
      var name = NAMES[s.state] || s.state;
      chip.textContent = name;
      chip.className = "chip " + (CHIP_CLASS[s.state] || "");
      var st = Math.min(s.streak, 10);
      streakBar.style.width = (st / 10 * 100) + "%";
      idleBar.style.width = Math.min(s.idle / 45, 1) * 100 + "%";
      streakTxt.textContent = s.streak.toFixed(1) + "s";
      idleTxt.textContent = s.idle.toFixed(1) + "s";
      kCount.textContent = s.keys;
      kpmEl.textContent = s.kpm;
    }

    var lastLoggedState = null;
    function logged(p, tag, text) {
      var li = document.createElement("li");
      var d = new Date();
      li.innerHTML = "<time>" + String(d.getHours()).padStart(2, "0") + ":" +
        String(d.getMinutes()).padStart(2, "0") + ":" +
        String(d.getSeconds()).padStart(2, "0") + "</time><span><b>" + tag + "</b> " + text + "</span>";
      logList.prepend(li);
      while (logList.children.length > 6) logList.removeChild(logList.lastChild);
    }
    pet.onStatus(function (s) {
      if (s.state === lastLoggedState) return;
      if (["angry", "tired", "doze", "pet", "hop", "side"].indexOf(s.state) >= 0) {
        var txt = {
          angry: "连续打字 10 秒，生气了",
          tired: "连续打字 5 秒，累瘫了",
          doze: "闲置 45 秒，打瞌睡",
          pet: "被摸头，眯眼享受",
          hop: "蹦起来（图五）",
          side: "落回侧身（图三）"
        }[s.state];
        logged(pet, NAMES[s.state], txt);
      }
      lastLoggedState = s.state;
    });

    // ---------------------------------------------------------- auto demo
    var autoIdx = 0;
    var cycleStart = 0;
    var autoScript = [
      { at: 0, fn: function () { vcur.classList.remove("on"); } },
      { at: 0.2, fn: function () { startTypingBurst(); } },
      { at: 6, fn: function () { logged(pet, "自动", "5 秒就累了，继续敲"); } },
      { at: 10.5, fn: function () { logged(pet, "自动", "10 秒，毛了"); } },
      { at: 12, fn: function () { stopTypingBurst(); logged(pet, "自动", "停手，看它消气"); } },
      { at: 57.5, fn: function () { moveVirtualTo("head"); } },
      { at: 59, fn: function () { pet.forcePet(2.2); } },
      { at: 62, fn: function () { moveVirtualTo("body"); } },
      { at: 63, fn: function () { pet.hop(); } }
    ];
    var typingTimer = null;

    function startTypingBurst() {
      stopTypingBurst();
      typingTimer = setInterval(function () {
        var keys = "asdfjkl;qweruiop";
        pet.feedKey(keys[Math.floor(Math.random() * keys.length)]);
        typedStr += keys[Math.floor(Math.random() * keys.length)];
        typed.textContent = typedStr.slice(-500);
      }, 110);
    }
    function stopTypingBurst() {
      if (typingTimer) clearInterval(typingTimer);
      typingTimer = null;
    }
    function moveVirtualTo(where) {
      var r = canvas.getBoundingClientRect();
      var x = r.left + r.width * 0.5;
      var y = where === "head" ? r.top + r.height * 0.22 : r.top + r.height * 0.62;
      vcur.classList.add("on");
      vcur.style.left = x + "px";
      vcur.style.top = y + "px";
      pet.setPointer(pet.w * 0.5, where === "head" ? pet.h * 0.22 : pet.h * 0.62, true);
    }
    function clearTransient() {
      pet.click = null;
      pet.petBoostUntil = 0;
      pet.petting = false;
      pet.petIntensity = 0;
      pet.angerBurst = -999;
      pet.mood = null;
      pet.streakStart = null;
      pet.streak = 0;
      pet.dozeAmount = 0;
      pet.keyboardAmt.value = 0;
      pet.keyboardAmt.target = 0;
      pet.particles.length = 0;
      pet.lastKeyT = -999;
      pet.lastActivityT = pet.t;
      pet.lift.value = 0; pet.lift.vel = 0;
      pet.sx.value = 1; pet.sy.value = 1; pet.tilt.value = 0;
    }
    function startAuto() {
      stopTypingBurst();
      clearTransient();
      pet.force(null);
      autoIdx = 0;
      cycleStart = pet.t;
      typedStr = "";
      if (typed) typed.textContent = "";
      document.querySelectorAll("[data-force]").forEach(function (b) { b.classList.remove("on"); });
      vcur.classList.remove("on");
    }
    function stopAuto() {
      autoOn = false;
      document.getElementById("auto").checked = false;
      stopTypingBurst();
      vcur.classList.remove("on");
    }
    setInterval(function () {
      if (!autoOn) return;
      var rel = pet.t - cycleStart;
      while (autoIdx < autoScript.length && autoScript[autoIdx].at <= rel) {
        autoScript[autoIdx].fn();
        autoIdx++;
      }
      if (autoIdx >= autoScript.length && rel > 85) {
        startAuto();
      }
    }, 120);

    // ---------------------------------------------------------- shot mode
    if (SHOT) {
      pet.stop();
      var map = {
        typing: ["typing", 1.0], angry: ["angry", 2.0], angerburst: ["angry", 0.4], tired: ["tired", 1.0],
        doze: ["doze", 1.0], pet: ["pet", 1.0], hop: ["hop", 0.25], side: ["side", 1.2],
        look: ["look", 1.0], idle: ["idle", 1.3]
      };
      var cfg = map[SHOT] || map.idle;
      pet.t = 2;
      if (cfg[0] === "pet") pet.forcePet(99);
      pet.force(cfg[0]);
      pet.t = 2 + cfg[1];
      if (cfg[0] === "angry") pet.angerBurst = pet.t - (SHOT === "angerburst" ? 0.26 : 2);
      if (cfg[0] === "doze") {
        for (var zi = 0; zi < 3; zi++) {
          pet.spawnZ();
          var zp = pet.particles[pet.particles.length - 1];
          zp.age = zi * 0.6; zp.y -= zi * 10;
        }
      }
      if (cfg[0] === "typing") {
        pet.feedKey("a"); pet.keyboardAmt.value = 1; pet.keyFlashAt = pet.t - 0.04;
      }
      if (cfg[0] === "hop" || cfg[0] === "side") {
        pet.click = { start: pet.t - (cfg[0] === "hop" ? 0.25 : 1.2), from: "idle" };
        pet.force(null);
      }
      pet.update(0.016);
      pet.draw();
      document.body.setAttribute("data-shot", SHOT);
    } else if (params.get("sim") === "1") {
      // deterministic stepping for headless verification (rAF is frozen there)
      pet.stop();
      setInterval(function () {
        var f = document.getElementById("fast");
        pet.advance(0.016 * (f && f.checked ? 10 : 1));
        pet.draw();
      }, 16);
    } else {
      pet.start();
    }
  }

  Promise.all([
    load(A.sheet),
    load(A.stills && A.stills.angry),
    load(A.stills && A.stills.tired),
    load(A.stills && A.stills.side),
    load(A.stills && A.stills.hype),
    load(A.stills && A.stills.angryHead),
    load(A.typing),
    load(A.sleep),
    load(A.angryTyping),
    load(A.tiredTyping)
  ]).then(function (imgs) {
    boot(imgs[0], { angry: imgs[1], tired: imgs[2], side: imgs[3], hype: imgs[4], angryHead: imgs[5], typing: imgs[6], sleep: imgs[7], angryTyping: imgs[8], tiredTyping: imgs[9] });
  });
})();
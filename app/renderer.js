(function () {
  "use strict";

  var canvas = document.getElementById("pet");
  var pill = document.getElementById("pill");
  var bridge = window.petBridge || {};
  var scale = 1;

  function load(src) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { resolve(null); };
      im.src = src;
    });
  }

  Promise.all([
    load("assets/spritesheet.webp"),
    load("assets/angry.webp"),
    load("assets/tired.webp"),
    load("assets/side.webp"),
    load("assets/hype.webp"),
    load("assets/angry_head.webp"),
    load("assets/typing.webp"),
    load("assets/sleep.webp"),
    load("assets/typing_angry.webp"),
    load("assets/typing_tired.webp")
  ]).then(function (i) {
    var pet = new window.NaiFrogPet(canvas, {
      sheet: i[0],
      typing: i[6],
      sleep: i[7],
      angryTyping: i[8],
      tiredTyping: i[9],
      stills: { angry: i[1], tired: i[2], side: i[3], hype: i[4], angryHead: i[5] }
    });
    pet.setViewScale(scale);
    pet.start();

    // -------------------------------------------------- global keys
    if (bridge.onKey) {
      bridge.onKey(function (label) { pet.feedKey(label); });
    }

    // -------------------------------------------------- cursor (screen coords -> window)
    var hovering = false;
    if (bridge.onCursor) {
      bridge.onCursor(function (p) {
        var x = p.x;
        var y = p.y;
        pet.setPointer(x, y, true);
        var over = pet.inHead(x, y) || pet.inBody(x, y);
        if (over !== hovering) {
          hovering = over;
          if (bridge.hover) bridge.hover(over);
        }
        // dragging
        if (drag && drag.moved) {
          // main process moves the window; nothing else needed
        }
        canvas.style.cursor = over ? "pointer" : "default";
      });
    }

    // -------------------------------------------------- pointer / drag / click
    var drag = null;

    canvas.addEventListener("mousemove", function (e) {
      var p = { x: e.offsetX / 1, y: e.offsetY / 1 };
      pet.setPointer(p.x, p.y, true);

      if (drag) {
        if (!drag.moved && Math.hypot(e.screenX - drag.sx, e.screenY - drag.sy) > 4) {
          drag.moved = true;
          bridge.dragStart && bridge.dragStart({ sx: drag.sx, sy: drag.sy });
        }
      }
    });

    canvas.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      drag = { sx: e.screenX, sy: e.screenY, moved: false, hitHead: pet.inHead(e.offsetX, e.offsetY), hitBody: pet.inBody(e.offsetX, e.offsetY) };
    });

    window.addEventListener("mouseup", function (e) {
      if (!drag) return;
      if (drag.moved) {
        bridge.dragEnd && bridge.dragEnd();
      } else {
        if (drag.hitBody && !drag.hitHead) {
          pet.pointerDown(e.offsetX, e.offsetY);
        } else if (drag.hitHead) {
          pet.petHead(2.4);
        }
      }
      drag = null;
    });

    canvas.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      if (bridge.menu) bridge.menu();
    });

    // -------------------------------------------------- scale / permission
    if (bridge.onScale) {
      bridge.onScale(function (s) {
        scale = s;
        pet.setViewScale(s);
        canvas.style.width = (340 * s) + "px";
        canvas.style.height = (300 * s) + "px";
      });
    }
    if (bridge.onHookStatus) {
      bridge.onHookStatus(function (s) {
        if (s && s.ok) { pill.classList.remove("show"); }
        else {
          pill.innerHTML = s && s.message ? s.message : "点这里开启<b>键盘监听</b>权限";
          pill.classList.add("show");
          setTimeout(function () { pill.classList.remove("show"); }, 12000);
        }
      });
    }
    pill.addEventListener("click", function () {
      bridge.openSettings && bridge.openSettings();
      pill.classList.remove("show");
    });

    if (bridge.onFirstRun) {
      bridge.onFirstRun(function () {
        pill.innerHTML = "拖动身体换位置 · 右键更多设置";
        pill.classList.add("show");
        setTimeout(function () { pill.classList.remove("show"); }, 6000);
      });
    }
  });
})();
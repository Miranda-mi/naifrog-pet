/* Nai Frog desktop pet — shared renderer + state machine.
 * Used by both the standalone HTML demo and the Electron app.
 * No external dependencies; Canvas 2D only.
 */
(function (global) {
  "use strict";

  var SHEET = { cols: 8, rows: 11, fw: 192, fh: 208, feet: 203, charH: 198 };
  // rows: 0 idle, 1 run, 2 run, 3 wave, 4 laugh, 5 sleepy, 6 paws/typing,
  //       7 thinking, 8 arms-crossed, 9 look-around (turn), 10 turntable
  var ROW = { idle: 0, wave: 3, laugh: 4, sleepy: 5, paws: 6, think: 7, grumpy: 8, look: 9 };

  var CFG = {
    petH: 210,          // character height in css px
    canvasW: 340,
    canvasH: 300,
    baseline: 272,      // feet y
    gap: 3.0,           // seconds of silence that break a typing streak
    angryAt: 10,
    tiredAt: 5,
    sleepAt: 45,
    calmAfter: 8,       // stop typing this long -> mood fades
    petFade: 0.45,
    clickHold: 2.6
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function Spring(v, stiffness, damping) {
    this.value = v;
    this.target = v;
    this.vel = 0;
    this.k = stiffness || 180;
    this.d = damping || 20;
  }
  Spring.prototype.step = function (dt) {
    var f = (this.target - this.value) * this.k;
    this.vel += (f - this.vel * this.d) * dt;
    this.value += this.vel * dt;
  };
  Spring.prototype.kick = function (v) { this.vel += v; };

  function Pet(canvas, assets, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.assets = assets;
    this.cfg = Object.assign({}, CFG, opts.cfg || {});
    this.w = this.cfg.canvasW;
    this.h = this.cfg.canvasH;
    this.dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.sheet = assets.sheet;
    this.typingSheet = assets.typing || null;
    this.sleepSheet = assets.sleep || null;
    this.angrySheet = assets.angryTyping || null;
    this.tiredSheet = assets.tiredTyping || null;
    this.stills = assets.stills;
    this.mirrorSheet = assets.sheetMirror || null;

    this.t = 0;                 // simulated seconds (affected by timeScale)
    this.timeScale = 1;
    this.running = false;
    this.raf = 0;
    this.lastFrame = 0;

    // input bookkeeping
    this.lastKeyT = -999;
    this.streakStart = null;
    this.streak = 0;
    this.mood = null;           // 'angry' | 'tired' | null
    this.lastActivityT = 0;
    this.keysTotal = 0;
    this.kpmWindow = [];

    // pointer / look
    this.pointer = { x: this.w * 0.5, y: this.h * 0.1, inside: false, movedAt: -999 };
    this.yaw = new Spring(0, 120, 16);
    this.pitch = new Spring(0, 120, 16);
    this.lookHold = 0;
    this.nearHold = false;

    // pose springs
    this.lift = new Spring(0, 220, 18);
    this.sx = new Spring(1, 300, 22);
    this.sy = new Spring(1, 300, 22);
    this.tilt = new Spring(0, 140, 15);
    this.leanX = new Spring(0, 160, 18);
    this.keyboardAmt = new Spring(0, 260, 24);
    this.keyFlashAt = -999;
    this.keyFlashIdx = 0;

    // interactive states
    this.petIntensity = 0;
    this.lastStrokeT = -999;
    this.petting = false;
    this.click = null;          // { start, phase }
    this.angerBurst = -999;
    this.dozeAmount = 0;

    // particles
    this.particles = [];
    this.shake = 0;
    this.flash = 0;
    this.statusListeners = [];
    this.forceState = null;
    this.lastState = null;

    this.resize(this.w, this.h);
  }

  Pet.prototype.setViewScale = function (s) {
    var base = CFG;
    this.cfg.canvasW = base.canvasW * s;
    this.cfg.canvasH = base.canvasH * s;
    this.cfg.petH = base.petH * s;
    this.cfg.baseline = base.baseline * s;
    this.resize(this.cfg.canvasW, this.cfg.canvasH);
  };

  Pet.prototype.resize = function (w, h) {
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
  };

  // ---------------------------------------------------------------- input

  Pet.prototype.feedKey = function (label) {
    var t = this.t;
    if (this.streakStart === null || t - this.lastKeyT > this.cfg.gap) {
      this.streakStart = t;
    }
    this.lastKeyT = t;
    this.lastActivityT = t;
    this.streak = t - this.streakStart;
    this.keysTotal++;
    this.kpmWindow.push(t);
    if (this.kpmWindow.length > 40) this.kpmWindow.shift();

    this.sy.kick(-0.9); this.sx.kick(0.5);
    this.leanX.kick((Math.random() - 0.5) * 16);
    this.dozeAmount = 0;
    this.angerBurst = Math.min(this.angerBurst, t - 2);
    this.spawnKeycap(label || "", t);
    this.keyFlashAt = t;
    var code = 0;
    for (var ci = 0; ci < (label || "").length; ci++) code = (code * 31 + label.charCodeAt(ci)) >>> 0;
    this.keyFlashIdx = (label === " " || label === "␣") ? 27 : code % 27;
    if (this.streak >= this.cfg.angryAt && this.mood === null) this.angerBurst = t;
    if (this.streak >= this.cfg.tiredAt && this.mood !== "tired") this.angerBurst = t;
    this.emitStatus();
  };

  Pet.prototype.setPointer = function (x, y, inside) {
    var p = this.pointer;
    if (x !== p.x || y !== p.y) p.movedAt = this.t;
    p.x = x; p.y = y; p.inside = !!inside;
  };

  Pet.prototype.strokeHead = function (x, y, delta) {
    if (delta < 1.2 || delta > 90) return;
    this.petting = true;
    this.lastStrokeT = this.t;
    this.lastActivityT = this.t;
    this.petIntensity = Math.min(1.2, this.petIntensity + delta / 40 + 0.05);
    this.dozeAmount = 0;
    this.spawnHeart();
  };

  Pet.prototype.pointerDown = function (x, y) {
    this.lastActivityT = this.t;
    if (this.inHead(x, y)) {
      this.petHead(2.4);
      return "pet";
    }
    if (this.inBody(x, y)) {
      if (this.click) return "busy";
      if (this.t - this.lastKeyT < 3) {
        // clicking while working: a small "hey, I'm typing" nudge
        this.tilt.kick(6);
        this.spawnBubble("?");
        return "nudge";
      }
      this.click = { start: this.t, from: this.t - this.lastKeyT < 3 ? "typing" : "idle" };
      // clicking the pet breaks the streak: it hops, then calms down
      this.streakStart = null; this.streak = 0; this.mood = null;
      this.angerBurst = -999;
      this.lift.kick(-260); this.sy.kick(-2.2); this.sx.kick(1.6);
      return "hop";
    }
    return "none";
  };

  Pet.prototype.pointerUp = function () { };

  Pet.prototype.hop = function () {
    if (this.click) return;
    this.click = { start: this.t, from: "manual" };
    this.streakStart = null; this.streak = 0; this.mood = null;
    this.angerBurst = -999;
    this.lift.kick(-260); this.sy.kick(-2.2); this.sx.kick(1.6);
  };

  Pet.prototype.petHead = function (seconds) {
    this.petBoostUntil = this.t + (seconds === undefined ? 2.4 : seconds);
    this.petting = true;
    this.petIntensity = 1;
    this.lastStrokeT = this.t;
    this.lastActivityT = this.t;
    this.dozeAmount = 0;
    this.spawnHeart();
    this.spawnSparkle();
  };

  Pet.prototype.forcePet = function (seconds) {
    this.petBoostUntil = this.t + (seconds === undefined ? 1.5 : seconds);
    this.petting = true;
    this.petIntensity = Math.max(this.petIntensity, 0.9);
    this.lastStrokeT = this.t;
    this.lastActivityT = this.t;
    if (seconds < 30) this.spawnHeart();
  };

  Pet.prototype.force = function (state) {
    this.forceState = state || null;
    this.tilt.target = 0;
    if (state === "look") {
      this.yaw.target = 0.5; this.yaw.value = 0.5;
    }
    if (state === "angry") { this.angerBurst = this.t; }
    if (state === "doze") { this.dozeAmount = 1; }
    if (state === "typing") { this.keyboardAmt.value = 1; }
    this.draw();
  };

  Pet.prototype.setTimeScale = function (s) { this.timeScale = s; };

  Pet.prototype.onStatus = function (fn) { this.statusListeners.push(fn); };

  Pet.prototype.emitStatus = function () {
    var s = this.status();
    for (var i = 0; i < this.statusListeners.length; i++) this.statusListeners[i](s);
  };

  Pet.prototype.status = function () {
    return {
      state: this.displayState(),
      mood: this.mood,
      streak: Math.max(0, this.streak),
      idle: Math.max(0, this.t - this.lastActivityT),
      keys: this.keysTotal,
      kpm: this.kpm()
    };
  };

  Pet.prototype.kpm = function () {
    var n = 0;
    for (var i = 0; i < this.kpmWindow.length; i++) if (this.t - this.kpmWindow[i] < 10) n++;
    return Math.round(n * 6);
  };

  // ---------------------------------------------------------------- state

  Pet.prototype.inHead = function (x, y) {
    var cx = this.w / 2 + this.leanX.value;
    var cy = this.cfg.baseline - this.cfg.petH * 0.86;
    var rx = this.cfg.petH * 0.27, ry = this.cfg.petH * 0.26;
    if (this.displayState() === "doze" && this.sleepSheet) {
      cx = this.w / 2;
      cy = this.cfg.baseline - this.cfg.petH * 0.77;
      rx = this.cfg.petH * 0.30; ry = this.cfg.petH * 0.24;
    } else if (this.displayState() === "tired" && this.tiredSheet) {
      cx = this.w / 2;
      cy = this.cfg.baseline - this.cfg.petH * 0.55;
      rx = this.cfg.petH * 0.30; ry = this.cfg.petH * 0.24;
    }
    var dx = (x - cx) / rx, dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  };

  Pet.prototype.inBody = function (x, y) {
    var cx = this.w / 2 + this.leanX.value;
    var cy = this.cfg.baseline - this.cfg.petH * 0.40;
    var rx = this.cfg.petH * 0.36, ry = this.cfg.petH * 0.48;
    if (this.displayState() === "doze" && this.sleepSheet) {
      cx = this.w / 2;
      cy = this.cfg.baseline - this.cfg.petH * 0.32;
      rx = this.cfg.petH * 0.42; ry = this.cfg.petH * 0.32;
    } else if (this.displayState() === "tired" && this.tiredSheet) {
      cx = this.w / 2;
      cy = this.cfg.baseline - this.cfg.petH * 0.30;
      rx = this.cfg.petH * 0.42; ry = this.cfg.petH * 0.34;
    }
    var dx = (x - cx) / rx, dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1;
  };

  Pet.prototype.displayState = function () {
    if (this.forceState) return this.forceState;
    if (this.click) {
      var e = this.t - this.click.start;
      if (e < 0.5) return "hop";
      if (e < this.cfg.clickHold) return "side";
      return "idle";
    }
    if (this.petting && this.petIntensity > 0.12) return "pet";
    if (this.mood === "tired") return "tired";
    if (this.mood === "angry") return "angry";
    if (this.dozeAmount > 0.25) return "doze";
    if (this.t - this.lastKeyT < 1.2) return "typing";
    if (this.lookHold > 0.1) return "look";
    return "idle";
  };

  // ---------------------------------------------------------------- update

  Pet.prototype.update = function (rawDt) {
    var c = this.cfg;
    var dt = Math.min(rawDt, 1 / 45);   // keep the springs stable
    this.t += dt;
    var t = this.t;

    // typing streak / mood
    if (this.streakStart !== null && t - this.lastKeyT > c.gap) {
      this.streakStart = null;
      this.streak = 0;
    } else if (this.streakStart !== null) {
      this.streak = t - this.streakStart;
    }

    if (this.streak >= c.angryAt) this.mood = "angry";
    else if (this.streak >= c.tiredAt) this.mood = "tired";
    else if (this.mood && t - this.lastKeyT > c.calmAfter) this.mood = null;
    if (this.mood && t - this.lastKeyT > c.calmAfter) {
      this.mood = null;
      this.streakStart = null;
      this.streak = 0;
    }

    // idle / doze
    var idle = t - this.lastActivityT;
    var wantDoze = idle > c.sleepAt && !this.mood && !this.click && !this.petting;
    this.dozeAmount = clamp(this.dozeAmount + (wantDoze ? dt * 0.9 : -dt * 3.2), 0, 1);

    // petting decay
    if (this.petBoostUntil && t < this.petBoostUntil) {
      this.petting = true;
      this.petIntensity = Math.max(this.petIntensity, 0.9);
      this.lastStrokeT = t;
    }
    if (t - this.lastStrokeT > 0.28) {
      this.petIntensity = Math.max(0, this.petIntensity - dt * 1.6);
      if (this.petIntensity < 0.05) this.petting = false;
    }

    // click timeline
    if (this.click) {
      var e = t - this.click.start;
      if (e < 0.5) {
        var k = e / 0.5;
        this.lift.target = -Math.sin(Math.PI * k) * 46;
        this.sy.target = 1 + Math.sin(Math.PI * k) * 0.10;
        this.sx.target = 1 - Math.sin(Math.PI * k) * 0.05;
        this.tilt.target = Math.sin(Math.PI * k) * -0.06;
      } else if (e < this.cfg.clickHold) {
        this.lift.target = 0;
        this.sy.target = 1;
        this.sx.target = 1;
        this.tilt.target = 0;
        this.leanX.target = Math.sin((e - 0.5) * 2.2) * 2;
      } else {
        this.leanX.target = 0;
        this.click = null;
      }
    } else {
      this.lift.target = 0;
      this.sy.target = 1;
      this.sx.target = 1;
      this.tilt.target = 0;
      this.leanX.target = 0;
    }

    // look at pointer: as soon as the cursor is near, keep turning with it
    var headX = this.w / 2 + this.leanX.value;
    var headY = c.baseline - c.petH * 0.86;
    var dx = (this.pointer.x - headX) / (c.petH * 1.5);
    var dy = (this.pointer.y - headY) / (c.petH * 1.4);
    var dist = Math.hypot(this.pointer.x - headX, this.pointer.y - headY);
    var R = c.petH * 3.4;
    if (dist < R) this.nearHold = true;
    else if (dist > R * 1.18) this.nearHold = false;
    var near = this.nearHold;
    var targetYaw = near ? clamp(dx * 1.35, -1, 1) : 0;
    if (Math.abs(targetYaw) < 0.08) targetYaw = 0;
    var targetPitch = near ? clamp(dy * 1.2, -0.8, 0.9) : 0;
    if (this.mood || this.dozeAmount > 0.4 || this.petting) { targetYaw = 0; targetPitch = 0; }
    if (this.click) { targetYaw = 0.15; targetPitch = 0; }
    this.yaw.target = targetYaw;
    this.pitch.target = targetPitch;
    var lookWanted = near && !this.mood && !this.petting && !this.click && this.dozeAmount < 0.4;
    if (lookWanted) this.lookHold = Math.max(this.lookHold, Math.abs(targetYaw));
    else this.lookHold = Math.max(0, this.lookHold - dt * 3);

    // body dynamics
    var dsBody = this.displayState();
    if (dsBody === "typing") {
      this.sy.target = 1 - 0.012 + Math.sin(t * 9) * 0.012;
      this.tilt.target = Math.sin(t * 4.5) * 0.012;
    }
    if (this.displayState() === "doze") {
      this.sy.target = 1;
      this.sx.target = 1;
      this.tilt.target = 0.018;
    }
    if (this.displayState() === "tired") {
      this.sy.target = 1;
      this.sx.target = 1;
      this.tilt.target = 0.018;
    }
    if (this.displayState() === "angry") {
      this.shake = 1;
      this.tilt.target = Math.sin(t * 22) * 0.006;
      this.leanX.kick((Math.random() - 0.5) * 40);
    } else {
      this.shake = Math.max(0, this.shake - dt * 3);
    }
    if (this.displayState() === "pet") {
      this.sy.target = 1 + Math.sin(t * 1.4) * 0.006;
      this.tilt.target = Math.sin(t * 0.85) * 0.020;
      this.sx.target = 1;
    }

    this.keyboardAmt.target = this.displayState() === "typing" ? 1 : 0;
    this.keyboardAmt.step(dt);
    this.yaw.step(dt); this.pitch.step(dt);
    this.lift.step(dt); this.sx.step(dt); this.sy.step(dt);
    this.tilt.step(dt); this.leanX.step(dt);

    // particles
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy -= p.grav * dt;
      if (p.age > p.life) this.particles.splice(i, 1);
    }
    if (this.mood === "angry" && Math.random() < dt * 3) this.spawnSteam();
    if (this.mood === "angry" && this.streak >= this.cfg.angryAt && t - this.lastKeyT < 1.2 && t - this.angerBurst > 9) {
      this.angerBurst = t;
    }
    if (this.dozeAmount > 0.6 && Math.random() < dt * 0.8) this.spawnZ();
    if (this.petting && Math.random() < dt * 6) this.spawnSparkle();
    if (this.petting && Math.random() < dt * 2.2) this.spawnHeart();

    this.flash = Math.max(0, this.flash - dt * 2.5);
    var st = this.displayState();
    if (st !== this.lastState) {
      if (st === "angry") this.flash = 1;
      this.lastState = st;
      this.emitStatus();
    }
  };

  // ---------------------------------------------------------------- particles

  Pet.prototype.spawnKeycap = function (label, t) {
    if (this.particles.length > 40) return;
    var x = this.w / 2 + (Math.random() - 0.5) * 110;
    var y = this.cfg.baseline - this.cfg.petH * 0.56;
    this.particles.push({
      kind: "key", label: (label || "·").toUpperCase().slice(0, 1),
      x: x, y: y, vx: (Math.random() - 0.5) * 40, vy: -(50 + Math.random() * 40),
      grav: 0, age: 0, life: 0.9, rot: (Math.random() - 0.5) * 0.3
    });
  };

  Pet.prototype.spawnZ = function () {
    var zx = this.w / 2 + 40, zy = this.cfg.baseline - this.cfg.petH * 0.75;
    if (this.sleepSheet) { zx = this.w / 2 + this.cfg.petH * 0.12; zy = this.cfg.baseline - this.cfg.petH * 0.74; }
    this.particles.push({
      kind: "z", x: zx, y: zy,
      vx: 12, vy: -26, grav: 0, age: 0, life: 2.4, size: 12
    });
  };

  Pet.prototype.spawnHeart = function () {
    var x = this.w / 2 + (Math.random() - 0.5) * 70;
    this.particles.push({
      kind: "heart", x: x, y: this.cfg.baseline - this.cfg.petH * 0.9,
      vx: (Math.random() - 0.5) * 20, vy: -30, grav: 0, age: 0, life: 1.1
    });
  };

  Pet.prototype.spawnSparkle = function () {
    this.particles.push({
      kind: "spark", x: this.w / 2 + (Math.random() - 0.5) * 110,
      y: this.cfg.baseline - this.cfg.petH * (0.55 + Math.random() * 0.4),
      vx: (Math.random() - 0.5) * 18, vy: -18, grav: 0, age: 0, life: 0.6
    });
  };

  Pet.prototype.spawnSteam = function () {
    var side = Math.random() < 0.5 ? -1 : 1;
    this.particles.push({
      kind: "steam", x: this.w / 2 + side * this.cfg.petH * 0.26,
      y: this.cfg.baseline - (this.angrySheet ? this.cfg.petH * 0.80 : this.cfg.petH * 0.92),
      vx: side * 10, vy: -22, grav: 0, age: 0, life: 0.9, size: 8 + Math.random() * 6
    });
  };

  Pet.prototype.spawnBubble = function (text) {
    this.particles.push({
      kind: "bubble", text: text, x: this.w / 2 + 56,
      y: this.cfg.baseline - this.cfg.petH * 0.95,
      vx: 0, vy: -8, grav: 0, age: 0, life: 1.2
    });
  };

  // ---------------------------------------------------------------- draw

  Pet.prototype.frame = function (row, col) {
    var s = this.cfg.petH / SHEET.charH;
    var dw = SHEET.fw * s, dh = SHEET.fh * s;
    return {
      img: this.sheet, sx: col * SHEET.fw, sy: row * SHEET.fh, sw: SHEET.fw, sh: SHEET.fh,
      dw: dw, dh: dh, dx: -dw / 2, dy: -(SHEET.feet) * s
    };
  };

  Pet.prototype.moodFrame = function (sheet, i) {
    var s = this.cfg.petH / SHEET.charH;
    var dw = SHEET.fw * s, dh = SHEET.fh * s;
    return { img: sheet, sx: i * SHEET.fw, sy: 0, sw: SHEET.fw, sh: SHEET.fh,
             dw: dw, dh: dh, dx: -dw / 2, dy: -(SHEET.feet) * s };
  };

  Pet.prototype.sleepFrame = function (i) {
    var s = this.cfg.petH / SHEET.charH;
    var dw = SHEET.fw * s, dh = SHEET.fh * s;
    return {
      img: this.sleepSheet, sx: i * SHEET.fw, sy: 0, sw: SHEET.fw, sh: SHEET.fh,
      dw: dw, dh: dh, dx: -dw / 2, dy: -(SHEET.feet) * s
    };
  };

  Pet.prototype.typingFrame = function (i) {
    var s = this.cfg.petH / SHEET.charH;
    var dw = SHEET.fw * s, dh = SHEET.fh * s;
    return {
      img: this.typingSheet, sx: i * SHEET.fw, sy: 0, sw: SHEET.fw, sh: SHEET.fh,
      dw: dw, dh: dh, dx: -dw / 2, dy: -(SHEET.feet) * s
    };
  };

  Pet.prototype.still = function (img) {
    if (!img) return null;
    var s = this.cfg.petH / img.height;
    var dw = img.width * s;
    return { img: img, sx: 0, sy: 0, sw: img.width, sh: img.height, dw: dw, dh: this.cfg.petH, dx: -dw / 2, dy: -this.cfg.petH };
  };

  Pet.prototype.pickPose = function () {
    var st = this.displayState(), t = this.t;
    var loop = function (row, count, fps, phase) {
      var i = Math.floor((t * fps + (phase || 0))) % count;
      return this.frame(row, i);
    }.bind(this);

    switch (st) {
      case "typing": {
        if (this.typingSheet) return this.typingFrame(Math.floor(t * 14) % 24);
        var seq = [1, 2, 3, 4, 3, 2];
        var i = Math.floor(t * 11) % seq.length;
        var f0 = this.frame(ROW.paws, seq[i]);
        f0.col = seq[i];
        return f0;
      }
      case "pet":
        return this.frame(ROW.idle, 2);
      case "doze":
        if (this.sleepSheet) return this.sleepFrame(Math.floor(t * 9) % 20);
        return this.frame(ROW.sleepy, 4);
      case "tired":
        if (this.tiredSheet) return this.moodFrame(this.tiredSheet, Math.floor(t * 9) % 24);
        return this.still(this.assets.stills.tired);
      case "angry":
        if (this.angrySheet) return this.moodFrame(this.angrySheet, Math.floor(t * 14) % 20);
        return this.frame(ROW.grumpy, 2);
      case "hop":
        return this.still(this.assets.stills.hype);
      case "side":
        return this.still(this.assets.stills.side);
      case "look": {
        var y = clamp(Math.abs(this.yaw.value), 0, 1);
        var f2 = this.frame(ROW.look, Math.round(y * 5));
        f2.mirror = this.yaw.value < 0;
        return f2;
      }
      default:
        return loop(ROW.idle, 7, 3.2);
    }
  };

  Pet.prototype.draw = function () {
    var ctx = this.ctx, c = this.cfg;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.w, this.h);

    var st = this.displayState();
    var pose = this.pickPose();
    if (!pose || (!pose.img && !pose.layers)) pose = this.frame(ROW.idle, 0);

    // shake for anger
    var sh = st === "angry" ? 2.2 : 0.4 * this.shake;
    var shx = (Math.random() - 0.5) * sh * 2;
    var shy = (Math.random() - 0.5) * sh;

    // ground shadow
    var lift = this.lift.value;
    var shadowScale = clamp(1 - Math.abs(lift) / 160, 0.4, 1);
    ctx.save();
    ctx.globalAlpha = 0.16 * shadowScale;
    ctx.fillStyle = "#1b1710";
    ctx.beginPath();
    var sw = (this.displayState() === "doze" && this.sleepSheet) ? 0.44 : 0.33;
    var shh = (this.displayState() === "doze" && this.sleepSheet) ? 0.045 : 0.055;
    ctx.ellipse(this.w / 2 + this.leanX.value, c.baseline - 2, c.petH * sw * shadowScale, c.petH * shh * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // character
    ctx.save();
    ctx.translate(this.w / 2 + this.leanX.value + shx, c.baseline + lift + shy + this.pitch.value * c.petH * 0.018);
    ctx.rotate(this.tilt.value + this.pitch.value * 0.012 + this.yaw.value * 0.022);
    ctx.scale(this.sx.value, this.sy.value);

    var layers = pose.layers || [{ f: pose, a: 1 }];
    for (var li = 0; li < layers.length; li++) {
      var L = layers[li];
      var f = L.f;
      if (!f || !f.img || L.a <= 0.004) continue;
      ctx.save();
      ctx.globalAlpha = L.a;
      if (f.mirror) ctx.scale(-1, 1);
      ctx.drawImage(f.img, f.sx, f.sy, f.sw, f.sh, f.dx, f.dy, f.dw, f.dh);
      ctx.restore();
    }

    var kb = this.keyboardAmt.value;
    if (kb > 0.02 && !this.typingSheet) this.drawKeyboard(ctx, kb);
    ctx.restore();

    // angry burst overlay (head lunge)
    if (st === "angry" && !this.angrySheet) {
      var e = this.t - this.angerBurst;
      if (e < 1.1) this.drawAngryBurst(ctx, e);
    }

    this.drawAngerMarks(ctx);
    this.drawParticles(ctx);
    ctx.restore();
  };


  Pet.prototype.drawKeyboard = function (ctx, amt) {
    var H = this.cfg.petH;
    var w = H * (this.cfg.kbW || 0.46), h = H * (this.cfg.kbH || 0.19);
    var cx = 0, cy = -H * (this.cfg.kbY || 0.43);
    var r = H * 0.028;
    var pressed = (this.t - this.keyFlashAt < 0.16) ? this.keyFlashIdx : -1;
    var pressK = clamp(1 - (this.t - this.keyFlashAt) / 0.16, 0, 1);

    ctx.save();
    ctx.globalAlpha = amt;
    ctx.translate(cx, cy + pressK * H * 0.006);
    ctx.rotate(-0.045);
    ctx.scale(1, 1);

    // cast shadow
    ctx.save();
    ctx.globalAlpha = amt * 0.18;
    ctx.fillStyle = "#3a2c12";
    ctx.beginPath();
    ctx.ellipse(0, h * 0.62, w * 0.46, h * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // slab
    var g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, "#fffaf0");
    g.addColorStop(0.55, "#f7e9cc");
    g.addColorStop(1, "#e7d3ac");
    this.roundRect(ctx, -w / 2, -h / 2, w, h, r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = Math.max(1, H * 0.004);
    ctx.strokeStyle = "rgba(150, 116, 64, .55)";
    ctx.stroke();

    // top edge hint
    ctx.save();
    this.roundRect(ctx, -w / 2, -h / 2, w, h * 0.30, r);
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,.55)";
    ctx.fillRect(-w / 2, -h / 2, w, h * 0.30);
    ctx.restore();

    // key grid: 3 rows x 9 keys + spacebar row
    var pad = w * 0.045;
    var gap = w * 0.012;
    var cols = 9, rows = 3;
    var kw = (w - pad * 2 - gap * (cols - 1)) / cols;
    var kh = (h - pad * 2 - gap * (rows - 1)) * 0.72 / rows;
    var top = -h / 2 + pad;
    var idx = 0;
    for (var ry = 0; ry < rows; ry++) {
      for (var rx = 0; rx < cols; rx++) {
        var kx = -w / 2 + pad + rx * (kw + gap);
        var ky = top + ry * (kh + gap);
        var isPressed = idx === pressed;
        var off = isPressed ? kh * 0.08 * pressK : 0;
        this.roundRect(ctx, kx, ky + off, kw, kh, kh * 0.22);
        ctx.fillStyle = isPressed ? "#ffd15c" : "#fffdf6";
        ctx.fill();
        ctx.strokeStyle = isPressed ? "rgba(214,150,24,.9)" : "rgba(176,150,106,.42)";
        ctx.stroke();
        idx++;
      }
    }

    // spacebar row
    var sbW = w * 0.46, sbH = kh * 0.9;
    var sbY = h / 2 - pad - sbH;
    this.roundRect(ctx, -sbW / 2, sbY, sbW, sbH, sbH * 0.24);
    ctx.fillStyle = (pressed === 27) ? "#ffd15c" : "#fffdf6";
    ctx.fill();
    ctx.strokeStyle = "rgba(176,150,106,.42)";
    ctx.stroke();
    var sideW = kw * 1.6;
    this.roundRect(ctx, -w / 2 + pad, sbY, sideW, sbH, sbH * 0.24);
    ctx.fillStyle = "#fffdf6";
    ctx.fill(); ctx.stroke();
    this.roundRect(ctx, w / 2 - pad - sideW * 1.4, sbY, sideW * 1.4, sbH, sbH * 0.24);
    ctx.fillStyle = "#fffdf6";
    ctx.fill(); ctx.stroke();

    // warm glow when a key fires
    if (pressed >= 0) {
      ctx.save();
      ctx.globalAlpha = amt * 0.22 * pressK;
      ctx.fillStyle = "#ffca3a";
      this.roundRect(ctx, -w / 2, -h / 2, w, h, r);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  };

  Pet.prototype.drawAngryBurst = function (ctx, e) {
    var img = (this.assets.stills && (this.assets.stills.angryHead || this.assets.stills.angry)) || null;
    if (!img) return;
    var fade = e < 0.7 ? 1 : clamp(1 - (e - 0.7) / 0.4, 0, 1);
    if (fade <= 0) return;
    var k = clamp(e / 0.2, 0, 1);
    var pop = lerp(0.55, 1.06, easeOut(k));
    var size = this.cfg.petH * 0.86 * pop;
    var hgt = size * (img.height / img.width);
    var cx = this.w / 2 + 4;
    var cy = this.cfg.baseline - this.cfg.petH * 0.78;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(e * 42) * 0.025);
    ctx.drawImage(img, -size / 2, -hgt / 2, size, hgt);
    ctx.restore();
  };

  Pet.prototype.drawAngerMarks = function (ctx) {
    if (this.displayState() !== "angry") return;
    var t = this.t;
    var cx = this.w / 2 + this.cfg.petH * 0.26;
    var cy = this.cfg.baseline - (this.angrySheet ? this.cfg.petH * 0.78 : this.cfg.petH * 0.92);
    var pulse = 1 + Math.sin(t * 8) * 0.10;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = Math.round(this.cfg.petH * 0.085 * pulse) +
      'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.fillText("💢", cx, cy);
    ctx.font = Math.round(this.cfg.petH * 0.060 * pulse) +
      'px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.fillText("💢", cx + this.cfg.petH * 0.09, cy + this.cfg.petH * 0.06);
    ctx.restore();
  };

  Pet.prototype.drawParticles = function (ctx) {
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var a = clamp(1 - p.age / p.life, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      if (p.kind === "key") {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        this.roundRect(ctx, -9, -10, 18, 20, 5);
        ctx.fill();
        ctx.fillStyle = "#6b5a3a";
        ctx.font = "600 11px -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(p.label, 0, 1);
      } else if (p.kind === "z") {
        ctx.fillStyle = "#5b6b7a";
        ctx.font = "600 " + (p.size + p.age * 6) + "px -apple-system, sans-serif";
        ctx.fillText("z", p.x, p.y);
      } else if (p.kind === "heart") {
        this.heart(ctx, p.x, p.y, 7 + p.age * 3, "#ff7a8a");
      } else if (p.kind === "spark") {
        ctx.fillStyle = "#ffd76a";
        this.star(ctx, p.x, p.y, 4 + (1 - a) * 3);
      } else if (p.kind === "steam") {
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + p.age * 10, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "bubble") {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        this.roundRect(ctx, p.x - 14, p.y - 16, 28, 28, 14);
        ctx.fill();
        ctx.fillStyle = "#ff6b4a";
        ctx.font = "700 16px -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(p.text, p.x, p.y + 6);
      }
      ctx.restore();
    }
  };

  Pet.prototype.roundRect = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  Pet.prototype.heart = function (ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s / 10, s / 10);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-8, -3, -5, -9, 0, -4);
    ctx.bezierCurveTo(5, -9, 8, -3, 0, 4);
    ctx.fill();
    ctx.restore();
  };

  Pet.prototype.star = function (ctx, x, y, r) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var ang = Math.PI / 4 * i;
      var rr = i % 2 ? r * 0.4 : r;
      ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
    }
    ctx.closePath();
    ctx.fill();
  };

  // ---------------------------------------------------------------- loop

  Pet.prototype.advance = function (simDt) {
    var left = isFinite(simDt) ? simDt : 0;
    var guard = 0;
    while (left > 0.0001 && guard++ < 60) {
      var d = Math.min(1 / 60, left);
      this.update(d);
      left -= d;
    }
    this.sanitize();
  };

  Pet.prototype.sanitize = function () {
    var springs = [this.lift, this.sx, this.sy, this.tilt, this.leanX,
                   this.yaw, this.pitch, this.keyboardAmt];
    for (var i = 0; i < springs.length; i++) {
      var sp = springs[i];
      if (!isFinite(sp.value)) { sp.value = sp.target; sp.vel = 0; }
      if (!isFinite(sp.vel)) sp.vel = 0;
    }
    if (!isFinite(this.t)) this.t = 0;
    if (!isFinite(this.streak)) this.streak = 0;
    if (!isFinite(this.petIntensity)) this.petIntensity = 0;
    if (!isFinite(this.dozeAmount)) this.dozeAmount = 0;
  };

  Pet.prototype.start = function () {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    var self = this;
    var tick = function (now) {
      if (!self.running) return;
      var dt = (now - self.lastFrame) / 1000;
      self.lastFrame = now;
      dt = clamp(dt, 0.001, 0.05);
      try { self.advance(dt * self.timeScale); self.draw(); } catch (err) { console.error(err); }
      self.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  };

  Pet.prototype.stop = function () {
    this.running = false;
    cancelAnimationFrame(this.raf);
  };

  global.NaiFrogPet = Pet;
  global.NaiFrogConfig = CFG;
  if (typeof module !== "undefined" && module.exports) module.exports = Pet;
})(typeof window !== "undefined" ? window : globalThis);
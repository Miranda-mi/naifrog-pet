// Headless state-machine test: stub canvas, simulate typing/idle/click/pet.
const Pet = require("../src/pet.js");

function stubCtx() {
  const noop = () => {};
  return new Proxy({}, {
    get: (t, k) => {
      if (k === "canvas") return {};
      if (k === "measureText") return () => ({ width: 10 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop: noop });
      return noop;
    },
    set: () => true
  });
}
const canvas = { width: 0, height: 0, style: {}, getContext: stubCtx };
global.devicePixelRatio = 2;
global.performance = { now: () => Date.now() };

const pet = new Pet(canvas, { sheet: null, stills: {} }, {});
pet.resize(340, 300);

function step(seconds, fn) {
  const dt = 1 / 60;
  for (let i = 0; i < seconds / dt; i++) {
    fn && fn(pet.t);
    pet.update(dt);
    pet.draw();
  }
}
const results = [];
function check(name, cond, extra) {
  results.push((cond ? "PASS " : "FAIL ") + name + (extra ? "  [" + extra + "]" : ""));
}

// 1. continuous typing -> tired at 5s
step(5.5, () => pet.feedKey("a"));
check("typing 5s -> tired", pet.displayState() === "tired", "state=" + pet.displayState() + " streak=" + pet.streak.toFixed(1));

// 2. keep typing -> angry at 10s
step(5, () => pet.feedKey("a"));
check("typing 10s -> angry", pet.displayState() === "angry", "state=" + pet.displayState() + " streak=" + pet.streak.toFixed(1));

// 3. stop 3s -> streak resets, mood holds until 8s, then idle
step(3.2);
check("3s pause resets streak", pet.streak === 0, "streak=" + pet.streak);
pet.update(0.016);
check("still angry at 3.2s pause", pet.displayState() === "angry", "state=" + pet.displayState());
step(5);
check("8s pause -> idle", pet.displayState() === "idle", "state=" + pet.displayState());

// 4. idle 45s -> doze
step(46);
check("idle 45s -> doze", pet.displayState() === "doze", "state=" + pet.displayState() + " doze=" + pet.dozeAmount.toFixed(2));

// 5. click -> hop -> side -> idle
pet.pointerDown(pet.w / 2, pet.cfg.baseline - pet.cfg.petH * 0.4);
pet.update(0.016);
check("click -> hop", pet.displayState() === "hop", "state=" + pet.displayState());
step(0.6);
check("after 0.6s -> side", pet.displayState() === "side", "state=" + pet.displayState());
step(2.2);
check("after 2.8s -> idle", pet.displayState() === "idle", "state=" + pet.displayState());

// 6. petting -> pet state
pet.forcePet(1.2);
pet.update(0.016);
check("forcePet -> pet", pet.displayState() === "pet", "state=" + pet.displayState());
step(2);
check("pet fades", pet.displayState() !== "pet", "state=" + pet.displayState());

// 7. look
pet.setPointer(pet.w - 10, 60, true);
step(0.6);
check("pointer right -> look", pet.displayState() === "look", "state=" + pet.displayState() + " yaw=" + pet.yaw.value.toFixed(2));

// 7b. click on the head = pet, then fades
pet.force(null);
step(1);
var headY = pet.cfg.baseline - pet.cfg.petH * 0.86;
var rr = pet.pointerDown(pet.w / 2, headY);
pet.update(0.016);
check("click head -> pet", rr === "pet" && pet.displayState() === "pet", "ret=" + rr + " state=" + pet.displayState());
step(3.4);
check("head pet fades after ~2.4s", pet.displayState() !== "pet", "state=" + pet.displayState());

// 7c. sleeping pet: head hit zone follows the lying pose
pet.sleepSheet = pet.sleepSheet || true;
pet.force("doze"); pet.update(0.016);
var sx = pet.w / 2;
var sy = pet.cfg.baseline - pet.cfg.petH * 0.77;
check("sleep head hit zone", pet.inHead(sx, sy), "x=" + Math.round(sx) + " y=" + Math.round(sy));
pet.force(null);

// 8. click while typing = nudge, no hop
step(30); // idle grows again but we type
pet.feedKey("x");
const r = pet.pointerDown(pet.w / 2, pet.cfg.baseline - pet.cfg.petH * 0.4);
check("click while typing -> nudge", r === "nudge" && !pet.click, "ret=" + r);

console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL"));
process.exit(failed.length ? 1 : 0);
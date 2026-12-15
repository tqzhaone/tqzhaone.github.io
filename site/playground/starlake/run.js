// The lake is one unit wide. Drops use elapsed time to stay on course through a resize.
class LakeRun {
  constructor(onEvent, random = Math.random) {
    this.onEvent = onEvent;
    this.random = random;
    this.elapsed = 0;
    this.x = this.target = 0.5;
    this.vx = 0;
    this.hearts = 3;
    this.score = this.stars = this.chain = 0;
    this.shield = false;
    this.safeUntil = 0;
    this.drops = [];
    this.landing = 2.35;
    this.serial = 0;
    this.lastX = 0.5;
    this.outcome = null;
  }

  layout(width, height) {
    this.boat = Math.max(62, Math.min(160, width * 0.197, height * 0.18));
    this.radius = Math.max(13, Math.min(28, width * 0.038, height * 0.031));
    this.margin = this.boat * 0.43 / width;
    this.scoreRange = (this.boat * 0.49 + this.radius * 0.55) / width;
    this.iceRange = (this.boat * 0.34 + this.radius * 0.20) / width;
    this.x = this.clamp(this.x);
    this.target = this.clamp(this.target);
  }
  clamp(x) { return Math.min(1 - this.margin, Math.max(this.margin, x)); }

  // Space adjacent catches apart in time. The first four gold stars teach steering.
  schedule() {
    const i = this.serial++;
    const phase = this.landing / 60;
    const type = i % 17 === 6 ? "shield" :
      i >= 4 && (i % 4 === 0 || (phase > 0.68 && i % 8 === 2)) ? "ice" : "star";
    let x = [0.5, 0.32, 0.53, 0.73, 0.34, 0.57, 0.41][i];
    if (x === undefined) {
      for (let k = 0; k < 12; k++) {
        x = 0.105 + 0.79 * this.random();
        const dx = Math.abs(x - this.lastX);
        if (dx > 0.14 && dx < 0.55) break;
      }
    }
    this.lastX = x;
    this.drops.push({
      type, x, end: this.landing, duration: 2.32 - phase * 0.94,
      sway: (this.random() - 0.5) * 0.085, angle: this.random() * 6.28
    });
    this.landing += 0.94 - phase * 0.51 + (this.random() - 0.5) * 0.09;
  }

  resolve(drop) {
    const {type, x} = drop;
    const ice = type === "ice";
    const caught = Math.abs(x - this.x) <= (ice ? this.iceRange : this.scoreRange);
    if (!caught || (ice && this.elapsed < this.safeUntil)) {
      if (type === "star") this.chain = 0;
      this.onEvent("miss", drop, 0);
      return;
    }
    let effect = type, points = 0;
    if (ice) {
      if (this.shield) {
        this.shield = false;
        effect = "block";
      } else {
        this.hearts--;
        this.chain = 0;
        effect = "hurt";
      }
      this.safeUntil = this.elapsed + 1.3;
    } else if (type === "shield") {
      if (this.shield) points = 20;
      this.shield = true;
    } else {
      this.stars++;
      this.chain++;
      points = this.chain >= 10 ? 30 : this.chain >= 5 ? 20 : 10;
    }
    this.score += points;
    this.onEvent(effect, drop, points);
  }

  step(dt, steer) {
    if (this.outcome) return;
    // Small physics steps give equivalent contact and steering at 30 or 120 Hz.
    while (dt > 0 && !this.outcome) {
      const h = Math.min(dt, 1 / 120);
      dt -= h;
      this.elapsed = Math.min(60, this.elapsed + h);
      const speed = steer ? 0.98 * steer : Math.max(-1.48, Math.min(1.48, (this.target-this.x) * 19));
      this.vx += (speed - this.vx) * (1 - Math.exp(-h * 28));
      this.x = this.clamp(this.x + h * this.vx);
      if (steer) this.target = this.x;
      while (this.landing < 59.9 && this.landing - (2.32 - this.landing / 60 * 0.94) <= this.elapsed) this.schedule();
      if (this.drops.length && this.elapsed >= this.drops[0].end) this.resolve(this.drops.shift());
      if (!this.hearts || this.elapsed >= 60) {
        this.outcome = this.hearts && this.stars >= 20 ? "won" : "over";
      }
    }
  }
}

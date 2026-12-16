(function () {
  "use strict";

  // Frequency, peak amplitude, attack and exponential time constant (seconds).
  // Slightly split modes produce a slow, uneven beating as the bronze rings.
  const bronze = [
    [94.10, .202, .041, 3.06], [94.57, .117, .050, 2.69],
    [187.2, .113, .025, 1.54], [188.1, .047, .029, 1.36],
    [237.9, .096, .016, 2.14], [238.6, .050, .022, 1.85],
    [319.3, .046, .015, .79],  [417.8, .058, .010, 1.03],
    [419.3, .026, .014, .89],  [575.4, .034, .009, .73],
    [731.6, .029, .006, .55],  [932.1, .032, .005, .43],
    [1164, .020, .004, .26],   [1497, .017, .003, .23],
    [1981, .012, .002, .16],   [2547, .006, .002, .093],
    [3253, .003, .002, .055]
  ];

  function noise(seed) {
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
  }

  // Short wooden contact, with a soft low knock and a band of grain noise.
  function wood(ctx) {
    const rate = ctx.sampleRate, b = ctx.createBuffer(1, Math.ceil(rate * .24), rate);
    const data = b.getChannelData(0), random = noise(49701);
    let grain = 0, body = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, phase = 2 * Math.PI * t;
      grain += Math.min(.94, 13000 / rate) * (random() - grain);
      body += (1700 / rate) * (grain - body);
      data[i] = (1 - Math.exp(-950 * t)) * (
        .21 * Math.sin(phase * 74 + 7 * (1 - Math.exp(-69 * t))) * Math.exp(-29 * t) +
        .10 * Math.sin(phase * 281) * Math.exp(-54 * t) +
        .05 * Math.sin(phase * 612) * Math.exp(-90 * t) +
        .34 * (grain - body) * Math.exp(-88 * t));
    }
    return b;
  }

  // Early courtyard reflections, then quieter, wider returns from the valley.
  function valley(ctx) {
    const rate = ctx.sampleRate, b = ctx.createBuffer(2, Math.ceil(rate * 2.75), rate);
    const reflections = [
      [.029, .041, .071], [.083, .069, .054], [.141, .164, .047],
      [.364, .395, .124], [.721, .671, .085], [1.15, 1.23, .054], [1.73, 1.62, .026]
    ];
    for (let ch = 0; ch < 2; ch++) {
      const data = b.getChannelData(ch), random = noise(371 + ch * 191);
      const scale = .0027 * Math.sqrt(44100 / rate);
      for (let i = Math.ceil(rate * .035); i < data.length; i++) {
        const t = i / rate;
        data[i] = random() * scale * Math.exp(-1.52 * t) * Math.min(1, (t - .035) * 35, (2.75 - t) * 8);
      }
      for (const tap of reflections) data[Math.round(tap[ch] * rate)] += tap[2];
    }
    return b;
  }

  window.makeTempleBell = function () {
    let ctx, output, echoes, contact, last, previous, muted = false, done = false;

    function setup() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      output = ctx.createGain();
      output.gain.value = .91;
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = Float32Array.from({length: 2049}, (_, i) => {
        const x = i / 1024 - 1, a = Math.abs(x);
        return a <= .55 ? x : Math.sign(x) * (.55 + .28 * Math.tanh((a - .55) / .28));
      });
      output.connect(ceiling);
      ceiling.connect(ctx.destination);
      echoes = ctx.createBiquadFilter();
      echoes.type = "lowpass";
      echoes.frequency.value = 1450;
      echoes.Q.value = -.8;
      const room = ctx.createConvolver();
      room.normalize = false;
      room.buffer = valley(ctx);
      echoes.connect(room);
      room.connect(output);
      contact = wood(ctx);
    }

    function strike() {
      if (done || muted) return false;
      try {
        if (!ctx) setup();
        if (!ctx || !contact) return false;
        if (ctx.state !== "running" && ctx.resume) {
          const ready = ctx.resume();
          if (ready && ready.catch) ready.catch(() => {});
        }
        const now = ctx.currentTime;
        if (last !== undefined && now - last < .085) return false;
        last = now;
        // A new blow partly damps the previous vibration without cutting it off.
        if (previous) previous.gain.setTargetAtTime(.17, now, .052);
        const start = now + .006, mix = ctx.createGain(), direct = ctx.createGain();
        previous = mix;
        mix.connect(direct);
        direct.connect(output);
        mix.connect(echoes);
        direct.gain.setValueAtTime(1, start);
        direct.gain.exponentialRampToValueAtTime(.68, start + .63);
        direct.gain.exponentialRampToValueAtTime(.28, start + 2.45);
        direct.gain.exponentialRampToValueAtTime(.055, start + 9.8);
        const hit = ctx.createBufferSource();
        hit.buffer = contact;
        hit.connect(mix);
        hit.start(start);
        bronze.forEach(([hz, amp, rise, tau], i) => {
          const wave = ctx.createOscillator(), env = ctx.createGain();
          const t = start + .001 + ((i * 47) % 13) * .00037;
          const tail = Math.min(10.25, tau * 7.7);
          wave.frequency.setValueAtTime(hz * 1.002, t);
          wave.frequency.setTargetAtTime(hz, t, .065);
          env.gain.setValueAtTime(0, t);
          env.gain.linearRampToValueAtTime(amp, t + rise);
          env.gain.exponentialRampToValueAtTime(amp * Math.exp(-tail / tau), t + rise + tail);
          env.gain.linearRampToValueAtTime(0, t + rise + tail + .32);
          wave.connect(env);
          env.connect(mix);
          wave.start(t);
          wave.stop(t + rise + tail + .34);
        });
        return true;
      } catch (_) {
        // Visual interactions must still work when an embed disallows audio.
        return false;
      }
    }
    function setMuted(flag) {
      muted = !!flag;
      if (output && !done) output.gain.setTargetAtTime(muted ? 0 : .91, ctx.currentTime, .013);
    }
    function dispose() {
      done = true;
      if (output) output.disconnect();
      if (ctx && ctx.close && ctx.state !== "closed") {
        const closing = ctx.close();
        if (closing && closing.catch) closing.catch(() => {});
      }
      ctx = output = echoes = contact = previous = null;
    }
    return {strike, setMuted, dispose};
  };
}());

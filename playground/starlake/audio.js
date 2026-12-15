// A pentatonic chime for the lake. Audio is only opened by a user gesture.
(() => {
  "use strict";

  const scale = [0, 2, 4, 7, 9]; // D major pentatonic, starting at D3
  const pitch = n => 440 * 2 ** ((scale[n % 5] + 12 * Math.floor(n / 5) - 19) / 12);
  let ctx, bus;

  function enable(on) {
    if (!on) {
      // Discard the whole signal path so old notes and echoes cannot return on unmute.
      if (bus) bus.output.disconnect();
      bus = null;
      return;
    }
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!ctx || ctx.state === "closed") {
        ctx = new Audio();
        bus = null;
      }
      if (!bus) {
        const input = ctx.createGain();
        const output = ctx.createGain();
        const delay = ctx.createDelay();
        const echo = ctx.createGain();
        output.gain.value = 0.105;
        delay.delayTime.value = 0.137;
        echo.gain.value = 0.16;
        input.connect(output);
        input.connect(delay);
        delay.connect(echo);
        echo.connect(output);
        output.connect(ctx.destination);
        bus = { input, output };
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch {
      // Some embedded browsers block Web Audio.
      bus = null;
    }
  }

  function tone(at, hz, level, length, endHz = hz) {
    const wave = ctx.createOscillator();
    const env = ctx.createGain();
    wave.frequency.setValueAtTime(hz, at);
    if (endHz !== hz) wave.frequency.exponentialRampToValueAtTime(endHz, at + length * 0.52);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + 0.007);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    wave.connect(env);
    env.connect(bus.input);
    wave.start(at);
    wave.stop(at + length);
  }

  function play(event, combo = 1) {
    if (!bus || ctx.state !== "running") return;
    const now = ctx.currentTime;
    const bell = (n, offset, length, volume) => {
      const hz = pitch(n);
      const level = volume * Math.min(1, Math.sqrt(500 / hz));
      tone(now + offset, hz, level, length);
      // A slightly stretched, short-lived partial gives the note a glassy attack.
      tone(now + offset, hz * 2.007, level * 0.21, length * 0.48);
    };
    switch (event) {
      case "start":
        [5, 8, 10].forEach((n, i) => bell(n, i * 0.095, 0.57, 0.72));
        break;
      case "star":
        bell(7 + Math.max(1, Math.min(7, Math.floor(combo) || 1)), 0, 0.44, 0.86);
        break;
      case "shield":
        [6, 9, 11, 13].forEach((n, i) => bell(n, i * 0.048, 0.62, 0.58));
        break;
      case "block":
        bell(12, 0, 0.24, 0.66);
        bell(8, 0.06, 0.36, 0.78);
        break;
      case "hurt":
        tone(now, pitch(5), 0.72, 0.25, pitch(0));
        tone(now + 0.04, pitch(3), 0.89, 0.39, 110);
        break;
      case "over":
        [7, 6, 3, 0].forEach((n, i) => bell(n, i * 0.145, 0.72, 0.73));
        break;
      case "win":
        [5, 7, 8, 9, 10, 13].forEach((n, i) => bell(n, i * 0.097, 0.83, 0.66));
        break;
    }
  }

  window.LakeSound = { enable, play };
})();

// All sounds are made in the browser; nothing is downloaded. They start only after a tap.
export function createAudio() {
  let ctx, master, rainNode, muted = false;
  const ready = () => {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return false;
      ctx = new Audio(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return true;
  };
  function note(freq, start = 0, length = 0.4, type = "sine", volume = 0.2, endFreq) {
    if (!ready()) return;
    const t = ctx.currentTime + start, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + length);
    gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(volume, t + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain).connect(master); osc.start(t); osc.stop(t + length + 0.05);
  }
  function noise(seconds) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource(); source.buffer = buffer; return source;
  }
  return {
    wake: ready,
    get muted() { return muted; },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.6; if (muted) window.speechSynthesis?.cancel(); return muted; },
    chime() { [880, 1175, 1568].forEach((f, i) => note(f, i * 0.09, 0.7, "sine", 0.12)); },
    tick() { for (let i = 0; i < 10; i++) note(500 + i * 18, i * i * 0.012, 0.05, "square", 0.04); },
    pop(i = 0) { note(300 + i * 70, 0, 0.18, "triangle", 0.25, 620 + i * 90); },
    page() { if (!ready()) return; const s = noise(0.28), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = "bandpass"; f.frequency.value = 3200; g.gain.setValueAtTime(0.14, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.27); s.connect(f).connect(g).connect(master); s.start(); },
    thud() { note(150, 0, 0.18, "sine", 0.3, 60); },
    bell() { [2093, 4186, 3136].forEach((f, i) => note(f, 0, 1.4 - i * 0.3, "sine", 0.14 / (i + 1))); },
    hoot() { note(392, 0, 0.28, "sine", 0.22, 349); note(349, 0.36, 0.45, "sine", 0.22, 311); },
    purr() { for (let i = 0; i < 34; i++) note(58 + (i % 2) * 6, i * 0.065, 0.06, "sawtooth", 0.07 * (1 - i / 40)); },
    bubbles() { for (let i = 0; i < 9; i++) note(350 + Math.random() * 500, i * 0.11, 0.09, "sine", 0.09, 1100); },
    tune() { // an original music-box melody
      const melody = [72, 76, 79, 76, 81, 79, 76, 74, 77, 81, 84, 81, 79, 76, 74, 72, 76, 72];
      melody.forEach((m, i) => note(440 * 2 ** ((m - 69) / 12), i * 0.32, 0.75, "triangle", 0.12));
      return melody.length * 0.32 + 0.6;
    },
    rain(on) {
      if (!ready()) return false;
      rainNode?.stop(); rainNode = null;
      if (on) {
        const source = noise(3), low = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.loop = true; low.type = "lowpass"; low.frequency.value = 1600; gain.gain.value = 0.09;
        source.connect(low).connect(gain).connect(master); source.start(); rainNode = source;
      }
      return on;
    },
    speak(text) {
      const synth = window.speechSynthesis;
      if (!synth || muted) return false;
      synth.cancel();
      const line = new SpeechSynthesisUtterance(text); line.rate = 0.9; line.pitch = 1.1;
      synth.speak(line); return true;
    },
    hush() { window.speechSynthesis?.cancel(); },
  };
}

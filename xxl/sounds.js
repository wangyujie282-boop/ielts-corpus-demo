/* One set of cues for the practice page and both matching trails.
   Each page owns its own effects bus. Lesson audio never passes through it. */
function createStudySounds(enabled, speaking) {
  let context, bus, current, ducked = false, lastAction = "", lastTime = -1;

  function unlock() {
    if (!enabled() || document.hidden) return;
    try {
      if (!context) {
        const c = new (window.AudioContext || window.webkitAudioContext)();
        const filter = c.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 3000;
        filter.Q.value = .45;
        bus = c.createGain();
        ducked = speaking();
        bus.gain.value = ducked ? .08 : .65;
        bus.connect(filter);
        filter.connect(c.destination);
        context = c;
      }
      if (context.state === "suspended") context.resume().catch(() => {});
      return context;
    } catch { /* Practice also works without Web Audio. */ }
  }

  // Fade the previous gesture as a whole, including any notes not yet started.
  function stop(only) {
    if (!current || (only && lastAction !== only)) return;
    const {out, voices} = current;
    current = null;
    const now = context.currentTime;
    out.gain.setTargetAtTime(0, now, .003);
    for (const osc of voices) osc.stop(now + .018);
  }

  function mix() {
    if (!bus) return;
    if (!enabled() || document.hidden) {
      stop();
      lastAction = "";
    }
    const busy = speaking();
    // Start ducking before a recording plays. Never let a tail jump back up.
    if (busy !== ducked) stop();
    ducked = busy;
    bus.gain.setTargetAtTime(busy ? .08 : .65, context.currentTime, busy ? .004 : .04);
  }

  function play(action, count = 1, perfect = false, built = false) {
    if (!enabled() || document.hidden) return;
    const speech = speaking();
    if (speech && action !== "ok" && action !== "bad") return;
    const c = unlock();
    if (!c || c.state !== "running") return;
    const t = c.currentTime;
    // Entering a lesson can fire from both the map and the session.
    const gap = action === "whoosh" ? .42 : .055;
    if (action === lastAction && t - lastTime < gap) return;
    lastAction = action;
    lastTime = t;
    stop();
    const out = c.createGain(), voices = new Set();
    out.connect(bus);
    current = {out, voices};
    function partial(hz, at, seconds, volume, attack, endHz = hz) {
      const start = t + at, end = start + seconds;
      const osc = c.createOscillator(), env = c.createGain();
      osc.frequency.setValueAtTime(hz, start);
      if (endHz !== hz) osc.frequency.exponentialRampToValueAtTime(endHz, end);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(volume, start + attack);
      env.gain.exponentialRampToValueAtTime(volume * .12, start + seconds * .46);
      env.gain.exponentialRampToValueAtTime(.00008, end - .006);
      env.gain.linearRampToValueAtTime(0, end);
      osc.connect(env);
      env.connect(out);
      voices.add(osc);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        voices.delete(osc);
        if (!voices.size) {
          out.disconnect();
          if (current?.out === out) current = null;
        }
      };
      osc.start(start);
      osc.stop(end);
    }

    // A rounded struck note, with the upper partials settling first.
    function chime(hz, at, length, level) {
      partial(hz, at, length, level, .009);
      partial(hz * 2, at, length * .56, level * .16, .005);
      partial(hz * 3.01, at, length * .34, level * .052, .004);
    }
    function wood(at, level) {
      partial(385, at, .096, level, .004, 243);
      partial(942, at, .047, level * .28, .003, 710);
    }

    switch (action) {
      case "flip":
      case "tap":
        wood(0, .069);
        break;
      case "card":
        partial(494, 0, .135, .043, .017, 415);
        break;
      case "whoosh":
        partial(294, 0, .16, .047, .022, 330);
        chime(440, .057, .18, .051);
        break;
      case "bad":
        partial(330, 0, .14, .095, .012, 309);
        chime(261.63, .084, .18, .083);
        break;
      case "ok": {
        const n = Math.max(1, Math.floor(count || 1));
        const tones = [392, 440, 493.88, 523.25, 587.33, 659.25, 587.33, 659.25];
        const root = tones[Math.min(n, 8) - 1];
        chime(root, 0, .215, .119);
        if (speech) break;
        const milestone = n === 3 || n === 8 || n % 5 === 0;
        chime(root * 1.25, .073, .25, .091);
        if (milestone) chime(root * 1.5, .16, .30, .076);
        break;
      }
      case "place":
        wood(0, .091);
        break;
      case "unlock":
        wood(0, .088);
        chime(523.25, .045, .22, .089);
        chime(783.99, .132, .3, .075);
        break;
      case "retry":
        chime(392, 0, .25, .078);
        chime(329.63, .122, .31, .071);
        break;
      case "finish":
      case "speaking": {
        const oral = action === "speaking";
        const notes = oral ? [440, 523.25, 659.25, 783.99, 880] : [523.25, 659.25, 783.99];
        const stars = Math.min(notes.length, Math.max(0, Math.ceil(count)));
        chime(261.63, 0, .37, .086);
        chime(392, .095, .34, .091);
        // Match the existing star animation. One wooden landing for a batch.
        const first = oral ? .5 : .34, step = oral ? .18 : .145;
        for (let i = 0; i < stars; i++) chime(notes[i], first + i * step, .32, .103);
        if (built) wood(.68, .072);
        if (perfect) {
          const resolve = first + stars * step;
          partial(329.63, resolve, .39, .057, .016);
          chime(523.25, resolve, .38, .083);
          chime(1046.5, resolve, .32, .049);
        }
        break;
      }
    }
  }

  function close() {
    stop();
    if (context && context.state !== "closed") context.close().catch(() => {});
  }
  return {unlock, play, mix, stop, close};
}

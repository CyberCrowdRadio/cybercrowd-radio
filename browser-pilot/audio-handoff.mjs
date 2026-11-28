// Gate on measured sound rather than the presence of a WebRTC track.
export function createAudioHandoff(setActive) {
  let active = false;
  let lastSound = -Infinity;
  const update = enabled => {
    if (active !== enabled) setActive(active = enabled);
  };
  return {
    sample(level, audible, now) {
      if (!audible) {
        lastSound = -Infinity;
        update(false);
        return;
      }
      if (level >= 0.008) lastSound = now;
      update(now - lastSound < 850);
    },
    stop() {
      lastSound = -Infinity;
      update(false);
    },
  };
}

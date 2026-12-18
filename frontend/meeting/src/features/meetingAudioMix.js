// One stable audio track for the recorder, even as WebRTC inputs change.
export function createMeetingAudioMix() {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  const context = new Context();
  const destination = context.createMediaStreamDestination();
  const level = context.createGain();
  level.connect(destination);
  const sources = new Map();
  let closed = false;

  function update(streams) {
    if (closed) return;
    const tracks = new Map(streams.flatMap((stream) => stream?.getAudioTracks() || [])
      .filter((track) => track.readyState === "live").map((track) => [track.id, track]));
    for (const [id, { track, source }] of sources) {
      if (tracks.get(id) === track) continue;
      source.disconnect();
      sources.delete(id);
    }
    for (const [id, track] of tracks) {
      if (sources.has(id)) continue;
      const source = context.createMediaStreamSource(new MediaStream([track]));
      source.connect(level);
      sources.set(id, { track, source });
    }
    level.gain.setTargetAtTime(1 / Math.max(1, sources.size), context.currentTime, 0.025);
  }

  return {
    track: destination.stream.getAudioTracks()[0],
    update,
    resume: () => context.resume(),
    close() {
      if (closed) return;
      update([]);
      closed = true;
      destination.stream.getTracks().forEach((track) => track.stop());
      void context.close().catch(() => {});
    },
  };
}

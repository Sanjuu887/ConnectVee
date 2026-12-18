// One policy for temporary playback suppression and the user's microphone choice.
export function syncMeetingMicrophone(stream, { muted, replaying, signedPlayback }) {
  const enabled = !muted && !replaying && !signedPlayback;
  for (const track of stream?.getAudioTracks() ?? []) {
    if (track.readyState !== "ended") track.enabled = enabled;
  }
  return enabled;
}

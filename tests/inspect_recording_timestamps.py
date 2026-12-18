"""Inspect decoded media timestamps without changing the input recording.

Requires PyAV. Pass --max-video-gap to make dropped frames a failing check.
This measures encoded timing, not whether speech matches a visual event.
"""
import argparse
import statistics
from pathlib import Path

import av


def inspect(path, kind):
    with av.open(str(path)) as container:
        stream = next((s for s in container.streams if s.type == kind), None)
        if stream is None:
            raise ValueError(f"No {kind} stream found")
        times = [
            float(frame.pts * frame.time_base)
            for frame in container.decode(stream)
            if frame.pts is not None
        ]
    if len(times) < 2:
        raise ValueError(f"Too few timestamped {kind} frames")
    gaps = [(b - a, a, b) for a, b in zip(times, times[1:])]
    if any(gap < 0 for gap, _, _ in gaps):
        raise ValueError(f"Non-monotonic decoded {kind} timestamps")
    worst = max(gaps)
    print(f"{kind}: {len(times)} frames, {times[0]:.3f}-{times[-1]:.3f} s, "
          f"median gap {statistics.median(g[0] for g in gaps):.4f} s")
    print(f"  maximum gap {worst[0]:.4f} s ({worst[1]:.4f} -> {worst[2]:.4f})")
    return worst[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path)
    parser.add_argument("--max-video-gap", type=float, default=None)
    args = parser.parse_args()
    if args.max_video_gap is not None and args.max_video_gap <= 0:
        parser.error("--max-video-gap must be positive")
    try:
        gap = inspect(args.recording, "video")
        inspect(args.recording, "audio")
    except (ValueError, OSError) as error:
        parser.exit(1, f"FAIL: {error}\n")
    if args.max_video_gap is not None and gap > args.max_video_gap:
        parser.exit(1, "FAIL: encoded video gap exceeds threshold\n")


if __name__ == "__main__":
    main()

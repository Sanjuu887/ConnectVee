const POSE = [0, 2, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 23, 24];
const HAND_PARENTS = [0, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19];
const PALM = [5, 9, 13, 17];
const GROUPS = [[0, 15, 4], [15, 36, 3], [36, 57, 3]];

export const FRAME_COUNT = 24;
export const FEATURE_COUNT = 322;

export function readLandmarks(results, width, height) {
  const points = new Float32Array(57 * 4);
  function copyPoint(index, value, visibility) {
    if (!value) return;
    points.set([value.x * width, value.y * height, value.z * width, visibility], index * 4);
  }
  POSE.forEach((key, index) => {
    const point = results.poseLandmarks?.[key];
    copyPoint(index, point, point?.visibility ?? 0);
  });
  results.leftHandLandmarks?.forEach((point, index) => copyPoint(15 + index, point, 1));
  results.rightHandLandmarks?.forEach((point, index) => copyPoint(36 + index, point, 1));
  const shortest = Math.min(width, height);
  const shoulders = points[31] >= 0.35 && points[35] >= 0.35;
  const x = shoulders ? (points[28] + points[32]) / 2 : width * 0.5;
  const y = shoulders ? (points[29] + points[33]) / 2 : height * 0.48;
  const z = (points[30] + points[34]) / 2;
  const scale = shoulders
    ? Math.min(shortest * 0.8, Math.max(shortest * 0.13, Math.hypot(points[28] - points[32], points[29] - points[33])))
    : shortest * 0.34;
  for (let point = 0; point < points.length; point += 4) {
    if (points[point + 3] < 0.3) {
      points.fill(0, point, point + 4);
      continue;
    }
    points[point] = Math.max(-8, Math.min(8, (points[point] - x) / scale));
    points[point + 1] = Math.max(-8, Math.min(8, (points[point + 1] - y) / scale));
    points[point + 2] = Math.max(-8, Math.min(8, (points[point + 2] - (point < 60 ? z : 0)) / scale));
  }
  return points;
}

export function hasHand(points) {
  return points[63] > 0.3 || points[147] > 0.3;
}

function interpolate(points) {
  const frames = points.map(frame => Float32Array.from(frame));
  for (const [start, end, limit] of GROUPS) {
    let previous = -1;
    for (let time = 0; time < frames.length; time += 1) {
      let visibility = 0;
      for (let joint = start; joint < end; joint += 1) visibility += frames[time][joint * 4 + 3];
      if (visibility / (end - start) <= 0.3) continue;
      const gap = time - previous;
      if (previous >= 0 && gap > 1 && gap <= limit + 1) {
        for (let fill = previous + 1; fill < time; fill += 1) {
          const alpha = (fill - previous) / gap;
          for (let index = start * 4; index < end * 4; index += 1) {
            frames[fill][index] = ((1 - alpha) * frames[previous][index] + alpha * frames[time][index]) * (index % 4 === 3 ? 0.7 : 1);
          }
        }
      }
      previous = time;
    }
  }
  return frames;
}

export function landmarkFeatures(points) {
  const frames = interpolate(points);
  const output = new Float32Array(frames.length * FEATURE_COUNT);
  frames.forEach((frame, time) => {
    let offset = time * FEATURE_COUNT;
    for (let index = 0; index < 60; index += 1) output[offset++] = frame[index] * (index % 4 === 2 ? 0.35 : 1);
    for (const start of [60, 144]) {
      let palm = 0;
      for (const key of PALM) palm += Math.hypot(frame[start + key * 4] - frame[start], frame[start + key * 4 + 1] - frame[start + 1]);
      palm /= PALM.length;
      const size = Math.max(palm, 0.08);
      output.set([frame[start], frame[start + 1], 0, frame[start + 3]], offset);
      offset += 4;
      for (let joint = 0; joint < 21; joint += 1) {
        for (let axis = 0; axis < 3; axis += 1) output[offset++] = (frame[start + joint * 4 + axis] - frame[start + axis]) / size;
      }
      for (let joint = 0; joint < 21; joint += 1) {
        for (let axis = 0; axis < 3; axis += 1) output[offset++] = (frame[start + joint * 4 + axis] - frame[start + HAND_PARENTS[joint] * 4 + axis]) / size;
      }
      output[offset++] = palm;
    }
  });
  return output;
}

export function sampleWindow(frames) {
  const start = frames[0].at;
  const span = frames.at(-1).at - start;
  let nearest = 0;
  return Array.from({ length: FRAME_COUNT }, (_, index) => {
    const target = start + span * index / (FRAME_COUNT - 1);
    while (nearest + 1 < frames.length && Math.abs(frames[nearest + 1].at - target) < Math.abs(frames[nearest].at - target)) nearest += 1;
    return frames[nearest].points;
  });
}

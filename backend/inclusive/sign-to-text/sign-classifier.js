import { FEATURE_COUNT, FRAME_COUNT, landmarkFeatures, sampleWindow } from './sign-features.js';

function gelu(value) {
  const x = Math.abs(value) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * value * (1 + Math.sign(value) * erf);
}

function layerNorm(input, weight, bias) {
  const size = input.length;
  let sum = 0;
  for (const value of input) sum += value;
  const mean = sum / size;
  let variance = 0;
  for (const value of input) variance += (value - mean) ** 2;
  const inverse = 1 / Math.sqrt(variance / size + 1e-5);
  return input.map((value, index) => (value - mean) * inverse * weight[index] + bias[index]);
}

function dense(input, weight, bias, activate) {
  const output = new Float32Array(bias.length);
  for (let row = 0; row < bias.length; row += 1) {
    let sum = bias[row];
    const start = row * input.length;
    for (let col = 0; col < input.length; col += 1) sum += input[col] * weight[start + col];
    output[row] = activate ? gelu(sum) : sum;
  }
  return output;
}

function temporalBlock(sequence, firstWeight, firstBias, secondWeight, secondBias, dilation) {
  const width = firstBias.length;
  const plane = width * width;
  const hidden = new Float32Array(width);
  return sequence.map((center, time) => {
    const left = sequence[time - dilation];
    const right = sequence[time + dilation];
    for (let row = 0; row < width; row += 1) {
      let sum = firstBias[row];
      const start = row * width;
      for (let col = 0; col < width; col += 1) sum += center[col] * firstWeight[plane + start + col];
      if (left) for (let col = 0; col < width; col += 1) sum += left[col] * firstWeight[start + col];
      if (right) for (let col = 0; col < width; col += 1) sum += right[col] * firstWeight[2 * plane + start + col];
      hidden[row] = gelu(sum);
    }
    const mixed = dense(hidden, secondWeight, secondBias, false);
    return mixed.map((value, index) => gelu(value + center[index]));
  });
}

function softmax(values) {
  const max = Math.max(...values);
  const output = values.map(value => Math.exp(value - max));
  const sum = output.reduce((total, value) => total + value, 0);
  return output.map(value => value / sum);
}

function classifyMember(features, member) {
  const { weights, width, motion } = member;
  const get = (name, key) => weights[`${name}.${key}`];
  const featureRows = Array.from({ length: FRAME_COUNT }, (_, time) => features.subarray(time * FEATURE_COUNT, (time + 1) * FEATURE_COUNT));
  let sequence = featureRows.map((featuresAtTime, time) => {
    let input = featuresAtTime;
    if (motion) {
      const before = featureRows[Math.max(0, time - 1)];
      const after = featureRows[Math.min(FRAME_COUNT - 1, time + 1)];
      input = new Float32Array(FEATURE_COUNT * 2);
      input.set(featuresAtTime);
      for (let i = 0; i < FEATURE_COUNT; i += 1) input[FEATURE_COUNT + i] = 2 * Math.max(-2, Math.min(2, after[i] - before[i]));
    }
    const normalized = layerNorm(input, get('poseNorm', 'weight'), get('poseNorm', 'bias'));
    return dense(normalized, get('pose', 'weight'), get('pose', 'bias'), true);
  });
  for (const [index, dilation] of [1, 2, 4].entries()) {
    const prefix = `block${index}`;
    sequence = temporalBlock(sequence, get(`${prefix}.temporal`, 'weight'), get(`${prefix}.temporal`, 'bias'),
      get(`${prefix}.mix`, 'weight'), get(`${prefix}.mix`, 'bias'), dilation);
  }
  const score = softmax(sequence.map(row => dense(row, get('attention', 'weight'), get('attention', 'bias'), false)[0]));
  const pooled = new Float32Array(width * 5);
  pooled.fill(-Infinity, width, 2 * width);
  sequence.forEach((row, time) => {
    const bin = Math.floor(time / (FRAME_COUNT / 3));
    for (let col = 0; col < width; col += 1) {
      pooled[col] += row[col] * score[time];
      pooled[width + col] = Math.max(pooled[width + col], row[col]);
      pooled[2 * width + col * 3 + bin] += row[col] / (FRAME_COUNT / 3);
    }
  });
  const normalized = layerNorm(pooled, get('headNorm', 'weight'), get('headNorm', 'bias'));
  return softmax(dense(normalized, get('head', 'weight'), get('head', 'bias'), false));
}

export class SignClassifier {
  constructor(manifest, buffer) {
    if (manifest.format !== 1 || manifest.frames !== FRAME_COUNT || manifest.features !== FEATURE_COUNT || buffer.byteLength !== manifest.floats * 4) {
      throw new Error('The sign model file is incompatible with this version of ConnectVee.');
    }
    this.labels = manifest.labels;
    this.members = manifest.members.map(member => ({ ...member, weights: Object.fromEntries(Object.entries(member.offsets)
      .map(([name, [offset, count]]) => [name, new Float32Array(buffer, offset * 4, count)])) }));
  }

  probabilities(features) {
    const scores = new Float32Array(this.labels.length);
    for (const member of this.members) {
      const output = classifyMember(features, member);
      for (let index = 0; index < scores.length; index += 1) scores[index] += member.weight * output[index];
    }
    return scores;
  }

  classify(frames) {
    const scores = this.probabilities(landmarkFeatures(sampleWindow(frames)));
    const order = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]);
    return { word: this.labels[order[0]], score: scores[order[0]], margin: scores[order[0]] - scores[order[1]] };
  }

  static async load() {
    const url = new URL('./sign-model/model.json', import.meta.url);
    const metadata = await fetch(url, { cache: 'no-cache' });
    if (!metadata.ok) throw new Error('Could not download the sign model manifest.');
    const manifest = await metadata.json();
    const weights = await fetch(new URL(manifest.weights, url));
    if (!weights.ok) throw new Error('Could not download the sign model weights.');
    return new SignClassifier(manifest, await weights.arrayBuffer());
  }
}

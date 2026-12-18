import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SignClassifier } from "../../../../../backend/inclusive/sign-to-text/sign-classifier.js";

test("the shipped temporal model produces finite scores for all trained labels", async () => {
  const manifestUrl = new URL(
    "../../../../../backend/inclusive/sign-to-text/sign-model/model.json",
    import.meta.url,
  );
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
  const weights = await readFile(new URL(manifest.weights, manifestUrl));
  const buffer = weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength);
  const classifier = new SignClassifier(manifest, buffer);
  const features = Float32Array.from(
    { length: manifest.frames * manifest.features },
    (_, index) => Math.sin(index / 17) * 0.03,
  );
  const output = classifier.probabilities(features);
  assert.equal(output.length, 20);
  assert.ok(output.every((score) => Number.isFinite(score) && score >= 0 && score <= 1));
  assert.ok(Math.abs(output.reduce((sum, score) => sum + score, 0) - 1) < 0.0001);
});

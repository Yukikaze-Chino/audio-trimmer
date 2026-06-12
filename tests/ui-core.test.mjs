import assert from "node:assert/strict";
import test from "node:test";

import {
  formatTime,
  normalizeDisplaySeconds,
  selectionSummary,
} from "../src/renderer/ui-core.mjs";

test("formatTime renders minutes, seconds, and hundredths", () => {
  assert.equal(formatTime(0), "00:00.00");
  assert.equal(formatTime(65.432), "01:05.43");
  assert.equal(formatTime(3_661.999), "61:02.00");
});

test("invalid and negative display values normalize to zero", () => {
  assert.equal(normalizeDisplaySeconds(-1), 0);
  assert.equal(normalizeDisplaySeconds(Number.NaN), 0);
  assert.equal(normalizeDisplaySeconds(Number.POSITIVE_INFINITY), 0);
  assert.equal(formatTime(-3), "00:00.00");
});

test("selectionSummary formats start, end, and duration", () => {
  assert.deepEqual(selectionSummary(1.25, 3.5), {
    start: "00:01.25",
    end: "00:03.50",
    duration: "00:02.25",
  });
});

test("selectionSummary never reports a negative duration", () => {
  assert.deepEqual(selectionSummary(4, 2), {
    start: "00:04.00",
    end: "00:02.00",
    duration: "00:00.00",
  });
});

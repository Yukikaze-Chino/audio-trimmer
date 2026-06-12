export function normalizeDisplaySeconds(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  return seconds;
}

export function formatTime(value) {
  const totalHundredths = Math.round(normalizeDisplaySeconds(value) * 100);
  const minutes = Math.floor(totalHundredths / 6_000);
  const seconds = Math.floor((totalHundredths % 6_000) / 100);
  const hundredths = totalHundredths % 100;

  return [
    String(minutes).padStart(2, "0"),
    ":",
    String(seconds).padStart(2, "0"),
    ".",
    String(hundredths).padStart(2, "0"),
  ].join("");
}

export function selectionSummary(startSeconds, endSeconds) {
  const start = normalizeDisplaySeconds(startSeconds);
  const end = normalizeDisplaySeconds(endSeconds);
  return {
    start: formatTime(start),
    end: formatTime(end),
    duration: formatTime(Math.max(0, end - start)),
  };
}

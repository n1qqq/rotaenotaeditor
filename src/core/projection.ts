// Double the original speed calibration; distance only sets the visibility horizon.
export function noteLeadBeats(speed: number, distance: number) {
  return (distance * 4) / (speed * 2);
}

export function noteProjection(hitBeat: number, currentBeat: number, speed: number) {
  // Fixed reference distance keeps motion independent of the chosen visibility distance.
  // Depth may exceed 1: farther notes continue towards the centre instead of piling up.
  const depth = Math.max(0, hitBeat - currentBeat) / noteLeadBeats(speed, 5);
  return {
    scale: 1 / (1 + 3 * depth),
    radialStretch: 1 + 0.5 * Math.max(0, 1 - depth),
  };
}

export function noteSizeScale(size: number) {
  // New size 1 matches old size 2; new size 10 matches old size 7.
  return 2 + ((size - 1) * 5) / 9;
}

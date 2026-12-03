const speedMultiplier = 4;
const distanceMultiplier = 1.5;

// Distance only sets visibility; its calibration must not enter the motion formula.
export function noteLeadBeats(speed: number, distance: number) {
  return (distance * distanceMultiplier * 4) / (speed * speedMultiplier);
}

export function noteProjection(hitBeat: number, currentBeat: number, speed: number) {
  // Fixed reference distance keeps motion independent of the chosen visibility distance.
  // Depth may exceed 1: farther notes continue towards the centre instead of piling up.
  const depth = Math.max(0, hitBeat - currentBeat) / ((5 * 4) / (speed * speedMultiplier));
  return {
    scale: 1 / (1 + 3 * depth),
    radialStretch: 1 + Math.max(0, 1 - depth),
  };
}

export function noteSizeScale(size: number) {
  // New size 1 matches old size 2; new size 10 matches old size 7.
  return 2 + ((size - 1) * 5) / 9;
}

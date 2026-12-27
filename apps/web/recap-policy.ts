export function dueForRecap(
  away: { left: number; returned: number },
  minutes: number,
  activityAt: number,
  turn: number | undefined,
  dismissed: string | null,
) {
  if (dismissed !== null && (turn === undefined || dismissed === String(turn))) return false;
  return away.returned - Math.max(away.left, activityAt) >= minutes * 60000;
}

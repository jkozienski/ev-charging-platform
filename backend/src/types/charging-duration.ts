export function isChargingDuration(hours: number): boolean {
  return Number.isInteger(hours) && hours >= 1 && hours <= 6;
}

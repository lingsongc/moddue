// Minute choices for a time picker; unsupported intervals use one-minute precision.
export function minuteOptions(step = 1): number[] {
  const interval = Number.isInteger(step) && step > 0 && step <= 60 && 60 % step === 0 ? step : 1;
  return Array.from({ length: 60 / interval }, (_, index) => index * interval);
}

export function stepMinute(minute: number, direction: 1 | -1, step = 1): number {
  const interval = 60 / minuteOptions(step).length;
  return (minute + direction * interval + 60) % 60;
}

// The choice a wheel rests on for a value (the preceding one if it falls between two), or the one `steps` away.
export function wheelChoice(choices: number[], value: number, steps = 0): number {
  const index = choices.reduce((found, choice, position) => choice <= value ? position : found, 0);
  return choices[(((index + steps) % choices.length) + choices.length) % choices.length];
}

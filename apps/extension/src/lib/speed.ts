export const MIN_SPEED = 0.75;
export const MAX_SPEED = 3;
/** The slider's grid. */
export const SPEED_STEP = 0.05;
export const SPEED_PRESETS = [0.75, 1, 1.25, 1.5, 2, 3] as const;

/**
 * KittenTTS 2 mini's pace at 1×, in words per minute: measured over a 74-word passage on the real server
 * (Diana 206, Serena 201, Otis 186, Max 160). Voices differ by about 15%, so durations are estimates.
 */
export const BASE_WPM = 190;

const round = (value: number, places = 2) => Number(value.toFixed(places));

export function clampSpeed(speed: number): number {
  const snapped = Math.round(speed / SPEED_STEP) * SPEED_STEP;
  return round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, snapped)));
}

/** The − and + buttons: to the next tenth down or up. */
export function nudgeSpeed(speed: number, direction: 1 | -1): number {
  const tenths = speed * 10;
  const next =
    direction > 0 ? Math.floor(tenths + 1e-6) / 10 + 0.1 : Math.ceil(tenths - 1e-6) / 10 - 0.1;
  return clampSpeed(next);
}

export function formatSpeed(speed: number): string {
  const text = round(speed).toString();
  return `${text.includes(".") ? text : `${text}.0`}×`;
}

export const wordsPerMinute = (speed: number): number => Math.round(BASE_WPM * speed);

/** 0 at the slowest speed, 1 at the fastest. */
export const speedFraction = (speed: number): number =>
  (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);

export const timeLeftMinutes = (words: number, speed: number): number => words / (BASE_WPM * speed);

export function formatDuration(minutes: number): string {
  if (minutes < 1) return "<1 min";
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

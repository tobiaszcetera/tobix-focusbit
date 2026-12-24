import type { AlarmRepeatMode } from '../types';

export function alarmSchedule(mode: AlarmRepeatMode) {
  switch (mode) {
    case 'once': return { count: 1, intervalMs: 0, limitMs: 0 };
    case 'repeat3': return { count: 3, intervalMs: 2200, limitMs: 0 };
    case 'continuous': return { count: Infinity, intervalMs: 2500, limitMs: 60_000 };
  }
}

export function startAlarm(
  mode: AlarmRepeatMode,
  play: (() => void) | null,
  stopAudio: () => void,
  page: Pick<Document, 'title'>,
  onStop: () => void,
) {
  const { count, intervalMs, limitMs } = alarmSchedule(mode);
  const deadline = Date.now() + limitMs;
  let normal = page.title;
  let message = normal;
  let flashing = true;
  let repeat: ReturnType<typeof setTimeout>;
  let cutoff: ReturnType<typeof setTimeout>;
  const blink = setInterval(() => {
    flashing = !flashing;
    page.title = flashing ? message : normal;
  }, 1000);

  function stopAlarm() {
    clearInterval(blink);
    clearTimeout(repeat);
    clearTimeout(cutoff);
    stopAudio();
    page.title = normal;
    onStop();
  }

  if (play) {
    let remaining = count;
    const ring = () => {
      // A suspended tab can resume with both callbacks overdue.
      if (limitMs && Date.now() >= deadline) return stopAlarm();
      play();
      if (--remaining > 0) repeat = setTimeout(ring, intervalMs);
    };
    if (limitMs) cutoff = setTimeout(stopAlarm, limitMs);
    ring();
  }

  return {
    stopAlarm,
    updateTitle(current: string, alert: string) {
      normal = current;
      message = alert;
      page.title = flashing ? message : normal;
    },
  };
}

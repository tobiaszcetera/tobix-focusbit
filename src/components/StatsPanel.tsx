import type { FocusBitTranslations } from '../i18n';
import type { ComputedStats } from '../types';

interface StatsPanelProps {
  stats: ComputedStats;
  t: FocusBitTranslations;
}

function getLocalizedWeekday(
  dateStr: string,
  fallbackLabel: string,
  weekdaysShort: [string, string, string, string, string, string, string],
): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const [year, month, day] = parts;
    const dayIndex = new Date(year, month - 1, day).getDay();
    if (dayIndex >= 0 && dayIndex < 7) {
      return weekdaysShort[dayIndex];
    }
  }
  return fallbackLabel;
}

export function StatsPanel({ stats, t }: StatsPanelProps) {
  const maxMinutes = Math.max(
    1,
    ...stats.last7Days.map((day) => (day.minutes > 0 ? day.minutes : 0)),
  );

  return (
    <section
      aria-labelledby="stats-heading"
      className="pixel-card p-4 sm:p-5"
      data-testid="stats-panel"
    >
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <svg
            viewBox="0 0 16 16"
            shapeRendering="crispEdges"
            className="h-4 w-4 shrink-0 text-[#34D399]"
            aria-hidden="true"
          >
            <rect x="2" y="10" width="3" height="4" fill="currentColor" />
            <rect x="6.5" y="6" width="3" height="8" fill="currentColor" />
            <rect x="11" y="2" width="3" height="12" fill="#22D3EE" />
          </svg>
          <h2 id="stats-heading" className="font-pixel text-xs tracking-wider text-[#E6EDF3] uppercase sm:text-sm">
            {t.stats.title}
          </h2>
        </div>
        <span className="font-mono text-[11px] text-[#8B98AD]">{t.stats.chartTitle}</span>
      </div>

      {/* 3 Stat Tiles */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="border-2 border-[#2A3548] bg-[#0D1117] px-2 py-2.5 sm:px-3">
          <p className="font-mono text-[9px] leading-tight tracking-wide text-[#8B98AD] uppercase sm:text-[11px]">
            {t.stats.todayBlocks}
          </p>
          <p
            className="mt-1 font-mono text-xl font-bold tabular-nums text-[#22D3EE] sm:text-2xl"
            data-testid="stats-today-blocks"
          >
            {stats.todayBlocks}
          </p>
        </div>

        <div className="border-2 border-[#2A3548] bg-[#0D1117] px-2 py-2.5 sm:px-3">
          <p className="font-mono text-[9px] leading-tight tracking-wide text-[#8B98AD] uppercase sm:text-[11px]">
            {t.stats.todayMinutes}
          </p>
          <p
            className="mt-1 font-mono text-xl font-bold tabular-nums text-[#34D399] sm:text-2xl"
            data-testid="stats-today-minutes"
          >
            {stats.todayMinutes}
            <span className="ml-1 text-xs font-normal text-[#8B98AD]">{t.stats.minutesUnit}</span>
          </p>
        </div>

        <div className="border-2 border-[#2A3548] bg-[#0D1117] px-2 py-2.5 sm:px-3">
          <p className="font-mono text-[9px] leading-tight tracking-wide text-[#8B98AD] uppercase sm:text-[11px]">
            {t.stats.streakDays}
          </p>
          <p
            className="mt-1 font-mono text-xl font-bold tabular-nums text-[#FBBF24] sm:text-2xl"
            data-testid="stats-streak-days"
          >
            {stats.streakDays}
          </p>
        </div>
      </div>

      {/* 7-Day Pixel Bar Chart */}
      <div className="mt-3.5 border-2 border-[#2A3548] bg-[#0D1117] p-3">
        <div
          className="grid grid-cols-7 items-end gap-1.5 sm:gap-2.5"
          role="img"
          aria-label={t.stats.chartTitle}
        >
          {stats.last7Days.map((day) => {
            const weekday = getLocalizedWeekday(day.date, day.label, t.stats.weekdaysShort);
            const hasActivity = day.minutes > 0 || day.blocks > 0;
            const heightPct = hasActivity
              ? Math.max(12, Math.round((day.minutes / maxMinutes) * 100))
              : 0;
            const barTitle = `${day.date} (${weekday}): ${day.blocks} ${t.stats.blocksUnit}, ${day.minutes} ${t.stats.minutesUnit}`;

            return (
              <div
                key={day.date}
                title={barTitle}
                aria-label={barTitle}
                className="flex min-w-0 flex-col items-center gap-1.5"
              >
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    day.isToday
                      ? 'text-[#22D3EE]'
                      : hasActivity
                        ? 'text-[#34D399]'
                        : 'text-[#4B5B73]'
                  }`}
                >
                  {day.blocks > 0 ? day.blocks : '0'}
                </span>

                <div className="flex h-20 w-full items-end justify-center border-b-2 border-[#2A3548] bg-[#141923]/60 px-1 pt-1">
                  {hasActivity ? (
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[26px] border-t-2 transition-all duration-300 ${
                        day.isToday
                          ? 'border-[#A5F3FC] bg-[#22D3EE] shadow-[0_0_10px_rgba(34,211,238,0.3)]'
                          : 'border-[#A7F3D0] bg-[#34D399]/85'
                      }`}
                    />
                  ) : (
                    <div className="h-[3px] w-full max-w-[26px] bg-[#2A3548]" />
                  )}
                </div>

                <span
                  className={`truncate font-pixel text-[10px] ${
                    day.isToday ? 'text-[#22D3EE]' : 'text-[#8B98AD]'
                  }`}
                >
                  {weekday}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

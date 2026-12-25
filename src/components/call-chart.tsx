"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDate } from "@/lib/format";
import type { DayBucket } from "@/server/services/usage";

const short = (day: string) => formatDate(day)?.replace(/, \d{4}$/, "") ?? day;

export function CallChart({ data }: { data: DayBucket[] }) {
  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">Requests per day</span>
        <span className="flex gap-4 text-sm text-ink-2">
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-series" />Succeeded</span>
          <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-[2px] bg-critical-mark" />Failed</span>
        </span>
      </figcaption>
      <div className="h-56 overflow-x-clip" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={data} margin={{ top: 4, right: 0, bottom: 0, left: -24 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="day" tickFormatter={short} tickLine={false} axisLine={{ stroke: "var(--color-line-strong)" }} tick={{ fill: "var(--color-ink-3)", fontSize: 12 }} minTickGap={24} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--color-ink-3)", fontSize: 12 }} />
            <Tooltip
              cursor={{ fill: "var(--color-raised)" }}
              content={({ active, payload }) => {
                const day = active ? (payload?.[0]?.payload as DayBucket | undefined) : undefined;
                return day ? (
                  <div className="rounded-md border border-line-strong bg-raised px-3 py-2 text-sm">
                    <p className="font-medium">{formatDate(day.day)}</p>
                    <p className="text-ink-2">{day.ok} succeeded</p>
                    <p className="text-ink-2">{day.failed} failed</p>
                  </div>
                ) : null;
              }}
            />
            <Bar dataKey="ok" stackId="calls" fill="var(--color-series)" stroke="var(--color-panel)" strokeWidth={1} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="failed" stackId="calls" fill="var(--color-critical-mark)" stroke="var(--color-panel)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="w-fit rounded-sm text-ink-2 hover:text-ink">Show as a table</summary>
        <table className="mt-2 w-full max-w-md text-left tabular-nums">
          <thead className="text-ink-3"><tr><th className="py-1 font-normal">Day</th><th className="py-1 text-right font-normal">Succeeded</th><th className="py-1 text-right font-normal">Failed</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.day} className="border-t"><td className="py-1">{formatDate(d.day)}</td><td className="py-1 text-right">{d.ok}</td><td className="py-1 text-right">{d.failed}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}

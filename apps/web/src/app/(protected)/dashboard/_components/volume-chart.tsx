"use client";

import ReactECharts from "echarts-for-react";
import { useMemo } from "react";
import { useChart } from "@/components/analytics/chart-theme";
import type { DashboardOverview } from "../_api";

const SERIES = [
  { key: "incoming", name: "From customers", color: "customers" },
  { key: "ai", name: "AI replies", color: "ai" },
  { key: "agent", name: "Team replies", color: "team" },
] as const;

function dayLabel(date: string) {
  const [, month, day] = date.split("-");
  return `${Number(day)}/${Number(month)}`;
}

export default function VolumeChart({
  data,
  height = 300,
}: {
  data: DashboardOverview["trend"];
  height?: number;
}) {
  const chart = useChart();
  const option = useMemo(
    () => ({
      backgroundColor: "transparent",
      tooltip: {
        ...chart.tooltip,
        trigger: "axis",
        axisPointer: { lineStyle: { color: chart.text, type: "solid" } },
      },
      legend: {
        top: 0,
        left: 0,
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 16,
        textStyle: { color: chart.text, fontSize: 12 },
      },
      grid: { top: 36, left: 4, right: 8, bottom: 4, containLabel: true },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: data.map((d) => dayLabel(d.date)),
        axisLine: { lineStyle: { color: chart.grid } },
        axisTick: { show: false },
        axisLabel: { color: chart.text, fontSize: 11, hideOverlap: true },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: chart.grid } },
        axisLabel: { color: chart.text, fontSize: 11 },
      },
      series: SERIES.map((s) => ({
        name: s.name,
        type: "line",
        showSymbol: data.length <= 14,
        symbolSize: 8,
        lineStyle: { width: 2, color: chart[s.color] },
        itemStyle: { color: chart[s.color] },
        data: data.map((d) => d[s.key]),
      })),
    }),
    [data, chart],
  );

  return (
    <>
      <ReactECharts
        option={option}
        style={{ height, width: "100%" }}
        opts={{ renderer: "svg" }}
      />
      {/* The same numbers for screen readers: the drawing says nothing to them. */}
      <table className="sr-only">
        <caption>Messages per day</caption>
        <thead>
          <tr>
            <th>Day</th>
            {SERIES.map((s) => (
              <th key={s.key}>{s.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((day) => (
            <tr key={day.date}>
              <th>{day.date}</th>
              {SERIES.map((s) => (
                <td key={s.key}>{day[s.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

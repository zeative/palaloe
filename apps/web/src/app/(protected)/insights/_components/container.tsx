"use client";

import { useMemo, useState } from "react";
import ReactECharts from "echarts-for-react";
import { Icon } from "@/components/icon";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { StatCard } from "@/components/analytics/stat-card";
import { SectionCard } from "@/components/analytics/section-card";
import { useChart } from "@/components/analytics/chart-theme";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { datesIn, inWords, t, tn, tx } from "@/i18n";
import { getError } from "@/utils/api";
import { cn } from "@/utils/classname";
import {
  reportDay,
  useGenerateInsight,
  useInsightReports,
  type InsightReport,
} from "../_api";
import { formatClock } from "@/utils/format";

type Team = {
  title: string;
  icon: string;
  source: (r: InsightReport) => Record<string, unknown> | undefined;
  sections: { label: string; key: string; icon: string; tone: string }[];
};

const TEAMS = inWords((): Team[] => [
  {
    title: t("Admin"),
    icon: "solar:shield-check-linear",
    source: (r) => r.adminInsights,
    sections: [
      {
        label: t("Alerts"),
        key: "alerts",
        icon: "solar:danger-circle-linear",
        tone: "text-destructive",
      },
      {
        label: t("Recommendations"),
        key: "recommendations",
        icon: "solar:lightbulb-linear",
        tone: "text-warning",
      },
      {
        label: t("Issues"),
        key: "issues",
        icon: "solar:info-circle-linear",
        tone: "text-info",
      },
    ],
  },
  {
    title: t("Marketing"),
    icon: "solar:graph-up-linear",
    source: (r) => r.marketingInsights,
    sections: [
      {
        label: t("Opportunities"),
        key: "opportunities",
        icon: "solar:sparkles-linear",
        tone: "text-warning",
      },
      {
        label: t("Top topics"),
        key: "topTopics",
        icon: "solar:tag-linear",
        tone: "text-primary",
      },
    ],
  },
  {
    title: t("Product"),
    icon: "solar:code-linear",
    source: (r) => r.devInsights,
    sections: [
      {
        label: t("Bug reports"),
        key: "bugReports",
        icon: "solar:bug-minimalistic-linear",
        tone: "text-destructive",
      },
      {
        label: t("Feature requests"),
        key: "featureRequests",
        icon: "solar:add-circle-linear",
        tone: "text-primary",
      },
      {
        label: t("Improvements"),
        key: "improvements",
        icon: "solar:wrench-linear",
        tone: "text-info",
      },
    ],
  },
]);

const SEVERITY: Record<string, string> = {
  high: "bg-destructive/10 text-destructive",
  medium: "bg-warning/10 text-warning",
  low: "bg-success/10 text-success",
};

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString(datesIn(), {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(datesIn(), {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
  });

function TopicsChart({ topics }: { topics: InsightReport["topTopics"] }) {
  const chart = useChart();
  const option = useMemo(() => {
    const sorted = [...topics].sort((a, b) => a.count - b.count);
    return {
      backgroundColor: "transparent",
      tooltip: {
        ...chart.tooltip,
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      grid: { top: 0, left: 4, right: 36, bottom: 0, containLabel: true },
      xAxis: {
        type: "value",
        minInterval: 1,
        splitLine: { lineStyle: { color: chart.grid } },
        axisLabel: { color: chart.text, fontSize: 11 },
      },
      yAxis: {
        type: "category",
        data: sorted.map((one) => one.topic),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: chart.text,
          fontSize: 12,
          width: 160,
          overflow: "truncate",
        },
      },
      series: [
        {
          type: "bar",
          data: sorted.map((one) => one.count),
          barMaxWidth: 18,
          itemStyle: { color: chart.customers, borderRadius: [0, 4, 4, 0] },
          label: {
            show: true,
            position: "right",
            color: chart.text,
            fontSize: 11,
          },
        },
      ],
    };
  }, [topics, chart]);
  return (
    <ReactECharts
      option={option}
      style={{ height: 260, width: "100%" }}
      opts={{ renderer: "svg" }}
    />
  );
}

function SentimentChart({
  sentiment,
}: {
  sentiment: InsightReport["sentimentBreakdown"];
}) {
  const chart = useChart();
  const total = sentiment.positive + sentiment.neutral + sentiment.negative;
  const rows = useMemo(
    () => [
      { name: t("Positive"), value: sentiment.positive, color: chart.positive },
      { name: t("Neutral"), value: sentiment.neutral, color: chart.neutral },
      { name: t("Negative"), value: sentiment.negative, color: chart.negative },
    ],
    [sentiment, chart],
  );
  const option = useMemo(
    () => ({
      backgroundColor: "transparent",
      tooltip: {
        ...chart.tooltip,
        trigger: "item",
        formatter: "{b}: {c} ({d}%)",
      },
      series: [
        {
          type: "pie",
          radius: ["62%", "82%"],
          padAngle: 2,
          itemStyle: { borderRadius: 4 },
          label: { show: false },
          data: rows.map((r) => ({
            name: r.name,
            value: r.value,
            itemStyle: { color: r.color },
          })),
        },
      ],
    }),
    [rows, chart],
  );
  return (
    <div className="flex h-full flex-col justify-center gap-4">
      <ReactECharts
        option={option}
        style={{ height: 180, width: "100%" }}
        opts={{ renderer: "svg" }}
      />
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2 text-sm">
            <span
              className="size-2.5 rounded-full"
              style={{ background: r.color }}
              aria-hidden
            />
            <span className="flex-1">{r.name}</span>
            <span className="font-medium tabular-nums">{r.value}</span>
            <span className="text-muted-foreground w-10 text-right text-xs tabular-nums">
              {total ? Math.round((r.value / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TeamCard({ team, report }: { team: Team; report: InsightReport }) {
  const data = team.source(report) ?? {};
  const sections = team.sections
    .map((s) => ({
      ...s,
      items: Array.isArray(data[s.key]) ? (data[s.key] as string[]) : [],
    }))
    .filter((s) => s.items.length > 0);
  const count = sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <SectionCard
      title={team.title}
      description={
        count ? tn(count, "{n} point", "{n} points") : t("Nothing flagged")
      }
      action={
        <Icon
          icon={team.icon}
          className="text-muted-foreground size-4"
          aria-hidden
        />
      }
    >
      {sections.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {t("No insight for this team on this day.")}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {sections.map((s) => (
            <div key={s.key} className="flex flex-col gap-2">
              <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                <Icon
                  icon={s.icon}
                  className={cn("size-3.5", s.tone)}
                  aria-hidden
                />
                {s.label}
              </span>
              <ul className="flex flex-col gap-1.5">
                {s.items.map((item, i) => (
                  <li key={i} className="flex gap-2 text-sm leading-relaxed">
                    <span
                      className="bg-muted-foreground/60 mt-2 size-1 shrink-0 rounded-full"
                      aria-hidden
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatCard
            key={i}
            label=" "
            icon="solar:circle-linear"
            value={0}
            loading
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Skeleton className="h-85 rounded-xl xl:col-span-2" />
        <Skeleton className="h-85 rounded-xl" />
      </div>
    </div>
  );
}

export default function InsightsContainer() {
  const {
    data: reports,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useInsightReports();
  const generate = useGenerateInsight();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = reports ?? [];
  const report = list.find((r) => r.id === selectedId) ?? list[0];

  const runGenerate = () => {
    generate.mutate(report ? reportDay(report.date) : undefined, {
      onSuccess: (created) => {
        if (created) {
          toast.success(t("Insight report generated."));
          setSelectedId(created.id ?? null);
        } else {
          toast.info(t("No new conversations to analyse for that day."));
        }
      },
      onError: (err) =>
        toast.error(
          getError(err).message || t("Couldn't generate the report."),
        ),
    });
  };

  const s = report?.sentimentBreakdown ?? {
    positive: 0,
    neutral: 0,
    negative: 0,
  };
  const sentimentTotal = s.positive + s.neutral + s.negative;
  const pct = (n: number) =>
    sentimentTotal ? Math.round((n / sentimentTotal) * 100) : 0;

  return (
    <Page
      title={t("AI insights")}
      actions={
        <div className="flex items-center gap-2">
          {list.length > 0 ? (
            <Select value={report?.id} onValueChange={setSelectedId}>
              <SelectTrigger
                className="h-9 w-47.5"
                aria-label={t("Report date")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {list.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {shortDate(r.date)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Button onClick={runGenerate} disabled={generate.isPending}>
            <Icon
              icon={
                generate.isPending
                  ? "solar:loader-linear"
                  : "solar:sparkles-linear"
              }
              className={cn("size-4", generate.isPending && "animate-spin")}
              aria-hidden
            />
            {generate.isPending
              ? t("Analysing…")
              : report
                ? t("Regenerate")
                : t("Generate report")}
          </Button>
        </div>
      }
      className="gap-6 px-(--gutter) py-6"
    >
      {isLoading && !reports ? (
        <ReportSkeleton />
      ) : isError && !reports ? (
        <div className="bg-card rounded-xl border">
          <ErrorState
            description={t("Insight reports couldn't load. Try again.")}
            onRetry={() => refetch()}
          />
        </div>
      ) : !report ? (
        <div className="bg-card rounded-xl border">
          <EmptyState
            icon={
              <Icon
                icon="solar:sparkles-bold-duotone"
                className="size-10"
                aria-hidden
              />
            }
            title={t("No insight report yet")}
            description={t(
              "Reports are generated every morning from the previous day's conversations. Generate one now to see it here.",
            )}
            action={{ label: t("Generate report"), onClick: runGenerate }}
          />
        </div>
      ) : (
        <div
          className={cn(
            "flex flex-col gap-6 transition-opacity",
            generate.isPending && "opacity-60",
          )}
        >
          <p className="text-muted-foreground -mt-2 text-sm">
            {tx("Report for {day}", {
              day: (
                <span className="text-foreground font-medium">
                  {longDate(report.date)}
                </span>
              ),
            })}
            {report.generatedAt
              ? ` · ${t("made at {time}", { time: `${formatClock(report.generatedAt)} WIB` })}`
              : ""}
            {isFetching && !generate.isPending ? ` · ${t("updating…")}` : ""}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t("Conversations analysed")}
              icon="solar:dialog-linear"
              value={report.totalAnalyzed}
              resetKey={report.id}
              hint={t("from this day")}
            />
            <StatCard
              label={t("Positive")}
              icon="solar:smile-circle-linear"
              value={s.positive}
              resetKey={report.id}
              badge={`${pct(s.positive)}%`}
              hint={t("customers happy or satisfied")}
            />
            <StatCard
              label={t("Neutral")}
              icon="solar:expressionless-circle-linear"
              value={s.neutral}
              resetKey={report.id}
              badge={`${pct(s.neutral)}%`}
              hint={t("questions and routine chats")}
            />
            <StatCard
              label={t("Negative")}
              icon="solar:sad-circle-linear"
              value={s.negative}
              resetKey={report.id}
              badge={`${pct(s.negative)}%`}
              tone={
                s.negative > 0 && pct(s.negative) >= 25
                  ? "attention"
                  : "default"
              }
              hint={t("frustrated or complaining")}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <SectionCard
              title={t("Top topics")}
              description={t("What customers talked about most")}
              className="xl:col-span-2"
            >
              {report.topTopics?.length ? (
                <TopicsChart topics={report.topTopics} />
              ) : (
                <EmptyState
                  title={t("No topics")}
                  description={t("No topic stood out on this day.")}
                  className="py-8"
                />
              )}
            </SectionCard>
            <SectionCard
              title={t("Sentiment")}
              description={t("How customers felt")}
            >
              {sentimentTotal ? (
                <SentimentChart sentiment={s} />
              ) : (
                <EmptyState title={t("No sentiment data")} className="py-8" />
              )}
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {TEAMS().map((team) => (
              <TeamCard key={team.title} team={team} report={report} />
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <SectionCard
              title={t("Most asked questions")}
              description={t("With a suggested answer for the knowledge base")}
            >
              {report.topFaqs?.length ? (
                <ol className="-mx-5 -my-2 flex flex-col divide-y">
                  {report.topFaqs.map((faq, i) => (
                    <li key={i} className="flex gap-3 px-5 py-3">
                      <span className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums">
                        {i + 1}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm leading-snug font-medium">
                            {faq.question}
                          </p>
                          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                            {faq.count}×
                          </span>
                        </div>
                        <p className="text-muted-foreground text-sm leading-relaxed">
                          {faq.suggestedAnswer}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  title={t("No frequent questions")}
                  className="py-8"
                />
              )}
            </SectionCard>

            <SectionCard
              title={t("Top issues")}
              description={t("Problems that came up most often")}
            >
              {report.topIssues?.length ? (
                <ul className="-mx-5 -my-2 flex flex-col divide-y">
                  {report.topIssues.map((issue, i) => (
                    <li key={i} className="flex items-center gap-3 px-5 py-3">
                      <Icon
                        icon="solar:danger-triangle-linear"
                        className="text-warning size-4 shrink-0"
                        aria-hidden
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <p className="text-sm font-medium">{issue.issue}</p>
                        <p className="text-muted-foreground text-xs">
                          {tn(issue.count, "{n} report", "{n} reports")}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold capitalize",
                          SEVERITY[issue.severity] ?? "bg-muted",
                        )}
                      >
                        {issue.severity}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title={t("No issues reported")} className="py-8" />
              )}
            </SectionCard>
          </div>
        </div>
      )}
    </Page>
  );
}

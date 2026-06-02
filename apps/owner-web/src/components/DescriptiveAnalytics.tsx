"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Loader2,
  MessageSquare,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  ThumbsUp,
  AlertCircle,
  BarChart3,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { useAuth } from "@/app/contexts/AuthContext";
import { mapToChartData, themeLabel } from "@/lib/analytics-labels";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

const SENTIMENT_COLORS: Record<string, string> = {
  Positive: "#34d399",
  Neutral: "#fbbf24",
  Negative: "#f87171",
};

const EMOJI_COLORS: Record<string, string> = {
  Excellent: "#14b8a6",
  Good: "#34d399",
  Neutral: "#fbbf24",
  Poor: "#fb923c",
  "Very Poor": "#f87171",
};

const TOOLTIP_STYLE = {
  backgroundColor: "rgba(15, 23, 42, 0.96)",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "12px",
  color: "#f8fafc",
  boxShadow: "0 12px 40px rgba(0,0,0,0.45)",
};

const GRID_STROKE = "rgba(255, 255, 255, 0.06)";
const AXIS_TICK = { fill: "#94a3b8", fontSize: 11 };

function renderPieLabel(props: {
  cx?: number;
  cy?: number;
  midAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
  percent?: number;
}) {
  const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, percent = 0 } = props;
  if (percent < 0.08) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      fill="#f8fafc"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={11}
      fontWeight={700}
    >
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
}

export default function DescriptiveAnalytics({ showHeader = true }: { showHeader?: boolean }) {
  const { token } = useAuth();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/feedbacks/insights`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) setData(await res.json());
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const metrics = useMemo(() => {
    if (!data) return null;
    const s = (data.sentiment_summary as Record<string, number>) || {};
    const pos = (s.positive || 0) + (s.very_positive || 0);
    const neu = s.neutral || 0;
    const neg = (s.negative || 0) + (s.very_negative || 0);
    const analyzed = Number(data.total_analyzed ?? 0);
    const totalFb = Number(data.total_feedbacks ?? 0);
    const denom = pos + neu + neg;
    const positivePct = denom > 0 ? Math.round((pos / denom) * 100) : 0;

    const complaints = (data.complaint_themes as Record<string, number>) || {};
    const topComplaint = Object.entries(complaints).sort((a, b) => b[1] - a[1])[0];

    return { pos, neu, neg, analyzed, totalFb, positivePct, topComplaint };
  }, [data]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-12 flex flex-col items-center justify-center gap-3 min-h-[280px]">
        <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
        <p className="text-sm text-slate-400">Loading feedback insights…</p>
      </div>
    );
  }

  if (!data || !metrics || metrics.analyzed === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-12 text-center">
        <div className="w-14 h-14 rounded-2xl bg-teal-500/10 flex items-center justify-center mx-auto mb-4">
          <MessageSquare className="w-7 h-7 text-teal-400/80" />
        </div>
        <h3 className="text-lg font-semibold text-white mb-2">No review analytics yet</h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
          Charts appear when customers leave written reviews. Emoji-only ratings still count toward
          satisfaction, but themes need review text.
        </p>
      </div>
    );
  }

  const sentimentChart = [
    { name: "Positive", value: metrics.pos },
    { name: "Neutral", value: metrics.neu },
    { name: "Negative", value: metrics.neg },
  ].filter((x) => x.value > 0);

  const emojiChart = Object.entries((data.emoji_summary as Record<string, number>) || {})
    .map(([name, value]) => ({ name, value: Number(value) }))
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value);

  const themeChart = mapToChartData(data.theme_summary as Record<string, number>, 8);
  const strengthChart = mapToChartData(data.compliment_themes as Record<string, number>, 5);
  const improveChart = mapToChartData(data.complaint_themes as Record<string, number>, 5);

  return (
    <div className="space-y-5">
      {showHeader && (
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-400/90 mb-1">
              Customer intelligence
            </p>
            <h2 className="text-2xl font-bold text-white tracking-tight">Feedback analytics</h2>
            <p className="text-sm text-slate-400 mt-1">
              Sentiment and themes from your shop&apos;s reviews (English & Hiligaynon)
            </p>
          </div>
          {metrics.topComplaint && metrics.topComplaint[1] > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 max-w-sm">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-amber-200/90 uppercase tracking-wide">
                  Priority focus
                </p>
                <p className="text-sm font-medium text-white mt-0.5">
                  {themeLabel(String(metrics.topComplaint[0]))}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Total reviews"
          value={metrics.totalFb}
          icon={<MessageSquare className="w-4 h-4" />}
          accent="from-teal-500/20 to-transparent"
        />
        <KpiCard
          label="Text analyzed"
          value={metrics.analyzed}
          icon={<BarChart3 className="w-4 h-4" />}
          accent="from-slate-500/20 to-transparent"
        />
        <KpiCard
          label="Positive sentiment"
          value={`${metrics.positivePct}%`}
          icon={<TrendingUp className="w-4 h-4" />}
          accent="from-emerald-500/20 to-transparent"
          valueClass="text-emerald-400"
        />
        <KpiCard
          label="Neutral · Negative"
          value={`${metrics.neu} · ${metrics.neg}`}
          icon={<Minus className="w-4 h-4" />}
          accent="from-amber-500/10 to-transparent"
          valueClass="text-slate-200"
          small
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartPanel
          title="Review sentiment"
          description="From written customer reviews"
          icon={<Sparkles className="w-4 h-4 text-emerald-400" />}
        >
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={sentimentChart}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={58}
                outerRadius={88}
                paddingAngle={2}
                stroke="transparent"
                labelLine={false}
                label={renderPieLabel}
              >
                {sentimentChart.map((entry) => (
                  <Cell key={entry.name} fill={SENTIMENT_COLORS[entry.name]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend
                verticalAlign="bottom"
                height={36}
                iconType="circle"
                formatter={(value) => (
                  <span className="text-slate-300 text-xs">{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          title="Emoji ratings"
          description="Quick satisfaction from all reviews"
          icon={<MessageSquare className="w-4 h-4 text-teal-400" />}
        >
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={emojiChart}
              layout="vertical"
              margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} horizontal={false} />
              <XAxis type="number" tick={AXIS_TICK} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="name"
                width={76}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
              <Bar dataKey="value" name="Reviews" barSize={14} radius={[0, 6, 6, 0]}>
                {emojiChart.map((e) => (
                  <Cell key={e.name} fill={EMOJI_COLORS[e.name] || "#14b8a6"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          title="Topics customers mention"
          description="Service, staff, price, cleanliness, and more"
          icon={<BarChart3 className="w-4 h-4 text-teal-400" />}
          className="lg:col-span-2"
        >
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={themeChart} margin={{ top: 8, right: 8, left: 0, bottom: 56 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
              <XAxis
                dataKey="name"
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                angle={-32}
                textAnchor="end"
                height={56}
                interval={0}
              />
              <YAxis
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                width={32}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(20,184,166,0.12)" }} />
              <Bar
                dataKey="value"
                name="Mentions"
                fill="#14b8a6"
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          title="Strengths"
          description="What customers praise most"
          icon={<ThumbsUp className="w-4 h-4 text-emerald-400" />}
        >
          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={strengthChart.length ? strengthChart : [{ name: "—", value: 0 }]}
              layout="vertical"
              margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} horizontal={false} />
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={120}
                tick={{ ...AXIS_TICK, fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" fill="#34d399" barSize={12} radius={[0, 4, 4, 0]} name="Praise" />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          title="Needs improvement"
          description="Common complaint themes"
          icon={<TrendingDown className="w-4 h-4 text-red-400" />}
        >
          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={improveChart.length ? improveChart : [{ name: "—", value: 0 }]}
              layout="vertical"
              margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} horizontal={false} />
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="name"
                width={120}
                tick={{ ...AXIS_TICK, fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" fill="#f87171" barSize={12} radius={[0, 4, 4, 0]} name="Issues" />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  accent,
  valueClass = "text-white",
  small,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  accent: string;
  valueClass?: string;
  small?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-white/10 bg-gradient-to-br ${accent} p-4 flex flex-col gap-2`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</span>
        <span className="text-slate-500">{icon}</span>
      </div>
      <p className={`${small ? "text-lg" : "text-2xl"} font-bold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

function ChartPanel({
  title,
  description,
  icon,
  children,
  className = "",
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden ${className}`}
    >
      <div className="px-5 pt-5 pb-3 border-b border-white/5 flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-white/5 flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{description}</p>
        </div>
      </div>
      <div className="px-3 pb-4 pt-2">{children}</div>
    </div>
  );
}

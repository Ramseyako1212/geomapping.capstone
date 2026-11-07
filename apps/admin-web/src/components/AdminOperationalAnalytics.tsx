"use client";

import { useMemo } from "react";
import {
  BarChart3,
  Users,
  Store,
  Layers,
  ScrollText,
  CalendarCheck,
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

const ROLE_COLORS: Record<string, string> = {
  customer: "#0d9488",
  owner: "#0284c7",
  admin: "#475569",
};

const LOG_COLORS: Record<string, string> = {
  info: "#0d9488",
  warning: "#d97706",
  critical: "#dc2626",
};

const LAYER_LABELS: Record<string, string> = {
  public_restroom: "Restrooms",
  peso_vendo: "Peso vendo",
  fuel_station: "Fuel",
  atm: "ATM",
  convenience_store: "Stores",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: "10px",
  padding: "10px 14px",
  fontSize: "12px",
  color: "#0f172a",
  boxShadow: "0 4px 12px rgba(15, 23, 42, 0.08)",
};

const GRID_STROKE = "#e2e8f0";
const AXIS_TICK = { fill: "#64748b", fontSize: 11 };
const TOOLTIP_CURSOR = { fill: "rgba(15, 23, 42, 0.04)" };

export type AdminAnalyticsPayload = {
  users_by_role: { customer: number; owner: number; admin: number };
  signups_last_7_days: { date: string; label: string; count: number }[];
  signups_by_role_week: { customer: number; owner: number; admin: number };
  shop_queue: { pending: number; under_review: number; approved: number; rejected: number };
  registrations_last_7_days: { date: string; label: string; count: number }[];
  logs_24h: { total: number; info: number; warning: number; critical: number };
  infrastructure_by_type: { layer_type: string; count: number }[];
  map_layers_total: number;
};

type Props = {
  analytics: AdminAnalyticsPayload | null;
};

export default function AdminOperationalAnalytics({ analytics }: Props) {
  const rolePie = useMemo(() => {
    if (!analytics) return [];
    const { users_by_role: r } = analytics;
    return [
      { name: "Customers", value: r.customer, key: "customer" },
      { name: "Owners", value: r.owner, key: "owner" },
      { name: "Admins", value: r.admin, key: "admin" },
    ].filter((d) => d.value > 0);
  }, [analytics]);

  const signupTrend = useMemo(
    () => analytics?.signups_last_7_days?.map((d) => ({ day: d.label, signups: d.count })) ?? [],
    [analytics]
  );

  const registrationTrend = useMemo(
    () =>
      analytics?.registrations_last_7_days?.map((d) => ({
        day: d.label,
        date: d.date,
        registrations: d.count,
      })) ?? [],
    [analytics]
  );

  const weekRegistrations = useMemo(
    () => registrationTrend.reduce((sum, d) => sum + d.registrations, 0),
    [registrationTrend]
  );

  const logBars = useMemo(() => {
    if (!analytics) return [];
    const l = analytics.logs_24h;
    return [
      { name: "Info", count: l.info, fill: LOG_COLORS.info },
      { name: "Warning", count: l.warning, fill: LOG_COLORS.warning },
      { name: "Critical", count: l.critical, fill: LOG_COLORS.critical },
    ];
  }, [analytics]);

  const infraBars = useMemo(
    () =>
      (analytics?.infrastructure_by_type ?? []).map((row) => ({
        name: LAYER_LABELS[row.layer_type] || row.layer_type,
        nodes: row.count,
      })),
    [analytics]
  );

  const weekSignups =
    analytics &&
    analytics.signups_by_role_week.customer +
      analytics.signups_by_role_week.owner +
      analytics.signups_by_role_week.admin;

  if (!analytics) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2.5 pl-1">
        <BarChart3 className="w-4 h-4 text-teal-700" />
        <h2 className="text-xs font-bold text-slate-500 tracking-wider uppercase">
          Platform Analytics
        </h2>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          {
            icon: Users,
            label: "Accounts",
            value:
              analytics.users_by_role.customer +
              analytics.users_by_role.owner +
              analytics.users_by_role.admin,
            sub: `${analytics.users_by_role.customer} customers · ${analytics.users_by_role.owner} owners`,
            iconBox: "bg-teal-50 border-teal-200 text-teal-700",
            topBorder: "border-t-[#0d9488]",
          },
          {
            icon: Store,
            label: "Shop queue",
            value: analytics.shop_queue.pending + analytics.shop_queue.under_review,
            sub: `${analytics.shop_queue.approved} approved · ${analytics.shop_queue.rejected} rejected`,
            iconBox: "bg-blue-50 border-blue-200 text-blue-700",
            topBorder: "border-t-[#0284c7]",
          },
          {
            icon: Layers,
            label: "Add-on map layers",
            value: analytics.map_layers_total,
            sub: "Restrooms, vendo & add-ons",
            iconBox: "bg-emerald-50 border-emerald-200 text-emerald-700",
            topBorder: "border-t-[#059669]",
          },
          {
            icon: ScrollText,
            label: "Audit (24h)",
            value: analytics.logs_24h.total,
            sub: `${analytics.logs_24h.critical} critical events`,
            iconBox: "bg-indigo-50 border-indigo-200 text-indigo-700",
            topBorder: "border-t-[#4f46e5]",
          },
        ].map((kpi, i) => (
          <div key={i} className={`glass-card dashboard-card p-4 border-t-[3px] ${kpi.topBorder}`}>
            <div className={`w-8 h-8 rounded-lg border flex items-center justify-center mb-2.5 shadow-sm ${kpi.iconBox}`}>
              <kpi.icon className="w-4 h-4" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tracking-tight">{kpi.value}</div>
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">
              {kpi.label}
            </div>
            <div className="text-[11px] text-slate-500 font-medium mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">
              New signups (7 days)
            </span>
            <span className="text-xs font-bold text-teal-700">{weekSignups ?? 0} total</span>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={signupTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={TOOLTIP_CURSOR} />
                <Bar dataKey="signups" fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">
            Users by role
          </span>
          <div className="h-[220px]">
            {rolePie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 font-semibold uppercase tracking-wider">
                No users yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rolePie}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {rolePie.map((entry) => (
                      <Cell key={entry.key} fill={ROLE_COLORS[entry.key]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} cursor={false} />
                  <Legend
                    wrapperStyle={{ fontSize: "12px", color: "#475569" }}
                    formatter={(value) => <span className="text-slate-700 font-medium">{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">
              Carwash registrations (7 days)
            </span>
            <span className="text-xs font-bold text-emerald-700">{weekRegistrations} submitted</span>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={registrationTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={TOOLTIP_CURSOR}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as { date?: string; day?: string } | undefined;
                    if (row?.date) {
                      try {
                        return new Date(`${row.date}T12:00:00`).toLocaleDateString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        });
                      } catch {
                        return row.day ?? "";
                      }
                    }
                    return row?.day ?? "";
                  }}
                  formatter={(value) => [`${value}`, "Registrations"]}
                />
                <Bar dataKey="registrations" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">
              System logs (24h)
            </span>
            <CalendarCheck className="w-4 h-4 text-slate-400" />
          </div>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={logBars} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="name" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={TOOLTIP_CURSOR} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {logBars.map((entry, index) => (
                    <Cell key={index} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {infraBars.length > 0 && (
        <div className="glass-card p-4 space-y-3">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wide">
            Infrastructure nodes by type
          </span>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={infraBars} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="name" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={TOOLTIP_CURSOR} />
                <Bar dataKey="nodes" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}

"use client";

import { useMemo } from "react";
import Link from "next/link";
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
  customer: "#2dd4bf",
  owner: "#38bdf8",
  admin: "#a78bfa",
};

const LOG_COLORS: Record<string, string> = {
  info: "#34d399",
  warning: "#fbbf24",
  critical: "#f87171",
};

const LAYER_LABELS: Record<string, string> = {
  public_restroom: "Restrooms",
  peso_vendo: "Peso vendo",
  fuel_station: "Fuel",
  atm: "ATM",
  convenience_store: "Stores",
};

const TOOLTIP_STYLE = {
  backgroundColor: "rgba(15, 23, 42, 0.96)",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "12px",
  color: "#f8fafc",
};

const GRID_STROKE = "rgba(255, 255, 255, 0.06)";
const AXIS_TICK = { fill: "#94a3b8", fontSize: 11 };
/** Recharts default tooltip cursor is light gray — clashes with dark UI */
const TOOLTIP_CURSOR = { fill: "rgba(255, 255, 255, 0.05)" };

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
      <div className="flex items-center gap-3 pl-2">
        <BarChart3 className="w-4 h-4 text-teal-400" />
        <h2 className="text-[10px] font-black text-white/30 tracking-[0.4em] uppercase">
          Platform Analytics
        </h2>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          {
            icon: Users,
            label: "Accounts",
            value:
              analytics.users_by_role.customer +
              analytics.users_by_role.owner +
              analytics.users_by_role.admin,
            sub: `${analytics.users_by_role.customer} customers · ${analytics.users_by_role.owner} owners`,
          },
          {
            icon: Store,
            label: "Shop queue",
            value: analytics.shop_queue.pending + analytics.shop_queue.under_review,
            sub: `${analytics.shop_queue.approved} approved · ${analytics.shop_queue.rejected} rejected`,
            href: "/dashboard/approvals?tab=pending&focus=queue",
          },
          {
            icon: Layers,
            label: "Add-on map layers",
            value: analytics.map_layers_total,
            sub: "Restrooms, vendo & add-ons",
            href: "/dashboard/infrastructure",
          },
          {
            icon: ScrollText,
            label: "Audit (24h)",
            value: analytics.logs_24h.total,
            sub: `${analytics.logs_24h.critical} critical events`,
            href: "/dashboard/logs?tab=system",
          },
        ].map((kpi, i) => {
          const className = "glass-card dashboard-card p-4 block hover:bg-white/5 transition-all";
          const body = (
            <>
              <kpi.icon className="w-4 h-4 text-teal-400/80 mb-2" />
              <div className="text-2xl font-black text-white tracking-tight">{kpi.value}</div>
              <div className="text-[10px] font-black text-white/50 uppercase tracking-widest mt-1">
                {kpi.label}
              </div>
              <div className="text-[9px] text-white/25 font-bold mt-1">{kpi.sub}</div>
            </>
          );
          if ("href" in kpi && kpi.href) {
            return (
              <Link key={i} href={kpi.href} className={className}>
                {body}
              </Link>
            );
          }
          return (
            <div key={i} className={className}>
              {body}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
              New signups (7 days)
            </span>
            <span className="text-[10px] font-bold text-teal-400">{weekSignups ?? 0} total</span>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={signupTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="day" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={TOOLTIP_CURSOR} />
                <Bar dataKey="signups" fill="#14b8a6" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
            Users by role
          </span>
          <div className="h-[220px]">
            {rolePie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[10px] text-white/20 font-bold uppercase tracking-widest">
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
                    wrapperStyle={{ fontSize: "11px", color: "#94a3b8" }}
                    formatter={(value) => <span className="text-white/70">{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
              Carwash registrations (7 days)
            </span>
            <span className="text-[10px] font-bold text-emerald-400">{weekRegistrations} submitted</span>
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
                <Bar dataKey="registrations" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
              System logs (24h)
            </span>
            <CalendarCheck className="w-3.5 h-3.5 text-white/30" />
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
          <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">
            Infrastructure nodes by type
          </span>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={infraBars} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
                <XAxis dataKey="name" tick={AXIS_TICK} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={TOOLTIP_CURSOR} />
                <Bar dataKey="nodes" fill="#22d3ee" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}

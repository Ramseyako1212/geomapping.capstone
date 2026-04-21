'use client';

import {
  TrendingUp,
  TrendingDown,
  CheckCircle,
  XCircle,
  Sparkles,
  ChevronRight,
  Clock,
  User,
  Calendar,
  Users,
  UserCog,
  Settings,
  Star,
  ThumbsUp,
  ThumbsDown
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line
} from "recharts";

const weeklyData = [
  { day: "Mon", value: 8, id: "mon" },
  { day: "Tue", value: 15, id: "tue" },
  { day: "Wed", value: 12, id: "wed" },
  { day: "Thu", value: 18, id: "thu" },
  { day: "Fri", value: 25, id: "fri" },
  { day: "Sat", value: 30, id: "sat" },
  { day: "Sun", value: 22, id: "sun" },
];

interface StatCardProps {
  icon: React.ReactNode;
  title: string;
  value: string | number;
  trend?: string;
  trendUp?: boolean;
  iconBg: string;
  iconColor: string;
  subtitle?: string;
}

function StatCard({ icon, title, value, trend, trendUp, iconBg, iconColor, subtitle }: StatCardProps) {
  return (
    <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-11 h-11 rounded-xl ${iconBg} flex items-center justify-center`}>
          <div className={iconColor}>{icon}</div>
        </div>
        {trend && (
          <div className={`flex items-center gap-0.5 text-xs font-bold ${trendUp ? 'text-green-600' : 'text-red-600'}`}>
            {trendUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend}
          </div>
        )}
      </div>
      <div className="text-2xl font-bold text-gray-900 mb-0.5">{value}</div>
      <div className="text-xs text-gray-500 font-medium">{title}</div>
      {subtitle && <div className="text-[10px] text-gray-400 mt-0.5">{subtitle}</div>}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div className="space-y-4">
      {/* Date Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Today's Overview</h1>
          <div className="flex items-center gap-1.5 mt-1">
            <Calendar size={12} className="text-gray-400" />
            <p className="text-xs text-gray-500">Friday, March 13, 2026</p>
          </div>
        </div>
      </div>

      {/* Stats Grid - 2 columns */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard
          icon={<div className="w-5 h-5 bg-blue-500 rounded-full animate-pulse" />}
          title="Active Queue"
          value="8"
          trend="+2%"
          trendUp={true}
          iconBg="bg-blue-50"
          iconColor="text-blue-500"
          subtitle="customers waiting"
        />
        <StatCard
          icon={<CheckCircle size={20} />}
          title="Completed Today"
          value="23"
          trend="+8%"
          trendUp={true}
          iconBg="bg-green-50"
          iconColor="text-green-500"
          subtitle="services done"
        />
        <StatCard
          icon={<XCircle size={20} />}
          title="No-Shows"
          value="2"
          trend="-3%"
          trendUp={false}
          iconBg="bg-red-50"
          iconColor="text-red-500"
          subtitle="missed bookings"
        />
        <StatCard
          icon={<Sparkles size={20} />}
          title="Points Earned"
          value="1.2K"
          iconBg="bg-purple-50"
          iconColor="text-purple-500"
          subtitle="today by customers"
        />
      </div>

      {/* Weekly Chart */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-900">This Week's Activity</h2>
          <button className="text-xs text-teal-600 font-semibold">View All</button>
        </div>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={weeklyData} key="weekly-chart">
            <XAxis
              dataKey="day"
              tick={{ fontSize: 10 }}
              stroke="#9ca3af"
              axisLine={false}
              tickLine={false}
              interval={0}
            />
            <YAxis
              tick={{ fontSize: 10 }}
              stroke="#9ca3af"
              axisLine={false}
              tickLine={false}
              width={25}
              interval={0}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'white',
                border: '1px solid #e5e7eb',
                borderRadius: '12px',
                fontSize: '11px',
                padding: '8px 12px'
              }}
              isAnimationActive={false}
              cursor={false}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#14b8a6"
              strokeWidth={3}
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <h2 className="text-sm font-bold text-gray-900 mb-3">Quick Actions</h2>
        <div className="grid grid-cols-2 gap-3">
          <button className="bg-teal-500 text-white rounded-2xl p-5 active:scale-95 transition-transform shadow-sm flex flex-col items-center justify-center gap-2.5">
            <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-lg flex items-center justify-center">
              <Users size={20} className="text-white" />
            </div>
            <div className="text-sm font-bold">Manage Queue</div>
          </button>
          <button className="bg-purple-500 text-white rounded-2xl p-5 active:scale-95 transition-transform shadow-sm flex flex-col items-center justify-center gap-2.5">
            <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-lg flex items-center justify-center">
              <UserCog size={20} className="text-white" />
            </div>
            <div className="text-sm font-bold">Manage Staff</div>
          </button>
          <button className="bg-blue-500 text-white rounded-2xl p-5 active:scale-95 transition-transform shadow-sm flex flex-col items-center justify-center gap-2.5">
            <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-lg flex items-center justify-center">
              <TrendingUp size={20} className="text-white" />
            </div>
            <div className="text-sm font-bold">View Reports</div>
          </button>
          <button className="bg-orange-500 text-white rounded-2xl p-5 active:scale-95 transition-transform shadow-sm flex flex-col items-center justify-center gap-2.5">
            <div className="w-10 h-10 bg-white/20 backdrop-blur-sm rounded-lg flex items-center justify-center">
              <Settings size={20} className="text-white" />
            </div>
            <div className="text-sm font-bold">Settings</div>
          </button>
        </div>
      </div>

      {/* Ratings & Reviews Analytics */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-gray-900">Ratings & Reviews</h2>
          <button className="text-xs text-teal-600 font-semibold flex items-center gap-1">
            View All <ChevronRight size={12} />
          </button>
        </div>

        {/* Overall Rating Summary */}
        <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl p-4 mb-4">
          <div className="flex items-center gap-4">
            <div className="text-center">
              <div className="text-4xl font-bold text-gray-900">4.8</div>
              <div className="flex items-center justify-center gap-0.5 my-1">
                {[...Array(5)].map((_, i) => (
                  <Star key={`overall-${i}`} size={14} className={i < 5 ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                ))}
              </div>
              <div className="text-[10px] text-gray-600">Based on 127 reviews</div>
            </div>
            <div className="flex-1 space-y-1.5">
              {[
                { stars: 5, count: 89, percentage: 70 },
                { stars: 4, count: 28, percentage: 22 },
                { stars: 3, count: 7, percentage: 5.5 },
                { stars: 2, count: 2, percentage: 1.6 },
                { stars: 1, count: 1, percentage: 0.8 },
              ].map((rating) => (
                <div key={rating.stars} className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5 w-8">
                    <Star size={10} className="fill-amber-400 text-amber-400" />
                    <span className="text-[10px] font-semibold text-gray-700">{rating.stars}</span>
                  </div>
                  <div className="flex-1 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full"
                      style={{ width: `${rating.percentage}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-gray-600 w-6 text-right">{rating.count}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sentiment Analysis */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="bg-green-50 rounded-xl p-3 border border-green-100">
            <div className="flex items-center justify-center mb-2">
              <div className="w-8 h-8 bg-green-500 rounded-lg flex items-center justify-center">
                <ThumbsUp size={16} className="text-white" />
              </div>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-green-700">75%</div>
              <div className="text-[10px] text-green-700 font-semibold mt-1">Positive</div>
              <div className="text-[9px] text-green-600 mt-0.5">95 of 127</div>
            </div>
          </div>
          <div className="bg-gray-50 rounded-xl p-3 border border-gray-200">
            <div className="flex items-center justify-center mb-2">
              <div className="w-8 h-8 bg-gray-400 rounded-lg flex items-center justify-center">
                <Star size={16} className="text-white" />
              </div>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-gray-700">17%</div>
              <div className="text-[10px] text-gray-700 font-semibold mt-1">Neutral</div>
              <div className="text-[9px] text-gray-600 mt-0.5">22 of 127</div>
            </div>
          </div>
          <div className="bg-red-50 rounded-xl p-3 border border-red-100">
            <div className="flex items-center justify-center mb-2">
              <div className="w-8 h-8 bg-red-500 rounded-lg flex items-center justify-center">
                <ThumbsDown size={16} className="text-white" />
              </div>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-red-700">8%</div>
              <div className="text-[10px] text-red-700 font-semibold mt-1">Negative</div>
              <div className="text-[9px] text-red-600 mt-0.5">10 of 127</div>
            </div>
          </div>
        </div>

        {/* Top Keywords */}
        <div className="mb-4">
          <div className="text-xs font-semibold text-gray-700 mb-2">Common Feedback</div>
          <div className="flex flex-wrap gap-2">
            {[
              { keyword: "Excellent service", count: 45, positive: true },
              { keyword: "Quick wash", count: 38, positive: true },
              { keyword: "Friendly staff", count: 32, positive: true },
              { keyword: "Long wait", count: 8, positive: false },
              { keyword: "Spotless car", count: 28, positive: true },
            ].map((item, index) => (
              <div
                key={index}
                className={`px-3 py-1.5 rounded-full text-[10px] font-semibold ${
                  item.positive
                    ? "bg-green-100 text-green-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {item.keyword} ({item.count})
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Reviews - Positive & Negative */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-900">Recent Reviews</h2>
        </div>

        <div className="space-y-3">
          {/* Positive Reviews */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <ThumbsUp size={14} className="text-green-600" />
              <div className="text-xs font-bold text-green-700">Positive Feedback</div>
            </div>
            <div className="space-y-2">
              {[
                { name: "Emily Johnson", rating: 5, comment: "Amazing service! The team was super fast and my car looks brand new. Definitely coming back!", time: "2 hours ago" },
                { name: "Mark Stevens", rating: 5, comment: "Best car wash in town. They pay attention to every detail and the staff is very friendly.", time: "5 hours ago" },
                { name: "Lisa Chen", rating: 4, comment: "Great experience overall. Quick turnaround and good quality wash. Just wish they had more shade in the waiting area.", time: "1 day ago" },
              ].map((review, index) => (
                <div key={index} className="bg-green-50 border border-green-100 rounded-xl p-3">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-green-200 rounded-full flex items-center justify-center">
                        <User size={14} className="text-green-700" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-gray-900">{review.name}</div>
                        <div className="flex items-center gap-0.5 mt-0.5">
                          {[...Array(5)].map((_, i) => (
                            <Star key={`positive-${index}-${i}`} size={10} className={i < review.rating ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="text-[9px] text-gray-400">{review.time}</div>
                  </div>
                  <p className="text-[11px] text-gray-700 leading-relaxed">{review.comment}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Negative Reviews */}
          <div>
            <div className="flex items-center gap-1.5 mb-2">
              <ThumbsDown size={14} className="text-red-600" />
              <div className="text-xs font-bold text-red-700">Needs Improvement</div>
            </div>
            <div className="space-y-2">
              {[
                { name: "Robert Miller", rating: 2, comment: "Waited over 45 minutes even though I had an appointment. The wash was fine but the wait time is unacceptable.", time: "3 hours ago" },
                { name: "Susan Parker", rating: 3, comment: "Service is okay but a bit pricey compared to other car washes. Also, some spots were missed on my car.", time: "1 day ago" },
              ].map((review, index) => (
                <div key={index} className="bg-red-50 border border-red-100 rounded-xl p-3">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 bg-red-200 rounded-full flex items-center justify-center">
                        <User size={14} className="text-red-700" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-gray-900">{review.name}</div>
                        <div className="flex items-center gap-0.5 mt-0.5">
                          {[...Array(5)].map((_, i) => (
                            <Star key={`negative-${index}-${i}`} size={10} className={i < review.rating ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="text-[9px] text-gray-400">{review.time}</div>
                  </div>
                  <p className="text-[11px] text-gray-700 leading-relaxed">{review.comment}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-900">Recent Activity</h2>
          <button className="text-xs text-teal-600 font-semibold flex items-center gap-1">
            See All <ChevronRight size={12} />
          </button>
        </div>
        <div className="space-y-2.5">
          {[
            { time: "10:30 AM", action: "New booking received", customer: "John Doe", icon: "🔔", color: "bg-blue-50" },
            { time: "10:15 AM", action: "Service completed", customer: "Jane Smith", icon: "✅", color: "bg-green-50" },
            { time: "10:00 AM", action: "Customer checked in", customer: "Mike Johnson", icon: "👋", color: "bg-purple-50" },
            { time: "09:45 AM", action: "Promo redeemed", customer: "Sarah W.", icon: "🎫", color: "bg-orange-50" },
          ].map((activity, index) => (
            <div
              key={index}
              className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors"
            >
              <div className={`w-10 h-10 ${activity.color} rounded-xl flex items-center justify-center text-lg flex-shrink-0`}>
                {activity.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-gray-900">{activity.action}</div>
                <div className="text-[10px] text-gray-500 truncate">{activity.customer}</div>
              </div>
              <div className="text-[10px] text-gray-400 whitespace-nowrap">{activity.time}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

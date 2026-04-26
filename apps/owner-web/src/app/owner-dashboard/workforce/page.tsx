"use client";

import { 
  Users, 
  UserPlus, 
  CheckSquare, 
  TrendingUp, 
  Calendar,
  Clock,
  Award,
  ChevronRight,
  Plus,
  Search,
  Filter
} from "lucide-react";
import { useStaff } from '@/app/contexts/StaffContext';
import { useRouter } from 'next/navigation';

export default function WorkforcePage() {
  const router = useRouter();
  const { staff } = useStaff();

  const activeStaff = staff.filter(s => s.status !== 'offline');
  const tasksCompleted = staff.reduce((sum, s) => sum + s.tasksCompleted, 0);

  const statusColors = {
    available: "bg-green-100 text-green-700",
    break: "bg-yellow-100 text-yellow-700",
    offline: "bg-gray-100 text-gray-500",
    busy: "bg-orange-100 text-orange-700",
  };

  const statusDots = {
    available: "bg-green-500",
    break: "bg-yellow-500",
    offline: "bg-gray-400",
    busy: "bg-orange-500",
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Workforce Management</h1>
        <p className="text-sm text-gray-500">Manage employees and monitor performance</p>
      </div>

      {/* Summary Cards - 3 columns for mobile */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="w-10 h-10 bg-teal-50 rounded-xl flex items-center justify-center mx-auto mb-2">
            <Users className="text-teal-500" size={18} />
          </div>
          <div className="text-xl font-bold text-gray-900">{staff.length}</div>
          <div className="text-[10px] text-gray-600">Total Staff</div>
        </div>

        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="w-10 h-10 bg-green-50 rounded-xl flex items-center justify-center mx-auto mb-2">
            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
          </div>
          <div className="text-xl font-bold text-green-600">{activeStaff.length}</div>
          <div className="text-[10px] text-gray-600">On Duty</div>
        </div>

        <div className="bg-white rounded-xl p-3 border border-gray-200 text-center">
          <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center mx-auto mb-2">
            <CheckSquare className="text-blue-500" size={18} />
          </div>
          <div className="text-xl font-bold text-gray-900">{tasksCompleted}</div>
          <div className="text-[10px] text-gray-600">Tasks Done</div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button 
          onClick={() => router.push('/owner-dashboard/add-staff')}
          className="bg-teal-500 hover:bg-teal-600 active:scale-95 text-white px-4 py-4 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-teal-500/30"
        >
          <UserPlus size={20} />
          <span className="text-sm">Add Employee</span>
        </button>
        <button className="bg-blue-500 hover:bg-blue-600 active:scale-95 text-white px-4 py-4 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-500/30">
          <Plus size={20} />
          <span className="text-sm">Assign Task</span>
        </button>
      </div>

      {/* Performance Overview */}
      <div className="bg-gradient-to-br from-teal-500 to-teal-600 rounded-2xl p-5 text-white">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-sm opacity-90 mb-1">Today's Performance</div>
            <div className="text-2xl font-bold">93% Efficiency</div>
          </div>
          <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-xl flex items-center justify-center">
            <TrendingUp size={24} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/20">
          <div>
            <div className="text-xs opacity-75">Completed</div>
            <div className="text-lg font-bold">45/52</div>
          </div>
          <div>
            <div className="text-xs opacity-75">In Progress</div>
            <div className="text-lg font-bold">7</div>
          </div>
          <div>
            <div className="text-xs opacity-75">Avg. Time</div>
            <div className="text-lg font-bold">18min</div>
          </div>
        </div>
      </div>

      {/* Search and Filter */}
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input 
            type="text" 
            placeholder="Search employees..." 
            className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
        <button className="bg-white border border-gray-200 p-3 rounded-xl active:scale-95 transition-transform">
          <Filter size={20} className="text-gray-600" />
        </button>
      </div>

      {/* Employee List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">Active Employees</h2>
          <button className="text-xs text-teal-600 font-semibold flex items-center gap-1">
            View All <ChevronRight size={12} />
          </button>
        </div>
        
        {staff.map((employee) => (
          <div 
            key={employee.id} 
            className="bg-white rounded-2xl p-4 border border-gray-200 active:scale-[0.98] transition-transform"
          >
            {/* Employee Header */}
            <div className="flex items-start gap-3 mb-3">
              <div className="relative">
                <div className="w-12 h-12 bg-teal-500 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-bold text-sm">{employee.avatar}</span>
                </div>
                <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 ${statusDots[employee.status]} rounded-full border-2 border-white`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-sm font-bold text-gray-900 truncate">{employee.name}</h3>
                  <span className={`px-2 py-0.5 ${statusColors[employee.status]} text-[10px] font-bold rounded-full capitalize`}>
                    {employee.status}
                  </span>
                </div>
                <p className="text-xs text-gray-500">{employee.role}</p>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-1 text-amber-500">
                  <Award size={14} />
                  <span className="text-sm font-bold">{employee.efficiency}%</span>
                </div>
                <div className="text-[10px] text-gray-500">efficiency</div>
              </div>
            </div>

            {/* Task Progress */}
            <div className="bg-gray-50 rounded-xl p-3 mb-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-600 font-semibold">Tasks Progress</span>
                <span className="text-xs font-bold text-gray-900">
                  {employee.tasksCompleted}/{employee.tasksAssigned}
                </span>
              </div>
              <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-teal-500 rounded-full transition-all"
                  style={{ width: `${employee.tasksAssigned > 0 ? (employee.tasksCompleted / employee.tasksAssigned) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Shift Info & Actions */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-gray-500">
                <Clock size={12} />
                <span className="text-xs">{employee.shiftStart} - {employee.shiftEnd}</span>
              </div>
              <button className="bg-teal-500 active:bg-teal-600 text-white px-4 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95">
                Assign Task
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <h3 className="text-sm font-bold text-gray-900 mb-3">Recent Task Completions</h3>
        <div className="space-y-2">
          {[
            { employee: "Emily Brown", task: "Premium Wash #127", time: "2 min ago", duration: "15 min" },
            { employee: "Michael Chen", task: "Basic Wash #126", time: "8 min ago", duration: "12 min" },
            { employee: "Sarah Johnson", task: "Interior Detail #125", time: "15 min ago", duration: "25 min" },
          ].map((activity, idx) => (
            <div key={idx} className="flex items-center justify-between p-3 bg-green-50 rounded-xl border border-green-100">
              <div className="flex-1">
                <div className="text-xs font-bold text-gray-900">{activity.employee}</div>
                <div className="text-[10px] text-gray-500">{activity.task}</div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-green-600">{activity.duration}</div>
                <div className="text-[10px] text-gray-500">{activity.time}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState, useMemo } from "react";
import { 
  Users, UserCog, ShieldAlert, Search, LayoutGrid, 
  User, CheckCircle2, XCircle, MoreVertical, X,
  Shield, Mail, Calendar, Activity, Zap
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

type PlatformUser = {
  user_id: string;
  email: string;
  role: 'customer' | 'owner' | 'admin';
  is_active: boolean;
  created_at: string;
  is_email_verified: boolean;
  full_name: string;
  contact_number: string | null;
};

export default function PlatformUsersPage() {
  const { token } = useAuth();
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");
  
  const [selectedUser, setSelectedUser] = useState<PlatformUser | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_URL}/admin/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setUsers(data.data);
      }
    } catch (err) {
      console.error("Failed to fetch users", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchUsers();
  }, [token]);

  const toggleUserStatus = async (user_id: string, currentStatus: boolean) => {
    try {
      const response = await fetch(`${API_URL}/admin/users/${user_id}/status`, {
        method: 'PATCH',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ is_active: !currentStatus })
      });
      const data = await response.json();
      if (data.success) {
        setUsers(users.map(u => u.user_id === user_id ? { ...u, is_active: !currentStatus } : u));
        if (selectedUser?.user_id === user_id) {
          setSelectedUser({ ...selectedUser, is_active: !currentStatus });
        }
      }
    } catch (err) {
      alert("Failed to update status.");
    }
  };

  const filteredUsers = useMemo(() => {
    return users.filter(user => {
      const matchesSearch = user.full_name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            user.email.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesTab = activeTab === "all" || user.role === activeTab;
      return matchesSearch && matchesTab;
    });
  }, [users, searchQuery, activeTab]);

  const stats = useMemo(() => {
    return {
      total: users.length,
      customers: users.filter(u => u.role === 'customer').length,
      owners: users.filter(u => u.role === 'owner').length,
      admins: users.filter(u => u.role === 'admin').length,
    };
  }, [users]);

  const tabs = [
    { id: "all", label: "ALL PERSONNEL", icon: LayoutGrid },
    { id: "customer", label: "CUSTOMERS", icon: User },
    { id: "owner", label: "OWNERS", icon: UserCog },
    { id: "admin", label: "ADMINS", icon: ShieldAlert },
  ];

  return (
    <div className="p-10 space-y-12 animate-in fade-in duration-500 relative">
      {/* Header */}
      <div className="flex items-end justify-between border-b border-white/5 pb-8">
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-teal-400">
            <Zap size={16} className="animate-pulse" />
            <span className="text-[10px] font-black tracking-[0.4em] uppercase">User Directory Active</span>
          </div>
          <h1 className="text-5xl font-black italic tracking-tighter uppercase leading-none">Platform Users</h1>
          <p className="text-white/40 text-xs font-bold tracking-widest uppercase">Global Identity & Access Management</p>
        </div>
      </div>

      {/* Telemetry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {[
          { label: "TOTAL NETWORK", value: stats.total, color: "text-white" },
          { label: "ACTIVE CUSTOMERS", value: stats.customers, color: "text-blue-400" },
          { label: "VERIFIED OWNERS", value: stats.owners, color: "text-amber-400" },
          { label: "SYSTEM ADMINS", value: stats.admins, color: "text-red-400" }
        ].map((stat, i) => (
          <div key={i} className="glass-card p-6 border-l-4 border-l-teal-500/50">
            <div className="text-[10px] font-black text-white/40 tracking-[0.2em] uppercase mb-2">{stat.label}</div>
            <div className={`text-4xl font-black tracking-tighter ${stat.color}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        <div className="flex gap-2 p-1.5 bg-white/5 rounded-[20px] border border-white/5 shrink-0 overflow-x-auto max-w-full">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-3 px-6 py-3 rounded-2xl text-[10px] font-black tracking-widest transition-all whitespace-nowrap ${
                activeTab === tab.id ? "bg-white text-teal-900 shadow-lg" : "text-white/40 hover:text-white hover:bg-white/5"
              }`}
            >
              <tab.icon size={14} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 w-full">
          <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-white/20" size={18} />
          <input 
            type="text" 
            placeholder="Search identities..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white/5 border border-white/5 rounded-2xl py-4 pl-16 pr-6 text-sm font-bold placeholder:text-white/10 focus:outline-none focus:ring-2 focus:ring-teal-500/20 transition-all"
          />
        </div>
      </div>

      {/* Data Grid */}
      <div className="glass-card overflow-hidden">
        {isLoading ? (
          <div className="p-24 flex flex-col items-center justify-center gap-6 opacity-40">
            <Activity className="w-12 h-12 animate-pulse text-teal-500" />
            <span className="text-[10px] font-black tracking-[0.3em] uppercase">Retrieving Identities...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/5 text-[10px] font-black tracking-[0.2em] text-white/30 uppercase">
                  <th className="p-6 font-black">Identity</th>
                  <th className="p-6 font-black">Clearance</th>
                  <th className="p-6 font-black">Network Status</th>
                  <th className="p-6 font-black">Join Date</th>
                  <th className="p-6 text-right font-black">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.map(user => (
                  <tr key={user.user_id} className="hover:bg-white/5 transition-colors group">
                    <td className="p-6">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-teal-500/20 flex items-center justify-center text-teal-400 font-black shadow-inner border border-teal-500/30">
                          {user.full_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-sm tracking-tight group-hover:text-teal-400 transition-colors">{user.full_name}</div>
                          <div className="text-[10px] text-white/40 tracking-wider">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-6">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest ${
                        user.role === 'admin' ? 'bg-red-500/20 text-red-400' :
                        user.role === 'owner' ? 'bg-amber-500/20 text-amber-400' :
                        'bg-blue-500/20 text-blue-400'
                      }`}>
                        {user.role === 'admin' ? <ShieldAlert size={10} /> :
                         user.role === 'owner' ? <UserCog size={10} /> : <User size={10} />}
                        {user.role}
                      </span>
                    </td>
                    <td className="p-6">
                      <label className="flex items-center gap-3 cursor-pointer group/toggle">
                        <div className={`w-10 h-5 rounded-full p-1 transition-all ${user.is_active ? 'bg-green-500/50 border border-green-500/50' : 'bg-red-500/20 border border-red-500/30'}`}>
                          <div className={`w-3 h-3 rounded-full bg-white shadow-sm transition-all ${user.is_active ? 'translate-x-5' : 'translate-x-0'}`} />
                        </div>
                        <input 
                          type="checkbox" className="hidden"
                          checked={user.is_active}
                          onChange={() => toggleUserStatus(user.user_id, user.is_active)}
                        />
                        <span className={`text-[10px] font-black tracking-widest uppercase ${user.is_active ? 'text-green-400' : 'text-red-400'}`}>
                          {user.is_active ? 'ACTIVE' : 'SUSPENDED'}
                        </span>
                      </label>
                    </td>
                    <td className="p-6">
                      <div className="text-[11px] font-bold text-white/60">
                        {new Date(user.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                      </div>
                    </td>
                    <td className="p-6 text-right">
                      <button 
                        onClick={() => setSelectedUser(user)}
                        className="px-4 py-2 bg-white/5 hover:bg-white text-white/50 hover:text-teal-900 rounded-xl text-[10px] font-black tracking-widest uppercase transition-all"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredUsers.length === 0 && (
              <div className="p-12 text-center text-[10px] font-black tracking-[0.3em] uppercase text-white/20">
                No identities match criteria
              </div>
            )}
          </div>
        )}
      </div>

      {/* Details Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-end p-0 md:p-6 bg-teal-950/80 backdrop-blur-sm transition-all duration-500">
          <div className="absolute inset-0" onClick={() => setSelectedUser(null)} />
          <div className="relative glass-card w-full h-full md:h-auto md:w-[450px] overflow-hidden animate-in slide-in-from-right duration-300 flex flex-col md:rounded-3xl border-r-0 md:border-r">
            
            {/* Modal Header */}
            <div className="p-8 border-b border-white/5 flex items-start justify-between bg-white/5">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-teal-500 flex items-center justify-center text-white font-black text-2xl shadow-xl shadow-teal-500/20">
                  {selectedUser.full_name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-xl font-black italic tracking-tighter uppercase">{selectedUser.full_name}</h2>
                  <span className={`inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest ${
                    selectedUser.role === 'admin' ? 'bg-red-500/20 text-red-400' :
                    selectedUser.role === 'owner' ? 'bg-amber-500/20 text-amber-400' :
                    'bg-blue-500/20 text-blue-400'
                  }`}>
                    {selectedUser.role} clearance
                  </span>
                </div>
              </div>
              <button onClick={() => setSelectedUser(null)} className="text-white/20 hover:text-white transition-colors bg-white/5 hover:bg-white/20 p-2 rounded-xl">
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-8 space-y-8 overflow-y-auto flex-1">
              
              {/* Identity Data */}
              <div className="space-y-4">
                <h3 className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase border-b border-white/5 pb-2">Identity Matrix</h3>
                
                <div className="glass-card p-4 flex items-center gap-4 border-white/5">
                  <Mail className="text-white/20" size={16} />
                  <div>
                    <div className="text-[9px] text-white/40 font-black tracking-widest uppercase">Email Link</div>
                    <div className="text-sm font-bold mt-0.5">{selectedUser.email}</div>
                  </div>
                  {selectedUser.is_email_verified ? 
                    <CheckCircle2 className="text-green-500 ml-auto" size={16} /> : 
                    <XCircle className="text-red-500 ml-auto" size={16} />
                  }
                </div>

                <div className="glass-card p-4 flex items-center gap-4 border-white/5">
                  <Activity className="text-white/20" size={16} />
                  <div>
                    <div className="text-[9px] text-white/40 font-black tracking-widest uppercase">Contact Num</div>
                    <div className="text-sm font-bold mt-0.5">{selectedUser.contact_number || "UNASSIGNED"}</div>
                  </div>
                </div>

                <div className="glass-card p-4 flex items-center gap-4 border-white/5">
                  <Calendar className="text-white/20" size={16} />
                  <div>
                    <div className="text-[9px] text-white/40 font-black tracking-widest uppercase">Initial Sync</div>
                    <div className="text-sm font-bold mt-0.5">{new Date(selectedUser.created_at).toLocaleString()}</div>
                  </div>
                </div>
              </div>

              {/* Status Control */}
              <div className="space-y-4">
                <h3 className="text-[10px] font-black text-white/30 tracking-[0.2em] uppercase border-b border-white/5 pb-2">Network Control</h3>
                <div className="glass-card p-6 border-white/5 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-black uppercase">Account Status</div>
                    <div className="text-[10px] text-white/40 font-bold mt-1">Suspend access instantly</div>
                  </div>
                  <label className="flex items-center gap-3 cursor-pointer group/toggle">
                    <div className={`w-12 h-6 rounded-full p-1 transition-all ${selectedUser.is_active ? 'bg-green-500/50' : 'bg-red-500/50'}`}>
                      <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-all ${selectedUser.is_active ? 'translate-x-6' : 'translate-x-0'}`} />
                    </div>
                    <input 
                      type="checkbox" className="hidden"
                      checked={selectedUser.is_active}
                      onChange={() => toggleUserStatus(selectedUser.user_id, selectedUser.is_active)}
                    />
                  </label>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  UserCog, ShieldAlert, Search, LayoutGrid,
  User, CheckCircle2, XCircle, X,
  Shield, Mail, Calendar, Activity, Zap,
  Store, MapPin, Phone, Award, Coins, Hash, FileBadge,
  ClipboardList, Inbox, BadgeCheck, KeyRound,
  Trash2, Loader2, AlertTriangle, AlertCircle
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";

type Role = 'customer' | 'owner' | 'admin';

type PlatformUser = {
  user_id: string;
  email: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  is_email_verified: boolean;
  full_name: string;
  contact_number: string | null;
  profile_image_url?: string | null;
  linked_profiles?: { has_owner: boolean; has_customer: boolean };
  clearance?: 'owner/customer' | 'owner' | 'customer' | 'admin' | 'none' | string;
  owner_id?: string | null;
  customer_id?: string | null;
  rejection_count?: number;
};

type RejectionRecord = {
  id: string;
  rejection_date: string;
  rejection_reason: string;
  notes?: string;
  shop_name?: string;
  reviewed_by_name?: string | null;
  source?: string;
};

type UserDetail = {
  user: {
    user_id: string;
    email: string;
    role: Role;
    is_active: boolean;
    is_email_verified: boolean;
    has_google: boolean;
    has_password: boolean;
    created_at: string;
    updated_at: string | null;
    owner_id?: string | null;
    customer_id?: string | null;
  };
  rejection_count?: number;
  rejections?: RejectionRecord[];
  profile: any | null;
  owner_profile?: any | null;
  customer_profile?: any | null;
  admin_profile?: any | null;
  owner_id?: string | null;
  customer_id?: string | null;
  shops?: ShopDetail[];
  pending_shops?: PendingShopDetail[];
  rewards?: RewardsDetail | null;
  appointment_stats?: Record<string, number>;
  linked_profiles?: { has_owner: boolean; has_customer: boolean };
};

type ShopServiceSummary = {
  service_id: string;
  service_name: string;
  price: number | null;
  estimated_duration_minutes: number | null;
  is_active: boolean;
};

type ShopDetail = {
  shop_id: string;
  business_id: string;
  shop_name: string;
  shop_description: string | null;
  shop_address: string;
  latitude: number;
  longitude: number;
  contact_number: string;
  queue_capacity: number | null;
  rules_description: string | null;
  grants_reward_points: boolean;
  accepts_point_redemption: boolean;
  min_points_for_redemption: number | null;
  reward_type: 'points' | 'percent' | string;
  reward_value: number | null;
  shop_photo_url: string | null;
  created_at: string;
  updated_at: string | null;
  approval_date: string | null;
  service_count: number;
  staff_count: number;
  services?: ShopServiceSummary[];
  owner_id?: string | null;
  owner_name?: string | null;
  owner_email?: string | null;
  shop_email?: string | null;
};

type PendingShopDetail = {
  pending_id: string;
  shop_name: string;
  shop_address: string;
  contact_number: string | null;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | string;
  submission_date: string;
  review_notes: string | null;
  queue_capacity: number | null;
  business_permit_url?: string | null;
  personal_id_type?: string | null;
  personal_id_front_url?: string | null;
  personal_id_back_url?: string | null;
  shop_photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  owner_id?: string | null;
  owner_name?: string | null;
  owner_email?: string | null;
  shop_email?: string | null;
};

type RewardsDetail = {
  reward_id: string;
  total_points_earned: number;
  total_points_redeemed: number;
  current_balance: number;
  last_updated: string;
};

const formatDate = (iso: string | null | undefined, withTime = false) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, withTime
      ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
      : { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
};

const ownerPersonalIdType = (detail: UserDetail) => {
  const fromRegistration = detail.pending_shops?.find((p) => p.personal_id_type)?.personal_id_type
    ?? detail.pending_shops?.[0]?.personal_id_type;
  return fromRegistration || detail.profile?.government_id_type || "—";
};

const profilePhotoUrl = (
  user?: Pick<PlatformUser, 'profile_image_url'> | null,
  profile?: { profile_image_url?: string | null; profile_picture?: string | null } | null,
) => user?.profile_image_url || profile?.profile_image_url || profile?.profile_picture || null;

function UserAvatar({
  name,
  imageUrl,
  size = "md",
}: {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [imgError, setImgError] = useState(false);
  const initial = (name?.charAt(0) || "?").toUpperCase();
  const showImage = Boolean(imageUrl) && !imgError;

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const sizeClass =
    size === "sm"
      ? "w-10 h-10 rounded-xl text-base"
      : size === "lg"
        ? "w-16 h-16 rounded-2xl text-2xl"
        : "w-12 h-12 rounded-xl text-lg";

  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden flex items-center justify-center font-black shadow-inner border ${
        showImage
          ? "border-white/10 bg-black/20"
          : size === "lg"
            ? "bg-teal-500 text-white border-transparent shadow-xl shadow-teal-500/20"
            : "bg-teal-500/20 text-teal-400 border-teal-500/30"
      }`}
    >
      {showImage ? (
        <img
          src={imageUrl!}
          alt={name}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
        />
      ) : (
        initial
      )}
    </div>
  );
}

type ConfirmAction =
  | { type: "suspend"; user: PlatformUser }
  | { type: "reactivate"; user: PlatformUser }
  | { type: "delete"; user: PlatformUser; customerOnly?: boolean };

export default function PlatformUsersPage() {
  const { token, user: currentUser } = useAuth();
  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");

  const [selectedUser, setSelectedUser] = useState<PlatformUser | null>(null);
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Create Owner Modal state
  const [isCreateOwnerOpen, setIsCreateOwnerOpen] = useState(false);
  const [createOwnerForm, setCreateOwnerForm] = useState({
    fullName: "",
    email: "",
    password: "",
    contactNumber: "",
  });
  const [createOwnerLoading, setCreateOwnerLoading] = useState(false);
  const [createOwnerError, setCreateOwnerError] = useState<string | null>(null);
  const [createOwnerRejectionCheck, setCreateOwnerRejectionCheck] = useState<{
    checking: boolean;
    checkedEmail: string;
    data: {
      rejection_count: number;
      rejections: RejectionRecord[];
      has_prior_rejections: boolean;
    } | null;
  }>({
    checking: false,
    checkedEmail: "",
    data: null,
  });

  const checkEmailRejections = async (emailToCheck: string) => {
    const email = emailToCheck.trim();
    if (!email || !email.includes('@')) {
      setCreateOwnerRejectionCheck({ checking: false, checkedEmail: "", data: null });
      return;
    }
    setCreateOwnerRejectionCheck(prev => ({ ...prev, checking: true }));
    try {
      const res = await apiFetch(`/admin/users/check-rejections?email=${encodeURIComponent(email)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await res.json();
      if (result.success) {
        setCreateOwnerRejectionCheck({
          checking: false,
          checkedEmail: email,
          data: result.data ?? result,
        });
      } else {
        setCreateOwnerRejectionCheck({ checking: false, checkedEmail: email, data: null });
      }
    } catch {
      setCreateOwnerRejectionCheck({ checking: false, checkedEmail: email, data: null });
    }
  };

  const handleCreateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateOwnerError(null);
    setCreateOwnerLoading(true);
    try {
      const res = await apiFetch('/admin/users/create-owner', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          email: createOwnerForm.email.trim(),
          password: createOwnerForm.password,
          full_name: createOwnerForm.fullName.trim(),
          contact_number: createOwnerForm.contactNumber.trim(),
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create owner account');
      }
      setSaveNotice(`Owner account created successfully for ${createOwnerForm.email}`);
      setTimeout(() => setSaveNotice(null), 5000);
      setIsCreateOwnerOpen(false);
      setCreateOwnerForm({ fullName: "", email: "", password: "", contactNumber: "" });
      setCreateOwnerRejectionCheck({ checking: false, checkedEmail: "", data: null });
      fetchUsers();
    } catch (err: any) {
      setCreateOwnerError(err.message || 'Failed to create owner account');
    } finally {
      setCreateOwnerLoading(false);
    }
  };

  const isSelf = useCallback(
    (userId: string) => currentUser?.user_id === userId,
    [currentUser?.user_id]
  );

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const response = await apiFetch('/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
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

  useEffect(() => {
    if (!selectedUser) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDetails();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [selectedUser]);

  const openDetails = async (user: PlatformUser) => {
    setSelectedUser(user);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await apiFetch(`/admin/users/${user.user_id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setDetail(data.data);
        setSelectedUser((prev) => {
          if (!prev || prev.user_id !== user.user_id) return prev;
          const linked = data.data.linked_profiles as
            | { has_owner?: boolean; has_customer?: boolean }
            | undefined;
          let clearance = prev.clearance;
          if (data.data.user?.role === 'admin') {
            clearance = 'admin';
          } else if (linked?.has_customer && linked?.has_owner) {
            clearance = 'owner/customer';
          } else if (linked?.has_owner) {
            clearance = 'owner';
          } else if (linked?.has_customer) {
            clearance = 'customer';
          }
          return {
            ...prev,
            full_name: data.data.profile?.full_name || prev.full_name,
            contact_number: data.data.profile?.contact_number ?? prev.contact_number,
            profile_image_url:
              data.data.profile?.profile_image_url ||
              data.data.profile?.profile_picture ||
              prev.profile_image_url ||
              null,
            linked_profiles: linked
              ? {
                  has_owner: !!linked.has_owner,
                  has_customer: !!linked.has_customer,
                }
              : prev.linked_profiles,
            clearance,
          };
        });
      } else {
        setDetailError(data.error || 'Failed to load user detail.');
      }
    } catch (err) {
      console.error('Failed to load user detail', err);
      setDetailError('Network error while loading user detail.');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetails = () => {
    setSelectedUser(null);
    setDetail(null);
    setDetailError(null);
  };

  const refreshDetail = async (userId: string) => {
    try {
      const response = await apiFetch(`/admin/users/${userId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setDetail(data.data);
        setSelectedUser((prev) => {
          if (!prev || prev.user_id !== userId) return prev;
          const linked = data.data.linked_profiles as
            | { has_owner?: boolean; has_customer?: boolean }
            | undefined;
          let clearance = prev.clearance;
          if (data.data.user?.role === 'admin') {
            clearance = 'admin';
          } else if (linked?.has_customer && linked?.has_owner) {
            clearance = 'owner/customer';
          } else if (linked?.has_owner) {
            clearance = 'owner';
          } else if (linked?.has_customer) {
            clearance = 'customer';
          }
          return {
            ...prev,
            full_name: data.data.profile?.full_name || prev.full_name,
            contact_number: data.data.profile?.contact_number ?? prev.contact_number,
            profile_image_url:
              data.data.profile?.profile_image_url ||
              data.data.profile?.profile_picture ||
              prev.profile_image_url ||
              null,
            role: data.data.user.role,
            is_active: data.data.user.is_active,
            linked_profiles: linked
              ? {
                  has_owner: !!linked.has_owner,
                  has_customer: !!linked.has_customer,
                }
              : prev.linked_profiles,
            clearance,
          };
        });
      }
    } catch {
      /* drawer may stay on stale data */
    }
  };

  const setStatus = async (user: PlatformUser, is_active: boolean) => {
    if (!token) return;
    setActionLoading(true);
    setFormError(null);
    try {
      const response = await apiFetch(`/admin/users/${user.user_id}/status`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_active }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setFormError(data.error || "Failed to update account status");
        return;
      }
      setSaveNotice(is_active ? "Account reactivated" : "Account deactivated");
      setConfirmAction(null);
      await fetchUsers();
      if (selectedUser?.user_id === user.user_id) {
        await refreshDetail(user.user_id);
      }
    } catch {
      setFormError("Network error while updating status");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!token || !confirmAction || confirmAction.type !== "delete") return;
    const target = confirmAction.user;
    const customerOnly = !!confirmAction.customerOnly;
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setFormError('Please type DELETE to confirm permanent removal');
      return;
    }
    setActionLoading(true);
    setFormError(null);
    try {
      const endpoint = customerOnly
        ? `/admin/users/${target.user_id}?scope=customer_only&permanent=true`
        : `/admin/users/${target.user_id}?permanent=true`;
      const response = await apiFetch(endpoint, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setFormError(data.error || "Failed to remove user");
        return;
      }
      setSaveNotice(
        customerOnly
          ? "Customer profile removed. Owner account kept."
          : "User and all associated data permanently deleted from database.",
      );
      setConfirmAction(null);
      setDeleteConfirmText("");
      closeDetails();
      await fetchUsers();
    } catch {
      setFormError("Network error while removing user");
    } finally {
      setActionLoading(false);
    }
  };

  const handleBypassPurge = async (target: PlatformUser) => {
    if (!token || actionLoading) return;
    if (!window.confirm(`⚡ TESTING BYPASS: Permanently purge ${target.full_name} (${target.email}) and ALL related records immediately? This cannot be undone.`)) {
      return;
    }
    setActionLoading(true);
    setFormError(null);
    setDetailError(null);
    try {
      const response = await apiFetch(`/admin/users/${target.user_id}?permanent=true`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        const msg = data.error || "Failed to purge user";
        setFormError(msg);
        setDetailError(msg);
        setSaveNotice(`Error: ${msg}`);
        return;
      }
      setSaveNotice(`⚡ User ${target.email} permanently purged from database.`);
      setConfirmAction(null);
      closeDetails();
      await fetchUsers();
    } catch {
      const msg = "Network error while purging user";
      setFormError(msg);
      setDetailError(msg);
      setSaveNotice(`Error: ${msg}`);
    } finally {
      setActionLoading(false);
    }
  };

  useEffect(() => {
    if (!saveNotice) return;
    const t = setTimeout(() => setSaveNotice(null), 4000);
    return () => clearTimeout(t);
  }, [saveNotice]);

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
    <div className="dashboard-page animate-in fade-in duration-500 relative">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 dashboard-page-header">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-slate-400">
            <UserCog size={15} />
            <span className="text-xs font-semibold tracking-wider uppercase">User Directory</span>
          </div>
          <h1 className="dashboard-title">Platform Users</h1>
          <p className="text-slate-400 text-xs font-medium tracking-wide">Identity & Access Management</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreateOwnerError(null);
            setIsCreateOwnerOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold tracking-wider uppercase transition-all shadow-sm shrink-0"
        >
          <UserCog size={15} />
          Create Owner Account
        </button>
      </div>

      {saveNotice && (
        <div className="glass-card px-4 py-3 border border-emerald-500/30 text-emerald-400 text-xs font-bold tracking-wider uppercase flex items-center gap-2">
          <CheckCircle2 size={16} />
          {saveNotice}
        </div>
      )}

      {/* Telemetry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 dashboard-grid">
        {[
          { label: "TOTAL NETWORK", value: stats.total, color: "text-slate-100" },
          { label: "ACTIVE CUSTOMERS", value: stats.customers, color: "text-blue-400" },
          { label: "VERIFIED OWNERS", value: stats.owners, color: "text-amber-400" },
          { label: "SYSTEM ADMINS", value: stats.admins, color: "text-red-400" }
        ].map((stat, i) => (
          <div key={i} className="glass-card dashboard-card">
            <div className="text-xs font-semibold text-slate-400 tracking-wider uppercase mb-1.5">{stat.label}</div>
            <div className={`dashboard-stat-value ${stat.color}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row gap-3 items-start">
        <div className="flex gap-1.5 p-1 bg-white rounded-xl border border-slate-200 shadow-xs shrink-0 overflow-x-auto max-w-full">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold tracking-wider uppercase transition-all whitespace-nowrap focus:outline-none ${
                activeTab === tab.id
                  ? "brand-gradient-surface bg-gradient-to-r from-[#065f46] via-[#0d9488] to-[#1e3a8a] text-white shadow-sm"
                  : "text-slate-600 hover:text-teal-800 hover:bg-teal-50/70"
              }`}
            >
              <tab.icon size={14} className={activeTab === tab.id ? "text-white" : "text-teal-700"} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
          <input 
            type="text" 
            placeholder="Search users by name or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-900/60 border border-slate-800 rounded-xl py-2.5 pl-11 pr-4 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 transition-all"
          />
        </div>
      </div>

      {/* Data Grid */}
      <div className="glass-card overflow-hidden">
        {isLoading ? (
          <div className="dashboard-empty opacity-40">
            <Activity className="w-12 h-12 animate-pulse text-teal-500" />
            <span className="text-[10px] font-black tracking-[0.3em] uppercase">Retrieving Identities...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/5 text-[10px] font-black tracking-[0.2em] text-white/30 uppercase">
                  <th className="dashboard-table-head font-black">Identity</th>
                  <th className="dashboard-table-head font-black">Clearance</th>
                  <th className="dashboard-table-head font-black">Network Status</th>
                  <th className="dashboard-table-head font-black">Join Date</th>
                  <th className="dashboard-table-head text-right font-black">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredUsers.map(user => (
                  <tr key={user.user_id} className="hover:bg-white/5 transition-colors group">
                    <td className="dashboard-table-cell">
                      <div className="flex items-center gap-4">
                        <UserAvatar name={user.full_name} imageUrl={user.profile_image_url} size="sm" />
                        <div>
                          <div className="font-bold text-sm tracking-tight group-hover:text-teal-400 transition-colors">{user.full_name}</div>
                          <div className="text-[10px] text-white/40 tracking-wider">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="dashboard-table-cell">
                      {(() => {
                        const clearance = user.clearance || user.role;
                        const isDual = clearance === 'owner/customer';
                        const isAdmin = clearance === 'admin' || user.role === 'admin';
                        const isOwner = !isDual && (clearance === 'owner' || user.role === 'owner');
                        return (
                          <div className="flex flex-col gap-1 items-start">
                            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest ${
                              isAdmin ? 'bg-red-500/20 text-red-400' :
                              isDual ? 'bg-teal-500/20 text-teal-300' :
                              isOwner ? 'bg-amber-500/20 text-amber-400' :
                              'bg-blue-500/20 text-blue-400'
                            }`}>
                              {isAdmin ? <ShieldAlert size={10} /> :
                               isDual ? <Shield size={10} /> :
                               isOwner ? <UserCog size={10} /> : <User size={10} />}
                              {isDual ? 'Owner / Customer' : clearance}
                            </span>
                            {isDual && (
                              <span className="text-[9px] font-bold uppercase tracking-widest text-white/35">
                                Active: {user.role}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="dashboard-table-cell">
                      <span className={`text-[10px] font-black tracking-widest uppercase ${
                        user.is_active ? 'text-green-400' : 'text-red-400'
                      }`}>
                        {user.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                      </span>
                    </td>
                    <td className="dashboard-table-cell">
                      <div className="text-[11px] font-bold text-white/60">
                        {new Date(user.created_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                      </div>
                    </td>
                    <td className="dashboard-table-cell text-right">
                      <div className="flex items-center justify-end gap-2">
                        {!isSelf(user.user_id) && (
                          user.is_active ? (
                            <>
                              <button
                                onClick={() => {
                                  setFormError(null);
                                  setConfirmAction({ type: "suspend", user });
                                }}
                                className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all"
                              >
                                Deactivate
                              </button>
                              <button
                                onClick={() => {
                                  setFormError(null);
                                  setDeleteConfirmText("");
                                  setConfirmAction({ type: "delete", user, customerOnly: false });
                                }}
                                className="px-2.5 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 rounded-lg text-xs font-bold uppercase tracking-wider transition-all"
                              >
                                Delete
                              </button>
                              <button
                                disabled={actionLoading}
                                onClick={() => handleBypassPurge(user)}
                                title="Testing Mode: Instant Bypass Purge (Deletes immediately without confirmation)"
                                className="px-2 py-1.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-50"
                              >
                                ⚡ BYPASS
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                onClick={() => {
                                  setFormError(null);
                                  setConfirmAction({ type: "reactivate", user });
                                }}
                                className="px-2.5 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all"
                              >
                                Reactivate
                              </button>
                              <button
                                onClick={() => {
                                  setFormError(null);
                                  setDeleteConfirmText("");
                                  setConfirmAction({ type: "delete", user, customerOnly: false });
                                }}
                                className="px-2.5 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30 rounded-lg text-xs font-bold uppercase tracking-wider transition-all"
                              >
                                Delete
                              </button>
                              <button
                                disabled={actionLoading}
                                onClick={() => handleBypassPurge(user)}
                                title="Testing Mode: Instant Bypass Purge (Deletes immediately without confirmation)"
                                className="px-2 py-1.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-50"
                              >
                                ⚡ BYPASS
                              </button>
                            </>
                          )
                        )}
                        <button 
                          onClick={() => openDetails(user)}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all"
                        >
                          Details
                        </button>
                      </div>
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

      {/* Details Drawer — full-height, wide panel */}
      {selectedUser && createPortal(
        <div className="fixed inset-0 z-[2000] flex items-stretch justify-end bg-teal-950/80 backdrop-blur-sm transition-all duration-500">
          <div className="absolute inset-0" onClick={closeDetails} aria-hidden />
          <div className="relative glass-card w-full sm:w-[min(920px,72vw)] h-full min-h-0 overflow-hidden animate-in slide-in-from-right duration-300 flex flex-col md:rounded-l-3xl border-r-0 shadow-2xl">

            {/* Drawer Header */}
            <div className="shrink-0 p-8 border-b border-white/5 flex items-start justify-between bg-white/5">
              <div className="flex items-center gap-4">
                <UserAvatar
                  name={selectedUser.full_name}
                  imageUrl={profilePhotoUrl(selectedUser, detail?.profile)}
                  size="lg"
                />
                <div>
                  <h2 className="text-xl font-black italic tracking-tighter uppercase">{selectedUser.full_name}</h2>
                  <span className={`inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest ${
                    selectedUser.clearance === 'owner/customer' ? 'bg-teal-500/20 text-teal-300' :
                    selectedUser.role === 'admin' ? 'bg-red-500/20 text-red-400' :
                    selectedUser.role === 'owner' ? 'bg-amber-500/20 text-amber-400' :
                    'bg-blue-500/20 text-blue-400'
                  }`}>
                    {selectedUser.clearance === 'owner/customer'
                      ? 'Owner / Customer clearance'
                      : `${selectedUser.role} clearance`}
                  </span>
                  {selectedUser.clearance === 'owner/customer' && (
                    <div className="mt-1.5 text-[9px] font-bold uppercase tracking-widest text-white/35">
                      Active session role: {selectedUser.role}
                    </div>
                  )}
                </div>
              </div>
              <button onClick={closeDetails} className="text-white/20 hover:text-white transition-colors bg-white/5 hover:bg-white/20 p-2 rounded-xl">
                <X size={20} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="infra-modal-body p-8 space-y-8 flex-1">
              {detailLoading && (
                <div className="flex flex-col items-center justify-center gap-4 py-20 opacity-50">
                  <Activity className="w-10 h-10 animate-pulse text-teal-500" />
                  <span className="text-[10px] font-black tracking-[0.3em] uppercase">Loading dossier...</span>
                </div>
              )}

              {!detailLoading && detailError && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-widest flex items-center gap-2">
                  <ShieldAlert size={14} /> {detailError}
                </div>
              )}

              {!detailLoading && !detailError && detail && (
                <>
                  {/* Account details */}
                  <DetailSection icon={Shield} label="Account details">
                    {profilePhotoUrl(selectedUser, detail.profile) && (
                      <DetailRow
                        icon={User}
                        label="Profile Photo"
                        value={
                          <img
                            src={profilePhotoUrl(selectedUser, detail.profile)!}
                            alt={`${selectedUser.full_name} profile`}
                            className="w-16 h-16 rounded-xl object-cover border border-white/10"
                          />
                        }
                      />
                    )}
                    <DetailRow icon={Mail} label="Email" value={detail.user.email}
                      trailing={detail.user.is_email_verified
                        ? <CheckCircle2 className="text-green-500" size={16} />
                        : <XCircle className="text-red-500" size={16} />
                      } />
                    <DetailRow icon={Phone} label="Contact"
                      value={selectedUser.contact_number || detail.profile?.contact_number || 'Unassigned'} />
                    <DetailRow icon={KeyRound} label="Auth Method"
                      value={
                        detail.user.has_google && detail.user.has_password ? 'Google + Password' :
                        detail.user.has_google ? 'Google OAuth' :
                        detail.user.has_password ? 'Email + Password' : 'Unknown'
                      } />
                    <DetailRow icon={Calendar} label="Joined"
                      value={formatDate(detail.user.created_at, true)} />
                    <DetailRow icon={Hash} label="User ID"
                      value={<span className="font-mono text-[10px] break-all">{detail.user.user_id}</span>} />
                    {(() => {
                      const ownerId = detail.owner_id || detail.owner_profile?.owner_id || detail.user.owner_id || (detail.profile && detail.profile.owner_id);
                      if (!ownerId) return null;
                      return (
                        <DetailRow icon={Hash} label="Owner ID"
                          value={<span className="font-mono text-[10px] break-all text-amber-300 font-bold">{ownerId}</span>} />
                      );
                    })()}
                    {(() => {
                      const customerId = detail.customer_id || detail.customer_profile?.customer_id || detail.user.customer_id || (detail.profile && detail.profile.customer_id);
                      if (!customerId) return null;
                      return (
                        <DetailRow icon={Hash} label="Customer ID"
                          value={<span className="font-mono text-[10px] break-all text-teal-300 font-bold">{customerId}</span>} />
                      );
                    })()}
                  </DetailSection>

                  {/* Dual-role banners (same email = customer + owner) */}
                  {(detail.linked_profiles?.has_customer && detail.linked_profiles?.has_owner) && (
                    <div className="rounded-xl border border-teal-500/25 bg-teal-500/10 px-4 py-3 text-[11px] text-teal-100/90 leading-relaxed">
                      This user has a <strong className="text-teal-50">Double Account</strong> (both Owner and Customer clearance on the same login).
                      They can book washes as a customer and manage registered carwash shops as an owner.
                    </div>
                  )}

                  {/* Owner-specific & Dual-role Owner section */}
                  {(detail.user.role === 'owner' || detail.linked_profiles?.has_owner || !!detail.owner_profile || !!detail.owner_id) && (
                    <>
                      <DetailSection icon={BadgeCheck} label="Owner Verification">
                        {(() => {
                          const ownerId = detail.owner_id || detail.owner_profile?.owner_id || detail.user.owner_id || (detail.profile && detail.profile.owner_id);
                          if (!ownerId) return null;
                          return (
                            <DetailRow icon={Hash} label="Owner ID"
                              value={<span className="font-mono text-[10px] break-all text-amber-300 font-bold">{ownerId}</span>} />
                          );
                        })()}
                        {(() => {
                          const ownerName = detail.owner_profile?.full_name || (detail.user.role === 'owner' ? detail.profile?.full_name : null) || selectedUser.full_name;
                          return (
                            <DetailRow icon={User} label="Owner Name"
                              value={<span className="font-bold text-white text-xs">{ownerName}</span>} />
                          );
                        })()}
                        <DetailRow icon={Mail} label="Owner Email"
                          value={<span className="text-white/90 text-xs font-medium">{detail.user.email}</span>} />
                        <DetailRow icon={Activity} label="Registration Status"
                          value={
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest ${
                              (detail.owner_profile?.registration_status || detail.profile?.registration_status) === 'approved' ? 'bg-green-500/20 text-green-400' :
                              (detail.owner_profile?.registration_status || detail.profile?.registration_status) === 'pending' ? 'bg-amber-500/20 text-amber-400' :
                              (detail.owner_profile?.registration_status || detail.profile?.registration_status) === 'suspended' ? 'bg-red-500/20 text-red-400' :
                              'bg-white/10 text-white/60'
                            }`}>
                              {detail.owner_profile?.registration_status || detail.profile?.registration_status || 'unknown'}
                            </span>
                          } />
                        <DetailRow icon={FileBadge} label="Personal ID Type"
                          value={detail.owner_profile?.government_id_type || ownerPersonalIdType(detail)} />
                        <DetailRow icon={Calendar} label="Owner Registered"
                          value={formatDate(detail.owner_profile?.date_registered || detail.profile?.date_registered)} />
                        <DetailRow
                          icon={AlertTriangle}
                          label="Total Rejections"
                          value={
                            <div className="flex items-center gap-2">
                              <span className={`font-black text-sm ${((detail.rejection_count ?? detail.owner_profile?.rejection_count ?? 0) > 0) ? 'text-red-400' : 'text-slate-200'}`}>
                                {detail.rejection_count ?? detail.owner_profile?.rejection_count ?? 0}
                              </span>
                              {((detail.rejection_count ?? detail.owner_profile?.rejection_count ?? 0) > 0) && (
                                <span className="text-[10px] uppercase tracking-wider font-bold text-red-400 bg-red-500/10 px-2 py-0.5 rounded border border-red-500/20">
                                  Repeat Rejections
                                </span>
                              )}
                            </div>
                          }
                        />
                      </DetailSection>

                      {(() => {
                        const rejections: RejectionRecord[] = (detail.rejections || detail.owner_profile?.rejections || []) as RejectionRecord[];
                        const count = detail.rejection_count ?? detail.owner_profile?.rejection_count ?? rejections.length;
                        if (count === 0 && rejections.length === 0) return null;
                        return (
                          <DetailSection icon={AlertTriangle} label={`Rejection History (${count})`}>
                            <div className="glass-card p-5 border-red-500/20 bg-red-500/5 space-y-3">
                              <div className="flex items-center justify-between text-xs border-b border-red-500/20 pb-2">
                                <span className="font-bold text-red-300 uppercase tracking-wider text-[10px]">
                                  Total Rejections: {count}
                                </span>
                                <span className="text-white/40 text-[10px]">
                                  {count} recorded application rejection{count === 1 ? '' : 's'}
                                </span>
                              </div>
                              {rejections.length > 0 ? (
                                <div className="space-y-2.5 pt-1">
                                  {rejections.map((rej: RejectionRecord, i: number) => (
                                    <div key={rej.id || i} className="p-3 rounded-xl bg-slate-950/60 border border-red-500/20 space-y-1.5 text-xs">
                                      <div className="flex items-center justify-between gap-2 text-[10px] text-white/50">
                                        <span className="font-mono text-red-400 font-bold">{formatDate(rej.rejection_date, true)}</span>
                                        <span>Reviewer: {rej.reviewed_by_name || 'Admin'}</span>
                                      </div>
                                      {rej.shop_name && (
                                        <div className="font-bold text-white text-xs">
                                          Shop: <span className="text-teal-300">{rej.shop_name}</span>
                                        </div>
                                      )}
                                      <div className="p-2.5 rounded-lg bg-white/5 border border-white/5 text-slate-200 text-xs leading-relaxed">
                                        <span className="text-red-400 font-bold uppercase text-[9px] tracking-wider block mb-1">Rejection Reason:</span>
                                        {rej.rejection_reason || rej.notes || 'No reason provided'}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-xs text-white/60 italic py-2">
                                  This owner has {count} recorded rejection{count === 1 ? '' : 's'} on past submissions.
                                </div>
                              )}
                            </div>
                          </DetailSection>
                        );
                      })()}

                      <DetailSection icon={Store} label={`Carwash Shops (${detail.shops?.length ?? 0})`}>
                        {(!detail.shops || detail.shops.length === 0) ? (
                          <EmptyHint icon={Store} text="No approved shops yet." />
                        ) : (
                          <div className="space-y-4">
                            {detail.shops.map(shop => (
                              <ShopCard
                                key={shop.shop_id}
                                shop={shop}
                                ownerName={detail.owner_profile?.full_name || detail.profile?.full_name || selectedUser.full_name}
                                ownerId={detail.owner_id || detail.owner_profile?.owner_id || detail.user.owner_id || detail.profile?.owner_id}
                                ownerEmail={detail.user.email}
                              />
                            ))}
                          </div>
                        )}
                      </DetailSection>

                      {detail.pending_shops && detail.pending_shops.length > 0 && (
                        <DetailSection icon={Inbox} label={`Pending Registrations (${detail.pending_shops.length})`}>
                          <div className="space-y-3">
                            {detail.pending_shops.map(p => (
                              <PendingShopRow
                                key={p.pending_id}
                                pending={p}
                                ownerName={detail.owner_profile?.full_name || detail.profile?.full_name || selectedUser.full_name}
                                ownerId={detail.owner_id || detail.owner_profile?.owner_id || detail.user.owner_id || detail.profile?.owner_id}
                                ownerEmail={detail.user.email}
                              />
                            ))}
                          </div>
                        </DetailSection>
                      )}
                    </>
                  )}

                  {/* Customer-specific & Dual-role Customer section */}
                  {(detail.user.role === 'customer' || detail.linked_profiles?.has_customer || !!detail.customer_profile || !!detail.customer_id) && (
                    <>
                      {(() => {
                        const customerId = detail.customer_id || detail.customer_profile?.customer_id || detail.user.customer_id || (detail.profile && detail.profile.customer_id);
                        if (!customerId) return null;
                        return (
                          <div className="flex items-center justify-between p-3 rounded-xl bg-teal-500/10 border border-teal-500/20 text-xs">
                            <span className="font-bold text-white/60">Customer ID</span>
                            <span className="font-mono text-teal-300 font-bold">{customerId}</span>
                          </div>
                        );
                      })()}
                      <DetailSection icon={Award} label="Loyalty Rewards">
                        {detail.rewards ? (
                          <div className="grid grid-cols-3 gap-3">
                            <RewardStat label="Balance" value={detail.rewards.current_balance} accent="text-teal-400" />
                            <RewardStat label="Earned" value={detail.rewards.total_points_earned} accent="text-green-400" />
                            <RewardStat label="Redeemed" value={detail.rewards.total_points_redeemed} accent="text-amber-400" />
                          </div>
                        ) : (
                          <EmptyHint icon={Coins} text="No rewards account yet." />
                        )}
                      </DetailSection>

                      <DetailSection icon={ClipboardList} label="Booking Activity">
                        {detail.appointment_stats ? (
                          <div className="grid grid-cols-3 gap-3">
                            <RewardStat label="Total" value={detail.appointment_stats.total} />
                            <RewardStat label="Booked" value={detail.appointment_stats.booked} accent="text-blue-400" />
                            <RewardStat label="In Progress" value={detail.appointment_stats.in_progress} accent="text-amber-400" />
                            <RewardStat label="Completed" value={detail.appointment_stats.completed} accent="text-green-400" />
                            <RewardStat label="Cancelled" value={detail.appointment_stats.cancelled} accent="text-white/50" />
                            <RewardStat label="No Show" value={detail.appointment_stats.no_show} accent="text-red-400" />
                          </div>
                        ) : (
                          <EmptyHint icon={ClipboardList} text="No bookings recorded." />
                        )}
                      </DetailSection>

                      {(detail.customer_profile?.current_latitude && detail.customer_profile?.current_longitude) || (detail.profile?.current_latitude && detail.profile?.current_longitude) ? (
                        <DetailSection icon={MapPin} label="Last Known Location">
                          <DetailRow icon={MapPin} label="Coordinates"
                            value={
                              <a
                                href={`https://www.google.com/maps?q=${detail.customer_profile?.current_latitude || detail.profile?.current_latitude},${detail.customer_profile?.current_longitude || detail.profile?.current_longitude}`}
                                target="_blank" rel="noreferrer"
                                className="text-teal-400 hover:text-teal-300 font-mono text-xs"
                              >
                                {Number(detail.customer_profile?.current_latitude || detail.profile?.current_latitude).toFixed(5)}, {Number(detail.customer_profile?.current_longitude || detail.profile?.current_longitude).toFixed(5)}
                              </a>
                            } />
                          <DetailRow icon={Calendar} label="Updated"
                            value={formatDate(detail.customer_profile?.location_updated_at || detail.profile?.location_updated_at, true)} />
                        </DetailSection>
                      ) : null}
                    </>
                  )}

                  {/* Admin-specific */}
                  {detail.user.role === 'admin' && (
                    <DetailSection icon={ShieldAlert} label="Admin Profile">
                      <DetailRow icon={Calendar} label="Assigned"
                        value={formatDate(detail.profile?.date_assigned, true)} />
                    </DetailSection>
                  )}

                  {/* Account actions */}
                  <DetailSection icon={Activity} label="Account actions">
                    <div className="glass-card p-5 border-white/5 space-y-4">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[9px] font-black tracking-widest uppercase text-white/40">Account Status</div>
                          <div className={`text-sm font-black uppercase mt-1 ${
                            detail.user.is_active ? 'text-green-400' : 'text-red-400'
                          }`}>
                            {detail.user.is_active ? 'Active' : 'Deactivated'}
                          </div>
                        </div>
                        <span className={`shrink-0 px-3 py-1.5 rounded-lg text-[9px] font-black tracking-widest uppercase ${
                          detail.user.is_active
                            ? 'bg-green-500/15 text-green-400 border border-green-500/25'
                            : 'bg-red-500/15 text-red-400 border border-red-500/25'
                        }`}>
                          {detail.user.is_active ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      {!isSelf(detail.user.user_id) && (
                        <div className="space-y-2 pt-3 border-t border-white/10">
                          <div className="grid grid-cols-2 gap-2">
                            {detail.user.is_active ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  setConfirmAction({ type: "suspend", user: selectedUser! });
                                }}
                                className="w-full py-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/20 text-[9px] font-black tracking-widest uppercase transition-all"
                              >
                                Deactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  setConfirmAction({ type: "reactivate", user: selectedUser! });
                                }}
                                className="w-full py-3 rounded-xl bg-green-500/15 hover:bg-green-500/25 text-green-400 border border-green-500/20 text-[9px] font-black tracking-widest uppercase transition-all"
                              >
                                Reactivate
                              </button>
                            )}
                            {detail.user.role === "customer" && detail.linked_profiles?.has_owner ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  setDeleteConfirmText("");
                                  setConfirmAction({
                                    type: "delete",
                                    user: selectedUser!,
                                    customerOnly: true,
                                  });
                                }}
                                className="w-full py-3 rounded-xl bg-white/5 hover:bg-amber-500/15 text-amber-300 border border-white/10 hover:border-amber-500/25 text-[9px] font-black tracking-widest uppercase transition-all"
                              >
                                Remove customer
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError(null);
                                  setDeleteConfirmText("");
                                  setConfirmAction({
                                    type: "delete",
                                    user: selectedUser!,
                                    customerOnly: false,
                                  });
                                }}
                                className="w-full py-3 rounded-xl bg-white/5 hover:bg-red-500/15 text-red-400/90 hover:text-red-400 border border-white/10 hover:border-red-500/25 text-[9px] font-black tracking-widest uppercase transition-all flex items-center justify-center gap-1.5"
                              >
                                <Trash2 size={12} />
                                Remove
                              </button>
                            )}
                          </div>
                          {(detail.user.role === "customer" && detail.linked_profiles?.has_owner) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormError(null);
                                setDeleteConfirmText("");
                                setConfirmAction({
                                  type: "delete",
                                  user: selectedUser!,
                                  customerOnly: false,
                                });
                              }}
                              className="w-full py-3 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/25 text-[9px] font-black tracking-widest uppercase transition-all flex items-center justify-center gap-1.5"
                            >
                              <Trash2 size={12} />
                              Delete owner & shop
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleBypassPurge(selectedUser!)}
                            className="w-full py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-[9px] font-black tracking-widest uppercase transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            ⚡ TESTING BYPASS: FORCE PURGE ACCOUNT
                          </button>
                        </div>
                      )}
                      {isSelf(detail.user.user_id) && (
                        <p className="text-[10px] text-white/35 font-bold pt-2 border-t border-white/5">
                          You cannot change your own account from this panel.
                        </p>
                      )}
                    </div>
                  </DetailSection>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Confirm Modal (suspend / reactivate / delete) */}
      {confirmAction && createPortal(
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-teal-950/80 backdrop-blur-sm p-4">
          <div className="glass-card w-full max-w-md p-6 space-y-5 border border-white/10">
            <div className="flex items-center gap-3 text-amber-400">
              <AlertTriangle size={20} />
              <h2 className="text-lg font-black italic uppercase tracking-tight">
                {confirmAction.type === "delete"
                  ? confirmAction.customerOnly
                    ? "Remove Customer Profile"
                    : "Permanent Remove"
                  : confirmAction.type === "suspend"
                    ? "Deactivate Account"
                    : "Reactivate Account"}
              </h2>
            </div>
            <p className="text-sm text-white/70">
              {confirmAction.type === "delete" ? (
                confirmAction.customerOnly ? (
                  <>
                    Remove the customer profile for <strong>{confirmAction.user.full_name}</strong> ({confirmAction.user.email})?
                    Bookings and rewards history will be deleted. Their <strong>owner account and carwash will not be affected</strong>.
                  </>
                ) : (
                  <>
                    Permanently remove <strong>{confirmAction.user.full_name}</strong> ({confirmAction.user.email})?
                    This deletes the login
                    {(confirmAction.user.role === "owner" || confirmAction.user.role === "customer")
                      ? ", carwash shop, queue/booking history, and all related records"
                      : " and all related data"}
                    . This cannot be undone.
                  </>
                )
              ) : confirmAction.type === "suspend" ? (
                <>
                  Deactivate <strong>{confirmAction.user.full_name}</strong>? They will not be able to sign in until reactivated.
                  {confirmAction.user.role === "admin" && " Extra caution: this is an admin account."}
                </>
              ) : (
                <>
                  Reactivate <strong>{confirmAction.user.full_name}</strong>? They will regain access to the platform.
                </>
              )}
            </p>
            {confirmAction.type === "delete" && (
              <FormField label='Type DELETE to confirm'>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => {
                    setDeleteConfirmText(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-red-500/30 text-white"
                  placeholder="Type DELETE here..."
                  autoFocus
                />
                <p className="text-[11px] text-white/50 mt-1.5">
                  Type <strong>DELETE</strong> in the box above to enable the button.
                </p>
              </FormField>
            )}
            {formError && confirmAction && (
              <p className="text-red-400 text-xs font-bold">{formError}</p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setConfirmAction(null);
                  setDeleteConfirmText("");
                  setFormError(null);
                }}
                className="flex-1 py-3 bg-white/10 rounded-xl text-[10px] font-black tracking-widest uppercase"
              >
                Cancel
              </button>
              <button
                disabled={actionLoading || (confirmAction.type === "delete" && deleteConfirmText.trim().toUpperCase() !== "DELETE")}
                onClick={() => {
                  if (confirmAction.type === "delete") {
                    handleDeleteUser();
                  } else {
                    setStatus(confirmAction.user, confirmAction.type === "reactivate");
                  }
                }}
                className={`flex-1 py-3 rounded-xl text-[10px] font-black tracking-widest uppercase flex items-center justify-center gap-2 disabled:opacity-50 ${
                  confirmAction.type === "reactivate"
                    ? "bg-green-500 text-white"
                    : "bg-red-500 text-white"
                }`}
              >
                {actionLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : confirmAction.type === "reactivate" ? (
                  "Reactivate"
                ) : confirmAction.type === "suspend" ? (
                  "Deactivate"
                ) : confirmAction.type === "delete" && confirmAction.customerOnly ? (
                  "Remove customer"
                ) : (
                  "Remove"
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Create Owner Modal */}
      {isCreateOwnerOpen && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0f172a] p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2 text-amber-400 mb-1">
                  <UserCog size={18} />
                  <span className="text-[10px] font-black uppercase tracking-widest">Account Provisioning</span>
                </div>
                <h3 className="text-xl font-bold text-white tracking-tight">Create Owner Account</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Register a new carwash shop owner with platform credentials.
                </p>
              </div>
              <button
                type="button"
                disabled={createOwnerLoading}
                onClick={() => {
                  setIsCreateOwnerOpen(false);
                  setCreateOwnerError(null);
                }}
                className="text-slate-400 hover:text-white transition-colors p-1"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {createOwnerError && (
              <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold flex items-center gap-2.5">
                <AlertCircle size={16} className="shrink-0" />
                <span>{createOwnerError}</span>
              </div>
            )}

            {/* Rejection History Notice if email has prior rejections */}
            {createOwnerRejectionCheck.data && createOwnerRejectionCheck.data.rejection_count > 0 && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle size={15} />
                    <span>Prior Rejection History Detected</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 font-bold text-xs">
                    Total Rejections: {createOwnerRejectionCheck.data.rejection_count}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  This email address was associated with {createOwnerRejectionCheck.data.rejection_count} previous rejected shop registration{createOwnerRejectionCheck.data.rejection_count === 1 ? '' : 's'}. Past records will remain retained in the system history.
                </p>
                {createOwnerRejectionCheck.data.rejections && createOwnerRejectionCheck.data.rejections.length > 0 && (
                  <div className="space-y-1.5 pt-1 max-h-36 overflow-y-auto">
                    {createOwnerRejectionCheck.data.rejections.map((rej: RejectionRecord, idx: number) => (
                      <div key={rej.id || idx} className="p-2 rounded bg-slate-900/80 border border-slate-800 text-[11px] text-slate-300">
                        <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                          <span className="font-mono text-red-400 font-semibold">{formatDate(rej.rejection_date, true)}</span>
                          <span>{rej.shop_name || 'Application'}</span>
                        </div>
                        <div className="text-slate-200">
                          <strong className="text-red-400 font-semibold">Reason:</strong> {rej.rejection_reason || rej.notes || '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleCreateOwner} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={createOwnerForm.fullName}
                  onChange={(e) => setCreateOwnerForm({ ...createOwnerForm, fullName: e.target.value })}
                  placeholder="e.g. Juan Dela Cruz"
                  className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={createOwnerForm.email}
                    onChange={(e) => {
                      setCreateOwnerForm({ ...createOwnerForm, email: e.target.value });
                    }}
                    onBlur={(e) => checkEmailRejections(e.target.value)}
                    placeholder="e.g. owner@carwash.com"
                    className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 transition-colors"
                  />
                  {createOwnerRejectionCheck.checking && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 flex items-center gap-1.5 text-xs">
                      <Loader2 size={13} className="animate-spin text-teal-400" />
                      <span className="text-[10px]">Checking history...</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Contact Number
                  </label>
                  <input
                    type="tel"
                    value={createOwnerForm.contactNumber}
                    onChange={(e) => setCreateOwnerForm({ ...createOwnerForm, contactNumber: e.target.value })}
                    placeholder="e.g. 09171234567"
                    className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Temporary Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={createOwnerForm.password}
                    onChange={(e) => setCreateOwnerForm({ ...createOwnerForm, password: e.target.value })}
                    placeholder="Min 6 characters"
                    className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 transition-colors"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={createOwnerLoading}
                  onClick={() => setIsCreateOwnerOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createOwnerLoading}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  {createOwnerLoading && <Loader2 size={14} className="animate-spin" />}
                  {createOwnerLoading ? "Provisioning..." : "Provision Owner"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-[9px] font-black tracking-widest uppercase text-white/40">{label}</label>
      {children}
    </div>
  );
}

function DetailSection({ icon: Icon, label, children }: { icon: any; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h3 className="flex items-center gap-2 text-[10px] font-black text-white/40 tracking-[0.2em] uppercase border-b border-white/5 pb-3">
        <Icon size={12} className="text-teal-400" />
        {label}
      </h3>
      <div className="space-y-4">
        {children}
      </div>
    </div>
  );
}

function DetailRow({ icon: Icon, label, value, trailing }: {
  icon: any; label: string; value: React.ReactNode; trailing?: React.ReactNode;
}) {
  return (
    <div className="glass-card p-5 flex items-center gap-4 border-white/5 min-h-[80px]">
      <Icon className="text-white/20 shrink-0" size={16} />
      <div className="flex-1 min-w-0">
        <div className="text-[9px] text-white/40 font-black tracking-widest uppercase">{label}</div>
        <div className="text-sm font-bold mt-0.5 break-words">{value}</div>
      </div>
      {trailing}
    </div>
  );
}

function RewardStat({ label, value, accent = 'text-white' }: { label: string; value: number | string; accent?: string }) {
  return (
    <div className="glass-card p-4 border-white/5 text-center">
      <div className={`text-2xl font-black tracking-tighter ${accent}`}>{value ?? 0}</div>
      <div className="text-[9px] text-white/40 font-black tracking-widest uppercase mt-1">{label}</div>
    </div>
  );
}

function EmptyHint({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <div className="glass-card dashboard-card border-dashed border-white/10 bg-transparent flex flex-col items-center justify-center gap-2 text-white/40">
      <Icon size={20} />
      <span className="text-[10px] font-black tracking-widest uppercase">{text}</span>
    </div>
  );
}

function ShopCard({
  shop,
  ownerName,
  ownerId,
  ownerEmail,
}: {
  shop: ShopDetail;
  ownerName?: string | null;
  ownerId?: string | null;
  ownerEmail?: string | null;
}) {
  const resolvedOwnerName = shop.owner_name || ownerName || '—';
  const resolvedOwnerId = shop.owner_id || ownerId || '—';
  const resolvedEmail = shop.owner_email || shop.shop_email || ownerEmail || '—';

  return (
    <div className="glass-card p-6 border-white/5 space-y-5">
      <div className="flex items-start gap-4">
        <div className="w-14 h-14 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center overflow-hidden shrink-0">
          {shop.shop_photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shop.shop_photo_url} alt={shop.shop_name} className="w-full h-full object-cover" />
          ) : (
            <Store className="text-amber-400" size={20} />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-black text-base tracking-tight truncate">{shop.shop_name}</div>
          {shop.shop_description && (
            <div className="text-[11px] text-white/50 font-medium mt-0.5 line-clamp-2">{shop.shop_description}</div>
          )}
          <div className="flex items-center gap-2 mt-2 text-[10px] text-white/40 font-bold">
            <MapPin size={11} />
            <span className="truncate">{shop.shop_address}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MiniStat label="Services" value={shop.service_count} />
        <MiniStat label="Staff" value={shop.staff_count} />
        <MiniStat label="Capacity" value={shop.queue_capacity ?? '—'} />
      </div>

      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <ShopMetaPill icon={Hash} label="Shop ID" value={<span className="font-mono text-xs">{shop.shop_id}</span>} />
        <ShopMetaPill icon={ShieldAlert} label="Owner ID" value={<span className="font-mono text-xs text-amber-400">{resolvedOwnerId}</span>} />
        <ShopMetaPill icon={User} label="Owner Name" value={resolvedOwnerName} />
        <ShopMetaPill icon={Mail} label="Owner / Shop Email" value={<span className="truncate" title={resolvedEmail}>{resolvedEmail}</span>} />
        <ShopMetaPill icon={Phone} label="Contact" value={shop.contact_number} />
        <ShopMetaPill icon={MapPin} label="Coords"
          value={
            <a
              href={`https://www.google.com/maps?q=${shop.latitude},${shop.longitude}`}
              target="_blank" rel="noreferrer"
              className="text-teal-400 hover:text-teal-300 font-mono"
            >
              {Number(shop.latitude).toFixed(4)}, {Number(shop.longitude).toFixed(4)}
            </a>
          } />
        <ShopMetaPill icon={Calendar} label="Created" value={formatDate(shop.created_at)} />
        <ShopMetaPill icon={BadgeCheck} label="Approved" value={formatDate(shop.approval_date)} />
      </div>

      <div className="rounded-xl bg-white/5 border border-white/5 p-3 space-y-2">
        <div className="text-[9px] font-black tracking-widest uppercase text-white/40 flex items-center gap-1.5">
          <Award size={11} className="text-teal-400" /> Loyalty Rules
        </div>
        <div className="grid grid-cols-2 gap-2 text-[10px] font-bold">
          <LoyaltyFlag label="Grants Points" on={shop.grants_reward_points} />
          <LoyaltyFlag label="Accepts Redemption" on={shop.accepts_point_redemption} />
          <ShopMetaPill icon={Coins} label="Min Pts" value={shop.min_points_for_redemption ?? '—'} />
          <ShopMetaPill icon={Coins} label={shop.reward_type === 'percent' ? 'Reward %' : 'Reward Pts'} value={shop.reward_value ?? '—'} />
        </div>
      </div>

      {shop.services && shop.services.length > 0 && (
        <div className="rounded-xl bg-white/5 border border-white/5 p-3 space-y-2">
          <div className="text-[9px] font-black tracking-widest uppercase text-white/40 flex items-center gap-1.5">
            <ClipboardList size={11} className="text-teal-400" /> Services Offered ({shop.service_count})
          </div>
          <div className="space-y-1.5">
            {shop.services.slice(0, 6).map(svc => (
              <div
                key={svc.service_id}
                className="flex items-center justify-between gap-2 text-[10px] font-bold rounded-md bg-black/20 px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {svc.is_active ? (
                    <CheckCircle2 size={10} className="text-green-400 shrink-0" />
                  ) : (
                    <XCircle size={10} className="text-white/30 shrink-0" />
                  )}
                  <span className={`truncate ${svc.is_active ? 'text-white/80' : 'text-white/40 line-through'}`}>
                    {svc.service_name}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-white/50 shrink-0">
                  {svc.estimated_duration_minutes != null && (
                    <span>{svc.estimated_duration_minutes}m</span>
                  )}
                  {svc.price != null && (
                    <span className="text-teal-400 font-black">
                      ₱{Number(svc.price).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {shop.services.length > 6 && (
              <div className="text-[9px] text-white/40 font-black tracking-widest uppercase pt-1">
                +{shop.service_count - 6} more
              </div>
            )}
          </div>
        </div>
      )}

      {shop.rules_description && (
        <div className="rounded-xl bg-white/5 border border-white/5 p-3">
          <div className="text-[9px] font-black tracking-widest uppercase text-white/40 mb-1">Shop Rules</div>
          <div className="text-[11px] text-white/70 font-medium leading-relaxed whitespace-pre-wrap">{shop.rules_description}</div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/5 p-3 text-center">
      <div className="text-lg font-black tracking-tight">{value}</div>
      <div className="text-[9px] text-white/40 font-black tracking-widest uppercase mt-0.5">{label}</div>
    </div>
  );
}

function ShopMetaPill({ icon: Icon, label, value }: { icon: any; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-3 py-3 rounded-lg bg-white/5 border border-white/5 min-w-0 min-h-[64px]">
      <Icon size={11} className="text-white/30 shrink-0" />
      <div className="min-w-0">
        <div className="text-[8px] font-black uppercase tracking-widest text-white/40">{label}</div>
        <div className="text-[11px] font-bold truncate">{value}</div>
      </div>
    </div>
  );
}

function LoyaltyFlag({ label, on }: { label: string; on: boolean }) {
  return (
    <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-white/5 border border-white/5">
      {on ? <CheckCircle2 size={12} className="text-green-400 shrink-0" /> : <XCircle size={12} className="text-red-400 shrink-0" />}
      <div className="min-w-0">
        <div className="text-[8px] font-black uppercase tracking-widest text-white/40">{label}</div>
        <div className={`text-[11px] font-black ${on ? 'text-green-400' : 'text-red-400'}`}>{on ? 'Yes' : 'No'}</div>
      </div>
    </div>
  );
}

function PendingShopRow({
  pending,
  ownerName,
  ownerId,
  ownerEmail,
}: {
  pending: PendingShopDetail;
  ownerName?: string | null;
  ownerId?: string | null;
  ownerEmail?: string | null;
}) {
  const resolvedOwnerName = pending.owner_name || ownerName || '—';
  const resolvedOwnerId = pending.owner_id || ownerId || '—';
  const resolvedEmail = pending.owner_email || pending.shop_email || ownerEmail || '—';

  const statusColor =
    pending.status === 'approved' ? 'bg-green-500/20 text-green-400' :
    pending.status === 'rejected' ? 'bg-red-500/20 text-red-400' :
    pending.status === 'under_review' ? 'bg-blue-500/20 text-blue-400' :
    'bg-amber-500/20 text-amber-400';

  const docs: { label: string; url: string }[] = [];
  if (pending.business_permit_url) docs.push({ label: 'Business Permit', url: pending.business_permit_url });
  if (pending.personal_id_front_url) docs.push({ label: `${pending.personal_id_type || 'ID'} (Front)`, url: pending.personal_id_front_url });
  if (pending.personal_id_back_url) docs.push({ label: `${pending.personal_id_type || 'ID'} (Back)`, url: pending.personal_id_back_url });
  if (pending.shop_photo_url) docs.push({ label: 'Shop Photo', url: pending.shop_photo_url });

  const hasCoords = pending.latitude != null && pending.longitude != null;

  return (
    <div className="glass-card p-6 border-white/5 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="font-black text-base tracking-tight">{pending.shop_name}</div>
          <div className="text-[11px] text-white/50 font-bold flex items-start gap-1.5 mt-1.5 leading-relaxed">
            <MapPin size={12} className="shrink-0 mt-0.5" />
            <span>{pending.shop_address}</span>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest shrink-0 ${statusColor}`}>
          {pending.status.replace('_', ' ')}
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
        <ShopMetaPill icon={Hash} label="Pending ID" value={<span className="font-mono text-xs">{pending.pending_id}</span>} />
        <ShopMetaPill icon={ShieldAlert} label="Owner ID" value={<span className="font-mono text-xs text-amber-400">{resolvedOwnerId}</span>} />
        <ShopMetaPill icon={User} label="Owner Name" value={resolvedOwnerName} />
        <ShopMetaPill icon={Mail} label="Owner / Shop Email" value={<span className="truncate" title={resolvedEmail}>{resolvedEmail}</span>} />
        <ShopMetaPill icon={Phone} label="Contact" value={pending.contact_number || '—'} />
        <ShopMetaPill icon={FileBadge} label="Personal ID" value={pending.personal_id_type || '—'} />
        <ShopMetaPill icon={Calendar} label="Submitted" value={formatDate(pending.submission_date, true)} />
        <ShopMetaPill icon={Hash} label="Capacity" value={pending.queue_capacity ?? '—'} />
        <ShopMetaPill
          icon={MapPin}
          label="Coords"
          value={
            hasCoords ? (
              <a
                href={`https://www.google.com/maps?q=${pending.latitude},${pending.longitude}`}
                target="_blank" rel="noreferrer"
                className="text-teal-400 hover:text-teal-300 font-mono"
              >
                {Number(pending.latitude).toFixed(4)}, {Number(pending.longitude).toFixed(4)}
              </a>
            ) : '—'
          }
        />
      </div>

      {docs.length > 0 && (
        <div className="space-y-3">
          <div className="text-[9px] font-black tracking-widest uppercase text-white/40 flex items-center gap-1.5">
            <FileBadge size={11} className="text-teal-400" /> Submitted Documents
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {docs.map(d => <DocumentThumb key={d.label} label={d.label} url={d.url} />)}
          </div>
        </div>
      )}

      {pending.review_notes && (
        <div className="rounded-xl bg-white/5 border border-white/5 p-3">
          <div className="text-[9px] font-black tracking-widest uppercase text-white/40 mb-1">Review Notes</div>
          <div className="text-[11px] text-white/70 font-medium leading-relaxed whitespace-pre-wrap">{pending.review_notes}</div>
        </div>
      )}
    </div>
  );
}

function DocumentThumb({ label, url }: { label: string; url: string }) {
  const [open, setOpen] = useState(false);
  const isImage = /\.(png|jpe?g|webp|gif|bmp|heic|heif)(\?|$)/i.test(url);
  const isPdf = /\.pdf(\?|$)/i.test(url);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="block w-full text-left rounded-lg bg-white/5 border border-white/5 overflow-hidden hover:border-teal-500/40 transition-colors cursor-zoom-in"
        title={`Preview ${label}`}
      >
        <div className="aspect-[4/5] min-h-[140px] bg-black/30 flex items-center justify-center overflow-hidden">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={label} className="w-full h-full object-cover" />
          ) : (
            <FileBadge size={20} className="text-white/40" />
          )}
        </div>
        <div className="px-3 py-2 text-[9px] font-black uppercase tracking-widest text-white/60 truncate">
          {label}
        </div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[2100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-5"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={label}
        >
          <div
            className="relative max-w-5xl w-full max-h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-1 pb-3">
              <div className="text-[10px] font-black tracking-widest uppercase text-white/70 truncate">
                {label}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-black tracking-widest uppercase px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-white/80"
                  onClick={(e) => e.stopPropagation()}
                >
                  Open original
                </a>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 rounded-xl overflow-hidden bg-black border border-white/10 flex items-center justify-center">
              {isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={url}
                  alt={label}
                  className="max-w-full max-h-[80vh] object-contain"
                />
              ) : isPdf ? (
                <iframe
                  src={url}
                  title={label}
                  className="w-full h-[80vh] bg-white"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 p-6 text-white/60">
                  <FileBadge size={36} />
                  <div className="text-sm font-bold">Preview not available</div>
                  <div className="text-[11px] text-white/40">Use "Open original" to download the file.</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

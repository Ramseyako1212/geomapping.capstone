'use client';

import { 
  Search, 
  MapPin, 
  Clock, 
  Star, 
  Calendar, 
  Ticket, 
  User, 
  Bell,
  ChevronRight,
  Car,
  Sparkles
} from "lucide-react";
import { useAuth } from "@/app/contexts/AuthContext";

export default function CustomerDashboard() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      {/* Header */}
      <div className="bg-teal-600 text-white p-6 rounded-b-[2rem] shadow-lg">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center border border-white/30">
              <User size={24} className="text-white" />
            </div>
            <div>
              <p className="text-teal-100 text-xs">Welcome back,</p>
              <h1 className="text-lg font-bold">{user?.full_name || 'Customer'}</h1>
            </div>
          </div>
          <button className="relative w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center active:scale-95 transition-all">
            <Bell size={20} />
            <span className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full border border-teal-600"></span>
          </button>
        </div>

        {/* Quick Stats/Points Card */}
        <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-400/20 rounded-lg flex items-center justify-center">
              <Star size={20} className="text-amber-400" />
            </div>
            <div>
              <p className="text-teal-100 text-[10px] uppercase font-bold tracking-wider">Loyalty Points</p>
              <p className="text-xl font-bold">1,250 PTS</p>
            </div>
          </div>
          <button className="bg-white text-teal-600 px-4 py-2 rounded-xl text-xs font-bold shadow-sm active:scale-95 transition-all">
            Redeem
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-4 -mt-4">
        {/* Search Bar */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-2 mb-6 flex items-center gap-2">
          <div className="p-2 text-gray-400">
            <Search size={20} />
          </div>
          <input 
            type="text" 
            placeholder="Search nearby car wash..." 
            className="flex-1 bg-transparent border-none focus:ring-0 text-sm py-2"
          />
          <button className="bg-teal-500 text-white p-2 rounded-xl active:scale-95 transition-all">
            <MapPin size={20} />
          </button>
        </div>

        {/* Ongoing Service / Next Appointment */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3 px-2">
            <h2 className="text-sm font-bold text-gray-900">Current Queue</h2>
            <button className="text-xs text-teal-600 font-semibold">View Ticket</button>
          </div>
          <div className="bg-white rounded-3xl p-5 border border-teal-100 shadow-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-teal-50 rounded-full -mr-16 -mt-16 opacity-50"></div>
            <div className="relative z-10">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 bg-teal-100 rounded-2xl flex items-center justify-center">
                  <Car size={24} className="text-teal-600" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900">Sparkle Shine Carwash</h3>
                  <p className="text-xs text-gray-500 flex items-center gap-1">
                    <MapPin size={10} /> 1.2 km away
                  </p>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="bg-gray-50 rounded-2xl p-3">
                  <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Queue Number</p>
                  <p className="text-2xl font-black text-teal-600">A-024</p>
                </div>
                <div className="bg-gray-50 rounded-2xl p-3">
                  <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Wait Time</p>
                  <p className="text-2xl font-black text-gray-900">~15 MIN</p>
                </div>
              </div>

              <div className="flex items-center justify-between bg-teal-50 rounded-xl p-3 border border-teal-100">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-teal-500 rounded-full animate-pulse"></div>
                  <span className="text-xs font-bold text-teal-700">Service in progress</span>
                </div>
                <ChevronRight size={16} className="text-teal-400" />
              </div>
            </div>
          </div>
        </div>

        {/* Categories */}
        <div className="mb-6">
          <h2 className="text-sm font-bold text-gray-900 mb-3 px-2">Quick Services</h2>
          <div className="grid grid-cols-4 gap-3">
            {[
              { icon: <Car size={20} />, label: "Full Wash", color: "bg-blue-50 text-blue-600" },
              { icon: <Sparkles size={20} />, label: "Detailing", color: "bg-purple-50 text-purple-600" },
              { icon: <Ticket size={20} />, label: "Promos", color: "bg-orange-50 text-orange-600" },
              { icon: <Calendar size={20} />, label: "Booking", color: "bg-teal-50 text-teal-600" },
            ].map((cat, i) => (
              <button key={i} className="flex flex-col items-center gap-2 active:scale-90 transition-all">
                <div className={`w-14 h-14 ${cat.color} rounded-2xl flex items-center justify-center shadow-sm`}>
                  {cat.icon}
                </div>
                <span className="text-[10px] font-bold text-gray-600">{cat.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Popular Shops */}
        <div>
          <div className="flex items-center justify-between mb-3 px-2">
            <h2 className="text-sm font-bold text-gray-900">Recommended Shops</h2>
            <button className="text-xs text-teal-600 font-semibold">See All</button>
          </div>
          <div className="space-y-3">
            {[
              { name: "Elite Auto Spa", rating: 4.9, reviews: 128, distance: "0.8 km", time: "10-20 min", image: "https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?w=400&q=80" },
              { name: "Green Wash Hub", rating: 4.7, reviews: 85, distance: "2.5 km", time: "30-40 min", image: "https://images.unsplash.com/photo-1605164599901-f89016355276?w=400&q=80" }
            ].map((shop, i) => (
              <div key={i} className="bg-white rounded-2xl p-3 border border-gray-100 shadow-sm flex gap-3 active:bg-gray-50 transition-colors">
                <div className="w-20 h-20 bg-gray-100 rounded-xl overflow-hidden flex-shrink-0">
                  <img src={shop.image} alt={shop.name} className="w-full h-full object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between">
                    <h3 className="text-sm font-bold text-gray-900 truncate">{shop.name}</h3>
                    <div className="flex items-center gap-1 bg-amber-50 px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-600">
                      <Star size={10} className="fill-amber-600" />
                      {shop.rating}
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1">
                    <MapPin size={10} /> {shop.distance} • <Clock size={10} /> {shop.time} wait
                  </p>
                  <div className="mt-2 flex gap-2">
                    <span className="text-[9px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-medium">Eco-friendly</span>
                    <span className="text-[9px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full font-medium">Free Wi-Fi</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Navigation */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 py-3 flex justify-between items-center z-50 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
        <button className="flex flex-col items-center gap-1 text-teal-600">
          <Car size={20} />
          <span className="text-[10px] font-bold">Home</span>
        </button>
        <button className="flex flex-col items-center gap-1 text-gray-400">
          <Search size={20} />
          <span className="text-[10px] font-bold">Explore</span>
        </button>
        <button className="flex flex-col items-center gap-1 text-gray-400">
          <Ticket size={20} />
          <span className="text-[10px] font-bold">Bookings</span>
        </button>
        <button className="flex flex-col items-center gap-1 text-gray-400">
          <User size={20} />
          <span className="text-[10px] font-bold">Profile</span>
        </button>
      </div>
    </div>
  );
}

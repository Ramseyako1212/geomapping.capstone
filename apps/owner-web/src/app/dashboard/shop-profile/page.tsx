'use client';

import { MapPin, Phone, Mail, Clock, Star, Edit, ExternalLink } from "lucide-react";

export default function ShopProfilePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 mb-1">Shop Profile</h1>
        <p className="text-sm text-gray-500">Your business information</p>
      </div>

      {/* Profile Header */}
      <div className="bg-gradient-to-br from-teal-500 to-teal-600 rounded-2xl p-6 text-white">
        <div className="flex items-start gap-4 mb-4">
          <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg">
            <span className="text-teal-600 text-2xl font-bold">CW</span>
          </div>
          <div className="flex-1">
            <h2 className="text-xl font-bold mb-1">Premium Car Wash</h2>
            <div className="flex items-center gap-1.5 mb-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star key={star} size={14} className="fill-yellow-300 text-yellow-300" />
              ))}
              <span className="text-xs ml-1 opacity-90">(4.9 · 284 reviews)</span>
            </div>
            <div className="px-3 py-1 bg-white/20 backdrop-blur-sm rounded-full inline-block">
              <span className="text-xs font-bold">Premium Station</span>
            </div>
          </div>
        </div>
        <button className="w-full bg-white text-teal-600 py-3 rounded-xl font-bold active:scale-95 transition-transform flex items-center justify-center gap-2">
          <Edit size={18} />
          Edit Profile
        </button>
      </div>

      {/* Contact Information */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <h3 className="text-base font-bold text-gray-900 mb-4">Contact Information</h3>
        <div className="space-y-3">
          <a href="https://maps.google.com" className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <MapPin className="text-blue-600" size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs text-gray-500 mb-0.5">Address</div>
              <div className="text-sm font-semibold text-gray-900">123 Main Street, Downtown</div>
              <div className="text-sm text-gray-600">City, CA 90210</div>
            </div>
            <ExternalLink size={16} className="text-gray-400 mt-2" />
          </a>

          <a href="tel:+15551234567" className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <Phone className="text-green-600" size={18} />
            </div>
            <div className="flex-1">
              <div className="text-xs text-gray-500 mb-0.5">Phone</div>
              <div className="text-sm font-semibold text-gray-900">(555) 123-4567</div>
            </div>
          </a>

          <a href="mailto:contact@premiumcarwash.com" className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl active:bg-gray-100 transition-colors">
            <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <Mail className="text-purple-600" size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs text-gray-500 mb-0.5">Email</div>
              <div className="text-sm font-semibold text-gray-900 truncate">contact@premiumcarwash.com</div>
            </div>
          </a>
        </div>
      </div>

      {/* Operating Hours */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-gray-900">Operating Hours</h3>
          <div className="px-3 py-1 bg-green-100 rounded-full">
            <span className="text-xs font-bold text-green-700">• Open Now</span>
          </div>
        </div>
        <div className="space-y-2">
          {[
            { day: "Mon - Fri", hours: "7:00 AM - 7:00 PM", today: true },
            { day: "Saturday", hours: "8:00 AM - 8:00 PM", today: false },
            { day: "Sunday", hours: "9:00 AM - 6:00 PM", today: false },
          ].map((schedule, index) => (
            <div
              key={index}
              className={`flex justify-between items-center p-3 rounded-xl ${schedule.today ? 'bg-teal-50' : 'bg-gray-50'}`}
            >
              <div className="flex items-center gap-2">
                <Clock size={14} className={schedule.today ? 'text-teal-600' : 'text-gray-400'} />
                <span className={`text-sm font-semibold ${schedule.today ? 'text-teal-900' : 'text-gray-900'}`}>
                  {schedule.day}
                </span>
              </div>
              <span className={`text-sm ${schedule.today ? 'text-teal-700 font-bold' : 'text-gray-600'}`}>
                {schedule.hours}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Services */}
      <div className="bg-white rounded-2xl p-4 border border-gray-200">
        <h3 className="text-base font-bold text-gray-900 mb-3">Services Offered</h3>
        <div className="space-y-2">
          {[
            { name: "Basic Wash", popular: false },
            { name: "Premium Wash", popular: true },
            { name: "Deluxe Wash", popular: false },
            { name: "Interior Detail", popular: false },
            { name: "Exterior Detail", popular: false },
            { name: "Full Detail", popular: false },
          ].map((service, index) => (
            <div
              key={index}
              className={`flex justify-between items-center p-3 rounded-xl ${service.popular ? 'bg-gradient-to-r from-teal-50 to-purple-50 border border-teal-200' : 'bg-gray-50'}`}
            >
              <div>
                <span className="text-sm font-semibold text-gray-900">{service.name}</span>
                {service.popular && (
                  <span className="ml-2 px-2 py-0.5 bg-teal-500 text-white text-[10px] font-bold rounded-full">
                    POPULAR
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Share Button */}
      <button className="w-full bg-gray-100 text-gray-700 py-3.5 rounded-xl font-bold active:scale-95 transition-transform">
        Share Shop Profile
      </button>
    </div>
  );
}

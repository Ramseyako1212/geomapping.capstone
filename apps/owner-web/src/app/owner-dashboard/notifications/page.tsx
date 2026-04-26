'use client';

import { useNotifications } from '@/app/contexts/NotificationContext';
import { Bell, CheckCircle, XCircle, MessageSquare, Megaphone, Settings as SettingsIcon, Trash2, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function NotificationsPage() {
  const router = useRouter();
  const { notifications, markAsRead, markAllAsRead, clearNotification } = useNotifications();

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'approval':
        return <CheckCircle size={20} className="text-green-600" />;
      case 'rejection':
        return <XCircle size={20} className="text-red-600" />;
      case 'feedback':
        return <MessageSquare size={20} className="text-blue-600" />;
      case 'announcement':
        return <Megaphone size={20} className="text-purple-600" />;
      case 'reminder':
        return <Bell size={20} className="text-amber-600" />;
      default:
        return <Bell size={20} className="text-gray-600" />;
    }
  };

  const getNotificationBg = (type: string) => {
    switch (type) {
      case 'approval':
        return 'bg-green-100';
      case 'rejection':
        return 'bg-red-100';
      case 'feedback':
        return 'bg-blue-100';
      case 'announcement':
        return 'bg-purple-100';
      case 'reminder':
        return 'bg-amber-100';
      default:
        return 'bg-gray-100';
    }
  };

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    return 'Just now';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 mb-1">Notifications</h1>
          <p className="text-sm text-gray-500">{notifications.filter(n => !n.read).length} unread messages</p>
        </div>
        <button
          onClick={() => router.push('/owner-dashboard/notifications')}
          className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
        >
          <SettingsIcon size={20} className="text-gray-600" />
        </button>
      </div>

      {/* Actions */}
      {notifications.length > 0 && (
        <div className="flex gap-2">
          <button
            onClick={markAllAsRead}
            className="flex-1 bg-teal-500 text-white py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-transform"
          >
            <Check size={16} />
            Mark All as Read
          </button>
        </div>
      )}

      {/* Notifications List */}
      {notifications.length > 0 ? (
        <div className="space-y-3">
          {notifications.map((notification) => (
            <div
              key={notification.id}
              onClick={() => !notification.read && markAsRead(notification.id)}
              className={`bg-white rounded-2xl p-4 border transition-all active:scale-[0.98] ${
                notification.read
                  ? 'border-gray-200 opacity-60'
                  : 'border-teal-200 ring-2 ring-teal-50'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className={`w-12 h-12 ${getNotificationBg(notification.type)} rounded-xl flex items-center justify-center flex-shrink-0`}>
                  {getNotificationIcon(notification.type)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="font-bold text-gray-900 text-sm">{notification.title}</div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {!notification.read && (
                        <div className="w-2 h-2 bg-teal-500 rounded-full" />
                      )}
                      <span className="text-xs text-gray-400">{formatTime(notification.timestamp)}</span>
                    </div>
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{notification.message}</p>

                  {notification.actionUrl && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(notification.actionUrl!);
                      }}
                      className="text-xs font-semibold text-teal-600 hover:text-teal-700"
                    >
                      View Details →
                    </button>
                  )}
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    clearNotification(notification.id);
                  }}
                  className="p-2 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0"
                >
                  <Trash2 size={16} className="text-gray-400 hover:text-red-600" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Bell size={40} className="text-gray-400" />
          </div>
          <div className="text-gray-500 font-semibold mb-1">No notifications yet</div>
          <div className="text-sm text-gray-400">You're all caught up!</div>
        </div>
      )}

      {/* Notification Types Info */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4">
        <div className="text-sm font-bold text-gray-900 mb-3">Notification Types</div>
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
              <CheckCircle size={14} className="text-green-600" />
            </div>
            <span className="text-gray-700">Approvals & confirmations</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <MessageSquare size={14} className="text-blue-600" />
            </div>
            <span className="text-gray-700">Customer feedback & reviews</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 bg-amber-100 rounded-lg flex items-center justify-center">
              <Bell size={14} className="text-amber-600" />
            </div>
            <span className="text-gray-700">Appointment reminders</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
              <Megaphone size={14} className="text-purple-600" />
            </div>
            <span className="text-gray-700">System announcements</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * WASHQUEUE v2 Database Schema Types
 * TypeScript interfaces for all 21 entities + utility tables
 * Auto-generated from supabase_schema.sql
 */

// ============================================================================
// ACCOUNT CLUSTER TYPES
// ============================================================================

/** User role enum */
export type UserRole = 'customer' | 'owner' | 'admin';

/** Registration status for owners */
export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

/**
 * Users table - Unified authentication for all roles
 * Constraint: Admins use password_hash only (no google_id)
 *             Customers/Owners: password and/or Google on the same row (1 email = 1 account)
 */
export interface Users {
  user_id: string;
  email: string;
  google_id: string | null;
  role: UserRole;
  password_hash: string | null;
  is_active: boolean;
  created_at: string; // ISO 8601 timestamp
  updated_at: string;
}

/** Customer profile information */
export interface CustomerProfile {
  customer_id: string;
  user_id: string;
  full_name: string;
  contact_number: string | null;
  profile_image_url: string | null;
  date_registered: string;
}

/** Owner profile information */
export interface OwnerProfile {
  owner_id: string;
  user_id: string;
  full_name: string;
  contact_number: string | null;
  profile_picture: string | null;
  government_id_type: string | null;
  government_id_number: string | null;
  registration_status: RegistrationStatus;
  date_registered: string;
}

/** Admin profile information */
export interface AdminProfile {
  admin_id: string;
  user_id: string;
  full_name: string;
  contact_number: string | null;
  date_assigned: string;
}

// ============================================================================
// BUSINESS CLUSTER TYPES
// ============================================================================

/**
 * Pending shop registration - awaiting admin approval
 */
export interface PendingShopRegistrations {
  pending_id: string;
  owner_id: string;
  shop_name: string;
  shop_address: string;
  latitude: number;
  longitude: number;
  contact_number: string;
  business_permit_url: string | null;
  submission_date: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected';
  review_notes: string | null;
}

/**
 * Approved business record - approval audit trail
 */
export interface ApprovedBusinessRecords {
  business_id: string;
  pending_id: string;
  owner_id: string;
  admin_id: string;
  approval_date: string;
}

/**
 * Shop profile - Active shop information
 */
export interface ShopProfiles {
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
  points_per_service: number;
  min_points_for_redemption: number;
  created_at: string;
  updated_at: string;
}

/**
 * Service offerings
 */
export interface Services {
  service_id: string;
  shop_id: string;
  service_name: string;
  service_description: string | null;
  price: number;
  estimated_duration_minutes: number | null;
  is_active: boolean;
}

/**
 * Operating hours by day of week
 * day_of_week: 0=Sunday, 6=Saturday
 */
export interface OperatingHours {
  hours_id: string;
  shop_id: string;
  day_of_week: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  opening_time: string; // HH:MM:SS
  closing_time: string;
  is_closed: boolean;
}

// ============================================================================
// MAP CLUSTER TYPES
// ============================================================================

/** Map layer types for public amenities */
export type MapLayerType = 'public_restroom' | 'peso_vendo' | 'fuel_station' | 'atm' | 'convenience_store';

/**
 * Add-on map layers - Public amenities and points of interest
 */
export interface AddOnMapLayers {
  layer_id: string;
  admin_id: string;
  layer_type: MapLayerType;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  operating_hours?: string | null;
  notes: string | null;
  photo_url: string | null;
  is_active: boolean;
  created_at: string;
}

// ============================================================================
// QUEUE CLUSTER TYPES
// ============================================================================

/** Appointment status */
export type AppointmentStatus = 'booked' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';

/**
 * Customer appointments
 */
export interface Appointments {
  appointment_id: string;
  customer_id: string;
  shop_id: string;
  service_id: string;
  scheduled_datetime: string;
  status: AppointmentStatus;
  payment_method: string | null;
  points_spent: number | null;
  /**
   * Customer-locked partial-discount redemption (10 pts = 1%, max 100 pts = 10%).
   * Set on the booking form and deducted from rewards only at Service Complete.
   * Distinct from `points_spent`, which is reserved for full pay-with-points.
   */
  points_to_redeem: number;
  created_at: string;
  updated_at: string;
}

/** Walk-in customer status */
export type WalkInStatus = 'waiting' | 'in_progress' | 'completed' | 'no_show';

/**
 * Walk-in customers - Encoded by owner
 */
export interface WalkIns {
  walkin_id: string;
  owner_id: string;
  shop_id: string;
  service_id: string;
  customer_name: string;
  customer_contact: string | null;
  plate_number: string | null;
  vehicle_type: string | null;
  entry_datetime: string;
  status: WalkInStatus;
  notes: string | null;
}

/** Queue status states */
export type QueueStatus = 'waiting' | 'called' | 'in_service' | 'drying' | 'served' | 'abandoned';

/** Entry type for queue */
export type EntryType = 'appointment' | 'walkin';

/**
 * Queue - Real-time queue management
 * Constraint: Exactly one of appointment_id or walkin_id is non-null
 */
export interface Queue {
  queue_id: string;
  shop_id: string;
  appointment_id: string | null;
  walkin_id: string | null;
  queue_position: number | null;
  entry_type: EntryType;
  queue_status: QueueStatus;
  joined_at: string;
  grace_period_ends_at: string | null;
  left_queue_at: string | null;
  employee_id?: string | null;
  /** Up to 5 employee UUIDs assigned while on-site (persisted in DB). */
  assigned_staff_ids?: string[];
  /** Populated by GET /owner/queue — denormalized staff rows for the UI. */
  assigned_staff?: Pick<Employees, 'employee_id' | 'full_name' | 'position'>[];
}

/** Employee position types */
export type EmployeePosition = 'manager' | 'cashier' | 'washer' | 'attendant' | string;

/**
 * Employees - Shop staff
 */
export interface Employees {
  employee_id: string;
  shop_id: string;
  full_name: string;
  contact_number: string | null;
  position: EmployeePosition | null;
  date_hired: string; // DATE only, no time
  assigned_task: string | null;
  productivity_score: number;
  is_active: boolean;
}

/** Service final status */
export type ServiceFinalStatus = 'completed' | 'cancelled' | 'incomplete';

/**
 * Service records - Completed service transactions
 */
export interface ServiceRecords {
  service_record_id: string;
  queue_id: string;
  shop_id: string;
  customer_id: string | null;
  walkin_id: string | null;
  service_id: string;
  employee_id: string;
  service_start_time: string;
  service_end_time: string;
  final_status: ServiceFinalStatus;
  points_granted: number;
}

// ============================================================================
// ENGAGEMENT CLUSTER TYPES
// ============================================================================

/** Announcement visibility scope */
export type AnnouncementVisibility = 'public' | 'registered_customers_only' | 'staff_only';

/** Author type for announcements */
export type AnnouncementAuthorType = 'admin' | 'owner';

/**
 * Announcements - Admin/owner announcements
 */
export interface Announcements {
  announcement_id: string;
  author_id: string;
  author_type: AnnouncementAuthorType;
  shop_id: string | null;
  title: string;
  body: string;
  visibility: AnnouncementVisibility;
  publish_date: string;
  expiry_date: string | null;
  is_active: boolean;
}

/**
 * Rewards - Customer loyalty points account
 * One-to-one with Customer_Profile
 */
export interface Rewards {
  reward_id: string;
  customer_id: string;
  total_points_earned: number;
  total_points_redeemed: number;
  current_balance: number;
  last_updated: string;
}

/** Point transaction type */
export type TransactionType = 'earned' | 'redeemed' | 'adjusted' | 'expired';

/**
 * Point transactions - Reward transaction history
 */
export interface PointTransactions {
  transaction_id: string;
  reward_id: string;
  customer_id: string;
  shop_id: string;
  service_record_id: string | null;
  transaction_type: TransactionType;
  point_amount: number;
  transaction_date: string;
  notes: string | null;
}

// ============================================================================
// FEEDBACK CLUSTER TYPES
// ============================================================================

/**
 * Feedbacks - Customer feedback/reviews
 */
export interface Feedbacks {
  feedback_id: string;
  service_record_id: string | null;
  appointment_id: string | null;
  customer_id: string;
  shop_id: string;
  emoji_rating: string | null;
  review_text: string | null;
  submitted_at: string;
}

/** Sentiment category */
export type SentimentCategory = 'very_negative' | 'negative' | 'neutral' | 'positive' | 'very_positive';

/**
 * Analysis results - Consolidated sentiment and descriptive analysis
 * One-to-one with Feedbacks
 */
export interface AnalysisResults {
  analysis_id: string;
  feedback_id: string;
  shop_id: string;
  extracted_keywords: string[] | null;
  detected_themes: Record<string, number> | null; // e.g., {"service_quality": 0.8}
  complaint_categories: string[] | null;
  compliment_categories: string[] | null;
  sentiment_score: number; // -1.0 to 1.0
  sentiment_category: SentimentCategory | null;
  analyzed_at: string;
}

// ============================================================================
// SUPPORT CLUSTER TYPES
// ============================================================================

/** Audit event type */
export type AuditEventType =
  | 'registration'
  | 'authentication_google'
  | 'authentication_password'
  | 'shop_registration'
  | 'approval'
  | 'announcement'
  | 'appointment'
  | 'service'
  | 'reward'
  | 'feedback';

/**
 * Audit logs - System audit trail
 */
export interface AuditLogs {
  log_id: string;
  user_id: string | null;
  event_type: AuditEventType;
  action: string;
  target_entity: string | null;
  target_id: string | null;
  details: Record<string, any> | null;
  ip_address: string | null;
  timestamp: string;
}

// ============================================================================
// UTILITY TABLES
// ============================================================================

/**
 * Sentiment lexicon - VADER sentiment reference (static data)
 * Not directly FK'd from main schema
 */
export interface SentimentLexicon {
  sentiment_lexicon_id: string;
  word: string;
  language: string;
  sentiment_value: number | null;
  polarity_type: string | null;
  status: boolean;
  source: string | null;
  created_at: string;
}

/**
 * Descriptive lexicon - Keyword/theme reference (static data)
 * Not directly FK'd from main schema
 */
export interface DescriptiveLexicon {
  descriptive_lexicon_id: string;
  keyword_or_phrase: string;
  language: string;
  theme_category: string | null;
  subcategory: string | null;
  status: boolean;
  source: string | null;
  created_at: string;
}

// ============================================================================
// COMPOSITE TYPES & VIEW INTERFACES
// ============================================================================

/**
 * Complete user profile with all related data
 * Used for API responses and internal application state
 */
export interface CompleteUserProfile {
  user: Users;
  profile: CustomerProfile | OwnerProfile | AdminProfile;
}

/**
 * Complete shop profile with all related data
 */
export interface CompleteShopProfile {
  shop: ShopProfiles;
  services: Services[];
  operatingHours: OperatingHours[];
  employees: Employees[];
  business: ApprovedBusinessRecords;
  owner: OwnerProfile;
}

/**
 * Queue entry with full details
 */
export interface QueueEntryDetails {
  queue: Queue;
  appointment?: Appointments;
  walkIn?: WalkIns;
  service: Services;
  shop: ShopProfiles;
}

/**
 * Feedback with analysis
 */
export interface FeedbackWithAnalysis {
  feedback: Feedbacks;
  analysis: AnalysisResults;
  customer: CustomerProfile;
}

// ============================================================================
// TYPE GUARDS
// ============================================================================

export function isCustomerProfile(profile: CustomerProfile | OwnerProfile | AdminProfile): profile is CustomerProfile {
  return 'profile_image_url' in profile;
}

export function isOwnerProfile(profile: CustomerProfile | OwnerProfile | AdminProfile): profile is OwnerProfile {
  return 'government_id_type' in profile;
}

export function isAdminProfile(profile: CustomerProfile | OwnerProfile | AdminProfile): profile is AdminProfile {
  return 'admin_id' in profile;
}

/**
 * Extract UUID from dates to validate ISO 8601 format
 */
export function isValidTimestamp(timestamp: string): boolean {
  if (typeof timestamp !== 'string') return false;
  try {
    const date = new Date(timestamp);
    return !isNaN(date.getTime());
  } catch {
    return false;
  }
}

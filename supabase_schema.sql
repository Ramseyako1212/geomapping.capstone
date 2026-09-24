-- WASHQUEUE v2 Database Schema
-- 21 Entities organized in 6 clusters with proper data types and constraints
-- PostgreSQL / Supabase

-- Enable extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- ACCOUNT CLUSTER (4 entities) - Purple Theme
-- ============================================================================

-- 1. Users (Unified Authentication - Role-Based)
-- Supports: Admin (password), Customers/Owners (Google OAuth or email/password)
CREATE TABLE users (
    user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT UNIQUE NOT NULL,
    google_id TEXT UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('customer', 'owner', 'admin')),
    password_hash TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    is_email_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    -- One account per email: customer/owner may use password and/or Google.
    CONSTRAINT auth_check CHECK (
        (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
        OR (
            role IN ('customer', 'owner')
            AND (password_hash IS NOT NULL OR google_id IS NOT NULL)
        )
    )
);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_google_id ON users(google_id);
CREATE INDEX idx_users_role ON users(role);

-- 2. Customer_Profile
CREATE TABLE customer_profile (
    customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    contact_number TEXT,
    profile_image_url TEXT,
    current_latitude NUMERIC(10, 8),
    current_longitude NUMERIC(11, 8),
    location_updated_at TIMESTAMP WITH TIME ZONE,
    date_registered TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_customer_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$')
);
CREATE INDEX idx_customer_profile_user_id ON customer_profile(user_id);

-- 3. Owner_Profile
CREATE TABLE owner_profile (
    owner_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    contact_number TEXT,
    profile_picture TEXT,
    government_id_type TEXT,
    government_id_number TEXT,
    registration_status TEXT NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending', 'approved', 'rejected', 'suspended')),
    date_registered TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_owner_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$')
);
CREATE INDEX idx_owner_profile_user_id ON owner_profile(user_id);
CREATE INDEX idx_owner_profile_registration_status ON owner_profile(registration_status);

-- 4. Admin_Profile
CREATE TABLE admin_profile (
    admin_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    contact_number TEXT,
    date_assigned TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_admin_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$')
);
CREATE INDEX idx_admin_profile_user_id ON admin_profile(user_id);

-- ============================================================================
-- BUSINESS CLUSTER (5 entities) - Blue Theme
-- ============================================================================

-- 5. Pending_Shop_Registrations (Initial shop registration submissions)
CREATE TABLE pending_shop_registrations (
    pending_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID NOT NULL REFERENCES owner_profile(owner_id) ON DELETE CASCADE,
    shop_name TEXT NOT NULL,
    shop_address TEXT NOT NULL,
    latitude NUMERIC(10, 8) NOT NULL,
    longitude NUMERIC(11, 8) NOT NULL,
    contact_number TEXT NOT NULL,
    business_permit_url TEXT,
    personal_id_type TEXT,
    personal_id_front_url TEXT,
    personal_id_back_url TEXT,
    shop_photo_url TEXT,
    queue_capacity INTEGER,
    submission_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected')),
    review_notes TEXT,
    CONSTRAINT chk_pending_shop_contact CHECK (contact_number ~ '^\+639\d{9}$')
);
CREATE INDEX idx_pending_shop_owner_id ON pending_shop_registrations(owner_id);
CREATE INDEX idx_pending_shop_status ON pending_shop_registrations(status);

-- 6. Approved_Business_Records (Approval audit trail)
CREATE TABLE approved_business_records (
    business_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pending_id UUID UNIQUE REFERENCES pending_shop_registrations(pending_id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES owner_profile(owner_id) ON DELETE CASCADE,
    admin_id UUID NOT NULL REFERENCES admin_profile(admin_id) ON DELETE RESTRICT,
    approval_date TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_approved_business_pending_id ON approved_business_records(pending_id);
CREATE INDEX idx_approved_business_owner_id ON approved_business_records(owner_id);
CREATE INDEX idx_approved_business_admin_id ON approved_business_records(admin_id);

-- 7. Shop_Profiles (Active shop information)
CREATE TABLE shop_profiles (
    shop_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_id UUID UNIQUE NOT NULL REFERENCES approved_business_records(business_id) ON DELETE CASCADE,
    shop_name TEXT NOT NULL,
    shop_description TEXT,
    shop_address TEXT NOT NULL,
    latitude NUMERIC(10, 8) NOT NULL,
    longitude NUMERIC(11, 8) NOT NULL,
    contact_number TEXT NOT NULL,
    queue_capacity INTEGER,
    rules_description TEXT,
    grants_reward_points BOOLEAN DEFAULT TRUE,
    accepts_point_redemption BOOLEAN DEFAULT TRUE,
    min_points_for_redemption INTEGER DEFAULT 100,
    reward_type TEXT DEFAULT 'points' CHECK (reward_type IN ('points', 'percent')),
    reward_value NUMERIC DEFAULT 10,
    shop_photo_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT chk_shop_contact CHECK (contact_number ~ '^\+639\d{9}$'),
    CONSTRAINT chk_queue_capacity CHECK (queue_capacity IS NULL OR queue_capacity > 0)
);
CREATE INDEX idx_shop_profiles_business_id ON shop_profiles(business_id);
CREATE INDEX idx_shop_profiles_coordinates ON shop_profiles(latitude, longitude);

-- 7b. Shop gallery photos (customer-submitted + community photos for map carousel)
CREATE TABLE shop_gallery_photos (
    photo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customer_profile(customer_id) ON DELETE SET NULL,
    photo_url TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_shop_gallery_photos_shop_id ON shop_gallery_photos(shop_id);
CREATE INDEX idx_shop_gallery_photos_created ON shop_gallery_photos(shop_id, created_at DESC);

-- 8. Services (Services offered by shops)
CREATE TABLE services (
    service_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    service_name TEXT NOT NULL,
    service_description TEXT,
    price NUMERIC(10, 2) NOT NULL,
    reward_points INTEGER DEFAULT 1,
    estimated_duration_minutes INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    CONSTRAINT chk_service_price CHECK (price >= 0)
);
CREATE INDEX idx_services_shop_id ON services(shop_id);

-- 9. Operating_Hours (Shop operating hours by day)
CREATE TABLE operating_hours (
    hours_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
    opening_time TIME NOT NULL,
    closing_time TIME NOT NULL,
    is_closed BOOLEAN DEFAULT FALSE,
    UNIQUE(shop_id, day_of_week)
);
CREATE INDEX idx_operating_hours_shop_id ON operating_hours(shop_id);

-- ============================================================================
-- MAP CLUSTER (1 entity) - Gray Theme
-- ============================================================================

-- 10. Add_on_Map_Layers (Public amenities and map features)
CREATE TABLE add_on_map_layers (
    layer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id UUID NOT NULL REFERENCES admin_profile(admin_id) ON DELETE RESTRICT,
    layer_type TEXT NOT NULL CHECK (layer_type IN ('public_restroom', 'peso_vendo', 'fuel_station', 'atm', 'convenience_store')),
    name TEXT NOT NULL,
    address TEXT,
    latitude NUMERIC(10, 8) NOT NULL,
    longitude NUMERIC(11, 8) NOT NULL,
    notes TEXT,
    photo_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_add_on_map_layers_admin_id ON add_on_map_layers(admin_id);
CREATE INDEX idx_add_on_map_layers_type ON add_on_map_layers(layer_type);
CREATE INDEX idx_add_on_map_layers_coordinates ON add_on_map_layers(latitude, longitude);

-- Gallery photos for restrooms / peso vendo (swipe on customer map)
CREATE TABLE infrastructure_gallery_photos (
    photo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    layer_id UUID NOT NULL REFERENCES add_on_map_layers(layer_id) ON DELETE CASCADE,
    photo_url TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_infra_gallery_layer_id ON infrastructure_gallery_photos(layer_id);
CREATE INDEX idx_infra_gallery_sort ON infrastructure_gallery_photos(layer_id, sort_order);

-- ============================================================================
-- QUEUE CLUSTER (4 entities) - Teal Theme
-- ============================================================================

-- 11. Appointments (Customer scheduled appointments)
CREATE TABLE appointments (
    appointment_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(service_id) ON DELETE RESTRICT,
    scheduled_datetime TIMESTAMP WITH TIME ZONE NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show')),
    -- Customer-locked partial-discount redemption (10 pts = 1%, max 100 pts = 10%).
    -- Deducted from rewards only when the queue transitions to 'served'.
    points_to_redeem INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_appointments_customer_id ON appointments(customer_id);
CREATE INDEX idx_appointments_shop_id ON appointments(shop_id);
CREATE INDEX idx_appointments_scheduled_datetime ON appointments(scheduled_datetime);
CREATE INDEX idx_appointments_status ON appointments(status);

-- 12. Walk_ins (Walk-in customers encoded by owner)
CREATE TABLE walk_ins (
    walkin_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID NOT NULL REFERENCES owner_profile(owner_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(service_id) ON DELETE RESTRICT,
    customer_name TEXT NOT NULL,
    customer_contact TEXT,
    plate_number TEXT,
    vehicle_type TEXT,
    entry_datetime TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed', 'no_show')),
    notes TEXT,
    CONSTRAINT chk_walkin_contact CHECK (customer_contact IS NULL OR customer_contact ~ '^\+639\d{9}$')
);
CREATE INDEX idx_walk_ins_owner_id ON walk_ins(owner_id);
CREATE INDEX idx_walk_ins_shop_id ON walk_ins(shop_id);
CREATE INDEX idx_walk_ins_status ON walk_ins(status);

-- 13. Queue (Real-time queue management)
CREATE TABLE queue (
    queue_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    appointment_id UUID REFERENCES appointments(appointment_id) ON DELETE CASCADE,
    walkin_id UUID REFERENCES walk_ins(walkin_id) ON DELETE CASCADE,
    queue_position INTEGER,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('appointment', 'walkin')),
    queue_status TEXT NOT NULL DEFAULT 'waiting' CHECK (queue_status IN ('waiting', 'called', 'in_service', 'served', 'abandoned')),
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    grace_period_ends_at TIMESTAMP WITH TIME ZONE,
    left_queue_at TIMESTAMP WITH TIME ZONE,
    employee_id UUID REFERENCES employees(employee_id) ON DELETE SET NULL,
    assigned_staff_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    CONSTRAINT exactly_one_reference CHECK (
        (appointment_id IS NOT NULL AND walkin_id IS NULL)
        OR (appointment_id IS NULL AND walkin_id IS NOT NULL)
    )
);
CREATE INDEX idx_queue_shop_id ON queue(shop_id);
CREATE INDEX idx_queue_appointment_id ON queue(appointment_id);
CREATE INDEX idx_queue_walkin_id ON queue(walkin_id);
CREATE INDEX idx_queue_position ON queue(shop_id, queue_position);
CREATE INDEX idx_queue_employee_id ON queue(employee_id);

-- 14. Employees (Shop staff)
CREATE TABLE employees (
    employee_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    contact_number TEXT,
    position TEXT,
    date_hired DATE NOT NULL,
    assigned_task TEXT,
    productivity_score NUMERIC(3, 2) DEFAULT 0.00,
    is_active BOOLEAN DEFAULT TRUE,
    CONSTRAINT chk_employee_contact CHECK (contact_number IS NULL OR contact_number ~ '^\+639\d{9}$')
);
CREATE INDEX idx_employees_shop_id ON employees(shop_id);

-- 15. Service_Records (Completed service transactions)
CREATE TABLE service_records (
    service_record_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    queue_id UUID NOT NULL REFERENCES queue(queue_id) ON DELETE RESTRICT,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE RESTRICT,
    customer_id UUID REFERENCES customer_profile(customer_id) ON DELETE SET NULL,
    walkin_id UUID REFERENCES walk_ins(walkin_id) ON DELETE SET NULL,
    service_id UUID NOT NULL REFERENCES services(service_id) ON DELETE RESTRICT,
    employee_id UUID NOT NULL REFERENCES employees(employee_id) ON DELETE RESTRICT,
    service_start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    service_end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    final_status TEXT NOT NULL DEFAULT 'completed' CHECK (final_status IN ('completed', 'cancelled', 'incomplete')),
    points_granted INTEGER DEFAULT 0,
    original_price NUMERIC(10, 2),
    points_redeemed INTEGER DEFAULT 0,
    discount_amount NUMERIC(10, 2) DEFAULT 0.00,
    final_amount_paid NUMERIC(10, 2)
);
CREATE INDEX idx_service_records_queue_id ON service_records(queue_id);
CREATE INDEX idx_service_records_shop_id ON service_records(shop_id);
CREATE INDEX idx_service_records_customer_id ON service_records(customer_id);
CREATE INDEX idx_service_records_employee_id ON service_records(employee_id);

-- ============================================================================
-- ENGAGEMENT CLUSTER (3 entities) - Amber Theme
-- ============================================================================

-- 16. Announcements (Admin/owner announcements)
CREATE TABLE announcements (
    announcement_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    author_type TEXT NOT NULL CHECK (author_type IN ('admin', 'owner')),
    shop_id UUID REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'registered_customers_only', 'staff_only')),
    publish_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expiry_date TIMESTAMP WITH TIME ZONE,
    is_active BOOLEAN DEFAULT TRUE
);
CREATE INDEX idx_announcements_author_id ON announcements(author_id);
CREATE INDEX idx_announcements_shop_id ON announcements(shop_id);
CREATE INDEX idx_announcements_is_active ON announcements(is_active);

-- 17. Rewards (Customer reward points account)
CREATE TABLE rewards (
    reward_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID UNIQUE NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    total_points_earned INTEGER DEFAULT 0,
    total_points_redeemed INTEGER DEFAULT 0,
    current_balance INTEGER DEFAULT 0,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_rewards_customer_id ON rewards(customer_id);

-- 17b. Customer_Shop_Rewards (Per-shop loyalty wallets)
-- Points earned at a carwash can only be redeemed at that same carwash.
CREATE TABLE customer_shop_rewards (
    shop_reward_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    current_balance INTEGER NOT NULL DEFAULT 0,
    total_points_earned INTEGER NOT NULL DEFAULT 0,
    total_points_redeemed INTEGER NOT NULL DEFAULT 0,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (customer_id, shop_id)
);
CREATE INDEX idx_customer_shop_rewards_customer ON customer_shop_rewards(customer_id);
CREATE INDEX idx_customer_shop_rewards_shop ON customer_shop_rewards(shop_id);

-- 18. Point_Transactions (Reward transaction history)
CREATE TABLE point_transactions (
    transaction_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reward_id UUID NOT NULL REFERENCES rewards(reward_id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE RESTRICT,
    service_record_id UUID REFERENCES service_records(service_record_id) ON DELETE SET NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('earned', 'redeemed', 'adjusted', 'expired')),
    point_amount INTEGER NOT NULL,
    transaction_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    notes TEXT
);
CREATE INDEX idx_point_transactions_reward_id ON point_transactions(reward_id);
CREATE INDEX idx_point_transactions_customer_id ON point_transactions(customer_id);
CREATE INDEX idx_point_transactions_shop_id ON point_transactions(shop_id);
CREATE INDEX idx_point_transactions_transaction_date ON point_transactions(transaction_date);

-- ============================================================================
-- FEEDBACK CLUSTER (2 entities) - Pink Theme
-- ============================================================================

-- 19. Feedbacks (Customer feedback/reviews)
CREATE TABLE feedbacks (
    feedback_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- Nullable when the visit has no service_records row yet (legacy completion path);
    -- reviews still show for the owner by shop_id and for the customer via bookings logic.
    service_record_id UUID UNIQUE REFERENCES service_records(service_record_id) ON DELETE CASCADE,
    -- Ties a review to one booking so "Review Submitted" survives new appointments.
    appointment_id UUID REFERENCES appointments(appointment_id) ON DELETE SET NULL,
    customer_id UUID NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    emoji_rating TEXT,
    review_text TEXT,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_feedbacks_customer_id ON feedbacks(customer_id);
CREATE INDEX idx_feedbacks_shop_id ON feedbacks(shop_id);
CREATE UNIQUE INDEX idx_feedbacks_appointment_id_unique ON feedbacks(appointment_id) WHERE appointment_id IS NOT NULL;
CREATE INDEX idx_feedbacks_appointment_id ON feedbacks(appointment_id);

-- 20. Analysis_Results (Consolidated sentiment and descriptive analysis)
CREATE TABLE analysis_results (
    analysis_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    feedback_id UUID UNIQUE NOT NULL REFERENCES feedbacks(feedback_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    extracted_keywords TEXT[],
    detected_themes JSONB,
    complaint_categories TEXT[],
    compliment_categories TEXT[],
    sentiment_score NUMERIC DEFAULT 0.0 CHECK (sentiment_score >= -1.0 AND sentiment_score <= 1.0),
    sentiment_category TEXT CHECK (sentiment_category IN ('very_negative', 'negative', 'neutral', 'positive', 'very_positive')),
    analyzed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_analysis_results_feedback_id ON analysis_results(feedback_id);
CREATE INDEX idx_analysis_results_shop_id ON analysis_results(shop_id);

-- ============================================================================
-- SUPPORT CLUSTER (1 entity) - Green Theme
-- ============================================================================

-- 21. Audit_Logs (System audit trail)
CREATE TABLE audit_logs (
    log_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('registration', 'authentication_google', 'authentication_password', 'shop_registration', 'approval', 'announcement', 'appointment', 'service', 'reward', 'feedback')),
    action TEXT NOT NULL,
    target_entity TEXT,
    target_id UUID,
    details JSONB,
    ip_address INET,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_event_type ON audit_logs(event_type);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp);
CREATE INDEX idx_audit_logs_target ON audit_logs(target_entity, target_id);

-- ============================================================================
-- AUTHENTICATION TOKENS (2 entities) - Token Management
-- ============================================================================

-- Password Reset Tokens (Secure password recovery)
CREATE TABLE password_reset_tokens (
    reset_token_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    used_at TIMESTAMP WITH TIME ZONE NULL,
    CONSTRAINT single_active_token_per_user UNIQUE (user_id, used_at) WHERE (used_at IS NULL)
);
CREATE INDEX idx_password_reset_user_id ON password_reset_tokens(user_id);
CREATE INDEX idx_password_reset_token ON password_reset_tokens(token);
CREATE INDEX idx_password_reset_expires_at ON password_reset_tokens(expires_at);

-- Refresh Tokens (Session management)
CREATE TABLE refresh_tokens (
    refresh_token_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked_at TIMESTAMP WITH TIME ZONE NULL
);
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_token ON refresh_tokens(token);
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens(expires_at);

-- Email Verification Tokens (Email verification during registration)
CREATE TABLE email_verification_tokens (
    verification_token_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token VARCHAR(255) UNIQUE NOT NULL,
    email TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    verified_at TIMESTAMP WITH TIME ZONE NULL,
    CONSTRAINT single_active_verification_per_user UNIQUE (user_id, verified_at) WHERE (verified_at IS NULL)
);
CREATE INDEX idx_email_verification_user_id ON email_verification_tokens(user_id);
CREATE INDEX idx_email_verification_token ON email_verification_tokens(token);
CREATE INDEX idx_email_verification_expires_at ON email_verification_tokens(expires_at);

-- ============================================================================
-- UTILITY TABLES (Optional - Reference Data)
-- ============================================================================

-- Sentiment Lexicon (VADER sentiment reference - static data)
CREATE TABLE sentiment_lexicon (
    sentiment_lexicon_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    word TEXT NOT NULL UNIQUE,
    language TEXT DEFAULT 'English',
    sentiment_value NUMERIC,
    polarity_type TEXT,
    status BOOLEAN DEFAULT TRUE,
    source TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Descriptive Lexicon (Keyword/theme reference - static data)
CREATE TABLE descriptive_lexicon (
    descriptive_lexicon_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    keyword_or_phrase TEXT NOT NULL UNIQUE,
    language TEXT DEFAULT 'English',
    theme_category TEXT,
    subcategory TEXT,
    status BOOLEAN DEFAULT TRUE,
    source TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 19. Notifications (In-app alerts)
CREATE TABLE notifications (
    notification_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    type TEXT CHECK (type IN ('appointment', 'queue', 'announcement', 'system', 'loyalty')),
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_notifications_is_read ON notifications(is_read);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — block direct anon access from mobile/web clients
-- Backend uses service_role and bypasses RLS. Apply these in Supabase SQL editor.
-- ============================================================================

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE owner_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE point_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_gallery_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Deny anonymous role on sensitive tables (API uses service_role only)
CREATE POLICY deny_anon_users ON users FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_customer_profile ON customer_profile FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_owner_profile ON owner_profile FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_admin_profile ON admin_profile FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_shop_profiles ON shop_profiles FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_queue ON queue FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_appointments ON appointments FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_feedbacks ON feedbacks FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_analysis ON analysis_results FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_rewards ON rewards FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_points ON point_transactions FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_notifications ON notifications FOR ALL TO anon USING (false);
CREATE POLICY public_read_shop_gallery ON shop_gallery_photos FOR SELECT TO anon USING (true);
CREATE POLICY deny_anon_shop_gallery_write ON shop_gallery_photos FOR INSERT TO anon WITH CHECK (false);
CREATE POLICY deny_anon_shop_gallery_update ON shop_gallery_photos FOR UPDATE TO anon USING (false);
CREATE POLICY deny_anon_shop_gallery_delete ON shop_gallery_photos FOR DELETE TO anon USING (false);
CREATE POLICY deny_anon_refresh ON refresh_tokens FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_reset_tokens ON password_reset_tokens FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_verify_tokens ON email_verification_tokens FOR ALL TO anon USING (false);
CREATE POLICY deny_anon_audit ON audit_logs FOR ALL TO anon USING (false);

-- Public map nodes: read-only for active layers (fleet map)
ALTER TABLE add_on_map_layers ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_read_active_map_layers ON add_on_map_layers
  FOR SELECT TO anon
  USING (is_active = true);

ALTER TABLE infrastructure_gallery_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_read_infra_gallery ON infrastructure_gallery_photos
  FOR SELECT TO anon, authenticated
  USING (true);

-- Shop list for map discovery: approved shops with coordinates only
CREATE POLICY public_read_approved_shops ON shop_profiles
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM approved_business_records abr
      WHERE abr.business_id = shop_profiles.business_id
    )
  );

-- Storage: set documents bucket to PRIVATE in Supabase Dashboard.
-- Upload/download via backend signed URLs or authenticated API only.

-- ============================================================================
-- SUMMARY

-- ============================================================================
-- Total Entities: 24 (21 main + 3 auth tokens)
-- Account Cluster: 4 (Users, Customer_Profile, Owner_Profile, Admin_Profile)
-- Business Cluster: 5 (Pending_Shop_Registrations, Approved_Business_Records, Shop_Profiles, Services, Operating_Hours)
-- Map Cluster: 1 (Add_on_Map_Layers)
-- Queue Cluster: 5 (Appointments, Walk_ins, Queue, Employees, Service_Records)
-- Engagement Cluster: 3 (Announcements, Rewards, Point_Transactions)
-- Feedback Cluster: 2 (Feedbacks, Analysis_Results)
-- Support Cluster: 1 (Audit_Logs)
-- Authentication Tokens: 3 (Password_Reset_Tokens, Refresh_Tokens, Email_Verification_Tokens)
-- Utility Tables: 2 (Sentiment_Lexicon, Descriptive_Lexicon)
--
-- Key Constraints:
--   - Users.auth_check: Role-based auth enforcement (admin=password, customer/owner=google OR password)
--   - Users.is_email_verified: NEW - Tracks email verification status for password-based auth
--   - Queue.exactly_one_reference: One-of-two FK constraint (appointment XOR walkin)
--   - All timestamps: TIMESTAMP WITH TIME ZONE (timezone-aware)
--   - Coordinates: NUMERIC(10,8) and NUMERIC(11,8) for latitude/longitude
--   - Cascading deletes: Enabled for data integrity
--   - Password reset: One active token per user (used_at NULL constraint)
--   - Email verification: One active token per user (verified_at NULL constraint)
-- ============================================================================
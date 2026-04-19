-- Supabase / PostgreSQL Schema for WASHQUEUE

-- 0. Enable extensions if needed
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Admin_Account
CREATE TABLE admin_account (
    admin_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    mobile_number TEXT,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'admin',
    account_status TEXT DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Owner_Account
CREATE TABLE owner_account (
    owner_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    google_account_id TEXT UNIQUE,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    mobile_number TEXT,
    password_hash TEXT,
    account_status TEXT DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Customer_Account
CREATE TABLE customer_account (
    customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    google_account_id TEXT UNIQUE,
    full_name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    mobile_number TEXT,
    password_hash TEXT,
    account_status TEXT DEFAULT 'active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Location
CREATE TABLE location (
    location_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    address TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    landmark TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Pending_Shop
CREATE TABLE pending_shop (
    pending_shop_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID REFERENCES owner_account(owner_id),
    location_id UUID REFERENCES location(location_id),
    shop_name TEXT NOT NULL,
    contact_number TEXT,
    shop_email TEXT,
    business_permit_number TEXT,
    operating_schedule JSONB,
    services_offered JSONB,
    queue_capacity INTEGER,
    rewards_status BOOLEAN DEFAULT FALSE,
    reward_points_rule JSONB,
    reward_equivalent JSONB,
    approval_status TEXT DEFAULT 'pending', -- pending, approved, rejected
    rejection_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Registered_Shop
CREATE TABLE registered_shop (
    registered_shop_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID REFERENCES owner_account(owner_id),
    location_id UUID REFERENCES location(location_id),
    shop_name TEXT NOT NULL,
    contact_number TEXT,
    shop_email TEXT,
    operating_schedule JSONB,
    services_offered JSONB,
    queue_capacity INTEGER,
    rewards_status BOOLEAN DEFAULT TRUE,
    reward_points_rule JSONB,
    reward_equivalent JSONB,
    approval_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    availability_status TEXT DEFAULT 'open',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Public_Restroom
CREATE TABLE public_restroom (
    public_restroom_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    location_id UUID REFERENCES location(location_id),
    station_name TEXT NOT NULL,
    location_name TEXT,
    operating_hours TEXT,
    status_flag BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Peso_Vendo_Car_Wash
CREATE TABLE peso_vendo_car_wash (
    peso_vendo_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    location_id UUID REFERENCES location(location_id),
    vendo_name TEXT NOT NULL,
    location_name TEXT,
    operating_hours TEXT,
    status_flag BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Staff
CREATE TABLE staff (
    staff_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID REFERENCES owner_account(owner_id),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    full_name TEXT NOT NULL,
    role TEXT,
    mobile_number TEXT,
    employment_status TEXT DEFAULT 'active',
    assignment_status TEXT DEFAULT 'available',
    workload_count INTEGER DEFAULT 0,
    assignment_history JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 10. Appointment (Define before Queue for FK reference)
CREATE TABLE appointment (
    appointment_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    customer_id UUID REFERENCES customer_account(customer_id),
    assigned_staff_id UUID REFERENCES staff(staff_id),
    selected_date DATE NOT NULL,
    selected_time TIME NOT NULL,
    service_type TEXT,
    service_package TEXT,
    vehicle_type TEXT,
    vehicle_plate_number TEXT,
    appointment_status TEXT DEFAULT 'scheduled',
    cancellation_reason TEXT,
    rescheduled_date DATE,
    rescheduled_time TIME,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 12. Queue
CREATE TABLE queue (
    queue_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    customer_id UUID REFERENCES customer_account(customer_id),
    linked_appointment_id UUID REFERENCES appointment(appointment_id),
    assigned_staff_id UUID REFERENCES staff(staff_id),
    queue_number TEXT NOT NULL,
    queue_date DATE DEFAULT CURRENT_DATE,
    arrival_time TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT DEFAULT 'waiting',
    service_start_time TIMESTAMP WITH TIME ZONE,
    service_end_time TIMESTAMP WITH TIME ZONE,
    missed_no_show_flag BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 11. Walk_In_Customer
CREATE TABLE walk_in_customer (
    walk_in_customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    encoded_by_owner_id UUID REFERENCES owner_account(owner_id),
    assigned_staff_id UUID REFERENCES staff(staff_id),
    linked_queue_id UUID REFERENCES queue(queue_id),
    customer_name TEXT NOT NULL,
    walk_in_date DATE DEFAULT CURRENT_DATE,
    walk_in_time TIME DEFAULT CURRENT_TIME,
    requested_service TEXT,
    vehicle_details TEXT,
    accommodation_status TEXT,
    walk_in_status TEXT,
    completion_status TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 13. Customer_Record
CREATE TABLE customer_record (
    customer_record_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID REFERENCES customer_account(customer_id),
    missed_no_show_count INTEGER DEFAULT 0,
    completed_visit_count INTEGER DEFAULT 0,
    total_service_count INTEGER DEFAULT 0,
    points_balance INTEGER DEFAULT 0,
    earned_points_total INTEGER DEFAULT 0,
    redeemed_points_total INTEGER DEFAULT 0,
    latest_activity_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 14. Announcement
CREATE TABLE announcement (
    announcement_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID REFERENCES owner_account(owner_id),
    admin_id UUID REFERENCES admin_account(admin_id),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    target_recipient TEXT, -- e.g., 'all', 'customers', 'staff'
    announcement_status TEXT DEFAULT 'posted',
    posted_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 15. Notification
CREATE TABLE notification (
    notification_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID REFERENCES customer_account(customer_id),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    appointment_id UUID REFERENCES appointment(appointment_id),
    queue_id UUID REFERENCES queue(queue_id),
    type TEXT,
    title TEXT,
    message TEXT,
    notification_status TEXT DEFAULT 'unread',
    sent_timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    read_timestamp TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 16. Feedback
CREATE TABLE feedback (
    feedback_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID REFERENCES customer_account(customer_id),
    registered_shop_id UUID REFERENCES registered_shop(registered_shop_id),
    appointment_id UUID REFERENCES appointment(appointment_id),
    emoji_rating TEXT,
    numerical_rating INTEGER CHECK (numerical_rating >= 1 AND numerical_rating <= 5),
    review_text TEXT,
    submission_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    visibility_status BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 17. Sentiment_Lexicon
CREATE TABLE sentiment_lexicon (
    sentiment_lexicon_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    word TEXT NOT NULL,
    language TEXT DEFAULT 'English',
    sentiment_value NUMERIC,
    polarity_type TEXT,
    status BOOLEAN DEFAULT TRUE,
    source TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 18. Descriptive_Lexicon
CREATE TABLE descriptive_lexicon (
    descriptive_lexicon_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    keyword_or_phrase TEXT NOT NULL,
    language TEXT DEFAULT 'English',
    theme_category TEXT,
    subcategory TEXT,
    status BOOLEAN DEFAULT TRUE,
    source TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 19. Sentiment_Analysis
CREATE TABLE sentiment_analysis (
    sentiment_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    feedback_id UUID REFERENCES feedback(feedback_id),
    sentiment_label TEXT,
    sentiment_score NUMERIC,
    polarity_score NUMERIC,
    compound_score NUMERIC,
    confidence_level NUMERIC,
    analysis_method TEXT DEFAULT 'VADER',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 20. Descriptive_Analysis
CREATE TABLE descriptive_analysis (
    descriptive_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    feedback_id UUID REFERENCES feedback(feedback_id),
    extracted_keywords JSONB,
    detected_service_themes JSONB,
    complaint_category TEXT,
    compliment_category TEXT,
    summary_label TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

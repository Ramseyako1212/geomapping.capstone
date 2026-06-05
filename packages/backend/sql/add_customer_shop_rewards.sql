-- Per-shop loyalty wallets: points earned at a carwash can only be spent at that carwash.
-- Run once in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS customer_shop_rewards (
    shop_reward_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    customer_id UUID NOT NULL REFERENCES customer_profile(customer_id) ON DELETE CASCADE,
    shop_id UUID NOT NULL REFERENCES shop_profiles(shop_id) ON DELETE CASCADE,
    current_balance INTEGER NOT NULL DEFAULT 0,
    total_points_earned INTEGER NOT NULL DEFAULT 0,
    total_points_redeemed INTEGER NOT NULL DEFAULT 0,
    last_updated TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (customer_id, shop_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_shop_rewards_customer
    ON customer_shop_rewards(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_shop_rewards_shop
    ON customer_shop_rewards(shop_id);

-- Backfill from existing ledger (source of truth).
INSERT INTO customer_shop_rewards (
    customer_id,
    shop_id,
    current_balance,
    total_points_earned,
    total_points_redeemed,
    last_updated
)
SELECT
    customer_id,
    shop_id,
    GREATEST(0, COALESCE(SUM(
        CASE
            WHEN transaction_type IN ('earned', 'adjusted') THEN point_amount
            WHEN transaction_type = 'redeemed' THEN -point_amount
            ELSE 0
        END
    ), 0))::INTEGER AS current_balance,
    COALESCE(SUM(CASE WHEN transaction_type = 'earned' THEN point_amount ELSE 0 END), 0)::INTEGER AS total_points_earned,
    COALESCE(SUM(CASE WHEN transaction_type = 'redeemed' THEN point_amount ELSE 0 END), 0)::INTEGER AS total_points_redeemed,
    NOW()
FROM point_transactions
GROUP BY customer_id, shop_id
ON CONFLICT (customer_id, shop_id) DO UPDATE SET
    current_balance = EXCLUDED.current_balance,
    total_points_earned = EXCLUDED.total_points_earned,
    total_points_redeemed = EXCLUDED.total_points_redeemed,
    last_updated = NOW();

-- Reconcile global rewards row as sum of shop wallets (informational aggregate).
UPDATE rewards r SET
    current_balance = sub.sum_balance,
    total_points_earned = sub.sum_earned,
    total_points_redeemed = sub.sum_redeemed,
    last_updated = NOW()
FROM (
    SELECT
        customer_id,
        COALESCE(SUM(current_balance), 0) AS sum_balance,
        COALESCE(SUM(total_points_earned), 0) AS sum_earned,
        COALESCE(SUM(total_points_redeemed), 0) AS sum_redeemed
    FROM customer_shop_rewards
    GROUP BY customer_id
) sub
WHERE r.customer_id = sub.customer_id;

NOTIFY pgrst, 'reload schema';

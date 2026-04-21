"use strict";
/**
 * WASHQUEUE v2 Database Schema Types
 * TypeScript interfaces for all 21 entities + utility tables
 * Auto-generated from supabase_schema.sql
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isCustomerProfile = isCustomerProfile;
exports.isOwnerProfile = isOwnerProfile;
exports.isAdminProfile = isAdminProfile;
exports.isValidTimestamp = isValidTimestamp;
// ============================================================================
// TYPE GUARDS
// ============================================================================
function isCustomerProfile(profile) {
    return 'profile_image_url' in profile;
}
function isOwnerProfile(profile) {
    return 'government_id_type' in profile;
}
function isAdminProfile(profile) {
    return 'admin_id' in profile;
}
/**
 * Extract UUID from dates to validate ISO 8601 format
 */
function isValidTimestamp(timestamp) {
    if (typeof timestamp !== 'string')
        return false;
    try {
        const date = new Date(timestamp);
        return !isNaN(date.getTime());
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=schema.js.map
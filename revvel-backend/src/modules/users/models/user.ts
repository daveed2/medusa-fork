import { model } from "@medusajs/framework/utils"

const User = model.define("user", {
  id: model.id().primaryKey(),

  // Authentication
  email: model.text().unique().searchable(),
  password_hash: model.text(),

  // Profile
  first_name: model.text().searchable(),
  last_name: model.text().searchable(),
  phone: model.text().nullable(),
  date_of_birth: model.dateTime().nullable(),

  // Role & Type
  role: model.enum([
    "platform_admin",     // Revvel team
    "vendor_owner",       // Event organizer/promoter (owns the organization)
    "event_manager",      // Staff assigned to manage events & other staff
    "pos_staff",          // Can sell tickets at venue
    "scanner_staff",      // Can only scan tickets
    "customer"            // Ticket buyer
  ]).default("customer"),

  // Organization (for vendors/staff)
  organization_id: model.text().nullable(),

  // Customer specific
  customer_type: model.enum(["guest", "registered"]).default("registered"),
  preferred_currency: model.text().default("USD"),
  preferred_language: model.text().default("en"),

  // Location (Caribbean specific)
  island: model.text().nullable().searchable(),
  country: model.text().nullable(),

  // Verification
  email_verified: model.boolean().default(false),
  email_verification_token: model.text().nullable(),
  phone_verified: model.boolean().default(false),

  // Security
  mfa_enabled: model.boolean().default(false),
  mfa_secret: model.text().nullable(),
  last_login: model.dateTime().nullable(),
  failed_login_attempts: model.number().default(0),
  locked_until: model.dateTime().nullable(),

  // Password reset
  reset_password_token: model.text().nullable(),
  reset_password_expires: model.dateTime().nullable(),

  // Marketing preferences
  email_marketing_consent: model.boolean().default(false),
  sms_marketing_consent: model.boolean().default(false),
  whatsapp_marketing_consent: model.boolean().default(false),

  // Status
  is_active: model.boolean().default(true),
  deactivated_at: model.dateTime().nullable(),
  deactivation_reason: model.text().nullable(),

  // Metadata
  metadata: model.json().nullable(),
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

export default User
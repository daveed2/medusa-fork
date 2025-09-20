import { model } from "@medusajs/framework/utils"

const Organization = model.define("organization", {
  id: model.id().primaryKey(),

  // Basic info
  name: model.text().searchable(),
  slug: model.text().unique(),
  type: model.enum([
    "promoter",
    "venue",
    "agency",
    "band",
    "government",
    "charity"
  ]).default("promoter"),

  // Contact
  email: model.text(),
  phone: model.text(),
  website: model.text().nullable(),

  // Business details
  business_registration: model.text().nullable(),
  tax_id: model.text().nullable(),
  vat_number: model.text().nullable(),

  // Location
  address: model.text(),
  city: model.text(),
  island: model.text(), // Caribbean specific
  country: model.text(),
  postal_code: model.text().nullable(),

  // Branding
  logo_url: model.text().nullable(),
  cover_image_url: model.text().nullable(),
  description: model.text().nullable(),
  social_links: model.json().default({}), // { facebook, instagram, twitter, etc }

  // Platform settings
  commission_rate: model.number().default(5), // Platform commission percentage
  payout_schedule: model.enum([
    "daily",
    "weekly",
    "biweekly",
    "monthly",
    "post_event"
  ]).default("post_event"),

  currency: model.text().default("USD"),
  timezone: model.text().default("America/Port_of_Spain"),

  // Stripe Connect
  stripe_account_id: model.text().nullable(),
  stripe_onboarding_complete: model.boolean().default(false),

  // Verification
  verified: model.boolean().default(false),
  verified_at: model.dateTime().nullable(),
  verification_documents: model.json().default([]),

  // Compliance
  kyc_status: model.enum([
    "pending",
    "submitted",
    "approved",
    "rejected"
  ]).default("pending"),

  // Status
  status: model.enum([
    "pending",
    "active",
    "suspended",
    "deactivated"
  ]).default("pending"),

  // Metadata
  metadata: model.json().nullable(),
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

export default Organization
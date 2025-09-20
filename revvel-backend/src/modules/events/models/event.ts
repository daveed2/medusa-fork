import { model } from "@medusajs/framework/utils"

const Event = model.define("event", {
  id: model.id().primaryKey(),
  organization_id: model.text().searchable(),

  // Basic info
  name: model.text().searchable(),
  slug: model.text().unique(),
  description: model.text(),
  type: model.enum([
    "concert",
    "festival",
    "carnival",
    "fete",
    "beach_party",
    "boat_party",
    "sports",
    "conference",
    "other"
  ]),

  // Dates
  start_date: model.dateTime(),
  end_date: model.dateTime(),
  sales_start_date: model.dateTime().nullable(),
  sales_end_date: model.dateTime().nullable(),

  // Venue
  venue_name: model.text().searchable(),
  venue_address: model.text(),
  venue_city: model.text().searchable(),
  venue_island: model.text().searchable(), // Caribbean specific
  venue_country: model.text(),
  venue_coordinates: model.json().nullable(), // { lat: number, lng: number }

  // Capacity
  base_capacity: model.number().default(0),
  current_capacity: model.number().default(0),

  // Currency & Pricing
  currency: model.text().default("USD"),

  // Weather Policy (Caribbean specific)
  weather_policy: model.json().default({
    hurricane_refund: true,
    category_threshold: 3,
    cancellation_window_hours: 48,
    refund_percentage: 100
  }),

  // Status
  status: model.enum([
    "draft",
    "published",
    "ongoing",
    "completed",
    "cancelled",
    "postponed"
  ]).default("draft"),

  featured: model.boolean().default(false),
  visibility: model.enum(["public", "private", "unlisted"]).default("public"),

  // Images
  featured_image_url: model.text().nullable(),
  gallery_urls: model.json().default([]),

  // Metadata
  tags: model.json().default([]),
  metadata: model.json().nullable(),

  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

export default Event
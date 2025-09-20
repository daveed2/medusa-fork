import { model } from "@medusajs/framework/utils"

const TicketTier = model.define("ticket_tier", {
  id: model.id().primaryKey(),
  event_id: model.text(),

  // Basic info
  name: model.text(),
  description: model.text().nullable(),
  type: model.enum([
    "standard",
    "early_bird",
    "vip",
    "vvip",
    "group",
    "cooler_pass",
    "all_inclusive",
    "student",
    "senior",
    "child"
  ]).default("standard"),

  // Pricing
  price: model.bigNumber(),
  currency: model.text().default("USD"),

  // Tax & Fees
  tax_rate: model.number().default(0),
  service_fee: model.bigNumber().default(0),

  // Inventory
  total_quantity: model.number(),
  sold_quantity: model.number().default(0),
  reserved_quantity: model.number().default(0),

  // Sales rules
  min_purchase: model.number().default(1),
  max_purchase: model.number().default(10),
  sales_start_date: model.dateTime().nullable(),
  sales_end_date: model.dateTime().nullable(),

  // Caribbean specific perks
  includes_drinks: model.boolean().default(false),
  includes_food: model.boolean().default(false),
  cooler_allowed: model.boolean().default(false),
  vip_parking: model.boolean().default(false),
  backstage_access: model.boolean().default(false),

  // Display
  display_order: model.number().default(0),
  color: model.text().default("#000000"),
  icon_url: model.text().nullable(),

  // Status
  is_active: model.boolean().default(true),
  is_hidden: model.boolean().default(false),

  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
}).cascades({
  delete: ["tickets"]
})

export default TicketTier
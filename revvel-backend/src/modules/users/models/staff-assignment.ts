import { model } from "@medusajs/framework/utils"

const StaffAssignment = model.define("staff_assignment", {
  id: model.id().primaryKey(),

  // References
  user_id: model.text(), // Staff member
  event_id: model.text(), // Event they're assigned to
  assigned_by: model.text(), // Who assigned them (vendor_owner or event_manager)

  // Assignment details
  role_override: model.enum([
    "event_manager",
    "pos_staff",
    "scanner_staff"
  ]).nullable(), // Override their base role for this event

  // Access control
  can_manage_staff: model.boolean().default(false), // Can assign other staff to this event
  can_view_analytics: model.boolean().default(false), // Can view event analytics
  can_sell_tickets: model.boolean().default(false), // Can sell tickets
  can_scan_tickets: model.boolean().default(true), // Can scan tickets (default true)

  // Event-specific settings
  gates: model.json().default([]), // Which gates they can work at
  shift_start: model.dateTime().nullable(),
  shift_end: model.dateTime().nullable(),

  // Status
  status: model.enum([
    "pending",    // Invited but not accepted
    "active",     // Currently assigned
    "completed",  // Event finished
    "cancelled"   // Assignment cancelled
  ]).default("pending"),

  accepted_at: model.dateTime().nullable(),
  notes: model.text().nullable(),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

export default StaffAssignment
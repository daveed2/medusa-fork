import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { authenticate, AuthenticatedRequest, requirePermission } from "../../../../middleware/auth"
import { USERS_MODULE } from "../../../../modules/users"

// Get staff assignments for an event
export const GET = [
  authenticate,
  requirePermission("view_analytics"),
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)
    const eventId = req.params.id

    try {
      const staffAssignments = await userModuleService.getStaffAssignments(eventId)

      res.json({
        success: true,
        data: staffAssignments,
      })
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || "Failed to fetch staff assignments",
      })
    }
  }
]

// Assign staff to event
export const POST = [
  authenticate,
  requirePermission("manage_staff"),
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)
    const eventId = req.params.id

    try {
      const {
        staff_id,
        role_override,
        can_manage_staff = false,
        can_view_analytics = false,
        can_sell_tickets = false,
        can_scan_tickets = true,
        gates = [],
        shift_start,
        shift_end,
        notes
      } = req.body

      if (!staff_id) {
        return res.status(400).json({
          success: false,
          message: "staff_id is required",
        })
      }

      const assignment = await userModuleService.assignStaffToEvent(
        staff_id,
        eventId,
        req.user.id,
        {
          role_override,
          can_manage_staff,
          can_view_analytics,
          can_sell_tickets,
          can_scan_tickets,
          gates,
          shift_start: shift_start ? new Date(shift_start) : undefined,
          shift_end: shift_end ? new Date(shift_end) : undefined,
          notes
        }
      )

      res.status(201).json({
        success: true,
        message: "Staff assigned to event successfully",
        data: assignment,
      })
    } catch (error: any) {
      res.status(400).json({
        success: false,
        message: error.message || "Failed to assign staff",
      })
    }
  }
]
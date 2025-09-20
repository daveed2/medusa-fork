import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { authenticate, AuthenticatedRequest, authorize } from "../../../middleware/auth"
import { USERS_MODULE } from "../../../modules/users"

// Get all staff in organization
export const GET = [
  authenticate,
  authorize(["vendor_owner", "event_manager"]),
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)

    try {
      if (!req.user.organization_id) {
        return res.status(400).json({
          success: false,
          message: "No organization associated with account",
        })
      }

      const staff = await userModuleService.listUsers({
        organization_id: req.user.organization_id,
        role: ["event_manager", "pos_staff", "scanner_staff"]
      })

      // Remove sensitive data
      const cleanStaff = staff.map(user => {
        delete user.password_hash
        delete user.mfa_secret
        delete user.email_verification_token
        delete user.reset_password_token
        return user
      })

      res.json({
        success: true,
        data: cleanStaff,
      })
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || "Failed to fetch staff",
      })
    }
  }
]

// Invite new staff member
export const POST = [
  authenticate,
  authorize(["vendor_owner"]), // Only organization owners can create staff
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)

    try {
      const {
        email,
        first_name,
        last_name,
        role = "scanner_staff",
        phone
      } = req.body

      if (!email || !first_name || !last_name) {
        return res.status(400).json({
          success: false,
          message: "email, first_name, and last_name are required",
        })
      }

      const validRoles = ["event_manager", "pos_staff", "scanner_staff"]
      if (!validRoles.includes(role)) {
        return res.status(400).json({
          success: false,
          message: `Invalid role. Must be one of: ${validRoles.join(", ")}`,
        })
      }

      // Generate temporary password
      const tempPassword = Math.random().toString(36).slice(-8)

      const staff = await userModuleService.createStaffMember({
        email,
        password: tempPassword,
        first_name,
        last_name,
        role,
        phone
      }, req.user.organization_id)

      // TODO: Send invitation email with temp password

      // Remove sensitive data from response
      delete staff.password_hash

      res.status(201).json({
        success: true,
        message: "Staff member invited successfully",
        data: staff,
        temporary_password: tempPassword, // In production, this would be sent via email
      })
    } catch (error: any) {
      res.status(400).json({
        success: false,
        message: error.message || "Failed to invite staff member",
      })
    }
  }
]
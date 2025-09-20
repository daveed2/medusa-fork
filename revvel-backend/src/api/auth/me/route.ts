import { MedusaResponse } from "@medusajs/framework/http"
import { authenticate, AuthenticatedRequest } from "../../../middleware/auth"
import { USERS_MODULE } from "../../../modules/users"

// Current user endpoint
export const GET = [
  authenticate,
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)

    try {
      // Get full user details including organization if applicable
      const user = await userModuleService.retrieveUser(req.user.id, {
        relations: req.user.organization_id ? ["organization"] : [],
      })

      // Remove sensitive data
      delete user.password_hash
      delete user.mfa_secret
      delete user.email_verification_token
      delete user.reset_password_token

      res.json({
        success: true,
        data: user,
      })
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: "Failed to fetch user data",
      })
    }
  }
]

// Update current user
export const PATCH = [
  authenticate,
  async (req: AuthenticatedRequest, res: MedusaResponse): Promise<void> => {
    const userModuleService = req.scope.resolve(USERS_MODULE)

    try {
      const allowedFields = [
        "first_name",
        "last_name",
        "phone",
        "date_of_birth",
        "preferred_currency",
        "preferred_language",
        "island",
        "country",
        "email_marketing_consent",
        "sms_marketing_consent",
        "whatsapp_marketing_consent",
      ]

      // Filter out non-allowed fields
      const updates: any = {}
      for (const field of allowedFields) {
        if (field in req.body) {
          updates[field] = req.body[field]
        }
      }

      const updatedUser = await userModuleService.updateUsers(
        req.user.id,
        updates
      )

      // Remove sensitive data
      delete updatedUser.password_hash
      delete updatedUser.mfa_secret

      res.json({
        success: true,
        message: "Profile updated successfully",
        data: updatedUser,
      })
    } catch (error: any) {
      res.status(400).json({
        success: false,
        message: error.message || "Failed to update profile",
      })
    }
  }
]
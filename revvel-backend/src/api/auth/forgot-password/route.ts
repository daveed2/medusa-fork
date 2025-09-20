import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { USERS_MODULE } from "../../../modules/users"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const userModuleService = req.scope.resolve(USERS_MODULE)

  try {
    const { email } = req.body

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required",
      })
    }

    await userModuleService.requestPasswordReset(email)

    // Always return success to prevent email enumeration
    res.json({
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
    })
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "An error occurred. Please try again later.",
    })
  }
}
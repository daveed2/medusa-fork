import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { USERS_MODULE } from "../../../modules/users"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const userModuleService = req.scope.resolve(USERS_MODULE)

  try {
    const { token, password } = req.body

    if (!token || !password) {
      return res.status(400).json({
        success: false,
        message: "Token and password are required",
      })
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long",
      })
    }

    await userModuleService.resetPassword(token, password)

    res.json({
      success: true,
      message: "Password reset successful. You can now login with your new password.",
    })
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || "Password reset failed",
    })
  }
}
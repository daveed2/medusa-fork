import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { USERS_MODULE } from "../../../modules/users"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const userModuleService = req.scope.resolve(USERS_MODULE)

  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      })
    }

    const result = await userModuleService.login({ email, password })

    // Set cookie for web apps
    res.cookie("revvel_auth_token", result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    })

    res.json({
      success: true,
      message: "Login successful",
      data: {
        user: result.user,
        token: result.token,
      },
    })
  } catch (error: any) {
    res.status(401).json({
      success: false,
      message: error.message || "Login failed",
    })
  }
}
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  // Clear the auth cookie
  res.clearCookie("revvel_auth_token")

  res.json({
    success: true,
    message: "Logged out successfully",
  })
}
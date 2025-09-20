import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { USERS_MODULE } from "../../../modules/users"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const userModuleService = req.scope.resolve(USERS_MODULE)

  try {
    const { type = "customer", ...userData } = req.body

    let result

    switch (type) {
      case "customer":
        result = await userModuleService.createCustomer(userData)
        break

      case "vendor":
        const { organization, ...userInfo } = userData
        result = await userModuleService.createVendor(userInfo, organization)
        break

      case "staff":
        const { organization_id, ...staffInfo } = userData
        result = await userModuleService.createStaffMember(staffInfo, organization_id)
        break

      default:
        throw new Error("Invalid user type")
    }

    res.status(201).json({
      success: true,
      message: "Registration successful. Please check your email to verify your account.",
      data: result,
    })
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || "Registration failed",
    })
  }
}
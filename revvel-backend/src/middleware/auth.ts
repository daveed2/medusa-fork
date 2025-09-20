import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import * as jwt from "jsonwebtoken"
import { USERS_MODULE } from "../modules/users"

export interface AuthenticatedRequest extends MedusaRequest {
  user?: any
}

export const authenticate = async (
  req: AuthenticatedRequest,
  res: MedusaResponse,
  next: () => void
) => {
  try {
    // Get token from header or cookie
    const token = req.headers.authorization?.replace("Bearer ", "") ||
                  req.cookies?.revvel_auth_token

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      })
    }

    // Verify token
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "your-secret-key"
    ) as any

    // Get user from database
    const userModuleService = req.scope.resolve(USERS_MODULE)
    const user = await userModuleService.retrieveUser(decoded.id)

    if (!user || !user.is_active) {
      return res.status(401).json({
        success: false,
        message: "Invalid or inactive account",
      })
    }

    // Add user to request
    req.user = user
    next()
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    })
  }
}

export const authorize = (allowedRoles: string[]) => {
  return async (
    req: AuthenticatedRequest,
    res: MedusaResponse,
    next: () => void
  ) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      })
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions",
      })
    }

    next()
  }
}

// Middleware to check specific permissions
export const requirePermission = (permission: string, eventIdParam?: string) => {
  return async (
    req: AuthenticatedRequest,
    res: MedusaResponse,
    next: () => void
  ) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      })
    }

    const userModuleService = req.scope.resolve(USERS_MODULE)

    // Get event ID from params if specified
    const eventId = eventIdParam ? req.params[eventIdParam] : req.params.id

    const hasPermission = await userModuleService.checkPermission(
      req.user.id,
      permission,
      eventId // Pass event ID for event-specific permission checks
    )

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions for this action",
      })
    }

    next()
  }
}
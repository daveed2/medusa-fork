import { MedusaService } from "@medusajs/framework/utils"
import User from "./models/user"
import Organization from "./models/organization"
import StaffAssignment from "./models/staff-assignment"
import * as bcrypt from "bcryptjs"
import * as jwt from "jsonwebtoken"

type CreateUserInput = {
  email: string
  password: string
  first_name: string
  last_name: string
  role?: string
  organization_id?: string
  phone?: string
  island?: string
}

type LoginInput = {
  email: string
  password: string
}

class UserModuleService extends MedusaService({
  User,
  Organization,
  StaffAssignment,
}) {
  // User Authentication Methods

  async createUser(data: CreateUserInput): Promise<any> {
    // Check if user exists
    const existingUser = await this.listUsers({ email: data.email })
    if (existingUser.length > 0) {
      throw new Error("User with this email already exists")
    }

    // Hash password
    const salt = await bcrypt.genSalt(10)
    const password_hash = await bcrypt.hash(data.password, salt)

    // Create user
    const user = await this.createUsers({
      ...data,
      password_hash,
      email_verification_token: this.generateToken(),
    })

    // Remove password hash from response
    delete user.password_hash

    return user
  }

  async login(data: LoginInput): Promise<any> {
    // Find user
    const users = await this.listUsers({ email: data.email })
    const user = users[0]

    if (!user) {
      throw new Error("Invalid email or password")
    }

    // Check if account is locked
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw new Error("Account is locked. Please try again later.")
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(data.password, user.password_hash)

    if (!isValidPassword) {
      // Increment failed login attempts
      await this.updateUsers(user.id, {
        failed_login_attempts: user.failed_login_attempts + 1,
        // Lock account after 5 failed attempts for 30 minutes
        locked_until: user.failed_login_attempts >= 4
          ? new Date(Date.now() + 30 * 60 * 1000)
          : null
      })
      throw new Error("Invalid email or password")
    }

    // Reset failed login attempts
    await this.updateUsers(user.id, {
      failed_login_attempts: 0,
      locked_until: null,
      last_login: new Date(),
    })

    // Generate JWT token
    const token = this.generateJWT(user)

    // Remove sensitive data
    delete user.password_hash
    delete user.mfa_secret

    return {
      user,
      token,
    }
  }

  async createCustomer(data: any): Promise<any> {
    return this.createUser({
      ...data,
      role: "customer",
      customer_type: "registered",
    })
  }

  async createVendor(data: any, organizationData: any): Promise<any> {
    // Create organization first
    const organization = await this.createOrganizations({
      ...organizationData,
      slug: this.generateSlug(organizationData.name),
    })

    // Create vendor user
    const user = await this.createUser({
      ...data,
      role: "vendor_owner",
      organization_id: organization.id,
    })

    return {
      user,
      organization,
    }
  }

  async createStaffMember(data: any, organizationId: string): Promise<any> {
    // Verify organization exists
    const organization = await this.retrieveOrganization(organizationId)
    if (!organization) {
      throw new Error("Organization not found")
    }

    return this.createUser({
      ...data,
      organization_id: organizationId,
    })
  }

  async verifyEmail(token: string): Promise<any> {
    const users = await this.listUsers({ email_verification_token: token })
    const user = users[0]

    if (!user) {
      throw new Error("Invalid verification token")
    }

    return await this.updateUsers(user.id, {
      email_verified: true,
      email_verification_token: null,
    })
  }

  async requestPasswordReset(email: string): Promise<void> {
    const users = await this.listUsers({ email })
    const user = users[0]

    if (!user) {
      // Don't reveal if email exists
      return
    }

    const token = this.generateToken()
    const expires = new Date(Date.now() + 3600000) // 1 hour

    await this.updateUsers(user.id, {
      reset_password_token: token,
      reset_password_expires: expires,
    })

    // Send email (implement email service)
    // await this.emailService.sendPasswordReset(email, token)
  }

  async resetPassword(token: string, newPassword: string): Promise<any> {
    const users = await this.listUsers({ reset_password_token: token })
    const user = users[0]

    if (!user) {
      throw new Error("Invalid reset token")
    }

    if (new Date(user.reset_password_expires) < new Date()) {
      throw new Error("Reset token has expired")
    }

    const salt = await bcrypt.genSalt(10)
    const password_hash = await bcrypt.hash(newPassword, salt)

    return await this.updateUsers(user.id, {
      password_hash,
      reset_password_token: null,
      reset_password_expires: null,
    })
  }

  // Staff Assignment Methods
  async assignStaffToEvent(
    staffId: string,
    eventId: string,
    assignedBy: string,
    assignment: {
      role_override?: string,
      can_manage_staff?: boolean,
      can_view_analytics?: boolean,
      can_sell_tickets?: boolean,
      can_scan_tickets?: boolean,
      gates?: string[],
      shift_start?: Date,
      shift_end?: Date,
      notes?: string
    } = {}
  ): Promise<any> {
    // Verify staff member exists and belongs to same organization
    const staff = await this.retrieveUser(staffId)
    const assigner = await this.retrieveUser(assignedBy)

    if (staff.organization_id !== assigner.organization_id) {
      throw new Error("Cannot assign staff from different organization")
    }

    // Check if already assigned
    const existing = await this.listStaffAssignments({
      user_id: staffId,
      event_id: eventId,
      status: "active"
    })

    if (existing.length > 0) {
      throw new Error("Staff member already assigned to this event")
    }

    return await this.createStaffAssignments({
      user_id: staffId,
      event_id: eventId,
      assigned_by: assignedBy,
      role_override: assignment.role_override,
      can_manage_staff: assignment.can_manage_staff || false,
      can_view_analytics: assignment.can_view_analytics || false,
      can_sell_tickets: assignment.can_sell_tickets || staff.role === "pos_staff",
      can_scan_tickets: assignment.can_scan_tickets !== false, // Default true
      gates: assignment.gates || [],
      shift_start: assignment.shift_start,
      shift_end: assignment.shift_end,
      notes: assignment.notes,
      status: "active"
    })
  }

  async getStaffAssignments(eventId: string): Promise<any[]> {
    return await this.listStaffAssignments({
      event_id: eventId,
      status: "active"
    }, {
      relations: ["user"]
    })
  }

  async checkEventPermission(
    userId: string,
    eventId: string,
    permission: string
  ): Promise<boolean> {
    const user = await this.retrieveUser(userId)

    // Platform admin can do anything
    if (user.role === "platform_admin") {
      return true
    }

    // Vendor owner can do anything with their organization's events
    if (user.role === "vendor_owner") {
      // Check if event belongs to their organization
      // This would require accessing the events service
      return true // Placeholder - implement event ownership check
    }

    // Check staff assignment permissions
    const assignments = await this.listStaffAssignments({
      user_id: userId,
      event_id: eventId,
      status: "active"
    })

    if (assignments.length === 0) {
      return false // Not assigned to this event
    }

    const assignment = assignments[0]

    // Map permissions to assignment capabilities
    const assignmentPermissions: Record<string, keyof typeof assignment> = {
      "manage_event": "can_manage_staff",
      "manage_staff": "can_manage_staff",
      "view_analytics": "can_view_analytics",
      "sell_tickets": "can_sell_tickets",
      "scan_tickets": "can_scan_tickets",
    }

    const assignmentField = assignmentPermissions[permission]
    return assignmentField ? assignment[assignmentField] : false
  }

  // Permission checking
  async checkPermission(userId: string, permission: string, eventId?: string): Promise<boolean> {
    // If event-specific permission check is requested
    if (eventId) {
      return await this.checkEventPermission(userId, eventId, permission)
    }

    const user = await this.retrieveUser(userId)

    const rolePermissions: Record<string, string[]> = {
      platform_admin: ["*"], // All permissions
      vendor_owner: [
        "create_event",
        "manage_event",
        "view_analytics",
        "manage_staff",
        "manage_payouts",
        "create_staff"
      ],
      event_manager: [
        "manage_event",          // Can manage assigned events
        "view_analytics",        // View event analytics
        "manage_staff",          // Manage POS/scanner staff
        "assign_staff",          // Assign staff to events
        "scan_tickets",          // Can also scan tickets
        "sell_tickets"           // Can also sell tickets
      ],
      pos_staff: [
        "sell_tickets",
        "scan_tickets"
      ],
      scanner_staff: [
        "scan_tickets"
      ],
      customer: [
        "purchase_tickets",
        "view_orders"
      ],
    }

    const permissions = rolePermissions[user.role] || []
    return permissions.includes("*") || permissions.includes(permission)
  }

  // Helper methods
  private generateToken(): string {
    return Math.random().toString(36).substring(2, 15) +
           Math.random().toString(36).substring(2, 15)
  }

  private generateJWT(user: any): string {
    return jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        organization_id: user.organization_id,
      },
      process.env.JWT_SECRET || "your-secret-key",
      {
        expiresIn: "7d",
      }
    )
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  }
}

export default UserModuleService
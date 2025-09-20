What# User Roles and Permissions

## Role Hierarchy

### 1. Platform Administrator
**Highest level access - Revvel platform management**

#### Permissions:
- Manage all vendors and organizations
- Set platform commission rates
- Access all financial data and analytics
- Manage platform-wide settings
- Handle dispute resolution
- Approve/suspend vendor accounts
- System maintenance and updates

#### Typical Users:
- Revvel founders and core team
- Platform support staff
- Technical administrators

---

### 2. Vendor/Organization Owner
**Vendor-level management and event creation**

#### Permissions:
- Create and manage events for their organization
- Manage organization staff and roles
- View organization financial data and payouts
- Configure organization settings and branding
- Access organization analytics and reports
- Manage ticket types and pricing
- Handle customer support for their events

#### Typical Users:
- Event promoters
- Venue owners
- Entertainment companies
- Festival organizers

---

### 3. Event Manager
**Event-specific management within an organization**

#### Permissions:
- Manage assigned events
- Create and edit ticket types
- Assign staff to events
- View event analytics and sales data
- Manage event settings and details
- Handle event-specific customer issues
- Access event financial reports

#### Typical Users:
- Event coordinators
- Venue managers
- Assistant promoters

---

### 4. Event Staff

#### 4.1 Scanner Staff
**Ticket validation at event entrances**

#### Permissions:
- Scan and validate tickets
- Mark tickets as used
- View basic attendee information
- Report scanning issues
- Access offline scanning mode

#### Typical Users:
- Security personnel
- Door staff
- Ushers

#### 4.2 POS Staff
**Point of sale operations**

#### Permissions:
- Sell tickets at venue
- Process cash/card payments
- Issue physical tickets
- Handle refunds (with approval)
- Access basic sales reports
- Validate tickets (same as Scanner)

#### Typical Users:
- Box office staff
- Cashiers
- Sales representatives

#### 4.3 Staff Manager
**On-site event management**

#### Permissions:
- All Scanner and POS permissions
- Manage other event staff
- Access real-time event analytics
- Handle escalated customer issues
- Make operational decisions
- Approve refunds and special cases

#### Typical Users:
- Event supervisors
- Site managers
- Assistant event managers

---

### 5. Customer
**Ticket purchasers and event attendees**

#### Permissions:
- Browse and search events
- Purchase tickets online
- View purchase history
- Transfer tickets to others
- Request refunds (based on policy)
- Access digital tickets
- Rate and review events

#### Typical Users:
- Event attendees
- Ticket buyers

---

## Permission Matrix

| Feature | Platform Admin | Vendor Owner | Event Manager | Staff Manager | POS Staff | Scanner Staff | Customer |
|---------|----------------|--------------|---------------|---------------|-----------|---------------|----------|
| Create Events | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Manage Organization | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View All Analytics | ✅ | ✅ (Org) | ✅ (Event) | ✅ (Event) | ✅ (Basic) | ❌ | ❌ |
| Sell Tickets Online | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ |
| Scan Tickets | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Process Refunds | ✅ | ✅ | ✅ | ✅ (Approval) | ❌ | ❌ | ❌ |
| Manage Staff | ✅ | ✅ | ✅ | ✅ (Event) | ❌ | ❌ | ❌ |
| Purchase Tickets | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Role Assignment Workflow

### Organization Level
1. Platform Admin creates Vendor account
2. Vendor Owner can invite Event Managers
3. Event Managers assigned to specific events

### Event Level
1. Event Manager creates staff positions
2. Staff invited via email/SMS
3. Staff accepts invitation and completes onboarding
4. Staff receives mobile access credentials

## Security Considerations

### Multi-Factor Authentication (MFA)
- **Required**: Platform Admin, Vendor Owner
- **Recommended**: Event Manager, Staff Manager
- **Optional**: Scanner Staff, POS Staff, Customer

### Session Management
- Role-based session timeouts
- Device-specific authentication
- Automatic logout on role changes

### Audit Trail
- All actions logged with timestamps
- Role change notifications
- Permission escalation alerts

## Caribbean-Specific Considerations

### Multi-Island Operations
- Vendors can operate across multiple islands
- Staff can be assigned to events on different islands
- Currency permissions based on island location

### Local Compliance
- Tax collection permissions by jurisdiction
- Regulatory reporting access levels
- Local payment method authorizations
# Data Models Documentation

## Core Entity Relationships

```mermaid
graph TD
    Organization --> User
    Organization --> Event
    Organization --> BankingInfo
    Organization --> Payout
    Event --> Ticket
    Event --> StaffAssignment
    Event --> Analytics
    User --> Order
    Order --> OrderItem
    OrderItem --> Ticket
    Ticket --> CheckIn
    Payout --> PayoutItem
```

---

## Primary Entities

### Organization (Vendor/Promoter)
```typescript
interface Organization {
  id: string;
  name: string;
  type: 'promoter' | 'venue' | 'agency';
  email: string;
  phone: string;
  website?: string;
  logo?: string;

  // Business Details
  businessRegistration: string;
  taxId: string;
  vatNumber?: string;

  // Location
  country: string;
  island: string;
  address: string;
  timezone: string;
  currency: string;

  // Platform Details
  status: 'pending' | 'active' | 'suspended';
  commissionRate: number;
  payoutSchedule: 'weekly' | 'biweekly' | 'monthly' | 'post-event';
  verified: boolean;
  verifiedAt?: Date;

  // Relationships
  users: User[];
  events: Event[];
  bankingInfo: BankingInfo[];
  payouts: Payout[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}
```

### User
```typescript
interface User {
  id: string;
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  passwordHash: string;

  // Role Management
  role: 'platform_admin' | 'vendor_owner' | 'event_manager' |
        'staff_manager' | 'pos_staff' | 'scanner_staff' | 'customer';
  organizationId?: string;
  permissions: Permission[];

  // Profile
  avatar?: string;
  bio?: string;
  dateOfBirth?: Date;
  nationalId?: string;

  // Authentication
  emailVerified: boolean;
  phoneVerified: boolean;
  mfaEnabled: boolean;
  mfaSecret?: string;
  lastLogin?: Date;

  // Preferences
  preferredLanguage: string;
  preferredCurrency: string;
  notificationSettings: NotificationSettings;

  // Relationships
  organization?: Organization;
  staffAssignments: StaffAssignment[];
  orders: Order[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}
```

### Event
```typescript
interface Event {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  type: 'concert' | 'festival' | 'sports' | 'carnival' | 'party' | 'conference' | 'other';

  // Event Details
  description: string;
  shortDescription: string;
  featuredImage: string;
  gallery: string[];
  tags: string[];

  // Schedule
  startDate: Date;
  endDate: Date;
  doorsOpenTime?: Date;
  timezone: string;

  // Location
  venueName: string;
  venueAddress: string;
  venueCity: string;
  venueCountry: string;
  venueCoordinates?: {
    latitude: number;
    longitude: number;
  };
  capacity: number;

  // Sales Configuration
  currency: string;
  salesStartDate: Date;
  salesEndDate: Date;
  maxTicketsPerOrder: number;
  requiresIdVerification: boolean;

  // Status
  status: 'draft' | 'published' | 'ongoing' | 'completed' | 'cancelled';
  visibility: 'public' | 'private' | 'unlisted';
  featured: boolean;

  // Weather Policy (Caribbean-specific)
  weatherPolicy?: {
    cancellationWindow: number; // hours before event
    refundPolicy: 'full' | 'partial' | 'credit' | 'none';
    hurricaneClause: boolean;
  };

  // Relationships
  organization: Organization;
  ticketTypes: TicketType[];
  staffAssignments: StaffAssignment[];
  orders: Order[];
  analytics: EventAnalytics;

  // Metadata
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
  cancelledAt?: Date;
}
```

### TicketType
```typescript
interface TicketType {
  id: string;
  eventId: string;
  name: string;
  description?: string;

  // Pricing
  price: number;
  currency: string;
  taxRate: number;
  fees: number;

  // Inventory
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  soldQuantity: number;

  // Sale Configuration
  minPurchase: number;
  maxPurchase: number;
  salesStartDate?: Date;
  salesEndDate?: Date;

  // Access
  accessLevel: 'general' | 'vip' | 'backstage' | 'media';
  perks?: string[];

  // Display
  displayOrder: number;
  color?: string;
  icon?: string;

  // Status
  status: 'active' | 'paused' | 'sold_out' | 'expired';

  // Relationships
  event: Event;
  tickets: Ticket[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}
```

### Order
```typescript
interface Order {
  id: string;
  orderNumber: string;
  userId?: string;
  eventId: string;

  // Customer Info (for guest checkout)
  customerEmail: string;
  customerPhone: string;
  customerName: string;

  // Financial
  subtotal: number;
  taxes: number;
  fees: number;
  discount: number;
  total: number;
  currency: string;

  // Payment
  paymentMethod: 'card' | 'bank_transfer' | 'cash' | 'digital_wallet';
  paymentStatus: 'pending' | 'processing' | 'paid' | 'failed' | 'refunded';
  stripePaymentIntentId?: string;

  // Status
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'refunded';
  refundAmount?: number;
  refundReason?: string;

  // Channel
  salesChannel: 'online' | 'pos' | 'box_office' | 'phone';
  posStaffId?: string;
  ipAddress?: string;
  userAgent?: string;

  // Relationships
  user?: User;
  event: Event;
  orderItems: OrderItem[];
  tickets: Ticket[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  cancelledAt?: Date;
}
```

### Ticket
```typescript
interface Ticket {
  id: string;
  ticketNumber: string;
  qrCode: string;
  barcode?: string;

  // References
  orderId: string;
  ticketTypeId: string;
  eventId: string;
  userId?: string;

  // Owner Info
  holderName?: string;
  holderEmail?: string;
  holderPhone?: string;

  // Status
  status: 'valid' | 'used' | 'cancelled' | 'transferred' | 'expired';
  isTransferable: boolean;
  transferCount: number;

  // Check-in
  checkedIn: boolean;
  checkedInAt?: Date;
  checkedInBy?: string;
  checkInMethod?: 'scan' | 'manual' | 'api';
  entryGate?: string;

  // Relationships
  order: Order;
  ticketType: TicketType;
  event: Event;
  user?: User;
  checkIns: CheckIn[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
  usedAt?: Date;
  transferredAt?: Date;
}
```

### StaffAssignment
```typescript
interface StaffAssignment {
  id: string;
  eventId: string;
  userId: string;

  // Role Details
  role: 'manager' | 'pos' | 'scanner' | 'support';
  permissions: string[];

  // Schedule
  shiftStart?: Date;
  shiftEnd?: Date;
  location?: string;

  // Access
  accessAreas: string[];
  deviceId?: string;

  // Performance
  ticketsScanned?: number;
  ticketsSold?: number;

  // Status
  status: 'pending' | 'active' | 'completed';
  acceptedAt?: Date;

  // Relationships
  event: Event;
  user: User;

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}
```

### Payout
```typescript
interface Payout {
  id: string;
  payoutNumber: string;
  organizationId: string;
  eventId?: string;

  // Financial Details
  grossAmount: number;
  platformFee: number;
  processingFee: number;
  taxWithholding: number;
  refundsDeducted: number;
  netAmount: number;
  currency: string;
  exchangeRate?: number;

  // Period
  periodStart: Date;
  periodEnd: Date;

  // Payment Details
  paymentMethod: 'bank_transfer' | 'wire' | 'stripe' | 'paypal';
  bankAccountId?: string;
  stripeTransferId?: string;

  // Status
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  processedAt?: Date;
  failureReason?: string;

  // Relationships
  organization: Organization;
  event?: Event;
  payoutItems: PayoutItem[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}
```

### BankingInfo
```typescript
interface BankingInfo {
  id: string;
  organizationId: string;

  // Account Details
  accountName: string;
  accountNumber: string;
  routingNumber?: string;
  swiftCode?: string;
  iban?: string;

  // Bank Info
  bankName: string;
  bankAddress: string;
  bankCountry: string;

  // Configuration
  currency: string;
  isDefault: boolean;
  verified: boolean;
  verifiedAt?: Date;

  // Compliance
  taxForm?: string;
  complianceDocuments: string[];

  // Relationships
  organization: Organization;
  payouts: Payout[];

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}
```

---

## Supporting Entities

### CheckIn
```typescript
interface CheckIn {
  id: string;
  ticketId: string;
  eventId: string;
  staffId: string;

  // Details
  method: 'qr_scan' | 'barcode_scan' | 'manual' | 'nfc';
  gate?: string;
  deviceId?: string;

  // Location
  latitude?: number;
  longitude?: number;

  // Status
  success: boolean;
  errorMessage?: string;

  // Metadata
  createdAt: Date;
}
```

### EventAnalytics
```typescript
interface EventAnalytics {
  id: string;
  eventId: string;

  // Sales Metrics
  totalTicketsSold: number;
  totalRevenue: number;
  averageOrderValue: number;
  conversionRate: number;

  // Channel Breakdown
  onlineSales: number;
  posSales: number;
  boxOfficeSales: number;

  // Attendance
  checkInCount: number;
  noShowCount: number;
  attendanceRate: number;

  // Time-based
  peakSalesHour: number;
  salesByDay: Record<string, number>;
  checkInsByHour: Record<string, number>;

  // Demographics
  attendeesByCountry: Record<string, number>;
  attendeesByAge: Record<string, number>;

  // Metadata
  lastUpdated: Date;
}
```

### NotificationSettings
```typescript
interface NotificationSettings {
  email: {
    orderConfirmation: boolean;
    eventReminder: boolean;
    marketingEmails: boolean;
    payoutNotifications: boolean;
  };
  sms: {
    orderConfirmation: boolean;
    eventReminder: boolean;
    ticketTransfer: boolean;
  };
  push: {
    enabled: boolean;
    eventUpdates: boolean;
    salesAlerts: boolean;
  };
}
```

---

## Database Indexes

### Performance Indexes
```sql
-- Events
CREATE INDEX idx_events_organization ON events(organizationId);
CREATE INDEX idx_events_status ON events(status);
CREATE INDEX idx_events_dates ON events(startDate, endDate);

-- Orders
CREATE INDEX idx_orders_user ON orders(userId);
CREATE INDEX idx_orders_event ON orders(eventId);
CREATE INDEX idx_orders_status ON orders(status, paymentStatus);

-- Tickets
CREATE INDEX idx_tickets_event ON tickets(eventId);
CREATE INDEX idx_tickets_qr ON tickets(qrCode);
CREATE INDEX idx_tickets_status ON tickets(status, checkedIn);

-- Payouts
CREATE INDEX idx_payouts_organization ON payouts(organizationId);
CREATE INDEX idx_payouts_status ON payouts(status);
CREATE INDEX idx_payouts_date ON payouts(processedAt);
```

### Unique Constraints
```sql
-- Ensure unique identifiers
ALTER TABLE tickets ADD CONSTRAINT unique_ticket_number UNIQUE (ticketNumber);
ALTER TABLE orders ADD CONSTRAINT unique_order_number UNIQUE (orderNumber);
ALTER TABLE events ADD CONSTRAINT unique_event_slug UNIQUE (organizationId, slug);
ALTER TABLE users ADD CONSTRAINT unique_user_email UNIQUE (email);
```
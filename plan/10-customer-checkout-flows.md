# Customer Checkout Flows & User Experience

## Overview

Revvel supports two checkout modes: **Guest Checkout** (no account required) and **Authenticated Checkout** (logged in users). Both flows allow purchasing tickets for multiple attendees, but registered users get additional benefits like post-purchase addon purchases and order history.

---

## Checkout Flow Comparison

| Feature | Guest Checkout | Authenticated Checkout |
|---------|---------------|----------------------|
| Account Required | ❌ No | ✅ Yes |
| Purchaser Info | Manual entry | Auto-filled |
| Ticket Holder Assignment | Manual for each ticket | Saved contacts + manual |
| Post-Purchase Addons | ❌ No | ✅ Yes |
| Order History | Email only | Dashboard access |
| Ticket Transfers | Limited | Full transfer system |
| Saved Payment Methods | ❌ No | ✅ Yes |
| Marketing Preferences | One-time opt-in | Profile settings |

---

## 1. Guest Checkout Flow

### Step 1: Ticket Selection
```
[Event Page] → [Select Tickets] → [Add to Cart]
```
- User selects ticket types and quantities
- No login prompt at this stage
- Cart shows running total

### Step 2: Guest Information Form
```typescript
interface GuestCheckoutForm {
  // Purchaser (Billing) Information
  purchaser: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    country: string;

    // Marketing consent
    email_marketing_consent: boolean;
    sms_marketing_consent: boolean;
  };

  // Ticket Holder Assignment
  ticket_holders: Array<{
    ticket_id: string; // Generated client-side
    first_name: string;
    last_name: string;
    email: string;
    phone?: string;

    // Special requirements
    dietary_requirements?: string;
    accessibility_needs?: string;
    age_group?: 'child' | 'adult' | 'senior';
  }>;

  // Billing Address (if different from event location)
  billing_address?: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
}
```

### Step 3: Ticket Holder Assignment
- For each ticket, user can:
  - **Self-assign**: "This ticket is for me"
  - **Assign to someone else**: Enter attendee details
  - **Assign later**: Leave blank, assign via email link

### Step 4: Payment
- Stripe payment form
- Order summary with fees breakdown
- Terms & conditions acceptance

### Post-Purchase (Guest)
- Confirmation email with:
  - Order details
  - PDF tickets for each attendee
  - Link to "Manage Order" (limited functionality)
  - Option to create account: "Create account to unlock addons"

---

## 2. Authenticated Checkout Flow

### Pre-Checkout: Account Features
```typescript
interface UserAccount {
  profile: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    date_of_birth?: Date;
    preferred_language: string;
    preferred_currency: string;
  };

  // Saved contacts for quick ticket assignment
  contacts: Array<{
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone?: string;
    relationship: 'family' | 'friend' | 'colleague' | 'other';
    created_at: Date;
  }>;

  // Saved payment methods
  payment_methods: Array<{
    id: string;
    type: 'card' | 'bank';
    last_four: string;
    brand: string;
    is_default: boolean;
  }>;

  // Purchase history
  orders: Order[];
}
```

### Step 1: Quick Ticket Selection
- Same as guest, but with personalized recommendations
- Show recently viewed events
- Display loyalty discounts if applicable

### Step 2: Auto-filled Checkout
```typescript
interface AuthenticatedCheckoutForm {
  // Auto-filled from user profile
  purchaser: UserProfile; // Pre-populated, editable

  // Enhanced ticket assignment
  ticket_holders: Array<{
    ticket_id: string;

    // Quick assignment options
    assignment_type: 'self' | 'saved_contact' | 'new_person' | 'assign_later';

    // If saved_contact
    contact_id?: string;

    // If new_person or manual override
    first_name?: string;
    last_name?: string;
    email?: string;
    phone?: string;

    // Enhanced attendee data
    dietary_requirements?: string;
    accessibility_needs?: string;
    emergency_contact?: string;

    // Save option
    save_as_contact?: boolean;
  }>;

  // Payment method selection
  payment_method_id?: string; // Saved payment method
  save_payment_method?: boolean; // For new cards
}
```

### Enhanced Assignment Features
1. **One-Click Assignment**:
   - "Assign all tickets to me" button
   - "Assign to usual group" (saved group)

2. **Saved Contacts**:
   - Dropdown with frequent attendees
   - "Add new contact" option
   - Contact suggestions based on previous events

3. **Group Templates**:
   - "Family Package" (spouse + kids)
   - "Friends Group" (saved friend list)
   - Custom groups

### Post-Purchase (Authenticated)
- Dashboard with order management
- Ability to purchase addons
- Ticket transfer functionality
- Event reminders and updates

---

## 3. Technical Implementation

### Backend Models

```typescript
// Enhanced Order model
export const Order = model.define("order", {
  id: model.id().primaryKey(),
  order_number: model.text().unique().notNull(),

  // Customer info
  customer_id: model.text(), // Null for guest orders
  customer_type: model.enum(["guest", "registered"]),

  // Purchaser (billing) info - always required
  purchaser_first_name: model.text().notNull(),
  purchaser_last_name: model.text().notNull(),
  purchaser_email: model.text().notNull(),
  purchaser_phone: model.text().notNull(),

  // Event reference
  event_id: model.text().notNull(),

  // Financial
  subtotal: model.bigNumber().notNull(),
  taxes: model.bigNumber().default(0),
  fees: model.bigNumber().default(0),
  discount: model.bigNumber().default(0),
  total: model.bigNumber().notNull(),
  currency: model.text().default("USD"),

  // Payment
  payment_status: model.enum(["pending", "paid", "failed", "refunded"]),
  payment_method: model.text(),
  stripe_payment_intent_id: model.text(),

  // Marketing consent
  email_marketing_consent: model.boolean().default(false),
  sms_marketing_consent: model.boolean().default(false),

  // Guest account creation
  guest_account_created: model.boolean().default(false),
  account_creation_token: model.text(), // For post-purchase account creation

  // Status
  status: model.enum(["pending", "confirmed", "completed", "cancelled"]),

  // Relationships
  customer: model.belongsTo(() => Customer).optional(),
  event: model.belongsTo(() => Event),
  tickets: model.hasMany(() => Ticket),
  addon_purchases: model.hasMany(() => AddonPurchase),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

// Enhanced Ticket model for holder assignment
export const Ticket = model.define("ticket", {
  id: model.id().primaryKey(),
  ticket_number: model.text().unique().notNull(),
  order_id: model.text().notNull(),
  event_id: model.text().notNull(),
  tier_id: model.text().notNull(),

  // Holder information (who will attend)
  holder_first_name: model.text().notNull(),
  holder_last_name: model.text().notNull(),
  holder_email: model.text().notNull(),
  holder_phone: model.text(),

  // Additional attendee info
  dietary_requirements: model.text(),
  accessibility_needs: model.text(),
  emergency_contact: model.text(),
  age_group: model.enum(["child", "adult", "senior"]),

  // Assignment tracking
  assigned_by: model.text(), // customer_id or 'guest'
  assignment_method: model.enum(["self", "purchaser", "transfer"]),

  // Transfer system
  transfer_token: model.text(), // For ticket transfers
  transfer_count: model.number().default(0),
  max_transfers: model.number().default(3),

  // QR and validation
  qr_code: model.text().unique().notNull(),
  qr_signature: model.text().notNull(),

  // Status
  status: model.enum(["valid", "used", "cancelled", "transferred"]),
  checked_in: model.boolean().default(false),
  checked_in_at: model.dateTime(),

  // Relationships
  order: model.belongsTo(() => Order),
  event: model.belongsTo(() => Event),
  tier: model.belongsTo(() => TicketTier),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

// Customer contacts for quick assignment
export const CustomerContact = model.define("customer_contact", {
  id: model.id().primaryKey(),
  customer_id: model.text().notNull(),

  first_name: model.text().notNull(),
  last_name: model.text().notNull(),
  email: model.text().notNull(),
  phone: model.text(),

  relationship: model.enum(["family", "friend", "colleague", "other"]),

  // Usage tracking
  times_used: model.number().default(0),
  last_used: model.dateTime(),

  // Preferences
  default_dietary_requirements: model.text(),
  default_accessibility_needs: model.text(),

  is_active: model.boolean().default(true),

  // Relationships
  customer: model.belongsTo(() => Customer),

  created_at: model.dateTime().default(() => new Date()),
})
```

### Checkout Service Implementation

```typescript
// src/modules/checkout/services/checkout-service.ts
export class CheckoutService extends MedusaService({
  Order,
  Ticket,
  Customer,
  CustomerContact,
}) {

  async processGuestCheckout(
    checkoutData: GuestCheckoutForm,
    cartItems: CartItem[]
  ): Promise<Order> {
    return await this.atomicPhase_(async (manager) => {
      // Create order
      const order = await this.createOrder({
        customer_type: "guest",
        purchaser_first_name: checkoutData.purchaser.first_name,
        purchaser_last_name: checkoutData.purchaser.last_name,
        purchaser_email: checkoutData.purchaser.email,
        purchaser_phone: checkoutData.purchaser.phone,
        email_marketing_consent: checkoutData.purchaser.email_marketing_consent,
        sms_marketing_consent: checkoutData.purchaser.sms_marketing_consent,
        ...this.calculateOrderTotals(cartItems),
      })

      // Create tickets with holder assignments
      const tickets = await this.createTicketsFromCart(
        order.id,
        cartItems,
        checkoutData.ticket_holders
      )

      // Generate account creation token for potential future registration
      const accountToken = this.generateAccountCreationToken(order.id)
      await this.updateOrder(order.id, { account_creation_token: accountToken })

      // Process payment
      await this.processPayment(order, checkoutData.payment_method)

      // Send confirmations
      await this.sendGuestConfirmation(order, tickets)

      return order
    })
  }

  async processAuthenticatedCheckout(
    customerId: string,
    checkoutData: AuthenticatedCheckoutForm,
    cartItems: CartItem[]
  ): Promise<Order> {
    return await this.atomicPhase_(async (manager) => {
      const customer = await this.retrieveCustomer(customerId)

      // Create order with customer reference
      const order = await this.createOrder({
        customer_id: customerId,
        customer_type: "registered",
        purchaser_first_name: customer.first_name,
        purchaser_last_name: customer.last_name,
        purchaser_email: customer.email,
        purchaser_phone: customer.phone,
        email_marketing_consent: customer.email_marketing_consent,
        sms_marketing_consent: customer.sms_marketing_consent,
        ...this.calculateOrderTotals(cartItems),
      })

      // Enhanced ticket creation with contact resolution
      const tickets = await this.createAuthenticatedTickets(
        order.id,
        cartItems,
        checkoutData.ticket_holders,
        customerId
      )

      // Save new contacts if requested
      await this.saveNewContacts(customerId, checkoutData.ticket_holders)

      // Process payment (may use saved payment method)
      await this.processPayment(order, checkoutData.payment_method_id)

      // Send confirmations with enhanced features
      await this.sendAuthenticatedConfirmation(order, tickets, customer)

      return order
    })
  }

  private async createAuthenticatedTickets(
    orderId: string,
    cartItems: CartItem[],
    ticketHolders: AuthenticatedTicketHolder[],
    customerId: string
  ): Promise<Ticket[]> {
    const tickets: Ticket[] = []

    for (const [index, item] of cartItems.entries()) {
      for (let i = 0; i < item.quantity; i++) {
        const holderIndex = tickets.length
        const holderData = ticketHolders[holderIndex]

        let holderInfo: TicketHolderInfo

        if (holderData.assignment_type === "self") {
          const customer = await this.retrieveCustomer(customerId)
          holderInfo = {
            first_name: customer.first_name,
            last_name: customer.last_name,
            email: customer.email,
            phone: customer.phone,
          }
        } else if (holderData.assignment_type === "saved_contact") {
          const contact = await this.retrieveCustomerContact(holderData.contact_id)
          holderInfo = {
            first_name: contact.first_name,
            last_name: contact.last_name,
            email: contact.email,
            phone: contact.phone,
          }

          // Update contact usage tracking
          await this.updateCustomerContact(contact.id, {
            times_used: contact.times_used + 1,
            last_used: new Date(),
          })
        } else {
          holderInfo = {
            first_name: holderData.first_name,
            last_name: holderData.last_name,
            email: holderData.email,
            phone: holderData.phone,
          }
        }

        const ticket = await this.createTicket({
          order_id: orderId,
          tier_id: item.tier_id,
          event_id: item.event_id,
          ...holderInfo,
          dietary_requirements: holderData.dietary_requirements,
          accessibility_needs: holderData.accessibility_needs,
          assigned_by: customerId,
          assignment_method: holderData.assignment_type === "self" ? "self" : "purchaser",
        })

        tickets.push(ticket)
      }
    }

    return tickets
  }

  async enablePostPurchaseAddons(orderId: string): Promise<boolean> {
    const order = await this.retrieveOrder(orderId, {
      relations: ["customer", "event", "tickets"]
    })

    // Only available for registered users
    if (order.customer_type !== "registered" || !order.customer_id) {
      return false
    }

    // Event must still be upcoming
    if (order.event.start_date < new Date()) {
      return false
    }

    // Check if addons are available for this event
    const availableAddons = await this.getAvailableAddons(order.event_id)

    return availableAddons.length > 0
  }

  async purchasePostEventAddons(
    orderId: string,
    addonData: Array<{ addon_id: string; quantity: number; ticket_assignments?: string[] }>
  ): Promise<AddonPurchase[]> {
    const order = await this.retrieveOrder(orderId, {
      relations: ["customer", "tickets"]
    })

    if (!this.enablePostPurchaseAddons(orderId)) {
      throw new Error("Post-purchase addons not available for this order")
    }

    const purchases: AddonPurchase[] = []

    for (const addon of addonData) {
      const purchase = await this.createAddonPurchase({
        order_id: orderId,
        customer_id: order.customer_id,
        addon_id: addon.addon_id,
        quantity: addon.quantity,
        ticket_assignments: addon.ticket_assignments || [],
        purchase_type: "post_purchase",
      })

      purchases.push(purchase)
    }

    // Send confirmation
    await this.sendAddonConfirmation(order.customer, purchases)

    return purchases
  }
}
```

---

## 4. Frontend Components

### Guest Checkout Component

```typescript
// components/checkout/GuestCheckout.tsx
import React, { useState } from 'react'

interface GuestCheckoutProps {
  cartItems: CartItem[]
  eventData: Event
  onComplete: (orderData: Order) => void
}

export function GuestCheckout({ cartItems, eventData, onComplete }: GuestCheckoutProps) {
  const [formData, setFormData] = useState<GuestCheckoutForm>({
    purchaser: {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      country: 'US',
      email_marketing_consent: false,
      sms_marketing_consent: false,
    },
    ticket_holders: cartItems.flatMap(item =>
      Array(item.quantity).fill(null).map(() => ({
        ticket_id: generateClientId(),
        first_name: '',
        last_name: '',
        email: '',
      }))
    ),
  })

  const [currentStep, setCurrentStep] = useState<'info' | 'assignment' | 'payment'>('info')

  return (
    <div className="checkout-container">
      <CheckoutProgress currentStep={currentStep} />

      {currentStep === 'info' && (
        <PurchaserInfoStep
          data={formData.purchaser}
          onChange={(purchaser) => setFormData(prev => ({ ...prev, purchaser }))}
          onNext={() => setCurrentStep('assignment')}
        />
      )}

      {currentStep === 'assignment' && (
        <TicketAssignmentStep
          tickets={formData.ticket_holders}
          cartItems={cartItems}
          purchaserInfo={formData.purchaser}
          onChange={(ticket_holders) => setFormData(prev => ({ ...prev, ticket_holders }))}
          onNext={() => setCurrentStep('payment')}
          onBack={() => setCurrentStep('info')}
        />
      )}

      {currentStep === 'payment' && (
        <PaymentStep
          orderData={formData}
          cartItems={cartItems}
          onComplete={onComplete}
          onBack={() => setCurrentStep('assignment')}
        />
      )}
    </div>
  )
}

// Ticket Assignment Component
function TicketAssignmentStep({ tickets, cartItems, purchaserInfo, onChange, onNext, onBack }) {
  const handleSelfAssignAll = () => {
    const updatedTickets = tickets.map(ticket => ({
      ...ticket,
      first_name: purchaserInfo.first_name,
      last_name: purchaserInfo.last_name,
      email: purchaserInfo.email,
      phone: purchaserInfo.phone,
    }))
    onChange(updatedTickets)
  }

  return (
    <div className="ticket-assignment">
      <div className="assignment-header">
        <h2>Assign Your Tickets</h2>
        <button
          type="button"
          onClick={handleSelfAssignAll}
          className="btn-secondary"
        >
          All tickets for me
        </button>
      </div>

      {cartItems.map((item, itemIndex) => {
        const itemTickets = tickets.slice(
          cartItems.slice(0, itemIndex).reduce((sum, prev) => sum + prev.quantity, 0),
          cartItems.slice(0, itemIndex + 1).reduce((sum, prev) => sum + prev.quantity, 0)
        )

        return (
          <div key={item.tier_id} className="tier-assignment">
            <h3>{item.tier_name} - {item.quantity} tickets</h3>

            {itemTickets.map((ticket, ticketIndex) => (
              <TicketHolderForm
                key={ticket.ticket_id}
                ticket={ticket}
                ticketNumber={ticketIndex + 1}
                purchaserInfo={purchaserInfo}
                onChange={(updatedTicket) => {
                  const globalIndex = tickets.findIndex(t => t.ticket_id === ticket.ticket_id)
                  const newTickets = [...tickets]
                  newTickets[globalIndex] = updatedTicket
                  onChange(newTickets)
                }}
              />
            ))}
          </div>
        )
      })}

      <div className="checkout-actions">
        <button type="button" onClick={onBack} className="btn-secondary">
          Back
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!tickets.every(t => t.first_name && t.last_name && t.email)}
          className="btn-primary"
        >
          Continue to Payment
        </button>
      </div>
    </div>
  )
}
```

### Authenticated Checkout Component

```typescript
// components/checkout/AuthenticatedCheckout.tsx
export function AuthenticatedCheckout({ user, cartItems, eventData, onComplete }: AuthenticatedCheckoutProps) {
  const [formData, setFormData] = useState<AuthenticatedCheckoutForm>({
    purchaser: user.profile, // Pre-filled
    ticket_holders: cartItems.flatMap(item =>
      Array(item.quantity).fill(null).map(() => ({
        ticket_id: generateClientId(),
        assignment_type: 'self', // Default to self
        save_as_contact: false,
      }))
    ),
  })

  const { data: savedContacts } = useQuery('userContacts', () =>
    fetchUserContacts(user.id)
  )

  const { data: savedPaymentMethods } = useQuery('paymentMethods', () =>
    fetchUserPaymentMethods(user.id)
  )

  return (
    <div className="authenticated-checkout">
      <QuickAssignmentOptions
        ticketCount={cartItems.reduce((sum, item) => sum + item.quantity, 0)}
        savedContacts={savedContacts}
        onAssignAll={(assignment) => handleBulkAssignment(assignment)}
      />

      <TicketAssignmentGrid
        tickets={formData.ticket_holders}
        cartItems={cartItems}
        userProfile={user.profile}
        savedContacts={savedContacts}
        onChange={(ticket_holders) => setFormData(prev => ({ ...prev, ticket_holders }))}
      />

      <EnhancedPaymentStep
        savedPaymentMethods={savedPaymentMethods}
        orderData={formData}
        onComplete={onComplete}
      />
    </div>
  )
}

// Quick assignment component for authenticated users
function QuickAssignmentOptions({ ticketCount, savedContacts, onAssignAll }) {
  const frequentContacts = savedContacts
    ?.sort((a, b) => b.times_used - a.times_used)
    .slice(0, 5)

  return (
    <div className="quick-assignment">
      <h3>Quick Assignment</h3>

      <div className="quick-options">
        <button
          onClick={() => onAssignAll('self')}
          className="quick-btn"
        >
          All {ticketCount} tickets for me
        </button>

        {frequentContacts?.map(contact => (
          <button
            key={contact.id}
            onClick={() => onAssignAll('contact', contact)}
            className="quick-btn contact-btn"
          >
            Assign to {contact.first_name} {contact.last_name}
          </button>
        ))}

        <button
          onClick={() => onAssignAll('mixed')}
          className="quick-btn"
        >
          Mix of me & others
        </button>
      </div>
    </div>
  )
}
```

---

## 5. Post-Purchase Experience

### Guest Users
- Immediate email confirmation with PDF tickets
- "Manage Order" link with limited functionality:
  - View order details
  - Resend tickets
  - Contact support
- **Account Creation Prompt**: "Create account to unlock addons and transfer tickets"

### Registered Users
- Full dashboard access
- **Post-Purchase Addon Shopping**:
  - Browse available addons for purchased events
  - Add transportation, meals, VIP upgrades
  - Assign addons to specific tickets/attendees
- **Ticket Management**:
  - Transfer tickets to others
  - Update attendee information
  - Manage accessibility requirements

### Account Creation from Guest Order
```typescript
// Allow guests to create account after purchase
async function createAccountFromGuestOrder(
  accountCreationToken: string,
  password: string
): Promise<Customer> {
  const order = await this.retrieveOrderByToken(accountCreationToken)

  if (!order || order.customer_type !== 'guest') {
    throw new Error('Invalid account creation token')
  }

  // Create customer account
  const customer = await this.createCustomer({
    first_name: order.purchaser_first_name,
    last_name: order.purchaser_last_name,
    email: order.purchaser_email,
    phone: order.purchaser_phone,
    password: await this.hashPassword(password),
  })

  // Link existing order to new account
  await this.updateOrder(order.id, {
    customer_id: customer.id,
    customer_type: 'registered',
    guest_account_created: true,
  })

  // Enable post-purchase features
  return customer
}
```

This comprehensive checkout system gives users flexibility while incentivizing account creation through enhanced post-purchase features.

<function_calls>
<invoke name="TodoWrite">
<parameter name="todos">[{"content": "Analyze Hi.Events checkout flow and user experience", "status": "completed", "activeForm": "Analyzing Hi.Events checkout flow and user experience"}, {"content": "Design guest vs authenticated checkout flows", "status": "completed", "activeForm": "Designing guest vs authenticated checkout flows"}, {"content": "Create customer data models for guest and registered users", "status": "completed", "activeForm": "Creating customer data models for guest and registered users"}, {"content": "Plan post-purchase addon system for registered users", "status": "completed", "activeForm": "Planning post-purchase addon system for registered users"}, {"content": "Design ticket holder assignment system", "status": "completed", "activeForm": "Designing ticket holder assignment system"}, {"content": "Update technical implementation with customer flows", "status": "completed", "activeForm": "Updating technical implementation with customer flows"}]
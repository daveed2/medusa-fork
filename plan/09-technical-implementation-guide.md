# Revvel Technical Implementation Guide (Medusa.js v2)

## Project Structure Overview

```
revvel-medusa/
├── src/
│   ├── modules/              # Custom Medusa modules
│   │   ├── events/           # Event management module
│   │   ├── ticketing/        # Ticketing system module
│   │   ├── scanning/         # QR scanning module
│   │   ├── capacity/         # Capacity management
│   │   ├── messaging/        # Notification system
│   │   └── analytics/        # Analytics module
│   ├── api/                  # API routes
│   ├── workflows/            # Business workflows
│   ├── subscribers/          # Event handlers
│   ├── services/             # Shared services
│   └── utils/                # Utilities
├── migrations/               # Database migrations
└── medusa-config.js          # Configuration
```

---

## 1. Tiered Ticketing System Implementation

### Step 1: Create the Events Module

```typescript
// src/modules/events/index.ts
import { Module } from "@medusajs/utils"

export const EVENTS_MODULE = "eventsModuleService"

export default Module(EVENTS_MODULE, {
  service: EventsModuleService,
})
```

### Step 2: Define Event Models

```typescript
// src/modules/events/models/event.ts
import { model } from "@medusajs/utils"

export const Event = model.define("event", {
  id: model.id().primaryKey(),
  organization_id: model.text().notNull(),
  name: model.text().notNull(),
  slug: model.text().unique(),
  type: model.enum([
    "concert", "festival", "carnival", "fete", "beach_party", "boat_party"
  ]),

  // Dates
  start_date: model.dateTime().notNull(),
  end_date: model.dateTime().notNull(),
  sales_start_date: model.dateTime(),
  sales_end_date: model.dateTime(),

  // Venue
  venue_name: model.text().notNull(),
  venue_address: model.text(),
  venue_coordinates: model.json(), // { lat, lng }
  island: model.text().notNull(), // Trinidad, Barbados, etc.

  // Capacity
  base_capacity: model.number().default(0),
  current_capacity: model.number().default(0),

  // Weather Policy (Caribbean-specific)
  weather_policy: model.json().default({
    hurricane_refund: true,
    category_threshold: 3,
    cancellation_window: 48, // hours
  }),

  // Status
  status: model.enum(["draft", "published", "ongoing", "completed", "cancelled"]),
  featured: model.boolean().default(false),

  // Relationships
  ticket_tiers: model.hasMany(() => TicketTier, { mappedBy: "event" }),
  promo_codes: model.hasMany(() => PromoCode, { mappedBy: "event" }),

  // Metadata
  metadata: model.json(),
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})
```

### Step 3: Define Ticket Tier Model

```typescript
// src/modules/events/models/ticket-tier.ts
import { model } from "@medusajs/utils"

export const TicketTier = model.define("ticket_tier", {
  id: model.id().primaryKey(),
  event_id: model.text().notNull(),

  // Basic Info
  name: model.text().notNull(), // "Early Bird", "VIP", "General"
  description: model.text(),
  type: model.enum([
    "standard", "early_bird", "vip", "vvip", "group",
    "cooler_pass", "all_inclusive", "donation", "pay_what_you_want"
  ]),

  // Pricing
  price: model.bigNumber().notNull(),
  currency: model.text().default("USD"),

  // Early Bird Configuration
  early_bird_config: model.json().nullable(), // { end_date, discount_percentage }

  // Inventory
  total_quantity: model.number().notNull(),
  sold_quantity: model.number().default(0),
  reserved_quantity: model.number().default(0),

  // Sales Rules
  min_purchase: model.number().default(1),
  max_purchase: model.number().default(10),
  sales_start_date: model.dateTime(),
  sales_end_date: model.dateTime(),

  // Perks (Caribbean-specific)
  includes_drinks: model.boolean().default(false),
  includes_food: model.boolean().default(false),
  cooler_allowed: model.boolean().default(false),
  vip_parking: model.boolean().default(false),
  backstage_access: model.boolean().default(false),

  // Display
  display_order: model.number().default(0),
  color: model.text().default("#000000"),
  icon: model.text(),

  // Status
  is_active: model.boolean().default(true),
  is_hidden: model.boolean().default(false),

  // Relationships
  event: model.belongsTo(() => Event, { mappedBy: "ticket_tiers" }),
  tickets: model.hasMany(() => Ticket, { mappedBy: "ticket_tier" }),

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

// Add computed field for availability
TicketTier.prototype.getAvailableQuantity = function() {
  return this.total_quantity - this.sold_quantity - this.reserved_quantity
}
```

### Step 4: Create Ticket Service

```typescript
// src/modules/events/services/ticket-tier-service.ts
import { MedusaService } from "@medusajs/utils"
import { TicketTier } from "../models/ticket-tier"

export class TicketTierService extends MedusaService({
  TicketTier,
}) {
  async createTiersForEvent(
    eventId: string,
    tiers: CreateTicketTierInput[]
  ): Promise<TicketTier[]> {
    return await this.createTicketTiers_(
      tiers.map(tier => ({
        ...tier,
        event_id: eventId,
      }))
    )
  }

  async checkAvailability(
    tierId: string,
    quantity: number
  ): Promise<{ available: boolean; message?: string }> {
    const tier = await this.retrieveTicketTier(tierId)
    const available = tier.getAvailableQuantity()

    if (available < quantity) {
      return {
        available: false,
        message: `Only ${available} tickets remaining`
      }
    }

    // Check time-based availability
    const now = new Date()
    if (tier.sales_start_date && now < tier.sales_start_date) {
      return {
        available: false,
        message: "Sales have not started yet"
      }
    }

    if (tier.sales_end_date && now > tier.sales_end_date) {
      return {
        available: false,
        message: "Sales have ended"
      }
    }

    // Check early bird expiration
    if (tier.type === "early_bird" && tier.early_bird_config) {
      const { end_date } = tier.early_bird_config
      if (new Date(end_date) < now) {
        return {
          available: false,
          message: "Early bird pricing has expired"
        }
      }
    }

    return { available: true }
  }

  async reserveTickets(
    tierId: string,
    quantity: number,
    duration: number = 600000 // 10 minutes default
  ): Promise<string> {
    const tier = await this.retrieveTicketTier(tierId)

    // Create reservation
    tier.reserved_quantity += quantity
    await this.updateTicketTier(tierId, tier)

    // Set timeout to release reservation
    const reservationId = `res_${Date.now()}_${tierId}`

    setTimeout(async () => {
      await this.releaseReservation(tierId, quantity)
    }, duration)

    return reservationId
  }
}
```

---

## 2. Advanced Promo Code System

### Step 1: Define Promo Code Model

```typescript
// src/modules/events/models/promo-code.ts
import { model } from "@medusajs/utils"

export const PromoCode = model.define("promo_code", {
  id: model.id().primaryKey(),
  code: model.text().unique().notNull(),
  event_id: model.text(),
  organization_id: model.text(),

  // Type Configuration
  type: model.enum([
    "percentage", "fixed", "bogo", "early_access",
    "island_resident", "partner", "influencer"
  ]),

  // Discount Configuration
  discount_value: model.bigNumber(), // Percentage or fixed amount
  max_discount_amount: model.bigNumber(), // Cap for percentage discounts

  // Usage Limits
  usage_limit: model.number(), // Total uses allowed
  usage_count: model.number().default(0),
  usage_limit_per_customer: model.number().default(1),

  // Conditions
  minimum_purchase_amount: model.bigNumber(),
  applicable_ticket_tiers: model.json(), // Array of tier IDs

  // Island-Specific (Caribbean feature)
  island_restriction: model.text(), // "Trinidad", "Barbados", etc.
  resident_only: model.boolean().default(false),

  // Partner Configuration
  partner_id: model.text(),
  partner_type: model.enum(["hotel", "airline", "tourism_board", "restaurant"]),

  // Influencer Tracking
  influencer_id: model.text(),
  commission_rate: model.number(), // Percentage for influencer

  // Validity
  valid_from: model.dateTime().notNull(),
  valid_until: model.dateTime().notNull(),

  // Pre-sale Access
  pre_sale_access: model.boolean().default(false),
  pre_sale_hours: model.number().default(48), // Hours before public sale

  // Status
  is_active: model.boolean().default(true),

  // Relationships
  event: model.belongsTo(() => Event, { mappedBy: "promo_codes" }),

  // Metadata
  metadata: model.json(),
  created_at: model.dateTime().default(() => new Date()),
})
```

### Step 2: Create Promo Code Service

```typescript
// src/modules/events/services/promo-code-service.ts
import { MedusaService } from "@medusajs/utils"
import { PromoCode } from "../models/promo-code"

export class PromoCodeService extends MedusaService({
  PromoCode,
}) {
  async validatePromoCode(
    code: string,
    context: {
      event_id?: string,
      customer_email: string,
      customer_ip: string,
      ticket_tiers: string[],
      subtotal: number,
      currency: string
    }
  ): Promise<PromoCodeValidationResult> {
    const promo = await this.retrievePromoCode({ code: code.toUpperCase() })

    if (!promo || !promo.is_active) {
      throw new Error("Invalid promo code")
    }

    // Check event match
    if (promo.event_id && promo.event_id !== context.event_id) {
      throw new Error("Promo code not valid for this event")
    }

    // Check usage limits
    if (promo.usage_limit && promo.usage_count >= promo.usage_limit) {
      throw new Error("Promo code has reached usage limit")
    }

    // Check customer usage limit
    const customerUsage = await this.getCustomerUsageCount(
      promo.id,
      context.customer_email
    )
    if (customerUsage >= promo.usage_limit_per_customer) {
      throw new Error("You have already used this promo code")
    }

    // Check validity dates
    const now = new Date()
    if (now < promo.valid_from || now > promo.valid_until) {
      throw new Error("Promo code is not valid at this time")
    }

    // Check minimum purchase
    if (promo.minimum_purchase_amount &&
        context.subtotal < promo.minimum_purchase_amount) {
      throw new Error(`Minimum purchase of ${promo.minimum_purchase_amount} required`)
    }

    // Check island restriction (Caribbean-specific)
    if (promo.island_restriction) {
      const customerIsland = await this.detectCustomerIsland(context.customer_ip)
      if (customerIsland !== promo.island_restriction) {
        throw new Error(`This code is only valid for ${promo.island_restriction} residents`)
      }
    }

    // Check applicable tiers
    if (promo.applicable_ticket_tiers?.length > 0) {
      const hasApplicableTier = context.ticket_tiers.some(
        tier => promo.applicable_ticket_tiers.includes(tier)
      )
      if (!hasApplicableTier) {
        throw new Error("Promo code not valid for selected tickets")
      }
    }

    // Calculate discount
    const discount = this.calculateDiscount(promo, context.subtotal)

    return {
      valid: true,
      promo_code_id: promo.id,
      discount_amount: discount,
      pre_sale_access: promo.pre_sale_access,
      message: this.getSuccessMessage(promo)
    }
  }

  private calculateDiscount(promo: PromoCode, subtotal: number): number {
    let discount = 0

    if (promo.type === "percentage") {
      discount = (subtotal * promo.discount_value) / 100

      // Apply max discount cap
      if (promo.max_discount_amount && discount > promo.max_discount_amount) {
        discount = promo.max_discount_amount
      }
    } else if (promo.type === "fixed") {
      discount = Math.min(promo.discount_value, subtotal)
    }

    return discount
  }

  async trackInfluencerConversion(
    promoCodeId: string,
    orderId: string,
    orderAmount: number
  ): Promise<void> {
    const promo = await this.retrievePromoCode(promoCodeId)

    if (promo.influencer_id && promo.commission_rate) {
      const commission = (orderAmount * promo.commission_rate) / 100

      await this.influencerService.recordCommission({
        influencer_id: promo.influencer_id,
        promo_code_id: promoCodeId,
        order_id: orderId,
        commission_amount: commission,
        status: "pending"
      })
    }
  }
}
```

---

## 3. Embeddable Widget Implementation

### Step 1: Create Widget Generator Service

```typescript
// src/services/widget-generator-service.ts
import { TransactionBaseService } from "@medusajs/medusa"

export class WidgetGeneratorService extends TransactionBaseService {
  async generateEmbedCode(
    eventId: string,
    options: WidgetOptions
  ): Promise<string> {
    const config = {
      event_id: eventId,
      theme: options.theme || "default",
      currency: options.currency || "USD",
      lang: options.language || "en",
      partner_code: options.partnerCode,
      hide_header: options.hideHeader || false,
      primary_color: options.primaryColor || "#007bff",
      max_width: options.maxWidth || "100%",
      show_remaining: options.showRemaining !== false,
    }

    const configString = btoa(JSON.stringify(config))

    return `
<!-- Revvel Ticketing Widget -->
<script src="${process.env.WIDGET_CDN_URL}/revvel-widget.min.js"></script>
<div
  id="revvel-widget-${eventId}"
  class="revvel-ticket-widget"
  data-config="${configString}">
</div>
<script>
  RevvelWidget.init('revvel-widget-${eventId}');
</script>
<!-- End Revvel Widget -->
    `.trim()
  }
}
```

### Step 2: Widget Frontend Code

```typescript
// widget/src/revvel-widget.ts
class RevvelWidget {
  private config: WidgetConfig
  private container: HTMLElement
  private eventData: Event
  private socket: Socket

  static init(containerId: string) {
    const container = document.getElementById(containerId)
    if (!container) return

    const config = JSON.parse(atob(container.dataset.config))
    new RevvelWidget(container, config)
  }

  constructor(container: HTMLElement, config: WidgetConfig) {
    this.container = container
    this.config = config
    this.initialize()
  }

  private async initialize() {
    // Apply theme
    this.applyTheme()

    // Load event data
    await this.loadEventData()

    // Connect to real-time updates
    this.connectWebSocket()

    // Render widget
    this.render()

    // Setup event listeners
    this.setupEventListeners()
  }

  private async loadEventData() {
    const response = await fetch(
      `${API_URL}/api/events/${this.config.event_id}/widget-data`,
      {
        headers: {
          'X-Partner-Code': this.config.partner_code || '',
          'X-Currency': this.config.currency
        }
      }
    )

    this.eventData = await response.json()
  }

  private connectWebSocket() {
    this.socket = io(`${SOCKET_URL}/events`, {
      query: {
        event_id: this.config.event_id
      }
    })

    this.socket.on('capacity_update', (data) => {
      this.updateCapacity(data)
    })

    this.socket.on('price_update', (data) => {
      this.updatePrices(data)
    })
  }

  private render() {
    const html = `
      <div class="revvel-widget-container" style="max-width: ${this.config.max_width}">
        ${!this.config.hide_header ? this.renderHeader() : ''}

        <div class="revvel-ticket-tiers">
          ${this.eventData.ticket_tiers.map(tier => this.renderTicketTier(tier)).join('')}
        </div>

        <div class="revvel-widget-footer">
          <button class="revvel-checkout-btn" onclick="RevvelWidget.checkout()">
            Proceed to Checkout
          </button>

          <div class="revvel-secure-badge">
            <img src="${CDN_URL}/secure-badge.svg" alt="Secure" />
            Secured by Revvel & Stripe
          </div>
        </div>
      </div>
    `

    this.container.innerHTML = html
  }

  private renderTicketTier(tier: TicketTier): string {
    const available = tier.total_quantity - tier.sold_quantity
    const isEarlyBird = tier.type === 'early_bird' && this.isEarlyBirdActive(tier)

    return `
      <div class="revvel-tier ${tier.type}" data-tier-id="${tier.id}">
        <div class="tier-header">
          <h3>${tier.name}</h3>
          ${isEarlyBird ? '<span class="early-bird-badge">Early Bird!</span>' : ''}
        </div>

        <div class="tier-price">
          ${this.formatPrice(tier.price, this.config.currency)}
        </div>

        ${this.config.show_remaining ? `
          <div class="tier-availability">
            <span class="available-count">${available}</span> remaining
          </div>
        ` : ''}

        <div class="tier-perks">
          ${tier.includes_drinks ? '<span class="perk">🍹 Drinks Included</span>' : ''}
          ${tier.includes_food ? '<span class="perk">🍽️ Food Included</span>' : ''}
          ${tier.vip_parking ? '<span class="perk">🚗 VIP Parking</span>' : ''}
          ${tier.cooler_allowed ? '<span class="perk">🧊 Cooler Pass</span>' : ''}
        </div>

        <div class="tier-quantity">
          <button onclick="RevvelWidget.decrementQuantity('${tier.id}')">-</button>
          <input type="number" id="qty-${tier.id}" value="0" min="0" max="${tier.max_purchase}" />
          <button onclick="RevvelWidget.incrementQuantity('${tier.id}')">+</button>
        </div>
      </div>
    `
  }

  static checkout() {
    const selectedTiers = this.getSelectedTiers()
    if (selectedTiers.length === 0) {
      alert('Please select at least one ticket')
      return
    }

    // Create checkout session
    const checkoutUrl = new URL(`${APP_URL}/checkout`)
    checkoutUrl.searchParams.append('event_id', this.config.event_id)
    checkoutUrl.searchParams.append('tiers', JSON.stringify(selectedTiers))
    checkoutUrl.searchParams.append('currency', this.config.currency)
    checkoutUrl.searchParams.append('partner', this.config.partner_code || '')

    // Open in new tab or iframe
    if (this.config.inline_checkout) {
      this.openInlineCheckout(checkoutUrl.toString())
    } else {
      window.open(checkoutUrl.toString(), '_blank')
    }
  }
}

// Make globally available
window.RevvelWidget = RevvelWidget
```

### Step 3: Widget API Endpoint

```typescript
// src/api/events/[id]/widget-data/route.ts
import { MedusaRequest, MedusaResponse } from "@medusajs/medusa"

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const eventService = req.scope.resolve("eventService")
  const promoCodeService = req.scope.resolve("promoCodeService")

  const eventId = req.params.id
  const partnerCode = req.headers["x-partner-code"]
  const currency = req.headers["x-currency"] || "USD"

  // Get event with tiers
  const event = await eventService.retrieve(eventId, {
    relations: ["ticket_tiers"],
  })

  // Apply partner pricing if applicable
  let tiers = event.ticket_tiers
  if (partnerCode) {
    const partnerPromo = await promoCodeService.findOne({
      code: partnerCode,
      event_id: eventId,
    })

    if (partnerPromo) {
      tiers = tiers.map(tier => ({
        ...tier,
        price: this.applyPartnerDiscount(tier.price, partnerPromo),
        partner_discount: partnerPromo.discount_value,
      }))
    }
  }

  // Convert prices to requested currency
  if (currency !== "USD") {
    const exchangeRate = await this.currencyService.getRate("USD", currency)
    tiers = tiers.map(tier => ({
      ...tier,
      price: tier.price * exchangeRate,
      original_currency: "USD",
      display_currency: currency,
    }))
  }

  res.json({
    event: {
      id: event.id,
      name: event.name,
      date: event.start_date,
      venue: event.venue_name,
      island: event.island,
    },
    ticket_tiers: tiers,
    currency: currency,
    partner_benefits: partnerCode ? this.getPartnerBenefits(partnerCode) : null,
  })
}
```

---

## 4. Offline-First QR Scanning System

### Step 1: Create Scanning Module

```typescript
// src/modules/scanning/index.ts
import { Module } from "@medusajs/utils"

export const SCANNING_MODULE = "scanningModuleService"

export default Module(SCANNING_MODULE, {
  service: ScanningModuleService,
})
```

### Step 2: Ticket Model with QR Data

```typescript
// src/modules/scanning/models/ticket.ts
import { model } from "@medusajs/utils"
import crypto from "crypto"

export const Ticket = model.define("ticket", {
  id: model.id().primaryKey(),
  ticket_number: model.text().unique().notNull(),
  order_id: model.text().notNull(),
  event_id: model.text().notNull(),
  tier_id: model.text().notNull(),

  // QR Code Data
  qr_code: model.text().unique().notNull(),
  qr_signature: model.text().notNull(), // HMAC signature for security
  barcode: model.text().unique(),

  // Owner Info
  holder_name: model.text(),
  holder_email: model.text(),
  holder_phone: model.text(),

  // Status
  status: model.enum(["valid", "used", "cancelled", "transferred"]),

  // Check-in Data
  checked_in: model.boolean().default(false),
  checked_in_at: model.dateTime(),
  checked_in_by: model.text(), // Staff ID
  check_in_gate: model.text(),
  check_in_method: model.enum(["qr_scan", "manual", "nfc"]),

  // Offline Sync
  offline_scan_id: model.text(), // ID from offline device
  sync_status: model.enum(["synced", "pending", "conflict"]),

  // Transfer History
  transfer_count: model.number().default(0),
  transfer_history: model.json(), // Array of transfer records

  // Metadata
  created_at: model.dateTime().default(() => new Date()),
  updated_at: model.dateTime().default(() => new Date()),
})

// Generate secure QR code
Ticket.prototype.generateQRCode = function() {
  const payload = {
    t: this.ticket_number, // ticket number
    e: this.event_id,      // event
    d: Date.now(),          // timestamp
    s: this.status,         // status
  }

  // Create signature
  const signature = crypto
    .createHmac("sha256", process.env.QR_SECRET!)
    .update(JSON.stringify(payload))
    .digest("hex")
    .substring(0, 8) // Use first 8 chars for shorter QR

  // Combine payload and signature
  const qrData = `${btoa(JSON.stringify(payload))}.${signature}`

  this.qr_code = qrData
  this.qr_signature = signature

  return qrData
}
```

### Step 3: Offline Scanning Service

```typescript
// src/modules/scanning/services/offline-scanning-service.ts
import { MedusaService } from "@medusajs/utils"
import crypto from "crypto"

export class OfflineScanningService extends MedusaService({
  Ticket,
  ScanLog,
}) {
  /**
   * Generate offline scan package for an event
   * This is downloaded to scanner devices before the event
   */
  async generateOfflinePackage(eventId: string): Promise<OfflinePackage> {
    // Get all valid tickets for the event
    const tickets = await this.listTickets({
      event_id: eventId,
      status: "valid"
    })

    // Create compact ticket data for offline validation
    const ticketData = tickets.map(ticket => ({
      q: ticket.qr_code,           // QR code
      n: ticket.ticket_number,     // Number
      t: ticket.tier_id,           // Tier
      h: ticket.holder_name,       // Holder
      s: ticket.qr_signature,      // Signature for validation
    }))

    // Get event configuration
    const event = await this.eventService.retrieve(eventId)

    // Create package
    const packageData = {
      event_id: eventId,
      event_name: event.name,
      generated_at: new Date().toISOString(),
      valid_until: event.end_date,
      tickets: ticketData,
      gates: event.gates || ["main", "vip", "staff"],
      config: {
        allow_multiple_scans: false,
        require_photo_id: event.require_id_verification,
        scan_time_window: 30, // seconds to prevent double scans
      }
    }

    // Sign the package
    const packageSignature = this.signPackage(packageData)

    return {
      ...packageData,
      signature: packageSignature,
      version: "1.0.0",
    }
  }

  /**
   * Validate QR code offline (runs on scanner device)
   */
  validateOfflineQR(
    qrCode: string,
    offlinePackage: OfflinePackage,
    localScanLog: LocalScanLog[]
  ): ScanResult {
    // Verify package signature first
    if (!this.verifyPackageSignature(offlinePackage)) {
      return {
        valid: false,
        error: "Invalid offline package",
      }
    }

    // Check if package is still valid
    if (new Date() > new Date(offlinePackage.valid_until)) {
      return {
        valid: false,
        error: "Offline package expired",
      }
    }

    // Extract and verify QR data
    const [payloadB64, signature] = qrCode.split(".")
    const payload = JSON.parse(atob(payloadB64))

    // Verify QR signature
    const expectedSignature = crypto
      .createHmac("sha256", process.env.QR_SECRET!)
      .update(JSON.stringify({
        t: payload.t,
        e: payload.e,
        d: payload.d,
        s: payload.s,
      }))
      .digest("hex")
      .substring(0, 8)

    if (signature !== expectedSignature) {
      return {
        valid: false,
        error: "Invalid ticket signature",
      }
    }

    // Find ticket in offline package
    const ticket = offlinePackage.tickets.find(t => t.q === qrCode)

    if (!ticket) {
      return {
        valid: false,
        error: "Ticket not found",
      }
    }

    // Check if already scanned locally
    const previousScan = localScanLog.find(
      scan => scan.ticket_number === ticket.n && !scan.reversed
    )

    if (previousScan) {
      const timeSince = Date.now() - previousScan.scanned_at

      if (timeSince < offlinePackage.config.scan_time_window * 1000) {
        return {
          valid: false,
          error: "Ticket recently scanned",
          previous_scan: previousScan,
        }
      }

      if (!offlinePackage.config.allow_multiple_scans) {
        return {
          valid: false,
          error: "Ticket already used",
          previous_scan: previousScan,
        }
      }
    }

    // Valid scan
    return {
      valid: true,
      ticket: {
        number: ticket.n,
        tier: ticket.t,
        holder: ticket.h,
      },
      message: "Ticket valid - Entry allowed",
    }
  }

  /**
   * Sync offline scans when connection restored
   */
  async syncOfflineScans(
    scans: OfflineScan[]
  ): Promise<SyncResult> {
    const results = {
      synced: 0,
      conflicts: 0,
      errors: 0,
      details: [] as SyncDetail[],
    }

    for (const scan of scans) {
      try {
        // Check if ticket was already scanned online
        const ticket = await this.retrieveTicket({
          ticket_number: scan.ticket_number
        })

        if (ticket.checked_in) {
          // Check if this is the same scan or a conflict
          if (
            ticket.offline_scan_id === scan.offline_scan_id ||
            Math.abs(ticket.checked_in_at - scan.scanned_at) < 60000 // Within 1 minute
          ) {
            // Same scan, mark as synced
            results.synced++
            results.details.push({
              ticket: scan.ticket_number,
              status: "already_synced",
            })
            continue
          } else {
            // Conflict - different scan
            results.conflicts++
            results.details.push({
              ticket: scan.ticket_number,
              status: "conflict",
              online_scan: ticket.checked_in_at,
              offline_scan: scan.scanned_at,
            })

            // Log conflict for manual review
            await this.createScanConflict({
              ticket_id: ticket.id,
              offline_scan: scan,
              online_scan: {
                checked_in_at: ticket.checked_in_at,
                checked_in_by: ticket.checked_in_by,
                gate: ticket.check_in_gate,
              }
            })
            continue
          }
        }

        // Update ticket with offline scan
        await this.updateTicket(ticket.id, {
          checked_in: true,
          checked_in_at: scan.scanned_at,
          checked_in_by: scan.staff_id,
          check_in_gate: scan.gate,
          check_in_method: "qr_scan",
          offline_scan_id: scan.offline_scan_id,
          sync_status: "synced",
        })

        results.synced++
        results.details.push({
          ticket: scan.ticket_number,
          status: "synced",
        })

      } catch (error) {
        results.errors++
        results.details.push({
          ticket: scan.ticket_number,
          status: "error",
          error: error.message,
        })
      }
    }

    return results
  }
}
```

### Step 4: PWA Scanner Implementation

```typescript
// scanner-app/src/services/scanner-service.ts
import { openDB, IDBPDatabase } from "idb"

export class ScannerService {
  private db: IDBPDatabase
  private offlinePackage: OfflinePackage | null = null
  private syncQueue: OfflineScan[] = []

  async initialize() {
    // Setup IndexedDB
    this.db = await openDB("RevvelScanner", 2, {
      upgrade(db) {
        // Store offline packages
        if (!db.objectStoreNames.contains("packages")) {
          db.createObjectStore("packages", { keyPath: "event_id" })
        }

        // Store scan logs
        if (!db.objectStoreNames.contains("scans")) {
          const scanStore = db.createObjectStore("scans", {
            keyPath: "id",
            autoIncrement: true,
          })
          scanStore.createIndex("sync_status", "sync_status")
          scanStore.createIndex("event_id", "event_id")
        }
      },
    })

    // Register service worker for offline capability
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.register("/sw.js")
    }

    // Setup background sync
    this.setupBackgroundSync()

    // Load offline package for current event
    await this.loadOfflinePackage()
  }

  async downloadOfflinePackage(eventId: string): Promise<void> {
    try {
      const response = await fetch(`/api/scanning/offline-package/${eventId}`)
      const packageData = await response.json()

      // Store in IndexedDB
      await this.db.put("packages", packageData)

      this.offlinePackage = packageData

      // Update UI
      this.showNotification("Offline package downloaded successfully")

    } catch (error) {
      console.error("Failed to download offline package:", error)
      throw error
    }
  }

  async scanTicket(qrCode: string): Promise<ScanResult> {
    const scanId = `scan_${Date.now()}_${Math.random()}`

    // Try online validation first
    if (navigator.onLine) {
      try {
        const result = await this.scanOnline(qrCode)

        // Store successful scan locally as backup
        if (result.valid) {
          await this.storeScanLocally({
            id: scanId,
            ticket_number: result.ticket.number,
            scanned_at: Date.now(),
            sync_status: "synced",
            event_id: this.offlinePackage?.event_id,
          })
        }

        return result

      } catch (error) {
        console.log("Online scan failed, falling back to offline", error)
      }
    }

    // Offline validation
    if (!this.offlinePackage) {
      throw new Error("No offline package available")
    }

    // Get local scan history
    const localScans = await this.getLocalScans()

    // Validate against offline package
    const result = this.validateOfflineQR(qrCode, this.offlinePackage, localScans)

    if (result.valid) {
      // Store scan for later sync
      const scan: OfflineScan = {
        id: scanId,
        offline_scan_id: scanId,
        ticket_number: result.ticket.number,
        event_id: this.offlinePackage.event_id,
        scanned_at: Date.now(),
        staff_id: this.getCurrentStaffId(),
        gate: this.getCurrentGate(),
        sync_status: "pending",
      }

      await this.storeScanLocally(scan)

      // Add to sync queue
      this.syncQueue.push(scan)

      // Try to sync immediately if online
      if (navigator.onLine) {
        this.syncPendingScans()
      }
    }

    return result
  }

  private async syncPendingScans(): Promise<void> {
    const pendingScans = await this.db.getAllFromIndex(
      "scans",
      "sync_status",
      "pending"
    )

    if (pendingScans.length === 0) return

    try {
      const response = await fetch("/api/scanning/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scans: pendingScans }),
      })

      const syncResult = await response.json()

      // Update local records based on sync result
      for (const detail of syncResult.details) {
        const scan = pendingScans.find(
          s => s.ticket_number === detail.ticket
        )
        if (scan) {
          if (detail.status === "synced" || detail.status === "already_synced") {
            scan.sync_status = "synced"
          } else if (detail.status === "conflict") {
            scan.sync_status = "conflict"
          }

          await this.db.put("scans", scan)
        }
      }

      // Show sync summary
      this.showSyncSummary(syncResult)

    } catch (error) {
      console.error("Sync failed:", error)
      // Will retry on next connection
    }
  }

  private setupBackgroundSync() {
    // Listen for online/offline events
    window.addEventListener("online", () => {
      this.syncPendingScans()
    })

    // Periodic sync attempt
    setInterval(() => {
      if (navigator.onLine) {
        this.syncPendingScans()
      }
    }, 30000) // Every 30 seconds
  }
}
```

---

## 5. Capacity Management System

### Step 1: Dynamic Capacity Model

```typescript
// src/modules/capacity/models/capacity-config.ts
import { model } from "@medusajs/utils"

export const CapacityConfig = model.define("capacity_config", {
  id: model.id().primaryKey(),
  event_id: model.text().notNull(),

  // Base Capacity
  venue_capacity: model.number().notNull(),
  safety_buffer: model.number().default(0), // Reserve for emergencies

  // Zone-based Capacity
  zones: model.json().default([]), // Array of { name, capacity, type }
  /*
    zones: [
      { name: "vip", capacity: 100, type: "seated" },
      { name: "general", capacity: 500, type: "standing" },
      { name: "beach_area", capacity: 200, type: "outdoor" },
    ]
  */

  // Dynamic Adjustments
  weather_adjustment: model.json(), // { threshold, reduction_percentage }
  tide_adjustment: model.json(),    // For beach events

  // Real-time Tracking
  current_attendance: model.number().default(0),
  peak_attendance: model.number().default(0),

  // Entry Points
  gates: model.json().default([
    { id: "main", name: "Main Entrance", capacity_per_hour: 500 },
    { id: "vip", name: "VIP Entrance", capacity_per_hour: 100 },
  ]),

  // Alerts
  alert_thresholds: model.json().default({
    warning: 80,  // Percentage
    critical: 95, // Percentage
    evacuation: 110, // Over capacity
  }),

  // Metadata
  updated_at: model.dateTime().default(() => new Date()),
})
```

### Step 2: Capacity Management Service

```typescript
// src/modules/capacity/services/capacity-service.ts
import { MedusaService } from "@medusajs/utils"
import { EventEmitter } from "events"

export class CapacityService extends MedusaService({
  CapacityConfig,
  CapacityLog,
}) {
  private eventEmitter: EventEmitter
  private activeMonitors: Map<string, NodeJS.Timer> = new Map()

  async initializeCapacity(
    eventId: string,
    config: CreateCapacityConfigInput
  ): Promise<CapacityConfig> {
    const capacity = await this.createCapacityConfig({
      event_id: eventId,
      ...config,
    })

    // Start monitoring if event is today
    const event = await this.eventService.retrieve(eventId)
    if (this.isEventToday(event)) {
      this.startCapacityMonitoring(eventId)
    }

    return capacity
  }

  async updateCurrentAttendance(
    eventId: string,
    change: number,
    gate?: string
  ): Promise<CapacityStatus> {
    const config = await this.retrieveCapacityConfig({ event_id: eventId })

    // Update attendance
    config.current_attendance += change

    // Update peak if necessary
    if (config.current_attendance > config.peak_attendance) {
      config.peak_attendance = config.current_attendance
    }

    // Log the change
    await this.createCapacityLog({
      event_id: eventId,
      timestamp: new Date(),
      attendance: config.current_attendance,
      change: change,
      gate: gate,
      type: change > 0 ? "entry" : "exit",
    })

    // Check thresholds
    const percentage = (config.current_attendance / config.venue_capacity) * 100
    const status = this.determineStatus(percentage, config.alert_thresholds)

    // Send alerts if necessary
    if (status.alert_level !== "normal") {
      await this.sendCapacityAlert(eventId, status)
    }

    // Update config
    await this.updateCapacityConfig(config.id, config)

    // Emit real-time update
    this.eventEmitter.emit("capacity:update", {
      event_id: eventId,
      current: config.current_attendance,
      capacity: config.venue_capacity,
      percentage: percentage,
      status: status,
    })

    return status
  }

  async applyWeatherAdjustment(
    eventId: string,
    weatherData: WeatherData
  ): Promise<CapacityConfig> {
    const config = await this.retrieveCapacityConfig({ event_id: eventId })

    if (!config.weather_adjustment) {
      return config
    }

    let adjustedCapacity = config.venue_capacity

    // Hurricane/storm adjustment
    if (weatherData.wind_speed > 50) { // mph
      adjustedCapacity = Math.floor(config.venue_capacity * 0.5) // 50% reduction

      await this.createAlert({
        event_id: eventId,
        type: "weather_capacity_reduction",
        message: `Capacity reduced to ${adjustedCapacity} due to severe weather`,
        severity: "high",
      })
    }
    // Heavy rain adjustment
    else if (weatherData.precipitation > 2) { // inches per hour
      adjustedCapacity = Math.floor(config.venue_capacity * 0.8) // 20% reduction
    }

    // Update configuration
    config.venue_capacity = adjustedCapacity
    config.weather_applied = true
    config.weather_data = weatherData

    return await this.updateCapacityConfig(config.id, config)
  }

  async getGateFlowRate(
    eventId: string,
    gateId: string,
    timeWindow: number = 3600000 // 1 hour default
  ): Promise<GateFlowMetrics> {
    const logs = await this.listCapacityLogs({
      event_id: eventId,
      gate: gateId,
      timestamp: {
        $gte: new Date(Date.now() - timeWindow),
      },
    })

    const entries = logs.filter(log => log.type === "entry").length
    const exits = logs.filter(log => log.type === "exit").length

    const config = await this.retrieveCapacityConfig({ event_id: eventId })
    const gate = config.gates.find(g => g.id === gateId)

    return {
      gate_id: gateId,
      entries_per_hour: entries * (3600000 / timeWindow),
      exits_per_hour: exits * (3600000 / timeWindow),
      net_flow: entries - exits,
      capacity_per_hour: gate?.capacity_per_hour || 0,
      utilization: gate ? (entries / gate.capacity_per_hour) * 100 : 0,
    }
  }

  private startCapacityMonitoring(eventId: string) {
    // Monitor every 5 minutes
    const monitor = setInterval(async () => {
      const config = await this.retrieveCapacityConfig({ event_id: eventId })

      // Check if we should stop monitoring
      const event = await this.eventService.retrieve(eventId)
      if (new Date() > event.end_date) {
        this.stopCapacityMonitoring(eventId)
        return
      }

      // Analyze trends
      const trend = await this.analyzeCapacityTrend(eventId)

      // Predict issues
      if (trend.projected_full_time) {
        const minutesUntilFull = Math.floor(
          (trend.projected_full_time - Date.now()) / 60000
        )

        if (minutesUntilFull < 30) {
          await this.sendCapacityAlert(eventId, {
            alert_level: "warning",
            message: `Venue expected to reach capacity in ${minutesUntilFull} minutes`,
            projected_full_time: trend.projected_full_time,
          })
        }
      }

      // Check gate bottlenecks
      for (const gate of config.gates) {
        const flow = await this.getGateFlowRate(eventId, gate.id, 900000) // Last 15 min

        if (flow.utilization > 90) {
          await this.sendGateAlert(eventId, gate.id, flow)
        }
      }

    }, 300000) // 5 minutes

    this.activeMonitors.set(eventId, monitor)
  }

  private stopCapacityMonitoring(eventId: string) {
    const monitor = this.activeMonitors.get(eventId)
    if (monitor) {
      clearInterval(monitor)
      this.activeMonitors.delete(eventId)
    }
  }
}
```

---

## 6. Product Add-Ons Implementation

### Step 1: Product Add-On Model

```typescript
// src/modules/events/models/product-addon.ts
import { model } from "@medusajs/utils"

export const ProductAddon = model.define("product_addon", {
  id: model.id().primaryKey(),
  event_id: model.text().notNull(),

  // Product Info
  name: model.text().notNull(),
  description: model.text(),
  category: model.enum([
    "costume",          // Carnival costumes
    "drinks",           // Drink packages
    "food",             // Meal vouchers
    "transportation",   // Shuttle service
    "parking",          // Parking passes
    "merchandise",      // Event merchandise
    "accommodation",    // Hotel packages
    "experience",       // VIP experiences
  ]),

  // Caribbean-Specific Products
  product_type: model.enum([
    "carnival_costume",
    "cooler_rental",
    "drink_band",
    "food_voucher",
    "shuttle_pass",
    "boat_transfer",
    "vip_table",
    "bottle_service",
  ]),

  // Pricing
  price: model.bigNumber().notNull(),
  currency: model.text().default("USD"),

  // Inventory
  unlimited: model.boolean().default(false),
  total_quantity: model.number(),
  available_quantity: model.number(),

  // Rules
  max_per_order: model.number().default(10),
  requires_ticket: model.boolean().default(true), // Must have ticket to purchase
  applicable_tiers: model.json(), // Which ticket tiers can add this

  // Timing
  available_from: model.dateTime(),
  available_until: model.dateTime(),

  // Fulfillment
  fulfillment_type: model.enum([
    "digital",      // Email/app delivery
    "will_call",    // Pick up at venue
    "shipping",     // Physical shipping
    "on_site",      // Get at event
  ]),

  // Media
  image_url: model.text(),

  // Status
  is_active: model.boolean().default(true),

  // Metadata
  metadata: model.json(),
  created_at: model.dateTime().default(() => new Date()),
})
```

### Step 2: Add-On Service Implementation

```typescript
// src/modules/events/services/product-addon-service.ts
import { MedusaService } from "@medusajs/utils"

export class ProductAddonService extends MedusaService({
  ProductAddon,
  AddonPurchase,
}) {
  async createCarnivalPackage(
    eventId: string,
    packageData: CarnivalPackageInput
  ): Promise<ProductAddon[]> {
    const addons: ProductAddon[] = []

    // Create costume addon
    if (packageData.include_costume) {
      const costume = await this.createProductAddon({
        event_id: eventId,
        name: `${packageData.band_name} Costume`,
        category: "costume",
        product_type: "carnival_costume",
        price: packageData.costume_price,
        description: `Includes: ${packageData.costume_sections.join(", ")}`,
        fulfillment_type: "will_call",
        metadata: {
          band: packageData.band_name,
          sections: packageData.costume_sections,
          size_chart_url: packageData.size_chart,
        },
      })
      addons.push(costume)
    }

    // Create drinks package
    if (packageData.include_drinks) {
      const drinks = await this.createProductAddon({
        event_id: eventId,
        name: "All-Inclusive Drinks Band",
        category: "drinks",
        product_type: "drink_band",
        price: packageData.drinks_price,
        description: "Unlimited premium drinks all day",
        fulfillment_type: "on_site",
        unlimited: true,
      })
      addons.push(drinks)
    }

    // Create transportation
    if (packageData.include_transport) {
      const transport = await this.createProductAddon({
        event_id: eventId,
        name: "Round-Trip Shuttle Service",
        category: "transportation",
        product_type: "shuttle_pass",
        price: packageData.transport_price,
        description: `Pickup points: ${packageData.pickup_locations.join(", ")}`,
        fulfillment_type: "digital",
        metadata: {
          pickup_locations: packageData.pickup_locations,
          schedule: packageData.shuttle_schedule,
        },
      })
      addons.push(transport)
    }

    return addons
  }

  async validateAddonPurchase(
    addonId: string,
    context: {
      ticket_tier_id: string,
      quantity: number,
      customer_id: string,
    }
  ): Promise<ValidationResult> {
    const addon = await this.retrieveProductAddon(addonId)

    // Check if addon requires ticket
    if (addon.requires_ticket && !context.ticket_tier_id) {
      return {
        valid: false,
        error: "This add-on requires a ticket purchase",
      }
    }

    // Check tier compatibility
    if (addon.applicable_tiers?.length > 0) {
      if (!addon.applicable_tiers.includes(context.ticket_tier_id)) {
        return {
          valid: false,
          error: "This add-on is not available for your ticket type",
        }
      }
    }

    // Check availability
    if (!addon.unlimited) {
      if (addon.available_quantity < context.quantity) {
        return {
          valid: false,
          error: `Only ${addon.available_quantity} available`,
        }
      }
    }

    // Check purchase limits
    const existingPurchases = await this.getCustomerAddonPurchases(
      context.customer_id,
      addonId
    )

    const totalQuantity = existingPurchases + context.quantity
    if (totalQuantity > addon.max_per_order) {
      return {
        valid: false,
        error: `Maximum ${addon.max_per_order} per customer`,
      }
    }

    // Check timing
    const now = new Date()
    if (addon.available_from && now < addon.available_from) {
      return {
        valid: false,
        error: "This add-on is not yet available",
      }
    }

    if (addon.available_until && now > addon.available_until) {
      return {
        valid: false,
        error: "This add-on is no longer available",
      }
    }

    return { valid: true }
  }

  async processCostumeOrder(
    purchaseId: string,
    costumeDetails: CostumeDetails
  ): Promise<void> {
    // Store costume details for fulfillment
    await this.createFulfillmentRecord({
      purchase_id: purchaseId,
      type: "costume",
      details: {
        size: costumeDetails.size,
        measurements: costumeDetails.measurements,
        pickup_location: costumeDetails.pickup_location,
        pickup_date: costumeDetails.pickup_date,
      },
      status: "pending",
    })

    // Send to band organizer
    await this.notificationService.send({
      type: "costume_order",
      recipient: this.getBandOrganizerEmail(purchaseId),
      data: costumeDetails,
    })
  }
}
```

---

## 7. WhatsApp Business Integration

### Step 1: Messaging Service

```typescript
// src/modules/messaging/services/whatsapp-service.ts
import { Client, LocalAuth, MessageMedia } from "whatsapp-web.js"
import QRCode from "qrcode"

export class WhatsAppService {
  private client: Client
  private ready: boolean = false

  async initialize() {
    this.client = new Client({
      authStrategy: new LocalAuth({
        dataPath: "./whatsapp-sessions",
      }),
      puppeteer: {
        headless: true,
        args: ["--no-sandbox"],
      },
    })

    this.client.on("qr", async (qr) => {
      // Generate QR for WhatsApp Web authentication
      const qrImage = await QRCode.toDataURL(qr)
      console.log("WhatsApp QR Code:", qrImage)
      // Store or display for admin to scan
    })

    this.client.on("ready", () => {
      console.log("WhatsApp client ready")
      this.ready = true
    })

    await this.client.initialize()
  }

  async sendEventUpdate(
    eventId: string,
    message: string,
    options?: {
      image?: string,
      buttons?: Array<{ id: string; text: string }>,
    }
  ): Promise<void> {
    const attendees = await this.getEventAttendees(eventId)

    for (const attendee of attendees) {
      if (!attendee.whatsapp_number) continue

      try {
        const chatId = this.formatPhoneNumber(attendee.whatsapp_number)

        // Send message with optional media
        if (options?.image) {
          const media = await MessageMedia.fromUrl(options.image)
          await this.client.sendMessage(chatId, media, {
            caption: message,
          })
        } else {
          await this.client.sendMessage(chatId, message)
        }

        // Log delivery
        await this.logMessageDelivery({
          event_id: eventId,
          recipient: attendee.id,
          message_type: "event_update",
          status: "sent",
        })

        // Rate limiting
        await this.delay(1000) // 1 second between messages

      } catch (error) {
        console.error(`Failed to send to ${attendee.whatsapp_number}:`, error)
      }
    }
  }

  async sendTicketConfirmation(
    order: Order,
    tickets: Ticket[]
  ): Promise<void> {
    const phoneNumber = this.formatPhoneNumber(order.customer_phone)

    // Generate ticket PDFs
    const ticketPdfs = await Promise.all(
      tickets.map(ticket => this.generateTicketPDF(ticket))
    )

    // Create message
    const message = `
🎉 *Ticket Confirmation*

Order #: ${order.order_number}
Event: ${order.event.name}
Date: ${this.formatDate(order.event.start_date)}
Venue: ${order.event.venue_name}

Tickets: ${tickets.length}
Total: ${this.formatCurrency(order.total, order.currency)}

Your tickets are attached. Show the QR code at the entrance.

_Powered by Revvel_
    `.trim()

    // Send message
    await this.client.sendMessage(phoneNumber, message)

    // Send ticket PDFs
    for (const [index, pdf] of ticketPdfs.entries()) {
      const media = new MessageMedia(
        "application/pdf",
        pdf.toString("base64"),
        `ticket_${index + 1}.pdf`
      )
      await this.client.sendMessage(phoneNumber, media)
      await this.delay(500)
    }
  }

  async sendWeatherAlert(
    eventId: string,
    weatherUpdate: WeatherUpdate
  ): Promise<void> {
    const attendees = await this.getEventAttendees(eventId)
    const event = await this.eventService.retrieve(eventId)

    let message = `
⚠️ *Weather Update*

Event: ${event.name}
Date: ${this.formatDate(event.start_date)}
    `.trim()

    if (weatherUpdate.type === "hurricane") {
      message += `\n\n🌀 *Hurricane Warning*\n`
      message += `Category ${weatherUpdate.category} hurricane approaching.\n`
      message += `Event status: ${weatherUpdate.event_status}\n`

      if (weatherUpdate.event_status === "cancelled") {
        message += `\n✅ Full refunds will be processed within 48 hours.`
      } else if (weatherUpdate.event_status === "postponed") {
        message += `\nNew date: ${this.formatDate(weatherUpdate.new_date)}`
        message += `\nYour tickets remain valid.`
      }
    } else if (weatherUpdate.type === "rain") {
      message += `\n\n🌧️ *Rain Expected*\n`
      message += `Please bring rain gear. Event will proceed as planned.`
    }

    message += `\n\nFor updates: revvel.com/events/${event.slug}`

    // Send bulk messages
    await this.sendBulkMessages(
      attendees.map(a => a.whatsapp_number),
      message,
      {
        priority: "high",
        tag: `weather_${eventId}_${Date.now()}`,
      }
    )
  }

  private formatPhoneNumber(phone: string): string {
    // Format for WhatsApp (country code + number + @c.us)
    let formatted = phone.replace(/[^0-9]/g, "")

    // Add country code if missing (default to Trinidad +1868)
    if (!formatted.startsWith("1")) {
      formatted = "1868" + formatted
    }

    return formatted + "@c.us"
  }
}
```

---

## 8. Real-time Analytics Dashboard

### Step 1: Analytics Service

```typescript
// src/modules/analytics/services/analytics-service.ts
import { MedusaService } from "@medusajs/utils"
import { Redis } from "ioredis"

export class AnalyticsService extends MedusaService({
  EventAnalytics,
  SalesMetric,
}) {
  private redis: Redis
  private metricsCache: Map<string, any> = new Map()

  async trackSale(
    eventId: string,
    orderData: {
      amount: number,
      tickets: number,
      channel: string,
      customer_location: string,
      promo_code?: string,
    }
  ): Promise<void> {
    // Update real-time metrics in Redis
    const key = `analytics:${eventId}:${this.getHourKey()}`

    await this.redis.hincrby(key, "sales_count", 1)
    await this.redis.hincrbyfloat(key, "revenue", orderData.amount)
    await this.redis.hincrby(key, "tickets_sold", orderData.tickets)
    await this.redis.hincrby(key, `channel:${orderData.channel}`, 1)
    await this.redis.hincrby(key, `location:${orderData.customer_location}`, 1)

    if (orderData.promo_code) {
      await this.redis.hincrby(key, `promo:${orderData.promo_code}`, 1)
    }

    // Set expiry (keep for 30 days)
    await this.redis.expire(key, 2592000)

    // Update database aggregates
    await this.updateEventAnalytics(eventId, orderData)

    // Emit real-time event
    this.emitAnalyticsUpdate(eventId, "sale", orderData)
  }

  async getRealtimeMetrics(eventId: string): Promise<RealtimeMetrics> {
    const now = new Date()
    const metrics: RealtimeMetrics = {
      timestamp: now.toISOString(),

      // Last hour metrics
      last_hour: await this.getHourlyMetrics(eventId, now),

      // Today's metrics
      today: await this.getDailyMetrics(eventId, now),

      // Sales velocity
      sales_velocity: await this.calculateSalesVelocity(eventId),

      // Geographic distribution
      geographic: await this.getGeographicDistribution(eventId),

      // Channel performance
      channels: await this.getChannelMetrics(eventId),

      // Trending data
      trending: await this.getTrendingMetrics(eventId),

      // Predictions
      predictions: await this.getPredictions(eventId),
    }

    return metrics
  }

  async calculateSalesVelocity(
    eventId: string
  ): Promise<SalesVelocity> {
    const windows = [5, 15, 60] // minutes
    const velocities = {}

    for (const window of windows) {
      const sales = await this.getSalesInWindow(eventId, window)
      velocities[`${window}min`] = {
        tickets_per_minute: sales.tickets / window,
        revenue_per_minute: sales.revenue / window,
        trend: this.calculateTrend(sales.history),
      }
    }

    return {
      current: velocities["5min"],
      windows: velocities,
      acceleration: this.calculateAcceleration(velocities),
    }
  }

  async getGeographicDistribution(
    eventId: string
  ): Promise<GeographicData> {
    const key = `analytics:${eventId}:geo`
    const data = await this.redis.hgetall(key)

    const distribution = {
      islands: {},
      countries: {},
      cities: {},
    }

    for (const [location, count] of Object.entries(data)) {
      const [type, ...parts] = location.split(":")
      const place = parts.join(":")

      if (type === "island") {
        distribution.islands[place] = parseInt(count)
      } else if (type === "country") {
        distribution.countries[place] = parseInt(count)
      } else if (type === "city") {
        distribution.cities[place] = parseInt(count)
      }
    }

    // Calculate Caribbean vs International
    const caribbeanIslands = [
      "Trinidad", "Barbados", "Jamaica", "St. Lucia", "Grenada"
    ]

    const caribbeanSales = Object.entries(distribution.islands)
      .filter(([island]) => caribbeanIslands.includes(island))
      .reduce((sum, [, count]) => sum + count, 0)

    const totalSales = Object.values(distribution.islands)
      .reduce((sum, count) => sum + count, 0)

    return {
      distribution,
      caribbean_percentage: (caribbeanSales / totalSales) * 100,
      international_percentage: ((totalSales - caribbeanSales) / totalSales) * 100,
      top_locations: this.getTopLocations(distribution),
    }
  }

  async getPredictions(eventId: string): Promise<Predictions> {
    const event = await this.eventService.retrieve(eventId)
    const analytics = await this.retrieveEventAnalytics({ event_id: eventId })

    // Calculate days until event
    const daysUntil = Math.ceil(
      (event.start_date - new Date()) / (1000 * 60 * 60 * 24)
    )

    // Get historical patterns
    const similarEvents = await this.findSimilarEvents(event)
    const patterns = this.analyzeHistoricalPatterns(similarEvents)

    // Sales curve analysis
    const salesCurve = this.analyzeSalesCurve(analytics, daysUntil)

    // Weather impact
    const weatherImpact = await this.predictWeatherImpact(event)

    return {
      projected_attendance: Math.round(
        analytics.tickets_sold + (salesCurve.projected_additional * weatherImpact.factor)
      ),

      sellout_probability: this.calculateSelloutProbability(
        analytics,
        event,
        patterns
      ),

      projected_revenue: analytics.total_revenue + salesCurve.projected_revenue,

      optimal_price_adjustment: this.calculateOptimalPricing(
        analytics,
        event,
        patterns
      ),

      risk_factors: [
        weatherImpact,
        { type: "competition", impact: patterns.competition_impact },
        { type: "seasonality", impact: patterns.seasonal_factor },
      ],

      recommendations: this.generateRecommendations(
        analytics,
        event,
        predictions
      ),
    }
  }

  private async predictWeatherImpact(event: Event): Promise<WeatherImpact> {
    // Get weather forecast
    const forecast = await this.weatherService.getForecast(
      event.venue_coordinates,
      event.start_date
    )

    let factor = 1.0
    let risk = "low"

    // Hurricane season (June - November)
    const eventMonth = event.start_date.getMonth()
    if (eventMonth >= 5 && eventMonth <= 10) {
      factor *= 0.9 // 10% reduction during hurricane season
      risk = "medium"
    }

    // Check specific weather conditions
    if (forecast) {
      if (forecast.precipitation_chance > 70) {
        factor *= 0.8 // 20% reduction for high rain chance
        risk = "high"
      }

      if (forecast.wind_speed > 30) {
        factor *= 0.7 // 30% reduction for high winds
        risk = "high"
      }
    }

    return {
      factor,
      risk,
      forecast,
      message: this.getWeatherMessage(risk, forecast),
    }
  }
}
```

### Step 2: Analytics Dashboard API

```typescript
// src/api/analytics/[eventId]/realtime/route.ts
import { MedusaRequest, MedusaResponse } from "@medusajs/medusa"

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const analyticsService = req.scope.resolve("analyticsService")
  const eventId = req.params.eventId

  // Check permissions
  const canViewAnalytics = await req.scope
    .resolve("authService")
    .canViewEventAnalytics(req.user, eventId)

  if (!canViewAnalytics) {
    return res.status(403).json({ error: "Unauthorized" })
  }

  // Get real-time metrics
  const metrics = await analyticsService.getRealtimeMetrics(eventId)

  // Add comparison data
  const comparison = await analyticsService.getComparison(eventId, {
    compare_to: req.query.compare_to || "last_week",
  })

  res.json({
    metrics,
    comparison,
    generated_at: new Date().toISOString(),
  })
}

// WebSocket endpoint for real-time updates
export async function SOCKET(
  socket: Socket,
  req: MedusaRequest
): Promise<void> {
  const eventId = req.params.eventId
  const analyticsService = req.scope.resolve("analyticsService")

  // Join event analytics room
  socket.join(`analytics:${eventId}`)

  // Send initial data
  const metrics = await analyticsService.getRealtimeMetrics(eventId)
  socket.emit("metrics:initial", metrics)

  // Setup real-time updates
  const interval = setInterval(async () => {
    const updates = await analyticsService.getMetricUpdates(eventId)
    socket.emit("metrics:update", updates)
  }, 5000) // Every 5 seconds

  socket.on("disconnect", () => {
    clearInterval(interval)
  })
}
```

---

## Deployment & DevOps

### Docker Compose Setup

```yaml
# docker-compose.yml
version: '3.8'

services:
  postgres:
    image: postgres:14-alpine
    environment:
      POSTGRES_DB: revvel
      POSTGRES_USER: revvel
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"

  medusa:
    build:
      context: .
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgres://revvel:${DB_PASSWORD}@postgres:5432/revvel
      REDIS_URL: redis://redis:6379
      JWT_SECRET: ${JWT_SECRET}
      COOKIE_SECRET: ${COOKIE_SECRET}
      STRIPE_API_KEY: ${STRIPE_API_KEY}
      QR_SECRET: ${QR_SECRET}
    ports:
      - "9000:9000"
    depends_on:
      - postgres
      - redis
    volumes:
      - ./src:/app/src
      - ./migrations:/app/migrations

  scanner:
    build:
      context: ./scanner-app
      dockerfile: Dockerfile
    environment:
      API_URL: http://medusa:9000
    ports:
      - "3001:3000"
    depends_on:
      - medusa

volumes:
  postgres_data:
  redis_data:
```

### Production Configuration

```typescript
// medusa-config.js
const dotenv = require("dotenv")

dotenv.config()

const plugins = [
  `medusa-fulfillment-manual`,
  `medusa-payment-stripe`,
  {
    resolve: `medusa-payment-stripe`,
    options: {
      api_key: process.env.STRIPE_API_KEY,
      webhook_secret: process.env.STRIPE_WEBHOOK_SECRET,
      automatic_payment_methods: true,
      payment_description: "Revvel Event Tickets",
    },
  },
  {
    resolve: `medusa-file-s3`,
    options: {
      s3_url: process.env.S3_URL,
      bucket: process.env.S3_BUCKET,
      region: process.env.S3_REGION,
      access_key_id: process.env.S3_ACCESS_KEY_ID,
      secret_access_key: process.env.S3_SECRET_ACCESS_KEY,
    },
  },
]

const modules = {
  events: {
    resolve: "./modules/events",
  },
  scanning: {
    resolve: "./modules/scanning",
  },
  capacity: {
    resolve: "./modules/capacity",
  },
  messaging: {
    resolve: "./modules/messaging",
  },
  analytics: {
    resolve: "./modules/analytics",
  },
}

module.exports = {
  projectConfig: {
    redis_url: process.env.REDIS_URL,
    database_url: process.env.DATABASE_URL,
    database_type: "postgres",
    store_cors: process.env.STORE_CORS || "http://localhost:3000",
    admin_cors: process.env.ADMIN_CORS || "http://localhost:7001",
    database_extra:
      process.env.NODE_ENV === "production"
        ? {
            ssl: {
              rejectUnauthorized: false,
            },
          }
        : {},
  },
  plugins,
  modules,
}
```

This implementation guide provides a complete technical blueprint for building Revvel's features within the Medusa.js framework. Each section includes detailed models, services, and implementation code that another developer can follow to build the platform.
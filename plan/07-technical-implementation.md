# Technical Implementation Strategy

## Development Environment Setup

### Prerequisites
```bash
# Required versions
Node.js: 18.x or higher
PostgreSQL: 14.x or higher
Redis: 6.x or higher
npm/yarn: Latest stable
Git: 2.x or higher
```

### Local Development Setup
```bash
# Clone repository
git clone https://github.com/revvel/revvel-platform.git
cd revvel-platform

# Install dependencies
npm install

# Environment configuration
cp .env.example .env.local

# Database setup
npm run db:create
npm run db:migrate
npm run db:seed

# Start development servers
npm run dev
```

---

## Backend Architecture (Medusa.js)

### Core Medusa Configuration

```typescript
// medusa-config.js
module.exports = {
  projectConfig: {
    redis_url: process.env.REDIS_URL,
    database_url: process.env.DATABASE_URL,
    database_type: "postgres",
    store_cors: process.env.STORE_CORS,
    admin_cors: process.env.ADMIN_CORS,
  },
  plugins: [
    // Core plugins
    `medusa-fulfillment-manual`,
    `medusa-payment-stripe`,

    // Custom plugins
    `medusa-plugin-events`,
    `medusa-plugin-ticketing`,
    `medusa-plugin-scanning`,
    `medusa-plugin-payouts`,
    `medusa-plugin-caribbean-tax`,
  ],
  modules: {
    eventManagement: {
      resolve: "./modules/event-management",
      options: {
        enableMultiCurrency: true,
        enableWeatherIntegration: true,
      }
    },
    vendorPayouts: {
      resolve: "./modules/vendor-payouts",
      options: {
        stripeConnect: true,
        automaticPayouts: true,
      }
    }
  }
};
```

### Custom Modules Structure

```
src/
├── modules/
│   ├── event-management/
│   │   ├── models/
│   │   │   ├── event.ts
│   │   │   ├── ticket-type.ts
│   │   │   └── venue.ts
│   │   ├── services/
│   │   │   ├── event.service.ts
│   │   │   ├── ticket.service.ts
│   │   │   └── analytics.service.ts
│   │   ├── repositories/
│   │   ├── migrations/
│   │   └── index.ts
│   │
│   ├── ticketing/
│   │   ├── models/
│   │   ├── services/
│   │   ├── utils/
│   │   │   ├── qr-generator.ts
│   │   │   └── pdf-generator.ts
│   │   └── index.ts
│   │
│   ├── scanning/
│   │   ├── services/
│   │   ├── validators/
│   │   └── offline-sync/
│   │
│   └── payouts/
│       ├── models/
│       ├── services/
│       ├── calculators/
│       └── schedulers/
```

### Event Service Implementation

```typescript
// modules/event-management/services/event.service.ts
import { TransactionBaseService } from "@medusajs/medusa";
import { Event } from "../models/event";

export class EventService extends TransactionBaseService {
  protected manager_: EntityManager;
  protected eventRepository_: typeof EventRepository;

  async create(eventData: CreateEventDTO): Promise<Event> {
    return await this.atomicPhase_(async (manager) => {
      const eventRepo = manager.withRepository(this.eventRepository_);

      // Validate vendor
      await this.validateVendor(eventData.vendorId);

      // Generate unique slug
      eventData.slug = await this.generateUniqueSlug(eventData.name);

      // Create event
      const event = eventRepo.create(eventData);
      const result = await eventRepo.save(event);

      // Initialize ticket types
      await this.ticketTypeService_.createDefaults(result.id);

      // Trigger event created webhook
      await this.eventBus_.emit("event.created", {
        id: result.id,
        vendor_id: result.vendor_id
      });

      return result;
    });
  }

  async updateCapacity(eventId: string, capacity: number): Promise<Event> {
    return await this.atomicPhase_(async (manager) => {
      const event = await this.retrieve(eventId);

      if (event.tickets_sold > capacity) {
        throw new Error("Cannot reduce capacity below tickets sold");
      }

      event.capacity = capacity;
      return await manager.save(event);
    });
  }
}
```

---

## Stripe Connect Integration

### Vendor Onboarding Flow

```typescript
// services/stripe-connect.service.ts
import Stripe from 'stripe';

export class StripeConnectService {
  private stripe: Stripe;

  async createConnectedAccount(vendor: Vendor): Promise<string> {
    const account = await this.stripe.accounts.create({
      type: 'express',
      country: vendor.country_code,
      email: vendor.email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      business_type: vendor.business_type,
      business_profile: {
        mcc: '7922', // Theatrical producers
        name: vendor.business_name,
        url: vendor.website,
      },
      settings: {
        payouts: {
          schedule: {
            interval: 'manual', // Control payout timing
          },
        },
      },
    });

    // Store account ID
    await this.vendorService.update(vendor.id, {
      stripe_account_id: account.id,
      stripe_onboarding_complete: false,
    });

    return account.id;
  }

  async createOnboardingLink(accountId: string): Promise<string> {
    const accountLink = await this.stripe.accountLinks.create({
      account: accountId,
      refresh_url: `${process.env.APP_URL}/vendor/onboarding/refresh`,
      return_url: `${process.env.APP_URL}/vendor/onboarding/complete`,
      type: 'account_onboarding',
    });

    return accountLink.url;
  }
}
```

### Payment Processing

```typescript
// services/payment.service.ts
export class PaymentService {
  async processTicketPurchase(order: Order): Promise<PaymentIntent> {
    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: order.total * 100, // Convert to cents
      currency: order.currency.toLowerCase(),
      application_fee_amount: Math.round(order.total * 0.05 * 100), // 5% platform fee
      transfer_data: {
        destination: order.event.vendor.stripe_account_id,
      },
      metadata: {
        order_id: order.id,
        event_id: order.event_id,
        customer_email: order.customer_email,
      },
      description: `Tickets for ${order.event.name}`,
    });

    return paymentIntent;
  }
}
```

---

## QR Code & Ticket Generation

### QR Code Generator

```typescript
// utils/qr-generator.ts
import QRCode from 'qrcode';
import crypto from 'crypto';

export class QRGenerator {
  static async generateTicketQR(ticket: Ticket): Promise<string> {
    // Create secure ticket payload
    const payload = {
      id: ticket.id,
      event: ticket.event_id,
      type: ticket.type_id,
      valid: ticket.status === 'valid',
      timestamp: Date.now(),
    };

    // Sign payload for security
    const signature = crypto
      .createHmac('sha256', process.env.QR_SECRET)
      .update(JSON.stringify(payload))
      .digest('hex');

    const qrData = {
      ...payload,
      signature,
    };

    // Generate QR code as data URL
    const qrCode = await QRCode.toDataURL(
      JSON.stringify(qrData),
      {
        errorCorrectionLevel: 'H',
        type: 'image/png',
        width: 300,
        margin: 2,
      }
    );

    return qrCode;
  }

  static validateQRSignature(qrData: any): boolean {
    const { signature, ...payload } = qrData;

    const expectedSignature = crypto
      .createHmac('sha256', process.env.QR_SECRET)
      .update(JSON.stringify(payload))
      .digest('hex');

    return signature === expectedSignature;
  }
}
```

### PDF Ticket Generation

```typescript
// utils/pdf-generator.ts
import PDFDocument from 'pdfkit';

export class PDFGenerator {
  static async generateTicket(ticket: Ticket, qrCode: string): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));

    // Header
    doc.fontSize(20)
       .text('Revvel Tickets', { align: 'center' });

    // Event details
    doc.fontSize(16)
       .text(ticket.event.name, { align: 'center' })
       .moveDown();

    doc.fontSize(12)
       .text(`Date: ${ticket.event.start_date}`)
       .text(`Venue: ${ticket.event.venue_name}`)
       .text(`Ticket Type: ${ticket.type.name}`)
       .moveDown();

    // QR Code
    doc.image(qrCode, {
      fit: [200, 200],
      align: 'center',
    });

    // Ticket number
    doc.fontSize(10)
       .text(`Ticket #: ${ticket.ticket_number}`, { align: 'center' });

    doc.end();

    return Buffer.concat(chunks);
  }
}
```

---

## Offline Scanning Implementation

### Service Worker Setup

```javascript
// public/service-worker.js
const CACHE_NAME = 'revvel-scanner-v1';
const urlsToCache = [
  '/scanner',
  '/scanner/offline',
  '/scanner/assets/scanner.js',
  '/scanner/assets/scanner.css',
];

// Install service worker
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(urlsToCache))
  );
});

// Fetch with offline fallback
self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // Cache successful responses
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Return cached version when offline
        return caches.match(event.request);
      })
  );
});
```

### Offline Data Sync

```typescript
// services/offline-sync.service.ts
export class OfflineSyncService {
  private db: IDBDatabase;

  async initialize() {
    this.db = await this.openDatabase();
  }

  private openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('RevvelScanner', 1);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // Store scanned tickets
        if (!db.objectStoreNames.contains('scans')) {
          const scanStore = db.createObjectStore('scans', {
            keyPath: 'id',
            autoIncrement: true
          });
          scanStore.createIndex('synced', 'synced');
        }

        // Store event data
        if (!db.objectStoreNames.contains('events')) {
          const eventStore = db.createObjectStore('events', {
            keyPath: 'id'
          });
        }
      };
    });
  }

  async storeScan(ticketData: any) {
    const transaction = this.db.transaction(['scans'], 'readwrite');
    const store = transaction.objectStore('scans');

    await store.add({
      ...ticketData,
      scanned_at: new Date().toISOString(),
      synced: false,
    });
  }

  async syncPendingScans() {
    const transaction = this.db.transaction(['scans'], 'readonly');
    const store = transaction.objectStore('scans');
    const index = store.index('synced');
    const pendingScans = await index.getAll(false);

    for (const scan of pendingScans) {
      try {
        await this.apiService.submitScan(scan);
        await this.markAsSynced(scan.id);
      } catch (error) {
        console.error('Failed to sync scan:', scan.id);
      }
    }
  }
}
```

---

## Real-time Features

### WebSocket Implementation

```typescript
// services/realtime.service.ts
import { Server } from 'socket.io';

export class RealtimeService {
  private io: Server;

  initialize(server: HttpServer) {
    this.io = new Server(server, {
      cors: {
        origin: process.env.CLIENT_URL,
        credentials: true,
      },
    });

    this.io.on('connection', (socket) => {
      console.log('Client connected:', socket.id);

      // Join event room
      socket.on('join:event', async (eventId) => {
        const canAccess = await this.validateEventAccess(socket, eventId);
        if (canAccess) {
          socket.join(`event:${eventId}`);
          this.sendEventUpdate(socket, eventId);
        }
      });

      // Handle disconnect
      socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
      });
    });
  }

  // Broadcast ticket sale
  broadcastSale(eventId: string, saleData: any) {
    this.io.to(`event:${eventId}`).emit('sale:new', saleData);
  }

  // Broadcast check-in
  broadcastCheckIn(eventId: string, checkInData: any) {
    this.io.to(`event:${eventId}`).emit('checkin:new', checkInData);
  }

  // Send real-time analytics
  async sendEventUpdate(socket: Socket, eventId: string) {
    const analytics = await this.analyticsService.getRealtimeStats(eventId);
    socket.emit('event:stats', analytics);
  }
}
```

---

## API Documentation

### RESTful Endpoints

```yaml
# Events API
/api/events:
  get:
    summary: List all events
    parameters:
      - status: [draft, published, ongoing, completed]
      - island: string
      - date_from: date
      - date_to: date
    responses:
      200: Event[]

  post:
    summary: Create new event
    body: CreateEventDTO
    responses:
      201: Event

/api/events/{id}:
  get:
    summary: Get event details
    responses:
      200: Event

  patch:
    summary: Update event
    body: UpdateEventDTO
    responses:
      200: Event

# Tickets API
/api/tickets/purchase:
  post:
    summary: Purchase tickets
    body:
      event_id: string
      tickets: TicketRequest[]
      payment_method: string
    responses:
      200: Order

/api/tickets/validate:
  post:
    summary: Validate ticket QR code
    body:
      qr_data: string
      event_id: string
    responses:
      200: ValidationResult

# Payouts API
/api/payouts:
  get:
    summary: List vendor payouts
    parameters:
      - status: [pending, processing, completed]
      - date_from: date
      - date_to: date
    responses:
      200: Payout[]

/api/payouts/calculate:
  post:
    summary: Calculate payout amount
    body:
      event_id: string
      end_date: date
    responses:
      200: PayoutCalculation
```

---

## Testing Strategy

### Unit Testing

```typescript
// __tests__/services/event.service.test.ts
describe('EventService', () => {
  let eventService: EventService;
  let mockRepository: MockRepository;

  beforeEach(() => {
    mockRepository = new MockRepository();
    eventService = new EventService({ eventRepository: mockRepository });
  });

  describe('create', () => {
    it('should create event with unique slug', async () => {
      const eventData = {
        name: 'Caribbean Music Festival',
        vendor_id: 'vendor_123',
        start_date: new Date('2024-07-01'),
      };

      const result = await eventService.create(eventData);

      expect(result.slug).toBe('caribbean-music-festival');
      expect(mockRepository.save).toHaveBeenCalledWith(
        expect.objectContaining(eventData)
      );
    });

    it('should throw error for invalid capacity', async () => {
      const event = { id: '123', tickets_sold: 100 };
      jest.spyOn(eventService, 'retrieve').mockResolvedValue(event);

      await expect(
        eventService.updateCapacity('123', 50)
      ).rejects.toThrow('Cannot reduce capacity below tickets sold');
    });
  });
});
```

### Integration Testing

```typescript
// __tests__/integration/ticket-purchase.test.ts
describe('Ticket Purchase Flow', () => {
  it('should complete full purchase flow', async () => {
    // Create event
    const event = await createTestEvent();

    // Create ticket types
    const ticketType = await createTicketType(event.id);

    // Purchase tickets
    const response = await request(app)
      .post('/api/tickets/purchase')
      .send({
        event_id: event.id,
        tickets: [{ type_id: ticketType.id, quantity: 2 }],
        payment_method: 'card',
      });

    expect(response.status).toBe(200);
    expect(response.body.order.status).toBe('confirmed');
    expect(response.body.tickets).toHaveLength(2);
  });
});
```

---

## Deployment Strategy

### Docker Configuration

```dockerfile
# Dockerfile
FROM node:18-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

FROM node:18-alpine

WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./

ENV NODE_ENV=production
EXPOSE 9000

CMD ["npm", "start"]
```

### Kubernetes Deployment

```yaml
# k8s/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: revvel-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: revvel-api
  template:
    metadata:
      labels:
        app: revvel-api
    spec:
      containers:
      - name: api
        image: revvel/api:latest
        ports:
        - containerPort: 9000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: revvel-secrets
              key: database-url
        - name: REDIS_URL
          valueFrom:
            secretKeyRef:
              name: revvel-secrets
              key: redis-url
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
```

---

## Monitoring & Observability

### Application Monitoring

```typescript
// services/monitoring.service.ts
import * as Sentry from '@sentry/node';
import { StatsD } from 'node-statsd';

export class MonitoringService {
  private statsd: StatsD;

  initialize() {
    // Sentry for error tracking
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV,
      tracesSampleRate: 0.1,
    });

    // StatsD for metrics
    this.statsd = new StatsD({
      host: process.env.STATSD_HOST,
      port: 8125,
    });
  }

  // Track ticket sales
  trackSale(eventId: string, amount: number) {
    this.statsd.increment(`tickets.sold.${eventId}`);
    this.statsd.gauge(`revenue.${eventId}`, amount);
  }

  // Track API performance
  trackApiCall(endpoint: string, duration: number) {
    this.statsd.timing(`api.${endpoint}`, duration);
  }

  // Track payout processing
  trackPayout(status: 'success' | 'failure', amount: number) {
    this.statsd.increment(`payouts.${status}`);
    if (status === 'success') {
      this.statsd.gauge('payouts.amount', amount);
    }
  }
}
```

### Health Checks

```typescript
// routes/health.ts
router.get('/health', async (req, res) => {
  const health = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    checks: {
      database: await checkDatabase(),
      redis: await checkRedis(),
      stripe: await checkStripe(),
    },
  };

  const isHealthy = Object.values(health.checks).every(check => check.status === 'ok');

  res.status(isHealthy ? 200 : 503).json(health);
});
```
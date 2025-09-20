import { MedusaService } from "@medusajs/framework/utils"
import Event from "./models/event"
import TicketTier from "./models/ticket-tier"

class EventModuleService extends MedusaService({
  Event,
  TicketTier,
}) {
  // Event-specific methods

  async createEventWithTiers(
    eventData: any,
    tiersData: any[]
  ): Promise<any> {
    const event = await this.createEvents(eventData)

    if (tiersData && tiersData.length > 0) {
      const tiers = await this.createTicketTiers(
        tiersData.map(tier => ({
          ...tier,
          event_id: event.id,
        }))
      )
      event.ticket_tiers = tiers
    }

    return event
  }

  async getAvailableCapacity(eventId: string): Promise<number> {
    const event = await this.retrieveEvent(eventId)
    const tiers = await this.listTicketTiers({ event_id: eventId })

    const totalSold = tiers.reduce((sum, tier) => sum + tier.sold_quantity, 0)
    const totalReserved = tiers.reduce((sum, tier) => sum + tier.reserved_quantity, 0)

    return event.base_capacity - totalSold - totalReserved
  }

  async checkWeatherPolicy(eventId: string): Promise<any> {
    const event = await this.retrieveEvent(eventId)
    const hoursUntilEvent = (new Date(event.start_date).getTime() - Date.now()) / (1000 * 60 * 60)

    if (hoursUntilEvent <= event.weather_policy.cancellation_window_hours) {
      // Check weather conditions (this would integrate with weather API)
      return {
        within_cancellation_window: true,
        refund_percentage: event.weather_policy.refund_percentage,
        hurricane_refund_eligible: event.weather_policy.hurricane_refund,
      }
    }

    return {
      within_cancellation_window: false,
    }
  }

  async updateTicketTierInventory(
    tierId: string,
    quantity: number,
    type: "sell" | "reserve" | "release"
  ): Promise<any> {
    const tier = await this.retrieveTicketTier(tierId)

    switch (type) {
      case "sell":
        tier.sold_quantity += quantity
        break
      case "reserve":
        tier.reserved_quantity += quantity
        break
      case "release":
        tier.reserved_quantity -= quantity
        break
    }

    return await this.updateTicketTiers(tierId, tier)
  }
}

export default EventModuleService
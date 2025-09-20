import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { EVENTS_MODULE } from "../../modules/events"

export async function GET(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const eventModuleService = req.scope.resolve(EVENTS_MODULE)

  const [events, count] = await eventModuleService.listAndCountEvents({
    filters: {
      status: "published",
    },
  })

  res.json({
    events,
    count,
  })
}

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const eventModuleService = req.scope.resolve(EVENTS_MODULE)

  const event = await eventModuleService.createEventWithTiers(
    req.body.event,
    req.body.tiers || []
  )

  res.json({
    event,
  })
}
import { Module } from "@medusajs/framework/utils"
import EventModuleService from "./service"

export const EVENTS_MODULE = "eventsModuleService"

export default Module(EVENTS_MODULE, {
  service: EventModuleService,
})
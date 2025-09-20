import { Module } from "@medusajs/framework/utils"
import UserModuleService from "./service"

export const USERS_MODULE = "usersModuleService"

export default Module(USERS_MODULE, {
  service: UserModuleService,
})
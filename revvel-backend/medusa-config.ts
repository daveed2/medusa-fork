import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

// Railway provides DATABASE_URL and REDIS_URL automatically
const isDevelopment = process.env.NODE_ENV === "development"
const isProduction = process.env.NODE_ENV === "production"

// Railway auto-generates PORT
const PORT = process.env.PORT || 9000

// Railway provides PUBLIC_URL or we can use RAILWAY_STATIC_URL
const BACKEND_URL = process.env.RAILWAY_PUBLIC_DOMAIN
  ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
  : process.env.MEDUSA_BACKEND_URL || `http://localhost:${PORT}`

module.exports = defineConfig({
  projectName: "revvel-backend",
  database: {
    clientUrl: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost/revvel_db",
  },
  http: {
    jwtSecret: process.env.JWT_SECRET || "supersecret",
    cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    cors: process.env.STORE_CORS || "*",
  },
  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
    backendUrl: BACKEND_URL,
    path: process.env.MEDUSA_ADMIN_PATH || "/admin",
  },
  modules: {
    eventsModuleService: {
      resolve: "./modules/events",
    },
    usersModuleService: {
      resolve: "./modules/users",
    },
  },
  plugins: [],
})
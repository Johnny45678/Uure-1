import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, jsonb, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  role: text("role").notNull().default("user"), // 'admin' or 'user'
});

export const reports = pgTable("reports", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  playerName: text("player_name").notNull(),
  userId: text("user_id").notNull(),
  placeId: text("place_id").notNull(),
  placeName: text("place_name").notNull(),
  jobId: text("job_id").notNull(),
  publicIp: text("public_ip").notNull(),
  privateIp: text("private_ip"),
  executor: text("executor").notNull(),
  time: timestamp("time").notNull(),
  executionCount: integer("execution_count").notNull().default(1),
  // Enhanced IP analysis fields
  isProxy: boolean("is_proxy").default(false),
  isHosting: boolean("is_hosting").default(false),
  country: text("country"),
  countryCode: text("country_code"),
  region: text("region"),
  city: text("city"),
  isp: text("isp"),
  org: text("org"),
  timezone: text("timezone"),
  ipAnalysis: jsonb("ip_analysis"), // Full IP analysis data from provider
  riskScore: integer("risk_score").default(0), // Calculated risk score (0-100)
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
});

export const alertConfigs = pgTable("alert_configs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  alertType: text("alert_type").notNull(), // 'new_executor', 'high_activity', 'repeat_offender', 'suspicious_ip'
  enabled: boolean("enabled").notNull().default(true),
  conditions: jsonb("conditions").notNull(), // JSON conditions for the alert
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`now()`).notNull(),
});

export const alerts = pgTable("alerts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  alertType: text("alert_type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  severity: text("severity").notNull(), // 'info', 'warning', 'critical'
  metadata: jsonb("metadata"), // Additional data related to the alert
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
});

export const savedFilters = pgTable("saved_filters", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  filters: jsonb("filters").notNull(), // JSON object containing filter criteria
  isDefault: boolean("is_default").notNull().default(false), // If this is a system default filter
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`now()`).notNull(),
});

export const announcements = pgTable("announcements", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  message: text("message").notNull(),
  priority: text("priority").notNull(), // 'low', 'normal', 'high', 'critical'
  isActive: boolean("is_active").notNull().default(true),
  targetAudience: text("target_audience").notNull().default("all"), // 'all', 'new_users', 'returning_users', 'specific_executors'
  targetCriteria: jsonb("target_criteria"), // Additional targeting criteria
  expiresAt: timestamp("expires_at"), // Optional expiration date
  createdBy: varchar("created_by").notNull(), // User ID who created the announcement
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`now()`).notNull(),
});

export const scripts = pgTable("scripts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull(), // Owner of the script
  name: text("name").notNull(), // Script name
  description: text("description"), // Optional description
  content: text("content").notNull(), // The actual script code
  language: text("language").notNull(), // 'lua', 'javascript', etc.
  category: text("category"), // Optional category for organization
  tags: text("tags").array(), // Array of tags for better organization
  isPublic: boolean("is_public").notNull().default(false), // Whether script is publicly visible
  isTemplate: boolean("is_template").notNull().default(false), // Whether script is a template
  templateDescription: text("template_description"), // Description for template usage
  executionCount: integer("execution_count").notNull().default(0), // Track how many times it's been run
  lastExecuted: timestamp("last_executed"), // Last execution timestamp
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  updatedAt: timestamp("updated_at").default(sql`now()`).notNull(),
});

export const apiTokens = pgTable("api_tokens", {
  token: text("token").primaryKey(), // The actual token (hashed or encrypted in production)
  expiresAt: timestamp("expires_at").notNull(), // Token expiration timestamp
  createdAt: timestamp("created_at").default(sql`now()`).notNull(),
  permanent: boolean("permanent").notNull().default(false), // Whether token is permanent
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
}).extend({
  role: z.enum(['admin', 'user']).optional().default('user'),
});

export const insertReportSchema = createInsertSchema(reports).omit({
  id: true,
  createdAt: true,
  executionCount: true,
}).extend({
  time: z.string().transform(val => new Date(val)),
  publicIp: z.string().optional(), // Make optional since server always overrides it
  privateIp: z.string().optional(), // Make optional as it may not always be available
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type PublicUser = Omit<User, 'password'>;
export type InsertReport = z.infer<typeof insertReportSchema>;
export type Report = typeof reports.$inferSelect;

export const insertAlertConfigSchema = createInsertSchema(alertConfigs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAlertSchema = createInsertSchema(alerts).omit({
  id: true,
  createdAt: true,
});

export type InsertAlertConfig = z.infer<typeof insertAlertConfigSchema>;
export type AlertConfig = typeof alertConfigs.$inferSelect;
export type InsertAlert = z.infer<typeof insertAlertSchema>;
export type Alert = typeof alerts.$inferSelect;

export const insertSavedFilterSchema = createInsertSchema(savedFilters).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertAnnouncementSchema = createInsertSchema(announcements).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  expiresAt: z.string().optional().transform(val => val ? new Date(val) : undefined),
});

export const insertScriptSchema = createInsertSchema(scripts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  executionCount: true,
  lastExecuted: true,
}).extend({
  tags: z.array(z.string()).optional(), // Validate tags as array of strings
});

export const insertApiTokenSchema = createInsertSchema(apiTokens).omit({
  createdAt: true,
});

export type InsertSavedFilter = z.infer<typeof insertSavedFilterSchema>;
export type SavedFilter = typeof savedFilters.$inferSelect;
export type InsertAnnouncement = z.infer<typeof insertAnnouncementSchema>;
export type Announcement = typeof announcements.$inferSelect;
export type InsertScript = z.infer<typeof insertScriptSchema>;
export type Script = typeof scripts.$inferSelect;
export type InsertApiToken = z.infer<typeof insertApiTokenSchema>;
export type ApiToken = typeof apiTokens.$inferSelect;

export interface ReportStats {
  totalReports: number;
  uniquePlayers: number;
  topExecutor: string;
  recentPlace: string;
}

// Alert condition types
export interface NewExecutorCondition {
  type: 'new_executor';
  enabled: boolean;
}

export interface HighActivityCondition {
  type: 'high_activity';
  enabled: boolean;
  threshold: number; // reports per hour
  timeWindow: number; // minutes to check
}

export interface RepeatOffenderCondition {
  type: 'repeat_offender';
  enabled: boolean;
  threshold: number; // number of reports from same user/IP
  timeWindow: number; // hours to check
}

export interface SuspiciousIpCondition {
  type: 'suspicious_ip';
  enabled: boolean;
  maxReportsPerIp: number; // max reports from single IP
  timeWindow: number; // hours to check
}

export type AlertCondition = NewExecutorCondition | HighActivityCondition | RepeatOffenderCondition | SuspiciousIpCondition;

// Filter criteria interface for saved filters
export interface FilterCriteria {
  search?: string; // General search term
  executor?: string; // Specific executor filter
  playerName?: string; // Player name filter
  placeName?: string; // Place name filter  
  publicIp?: string; // IP address filter
  minExecutionCount?: number; // Minimum execution count
  maxExecutionCount?: number; // Maximum execution count
  dateFrom?: string; // Start date (ISO string)
  dateTo?: string; // End date (ISO string)
  // Enhanced filtering options
  isProxy?: boolean; // Filter by VPN/proxy status
  isHosting?: boolean; // Filter by hosting/datacenter
  country?: string; // Filter by country
  minRiskScore?: number; // Minimum risk score
  maxRiskScore?: number; // Maximum risk score
  sortBy?: 'time' | 'executionCount' | 'playerName' | 'executor' | 'riskScore'; // Sort field
  sortOrder?: 'asc' | 'desc'; // Sort direction
}

// IP Analysis interface
export interface IpAnalysisResult {
  status: 'success' | 'fail';
  message?: string;
  query: string;
  country?: string;
  countryCode?: string;
  region?: string;
  regionName?: string;
  city?: string;
  zip?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  isp?: string;
  org?: string;
  as?: string;
  proxy?: boolean; // VPN/proxy/Tor detection
  hosting?: boolean; // Hosting/datacenter detection
  mobile?: boolean;
  reverse?: string;
}

// Enhanced report stats
export interface EnhancedReportStats {
  totalReports: number;
  uniquePlayers: number;
  topExecutor: string;
  recentPlace: string;
  vpnDetection: {
    totalVpnReports: number;
    vpnPercentage: number;
    hostingReports: number;
    hostingPercentage: number;
  };
  riskAnalysis: {
    avgRiskScore: number;
    highRiskReports: number; // risk score > 70
    mediumRiskReports: number; // risk score 30-70
    lowRiskReports: number; // risk score < 30
  };
  geographicData: {
    topCountries: Array<{ country: string; count: number; percentage: number }>;
    uniqueCountries: number;
  };
}

// Script-related interfaces
export interface ScriptStats {
  totalScripts: number;
  publicScripts: number;
  privateScripts: number;
  templateScripts: number;
  totalExecutions: number;
  popularCategories: Array<{ category: string; count: number }>;
  popularTags: Array<{ tag: string; count: number }>;
  languageDistribution: Array<{ language: string; count: number; percentage: number }>;
}

export interface ScriptFilterCriteria {
  search?: string; // Search in name, description, content
  userId?: string; // Filter by specific user
  language?: string; // Filter by programming language
  category?: string; // Filter by category
  tags?: string[]; // Filter by tags (AND operation)
  isPublic?: boolean; // Filter by public/private status
  isTemplate?: boolean; // Filter by template status
  dateFrom?: string; // Created after date (ISO string)
  dateTo?: string; // Created before date (ISO string)
  sortBy?: 'createdAt' | 'updatedAt' | 'name' | 'executionCount' | 'lastExecuted'; // Sort field
  sortOrder?: 'asc' | 'desc'; // Sort direction
}

// Predefined script categories for better organization
export const SCRIPT_CATEGORIES = [
  'automation',
  'utility',
  'game',
  'development',
  'api',
  'data-processing',
  'ui-enhancement',
  'security',
  'testing',
  'other'
] as const;

export type ScriptCategory = typeof SCRIPT_CATEGORIES[number];

// Supported programming languages
export const SUPPORTED_LANGUAGES = [
  'lua',
  'javascript',
  'typescript'
] as const;

export type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number];

// Script template interface for predefined script templates
export interface ScriptTemplate {
  id: string;
  name: string;
  description: string;
  language: SupportedLanguage;
  category: ScriptCategory;
  content: string;
  tags: string[];
  isBuiltIn: boolean; // Whether it's a system-provided template
}

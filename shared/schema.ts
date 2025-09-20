import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, jsonb, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const reports = pgTable("reports", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  playerName: text("player_name").notNull(),
  userId: text("user_id").notNull(),
  placeId: text("place_id").notNull(),
  placeName: text("place_name").notNull(),
  jobId: text("job_id").notNull(),
  publicIp: text("public_ip").notNull(),
  executor: text("executor").notNull(),
  time: timestamp("time").notNull(),
  executionCount: integer("execution_count").notNull().default(1),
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

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertReportSchema = createInsertSchema(reports).omit({
  id: true,
  createdAt: true,
  executionCount: true,
}).extend({
  time: z.string().transform(val => new Date(val)),
  publicIp: z.string().optional(), // Make optional since server always overrides it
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

export type InsertSavedFilter = z.infer<typeof insertSavedFilterSchema>;
export type SavedFilter = typeof savedFilters.$inferSelect;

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
  sortBy?: 'time' | 'executionCount' | 'playerName' | 'executor'; // Sort field
  sortOrder?: 'asc' | 'desc'; // Sort direction
}

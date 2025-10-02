# Overview

This is a full-stack web application for monitoring and displaying Roblox game reports. The system collects reports from external sources via API, stores them persistently, and provides a real-time dashboard for viewing analytics and detailed report data. Built with a modern tech stack including React, Express, PostgreSQL, and WebSockets for live updates.

# User Preferences

Preferred communication style: Simple, everyday language.

# System Architecture

## Frontend Architecture
- **Framework**: React with TypeScript using Vite as the build tool
- **UI Library**: Radix UI components with shadcn/ui styling system and Tailwind CSS for consistent, accessible design
- **State Management**: TanStack Query (React Query) for server state management with built-in caching and real-time updates
- **Routing**: Wouter for lightweight client-side routing
- **Real-time Updates**: Custom WebSocket hook for live report notifications and dashboard updates
- **Theme System**: Custom theme provider supporting light/dark mode with CSS custom properties

## Backend Architecture
- **Framework**: Express.js with TypeScript running on Node.js
- **Authentication**: Passport.js with local strategy using scrypt for password hashing
- **Session Management**: Express sessions with PostgreSQL-backed session store
- **API Design**: RESTful endpoints for external report submission (no auth token required)
- **Real-time Communication**: WebSocket server for broadcasting new reports to connected clients
- **Error Handling**: Centralized error middleware with proper HTTP status codes
- **Email Notifications**: Gmail integration via Google APIs for automated report notifications

## Data Storage
- **Database**: PostgreSQL with Drizzle ORM for type-safe database operations
- **Schema Management**: Drizzle Kit for database migrations and schema management
- **Connection**: Neon Database serverless PostgreSQL for cloud hosting
- **Data Persistence**: File-based backup system for report data with automatic loading on startup
- **Session Storage**: PostgreSQL-backed session store with memory fallback

## Authentication & Authorization
- **User Authentication**: Session-based authentication using Passport.js local strategy
- **Password Security**: Scrypt-based password hashing with salt for secure storage
- **API Security**: Rate limiting (100 requests/minute per IP) for external report endpoint
- **Session Management**: Secure session handling with configurable session store
- **Route Protection**: Protected routes with authentication middleware and redirect logic

## Recent Changes (October 2025)
- **Gmail Integration**: Set up Gmail API connection for automated email notifications when new reports are submitted
- **Auth Token Removal**: Removed X-Auth-Token requirement from /api/report endpoint - the endpoint is now publicly accessible with only rate limiting protection

# External Dependencies

## Core Infrastructure
- **Database**: Neon Database (serverless PostgreSQL) for primary data storage
- **WebSocket**: Native WebSocket implementation for real-time communication
- **Session Store**: PostgreSQL with connect-pg-simple for session persistence
- **Gmail API**: Google APIs integration for sending automated email notifications

## Development Tools
- **Vite**: Modern build tool with React plugin and TypeScript support
- **Replit Integration**: Development environment with hot reload and error overlay plugins
- **TypeScript**: Full type safety across frontend, backend, and shared schemas

## UI and Styling
- **Radix UI**: Comprehensive set of accessible, unstyled UI primitives
- **Tailwind CSS**: Utility-first CSS framework with custom design tokens
- **Lucide Icons**: Consistent icon library for UI elements
- **Google Fonts**: Web typography with Inter and specialized font families

## Data Management
- **Drizzle ORM**: Type-safe database operations with PostgreSQL dialect
- **Zod**: Schema validation for API endpoints and data transformation
- **TanStack Query**: Advanced server state management with caching strategies
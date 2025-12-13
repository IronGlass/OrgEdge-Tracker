# OrgData Refinery

## Overview

OrgData Refinery is an intelligent organization data enrichment and classification pipeline dashboard. The application processes organization data through a multi-stage pipeline that includes entity resolution via Wikidata, web crawling of official sites, and LLM-based field extraction. It provides a dashboard interface for monitoring pipeline progress, viewing enriched organization data, and managing the data enrichment workflow.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript using Vite as the build tool
- **Routing**: Wouter for lightweight client-side routing
- **State Management**: TanStack React Query for server state and data fetching
- **UI Components**: Shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS v4 with custom theme variables for a data-focused design
- **Data Tables**: TanStack React Table for sortable, filterable organization data display

### Backend Architecture
- **Runtime**: Node.js with Express.js
- **Language**: TypeScript with ESM modules
- **API Design**: RESTful JSON API endpoints under `/api/*` prefix
- **Build Process**: Custom build script using esbuild for server bundling and Vite for client

### Data Storage
- **Database**: PostgreSQL
- **ORM**: Drizzle ORM with Drizzle Kit for migrations
- **Schema Validation**: Zod schemas generated from Drizzle schema via drizzle-zod
- **Connection**: pg (node-postgres) with connection pooling

### Data Model
The core entity is `organizations` with fields for:
- Basic info: name, status, confidence score
- Enriched data: country, HQ location, founding year, employee count, organization type/subtype
- Metadata: data source (Wikidata, Official Site, LinkedIn, Manual), last updated timestamp

Organization statuses track pipeline progress: pending → enriching → verified/review_needed/failed

### Project Structure
```
client/           # React frontend
  src/
    components/   # UI components including org-table, pipeline-status
    pages/        # Route components (dashboard, not-found)
    lib/          # API client, query client, utilities
    hooks/        # Custom React hooks
server/           # Express backend
  index.ts        # Server entry point
  routes.ts       # API route definitions
  storage.ts      # Database access layer
shared/           # Shared TypeScript code
  schema.ts       # Drizzle schema and Zod validators
```

## External Dependencies

### Database
- **PostgreSQL**: Primary data store, configured via `DATABASE_URL` environment variable

### UI Framework
- **Radix UI**: Comprehensive accessible component primitives (dialog, dropdown, tabs, etc.)
- **Shadcn/ui**: Pre-styled component library using Radix primitives

### Data Processing (Referenced in Assets)
The attached assets reference a planned data pipeline architecture using:
- Search APIs (SerpAPI, Zenserp, or Bing Web Search) for entity resolution
- Wikidata as primary structured data source
- LLM extraction for unstructured web content
- LinkedIn and Crunchbase as supplementary data sources

### Development Tools
- **Drizzle Kit**: Database schema push and migration management
- **Vite**: Development server with HMR and production builds
- **Replit Plugins**: Dev banner, cartographer, and runtime error overlay for Replit environment
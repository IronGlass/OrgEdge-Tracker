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
    pages/        # Route components (dashboard, relationships, networks, not-found)
    lib/          # API client, query client, utilities
    hooks/        # Custom React hooks
server/           # Express backend
  index.ts        # Server entry point
  routes.ts       # API route definitions
  storage.ts      # Database access layer
shared/           # Shared TypeScript code
  schema.ts       # Drizzle schema and Zod validators
script/           # Python scripts
  network_analysis.py  # NetworkX-based network metrics computation
  pipeline/       # Data enrichment pipeline scripts
```

### Network Analysis Feature
The Networks page (`/networks`) provides social network analysis capabilities:
- **Sector Selection**: E-Textiles or Sustainable Textiles groups
- **Time Filtering**: Year range filter for relationship edges
- **Network-Level Metrics**: Density, Centralization, Modularity, Communities, Components
- **Node-Level Metrics**: Degree Centrality, Closeness Centrality, Betweenness Centrality
- **Visualization Options**: Color nodes by type/year/community, Size nodes by centrality
- **Export**: Download metrics to Excel spreadsheet

The analysis uses NetworkX Python library called via API endpoints:
- `POST /api/network/analyze` - Compute network metrics
- `POST /api/network/export` - Export metrics to Excel

**Note**: Currently uses sample data for demonstration. Once relationship file upload is implemented, the analysis will use actual uploaded edge list data.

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
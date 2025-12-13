export interface Organization {
  id: string;
  name: string;
  status: 'verified' | 'review_needed' | 'enriching' | 'failed' | 'pending';
  confidenceScore: number;
  
  // Enriched Fields
  country: string | null;
  locationCount: number | null;
  hqLocation: string | null;
  foundingYear: number | null;
  type: 'Industry' | 'University/College' | 'Nonprofit' | 'Government' | null;
  subtype: string | null;
  employeeCount: number | null;
  
  // Metadata
  source: 'Wikidata' | 'Official Site' | 'LinkedIn' | 'Manual';
  lastUpdated: string;
}

export const mockOrganizations: Organization[] = [
  {
    id: "org-1",
    name: "3M",
    status: "verified",
    confidenceScore: 0.98,
    country: "United States",
    locationCount: 65,
    hqLocation: "St. Paul, MN",
    foundingYear: 1902,
    type: "Industry",
    subtype: "Manufacturing",
    employeeCount: 92000,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:30:00Z"
  },
  {
    id: "org-2",
    name: "Aarhus University",
    status: "verified",
    confidenceScore: 0.95,
    country: "Denmark",
    locationCount: 5,
    hqLocation: "Aarhus, Denmark",
    foundingYear: 1928,
    type: "University/College",
    subtype: "Public Research University",
    employeeCount: 8000,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:31:00Z"
  },
  {
    id: "org-3",
    name: "Adidas",
    status: "verified",
    confidenceScore: 0.99,
    country: "Germany",
    locationCount: 2000,
    hqLocation: "Herzogenaurach, Germany",
    foundingYear: 1949,
    type: "Industry",
    subtype: "Consumer Goods",
    employeeCount: 62000,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:32:00Z"
  },
  {
    id: "org-4",
    name: "A&R Tarpaulins",
    status: "review_needed",
    confidenceScore: 0.65,
    country: "United States",
    locationCount: 1,
    hqLocation: "Fontana, CA",
    foundingYear: null,
    type: "Industry",
    subtype: "Manufacturing",
    employeeCount: 50,
    source: "Official Site",
    lastUpdated: "2025-05-12T10:33:00Z"
  },
  {
    id: "org-5",
    name: "Action, Collaboration, Transformation",
    status: "review_needed",
    confidenceScore: 0.70,
    country: "Netherlands",
    locationCount: null,
    hqLocation: "Amsterdam",
    foundingYear: 2016,
    type: "Nonprofit",
    subtype: "Labor Rights",
    employeeCount: null,
    source: "Official Site",
    lastUpdated: "2025-05-12T10:34:00Z"
  },
  {
    id: "org-6",
    name: "Abercrombie & Fitch",
    status: "verified",
    confidenceScore: 0.96,
    country: "United States",
    locationCount: 854,
    hqLocation: "New Albany, OH",
    foundingYear: 1892,
    type: "Industry",
    subtype: "Retail",
    employeeCount: 40000,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:35:00Z"
  },
  {
    id: "org-7",
    name: "Alabama A&M University",
    status: "verified",
    confidenceScore: 0.97,
    country: "United States",
    locationCount: 1,
    hqLocation: "Normal, AL",
    foundingYear: 1875,
    type: "University/College",
    subtype: "HBCU / Public",
    employeeCount: 1200,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:36:00Z"
  },
  {
    id: "org-8",
    name: "Accumold",
    status: "verified",
    confidenceScore: 0.88,
    country: "United States",
    locationCount: 1,
    hqLocation: "Ankeny, IA",
    foundingYear: 1985,
    type: "Industry",
    subtype: "Manufacturing",
    employeeCount: 350,
    source: "LinkedIn",
    lastUpdated: "2025-05-12T10:37:00Z"
  },
  {
    id: "org-9",
    name: "Alante Capital",
    status: "enriching",
    confidenceScore: 0,
    country: null,
    locationCount: null,
    hqLocation: null,
    foundingYear: null,
    type: null,
    subtype: null,
    employeeCount: null,
    source: "Manual",
    lastUpdated: "2025-05-12T10:38:00Z"
  },
  {
    id: "org-10",
    name: "Alliance for Water Stewardship",
    status: "review_needed",
    confidenceScore: 0.75,
    country: "United Kingdom",
    locationCount: 1,
    hqLocation: "North Berwick",
    foundingYear: 2010,
    type: "Nonprofit",
    subtype: "Environmental",
    employeeCount: null,
    source: "Official Site",
    lastUpdated: "2025-05-12T10:39:00Z"
  },
  {
    id: "org-11",
    name: "Amazon EU Sarl & Affiliates",
    status: "review_needed",
    confidenceScore: 0.60,
    country: "Luxembourg",
    locationCount: null,
    hqLocation: "Luxembourg City",
    foundingYear: null,
    type: "Industry",
    subtype: "Tech / Logistics",
    employeeCount: null,
    source: "Manual",
    lastUpdated: "2025-05-12T10:40:00Z"
  },
  {
    id: "org-12",
    name: "American & Efird",
    status: "verified",
    confidenceScore: 0.92,
    country: "United States",
    locationCount: 35,
    hqLocation: "Mount Holly, NC",
    foundingYear: 1891,
    type: "Industry",
    subtype: "Textile Manufacturing",
    employeeCount: 10000,
    source: "Wikidata",
    lastUpdated: "2025-05-12T10:41:00Z"
  }
];

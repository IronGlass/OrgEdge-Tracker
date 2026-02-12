# Appendix: Python Source Code Documentation

## OrgData Refinery — Network Analysis and Data Enrichment Pipeline

This appendix contains the complete Python source code used in the OrgData Refinery system for social network analysis of organizational collaboration in the E-Textiles and Sustainable Textiles sectors, as well as the automated data enrichment pipeline.

---

## Table of Contents

1. [Network Analysis Module](#1-network-analysis-module-scriptnetwork_analysispy)
   - 1.1 [Module Overview](#11-module-overview)
   - 1.2 [Dependencies and Configuration](#12-dependencies-and-configuration)
   - 1.3 [Progress Tracking](#13-progress-tracking)
   - 1.4 [Database Access](#14-database-access)
   - 1.5 [Graph Construction](#15-graph-construction)
   - 1.6 [Community Detection and Coloring](#16-community-detection-and-coloring)
   - 1.7 [Network Metrics Computation](#17-network-metrics-computation)
   - 1.8 [Node-Level Metrics](#18-node-level-metrics)
   - 1.9 [Community Detail Analysis](#19-community-detail-analysis)
   - 1.10 [Main Analysis Orchestration](#110-main-analysis-orchestration)
   - 1.11 [Small-World Coefficient (Sigma)](#111-small-world-coefficient-sigma)
   - 1.12 [Graph Visualization](#112-graph-visualization)
   - 1.13 [Enhanced Graph Rendering](#113-enhanced-graph-rendering)
   - 1.14 [Community Graph Rendering](#114-community-graph-rendering)
   - 1.15 [Excel Export](#115-excel-export)
   - 1.16 [Command-Line Interface](#116-command-line-interface)
2. [Data Enrichment Pipeline](#2-data-enrichment-pipeline)
   - 2.1 [Pipeline Entry Point](#21-pipeline-entry-point-scriptpipelinemainpy)
   - 2.2 [Database Operations](#22-database-operations-scriptpipelinedbpy)
   - 2.3 [Pipeline Orchestrator](#23-pipeline-orchestrator-scriptpipelineorchestratorpy)
   - 2.4 [Web Scraper](#24-web-scraper-scriptpipelinescraperpy)
   - 2.5 [Search Engine Integration](#25-search-engine-integration-scriptpipelineserppy)
   - 2.6 [LLM-Based Data Extraction](#26-llm-based-data-extraction-scriptpipelinellmpy)

---

## 1. Network Analysis Module (`script/network_analysis.py`)

### 1.1 Module Overview

This module provides the core social network analysis functionality for the OrgData Refinery system. It performs the following operations:

- Fetches organizational relationship data from a PostgreSQL database
- Constructs undirected NetworkX graphs from edge lists
- Computes network-level metrics (density, centralization, modularity, clustering)
- Computes node-level centrality measures (degree, closeness, betweenness, eigenvector)
- Detects communities using greedy modularity optimization
- Generates publication-quality network visualizations using Matplotlib and Graphviz layouts
- Exports analysis results to formatted Excel spreadsheets
- Computes the small-world coefficient (sigma) as a separate, computationally intensive operation

The module is invoked both as a library (called from the Node.js backend via child process) and as a standalone CLI tool.

### 1.2 Dependencies and Configuration

```python
#!/usr/bin/env python3
"""
NetworkX-based network analysis API for OrgData Refinery.
Computes network metrics, exports results to Excel, and generates
graph visualizations.
"""

import json
import sys
import os
import base64
import math
import tempfile
from io import BytesIO
import time

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.cm as cm
from matplotlib.gridspec import GridSpec
import networkx as nx
from networkx.algorithms import community
from networkx.drawing.nx_agraph import pygraphviz_layout
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import psycopg2
```

**Node type colors** use the Wong colorblind-friendly palette to ensure accessibility:

```python
type_colors = {
    "Industry": "#0072B2",          # Blue
    "University/College": "#CC79A7", # Pink/Purple
    "Nonprofit": "#F0E442",          # Yellow
    "Government": "#E69F00",         # Orange
    "Unknown": "#009E73",            # Green
}
```

**Edge type colors** use balanced saturation values. Conference edges use neutral gray since they are the most common edge type:

```python
edge_type_colors = {
    "Conference": "#B6B6B6",  # Neutral gray
    "Membership": "#6FAED6",  # Muted blue
    "Article": "#C87832",     # Muted orange
    "Grant": "#78C49C",       # Muted green
    "Multiple": "#B982B9",    # Muted magenta
}

INTERNATIONAL_GREY = "#9CA3AF"
```

**Country classification** identifies U.S.-based organizations for the "grey international" visualization mode:

```python
USA_COUNTRY_VARIANTS = {
    "usa", "us", "u.s.", "u.s.a.", "united states",
    "united states of america", "america",
    "the united states", "the united states of america"
}

def is_usa_country(country: str) -> bool:
    """Check if a country string represents the USA."""
    if not country:
        return True
    return country.lower().strip() in USA_COUNTRY_VARIANTS
```

### 1.3 Progress Tracking

The module uses a file-based progress tracking system. Each analysis job writes its current status to a job-specific JSON file in `/tmp/`, which the frontend polls to display real-time progress bars.

```python
_analysis_start_time = 0
_current_job_id = None

def get_progress_file():
    """Get the progress file path for the current job."""
    if _current_job_id:
        return f"/tmp/network_analysis_progress_{_current_job_id}.json"
    return "/tmp/network_analysis_progress.json"

def set_job_id(job_id: str):
    """Set the current job ID for progress tracking."""
    global _current_job_id
    _current_job_id = job_id

def update_progress(step: str, percentage: int, detail: str = ""):
    """Write progress update to a job-specific JSON file for the
    frontend to poll."""
    global _analysis_start_time
    try:
        progress_data = {
            "step": step,
            "percentage": percentage,
            "detail": detail,
            "status": "running",
            "startTime": _analysis_start_time
        }
        with open(get_progress_file(), 'w') as f:
            json.dump(progress_data, f)
    except Exception as e:
        print(f"Error writing progress: {e}", file=sys.stderr)

def clear_progress():
    """Mark progress as completed when analysis finishes."""
    global _analysis_start_time
    try:
        progress_data = {
            "step": "Complete",
            "percentage": 100,
            "detail": "Analysis finished",
            "status": "completed",
            "startTime": _analysis_start_time
        }
        with open(get_progress_file(), 'w') as f:
            json.dump(progress_data, f)
    except Exception:
        pass
```

### 1.4 Database Access

Data is retrieved from PostgreSQL using the `psycopg2` library. The system fetches both organization attributes and relationship (edge list) data.

```python
def get_db_connection():
    """Get database connection from DATABASE_URL env variable."""
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        return None
    try:
        return psycopg2.connect(db_url)
    except Exception as e:
        print(f"Database connection error: {e}", file=sys.stderr)
        return None

def fetch_organizations_from_db():
    """Fetch organization attributes from database."""
    conn = get_db_connection()
    if not conn:
        return {}
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT name, type, founding_year, country
            FROM organizations
        """)
        rows = cursor.fetchall()
        orgs = {}
        for row in rows:
            name, org_type, year_founded, country = row
            if not name or not name.strip():
                continue
            trimmed_name = name.strip().lower()
            orgs[trimmed_name] = {
                "type": org_type or "Unknown",
                "year_founded": year_founded or 2000,
                "country": country or "USA",
            }
        return orgs
    except Exception as e:
        print(f"Error fetching organizations: {e}", file=sys.stderr)
        return {}
    finally:
        conn.close()

def fetch_relationships_from_db(sector: str, year_start: int,
                                year_end: int, edge_types: list = None):
    """Fetch relationships from database filtered by sector, year range,
    and optionally edge types."""
    if edge_types is not None and len(edge_types) == 0:
        return []
    conn = get_db_connection()
    if not conn:
        return []
    try:
        cursor = conn.cursor()
        if edge_types and len(edge_types) > 0:
            placeholders = ",".join(["%s"] * len(edge_types))
            cursor.execute(f"""
                SELECT source_org, target_org, type, year, "group", source
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s
                  AND type IN ({placeholders})
            """, (sector, year_start, year_end, *edge_types))
        else:
            cursor.execute("""
                SELECT source_org, target_org, type, year, "group", source
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s
            """, (sector, year_start, year_end))
        rows = cursor.fetchall()
        relationships = []
        for row in rows:
            source_org, target_org, rel_type, year, group, source_name = row
            relationships.append({
                "source": source_org.strip() if source_org else source_org,
                "target": target_org.strip() if target_org else target_org,
                "type": rel_type,
                "year": year,
                "group": group,
                "source_name": source_name,
            })
        return relationships
    except Exception as e:
        print(f"Error fetching relationships: {e}", file=sys.stderr)
        return []
    finally:
        conn.close()

def fetch_relationships(sector: str, year_start: int,
                        year_end: int, edge_types: list = None):
    """Fetch relationships — tries database first, falls back to
    sample data for demonstration."""
    if edge_types is not None and len(edge_types) == 0:
        return []
    db_relationships = fetch_relationships_from_db(
        sector, year_start, year_end, edge_types)
    if db_relationships:
        return db_relationships
    # Falls back to built-in sample data if database is empty
    # (sample data omitted for brevity)
    return []
```

### 1.5 Graph Construction

The `build_graph` function constructs an undirected NetworkX graph from the edge list. When multiple distinct edge types exist between the same pair of organizations, they are consolidated into a single "Multiple" edge. Source names (e.g., conference names) are preserved for community analysis.

```python
def build_graph(relationships: list) -> nx.Graph:
    """Build a NetworkX graph from relationships.

    If multiple DIFFERENT types of edges exist between the same node pair,
    they are consolidated into a single edge with type 'Multiple'.
    Multiple edges of the same type are kept as that single type.
    Also stores source_names for community analysis.
    """
    G = nx.Graph()
    node_attributes = get_node_attributes()

    edge_info_map = {}
    for rel in relationships:
        source = rel["source"].strip() if rel["source"] else rel["source"]
        target = rel["target"].strip() if rel["target"] else rel["target"]
        edge_key = tuple(sorted([source, target]))
        rel_type = rel["type"]
        source_name = rel.get("source_name", "")

        if edge_key not in edge_info_map:
            edge_info_map[edge_key] = {"types": set(), "source_names": []}
        edge_info_map[edge_key]["types"].add(rel_type)
        if source_name:
            edge_info_map[edge_key]["source_names"].append(source_name)

    for (source, target), info in edge_info_map.items():
        if len(info["types"]) > 1:
            edge_type = "Multiple"
        else:
            edge_type = list(info["types"])[0]
        G.add_edge(source, target, type=edge_type,
                   source_names=info["source_names"])

    for node in G.nodes():
        if not node or not node.strip():
            G.nodes[node].update({
                "type": "Unknown", "year_founded": 2000, "country": "USA"
            })
            continue
        lookup_key = node.strip().lower()
        attrs = node_attributes.get(lookup_key, {
            "type": "Unknown", "year_founded": 2000, "country": "USA"
        })
        G.nodes[node].update(attrs)
    return G
```

### 1.6 Community Detection and Coloring

Communities are detected using NetworkX's greedy modularity optimization algorithm. Colors are assigned so that larger communities receive vibrant, distinct colors while smaller communities receive muted, neutral tones.

```python
def get_communities(G: nx.Graph) -> dict:
    """Get community assignments for each node."""
    if G.number_of_nodes() == 0:
        return {}
    try:
        communities_gen = community.greedy_modularity_communities(G)
        communities_list = list(communities_gen)
        node_community = {}
        for i, comm in enumerate(communities_list):
            for node in comm:
                node_community[node] = i
        return node_community
    except:
        return {n: 0 for n in G.nodes()}

def generate_community_colors(node_community: dict) -> dict:
    """Generate visually distinct colors for communities based on size.

    Larger communities get vibrant colors (blue, red, green, etc.).
    Smaller communities get neutral/muted colors (brown, tan, olive).
    Community 1 (index 0) always gets blue.

    Returns a dict mapping community_id -> hex color.
    """
    if not node_community:
        return {}

    community_sizes = {}
    for node, comm_id in node_community.items():
        community_sizes[comm_id] = community_sizes.get(comm_id, 0) + 1

    sorted_by_size = sorted(community_sizes.items(),
                            key=lambda x: x[1], reverse=True)

    vibrant_colors = [
        "#0072B2", "#CC79A7", "#F0E442", "#E69F00", "#CC3D3D",
        "#009E73", "#C87832", "#9269c2", "#78C49C", "#B982B9",
        "#B6B6B6", "#6FAED6",
    ]
    neutral_colors = [
        "#8B7355", "#A0522D", "#8B8378", "#6B5B4F", "#9E8B7D",
        "#7A6A5B", "#BC8F8F", "#8B8682", "#D2B48C", "#8B7D6B",
        "#A39480", "#CD853F", "#7B7975", "#B8A590", "#9C8878",
        "#A69080", "#7E7266", "#C4A882", "#857B6F", "#B5A898",
    ]

    community_colors = {}
    used_colors = set()

    for rank, (comm_id, size) in enumerate(sorted_by_size):
        if comm_id == 0:
            color = vibrant_colors[0]
            used_colors.add(color)
            community_colors[comm_id] = color
        elif rank < len(vibrant_colors):
            for c in vibrant_colors:
                if c not in used_colors:
                    color = c
                    used_colors.add(color)
                    community_colors[comm_id] = color
                    break
        else:
            neutral_idx = rank - len(vibrant_colors)
            for i in range(len(neutral_colors)):
                c = neutral_colors[(neutral_idx + i) % len(neutral_colors)]
                if c not in used_colors:
                    used_colors.add(c)
                    community_colors[comm_id] = c
                    break
            else:
                import colorsys
                from matplotlib.colors import to_hex
                hue = (rank * 0.618033988749895) % 1.0
                sat = 0.4 + (rank % 3) * 0.1
                val = 0.6 + (rank % 2) * 0.1
                rgb = colorsys.hsv_to_rgb(hue, sat, val)
                community_colors[comm_id] = to_hex(rgb)

    return community_colors
```

### 1.7 Network Metrics Computation

Network-level metrics are computed with integrated progress tracking. The sigma (small-world coefficient) is deliberately excluded from the main analysis and computed separately due to its high computational cost.

```python
def compute_network_metrics(G: nx.Graph,
                            track_progress: bool = True) -> dict:
    """Compute network-level metrics with progress tracking.

    Note: Sigma (small-world coefficient) is computed separately via
    compute_sigma_only() since it is computationally expensive and
    should be run independently.
    """
    def maybe_progress(step, pct, detail=""):
        if track_progress:
            update_progress(step, pct, detail)

    n = G.number_of_nodes()

    if n == 0:
        return {
            "density": 0, "centralization": 0, "modularity": 0,
            "numCommunities": 0, "numComponents": 0,
            "numNodes": 0, "numEdges": 0,
            "largestClusterSize": 0, "avgShortestPath": 0,
            "avgClustering": 0, "sigma": None,
        }

    # Step 1: Network Density
    maybe_progress("Calculating network density", 5, f"Analyzing {n} nodes")
    density = nx.density(G)

    # Step 2: Degree Centralization
    maybe_progress("Calculating degree centralization", 10)
    degrees = dict(G.degree())
    max_degree = max(degrees.values()) if degrees else 0
    if n > 2:
        sum_diff = sum(max_degree - d for d in degrees.values())
        centralization = sum_diff / ((n - 1) * (n - 2))
    else:
        centralization = 0

    # Step 3: Community Detection via Modularity Optimization
    maybe_progress("Detecting communities", 20,
                   "Running modularity optimization")
    try:
        communities_gen = community.greedy_modularity_communities(G)
        communities_list = list(communities_gen)
        modularity = community.modularity(G, communities_list)
        num_communities = len(communities_list)
    except:
        communities_list = []
        modularity = 0
        num_communities = 0

    # Step 4: Connected Components
    maybe_progress("Finding connected components", 25)
    num_components = nx.number_connected_components(G)

    # Step 5: Largest Connected Component and Average Path Length
    maybe_progress("Computing shortest paths", 35,
                   "Analyzing largest cluster")
    G_lcc = None
    try:
        largest_cc = max(nx.connected_components(G), key=len)
        largest_cluster_size = len(largest_cc)
        G_lcc = G.subgraph(largest_cc)
        if largest_cluster_size > 1:
            maybe_progress("Computing average path length", 40,
                           f"LCC has {largest_cluster_size} nodes")
            avg_shortest_path = nx.average_shortest_path_length(G_lcc)
        else:
            avg_shortest_path = 0
    except:
        largest_cluster_size = 0
        avg_shortest_path = 0

    # Step 6: Clustering Coefficient
    maybe_progress("Calculating clustering coefficient", 85)
    try:
        avg_clustering = nx.average_clustering(G)
    except:
        avg_clustering = 0

    maybe_progress("Finalizing metrics", 95)

    return {
        "density": density,
        "centralization": centralization,
        "modularity": modularity,
        "numCommunities": num_communities,
        "numComponents": num_components,
        "numNodes": G.number_of_nodes(),
        "numEdges": G.number_of_edges(),
        "largestClusterSize": largest_cluster_size,
        "avgShortestPath": avg_shortest_path,
        "avgClustering": avg_clustering,
        "sigma": None,
    }
```

### 1.8 Node-Level Metrics

For each node (organization), the system computes five centrality measures plus the local clustering coefficient, and assigns a community membership label.

```python
def compute_node_metrics(G: nx.Graph) -> list:
    """Compute node-level centrality metrics."""
    if G.number_of_nodes() == 0:
        return []

    degree_cent = nx.degree_centrality(G)

    try:
        closeness_cent = nx.closeness_centrality(G)
    except:
        closeness_cent = {n: 0 for n in G.nodes()}

    try:
        betweenness_cent = nx.betweenness_centrality(G)
    except:
        betweenness_cent = {n: 0 for n in G.nodes()}

    try:
        eigenvector_cent = nx.eigenvector_centrality(G, max_iter=1000)
    except:
        eigenvector_cent = {n: 0 for n in G.nodes()}

    try:
        clustering_coef = nx.clustering(G)
    except:
        clustering_coef = {n: 0 for n in G.nodes()}

    node_community = get_communities(G)

    node_metrics = []
    for node in sorted(G.nodes()):
        node_type = G.nodes[node].get("type", "Unknown")
        node_metrics.append({
            "node": node,
            "type": node_type,
            "degreeCentrality": degree_cent.get(node, 0),
            "closenessCentrality": closeness_cent.get(node, 0),
            "betweennessCentrality": betweenness_cent.get(node, 0),
            "eigenvectorCentrality": eigenvector_cent.get(node, 0),
            "clustering": clustering_coef.get(node, 0),
            "community": node_community.get(node, 0) + 1,
        })

    node_metrics.sort(key=lambda x: x["degreeCentrality"], reverse=True)
    return node_metrics
```

### 1.9 Community Detail Analysis

This function provides a detailed breakdown of each detected community, including actor type composition, primary connection sources (with year suffixes stripped for aggregation), key nodes by degree centrality, and the ratio of internal to external edges.

```python
def compute_community_details(G: nx.Graph) -> list:
    """Compute detailed information about each community."""
    import re

    if G.number_of_nodes() == 0:
        return []

    node_community = get_communities(G)
    degree_cent = nx.degree_centrality(G)

    # Group nodes by community
    communities = {}
    for node, comm_id in node_community.items():
        if comm_id not in communities:
            communities[comm_id] = []
        communities[comm_id].append(node)

    community_details = []

    for comm_id in sorted(communities.keys()):
        members = communities[comm_id]

        # 1. Count actor types in this community
        actor_types = {}
        for node in members:
            node_type = G.nodes[node].get("type", "Unknown")
            actor_types[node_type] = actor_types.get(node_type, 0) + 1
        sorted_actor_types = sorted(actor_types.items(), key=lambda x: -x[1])

        # 2. Find primary connection sources
        #    (uses specific event names, strips year suffixes)
        connection_sources = {}
        for u, v, data in G.edges(data=True):
            if (node_community.get(u) == comm_id and
                    node_community.get(v) == comm_id):
                source_names = data.get("source_names", [])
                if source_names:
                    for source_name in source_names:
                        if source_name:
                            base_name = re.sub(
                                r'\s*\d{4}$', '', source_name).strip()
                            if base_name:
                                connection_sources[base_name] = \
                                    connection_sources.get(base_name, 0) + 1
                else:
                    edge_type = data.get("type", "Unknown")
                    connection_sources[edge_type] = \
                        connection_sources.get(edge_type, 0) + 1
        sorted_connections = sorted(
            connection_sources.items(), key=lambda x: -x[1])

        # 3. Key nodes (top 3 by degree centrality within community)
        member_centrality = [
            (node, degree_cent.get(node, 0)) for node in members]
        member_centrality.sort(key=lambda x: -x[1])
        key_nodes = [{"name": node, "centrality": cent}
                     for node, cent in member_centrality[:3]]

        # 4. Count internal vs external edges
        internal_edges = 0
        external_edges = 0
        for node in members:
            for neighbor in G.neighbors(node):
                if node_community.get(neighbor) == comm_id:
                    internal_edges += 1
                else:
                    external_edges += 1
        internal_edges = internal_edges // 2  # Each internal edge counted twice

        community_details.append({
            "communityId": comm_id + 1,
            "size": len(members),
            "actorTypes": [{"type": t, "count": c}
                           for t, c in sorted_actor_types],
            "connectionSources": [{"source": s, "count": c}
                                  for s, c in sorted_connections],
            "keyNodes": key_nodes,
            "internalEdges": internal_edges,
            "externalEdges": external_edges,
        })

    community_details.sort(key=lambda x: -x["size"])
    return community_details
```

### 1.10 Main Analysis Orchestration

The `analyze_network` function coordinates the full analysis pipeline: loading data, building the graph, computing network metrics, node metrics, and community details. Sigma is intentionally excluded and must be run via the separate `compute_sigma_only` function.

```python
def analyze_network(sector: str, year_start: int,
                    year_end: int, edge_types: list = None) -> dict:
    """Main analysis function with progress tracking.

    Note: Sigma (small-world coefficient) is computed separately via
    the 'sigma' command since it is computationally expensive and
    should be run independently.
    """
    global _analysis_start_time
    _analysis_start_time = int(time.time() * 1000)

    update_progress("Starting analysis", 0,
                    f"Preparing to analyze {sector}")
    update_progress("Loading relationships", 1,
                    f"Fetching data for {sector}")
    relationships = fetch_relationships(
        sector, year_start, year_end, edge_types)

    update_progress("Building network graph", 3,
                    f"Found {len(relationships)} relationships")
    G = build_graph(relationships)

    network_metrics = compute_network_metrics(G)

    update_progress("Computing node metrics", 96,
                    "Calculating centrality measures")
    node_metrics = compute_node_metrics(G)

    update_progress("Analyzing communities", 98,
                    "Computing community details")
    community_details = compute_community_details(G)

    update_progress("Complete", 100, "Analysis finished")
    clear_progress()

    return {
        "networkLevel": network_metrics,
        "nodeLevel": node_metrics,
        "communityDetails": community_details,
    }
```

### 1.11 Small-World Coefficient (Sigma)

The small-world coefficient is computed as a separate operation because it requires generating random reference networks and is computationally expensive. The function uses NetworkX's built-in `nx.sigma()` with reduced iteration parameters (`niter=5`, `nrand=2`) for practical computation times.

```python
def compute_sigma_only(sector: str, year_start: int,
                       year_end: int,
                       edge_types: list = None) -> dict:
    """Compute only the small-world coefficient (sigma) for a network."""
    global _analysis_start_time
    _analysis_start_time = int(time.time() * 1000)

    update_progress("Loading relationships", 5,
                    f"Fetching data for {sector}")
    relationships = fetch_relationships(
        sector, year_start, year_end, edge_types)

    update_progress("Building network graph", 15,
                    f"Found {len(relationships)} relationships")
    G = build_graph(relationships)

    if G.number_of_nodes() == 0:
        update_progress("Complete", 100, "No data available")
        clear_progress()
        return {"sigma": None, "error": "No network data available"}

    update_progress("Extracting largest component", 25,
                    "Preparing for sigma calculation")
    if nx.is_connected(G):
        G_lcc = G
    else:
        largest_cc = max(nx.connected_components(G), key=len)
        G_lcc = G.subgraph(largest_cc).copy()

    if G_lcc.number_of_nodes() < 4:
        update_progress("Complete", 100, "Network too small for sigma")
        clear_progress()
        return {"sigma": None,
                "error": "Network too small for sigma calculation"}

    sigma = None
    try:
        update_progress("Computing small-world coefficient", 30,
                        "Using nx.sigma(niter=5, nrand=2)")
        sigma = nx.sigma(G_lcc, niter=5, nrand=2, seed=None)
        update_progress("Complete", 100,
                        f"Sigma = {sigma:.4f}" if sigma else
                        "Sigma calculation complete")
    except Exception as e:
        update_progress("Complete", 100,
                        f"Sigma calculation failed: {str(e)}")
        print(f"Could not compute sigma: {e}", file=sys.stderr)

    clear_progress()
    return {"sigma": sigma}
```

### 1.12 Graph Visualization

The `render_base_network` function generates the core network visualization. It supports three coloring modes (by organization type, founding year, or community), optional "grey international" mode that mutes non-U.S. organizations, and an intelligent label placement system for the top 15 nodes by closeness centrality.

The layout uses the Graphviz `sfdp` (Scalable Force-Directed Placement) algorithm, which is well-suited for large networks. Conference edges are drawn as a bottom layer with reduced opacity, while other edge types are drawn on top with full opacity.

**Label placement algorithm**: When rank labels are enabled, the system employs an iterative collision-avoidance algorithm that:

1. Initializes labels at positions radiating outward from the centroid of labeled nodes
2. Checks for five types of collisions: label-label, label-node, line-label, line-line, and out-of-bounds
3. Iteratively repositions colliding labels by testing alternative angles and distances
4. Falls back to exhaustive search if incremental improvements stall
5. Tracks and restores the best solution found across all iterations

```python
def render_base_network(sector: str, year_start: int, year_end: int,
                        color_by: str = "type",
                        grey_international: bool = False,
                        edge_types: list = None,
                        include_legend: bool = True,
                        include_rank_labels: bool = False) -> tuple:
    """Render base network graph, returning PNG bytes and metadata.

    Args:
        include_legend: If True, draw the type/edge legend
        include_rank_labels: If True, draw numbered labels for top 15
                            closeness centrality nodes

    Returns:
        Tuple of (png_bytes, network_metrics, sorted_closeness,
                  node_type_counts, edge_type_counts)
    """
    plt.rcParams['font.family'] = 'sans-serif'
    plt.rcParams['font.size'] = 12

    relationships = fetch_relationships(
        sector, year_start, year_end, edge_types)
    G = build_graph(relationships)

    if G.number_of_nodes() == 0:
        return None, None, None, None, None

    fig, ax = plt.subplots(figsize=(14, 10))

    layout_algorithm = "sfdp (Graphviz)"
    pos = pygraphviz_layout(
        G, prog='sfdp', args=' -GK=3 -Grepulsiveforce=1.25')

    # Node coloring based on selected mode
    # ... (type, year, or community coloring logic)

    # Edge rendering with conference edges as bottom layer
    # ... (separated conference vs. other edges)

    # Intelligent rank label placement with collision avoidance
    # ... (iterative refinement algorithm)

    return (buffer.getvalue(), network_metrics, sorted_closeness,
            node_type_counts, edge_type_counts)
```

### 1.13 Enhanced Graph Rendering

The `render_graph_enhanced` function creates a composite image with the network graph on top and an information panel below. The panel includes:

- **Top 15 organizations** ranked by closeness centrality (displayed in two columns)
- **Network metrics** overlay (density, centralization, modularity, etc.)
- **Type legend** with color-coded organization types and relationship types with counts

```python
def render_graph_enhanced(sector: str, year_start: int, year_end: int,
                          color_by: str = "type",
                          grey_international: bool = False,
                          edge_types: list = None) -> bytes:
    """Render network graph as PNG with top 15 closeness centrality,
    network metrics, and type counts with colors.

    Uses composite approach: renders base network first, then embeds it
    in a taller canvas with info panel below.
    """
    import matplotlib.image as mpimg

    base_png, network_metrics, sorted_closeness, \
        node_type_counts, edge_type_counts = render_base_network(
            sector, year_start, year_end, color_by,
            grey_international, edge_types,
            include_legend=False, include_rank_labels=True)

    if base_png is None:
        # Return "No data available" placeholder image
        ...

    base_img = mpimg.imread(BytesIO(base_png))

    info_height_ratio = 0.22
    fig = plt.figure(
        figsize=(14, 10 * (1 + info_height_ratio)), dpi=150)
    gs = GridSpec(2, 1, figure=fig,
                  height_ratios=[1, info_height_ratio], hspace=0.02)

    # Network image subplot
    img_ax = fig.add_subplot(gs[0])
    img_ax.imshow(base_img)
    img_ax.axis('off')

    # Network metrics overlay
    # ... (positioned at top-left of the graph)

    # Information panel subplot
    info_ax = fig.add_subplot(gs[1])
    # ... (top 15 orgs, type legend, edge legend)

    return buffer.getvalue()
```

### 1.14 Community Graph Rendering

The community visualization variant replaces the closeness centrality ranking with a community-focused panel showing the top 5 organizations per community (ranked by degree centrality), color-coded to match the community colors in the graph. Network metrics are positioned at the right side of the graph.

```python
def render_graph_enhanced_community(sector: str, year_start: int,
                                    year_end: int,
                                    grey_international: bool = False,
                                    edge_types: list = None) -> bytes:
    """Render community graph V2 with top 5 organizations per community.

    This version:
    - No node labels on the graph
    - No legend on the graph
    - Bottom panel shows top 5 orgs per community, color-coded
    """
    # Renders base network in community coloring mode
    # Rebuilds graph to get community assignments
    # Creates composite image with community detail panel

    # Communities are laid out in a grid (max 4 columns)
    # Each community shows:
    #   - Community number with size
    #   - Top 5 organizations by degree centrality
    ...
```

### 1.15 Excel Export

Analysis results are exported to a formatted Excel workbook with two sheets: network-level metrics and node-level metrics. The export includes the sigma value if it has been computed.

```python
def export_to_excel(metrics: dict, sector: str,
                    year_start: int, year_end: int) -> bytes:
    """Export metrics to Excel file."""
    wb = openpyxl.Workbook()

    # Sheet 1: Network Metrics
    ws_network = wb.active
    ws_network.title = "Network Metrics"

    header_fill = PatternFill(start_color="4472C4",
                              end_color="4472C4", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    ws_network["A1"] = "Network Analysis Report"
    ws_network["A1"].font = Font(size=14, bold=True)
    ws_network["A2"] = f"Sector: {sector.replace('-', ' ').title()}"
    ws_network["A3"] = f"Time Range: {year_start} - {year_end}"

    metrics_map = [
        ("Number of Nodes", network_data.get("numNodes", 0)),
        ("Number of Edges", network_data.get("numEdges", 0)),
        ("Network Density", network_data.get("density", 0)),
        ("Degree Centralization", network_data.get("centralization", 0)),
        ("Modularity", network_data.get("modularity", 0)),
        ("Number of Communities", network_data.get("numCommunities", 0)),
        ("Connected Components", network_data.get("numComponents", 0)),
        ("Largest Cluster Size", network_data.get("largestClusterSize", 0)),
        ("Avg Shortest Path (LCC)", network_data.get("avgShortestPath", 0)),
        ("Avg Clustering Coefficient", network_data.get("avgClustering", 0)),
        ("Small-World Coefficient (Sigma)",
         sigma_value if sigma_value is not None else "N/A"),
    ]

    # Sheet 2: Node Metrics
    ws_nodes = wb.create_sheet("Node Metrics")
    headers = [
        "Organization", "Organization Type", "Degree Centrality",
        "Closeness Centrality", "Betweenness Centrality",
        "Eigenvector Centrality", "Clustering", "Community"
    ]
    # ... (populates rows with node-level data)

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer.getvalue()
```

### 1.16 Command-Line Interface

The module supports multiple CLI commands for direct invocation:

```python
def parse_edge_types(edge_types_str: str) -> list:
    """Parse comma-separated edge types string into list."""
    if not edge_types_str or edge_types_str == "all":
        return None
    if edge_types_str == "none":
        return []
    return [t.strip() for t in edge_types_str.split(",") if t.strip()]

def main():
    """CLI entry point for testing."""
    if len(sys.argv) < 2:
        print("Usage: python network_analysis.py <command> [args]")
        print("Commands: analyze, sigma, export, render, render_enhanced")
        sys.exit(1)

    command = sys.argv[1]

    if command == "analyze":
        # Runs full analysis (excluding sigma)
        # Args: sector, year_start, year_end, edge_types, job_id
        ...

    elif command == "sigma":
        # Runs sigma calculation only
        # Args: sector, year_start, year_end, edge_types, job_id
        ...

    elif command == "export":
        # Generates Excel export
        ...

    elif command == "render":
        # Renders basic graph visualization
        ...

    elif command == "render_enhanced":
        # Renders enhanced graph with info panel
        # Automatically selects community variant when color_by="community"
        ...

if __name__ == "__main__":
    main()
```

---

## 2. Data Enrichment Pipeline

The enrichment pipeline automates the process of gathering structured information about organizations from multiple sources: search engines, Wikidata, official websites, and LLM-based extraction.

### 2.1 Pipeline Entry Point (`script/pipeline/main.py`)

The entry point provides three modes of operation: running the enrichment pipeline, displaying statistics, and resetting stuck jobs.

```python
#!/usr/bin/env python3
"""
OrgData Refinery - Enrichment Pipeline Entry Point

Usage:
    python main.py                  # Process all pending organizations
    python main.py --max 10         # Process up to 10 organizations
    python main.py --stats          # Show current pipeline statistics
    python main.py --reset          # Reset enriching orgs back to pending
"""

import sys
import argparse
import json
from db import get_pipeline_stats, reset_enriching_to_pending
from orchestrator import run_pipeline

def show_stats():
    stats = get_pipeline_stats()
    print("\n=== Pipeline Statistics ===")
    print(f"Total Organizations: {stats.get('total', 0)}")
    print(f"  Pending:      {stats.get('pending', 0)}")
    print(f"  Enriching:    {stats.get('enriching', 0)}")
    print(f"  Verified:     {stats.get('verified', 0)}")
    print(f"  Review Needed: {stats.get('review_needed', 0)}")
    print(f"  Failed:       {stats.get('failed', 0)}")
    print("===========================\n")

def main():
    parser = argparse.ArgumentParser(
        description="OrgData Refinery Enrichment Pipeline")
    parser.add_argument("--max", type=int,
                        help="Maximum number of organizations to process")
    parser.add_argument("--stats", action="store_true",
                        help="Show pipeline statistics")
    parser.add_argument("--reset", action="store_true",
                        help="Reset stuck enriching orgs to pending")

    args = parser.parse_args()

    if args.stats:
        show_stats()
        return

    if args.reset:
        count = reset_enriching_to_pending()
        print(f"Reset {count} organizations from 'enriching' to 'pending'")
        return

    print("Starting OrgData Refinery Enrichment Pipeline...")
    show_stats()

    result = run_pipeline(max_orgs=args.max)

    print("\n=== Pipeline Complete ===")
    print(f"Processed: {result['total_processed']}")
    print(f"Success:   {result['success']}")
    print(f"Failed:    {result['failed']}")

    show_stats()

if __name__ == "__main__":
    main()
```

### 2.2 Database Operations (`script/pipeline/db.py`)

The database module provides CRUD operations for the enrichment pipeline using `psycopg2` with `RealDictCursor` for dictionary-style row access.

```python
import os
import psycopg2
from psycopg2.extras import RealDictCursor
from typing import Optional, Dict, Any, List

DATABASE_URL = os.environ.get("DATABASE_URL")

def get_connection():
    if not DATABASE_URL:
        raise ValueError("DATABASE_URL environment variable not set")
    return psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor)

def get_pending_organizations(limit: int = 25) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, name FROM organizations "
                "WHERE status = 'pending' ORDER BY name LIMIT %s",
                (limit,))
            return [dict(row) for row in cur.fetchall()]

def get_organizations_by_status(
        status: str, limit: int = 100) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM organizations "
                "WHERE status = %s ORDER BY name LIMIT %s",
                (status, limit))
            return [dict(row) for row in cur.fetchall()]

def update_organization_status(org_id: str, status: str) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE organizations SET status = %s, "
                "last_updated = NOW() WHERE id = %s",
                (status, org_id))
        conn.commit()

def update_organization_enriched(
    org_id: str,
    country: Optional[str] = None,
    state: Optional[str] = None,
    hq_location: Optional[str] = None,
    founding_year: Optional[int] = None,
    employee_count: Optional[int] = None,
    org_type: Optional[str] = None,
    subtype: Optional[str] = None,
    parent_company: Optional[str] = None,
    confidence_score: float = 0.0,
    source: str = "Wikidata",
    status: str = "verified"
) -> None:
    """Update an organization with enriched data.

    Uses COALESCE to preserve existing values when new values are null.
    """
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                UPDATE organizations SET
                    country = COALESCE(%s, country),
                    state = COALESCE(%s, state),
                    hq_location = COALESCE(%s, hq_location),
                    founding_year = COALESCE(%s, founding_year),
                    employee_count = COALESCE(%s, employee_count),
                    type = COALESCE(%s, type),
                    subtype = COALESCE(%s, subtype),
                    parent_company = COALESCE(%s, parent_company),
                    confidence_score = %s,
                    source = %s,
                    status = %s,
                    last_updated = NOW()
                WHERE id = %s
            """, (country, state, hq_location, founding_year,
                  employee_count, org_type, subtype, parent_company,
                  confidence_score, source, status, org_id))
        conn.commit()

def get_pipeline_stats() -> Dict[str, int]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    COUNT(*) FILTER (WHERE status = 'pending') as pending,
                    COUNT(*) FILTER (WHERE status = 'enriching') as enriching,
                    COUNT(*) FILTER (WHERE status = 'verified') as verified,
                    COUNT(*) FILTER (
                        WHERE status = 'review_needed') as review_needed,
                    COUNT(*) FILTER (WHERE status = 'failed') as failed,
                    COUNT(*) as total
                FROM organizations
            """)
            row = cur.fetchone()
            return dict(row) if row else {}

def reset_enriching_to_pending() -> int:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE organizations SET status = 'pending' "
                "WHERE status = 'enriching'")
            count = cur.rowcount
        conn.commit()
        return count
```

### 2.3 Pipeline Orchestrator (`script/pipeline/orchestrator.py`)

The orchestrator manages the enrichment workflow using a multi-threaded batch processing model. It coordinates between search, scraping, and LLM extraction stages.

**Confidence thresholds** determine the final status of each organization:
- Score >= 0.8: `verified`
- Score >= 0.5: `review_needed`
- Score < 0.5: `failed`

```python
import time
import json
import sys
from typing import Optional
from concurrent.futures import ThreadPoolExecutor, as_completed

from db import (
    get_pending_organizations, update_organization_status,
    update_organization_enriched, get_pipeline_stats,
    reset_enriching_to_pending
)
from serp import (search_organization, search_wikidata,
                  extract_official_website)
from scraper import (scrape_webpage, scrape_wikidata_entity,
                     resolve_wikidata_entity)
from llm import extract_organization_data

BATCH_SIZE = 25
MAX_WORKERS = 3
CONFIDENCE_VERIFIED = 0.8
CONFIDENCE_REVIEW = 0.5

def log_progress(message: str, org_id: Optional[str] = None,
                 org_name: Optional[str] = None):
    data = {
        "type": "progress",
        "message": message,
        "org_id": org_id,
        "org_name": org_name,
        "timestamp": time.time()
    }
    print(json.dumps(data), flush=True)

def enrich_organization(org_id: str, org_name: str) -> bool:
    """Enrich a single organization through the multi-source pipeline.

    Pipeline stages:
    1. Search for the organization via SerpAPI (Google)
    2. Search for Wikidata entity and fetch structured data
    3. Scrape official website if found
    4. Use LLM to extract structured fields from all collected data
    5. Update database with enriched data and confidence score
    """
    try:
        update_organization_status(org_id, "enriching")
        log_progress(f"Starting enrichment", org_id, org_name)

        search_results = None
        wikidata_content = None
        webpage_content = None

        # Stage 1: Google search
        try:
            search_results = search_organization(org_name)
            time.sleep(0.5)
        except Exception as e:
            log_progress(f"Search failed: {e}", org_id, org_name)

        # Stage 2: Wikidata lookup
        try:
            wikidata_search = search_wikidata(org_name)
            if wikidata_search and wikidata_search.get("wikidata_url"):
                wikidata_content = scrape_wikidata_entity(
                    wikidata_search["wikidata_url"])
                if wikidata_content:
                    if wikidata_content.get("country"):
                        resolved = resolve_wikidata_entity(
                            wikidata_content["country"])
                        if resolved:
                            wikidata_content["country_name"] = resolved
                    if wikidata_content.get("headquarters"):
                        resolved = resolve_wikidata_entity(
                            wikidata_content["headquarters"])
                        if resolved:
                            wikidata_content["headquarters_name"] = resolved
            time.sleep(0.3)
        except Exception as e:
            log_progress(f"Wikidata lookup failed: {e}", org_id, org_name)

        # Stage 3: Official website scraping
        if search_results:
            try:
                official_url = extract_official_website(search_results)
                if official_url:
                    webpage_content = scrape_webpage(official_url)
            except Exception as e:
                log_progress(f"Web scraping failed: {e}", org_id, org_name)

        # Stage 4: LLM extraction
        extracted = extract_organization_data(
            org_name,
            webpage_content=webpage_content,
            wikidata_content=wikidata_content,
            search_results=search_results)

        if not extracted:
            update_organization_status(org_id, "failed")
            return False

        # Stage 5: Confidence-based status assignment
        confidence = extracted.get("confidenceScore", 0)
        if confidence >= CONFIDENCE_VERIFIED:
            status = "verified"
        elif confidence >= CONFIDENCE_REVIEW:
            status = "review_needed"
        else:
            status = "failed"

        source = ("Wikidata" if wikidata_content else
                  ("Official Site" if webpage_content else "Manual"))

        update_organization_enriched(
            org_id=org_id,
            country=extracted.get("country"),
            state=extracted.get("state"),
            hq_location=extracted.get("hqLocation"),
            founding_year=extracted.get("foundingYear"),
            employee_count=extracted.get("employeeCount"),
            org_type=extracted.get("type"),
            subtype=extracted.get("subtype"),
            parent_company=extracted.get("parentCompany"),
            confidence_score=confidence,
            source=source,
            status=status)

        log_progress(
            f"Enriched with confidence {confidence:.2f} -> {status}",
            org_id, org_name)
        return True

    except Exception as e:
        log_progress(f"Error: {e}", org_id, org_name)
        update_organization_status(org_id, "failed")
        return False

def process_batch(batch: list) -> dict:
    """Process a batch of organizations using thread pool."""
    results = {"success": 0, "failed": 0}

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = {
            executor.submit(enrich_organization, org["id"], org["name"]): org
            for org in batch
        }
        for future in as_completed(futures):
            org = futures[future]
            try:
                success = future.result()
                if success:
                    results["success"] += 1
                else:
                    results["failed"] += 1
            except Exception as e:
                log_progress(f"Thread error: {e}", org["id"], org["name"])
                results["failed"] += 1

    return results

def run_pipeline(max_orgs: Optional[int] = None):
    """Run the enrichment pipeline, processing organizations in batches.

    Automatically resets any stuck 'enriching' organizations to 'pending'
    before starting.
    """
    log_progress("Pipeline starting")

    reset_count = reset_enriching_to_pending()
    if reset_count > 0:
        log_progress(
            f"Reset {reset_count} stuck enriching orgs to pending")

    total_processed = 0
    total_success = 0
    total_failed = 0

    while True:
        if max_orgs and total_processed >= max_orgs:
            break

        remaining = BATCH_SIZE
        if max_orgs:
            remaining = min(BATCH_SIZE, max_orgs - total_processed)

        batch = get_pending_organizations(limit=remaining)
        if not batch:
            log_progress("No more pending organizations")
            break

        log_progress(f"Processing batch of {len(batch)} organizations")
        results = process_batch(batch)

        total_processed += len(batch)
        total_success += results["success"]
        total_failed += results["failed"]

        log_progress(
            f"Batch complete: {results['success']} success, "
            f"{results['failed']} failed")
        time.sleep(1)

    log_progress(
        f"Pipeline complete: {total_processed} processed, "
        f"{total_success} success, {total_failed} failed")

    return {
        "total_processed": total_processed,
        "success": total_success,
        "failed": total_failed
    }
```

### 2.4 Web Scraper (`script/pipeline/scraper.py`)

The scraper module handles two types of web content retrieval: general webpage scraping and Wikidata entity data extraction via the Wikidata API.

```python
import requests
from bs4 import BeautifulSoup
from typing import Optional, Dict, Any
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                  "AppleWebKit/537.36 (KHTML, like Gecko) "
                  "Chrome/91.0.4472.124 Safari/537.36"
}

def scrape_webpage(url: str, timeout: int = 15) -> Optional[Dict[str, Any]]:
    """Scrape a webpage and extract structured text content.

    Removes navigation, scripts, and styling elements before extraction.
    Returns title, meta description, body text (truncated to 8000 chars),
    and about section text if found.
    """
    try:
        response = requests.get(url, headers=HEADERS, timeout=timeout,
                                allow_redirects=True)
        response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")

        for tag in soup(["script", "style", "nav", "header",
                         "footer", "aside"]):
            tag.decompose()

        title = soup.title.string if soup.title else ""

        meta_desc = ""
        meta_tag = soup.find("meta", attrs={"name": "description"})
        if meta_tag:
            meta_desc = meta_tag.get("content", "")

        body_text = soup.get_text(separator=" ", strip=True)
        body_text = re.sub(r'\s+', ' ', body_text)
        body_text = body_text[:8000]

        about_text = ""
        about_section = soup.find(
            ["section", "div"],
            {"class": re.compile(r"about|company|who-we-are", re.I)})
        if about_section:
            about_text = about_section.get_text(
                separator=" ", strip=True)[:2000]

        return {
            "url": url,
            "title": title,
            "meta_description": meta_desc,
            "body_text": body_text,
            "about_text": about_text
        }

    except requests.exceptions.RequestException as e:
        print(f"Failed to scrape {url}: {e}")
        return None
    except Exception as e:
        print(f"Error parsing {url}: {e}")
        return None

def scrape_wikidata_entity(
        wikidata_url: str) -> Optional[Dict[str, Any]]:
    """Fetch structured data from a Wikidata entity via the API.

    Extracts: label, description, country (P17), inception date (P571),
    headquarters (P159), employee count (P1128), parent organization (P749),
    industry (P452), and official website (P856).
    """
    try:
        entity_id = wikidata_url.split("/wiki/")[-1].split("?")[0]
        if not entity_id.startswith("Q"):
            return None

        api_url = (f"https://www.wikidata.org/wiki/Special:EntityData/"
                   f"{entity_id}.json")
        response = requests.get(api_url, headers=HEADERS, timeout=15)
        response.raise_for_status()

        data = response.json()
        entity = data.get("entities", {}).get(entity_id, {})
        claims = entity.get("claims", {})

        def get_claim_value(prop_id: str) -> Optional[str]:
            if prop_id in claims:
                claim = claims[prop_id][0]
                mainsnak = claim.get("mainsnak", {})
                datavalue = mainsnak.get("datavalue", {})
                value = datavalue.get("value")
                if isinstance(value, dict):
                    if "time" in value:
                        return value["time"][:5].lstrip("+")
                    if "amount" in value:
                        return value["amount"].lstrip("+")
                    if "id" in value:
                        return value["id"]
                return str(value) if value else None
            return None

        labels = entity.get("labels", {})
        label = labels.get("en", {}).get("value", "")
        descriptions = entity.get("descriptions", {})
        description = descriptions.get("en", {}).get("value", "")

        return {
            "entity_id": entity_id,
            "label": label,
            "description": description,
            "country": get_claim_value("P17"),
            "inception": get_claim_value("P571"),
            "headquarters": get_claim_value("P159"),
            "employees": get_claim_value("P1128"),
            "parent_org": get_claim_value("P749"),
            "industry": get_claim_value("P452"),
            "official_website": get_claim_value("P856")
        }

    except Exception as e:
        print(f"Failed to scrape Wikidata {wikidata_url}: {e}")
        return None

def resolve_wikidata_entity(entity_id: str) -> Optional[str]:
    """Resolve a Wikidata entity ID (e.g., Q30) to its English label
    (e.g., 'United States')."""
    if not entity_id or not entity_id.startswith("Q"):
        return None
    try:
        api_url = (f"https://www.wikidata.org/wiki/Special:EntityData/"
                   f"{entity_id}.json")
        response = requests.get(api_url, headers=HEADERS, timeout=10)
        response.raise_for_status()
        data = response.json()
        entity = data.get("entities", {}).get(entity_id, {})
        labels = entity.get("labels", {})
        return labels.get("en", {}).get("value")
    except Exception:
        return None
```

### 2.5 Search Engine Integration (`script/pipeline/serp.py`)

The search module uses SerpAPI to query Google for organization information and Wikidata entities. It includes retry logic with exponential backoff.

```python
import os
import requests
import time
from typing import Optional, Dict, Any, List

SERPAPI_KEY = os.environ.get("SERPAPI_API_KEY")
SERPAPI_URL = "https://serpapi.com/search"

def search_organization(org_name: str,
                        max_retries: int = 3) -> Optional[Dict[str, Any]]:
    """Search for an organization using Google via SerpAPI.

    Returns top 5 organic results and any Knowledge Graph data.
    Implements exponential backoff retry logic.
    """
    if not SERPAPI_KEY:
        raise ValueError("SERPAPI_API_KEY environment variable not set")

    params = {
        "engine": "google",
        "q": f"{org_name} company official website",
        "api_key": SERPAPI_KEY,
        "num": 5
    }

    for attempt in range(max_retries):
        try:
            response = requests.get(
                SERPAPI_URL, params=params, timeout=30)
            response.raise_for_status()
            data = response.json()

            organic_results = data.get("organic_results", [])
            if organic_results:
                return {
                    "results": organic_results[:5],
                    "knowledge_graph": data.get("knowledge_graph"),
                    "query": org_name
                }
            return None

        except requests.exceptions.RequestException as e:
            if attempt < max_retries - 1:
                wait_time = 2 ** attempt
                print(f"SerpAPI request failed, "
                      f"retrying in {wait_time}s: {e}")
                time.sleep(wait_time)
            else:
                raise

    return None

def search_wikidata(org_name: str) -> Optional[Dict[str, Any]]:
    """Search for a Wikidata entity for the given organization name.

    Uses a site-restricted Google search (site:wikidata.org) to find
    the most relevant Wikidata Q-item.
    """
    if not SERPAPI_KEY:
        raise ValueError("SERPAPI_API_KEY environment variable not set")

    params = {
        "engine": "google",
        "q": f"{org_name} site:wikidata.org",
        "api_key": SERPAPI_KEY,
        "num": 3
    }

    try:
        response = requests.get(
            SERPAPI_URL, params=params, timeout=30)
        response.raise_for_status()
        data = response.json()

        organic_results = data.get("organic_results", [])
        for result in organic_results:
            link = result.get("link", "")
            if "wikidata.org/wiki/Q" in link:
                return {
                    "wikidata_url": link,
                    "title": result.get("title", ""),
                    "snippet": result.get("snippet", "")
                }
        return None

    except requests.exceptions.RequestException as e:
        print(f"Wikidata search failed: {e}")
        return None

def extract_official_website(
        search_results: Dict[str, Any]) -> Optional[str]:
    """Extract the official website URL from search results.

    Prefers the Knowledge Graph website if available, otherwise uses
    the first organic result.
    """
    if not search_results:
        return None

    kg = search_results.get("knowledge_graph")
    if kg and kg.get("website"):
        return kg["website"]

    results = search_results.get("results", [])
    if results:
        return results[0].get("link")

    return None
```

### 2.6 LLM-Based Data Extraction (`script/pipeline/llm.py`)

The LLM module uses OpenAI's GPT-4o model to extract structured organization data from the combined context of Wikidata, web scraping, and search results. The model is configured with low temperature (0.1) for consistent, factual output and uses JSON mode for structured responses.

```python
import os
import json
from openai import OpenAI
from typing import Optional, Dict, Any

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")

def get_client() -> OpenAI:
    if not OPENAI_API_KEY:
        raise ValueError("OPENAI_API_KEY environment variable not set")
    return OpenAI(api_key=OPENAI_API_KEY)

EXTRACTION_PROMPT = """You are an expert at extracting structured
organization data from text.

Given the organization name and context information, extract the
following fields:
- country: The country where the organization is headquartered
- state: If in the USA, the state abbreviation (e.g., "CA", "NY")
- hqLocation: City and state/country of headquarters
- foundingYear: Year the organization was founded (integer)
- employeeCount: Approximate number of employees (integer)
- type: One of "Industry", "University/College", "Nonprofit", "Government"
- subtype: More specific category
- parentCompany: Name of parent company if subsidiary, otherwise null
- confidenceScore: Confidence in the extracted data (0.0 to 1.0)

Return a JSON object with these fields.

IMPORTANT:
- For confidenceScore, use 0.9+ if clear, reliable data found
- Use 0.7-0.89 if data is partial or from less authoritative sources
- Use below 0.7 if data is uncertain or mostly guessed
"""

def extract_organization_data(
    org_name: str,
    webpage_content: Optional[Dict[str, Any]] = None,
    wikidata_content: Optional[Dict[str, Any]] = None,
    search_results: Optional[Dict[str, Any]] = None
) -> Optional[Dict[str, Any]]:
    """Use GPT-4o to extract structured organization data from
    multi-source context.

    Assembles context from Wikidata, official website content, and
    Google Knowledge Graph, then prompts the LLM for structured
    extraction with confidence scoring.

    Post-processing validates:
    - Organization type against allowed categories
    - Founding year within reasonable range (1600-2025)
    - Employee count as positive integer
    - Confidence score clamped to [0.0, 1.0]
    """
    client = get_client()

    context_parts = [f"Organization Name: {org_name}"]

    if wikidata_content:
        context_parts.append(f"\n--- Wikidata Information ---")
        context_parts.append(
            f"Description: {wikidata_content.get('description', 'N/A')}")
        if wikidata_content.get('inception'):
            context_parts.append(
                f"Founded: {wikidata_content.get('inception')}")
        if wikidata_content.get('employees'):
            context_parts.append(
                f"Employees: {wikidata_content.get('employees')}")
        if wikidata_content.get('country'):
            context_parts.append(
                f"Country Entity: {wikidata_content.get('country')}")
        if wikidata_content.get('headquarters'):
            context_parts.append(
                f"HQ Entity: {wikidata_content.get('headquarters')}")
        if wikidata_content.get('parent_org'):
            context_parts.append(
                f"Parent Org Entity: {wikidata_content.get('parent_org')}")
        if wikidata_content.get('industry'):
            context_parts.append(
                f"Industry Entity: {wikidata_content.get('industry')}")

    if webpage_content:
        context_parts.append(f"\n--- Official Website Content ---")
        context_parts.append(
            f"Title: {webpage_content.get('title', 'N/A')}")
        context_parts.append(
            f"Description: "
            f"{webpage_content.get('meta_description', 'N/A')}")
        about_text = webpage_content.get('about_text')
        if about_text:
            context_parts.append(f"About Section: {about_text[:1500]}")
        else:
            context_parts.append(
                f"Page Content: "
                f"{webpage_content.get('body_text', '')[:2000]}")

    if search_results:
        kg = search_results.get("knowledge_graph")
        if kg:
            context_parts.append(f"\n--- Knowledge Graph ---")
            context_parts.append(
                f"Title: {kg.get('title', 'N/A')}")
            context_parts.append(
                f"Type: {kg.get('type', 'N/A')}")
            if kg.get('description'):
                context_parts.append(
                    f"Description: {kg.get('description')}")

    context = "\n".join(context_parts)

    try:
        response = client.chat.completions.create(
            model="gpt-4o",
            messages=[
                {"role": "system", "content": EXTRACTION_PROMPT},
                {"role": "user", "content": context}
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=500)

        result_text = response.choices[0].message.content
        if not result_text:
            return None
        result = json.loads(result_text)

        # Post-processing: validate organization type
        valid_types = [
            "Industry", "University/College", "Nonprofit", "Government"]
        if result.get("type") and result["type"] not in valid_types:
            if ("university" in result["type"].lower() or
                    "college" in result["type"].lower()):
                result["type"] = "University/College"
            elif ("nonprofit" in result["type"].lower() or
                  "non-profit" in result["type"].lower()):
                result["type"] = "Nonprofit"
            elif "government" in result["type"].lower():
                result["type"] = "Government"
            else:
                result["type"] = "Industry"

        # Validate founding year
        if result.get("foundingYear"):
            try:
                year = int(str(result["foundingYear"])[:4])
                if 1600 <= year <= 2025:
                    result["foundingYear"] = year
                else:
                    result["foundingYear"] = None
            except (ValueError, TypeError):
                result["foundingYear"] = None

        # Validate employee count
        if result.get("employeeCount"):
            try:
                count = int(float(
                    str(result["employeeCount"]).replace(",", "")))
                if count > 0:
                    result["employeeCount"] = count
                else:
                    result["employeeCount"] = None
            except (ValueError, TypeError):
                result["employeeCount"] = None

        # Clamp confidence score
        if result.get("confidenceScore"):
            try:
                score = float(result["confidenceScore"])
                result["confidenceScore"] = max(0.0, min(1.0, score))
            except (ValueError, TypeError):
                result["confidenceScore"] = 0.5
        else:
            result["confidenceScore"] = 0.5

        return result

    except Exception as e:
        print(f"LLM extraction failed for {org_name}: {e}")
        return None
```

---

## Summary of Key Libraries and Technologies

| Component | Library | Purpose |
|-----------|---------|---------|
| Graph Analysis | NetworkX 3.x | Network construction, metrics, community detection |
| Graph Layout | PyGraphviz (sfdp) | Force-directed graph layout |
| Visualization | Matplotlib | Publication-quality graph rendering |
| Database | PostgreSQL + psycopg2 | Data storage and retrieval |
| Excel Export | openpyxl | Formatted spreadsheet generation |
| Web Scraping | requests + BeautifulSoup | Webpage content extraction |
| Structured Data | Wikidata API | Entity resolution and structured facts |
| Search | SerpAPI (Google) | Organization search and discovery |
| LLM Extraction | OpenAI GPT-4o | Structured data extraction from text |
| Concurrency | concurrent.futures | Multi-threaded batch processing |

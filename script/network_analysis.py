#!/usr/bin/env python3
"""
NetworkX-based network analysis API for OrgData Refinery.
Computes network metrics, exports results to Excel, and generates graph visualizations.
"""

import json
import sys
import os
import base64
import math
import tempfile
from io import BytesIO

# Progress tracking - job-specific file path
import time

# Global start timestamp and job ID for current analysis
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
    """Write progress update to a job-specific JSON file for the frontend to poll."""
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

# Node type colors (Wong colorblind-friendly palette)
type_colors = {
    "Industry": "#0072B2",  # Blue
    "University/College": "#CC79A7",  # Pink/Purple
    "Nonprofit": "#F0E442",  # Yellow
    "Government": "#E69F00",  # Orange
    "Unknown": "#009E73",  # Green
}

# Edge colors with balanced saturation (all ~60% lightness, similar saturation)
edge_type_colors = {
    "Conference": "#B6B6B6",  # Neutral gray - subtle for most common edges
    "Membership": "#6FAED6",  # Muted blue
    "Article": "#C87832",  # Muted orange
    "Grant": "#78C49C",  # Muted green
    "Multiple": "#B982B9",  # Muted magenta
}

INTERNATIONAL_GREY = "#9CA3AF"

USA_COUNTRY_VARIANTS = {
    "usa", "us", "u.s.", "u.s.a.", "united states", "united states of america",
    "america", "the united states", "the united states of america"
}


def is_usa_country(country: str) -> bool:
    """Check if a country string represents the USA."""
    if not country:
        return True
    return country.lower().strip() in USA_COUNTRY_VARIANTS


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


def fetch_relationships_from_db(sector: str,
                                year_start: int,
                                year_end: int,
                                edge_types: list = None):
    """Fetch relationships from database filtered by sector, year range, and optionally edge types."""
    if edge_types is not None and len(edge_types) == 0:
        return []

    conn = get_db_connection()
    if not conn:
        return []

    try:
        cursor = conn.cursor()
        if edge_types and len(edge_types) > 0:
            placeholders = ",".join(["%s"] * len(edge_types))
            cursor.execute(
                f"""
                SELECT source_org, target_org, type, year, "group", source
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s AND type IN ({placeholders})
            """, (sector, year_start, year_end, *edge_types))
        else:
            cursor.execute(
                """
                SELECT source_org, target_org, type, year, "group", source
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s
            """, (sector, year_start, year_end))
        rows = cursor.fetchall()

        relationships = []
        for row in rows:
            source_org, target_org, rel_type, year, group, source_name = row
            relationships.append({
                "source":
                source_org.strip() if source_org else source_org,
                "target":
                target_org.strip() if target_org else target_org,
                "type":
                rel_type,
                "year":
                year,
                "group":
                group,
                "source_name":
                source_name,
            })
        return relationships
    except Exception as e:
        print(f"Error fetching relationships: {e}", file=sys.stderr)
        return []
    finally:
        conn.close()


def fetch_relationships(sector: str,
                        year_start: int,
                        year_end: int,
                        edge_types: list = None):
    """Fetch relationships - tries database first, falls back to mock data."""
    if edge_types is not None and len(edge_types) == 0:
        return []

    db_relationships = fetch_relationships_from_db(sector, year_start,
                                                   year_end, edge_types)
    if db_relationships:
        return db_relationships

    mock_relationships = [
        {
            "source": "3M",
            "target": "Auburn University",
            "type": "Conference",
            "year": 2023,
            "group": "e-textiles"
        },
        {
            "source": "AiQ Smart Clothing",
            "target": "Arizona State University",
            "type": "Grant",
            "year": 2022,
            "group": "e-textiles"
        },
        {
            "source": "Agilent Technologies",
            "target": "Ball State University",
            "type": "Conference",
            "year": 2023,
            "group": "e-textiles"
        },
        {
            "source": "Alexium International",
            "target": "AFFOA",
            "type": "Membership",
            "year": 2021,
            "group": "e-textiles"
        },
        {
            "source": "Abacus Technology",
            "target": "ARM Institute",
            "type": "Grant",
            "year": 2020,
            "group": "e-textiles"
        },
        {
            "source": "Auburn University",
            "target": "AFFOA",
            "type": "Membership",
            "year": 2022,
            "group": "e-textiles"
        },
        {
            "source": "AiQ Smart Clothing",
            "target": "3M",
            "type": "Article",
            "year": 2023,
            "group": "e-textiles"
        },
        {
            "source": "16Lab",
            "target": "Aarhus University",
            "type": "Article",
            "year": 2021,
            "group": "e-textiles"
        },
        {
            "source": "Accenture Labs",
            "target": "Appalachian State University",
            "type": "Conference",
            "year": 2022,
            "group": "e-textiles"
        },
        {
            "source": "Adidas",
            "target": "Better Cotton Initiative",
            "type": "Membership",
            "year": 2022,
            "group": "sustainable"
        },
        {
            "source": "Abercrombie & Fitch",
            "target": "AATCC",
            "type": "Conference",
            "year": 2021,
            "group": "sustainable"
        },
        {
            "source": "AB Lindex",
            "target": "Apparel Impact Institute",
            "type": "Membership",
            "year": 2020,
            "group": "sustainable"
        },
        {
            "source": "ARMEDANGELS",
            "target": "Aid by Trade Foundation",
            "type": "Grant",
            "year": 2021,
            "group": "sustainable"
        },
        {
            "source": "AGI Denim",
            "target": "Bremen Cotton Exchange",
            "type": "Membership",
            "year": 2023,
            "group": "sustainable"
        },
        {
            "source": "Acne Studios",
            "target": "Accelerating Circularity",
            "type": "Article",
            "year": 2022,
            "group": "sustainable"
        },
        {
            "source": "Adidas",
            "target": "Apparel Impact Institute",
            "type": "Membership",
            "year": 2023,
            "group": "sustainable"
        },
        {
            "source": "AllSaints Retail Ltd",
            "target": "Better Cotton Initiative",
            "type": "Grant",
            "year": 2020,
            "group": "sustainable"
        },
        {
            "source": "ABOUT YOU",
            "target": "American Sustainable Business Council",
            "type": "Membership",
            "year": 2019,
            "group": "sustainable"
        },
        {
            "source": "AB Lindex",
            "target": "ABRAPA",
            "type": "Conference",
            "year": 2021,
            "group": "sustainable"
        },
    ]

    filtered = [
        r for r in mock_relationships
        if r["group"] == sector and year_start <= r["year"] <= year_end
    ]

    if edge_types and len(edge_types) > 0:
        filtered = [r for r in filtered if r["type"] in edge_types]

    return filtered


def get_node_attributes():
    """Get node attributes - tries database first, falls back to mock data."""
    db_orgs = fetch_organizations_from_db()
    if db_orgs:
        return db_orgs

    mock_node_attributes = {
        "3M": {
            "type": "Industry",
            "year_founded": 1902,
            "country": "United States"
        },
        "16Lab": {
            "type": "Industry",
            "year_founded": 2010,
            "country": "USA"
        },
        "AiQ Smart Clothing": {
            "type": "Industry",
            "year_founded": 2010,
            "country": "Taiwan"
        },
        "Agilent Technologies": {
            "type": "Industry",
            "year_founded": 1999,
            "country": "United States"
        },
        "Alexium International": {
            "type": "Industry",
            "year_founded": 2005,
            "country": "United States"
        },
        "Abacus Technology": {
            "type": "Industry",
            "year_founded": 1983,
            "country": "United States"
        },
        "Accenture Labs": {
            "type": "Industry",
            "year_founded": 2001,
            "country": "Ireland"
        },
        "Auburn University": {
            "type": "University/College",
            "year_founded": 1856,
            "country": "United States"
        },
        "Arizona State University": {
            "type": "University/College",
            "year_founded": 1885,
            "country": "United States"
        },
        "Ball State University": {
            "type": "University/College",
            "year_founded": 1918,
            "country": "United States"
        },
        "Aarhus University": {
            "type": "University/College",
            "year_founded": 1928,
            "country": "Denmark"
        },
        "Appalachian State University": {
            "type": "University/College",
            "year_founded": 1899,
            "country": "United States"
        },
        "AFFOA": {
            "type": "Nonprofit",
            "year_founded": 2016,
            "country": "United States"
        },
        "ARM Institute": {
            "type": "Nonprofit",
            "year_founded": 1929,
            "country": "United States"
        },
        "Adidas": {
            "type": "Industry",
            "year_founded": 1924,
            "country": "Germany"
        },
        "Better Cotton Initiative": {
            "type": "Nonprofit",
            "year_founded": 2005,
            "country": "Switzerland"
        },
        "Abercrombie & Fitch": {
            "type": "Industry",
            "year_founded": 1892,
            "country": "United States"
        },
        "AATCC": {
            "type": "Nonprofit",
            "year_founded": 1921,
            "country": "United States"
        },
        "AB Lindex": {
            "type": "Industry",
            "year_founded": 1954,
            "country": "Sweden"
        },
        "Apparel Impact Institute": {
            "type": "Nonprofit",
            "year_founded": 2017,
            "country": "United States"
        },
        "ARMEDANGELS": {
            "type": "Industry",
            "year_founded": 2007,
            "country": "Germany"
        },
        "Aid by Trade Foundation": {
            "type": "Nonprofit",
            "year_founded": 2005,
            "country": "Germany"
        },
        "AGI Denim": {
            "type": "Industry",
            "year_founded": 1993,
            "country": "Pakistan"
        },
        "Bremen Cotton Exchange": {
            "type": "Nonprofit",
            "year_founded": 1875,
            "country": "Germany"
        },
        "Acne Studios": {
            "type": "Industry",
            "year_founded": 1996,
            "country": "Sweden"
        },
        "Accelerating Circularity": {
            "type": "Nonprofit",
            "year_founded": 2020,
            "country": "United States"
        },
        "AllSaints Retail Ltd": {
            "type": "Industry",
            "year_founded": 1994,
            "country": "United Kingdom"
        },
        "ABOUT YOU": {
            "type": "Industry",
            "year_founded": 2014,
            "country": "Germany"
        },
        "American Sustainable Business Council": {
            "type": "Nonprofit",
            "year_founded": 2009,
            "country": "United States"
        },
        "ABRAPA": {
            "type": "Nonprofit",
            "year_founded": 1999,
            "country": "Brazil"
        },
    }
    return {k.lower(): v for k, v in mock_node_attributes.items()}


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
        G.add_edge(source,
                   target,
                   type=edge_type,
                   source_names=info["source_names"])

    for node in G.nodes():
        if not node or not node.strip():
            G.nodes[node].update({
                "type": "Unknown",
                "year_founded": 2000,
                "country": "USA"
            })
            continue
        lookup_key = node.strip().lower()
        attrs = node_attributes.get(lookup_key, {
            "type": "Unknown",
            "year_founded": 2000,
            "country": "USA"
        })
        G.nodes[node].update(attrs)
    return G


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
    """Generate visually distinct colors for communities based on their size.
    
    Larger communities get vibrant colors (blue, red, green, etc.).
    Smaller communities get neutral/muted colors (brown, tan, olive, gray, etc.).
    Community 1 (index 0) always gets blue.
    
    Returns a dict mapping community_id -> hex color.
    """
    if not node_community:
        return {}

    community_sizes = {}
    for node, comm_id in node_community.items():
        community_sizes[comm_id] = community_sizes.get(comm_id, 0) + 1

    sorted_by_size = sorted(community_sizes.items(),
                            key=lambda x: x[1],
                            reverse=True)

    vibrant_colors = [
        "#0072B2",
        "#CC79A7",
        "#F0E442",
        "#E69F00",
        "#CC3D3D",
        "#009E73",
        "#C87832",
        "#9269c2",
        "#78C49C",
        "#B982B9",
        "#B6B6B6",
        "#6FAED6",
    ]

    neutral_colors = [
        "#8B7355",
        "#A0522D",
        "#8B8378",
        "#6B5B4F",
        "#9E8B7D",
        "#7A6A5B",
        "#BC8F8F",
        "#8B8682",
        "#D2B48C",
        "#8B7D6B",
        "#A39480",
        "#CD853F",
        "#7B7975",
        "#B8A590",
        "#9C8878",
        "#A69080",
        "#7E7266",
        "#C4A882",
        "#857B6F",
        "#B5A898",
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
                    color = c
                    used_colors.add(color)
                    community_colors[comm_id] = color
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


def compute_network_metrics(G: nx.Graph,
                            include_sigma: bool = True,
                            track_progress: bool = True) -> dict:
    """Compute network-level metrics with progress tracking."""

    def maybe_progress(step, pct, detail=""):
        if track_progress:
            update_progress(step, pct, detail)

    n = G.number_of_nodes()

    if n == 0:
        return {
            "density": 0,
            "centralization": 0,
            "modularity": 0,
            "numCommunities": 0,
            "numComponents": 0,
            "numNodes": 0,
            "numEdges": 0,
            "largestClusterSize": 0,
            "avgShortestPath": 0,
            "avgClustering": 0,
            "sigma": None,
        }

    # Step 1: Network Density (5%)
    maybe_progress("Calculating network density", 5, f"Analyzing {n} nodes")
    density = nx.density(G)

    # Step 2: Centralization (10%)
    maybe_progress("Calculating degree centralization", 10)
    degrees = dict(G.degree())
    max_degree = max(degrees.values()) if degrees else 0
    if n > 2:
        sum_diff = sum(max_degree - d for d in degrees.values())
        centralization = sum_diff / ((n - 1) * (n - 2))
    else:
        centralization = 0

    # Step 3: Community Detection (20%)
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

    # Step 4: Connected Components (25%)
    maybe_progress("Finding connected components", 25)
    num_components = nx.number_connected_components(G)

    # Step 5: Largest Connected Cluster & Path Length (35%)
    maybe_progress("Computing shortest paths", 35, "Analyzing largest cluster")
    G_lcc = None
    try:
        largest_cc = max(nx.connected_components(G), key=len)
        largest_cluster_size = len(largest_cc)
        G_lcc = G.subgraph(largest_cc)

        # Average Shortest Path Length (for LCC only, since it requires connectivity)
        if largest_cluster_size > 1:
            maybe_progress("Computing average path length", 40,
                           f"LCC has {largest_cluster_size} nodes")
            avg_shortest_path = nx.average_shortest_path_length(G_lcc)
        else:
            avg_shortest_path = 0
    except:
        largest_cluster_size = 0
        avg_shortest_path = 0

    # Step 6: Clustering Coefficient (45%)
    maybe_progress("Calculating clustering coefficient", 45)
    try:
        avg_clustering = nx.average_clustering(G)
    except:
        avg_clustering = 0

    # Step 7: Small-World Coefficient (Sigma) - 50% to 95%
    # sigma > 1 indicates small-world properties (high clustering + short paths)
    # Only compute for connected graphs with sufficient size
    # Uses nx.sigma() with degree-preserving random graphs (nx.random_reference internally)
    sigma = None
    try:
        if not include_sigma:
            maybe_progress("Skipping small-world coefficient", 92,
                           "Sigma calculation disabled")
        elif largest_cluster_size >= 10 and G_lcc is not None:
            maybe_progress(
                "Computing small-world coefficient", 50,
                "Using nx.sigma(niter=50, nrand=5) - this may take a few minutes"
            )

            # Use NetworkX's sigma function with reduced parameters for faster computation
            sigma = nx.sigma(G_lcc, niter=50, nrand=5, seed=None)

            maybe_progress("Computing small-world coefficient", 92,
                           "Sigma calculation complete")
        else:
            maybe_progress("Computing small-world coefficient", 92,
                           "Skipping (cluster too small)")
    except Exception as e:
        print(f"Could not compute sigma: {e}", file=sys.stderr)
        sigma = None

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
        "sigma": sigma,
    }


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
            "node":
            node,
            "type":
            node_type,
            "degreeCentrality":
            degree_cent.get(node, 0),
            "closenessCentrality":
            closeness_cent.get(node, 0),
            "betweennessCentrality":
            betweenness_cent.get(node, 0),
            "eigenvectorCentrality":
            eigenvector_cent.get(node, 0),
            "clustering":
            clustering_coef.get(node, 0),
            "community":
            node_community.get(node, 0) + 1,
        })

    node_metrics.sort(key=lambda x: x["degreeCentrality"], reverse=True)

    return node_metrics


def compute_community_details(G: nx.Graph) -> list:
    """Compute detailed information about each community."""
    import re

    if G.number_of_nodes() == 0:
        return []

    # Get community assignments
    node_community = get_communities(G)

    # Get degree centrality for finding key nodes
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

        # Sort actor types by count descending
        sorted_actor_types = sorted(actor_types.items(), key=lambda x: -x[1])

        # 2. Find primary connection sources (use specific event names, strip years)
        connection_sources = {}
        for u, v, data in G.edges(data=True):
            # Only count edges where both nodes are in this community
            if node_community.get(u) == comm_id and node_community.get(
                    v) == comm_id:
                source_names = data.get("source_names", [])
                if source_names:
                    # Use specific source names (e.g., "ITAA 2023", "ATA 2019")
                    for source_name in source_names:
                        if source_name:
                            # Strip year suffix (e.g., "ITAA 2023" -> "ITAA")
                            base_name = re.sub(r'\s*\d{4}$', '',
                                               source_name).strip()
                            if base_name:
                                connection_sources[
                                    base_name] = connection_sources.get(
                                        base_name, 0) + 1
                else:
                    # Fallback to edge type if no source names
                    edge_type = data.get("type", "Unknown")
                    connection_sources[edge_type] = connection_sources.get(
                        edge_type, 0) + 1

        # Sort connection sources by count descending
        sorted_connections = sorted(connection_sources.items(),
                                    key=lambda x: -x[1])

        # 3. Find key nodes (top 3 by degree centrality within community)
        member_centrality = [(node, degree_cent.get(node, 0))
                             for node in members]
        member_centrality.sort(key=lambda x: -x[1])
        key_nodes = [{
            "name": node,
            "centrality": cent
        } for node, cent in member_centrality[:3]]

        # 4. Count internal vs external edges
        internal_edges = 0
        external_edges = 0
        for node in members:
            for neighbor in G.neighbors(node):
                if node_community.get(neighbor) == comm_id:
                    internal_edges += 1
                else:
                    external_edges += 1
        # Each internal edge is counted twice (once from each end), so divide by 2
        internal_edges = internal_edges // 2

        community_details.append({
            "communityId":
            comm_id + 1,  # 1-indexed for display
            "size":
            len(members),
            "actorTypes": [{
                "type": t,
                "count": c
            } for t, c in sorted_actor_types],
            "connectionSources": [{
                "source": s,
                "count": c
            } for s, c in sorted_connections],
            "keyNodes":
            key_nodes,
            "internalEdges":
            internal_edges,
            "externalEdges":
            external_edges,
        })

    # Sort by community size descending
    community_details.sort(key=lambda x: -x["size"])

    return community_details


def analyze_network(sector: str,
                    year_start: int,
                    year_end: int,
                    edge_types: list = None,
                    include_sigma: bool = True) -> dict:
    """Main analysis function with progress tracking."""
    global _analysis_start_time
    # Set start time for this analysis run
    _analysis_start_time = int(time.time() * 1000)
    # Initialize progress at start to clear any stale completed status
    update_progress("Starting analysis", 0, f"Preparing to analyze {sector}")
    update_progress("Loading relationships", 1, f"Fetching data for {sector}")
    relationships = fetch_relationships(sector, year_start, year_end,
                                        edge_types)

    update_progress("Building network graph", 3,
                    f"Found {len(relationships)} relationships")
    G = build_graph(relationships)

    # compute_network_metrics handles its own progress (5% to 95%)
    network_metrics = compute_network_metrics(G, include_sigma)

    update_progress("Computing node metrics", 96,
                    "Calculating centrality measures")
    node_metrics = compute_node_metrics(G)

    update_progress("Analyzing communities", 98, "Computing community details")
    community_details = compute_community_details(G)

    update_progress("Complete", 100, "Analysis finished")
    clear_progress()

    return {
        "networkLevel": network_metrics,
        "nodeLevel": node_metrics,
        "communityDetails": community_details,
    }


def compute_sigma_only(sector: str,
                       year_start: int,
                       year_end: int,
                       edge_types: list = None) -> dict:
    """Compute only the small-world coefficient (sigma) for a network."""
    global _analysis_start_time
    _analysis_start_time = int(time.time() * 1000)
    
    update_progress("Loading relationships", 5, f"Fetching data for {sector}")
    relationships = fetch_relationships(sector, year_start, year_end, edge_types)
    
    update_progress("Building network graph", 15, f"Found {len(relationships)} relationships")
    G = build_graph(relationships)
    
    if G.number_of_nodes() == 0:
        update_progress("Complete", 100, "No data available")
        clear_progress()
        return {"sigma": None, "error": "No network data available"}
    
    update_progress("Extracting largest component", 25, "Preparing for sigma calculation")
    if nx.is_connected(G):
        G_lcc = G
    else:
        largest_cc = max(nx.connected_components(G), key=len)
        G_lcc = G.subgraph(largest_cc).copy()
    
    if G_lcc.number_of_nodes() < 4:
        update_progress("Complete", 100, "Network too small for sigma")
        clear_progress()
        return {"sigma": None, "error": "Network too small for sigma calculation"}
    
    sigma = None
    try:
        update_progress("Computing small-world coefficient", 30,
                       "Using nx.sigma(niter=50, nrand=5) - this may take a few minutes")
        sigma = nx.sigma(G_lcc, niter=50, nrand=5, seed=None)
        update_progress("Complete", 100, f"Sigma = {sigma:.4f}" if sigma else "Sigma calculation complete")
    except Exception as e:
        update_progress("Complete", 100, f"Sigma calculation failed: {str(e)}")
        print(f"Could not compute sigma: {e}", file=sys.stderr)
    
    clear_progress()
    return {"sigma": sigma}


def render_graph(sector: str,
                 year_start: int,
                 year_end: int,
                 color_by: str = "type",
                 grey_international: bool = False,
                 edge_types: list = None) -> bytes:
    """Render network graph as PNG image with colored nodes."""
    plt.rcParams['font.family'] = 'sans-serif'
    plt.rcParams['font.size'] = 12

    relationships = fetch_relationships(sector, year_start, year_end,
                                        edge_types)
    G = build_graph(relationships)

    if G.number_of_nodes() == 0:
        fig, ax = plt.subplots(figsize=(10, 8))
        ax.text(0.5,
                0.5,
                "No data available for selected filters",
                ha='center',
                va='center',
                fontsize=14,
                color='gray')
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis('off')

        buffer = BytesIO()
        fig.savefig(buffer,
                    format='png',
                    dpi=150,
                    bbox_inches='tight',
                    facecolor='white',
                    edgecolor='none')
        plt.close(fig)
        buffer.seek(0)
        return buffer.getvalue()

    fig, ax = plt.subplots(figsize=(14, 10))

    # Use graphviz sfdp layout algorithm (good for large networks)
    layout_algorithm = "sfdp (Graphviz)"
    pos = pygraphviz_layout(G,
                            prog='sfdp',
                            args=' -GK=3 -Grepulsiveforce=1.25')

    node_colors = []
    legend_entries = {}

    if color_by == "type":
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                node_type = G.nodes[node].get("type", "Unknown")
                color = type_colors.get(node_type, type_colors["Unknown"])
                node_colors.append(color)
                if node_type not in legend_entries:
                    legend_entries[node_type] = color

        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY

    elif color_by == "year":
        years = [G.nodes[node].get("year_founded", 2000) for node in G.nodes()]
        min_year = min(years) if years else 1900
        max_year = max(years) if years else 2024
        year_range = max_year - min_year if max_year != min_year else 1

        cmap = cm.get_cmap('viridis')
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                year = G.nodes[node].get("year_founded", 2000)
                normalized = (year - min_year) / year_range
                node_colors.append(cmap(normalized))

        sm = plt.cm.ScalarMappable(cmap=cmap,
                                   norm=plt.Normalize(vmin=min_year,
                                                      vmax=max_year))
        sm.set_array([])
        cbar = plt.colorbar(sm, ax=ax, shrink=0.5, label='Year Founded')

    elif color_by == "community":
        node_community = get_communities(G)
        community_colors = generate_community_colors(node_community)

        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comm = node_community.get(node, 0)
                color = community_colors.get(comm, "#3B82F6")
                node_colors.append(color)
                comm_label = f"Community {comm + 1}"
                if comm_label not in legend_entries:
                    legend_entries[comm_label] = color

        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    else:
        node_colors = ["#3B82F6"] * G.number_of_nodes()

    # Separate edges into conference (bottom layer) and other (top layer)
    conference_edges = []
    conference_colors = []
    other_edges = []
    other_colors = []
    edge_legend_entries = {}

    # In community mode, use neutral gray for all edges
    NEUTRAL_EDGE_GRAY = "#9CA3AF"

    for u, v, data in G.edges(data=True):
        edge_type = data.get("type", "Unknown")
        if color_by == "community":
            color = NEUTRAL_EDGE_GRAY
        else:
            color = edge_type_colors.get(edge_type, "#CBD5E1")
            if edge_type not in edge_legend_entries:
                edge_legend_entries[edge_type] = color

        if edge_type == "Conference":
            conference_edges.append((u, v))
            conference_colors.append(color)
        else:
            other_edges.append((u, v))
            other_colors.append(color)

    # Draw conference edges first (bottom layer)
    if conference_edges:
        nx.draw_networkx_edges(G,
                               pos,
                               ax=ax,
                               edgelist=conference_edges,
                               edge_color=conference_colors,
                               width=1.5,
                               alpha=0.8)

    # Draw non-conference edges second (top layer) with full opacity
    if other_edges:
        nx.draw_networkx_edges(G,
                               pos,
                               ax=ax,
                               edgelist=other_edges,
                               edge_color=other_colors,
                               width=1.5,
                               alpha=1.0)

    nx.draw_networkx_nodes(G,
                           pos,
                           ax=ax,
                           node_color=node_colors,
                           node_size=200,
                           edgecolors='white',
                           linewidths=1)

    legend_handles = []

    if legend_entries and color_by != "year":
        if color_by == "community":
            sorted_entries = sorted(
                legend_entries.items(),
                key=lambda x: int(x[0].replace("Community ", ""))
                if x[0].startswith("Community ") else 999)
        else:
            sorted_entries = legend_entries.items()
        legend_handles.append(
            plt.Line2D([0], [0], color='none', label='Org Types:'))
        legend_handles.extend([
            plt.Line2D([0], [0],
                       marker='o',
                       color='w',
                       markerfacecolor=color,
                       markersize=8,
                       label=label) for label, color in sorted_entries
        ])

    if edge_legend_entries and color_by != "community":
        legend_handles.append(plt.Line2D([0], [0], color='none', label=''))
        legend_handles.append(
            plt.Line2D([0], [0], color='none', label='Edge Types:'))
        legend_handles.extend([
            plt.Line2D([0], [0], color=color, linewidth=2, label=label)
            for label, color in edge_legend_entries.items()
        ])

    sector_title = sector.replace("-", " ").title()
    intl_suffix = " (International: Grey)" if grey_international else ""
    num_nodes = G.number_of_nodes()
    num_edges = G.number_of_edges()

    # Count international nodes if grey_international is enabled
    if grey_international:
        num_intl = sum(
            1 for node in G.nodes()
            if not is_usa_country(G.nodes[node].get("country", "USA")))
        title_text = f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}\nNodes: {num_nodes}  |  Intl: {num_intl}  |  Edges: {num_edges}"
    else:
        title_text = f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}\nNodes: {num_nodes}  |  Edges: {num_edges}"
    ax.set_title(title_text, fontsize=16, fontweight='bold', pad=20)
    ax.axis('off')

    ax.text(0.98,
            0.02,
            f"Layout: {layout_algorithm}",
            transform=ax.transAxes,
            fontsize=12,
            verticalalignment='bottom',
            horizontalalignment='right',
            color='gray',
            style='italic',
            bbox=dict(boxstyle='round,pad=0.3',
                      facecolor='white',
                      alpha=0.7,
                      edgecolor='none'))

    plt.tight_layout()

    if legend_handles:
        fig.legend(handles=legend_handles,
                   loc='upper left',
                   bbox_to_anchor=(0.01, 0.965),
                   bbox_transform=fig.transFigure,
                   framealpha=0.5,
                   fontsize=10,
                   prop={'size': 10})

    buffer = BytesIO()
    fig.savefig(buffer,
                format='png',
                dpi=150,
                bbox_inches='tight',
                facecolor='white',
                edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()


def render_base_network(sector: str,
                        year_start: int,
                        year_end: int,
                        color_by: str = "type",
                        grey_international: bool = False,
                        edge_types: list = None,
                        include_legend: bool = True,
                        include_rank_labels: bool = False) -> tuple:
    """Render base network graph, returning PNG bytes and metadata.
    
    Args:
        include_legend: If True, draw the type/edge legend
        include_rank_labels: If True, draw numbered labels for top 15 closeness centrality nodes
    """
    plt.rcParams['font.family'] = 'sans-serif'
    plt.rcParams['font.size'] = 12

    relationships = fetch_relationships(sector, year_start, year_end,
                                        edge_types)
    G = build_graph(relationships)

    if G.number_of_nodes() == 0:
        return None, None, None, None, None

    fig, ax = plt.subplots(figsize=(14, 10))

    layout_algorithm = "sfdp (Graphviz)"
    pos = pygraphviz_layout(G,
                            prog='sfdp',
                            args=' -GK=3 -Grepulsiveforce=1.25')

    node_colors = []
    legend_entries = {}

    if color_by == "type":
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                node_type = G.nodes[node].get("type", "Unknown")
                color = type_colors.get(node_type, type_colors["Unknown"])
                node_colors.append(color)
                if node_type not in legend_entries:
                    legend_entries[node_type] = color

        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY

    elif color_by == "year":
        years = [G.nodes[node].get("year_founded", 2000) for node in G.nodes()]
        min_year = min(years) if years else 1900
        max_year = max(years) if years else 2024
        year_range = max_year - min_year if max_year != min_year else 1

        cmap = cm.get_cmap('viridis')
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                year = G.nodes[node].get("year_founded", 2000)
                normalized = (year - min_year) / year_range
                node_colors.append(cmap(normalized))

        sm = plt.cm.ScalarMappable(cmap=cmap,
                                   norm=plt.Normalize(vmin=min_year,
                                                      vmax=max_year))
        sm.set_array([])
        cbar = plt.colorbar(sm, ax=ax, shrink=0.5, label='Year Founded')

    elif color_by == "community":
        node_community = get_communities(G)
        community_colors = generate_community_colors(node_community)

        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)

            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comm = node_community.get(node, 0)
                color = community_colors.get(comm, "#3B82F6")
                node_colors.append(color)
                comm_label = f"Community {comm + 1}"
                if comm_label not in legend_entries:
                    legend_entries[comm_label] = color

        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    else:
        node_colors = ["#3B82F6"] * G.number_of_nodes()

    conference_edges = []
    conference_colors = []
    other_edges = []
    other_colors = []
    edge_legend_entries = {}

    # In community mode, use neutral gray for all edges
    NEUTRAL_EDGE_GRAY = "#9CA3AF"

    for u, v, data in G.edges(data=True):
        edge_type = data.get("type", "Unknown")
        if color_by == "community":
            color = NEUTRAL_EDGE_GRAY
        else:
            color = edge_type_colors.get(edge_type, "#CBD5E1")
            if edge_type not in edge_legend_entries:
                edge_legend_entries[edge_type] = color

        if edge_type == "Conference":
            conference_edges.append((u, v))
            conference_colors.append(color)
        else:
            other_edges.append((u, v))
            other_colors.append(color)

    if conference_edges:
        nx.draw_networkx_edges(G,
                               pos,
                               ax=ax,
                               edgelist=conference_edges,
                               edge_color=conference_colors,
                               width=1.5,
                               alpha=0.8)

    if other_edges:
        nx.draw_networkx_edges(G,
                               pos,
                               ax=ax,
                               edgelist=other_edges,
                               edge_color=other_colors,
                               width=1.5,
                               alpha=1.0)

    nx.draw_networkx_nodes(G,
                           pos,
                           ax=ax,
                           node_color=node_colors,
                           node_size=200,
                           edgecolors='white',
                           linewidths=1)

    network_metrics = compute_network_metrics(G,
                                              include_sigma=False,
                                              track_progress=False)
    try:
        closeness_cent = nx.closeness_centrality(G)
    except:
        closeness_cent = {n: 0 for n in G.nodes()}
    sorted_closeness = sorted(closeness_cent.items(),
                              key=lambda x: x[1],
                              reverse=True)[:15]

    if include_rank_labels:
        top15_nodes = {
            node: rank + 1
            for rank, (node, _) in enumerate(sorted_closeness)
        }

        xlim = ax.get_xlim()
        ylim = ax.get_ylim()
        x_range = xlim[1] - xlim[0]
        y_range = ylim[1] - ylim[0]
        label_radius = x_range * 0.025  # Base distance for labels
        node_radius = x_range * 0.012  # Approximate node collision radius
        label_collision_radius = x_range * 0.035  # Label-to-label collision radius

        # Get all node positions for collision detection
        all_node_positions = [(pos[n][0], pos[n][1]) for n in G.nodes()
                              if n in pos]

        label_positions = {}
        for node, rank in top15_nodes.items():
            if node in pos:
                x, y = pos[node]
                label_positions[rank] = {'node_x': x, 'node_y': y}

        # Compute centroid of labeled nodes for initial outward direction
        if label_positions:
            centroid_x = sum(
                lp['node_x']
                for lp in label_positions.values()) / len(label_positions)
            centroid_y = sum(
                lp['node_y']
                for lp in label_positions.values()) / len(label_positions)

            # Initialize all labels with outward angles from centroid at base distance
            base_dist_mult = 2.5
            for rank, lpos in label_positions.items():
                dx = lpos['node_x'] - centroid_x
                dy = lpos['node_y'] - centroid_y
                angle = math.atan2(dy, dx)
                lpos['angle'] = angle
                lpos['dist_mult'] = base_dist_mult
                lpos['x'] = lpos['node_x'] + math.cos(
                    angle) * label_radius * base_dist_mult
                lpos['y'] = lpos['node_y'] + math.sin(
                    angle) * label_radius * base_dist_mult

            def check_node_collision(lx, ly, node_x, node_y):
                """Check if label position collides with any graph node."""
                for nx, ny in all_node_positions:
                    if abs(nx - node_x) < 0.001 and abs(ny - node_y) < 0.001:
                        continue  # Skip the node this label belongs to
                    dist = math.sqrt((lx - nx)**2 + (ly - ny)**2)
                    if dist < node_radius * 2:
                        return True
                return False

            def check_bounds(x, y):
                """Check if position is within plot bounds."""
                margin = x_range * 0.02
                return (xlim[0] + margin <= x <= xlim[1] - margin
                        and ylim[0] + margin <= y <= ylim[1] - margin)

            def line_intersects_circle(x1, y1, x2, y2, cx, cy, radius):
                """Check if line segment from (x1,y1) to (x2,y2) intersects circle at (cx,cy) with given radius."""
                # Vector from line start to circle center
                dx = x2 - x1
                dy = y2 - y1
                fx = x1 - cx
                fy = y1 - cy

                a = dx * dx + dy * dy
                b = 2 * (fx * dx + fy * dy)
                c = (fx * fx + fy * fy) - radius * radius

                if a == 0:
                    return False  # Line has zero length

                discriminant = b * b - 4 * a * c
                if discriminant < 0:
                    return False  # No intersection

                discriminant = math.sqrt(discriminant)
                t1 = (-b - discriminant) / (2 * a)
                t2 = (-b + discriminant) / (2 * a)

                # Check if intersection is within line segment (t between 0 and 1)
                # Exclude endpoints (the node and the label itself)
                return (0.1 < t1 < 0.9) or (0.1 < t2 < 0.9)

            def check_line_label_collision(node_x, node_y, label_x, label_y,
                                           skip_rank):
                """Check if line from node to label crosses any other label."""
                for other_rank, other_lpos in label_positions.items():
                    if other_rank == skip_rank:
                        continue
                    if line_intersects_circle(node_x, node_y, label_x, label_y,
                                              other_lpos['x'], other_lpos['y'],
                                              label_collision_radius * 0.6):
                        return True
                return False

            def segments_intersect(x1, y1, x2, y2, x3, y3, x4, y4):
                """Check if line segment (x1,y1)-(x2,y2) intersects segment (x3,y3)-(x4,y4)."""

                def ccw(ax, ay, bx, by, cx, cy):
                    return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax)

                # Check if segments share an endpoint (not a real crossing)
                eps = 0.0001
                if (abs(x1 - x3) < eps and abs(y1 - y3) < eps) or \
                   (abs(x1 - x4) < eps and abs(y1 - y4) < eps) or \
                   (abs(x2 - x3) < eps and abs(y2 - y3) < eps) or \
                   (abs(x2 - x4) < eps and abs(y2 - y4) < eps):
                    return False

                return (ccw(x1, y1, x3, y3, x4, y4) != ccw(
                    x2, y2, x3, y3, x4, y4)
                        and ccw(x1, y1, x2, y2, x3, y3) != ccw(
                            x1, y1, x2, y2, x4, y4))

            def count_line_line_collisions(rank, line_x1, line_y1, line_x2,
                                           line_y2):
                """Count how many other label lines this line crosses."""
                count = 0
                for other_rank, other_lpos in label_positions.items():
                    if other_rank == rank:
                        continue
                    if segments_intersect(line_x1, line_y1, line_x2, line_y2,
                                          other_lpos['node_x'],
                                          other_lpos['node_y'],
                                          other_lpos['x'], other_lpos['y']):
                        count += 1
                return count

            def count_total_collisions():
                """Count total number of label-label, label-node, line-label, and line-line collisions."""
                collision_count = 0
                ranks = list(label_positions.keys())
                for i, rank1 in enumerate(ranks):
                    lpos1 = label_positions[rank1]
                    # Label-label collisions
                    for j, rank2 in enumerate(ranks[i + 1:], i + 1):
                        lpos2 = label_positions[rank2]
                        dist = math.sqrt((lpos1['x'] - lpos2['x'])**2 +
                                         (lpos1['y'] - lpos2['y'])**2)
                        if dist < label_collision_radius:
                            collision_count += 1
                        # Line-line collision (only count each pair once)
                        if segments_intersect(lpos1['node_x'], lpos1['node_y'],
                                              lpos1['x'], lpos1['y'],
                                              lpos2['node_x'], lpos2['node_y'],
                                              lpos2['x'], lpos2['y']):
                            collision_count += 1
                    # Label-node collisions
                    if check_node_collision(lpos1['x'], lpos1['y'],
                                            lpos1['node_x'], lpos1['node_y']):
                        collision_count += 1
                    # Bounds violations
                    if not check_bounds(lpos1['x'], lpos1['y']):
                        collision_count += 1
                    # Line-label collisions (does my line cross other labels?)
                    if check_line_label_collision(lpos1['node_x'],
                                                  lpos1['node_y'], lpos1['x'],
                                                  lpos1['y'], rank1):
                        collision_count += 1
                return collision_count

            def get_label_collisions(rank):
                """Get collision count for a specific label."""
                lpos = label_positions[rank]
                collision_count = 0
                for other_rank, other_lpos in label_positions.items():
                    if other_rank == rank:
                        continue
                    dist = math.sqrt((lpos['x'] - other_lpos['x'])**2 +
                                     (lpos['y'] - other_lpos['y'])**2)
                    if dist < label_collision_radius:
                        collision_count += 1
                    # Check if other label's line crosses this label
                    if line_intersects_circle(other_lpos['node_x'],
                                              other_lpos['node_y'],
                                              other_lpos['x'], other_lpos['y'],
                                              lpos['x'], lpos['y'],
                                              label_collision_radius * 0.6):
                        collision_count += 1
                    # Check line-line collision
                    if segments_intersect(lpos['node_x'], lpos['node_y'],
                                          lpos['x'], lpos['y'],
                                          other_lpos['node_x'],
                                          other_lpos['node_y'],
                                          other_lpos['x'], other_lpos['y']):
                        collision_count += 1
                if check_node_collision(lpos['x'], lpos['y'], lpos['node_x'],
                                        lpos['node_y']):
                    collision_count += 1
                if not check_bounds(lpos['x'], lpos['y']):
                    collision_count += 1
                # Check if my line crosses other labels
                if check_line_label_collision(lpos['node_x'], lpos['node_y'],
                                              lpos['x'], lpos['y'], rank):
                    collision_count += 1
                return collision_count

            def test_position(rank, angle, dist_mult):
                """Test a position and return collision count."""
                lpos = label_positions[rank]
                test_x = lpos['node_x'] + math.cos(
                    angle) * label_radius * dist_mult
                test_y = lpos['node_y'] + math.sin(
                    angle) * label_radius * dist_mult

                if not check_bounds(test_x, test_y):
                    return 999, test_x, test_y  # Invalid position

                if check_node_collision(test_x, test_y, lpos['node_x'],
                                        lpos['node_y']):
                    return 999, test_x, test_y  # Invalid position

                collision_count = 0
                for other_rank, other_lpos in label_positions.items():
                    if other_rank == rank:
                        continue
                    # Label-label collision
                    dist = math.sqrt((test_x - other_lpos['x'])**2 +
                                     (test_y - other_lpos['y'])**2)
                    if dist < label_collision_radius:
                        collision_count += 1
                    # Check if my line at test position crosses other label
                    if line_intersects_circle(lpos['node_x'], lpos['node_y'],
                                              test_x, test_y, other_lpos['x'],
                                              other_lpos['y'],
                                              label_collision_radius * 0.6):
                        collision_count += 1
                    # Check if other label's line crosses my test position
                    if line_intersects_circle(other_lpos['node_x'],
                                              other_lpos['node_y'],
                                              other_lpos['x'], other_lpos['y'],
                                              test_x, test_y,
                                              label_collision_radius * 0.6):
                        collision_count += 1
                    # Check line-line collision (does my test line cross other label's line?)
                    if segments_intersect(lpos['node_x'], lpos['node_y'],
                                          test_x, test_y, other_lpos['node_x'],
                                          other_lpos['node_y'],
                                          other_lpos['x'], other_lpos['y']):
                        collision_count += 1

                return collision_count, test_x, test_y

            def save_state():
                """Save current label positions."""
                return {
                    rank: {
                        'x': lp['x'],
                        'y': lp['y'],
                        'angle': lp['angle'],
                        'dist_mult': lp['dist_mult']
                    }
                    for rank, lp in label_positions.items()
                }

            def restore_state(state):
                """Restore label positions from saved state."""
                for rank, saved in state.items():
                    lp = label_positions[rank]
                    lp['x'] = saved['x']
                    lp['y'] = saved['y']
                    lp['angle'] = saved['angle']
                    lp['dist_mult'] = saved['dist_mult']

            # Distance range: 2.5 to 6.0 multiplier
            min_dist = 2.5
            max_dist = 6.0

            # Finer angle steps: every 0.1 radians (about 6 degrees), full circle
            angle_offsets = []
            for i in range(1, 32):  # Up to ~3 radians each direction
                angle_offsets.append(i * 0.1)
                angle_offsets.append(-i * 0.1)
            angle_offsets = [0] + angle_offsets  # Start with no offset

            # Distance increments
            dist_increments = [0, 0.3, 0.6, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]

            # Track best solution found
            best_total_collisions = count_total_collisions()
            best_state = save_state()

            # Iterative refinement loop - up to 100 iterations
            max_iterations = 100
            no_improvement_count = 0

            for iteration in range(max_iterations):
                current_collisions = count_total_collisions()

                if current_collisions == 0:
                    break  # Perfect solution found

                # Save best solution
                if current_collisions < best_total_collisions:
                    best_total_collisions = current_collisions
                    best_state = save_state()
                    no_improvement_count = 0
                else:
                    no_improvement_count += 1

                # If stuck for too long, try more aggressive changes
                if no_improvement_count > 15:
                    break

                # Find labels with collisions, sorted by collision count (descending), then by rank (descending)
                labels_with_collisions = []
                for rank in label_positions.keys():
                    col_count = get_label_collisions(rank)
                    if col_count > 0:
                        labels_with_collisions.append((rank, col_count))

                if not labels_with_collisions:
                    break

                # Sort: most collisions first, then higher rank number (less important labels move first)
                labels_with_collisions.sort(key=lambda x: (-x[1], -x[0]))

                made_improvement = False

                for rank, _ in labels_with_collisions:
                    lpos = label_positions[rank]
                    current_label_collisions = get_label_collisions(rank)

                    if current_label_collisions == 0:
                        continue

                    base_angle = lpos['angle']
                    base_dist = lpos['dist_mult']

                    best_new_pos = None
                    best_new_collisions = current_label_collisions

                    # Search for better position: prioritize angle changes, then distance
                    for dist_add in dist_increments:
                        test_dist = min(base_dist + dist_add, max_dist)
                        if test_dist < min_dist:
                            test_dist = min_dist

                        for angle_offset in angle_offsets:
                            test_angle = base_angle + angle_offset
                            test_collisions, test_x, test_y = test_position(
                                rank, test_angle, test_dist)

                            if test_collisions < best_new_collisions:
                                best_new_collisions = test_collisions
                                best_new_pos = (test_angle, test_dist, test_x,
                                                test_y)

                            if best_new_collisions == 0:
                                break

                        if best_new_collisions == 0:
                            break

                    if best_new_pos and best_new_collisions < current_label_collisions:
                        lpos['angle'] = best_new_pos[0]
                        lpos['dist_mult'] = best_new_pos[1]
                        lpos['x'] = best_new_pos[2]
                        lpos['y'] = best_new_pos[3]
                        made_improvement = True
                        break  # Re-evaluate all after each change

                if not made_improvement:
                    # Try moving any colliding label to any valid position
                    for rank, _ in labels_with_collisions:
                        lpos = label_positions[rank]

                        # Try all angle/distance combinations from scratch
                        for test_dist in [
                                2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0
                        ]:
                            for angle_step in range(36):  # Every 10 degrees
                                test_angle = angle_step * (math.pi / 18)
                                test_collisions, test_x, test_y = test_position(
                                    rank, test_angle, test_dist)

                                if test_collisions == 0:
                                    lpos['angle'] = test_angle
                                    lpos['dist_mult'] = test_dist
                                    lpos['x'] = test_x
                                    lpos['y'] = test_y
                                    made_improvement = True
                                    break
                            if made_improvement:
                                break
                        if made_improvement:
                            break

                if not made_improvement:
                    break  # Can't improve further

            # Restore best solution if current isn't better
            final_collisions = count_total_collisions()
            if final_collisions > best_total_collisions:
                restore_state(best_state)

        # Assign z-orders based on rank (lower rank = higher z-order)
        base_zorder = 100
        for rank, lpos in label_positions.items():
            lpos['zorder'] = base_zorder + (16 - rank) * 5

        for rank, lpos in label_positions.items():
            dx = lpos['x'] - lpos['node_x']
            dy = lpos['y'] - lpos['node_y']
            moved_dist = math.sqrt(dx * dx + dy * dy)

            if moved_dist > label_radius * 0.5:
                ax.annotate(str(rank),
                            xy=(lpos['node_x'], lpos['node_y']),
                            xytext=(lpos['x'], lpos['y']),
                            fontsize=12,
                            fontweight='bold',
                            ha='center',
                            va='center',
                            color='black',
                            zorder=lpos['zorder'],
                            bbox=dict(boxstyle='circle,pad=0.3',
                                      facecolor='white',
                                      edgecolor='black',
                                      linewidth=1.5),
                            arrowprops=dict(arrowstyle='-',
                                            color='black',
                                            linewidth=1,
                                            shrinkA=0,
                                            shrinkB=5))
            else:
                ax.annotate(str(rank),
                            xy=(lpos['node_x'], lpos['node_y']),
                            fontsize=12,
                            fontweight='bold',
                            ha='center',
                            va='center',
                            color='black',
                            zorder=lpos['zorder'],
                            bbox=dict(boxstyle='circle,pad=0.3',
                                      facecolor='white',
                                      edgecolor='black',
                                      linewidth=1.5))

    sector_title = sector.replace("-", " ").title()
    intl_suffix = " (International: Grey)" if grey_international else ""
    num_nodes = G.number_of_nodes()
    num_edges = G.number_of_edges()

    # Count international nodes if grey_international is enabled
    if grey_international:
        num_intl = sum(
            1 for node in G.nodes()
            if not is_usa_country(G.nodes[node].get("country", "USA")))
        title_text = f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}\nNodes: {num_nodes}  |  Intl: {num_intl}  |  Edges: {num_edges}"
    else:
        title_text = f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}\nNodes: {num_nodes}  |  Edges: {num_edges}"
    ax.set_title(title_text, fontsize=16, fontweight='bold', pad=20)
    ax.axis('off')

    if include_legend:
        legend_handles = []
        if color_by == "community":
            sorted_node_entries = sorted(
                legend_entries.items(),
                key=lambda x: int(x[0].replace("Community ", ""))
                if x[0].startswith("Community ") else 999)
        else:
            sorted_node_entries = sorted(legend_entries.items())
        for node_type, color in sorted_node_entries:
            legend_handles.append(
                plt.scatter([], [],
                            c=color,
                            s=100,
                            label=node_type,
                            edgecolors='white'))
        if color_by != "community":
            for edge_type, color in sorted(edge_legend_entries.items()):
                legend_handles.append(
                    plt.Line2D([0], [0],
                               color=color,
                               linewidth=2,
                               label=f"Edge: {edge_type}"))
        if include_legend and legend_handles:
            ax.legend(handles=legend_handles,
                      loc='upper left',
                      bbox_to_anchor=(0.0, 0.98),
                      framealpha=0.5,
                      fontsize=10,
                      prop={'size': 10})

    ax.text(0.98,
            0.02,
            f"Layout: {layout_algorithm}",
            transform=ax.transAxes,
            fontsize=12,
            verticalalignment='bottom',
            horizontalalignment='right',
            color='gray',
            style='italic',
            bbox=dict(boxstyle='round,pad=0.3',
                      facecolor='white',
                      alpha=0.7,
                      edgecolor='none'))

    plt.tight_layout()

    buffer = BytesIO()
    fig.savefig(buffer,
                format='png',
                dpi=150,
                bbox_inches='tight',
                facecolor='white',
                edgecolor='none')
    plt.close(fig)
    buffer.seek(0)

    node_type_counts = {}
    for n in G.nodes():
        ntype = G.nodes[n].get("type", "Unknown")
        node_type_counts[ntype] = node_type_counts.get(ntype, 0) + 1

    edge_type_counts = {}
    for u, v, data in G.edges(data=True):
        etype = data.get("type", "Unknown")
        edge_type_counts[etype] = edge_type_counts.get(etype, 0) + 1

    return buffer.getvalue(
    ), network_metrics, sorted_closeness, node_type_counts, edge_type_counts


def render_graph_enhanced(sector: str,
                          year_start: int,
                          year_end: int,
                          color_by: str = "type",
                          grey_international: bool = False,
                          edge_types: list = None) -> bytes:
    """Render network graph as PNG image with top 15 closeness centrality, network metrics, and type counts with colors.
    
    Uses composite approach: renders base network first, then embeds it in a taller canvas with info panel below.
    """
    import matplotlib.image as mpimg

    base_png, network_metrics, sorted_closeness, node_type_counts, edge_type_counts = render_base_network(
        sector,
        year_start,
        year_end,
        color_by,
        grey_international,
        edge_types,
        include_legend=False,
        include_rank_labels=True)

    if base_png is None:
        fig, ax = plt.subplots(figsize=(10, 8))
        ax.text(0.5,
                0.5,
                "No data available for selected filters",
                ha='center',
                va='center',
                fontsize=14,
                color='gray')
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis('off')

        buffer = BytesIO()
        fig.savefig(buffer,
                    format='png',
                    dpi=150,
                    bbox_inches='tight',
                    facecolor='white',
                    edgecolor='none')
        plt.close(fig)
        buffer.seek(0)
        return buffer.getvalue()

    base_img = mpimg.imread(BytesIO(base_png))
    img_height, img_width = base_img.shape[:2]

    info_height_ratio = 0.22
    total_height = img_height * (1 + info_height_ratio)

    fig = plt.figure(figsize=(14, 10 * (1 + info_height_ratio)), dpi=150)

    gs = GridSpec(2,
                  1,
                  figure=fig,
                  height_ratios=[1, info_height_ratio],
                  hspace=0.02)

    img_ax = fig.add_subplot(gs[0])
    img_ax.imshow(base_img)
    img_ax.axis('off')

    network_metrics_text = (
        "Network Metrics\n"
        "─────────────────\n"
        f"Density: {network_metrics['density']:.4f}\n"
        f"Centralization: {network_metrics['centralization']:.4f}\n"
        f"Modularity: {network_metrics['modularity']:.4f}\n"
        f"Communities: {network_metrics['numCommunities']}\n"
        f"Components: {network_metrics['numComponents']}\n"
        f"Avg Path (LCC): {network_metrics.get('avgShortestPath', 0):.3f}\n"
        f"Avg Clustering: {network_metrics.get('avgClustering', 0):.4f}")
    img_ax.text(0.01,
                0.98,
                network_metrics_text,
                transform=img_ax.transAxes,
                fontsize=10,
                verticalalignment='top',
                horizontalalignment='left',
                color='#1e293b',
                fontweight='normal',
                bbox=dict(boxstyle='round,pad=0.5',
                          facecolor='white',
                          alpha=0.85,
                          edgecolor='#e2e8f0'))

    info_ax = fig.add_subplot(gs[1])
    info_ax.axis('off')
    info_ax.set_xlim(0, 1)
    info_ax.set_ylim(0, 1)

    info_ax.text(0.02,
                 0.95,
                 'Top 15 Organizations by Closeness Centrality',
                 transform=info_ax.transAxes,
                 fontsize=11,
                 fontweight='bold',
                 color='#1e293b')
    info_ax.plot([0.02, 0.48], [0.88, 0.88],
                 color='#94a3b8',
                 linewidth=1,
                 transform=info_ax.transAxes)

    for i, (node, score) in enumerate(sorted_closeness[:8]):
        y_pos = 0.78 - (i * 0.095)
        info_ax.text(0.02,
                     y_pos,
                     f"{i+1}. {node[:30]}{'...' if len(node) > 30 else ''}",
                     transform=info_ax.transAxes,
                     fontsize=9,
                     color='#334155')

    for i, (node, score) in enumerate(sorted_closeness[8:15]):
        y_pos = 0.78 - (i * 0.095)
        info_ax.text(0.26,
                     y_pos,
                     f"{i+9}. {node[:30]}{'...' if len(node) > 30 else ''}",
                     transform=info_ax.transAxes,
                     fontsize=9,
                     color='#334155')

    info_ax.text(0.52,
                 0.95,
                 'Type Legend',
                 transform=info_ax.transAxes,
                 fontsize=11,
                 fontweight='bold',
                 color='#1e293b')
    info_ax.plot([0.52, 0.98], [0.88, 0.88],
                 color='#94a3b8',
                 linewidth=1,
                 transform=info_ax.transAxes)

    info_ax.text(0.52,
                 0.75,
                 'Organizations:',
                 transform=info_ax.transAxes,
                 fontsize=9,
                 fontweight='bold',
                 color='#475569')
    y_offset = 0.65
    for ntype, count in sorted(node_type_counts.items(), key=lambda x: -x[1]):
        color = type_colors.get(ntype, type_colors["Unknown"])
        info_ax.plot(0.52,
                     y_offset,
                     'o',
                     color=color,
                     markersize=6,
                     transform=info_ax.transAxes)
        info_ax.text(0.54,
                     y_offset,
                     f"{ntype}: {count}",
                     transform=info_ax.transAxes,
                     fontsize=9,
                     color='#334155',
                     va='center')
        y_offset -= 0.11

    info_ax.text(0.75,
                 0.75,
                 'Relationships:',
                 transform=info_ax.transAxes,
                 fontsize=9,
                 fontweight='bold',
                 color='#475569')
    y_offset = 0.65
    for etype, count in sorted(edge_type_counts.items(), key=lambda x: -x[1]):
        color = edge_type_colors.get(etype, "#CBD5E1")
        info_ax.plot([0.75, 0.78], [y_offset, y_offset],
                     color=color,
                     linewidth=3,
                     transform=info_ax.transAxes)
        info_ax.text(0.79,
                     y_offset,
                     f"{etype}: {count}",
                     transform=info_ax.transAxes,
                     fontsize=9,
                     color='#334155',
                     va='center')
        y_offset -= 0.11

    buffer = BytesIO()
    fig.savefig(buffer,
                format='png',
                dpi=150,
                bbox_inches='tight',
                facecolor='white',
                edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()


def render_graph_enhanced_community(sector: str,
                                    year_start: int,
                                    year_end: int,
                                    grey_international: bool = False,
                                    edge_types: list = None) -> bytes:
    """Render community graph V2 with top 5 organizations per community at bottom.
    
    This version:
    - No node labels on the graph
    - No legend on the graph  
    - Bottom panel shows top 5 orgs per community, color-coded by community color
    """
    import matplotlib.image as mpimg

    base_png, network_metrics, sorted_closeness, node_type_counts, edge_type_counts = render_base_network(
        sector,
        year_start,
        year_end,
        color_by="community",
        grey_international=grey_international,
        edge_types=edge_types,
        include_legend=False,
        include_rank_labels=False)

    if base_png is None:
        fig, ax = plt.subplots(figsize=(10, 8))
        ax.text(0.5,
                0.5,
                "No data available for selected filters",
                ha='center',
                va='center',
                fontsize=14,
                color='gray')
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis('off')

        buffer = BytesIO()
        fig.savefig(buffer,
                    format='png',
                    dpi=150,
                    bbox_inches='tight',
                    facecolor='white',
                    edgecolor='none')
        plt.close(fig)
        buffer.seek(0)
        return buffer.getvalue()

    relationships = fetch_relationships(sector, year_start, year_end,
                                        edge_types)
    G = build_graph(relationships)
    node_community = get_communities(G)
    community_colors = generate_community_colors(node_community)

    degree_centrality = nx.degree_centrality(G)

    communities_orgs = {}
    for node, comm_id in node_community.items():
        if comm_id not in communities_orgs:
            communities_orgs[comm_id] = []
        communities_orgs[comm_id].append((node, degree_centrality.get(node,
                                                                      0)))

    for comm_id in communities_orgs:
        communities_orgs[comm_id] = sorted(communities_orgs[comm_id],
                                           key=lambda x: x[1],
                                           reverse=True)[:5]

    community_sizes = {}
    for comm_id in communities_orgs:
        community_sizes[comm_id] = len(
            [n for n, c in node_community.items() if c == comm_id])

    sorted_communities = sorted(community_sizes.items(),
                                key=lambda x: x[1],
                                reverse=True)

    base_img = mpimg.imread(BytesIO(base_png))

    num_communities = len(sorted_communities)
    info_height_ratio = 0.30 if num_communities > 6 else 0.25

    fig = plt.figure(figsize=(14, 10 * (1 + info_height_ratio)), dpi=150)

    gs = GridSpec(2,
                  1,
                  figure=fig,
                  height_ratios=[1, info_height_ratio],
                  hspace=0.02)

    img_ax = fig.add_subplot(gs[0])
    img_ax.imshow(base_img)
    img_ax.axis('off')

    network_metrics_text = (
        "Network Metrics\n"
        "─────────────────\n"
        f"Density: {network_metrics['density']:.4f}\n"
        f"Centralization: {network_metrics['centralization']:.4f}\n"
        f"Modularity: {network_metrics['modularity']:.4f}\n"
        f"Communities: {network_metrics['numCommunities']}\n"
        f"Components: {network_metrics['numComponents']}\n"
        f"Avg Path (LCC): {network_metrics.get('avgShortestPath', 0):.3f}\n"
        f"Avg Clustering: {network_metrics.get('avgClustering', 0):.4f}")
    img_ax.text(0.98,
                0.58,
                network_metrics_text,
                transform=img_ax.transAxes,
                fontsize=10,
                verticalalignment='center',
                horizontalalignment='right',
                color='#1e293b',
                fontweight='normal',
                bbox=dict(boxstyle='round,pad=0.5',
                          facecolor='white',
                          alpha=0.85,
                          edgecolor='#e2e8f0'))

    info_ax = fig.add_subplot(gs[1])
    info_ax.axis('off')
    info_ax.set_xlim(0, 1)
    info_ax.set_ylim(0, 1)

    info_ax.text(
        0.5,
        0.95,
        'Top 5 Organizations by Community (sorted by Degree Centrality)',
        transform=info_ax.transAxes,
        fontsize=11,
        fontweight='bold',
        color='#1e293b',
        ha='center')
    info_ax.plot([0.02, 0.98], [0.88, 0.88],
                 color='#94a3b8',
                 linewidth=1,
                 transform=info_ax.transAxes)

    max_cols = 4
    num_rows = (num_communities + max_cols - 1) // max_cols
    col_width = 0.96 / max_cols
    row_height = 0.82 / max(num_rows, 1)

    for idx, (comm_id, size) in enumerate(sorted_communities):
        col = idx % max_cols
        row = idx // max_cols

        x_pos = 0.02 + col * col_width
        y_pos = 0.80 - row * row_height

        color = community_colors.get(comm_id, "#3B82F6")

        info_ax.plot(x_pos,
                     y_pos,
                     'o',
                     color=color,
                     markersize=10,
                     transform=info_ax.transAxes)
        info_ax.text(x_pos + 0.015,
                     y_pos,
                     f"Community {comm_id + 1} ({size} nodes)",
                     transform=info_ax.transAxes,
                     fontsize=9,
                     fontweight='bold',
                     color=color,
                     va='center')

        orgs = communities_orgs.get(comm_id, [])
        for i, (org_name, degree) in enumerate(orgs):
            org_y = y_pos - 0.04 - (i * 0.035)
            display_name = org_name[:28] + '...' if len(
                org_name) > 28 else org_name
            info_ax.text(x_pos + 0.015,
                         org_y,
                         f"{i+1}. {display_name}",
                         transform=info_ax.transAxes,
                         fontsize=8,
                         color='#334155',
                         va='center')

    buffer = BytesIO()
    fig.savefig(buffer,
                format='png',
                dpi=150,
                bbox_inches='tight',
                facecolor='white',
                edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()


def export_to_excel(metrics: dict, sector: str, year_start: int,
                    year_end: int) -> bytes:
    """Export metrics to Excel file."""
    wb = openpyxl.Workbook()

    ws_network = wb.active
    ws_network.title = "Network Metrics"

    header_fill = PatternFill(start_color="4472C4",
                              end_color="4472C4",
                              fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    ws_network["A1"] = "Network Analysis Report"
    ws_network["A1"].font = Font(size=14, bold=True)
    ws_network["A2"] = f"Sector: {sector.replace('-', ' ').title()}"
    ws_network["A3"] = f"Time Range: {year_start} - {year_end}"

    ws_network["A5"] = "Metric"
    ws_network["B5"] = "Value"
    ws_network["A5"].fill = header_fill
    ws_network["B5"].fill = header_fill
    ws_network["A5"].font = header_font
    ws_network["B5"].font = header_font

    network_data = metrics.get("networkLevel", {})
    sigma_value = network_data.get("sigma")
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

    for i, (label, value) in enumerate(metrics_map, start=6):
        ws_network[f"A{i}"] = label
        ws_network[f"B{i}"] = round(value, 6) if isinstance(value,
                                                            float) else value

    ws_network.column_dimensions["A"].width = 25
    ws_network.column_dimensions["B"].width = 15

    ws_nodes = wb.create_sheet("Node Metrics")

    headers = [
        "Organization", "Organization Type", "Degree Centrality",
        "Closeness Centrality", "Betweenness Centrality",
        "Eigenvector Centrality", "Clustering", "Community"
    ]
    for col, header in enumerate(headers, start=1):
        cell = ws_nodes.cell(row=1, column=col, value=header)
        cell.fill = header_fill
        cell.font = header_font

    node_data = metrics.get("nodeLevel", [])
    for row, node in enumerate(node_data, start=2):
        ws_nodes.cell(row=row, column=1, value=node.get("node", ""))
        ws_nodes.cell(row=row, column=2, value=node.get("type", "Unknown"))
        ws_nodes.cell(row=row,
                      column=3,
                      value=round(node.get("degreeCentrality", 0), 6))
        ws_nodes.cell(row=row,
                      column=4,
                      value=round(node.get("closenessCentrality", 0), 6))
        ws_nodes.cell(row=row,
                      column=5,
                      value=round(node.get("betweennessCentrality", 0), 6))
        ws_nodes.cell(row=row,
                      column=6,
                      value=round(node.get("eigenvectorCentrality", 0), 6))
        ws_nodes.cell(row=row,
                      column=7,
                      value=round(node.get("clustering", 0), 6))
        ws_nodes.cell(row=row, column=8, value=node.get("community", 0))

    ws_nodes.column_dimensions["A"].width = 30
    ws_nodes.column_dimensions["B"].width = 20
    ws_nodes.column_dimensions["C"].width = 18
    ws_nodes.column_dimensions["D"].width = 20
    ws_nodes.column_dimensions["E"].width = 22
    ws_nodes.column_dimensions["F"].width = 22
    ws_nodes.column_dimensions["G"].width = 12
    ws_nodes.column_dimensions["H"].width = 12

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer.getvalue()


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
        print("Commands: analyze, export, render, render_enhanced")
        sys.exit(1)

    command = sys.argv[1]

    if command == "analyze":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        edge_types = parse_edge_types(sys.argv[5]) if len(
            sys.argv) > 5 else None
        include_sigma = sys.argv[6].lower() == "true" if len(
            sys.argv) > 6 else True
        job_id = sys.argv[7] if len(sys.argv) > 7 else None
        
        if job_id:
            set_job_id(job_id)

        result = analyze_network(sector, year_start, year_end, edge_types,
                                 include_sigma)
        print(json.dumps(result, indent=2))

    elif command == "sigma":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        edge_types = parse_edge_types(sys.argv[5]) if len(sys.argv) > 5 else None
        job_id = sys.argv[6] if len(sys.argv) > 6 else None
        
        if job_id:
            set_job_id(job_id)
        
        result = compute_sigma_only(sector, year_start, year_end, edge_types)
        print(json.dumps(result, indent=2))

    elif command == "export":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024

        metrics = analyze_network(sector, year_start, year_end)
        excel_data = export_to_excel(metrics, sector, year_start, year_end)

        filename = f"network_metrics_{sector}_{year_start}-{year_end}.xlsx"
        with open(filename, "wb") as f:
            f.write(excel_data)
        print(f"Exported to {filename}")

    elif command == "render":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        color_by = sys.argv[5] if len(sys.argv) > 5 else "type"
        grey_international = sys.argv[6].lower() == "true" if len(
            sys.argv) > 6 else False
        edge_types = parse_edge_types(sys.argv[7]) if len(
            sys.argv) > 7 else None

        png_data = render_graph(sector, year_start, year_end, color_by,
                                grey_international, edge_types)
        sys.stdout.buffer.write(png_data)

    elif command == "render_enhanced":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        color_by = sys.argv[5] if len(sys.argv) > 5 else "type"
        grey_international = sys.argv[6].lower() == "true" if len(
            sys.argv) > 6 else False
        edge_types = parse_edge_types(sys.argv[7]) if len(
            sys.argv) > 7 else None

        if color_by == "community":
            png_data = render_graph_enhanced_community(sector, year_start,
                                                       year_end,
                                                       grey_international,
                                                       edge_types)
        else:
            png_data = render_graph_enhanced(sector, year_start, year_end,
                                             color_by, grey_international,
                                             edge_types)
        sys.stdout.buffer.write(png_data)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
NetworkX-based network analysis API for OrgData Refinery.
Computes network metrics, exports results to Excel, and generates graph visualizations.
"""

import json
import sys
import os
import base64
from io import BytesIO

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.cm as cm
import networkx as nx
from networkx.algorithms import community
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import psycopg2

type_colors = {
    "Industry": "#56b3e9",
    "University/College": "#cc79a7",
    "Nonprofit": "#f0e442",
    "Government": "#d55e00",
    "Unknown": "#009e74",
}

edge_type_colors = {
    "Conference": "#009e74",
    "Membership": "#56b3e9",
    "Article": "#cc79a7",
    "Grant": "#e69f00",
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

def compute_spectral_layout_for_components(G):
    """
    Compute spectral layout for disconnected graphs by laying out each component
    separately and arranging them in a grid pattern to avoid overlap.
    """
    import math
    
    if G.number_of_nodes() == 0:
        return {}
    
    components = list(nx.connected_components(G))
    num_components = len(components)
    
    if num_components == 1:
        return nx.spectral_layout(G, scale=2)
    
    components = sorted(components, key=len, reverse=True)
    
    cols = math.ceil(math.sqrt(num_components))
    rows = math.ceil(num_components / cols)
    
    spacing = 5.0
    
    pos = {}
    for idx, component in enumerate(components):
        subgraph = G.subgraph(component)
        
        if len(component) < 3:
            sub_pos = nx.spring_layout(subgraph, scale=1, seed=42)
        else:
            try:
                sub_pos = nx.spectral_layout(subgraph, scale=1)
            except Exception as e:
                print(f"Spectral layout failed for component of size {len(component)}: {e}", file=sys.stderr)
                sub_pos = nx.spring_layout(subgraph, scale=1, seed=42)
        
        row = idx // cols
        col = idx % cols
        
        offset_x = col * spacing
        offset_y = -row * spacing
        
        for node, (x, y) in sub_pos.items():
            pos[node] = (x + offset_x, y + offset_y)
    
    return pos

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
            trimmed_name = name.strip() if name else name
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

def fetch_relationships_from_db(sector: str, year_start: int, year_end: int, edge_types: list = None):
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
            cursor.execute(f"""
                SELECT source_org, target_org, type, year, "group"
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s AND type IN ({placeholders})
            """, (sector, year_start, year_end, *edge_types))
        else:
            cursor.execute("""
                SELECT source_org, target_org, type, year, "group"
                FROM relationships
                WHERE "group" = %s AND year >= %s AND year <= %s
            """, (sector, year_start, year_end))
        rows = cursor.fetchall()
        
        relationships = []
        for row in rows:
            source, target, rel_type, year, group = row
            relationships.append({
                "source": source.strip() if source else source,
                "target": target.strip() if target else target,
                "type": rel_type,
                "year": year,
                "group": group,
            })
        return relationships
    except Exception as e:
        print(f"Error fetching relationships: {e}", file=sys.stderr)
        return []
    finally:
        conn.close()

def fetch_relationships(sector: str, year_start: int, year_end: int, edge_types: list = None):
    """Fetch relationships - tries database first, falls back to mock data."""
    if edge_types is not None and len(edge_types) == 0:
        return []
    
    db_relationships = fetch_relationships_from_db(sector, year_start, year_end, edge_types)
    if db_relationships:
        return db_relationships
    
    mock_relationships = [
        {"source": "3M", "target": "Auburn University", "type": "Conference", "year": 2023, "group": "e-textiles"},
        {"source": "AiQ Smart Clothing", "target": "Arizona State University", "type": "Grant", "year": 2022, "group": "e-textiles"},
        {"source": "Agilent Technologies", "target": "Ball State University", "type": "Conference", "year": 2023, "group": "e-textiles"},
        {"source": "Alexium International", "target": "AFFOA", "type": "Membership", "year": 2021, "group": "e-textiles"},
        {"source": "Abacus Technology", "target": "ARM Institute", "type": "Grant", "year": 2020, "group": "e-textiles"},
        {"source": "Auburn University", "target": "AFFOA", "type": "Membership", "year": 2022, "group": "e-textiles"},
        {"source": "AiQ Smart Clothing", "target": "3M", "type": "Article", "year": 2023, "group": "e-textiles"},
        {"source": "16Lab", "target": "Aarhus University", "type": "Article", "year": 2021, "group": "e-textiles"},
        {"source": "Accenture Labs", "target": "Appalachian State University", "type": "Conference", "year": 2022, "group": "e-textiles"},
        {"source": "Adidas", "target": "Better Cotton Initiative", "type": "Membership", "year": 2022, "group": "sustainable"},
        {"source": "Abercrombie & Fitch", "target": "AATCC", "type": "Conference", "year": 2021, "group": "sustainable"},
        {"source": "AB Lindex", "target": "Apparel Impact Institute", "type": "Membership", "year": 2020, "group": "sustainable"},
        {"source": "ARMEDANGELS", "target": "Aid by Trade Foundation", "type": "Grant", "year": 2021, "group": "sustainable"},
        {"source": "AGI Denim", "target": "Bremen Cotton Exchange", "type": "Membership", "year": 2023, "group": "sustainable"},
        {"source": "Acne Studios", "target": "Accelerating Circularity", "type": "Article", "year": 2022, "group": "sustainable"},
        {"source": "Adidas", "target": "Apparel Impact Institute", "type": "Membership", "year": 2023, "group": "sustainable"},
        {"source": "AllSaints Retail Ltd", "target": "Better Cotton Initiative", "type": "Grant", "year": 2020, "group": "sustainable"},
        {"source": "ABOUT YOU", "target": "American Sustainable Business Council", "type": "Membership", "year": 2019, "group": "sustainable"},
        {"source": "AB Lindex", "target": "ABRAPA", "type": "Conference", "year": 2021, "group": "sustainable"},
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
        "3M": {"type": "Industry", "year_founded": 1902, "country": "United States"},
        "16Lab": {"type": "Industry", "year_founded": 2010, "country": "USA"},
        "AiQ Smart Clothing": {"type": "Industry", "year_founded": 2010, "country": "Taiwan"},
        "Agilent Technologies": {"type": "Industry", "year_founded": 1999, "country": "United States"},
        "Alexium International": {"type": "Industry", "year_founded": 2005, "country": "United States"},
        "Abacus Technology": {"type": "Industry", "year_founded": 1983, "country": "United States"},
        "Accenture Labs": {"type": "Industry", "year_founded": 2001, "country": "Ireland"},
        "Auburn University": {"type": "University/College", "year_founded": 1856, "country": "United States"},
        "Arizona State University": {"type": "University/College", "year_founded": 1885, "country": "United States"},
        "Ball State University": {"type": "University/College", "year_founded": 1918, "country": "United States"},
        "Aarhus University": {"type": "University/College", "year_founded": 1928, "country": "Denmark"},
        "Appalachian State University": {"type": "University/College", "year_founded": 1899, "country": "United States"},
        "AFFOA": {"type": "Nonprofit", "year_founded": 2016, "country": "United States"},
        "ARM Institute": {"type": "Nonprofit", "year_founded": 1929, "country": "United States"},
        "Adidas": {"type": "Industry", "year_founded": 1924, "country": "Germany"},
        "Better Cotton Initiative": {"type": "Nonprofit", "year_founded": 2005, "country": "Switzerland"},
        "Abercrombie & Fitch": {"type": "Industry", "year_founded": 1892, "country": "United States"},
        "AATCC": {"type": "Nonprofit", "year_founded": 1921, "country": "United States"},
        "AB Lindex": {"type": "Industry", "year_founded": 1954, "country": "Sweden"},
        "Apparel Impact Institute": {"type": "Nonprofit", "year_founded": 2017, "country": "United States"},
        "ARMEDANGELS": {"type": "Industry", "year_founded": 2007, "country": "Germany"},
        "Aid by Trade Foundation": {"type": "Nonprofit", "year_founded": 2005, "country": "Germany"},
        "AGI Denim": {"type": "Industry", "year_founded": 1993, "country": "Pakistan"},
        "Bremen Cotton Exchange": {"type": "Nonprofit", "year_founded": 1875, "country": "Germany"},
        "Acne Studios": {"type": "Industry", "year_founded": 1996, "country": "Sweden"},
        "Accelerating Circularity": {"type": "Nonprofit", "year_founded": 2020, "country": "United States"},
        "AllSaints Retail Ltd": {"type": "Industry", "year_founded": 1994, "country": "United Kingdom"},
        "ABOUT YOU": {"type": "Industry", "year_founded": 2014, "country": "Germany"},
        "American Sustainable Business Council": {"type": "Nonprofit", "year_founded": 2009, "country": "United States"},
        "ABRAPA": {"type": "Nonprofit", "year_founded": 1999, "country": "Brazil"},
    }
    return mock_node_attributes

def build_graph(relationships: list) -> nx.Graph:
    """Build a NetworkX graph from relationships."""
    G = nx.Graph()
    node_attributes = get_node_attributes()
    
    for rel in relationships:
        source = rel["source"].strip() if rel["source"] else rel["source"]
        target = rel["target"].strip() if rel["target"] else rel["target"]
        G.add_edge(source, target, 
                   type=rel["type"], 
                   year=rel["year"])
    for node in G.nodes():
        trimmed_node = node.strip() if node else node
        attrs = node_attributes.get(trimmed_node, {"type": "Unknown", "year_founded": 2000, "country": "USA"})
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

def compute_network_metrics(G: nx.Graph) -> dict:
    """Compute network-level metrics."""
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
        }
    
    density = nx.density(G)
    
    degrees = dict(G.degree())
    max_degree = max(degrees.values()) if degrees else 0
    if n > 2:
        sum_diff = sum(max_degree - d for d in degrees.values())
        centralization = sum_diff / ((n - 1) * (n - 2))
    else:
        centralization = 0
    
    try:
        communities_gen = community.greedy_modularity_communities(G)
        communities_list = list(communities_gen)
        modularity = community.modularity(G, communities_list)
        num_communities = len(communities_list)
    except:
        communities_list = []
        modularity = 0
        num_communities = 0
    
    num_components = nx.number_connected_components(G)
    
    return {
        "density": density,
        "centralization": centralization,
        "modularity": modularity,
        "numCommunities": num_communities,
        "numComponents": num_components,
        "numNodes": G.number_of_nodes(),
        "numEdges": G.number_of_edges(),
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
    
    node_community = get_communities(G)
    
    node_metrics = []
    for node in sorted(G.nodes()):
        node_metrics.append({
            "node": node,
            "degreeCentrality": degree_cent.get(node, 0),
            "closenessCentrality": closeness_cent.get(node, 0),
            "betweennessCentrality": betweenness_cent.get(node, 0),
            "community": node_community.get(node, 0) + 1,
        })
    
    node_metrics.sort(key=lambda x: x["degreeCentrality"], reverse=True)
    
    return node_metrics

def analyze_network(sector: str, year_start: int, year_end: int, edge_types: list = None) -> dict:
    """Main analysis function."""
    relationships = fetch_relationships(sector, year_start, year_end, edge_types)
    G = build_graph(relationships)
    
    network_metrics = compute_network_metrics(G)
    node_metrics = compute_node_metrics(G)
    
    return {
        "networkLevel": network_metrics,
        "nodeLevel": node_metrics,
    }

def render_graph(sector: str, year_start: int, year_end: int, color_by: str = "type", grey_international: bool = False, edge_types: list = None, layout: str = "kamada_kawai") -> bytes:
    """Render network graph as PNG image with colored nodes."""
    relationships = fetch_relationships(sector, year_start, year_end, edge_types)
    G = build_graph(relationships)
    
    if G.number_of_nodes() == 0:
        fig, ax = plt.subplots(figsize=(10, 8))
        ax.text(0.5, 0.5, "No data available for selected filters", 
                ha='center', va='center', fontsize=14, color='gray')
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis('off')
        
        buffer = BytesIO()
        fig.savefig(buffer, format='png', dpi=150, bbox_inches='tight', 
                    facecolor='white', edgecolor='none')
        plt.close(fig)
        buffer.seek(0)
        return buffer.getvalue()
    
    fig, ax = plt.subplots(figsize=(14, 10))
    
    try:
        if layout == "spring":
            pos = nx.spring_layout(G, k=2, iterations=100, seed=42, scale=2)
        elif layout == "spectral":
            pos = compute_spectral_layout_for_components(G)
        elif layout == "arf":
            pos = nx.arf_layout(G, seed=42)
        else:
            pos = nx.kamada_kawai_layout(G, scale=2)
    except Exception as e:
        print(f"Layout error: {e}", file=sys.stderr)
        pos = nx.spring_layout(G, k=2, iterations=100, seed=42, scale=2)
    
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
            
        sm = plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(vmin=min_year, vmax=max_year))
        sm.set_array([])
        cbar = plt.colorbar(sm, ax=ax, shrink=0.5, label='Year Founded')
        
    elif color_by == "community":
        node_community = get_communities(G)
        num_communities = len(set(node_community.values())) if node_community else 1
        cmap = cm.get_cmap('tab10')
        
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comm = node_community.get(node, 0)
                color = cmap(comm % 10)
                node_colors.append(color)
                comm_label = f"Community {comm + 1}"
                if comm_label not in legend_entries:
                    legend_entries[comm_label] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    
    elif color_by == "component":
        components = list(nx.connected_components(G))
        node_to_component = {}
        for idx, comp in enumerate(components):
            for node in comp:
                node_to_component[node] = idx
        
        cmap = cm.get_cmap('tab20')
        
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comp_idx = node_to_component.get(node, 0)
                color = cmap(comp_idx % 20)
                node_colors.append(color)
                comp_label = f"Component {comp_idx + 1}"
                if comp_label not in legend_entries:
                    legend_entries[comp_label] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    else:
        node_colors = ["#3B82F6"] * G.number_of_nodes()
    
    edge_colors = [edge_type_colors.get(G.edges[e].get('type', 'Conference'), '#CBD5E1') for e in G.edges()]
    nx.draw_networkx_edges(G, pos, ax=ax, edge_color=edge_colors, width=1.5, alpha=0.7)
    
    nx.draw_networkx_nodes(G, pos, ax=ax, node_color=node_colors, node_size=200, 
                           edgecolors='white', linewidths=1)
    
    if legend_entries and color_by != "year":
        legend_handles = [plt.Line2D([0], [0], marker='o', color='w', 
                                      markerfacecolor=color, markersize=10, label=label)
                          for label, color in legend_entries.items()]
        node_legend = ax.legend(handles=legend_handles, loc='upper left', framealpha=0.9, title="Node Types")
        ax.add_artist(node_legend)
    
    edge_legend_handles = [plt.Line2D([0], [0], color=color, linewidth=2, label=label)
                           for label, color in edge_type_colors.items()]
    ax.legend(handles=edge_legend_handles, loc='upper right', framealpha=0.9, title="Edge Types")
    
    sector_title = sector.replace("-", " ").title()
    intl_suffix = " (International: Grey)" if grey_international else ""
    ax.set_title(f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}", 
                 fontsize=14, fontweight='bold', pad=20)
    ax.axis('off')
    
    plt.tight_layout()
    
    buffer = BytesIO()
    fig.savefig(buffer, format='png', dpi=150, bbox_inches='tight', 
                facecolor='white', edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()

def render_component_graph(G, component_nodes, component_idx: int, total_components: int, 
                           color_by: str, grey_international: bool, layout: str,
                           sector: str, year_start: int, year_end: int):
    """Render a single component with organization name labels. Returns bytes or None."""
    subgraph = G.subgraph(component_nodes).copy()
    
    if subgraph.number_of_nodes() == 0:
        return None
    
    num_nodes = subgraph.number_of_nodes()
    figsize = (max(12, num_nodes * 0.5), max(10, num_nodes * 0.4))
    fig, ax = plt.subplots(figsize=figsize)
    
    try:
        if layout == "spring":
            pos = nx.spring_layout(subgraph, k=3, iterations=100, seed=42, scale=2)
        elif layout == "spectral":
            if num_nodes >= 3:
                try:
                    pos = nx.spectral_layout(subgraph, scale=2)
                except:
                    pos = nx.spring_layout(subgraph, k=3, iterations=100, seed=42, scale=2)
            else:
                pos = nx.spring_layout(subgraph, k=3, iterations=100, seed=42, scale=2)
        elif layout == "arf":
            pos = nx.arf_layout(subgraph, seed=42)
        else:
            pos = nx.kamada_kawai_layout(subgraph, scale=2)
    except Exception as e:
        print(f"Layout error in component: {e}", file=sys.stderr)
        pos = nx.spring_layout(subgraph, k=3, iterations=100, seed=42, scale=2)
    
    node_colors = []
    legend_entries = {}
    
    if color_by == "type":
        for node in subgraph.nodes():
            country = subgraph.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                node_type = subgraph.nodes[node].get("type", "Unknown")
                color = type_colors.get(node_type, type_colors["Unknown"])
                node_colors.append(color)
                if node_type not in legend_entries:
                    legend_entries[node_type] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
            
    elif color_by == "year":
        years = [subgraph.nodes[node].get("year_founded", 2000) for node in subgraph.nodes()]
        min_year = min(years) if years else 1900
        max_year = max(years) if years else 2024
        year_range = max_year - min_year if max_year != min_year else 1
        
        cmap = cm.get_cmap('viridis')
        for node in subgraph.nodes():
            country = subgraph.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                year = subgraph.nodes[node].get("year_founded", 2000)
                normalized = (year - min_year) / year_range
                node_colors.append(cmap(normalized))
            
        sm = plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(vmin=min_year, vmax=max_year))
        sm.set_array([])
        cbar = plt.colorbar(sm, ax=ax, shrink=0.5, label='Year Founded')
        
    elif color_by == "community":
        node_community = get_communities(subgraph)
        cmap = cm.get_cmap('tab10')
        
        for node in subgraph.nodes():
            country = subgraph.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comm = node_community.get(node, 0)
                color = cmap(comm % 10)
                node_colors.append(color)
                comm_label = f"Community {comm + 1}"
                if comm_label not in legend_entries:
                    legend_entries[comm_label] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    
    elif color_by == "component":
        cmap = cm.get_cmap('tab20')
        color = cmap((component_idx - 1) % 20)
        
        for node in subgraph.nodes():
            country = subgraph.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                node_colors.append(color)
        
        legend_entries[f"Component {component_idx}"] = color
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    else:
        node_colors = ["#3B82F6"] * subgraph.number_of_nodes()
    
    edge_colors = [edge_type_colors.get(subgraph.edges[e].get('type', 'Conference'), '#CBD5E1') for e in subgraph.edges()]
    nx.draw_networkx_edges(subgraph, pos, ax=ax, edge_color=edge_colors, width=2, alpha=0.7)
    
    node_size = max(300, min(800, 3000 // num_nodes))
    nx.draw_networkx_nodes(subgraph, pos, ax=ax, node_color=node_colors, node_size=node_size, 
                           edgecolors='white', linewidths=1.5)
    
    font_size = max(6, min(10, 80 // num_nodes))
    nx.draw_networkx_labels(subgraph, pos, ax=ax, font_size=font_size, font_weight='bold')
    
    if legend_entries and color_by != "year":
        legend_handles = [plt.Line2D([0], [0], marker='o', color='w', 
                                      markerfacecolor=color, markersize=10, label=label)
                          for label, color in legend_entries.items()]
        node_legend = ax.legend(handles=legend_handles, loc='upper left', framealpha=0.9, title="Node Types")
        ax.add_artist(node_legend)
    
    edge_legend_handles = [plt.Line2D([0], [0], color=color, linewidth=2, label=label)
                           for label, color in edge_type_colors.items()]
    ax.legend(handles=edge_legend_handles, loc='upper right', framealpha=0.9, title="Edge Types")
    
    sector_title = sector.replace("-", " ").title()
    intl_suffix = " (International: Grey)" if grey_international else ""
    ax.set_title(f"{sector_title} - Component {component_idx} of {total_components} ({num_nodes} nodes){intl_suffix}", 
                 fontsize=14, fontweight='bold', pad=20)
    ax.axis('off')
    
    plt.tight_layout()
    
    buffer = BytesIO()
    fig.savefig(buffer, format='png', dpi=150, bbox_inches='tight', 
                facecolor='white', edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()

def render_graph_from_existing(G, sector: str, year_start: int, year_end: int, color_by: str = "type", 
                                grey_international: bool = False, layout: str = "kamada_kawai") -> bytes:
    """Render network graph as PNG image using a pre-built graph."""
    if G.number_of_nodes() == 0:
        fig, ax = plt.subplots(figsize=(10, 8))
        ax.text(0.5, 0.5, "No data available for selected filters", 
                ha='center', va='center', fontsize=14, color='gray')
        ax.set_xlim(0, 1)
        ax.set_ylim(0, 1)
        ax.axis('off')
        
        buffer = BytesIO()
        fig.savefig(buffer, format='png', dpi=150, bbox_inches='tight', 
                    facecolor='white', edgecolor='none')
        plt.close(fig)
        buffer.seek(0)
        return buffer.getvalue()
    
    fig, ax = plt.subplots(figsize=(14, 10))
    
    try:
        if layout == "spring":
            pos = nx.spring_layout(G, k=2, iterations=100, seed=42, scale=2)
        elif layout == "spectral":
            pos = compute_spectral_layout_for_components(G)
        elif layout == "arf":
            pos = nx.arf_layout(G, seed=42)
        else:
            pos = nx.kamada_kawai_layout(G, scale=2)
    except Exception as e:
        print(f"Layout error: {e}", file=sys.stderr)
        pos = nx.spring_layout(G, k=2, iterations=100, seed=42, scale=2)
    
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
            
        sm = plt.cm.ScalarMappable(cmap=cmap, norm=plt.Normalize(vmin=min_year, vmax=max_year))
        sm.set_array([])
        cbar = plt.colorbar(sm, ax=ax, shrink=0.5, label='Year Founded')
        
    elif color_by == "community":
        node_community = get_communities(G)
        num_communities = len(set(node_community.values())) if node_community else 1
        cmap = cm.get_cmap('tab10')
        
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comm = node_community.get(node, 0)
                color = cmap(comm % 10)
                node_colors.append(color)
                comm_label = f"Community {comm + 1}"
                if comm_label not in legend_entries:
                    legend_entries[comm_label] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    
    elif color_by == "component":
        components = list(nx.connected_components(G))
        node_to_component = {}
        for idx, comp in enumerate(components):
            for node in comp:
                node_to_component[node] = idx
        
        cmap = cm.get_cmap('tab20')
        
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = not is_usa_country(country)
            
            if grey_international and is_international:
                node_colors.append(INTERNATIONAL_GREY)
            else:
                comp_idx = node_to_component.get(node, 0)
                color = cmap(comp_idx % 20)
                node_colors.append(color)
                comp_label = f"Component {comp_idx + 1}"
                if comp_label not in legend_entries:
                    legend_entries[comp_label] = color
        
        if grey_international:
            legend_entries["International"] = INTERNATIONAL_GREY
    else:
        node_colors = ["#3B82F6"] * G.number_of_nodes()
    
    edge_colors = [edge_type_colors.get(G.edges[e].get('type', 'Conference'), '#CBD5E1') for e in G.edges()]
    nx.draw_networkx_edges(G, pos, ax=ax, edge_color=edge_colors, width=1.5, alpha=0.7)
    
    nx.draw_networkx_nodes(G, pos, ax=ax, node_color=node_colors, node_size=200, 
                           edgecolors='white', linewidths=1)
    
    if legend_entries and color_by != "year":
        legend_handles = [plt.Line2D([0], [0], marker='o', color='w', 
                                      markerfacecolor=color, markersize=10, label=label)
                          for label, color in legend_entries.items()]
        node_legend = ax.legend(handles=legend_handles, loc='upper left', framealpha=0.9, title="Node Types")
        ax.add_artist(node_legend)
    
    edge_legend_handles = [plt.Line2D([0], [0], color=color, linewidth=2, label=label)
                           for label, color in edge_type_colors.items()]
    ax.legend(handles=edge_legend_handles, loc='upper right', framealpha=0.9, title="Edge Types")
    
    sector_title = sector.replace("-", " ").title()
    intl_suffix = " (International: Grey)" if grey_international else ""
    ax.set_title(f"{sector_title} Network ({year_start}-{year_end}){intl_suffix}", 
                 fontsize=14, fontweight='bold', pad=20)
    ax.axis('off')
    
    plt.tight_layout()
    
    buffer = BytesIO()
    fig.savefig(buffer, format='png', dpi=150, bbox_inches='tight', 
                facecolor='white', edgecolor='none')
    plt.close(fig)
    buffer.seek(0)
    return buffer.getvalue()

def render_graphs_with_components(sector: str, year_start: int, year_end: int, color_by: str = "type", 
                                   grey_international: bool = False, edge_types: list = None, 
                                   layout: str = "kamada_kawai", max_components: int = 3) -> list:
    """Render main graph plus individual component graphs. Returns list of dicts with image data and metadata.
    For large networks (500+ nodes), only renders the main graph to avoid memory issues.
    """
    relationships = fetch_relationships(sector, year_start, year_end, edge_types)
    G = build_graph(relationships)
    
    graphs = []
    num_nodes = G.number_of_nodes()
    num_edges = G.number_of_edges()
    
    main_graph_data = render_graph_from_existing(G, sector, year_start, year_end, color_by, grey_international, layout)
    graphs.append({
        "type": "main",
        "title": f"Full Network ({num_nodes} nodes, {num_edges} edges)",
        "image": base64.b64encode(main_graph_data).decode('utf-8')
    })
    
    if num_nodes == 0 or num_nodes > 500:
        return graphs
    
    components = list(nx.connected_components(G))
    components = sorted(components, key=len, reverse=True)
    total_components = len(components)
    
    components_to_render = min(max_components, total_components)
    
    for idx, component in enumerate(components[:components_to_render], start=1):
        component_data = render_component_graph(
            G, component, idx, total_components,
            color_by, grey_international, layout,
            sector, year_start, year_end
        )
        if component_data:
            graphs.append({
                "type": "component",
                "title": f"Component {idx} of {total_components} ({len(component)} nodes)",
                "image": base64.b64encode(component_data).decode('utf-8')
            })
    
    if total_components > components_to_render:
        graphs.append({
            "type": "info",
            "title": f"Note: Showing {components_to_render} of {total_components} components (largest first)",
            "image": ""
        })
    
    return graphs

def render_single_component(sector: str, year_start: int, year_end: int, component_idx: int,
                             color_by: str = "type", grey_international: bool = False,
                             edge_types: list = None, layout: str = "kamada_kawai") -> dict:
    """Render a single component graph by index. Returns dict with image data and metadata."""
    relationships = fetch_relationships(sector, year_start, year_end, edge_types)
    G = build_graph(relationships)
    
    if G.number_of_nodes() == 0:
        return {"error": "No data found", "total_components": 0}
    
    components = list(nx.connected_components(G))
    components = sorted(components, key=len, reverse=True)
    total_components = len(components)
    
    if component_idx < 1 or component_idx > total_components:
        return {"error": f"Invalid component index. Must be 1-{total_components}", "total_components": total_components}
    
    component = components[component_idx - 1]
    component_data = render_component_graph(
        G, component, component_idx, total_components,
        color_by, grey_international, layout,
        sector, year_start, year_end
    )
    
    if component_data:
        return {
            "type": "component",
            "title": f"Component {component_idx} of {total_components} ({len(component)} nodes)",
            "image": base64.b64encode(component_data).decode('utf-8'),
            "total_components": total_components,
            "component_idx": component_idx
        }
    else:
        return {"error": "Failed to render component", "total_components": total_components}

def export_to_excel(metrics: dict, sector: str, year_start: int, year_end: int) -> bytes:
    """Export metrics to Excel file."""
    wb = openpyxl.Workbook()
    
    ws_network = wb.active
    ws_network.title = "Network Metrics"
    
    header_fill = PatternFill(start_color="4472C4", end_color="4472C4", fill_type="solid")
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
    metrics_map = [
        ("Number of Nodes", network_data.get("numNodes", 0)),
        ("Number of Edges", network_data.get("numEdges", 0)),
        ("Network Density", network_data.get("density", 0)),
        ("Degree Centralization", network_data.get("centralization", 0)),
        ("Modularity", network_data.get("modularity", 0)),
        ("Number of Communities", network_data.get("numCommunities", 0)),
        ("Connected Components", network_data.get("numComponents", 0)),
    ]
    
    for i, (label, value) in enumerate(metrics_map, start=6):
        ws_network[f"A{i}"] = label
        ws_network[f"B{i}"] = round(value, 6) if isinstance(value, float) else value
    
    ws_network.column_dimensions["A"].width = 25
    ws_network.column_dimensions["B"].width = 15
    
    ws_nodes = wb.create_sheet("Node Metrics")
    
    headers = ["Organization", "Degree Centrality", "Closeness Centrality", "Betweenness Centrality", "Community"]
    for col, header in enumerate(headers, start=1):
        cell = ws_nodes.cell(row=1, column=col, value=header)
        cell.fill = header_fill
        cell.font = header_font
    
    node_data = metrics.get("nodeLevel", [])
    for row, node in enumerate(node_data, start=2):
        ws_nodes.cell(row=row, column=1, value=node.get("node", ""))
        ws_nodes.cell(row=row, column=2, value=round(node.get("degreeCentrality", 0), 6))
        ws_nodes.cell(row=row, column=3, value=round(node.get("closenessCentrality", 0), 6))
        ws_nodes.cell(row=row, column=4, value=round(node.get("betweennessCentrality", 0), 6))
        ws_nodes.cell(row=row, column=5, value=node.get("community", 0))
    
    ws_nodes.column_dimensions["A"].width = 30
    ws_nodes.column_dimensions["B"].width = 18
    ws_nodes.column_dimensions["C"].width = 20
    ws_nodes.column_dimensions["D"].width = 22
    ws_nodes.column_dimensions["E"].width = 12
    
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
        print("Commands: analyze, export, render, render_all")
        sys.exit(1)
    
    command = sys.argv[1]
    
    if command == "analyze":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        edge_types = parse_edge_types(sys.argv[5]) if len(sys.argv) > 5 else None
        
        result = analyze_network(sector, year_start, year_end, edge_types)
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
        grey_international = sys.argv[6].lower() == "true" if len(sys.argv) > 6 else False
        edge_types = parse_edge_types(sys.argv[7]) if len(sys.argv) > 7 else None
        layout = sys.argv[8] if len(sys.argv) > 8 else "kamada_kawai"
        
        png_data = render_graph(sector, year_start, year_end, color_by, grey_international, edge_types, layout)
        sys.stdout.buffer.write(png_data)
    
    elif command == "render_all":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        color_by = sys.argv[5] if len(sys.argv) > 5 else "type"
        grey_international = sys.argv[6].lower() == "true" if len(sys.argv) > 6 else False
        edge_types = parse_edge_types(sys.argv[7]) if len(sys.argv) > 7 else None
        layout = sys.argv[8] if len(sys.argv) > 8 else "kamada_kawai"
        
        graphs = render_graphs_with_components(sector, year_start, year_end, color_by, grey_international, edge_types, layout)
        print(json.dumps(graphs))
    
    elif command == "render_component":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        component_idx = int(sys.argv[5]) if len(sys.argv) > 5 else 1
        color_by = sys.argv[6] if len(sys.argv) > 6 else "type"
        grey_international = sys.argv[7].lower() == "true" if len(sys.argv) > 7 else False
        edge_types = parse_edge_types(sys.argv[8]) if len(sys.argv) > 8 else None
        layout = sys.argv[9] if len(sys.argv) > 9 else "kamada_kawai"
        
        result = render_single_component(sector, year_start, year_end, component_idx, color_by, grey_international, edge_types, layout)
        print(json.dumps(result))

if __name__ == "__main__":
    main()

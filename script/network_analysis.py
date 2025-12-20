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

INTERNATIONAL_GREY = "#9CA3AF"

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
            orgs[name] = {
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

def fetch_relationships_from_db(sector: str, year_start: int, year_end: int):
    """Fetch relationships from database filtered by sector and year range."""
    conn = get_db_connection()
    if not conn:
        return []
    
    try:
        cursor = conn.cursor()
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
                "source": source,
                "target": target,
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

def fetch_relationships(sector: str, year_start: int, year_end: int):
    """Fetch relationships - tries database first, falls back to mock data."""
    db_relationships = fetch_relationships_from_db(sector, year_start, year_end)
    if db_relationships:
        return db_relationships
    
    mock_relationships = [
        {"source": "3M", "target": "MIT", "type": "Research Partnership", "year": 2023, "group": "e-textiles"},
        {"source": "Google ATAP", "target": "Levi Strauss", "type": "Collaboration", "year": 2022, "group": "e-textiles"},
        {"source": "DuPont", "target": "Virginia Tech", "type": "Research Partnership", "year": 2023, "group": "e-textiles"},
        {"source": "Intel", "target": "Clothing+", "type": "Collaboration", "year": 2021, "group": "e-textiles"},
        {"source": "Texas Instruments", "target": "Adafruit", "type": "Collaboration", "year": 2020, "group": "e-textiles"},
        {"source": "MIT", "target": "Adafruit", "type": "Research Partnership", "year": 2022, "group": "e-textiles"},
        {"source": "Google ATAP", "target": "3M", "type": "Collaboration", "year": 2023, "group": "e-textiles"},
        {"source": "Nike", "target": "Oregon State University", "type": "Collaboration", "year": 2022, "group": "sustainable"},
        {"source": "Patagonia", "target": "Fair Trade USA", "type": "Certification", "year": 2021, "group": "sustainable"},
        {"source": "Adidas", "target": "Parley for the Oceans", "type": "Collaboration", "year": 2020, "group": "sustainable"},
        {"source": "H&M", "target": "Ellen MacArthur Foundation", "type": "Membership", "year": 2021, "group": "sustainable"},
        {"source": "Levi Strauss", "target": "IFC", "type": "Funding", "year": 2023, "group": "sustainable"},
        {"source": "Cone Denim", "target": "Repreve", "type": "Collaboration", "year": 2022, "group": "sustainable"},
        {"source": "Nike", "target": "Ellen MacArthur Foundation", "type": "Membership", "year": 2023, "group": "sustainable"},
        {"source": "Patagonia", "target": "Bluesign", "type": "Certification", "year": 2020, "group": "sustainable"},
        {"source": "H&M", "target": "Better Cotton Initiative", "type": "Membership", "year": 2019, "group": "sustainable"},
        {"source": "Adidas", "target": "Bluesign", "type": "Certification", "year": 2021, "group": "sustainable"},
    ]
    
    filtered = [
        r for r in mock_relationships
        if r["group"] == sector and year_start <= r["year"] <= year_end
    ]
    
    return filtered

def get_node_attributes():
    """Get node attributes - tries database first, falls back to mock data."""
    db_orgs = fetch_organizations_from_db()
    if db_orgs:
        return db_orgs
    
    mock_node_attributes = {
        "3M": {"type": "Industry", "year_founded": 1902, "country": "USA"},
        "MIT": {"type": "University/College", "year_founded": 1861, "country": "USA"},
        "Google ATAP": {"type": "Industry", "year_founded": 2012, "country": "USA"},
        "Levi Strauss": {"type": "Industry", "year_founded": 1853, "country": "USA"},
        "DuPont": {"type": "Industry", "year_founded": 1802, "country": "USA"},
        "Virginia Tech": {"type": "University/College", "year_founded": 1872, "country": "USA"},
        "Intel": {"type": "Industry", "year_founded": 1968, "country": "USA"},
        "Clothing+": {"type": "Industry", "year_founded": 2010, "country": "Finland"},
        "Texas Instruments": {"type": "Industry", "year_founded": 1951, "country": "USA"},
        "Adafruit": {"type": "Industry", "year_founded": 2005, "country": "USA"},
        "Nike": {"type": "Industry", "year_founded": 1964, "country": "USA"},
        "Oregon State University": {"type": "University/College", "year_founded": 1868, "country": "USA"},
        "Patagonia": {"type": "Industry", "year_founded": 1973, "country": "USA"},
        "Fair Trade USA": {"type": "Nonprofit", "year_founded": 1998, "country": "USA"},
        "Adidas": {"type": "Industry", "year_founded": 1949, "country": "Germany"},
        "Parley for the Oceans": {"type": "Nonprofit", "year_founded": 2012, "country": "USA"},
        "H&M": {"type": "Industry", "year_founded": 1947, "country": "Sweden"},
        "Ellen MacArthur Foundation": {"type": "Nonprofit", "year_founded": 2010, "country": "UK"},
        "IFC": {"type": "Government", "year_founded": 1956, "country": "USA"},
        "Cone Denim": {"type": "Industry", "year_founded": 1891, "country": "USA"},
        "Repreve": {"type": "Industry", "year_founded": 2007, "country": "USA"},
        "Bluesign": {"type": "Nonprofit", "year_founded": 2000, "country": "Switzerland"},
        "Better Cotton Initiative": {"type": "Nonprofit", "year_founded": 2009, "country": "Switzerland"},
    }
    return mock_node_attributes

def build_graph(relationships: list) -> nx.Graph:
    """Build a NetworkX graph from relationships."""
    G = nx.Graph()
    node_attributes = get_node_attributes()
    
    for rel in relationships:
        G.add_edge(rel["source"], rel["target"], 
                   type=rel["type"], 
                   year=rel["year"])
    for node in G.nodes():
        attrs = node_attributes.get(node, {"type": "Unknown", "year_founded": 2000, "country": "USA"})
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

def analyze_network(sector: str, year_start: int, year_end: int) -> dict:
    """Main analysis function."""
    relationships = fetch_relationships(sector, year_start, year_end)
    G = build_graph(relationships)
    
    network_metrics = compute_network_metrics(G)
    node_metrics = compute_node_metrics(G)
    
    return {
        "networkLevel": network_metrics,
        "nodeLevel": node_metrics,
    }

def render_graph(sector: str, year_start: int, year_end: int, color_by: str = "type", grey_international: bool = False) -> bytes:
    """Render network graph as PNG image with colored nodes."""
    relationships = fetch_relationships(sector, year_start, year_end)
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
    
    fig, ax = plt.subplots(figsize=(12, 9))
    
    pos = nx.spring_layout(G, k=2, iterations=50, seed=42)
    
    node_colors = []
    legend_entries = {}
    
    if color_by == "type":
        for node in G.nodes():
            country = G.nodes[node].get("country", "USA")
            is_international = country != "USA"
            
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
            is_international = country != "USA"
            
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
            is_international = country != "USA"
            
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
    else:
        node_colors = ["#3B82F6"] * G.number_of_nodes()
    
    nx.draw_networkx_edges(G, pos, ax=ax, edge_color='#CBD5E1', width=1.5, alpha=0.7)
    
    nx.draw_networkx_nodes(G, pos, ax=ax, node_color=node_colors, node_size=800, 
                           edgecolors='white', linewidths=2)
    
    labels = {node: node if len(node) <= 15 else node[:12] + "..." for node in G.nodes()}
    nx.draw_networkx_labels(G, pos, labels, ax=ax, font_size=8, font_weight='bold')
    
    if legend_entries and color_by != "year":
        legend_handles = [plt.Line2D([0], [0], marker='o', color='w', 
                                      markerfacecolor=color, markersize=10, label=label)
                          for label, color in legend_entries.items()]
        ax.legend(handles=legend_handles, loc='upper left', framealpha=0.9)
    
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

def main():
    """CLI entry point for testing."""
    if len(sys.argv) < 2:
        print("Usage: python network_analysis.py <command> [args]")
        print("Commands: analyze, export, render")
        sys.exit(1)
    
    command = sys.argv[1]
    
    if command == "analyze":
        sector = sys.argv[2] if len(sys.argv) > 2 else "e-textiles"
        year_start = int(sys.argv[3]) if len(sys.argv) > 3 else 2018
        year_end = int(sys.argv[4]) if len(sys.argv) > 4 else 2024
        
        result = analyze_network(sector, year_start, year_end)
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
        
        png_data = render_graph(sector, year_start, year_end, color_by, grey_international)
        sys.stdout.buffer.write(png_data)

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
NetworkX-based network analysis API for OrgData Refinery.
Computes network metrics and exports results to Excel.
"""

import json
import sys
import os
from io import BytesIO

import networkx as nx
from networkx.algorithms import community
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import psycopg2

def get_db_connection():
    """Get database connection using DATABASE_URL."""
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise ValueError("DATABASE_URL environment variable not set")
    return psycopg2.connect(database_url)

def fetch_relationships(sector: str, year_start: int, year_end: int):
    """Fetch relationships from database filtered by sector and year range."""
    group_map = {
        "e-textiles": "e-textiles",
        "sustainable": "sustainable"
    }
    group = group_map.get(sector, "e-textiles")
    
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
        if r["group"] == group and year_start <= r["year"] <= year_end
    ]
    
    return filtered

def build_graph(relationships: list) -> nx.Graph:
    """Build a NetworkX graph from relationships."""
    G = nx.Graph()
    for rel in relationships:
        G.add_edge(rel["source"], rel["target"], 
                   type=rel["type"], 
                   year=rel["year"])
    return G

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
    
    try:
        communities_gen = community.greedy_modularity_communities(G)
        communities_list = list(communities_gen)
        node_community = {}
        for i, comm in enumerate(communities_list):
            for node in comm:
                node_community[node] = i + 1
    except:
        node_community = {n: 0 for n in G.nodes()}
    
    node_metrics = []
    for node in sorted(G.nodes()):
        node_metrics.append({
            "node": node,
            "degreeCentrality": degree_cent.get(node, 0),
            "closenessCentrality": closeness_cent.get(node, 0),
            "betweennessCentrality": betweenness_cent.get(node, 0),
            "community": node_community.get(node, 0),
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
        print("Commands: analyze, export")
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

if __name__ == "__main__":
    main()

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
    parser = argparse.ArgumentParser(description="OrgData Refinery Enrichment Pipeline")
    parser.add_argument("--max", type=int, help="Maximum number of organizations to process")
    parser.add_argument("--stats", action="store_true", help="Show pipeline statistics")
    parser.add_argument("--reset", action="store_true", help="Reset stuck enriching orgs to pending")
    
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

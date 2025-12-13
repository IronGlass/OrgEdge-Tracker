import time
import json
import sys
from typing import Optional
from concurrent.futures import ThreadPoolExecutor, as_completed

from db import (
    get_pending_organizations,
    update_organization_status,
    update_organization_enriched,
    get_pipeline_stats,
    reset_enriching_to_pending
)
from serp import search_organization, search_wikidata, extract_official_website
from scraper import scrape_webpage, scrape_wikidata_entity, resolve_wikidata_entity
from llm import extract_organization_data

BATCH_SIZE = 25
MAX_WORKERS = 3
CONFIDENCE_VERIFIED = 0.8
CONFIDENCE_REVIEW = 0.5

def log_progress(message: str, org_id: Optional[str] = None, org_name: Optional[str] = None):
    data = {
        "type": "progress",
        "message": message,
        "org_id": org_id,
        "org_name": org_name,
        "timestamp": time.time()
    }
    print(json.dumps(data), flush=True)

def log_stats():
    stats = get_pipeline_stats()
    data = {
        "type": "stats",
        "stats": stats,
        "timestamp": time.time()
    }
    print(json.dumps(data), flush=True)

def enrich_organization(org_id: str, org_name: str) -> bool:
    try:
        update_organization_status(org_id, "enriching")
        log_progress(f"Starting enrichment", org_id, org_name)
        
        search_results = None
        wikidata_content = None
        webpage_content = None
        
        try:
            search_results = search_organization(org_name)
            time.sleep(0.5)
        except Exception as e:
            log_progress(f"Search failed: {e}", org_id, org_name)
        
        try:
            wikidata_search = search_wikidata(org_name)
            if wikidata_search and wikidata_search.get("wikidata_url"):
                wikidata_content = scrape_wikidata_entity(wikidata_search["wikidata_url"])
                if wikidata_content:
                    if wikidata_content.get("country"):
                        resolved = resolve_wikidata_entity(wikidata_content["country"])
                        if resolved:
                            wikidata_content["country_name"] = resolved
                    if wikidata_content.get("headquarters"):
                        resolved = resolve_wikidata_entity(wikidata_content["headquarters"])
                        if resolved:
                            wikidata_content["headquarters_name"] = resolved
            time.sleep(0.3)
        except Exception as e:
            log_progress(f"Wikidata lookup failed: {e}", org_id, org_name)
        
        if search_results:
            try:
                official_url = extract_official_website(search_results)
                if official_url:
                    webpage_content = scrape_webpage(official_url)
            except Exception as e:
                log_progress(f"Web scraping failed: {e}", org_id, org_name)
        
        extracted = extract_organization_data(
            org_name,
            webpage_content=webpage_content,
            wikidata_content=wikidata_content,
            search_results=search_results
        )
        
        if not extracted:
            update_organization_status(org_id, "failed")
            log_progress(f"Extraction failed - no data returned", org_id, org_name)
            return False
        
        confidence = extracted.get("confidenceScore", 0)
        if confidence >= CONFIDENCE_VERIFIED:
            status = "verified"
        elif confidence >= CONFIDENCE_REVIEW:
            status = "review_needed"
        else:
            status = "failed"
        
        source = "Wikidata" if wikidata_content else ("Official Site" if webpage_content else "Manual")
        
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
            status=status
        )
        
        log_progress(f"Enriched with confidence {confidence:.2f} -> {status}", org_id, org_name)
        return True
        
    except Exception as e:
        log_progress(f"Error: {e}", org_id, org_name)
        update_organization_status(org_id, "failed")
        return False

def process_batch(batch: list) -> dict:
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
    log_progress("Pipeline starting")
    log_stats()
    
    reset_count = reset_enriching_to_pending()
    if reset_count > 0:
        log_progress(f"Reset {reset_count} stuck enriching orgs to pending")
    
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
        
        log_stats()
        log_progress(f"Batch complete: {results['success']} success, {results['failed']} failed")
        
        time.sleep(1)
    
    log_progress(f"Pipeline complete: {total_processed} processed, {total_success} success, {total_failed} failed")
    log_stats()
    
    return {
        "total_processed": total_processed,
        "success": total_success,
        "failed": total_failed
    }

if __name__ == "__main__":
    max_orgs = None
    if len(sys.argv) > 1:
        try:
            max_orgs = int(sys.argv[1])
        except ValueError:
            pass
    
    run_pipeline(max_orgs=max_orgs)

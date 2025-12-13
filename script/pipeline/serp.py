import os
import requests
import time
from typing import Optional, Dict, Any, List

SERPAPI_KEY = os.environ.get("SERPAPI_API_KEY")
SERPAPI_URL = "https://serpapi.com/search"

def search_organization(org_name: str, max_retries: int = 3) -> Optional[Dict[str, Any]]:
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
            response = requests.get(SERPAPI_URL, params=params, timeout=30)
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
                print(f"SerpAPI request failed, retrying in {wait_time}s: {e}")
                time.sleep(wait_time)
            else:
                print(f"SerpAPI request failed after {max_retries} attempts: {e}")
                raise
    
    return None

def search_wikidata(org_name: str) -> Optional[Dict[str, Any]]:
    if not SERPAPI_KEY:
        raise ValueError("SERPAPI_API_KEY environment variable not set")
    
    params = {
        "engine": "google",
        "q": f"{org_name} site:wikidata.org",
        "api_key": SERPAPI_KEY,
        "num": 3
    }
    
    try:
        response = requests.get(SERPAPI_URL, params=params, timeout=30)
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

def extract_official_website(search_results: Dict[str, Any]) -> Optional[str]:
    if not search_results:
        return None
    
    kg = search_results.get("knowledge_graph")
    if kg and kg.get("website"):
        return kg["website"]
    
    results = search_results.get("results", [])
    if results:
        return results[0].get("link")
    
    return None

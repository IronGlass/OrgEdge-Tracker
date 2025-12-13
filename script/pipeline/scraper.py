import requests
from bs4 import BeautifulSoup
from typing import Optional, Dict, Any
import re

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
}

def scrape_webpage(url: str, timeout: int = 15) -> Optional[Dict[str, Any]]:
    try:
        response = requests.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.text, "html.parser")
        
        for tag in soup(["script", "style", "nav", "header", "footer", "aside"]):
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
        about_section = soup.find(["section", "div"], {"class": re.compile(r"about|company|who-we-are", re.I)})
        if about_section:
            about_text = about_section.get_text(separator=" ", strip=True)[:2000]
        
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

def scrape_wikidata_entity(wikidata_url: str) -> Optional[Dict[str, Any]]:
    try:
        entity_id = wikidata_url.split("/wiki/")[-1].split("?")[0]
        if not entity_id.startswith("Q"):
            return None
        
        api_url = f"https://www.wikidata.org/wiki/Special:EntityData/{entity_id}.json"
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
    if not entity_id or not entity_id.startswith("Q"):
        return None
    
    try:
        api_url = f"https://www.wikidata.org/wiki/Special:EntityData/{entity_id}.json"
        response = requests.get(api_url, headers=HEADERS, timeout=10)
        response.raise_for_status()
        
        data = response.json()
        entity = data.get("entities", {}).get(entity_id, {})
        labels = entity.get("labels", {})
        label = labels.get("en", {}).get("value")
        
        return label
        
    except Exception:
        return None

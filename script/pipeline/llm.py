import os
import json
from openai import OpenAI
from typing import Optional, Dict, Any

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")

def get_client() -> OpenAI:
    if not OPENAI_API_KEY:
        raise ValueError("OPENAI_API_KEY environment variable not set")
    return OpenAI(api_key=OPENAI_API_KEY)

EXTRACTION_PROMPT = """You are an expert at extracting structured organization data from text.

Given the organization name and context information, extract the following fields:
- country: The country where the organization is headquartered (full country name)
- state: If the organization is in the USA, the state abbreviation (e.g., "CA", "NY"). Leave null for non-US organizations.
- hqLocation: The city and state/country of headquarters (e.g., "San Francisco, CA" or "London, UK")
- foundingYear: The year the organization was founded (integer)
- employeeCount: Approximate number of employees (integer, use best estimate if a range is given)
- type: One of "Industry", "University/College", "Nonprofit", "Government"
- subtype: More specific category (e.g., "Technology", "Healthcare", "Research University", "Federal Agency")
- parentCompany: Name of parent company if it's a subsidiary, otherwise null
- confidenceScore: Your confidence in the extracted data (0.0 to 1.0)

Return a JSON object with these fields. Use null for any field you cannot determine with confidence.

IMPORTANT:
- For confidenceScore, use 0.9+ if you found clear, reliable data
- Use 0.7-0.89 if data is partial or from less authoritative sources
- Use below 0.7 if data is uncertain or mostly guessed
"""

def extract_organization_data(
    org_name: str,
    webpage_content: Optional[Dict[str, Any]] = None,
    wikidata_content: Optional[Dict[str, Any]] = None,
    search_results: Optional[Dict[str, Any]] = None
) -> Optional[Dict[str, Any]]:
    client = get_client()
    
    context_parts = [f"Organization Name: {org_name}"]
    
    if wikidata_content:
        context_parts.append(f"\n--- Wikidata Information ---")
        context_parts.append(f"Description: {wikidata_content.get('description', 'N/A')}")
        if wikidata_content.get('inception'):
            context_parts.append(f"Founded: {wikidata_content.get('inception')}")
        if wikidata_content.get('employees'):
            context_parts.append(f"Employees: {wikidata_content.get('employees')}")
        if wikidata_content.get('country'):
            context_parts.append(f"Country Entity: {wikidata_content.get('country')}")
        if wikidata_content.get('headquarters'):
            context_parts.append(f"HQ Entity: {wikidata_content.get('headquarters')}")
        if wikidata_content.get('parent_org'):
            context_parts.append(f"Parent Org Entity: {wikidata_content.get('parent_org')}")
        if wikidata_content.get('industry'):
            context_parts.append(f"Industry Entity: {wikidata_content.get('industry')}")
    
    if webpage_content:
        context_parts.append(f"\n--- Official Website Content ---")
        context_parts.append(f"Title: {webpage_content.get('title', 'N/A')}")
        context_parts.append(f"Description: {webpage_content.get('meta_description', 'N/A')}")
        about_text = webpage_content.get('about_text')
        if about_text:
            context_parts.append(f"About Section: {about_text[:1500]}")
        else:
            context_parts.append(f"Page Content: {webpage_content.get('body_text', '')[:2000]}")
    
    if search_results:
        kg = search_results.get("knowledge_graph")
        if kg:
            context_parts.append(f"\n--- Knowledge Graph ---")
            context_parts.append(f"Title: {kg.get('title', 'N/A')}")
            context_parts.append(f"Type: {kg.get('type', 'N/A')}")
            if kg.get('description'):
                context_parts.append(f"Description: {kg.get('description')}")
    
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
            max_tokens=500
        )
        
        result_text = response.choices[0].message.content
        if not result_text:
            return None
        result = json.loads(result_text)
        
        valid_types = ["Industry", "University/College", "Nonprofit", "Government"]
        if result.get("type") and result["type"] not in valid_types:
            if "university" in result["type"].lower() or "college" in result["type"].lower():
                result["type"] = "University/College"
            elif "nonprofit" in result["type"].lower() or "non-profit" in result["type"].lower():
                result["type"] = "Nonprofit"
            elif "government" in result["type"].lower():
                result["type"] = "Government"
            else:
                result["type"] = "Industry"
        
        if result.get("foundingYear"):
            try:
                year = int(str(result["foundingYear"])[:4])
                if 1600 <= year <= 2025:
                    result["foundingYear"] = year
                else:
                    result["foundingYear"] = None
            except (ValueError, TypeError):
                result["foundingYear"] = None
        
        if result.get("employeeCount"):
            try:
                count = int(float(str(result["employeeCount"]).replace(",", "")))
                if count > 0:
                    result["employeeCount"] = count
                else:
                    result["employeeCount"] = None
            except (ValueError, TypeError):
                result["employeeCount"] = None
        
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

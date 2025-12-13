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
                "SELECT id, name FROM organizations WHERE status = 'pending' ORDER BY name LIMIT %s",
                (limit,)
            )
            return [dict(row) for row in cur.fetchall()]

def get_organizations_by_status(status: str, limit: int = 100) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM organizations WHERE status = %s ORDER BY name LIMIT %s",
                (status, limit)
            )
            return [dict(row) for row in cur.fetchall()]

def update_organization_status(org_id: str, status: str) -> None:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE organizations SET status = %s, last_updated = NOW() WHERE id = %s",
                (status, org_id)
            )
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
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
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
                """,
                (country, state, hq_location, founding_year, employee_count,
                 org_type, subtype, parent_company, confidence_score, source, status, org_id)
            )
        conn.commit()

def get_pipeline_stats() -> Dict[str, int]:
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT 
                    COUNT(*) FILTER (WHERE status = 'pending') as pending,
                    COUNT(*) FILTER (WHERE status = 'enriching') as enriching,
                    COUNT(*) FILTER (WHERE status = 'verified') as verified,
                    COUNT(*) FILTER (WHERE status = 'review_needed') as review_needed,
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
                "UPDATE organizations SET status = 'pending' WHERE status = 'enriching'"
            )
            count = cur.rowcount
        conn.commit()
        return count

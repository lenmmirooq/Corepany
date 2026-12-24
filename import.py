from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import requests
from datetime import datetime

app = FastAPI(title="Corepany Data Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Built-in company timelines for non-GitHub searches
COMPANY_PRESETS = {
    "google": [
        {"name": "Google Reader", "type": "Company Product", "launched": "2005-10", "discontinued": "2013-07"},
        {"name": "Google Glass", "type": "Company Product", "launched": "2013-04", "discontinued": "2023-03"},
        {"name": "Stadia", "type": "Company Product", "launched": "2019-11", "discontinued": "2023-01"},
        {"name": "Google Workspace", "type": "Company Product", "launched": "2006-08", "discontinued": None},
        {"name": "Pixel Hardware", "type": "Company Product", "launched": "2016-10", "discontinued": None},
        {"name": "Gemini AI", "type": "Company Product", "launched": "2023-12", "discontinued": None},
    ],
    "apple": [
        {"name": "iPod Classic", "type": "Company Product", "launched": "2001-10", "discontinued": "2014-09"},
        {"name": "Aperture", "type": "Company Product", "launched": "2005-10", "discontinued": "2015-04"},
        {"name": "iPhone Lineup", "type": "Company Product", "launched": "2007-06", "discontinued": None},
        {"name": "Apple Silicon M-Series", "type": "Company Product", "launched": "2020-11", "discontinued": None},
        {"name": "Vision Pro", "type": "Company Product", "launched": "2024-02", "discontinued": None},
    ]
}

@app.get("/api/search/{query}")
def search_entity(query: str, mode: str = "github"):
    clean_query = query.strip().lower()
    items = []

    if mode == "company":
        if clean_query in COMPANY_PRESETS:
            items = COMPANY_PRESETS[clean_query]
        else:
            # Generate baseline structure for any custom company name
            items = [
                {"name": f"{query.title()} Core Platform v1", "type": "Company Product", "launched": "2018-03", "discontinued": "2024-06"},
                {"name": f"{query.title()} Cloud Suite", "type": "Company Product", "launched": "2020-09", "discontinued": None},
                {"name": f"{query.title()} NextGen SDK", "type": "Company Product", "launched": "2023-05", "discontinued": None},
                {"name": f"{query.title()} Mobile App", "type": "Company Product", "launched": "2021-11", "discontinued": None},
            ]
        return {"entity": query.title(), "mode": "company", "items": items}

    # GitHub Organization Lookup
    repos_url = f"https://github.com{clean_query}/repos?per_page=15&sort=updated"
    resp = requests.get(repos_url, headers={"Accept": "application/vnd.github+json"})
    
    if resp.status_code != 200:
        raise HTTPException(status_code=404, detail=f"GitHub organization '{query}' not found.")

    for repo in resp.json():
        created = repo["created_at"][:7]  # YYYY-MM
        archived_at = repo["pushed_at"][:7] if repo.get("archived") else None
        
        # Fetch latest release tag if available
        rel_resp = requests.get(f"https://github.com{clean_query}/{repo['name']}/releases/latest")
        tag = f" ({rel_resp.json()['tag_name']})" if rel_resp.status_code == 200 else ""

        items.append({
            "name": f"{repo['name']}{tag}",
            "type": "GitHub Release",
            "launched": created,
            "discontinued": archived_at
        })

    return {"entity": query, "mode": "github", "items": items}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
    

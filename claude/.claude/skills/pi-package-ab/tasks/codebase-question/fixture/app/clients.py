from app.http import HttpClient

PROFILES = {
    "billing": "ledger",
    "search": "search",
    "notifications": "notify",
}


def client_for(service: str, base_url: str) -> HttpClient:
    return HttpClient(base_url, profile=PROFILES.get(service, "default"))

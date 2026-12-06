"""HACKING FOR ME API foundation.

This initial API intentionally exposes health/status only. Authentication,
role enforcement, database migrations and audited admin actions must be
implemented before collecting real user data or enabling privileged routes.
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="HACKING FOR ME API",
    version="0.1.0",
    description="API foundation for the HFM platform.",
)

# Replace with exact production frontend origins before deployment.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

@app.get("/health")
async def health():
    return {"status": "ok", "service": "hfm-api", "version": "0.1.0"}

@app.get("/api/v1/status")
async def status():
    return {
        "platform": "HACKING FOR ME",
        "stage": "foundation",
        "auth_enabled": False,
        "database_connected": False,
        "message": "Demo API only; do not use for production accounts yet.",
    }

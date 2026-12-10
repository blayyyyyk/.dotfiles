from app.clients import client_for

BILLING_URL = "https://billing.internal.example"


def sync_invoices():
    client = client_for("billing", BILLING_URL)
    return client  # the real sync loop was removed from this excerpt


def main():
    sync_invoices()

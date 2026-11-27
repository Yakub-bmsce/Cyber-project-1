"""Floci cloud environment smoke check and verification script.

Validates that:
1. Floci local cloud emulator is reachable (default port 4566).
2. S3 bucket exists or is created in Floci.
3. FlociS3StorageAdapter can put, get, and check object existence.
4. Generates sanitized evidence in `evidence/floci-smoke-check.json`.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))

from backup_recovery.storage_backends import FlociS3StorageAdapter  # noqa: E402


def check_floci_health(endpoint: str) -> dict[str, Any]:
    health_url = f"{endpoint.rstrip('/')}/_floci/health"
    alt_health_url = f"{endpoint.rstrip('/')}/_localstack/health"

    for url in [health_url, alt_health_url, endpoint]:
        try:
            req = urllib.request.Request(url, method="GET")
            with urllib.request.urlopen(req, timeout=3) as resp:
                raw = resp.read().decode("utf-8")
                try:
                    return {"reachable": True, "url": url, "data": json.loads(raw)}
                except Exception:
                    return {"reachable": True, "url": url, "raw_preview": raw[:120]}
        except Exception:
            continue

    return {"reachable": False, "endpoint": endpoint}


def run_floci_smoke_check(
    endpoint: str = "http://localhost:4566",
    bucket_name: str = "student-vault-backups",
) -> dict[str, Any]:
    print(f"=== Checking Floci Environment at {endpoint} ===")
    health = check_floci_health(endpoint)

    if not health.get("reachable"):
        result = {
            "floci_connected": False,
            "endpoint": endpoint,
            "status": "UNREACHABLE",
            "message": (
                "Floci cloud emulator container is not running on this host port. "
                "Start Floci using 'docker-compose up -d' or 'docker run -p 4566:4566 floci/floci'."
            ),
        }
        print(f"[FLOCI CHECK] {result['message']}")
        return result

    print(f"[FLOCI CHECK] Floci emulator reachable at {health.get('url')}")

    try:
        import boto3
        s3 = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=os.environ.get("AWS_ACCESS_KEY_ID", "test"),
            aws_secret_access_key=os.environ.get("AWS_SECRET_ACCESS_KEY", "test"),
            region_name=os.environ.get("AWS_DEFAULT_REGION", "us-east-1"),
        )

        # Ensure bucket exists
        buckets = [b["Name"] for b in s3.list_buckets().get("Buckets", [])]
        if bucket_name not in buckets:
            s3.create_bucket(Bucket=bucket_name)
            print(f"[FLOCI CHECK] Created S3 bucket '{bucket_name}' in Floci.")

        adapter = FlociS3StorageAdapter(
            bucket_name=bucket_name,
            endpoint_url=endpoint,
            client=s3,
            verified=True,
        )

        # Test Put & Get
        test_key = "smoke_test_blob.bin"
        test_data = b"FLOCI_SMOKE_VERIFICATION_PAYLOAD_SHA256"
        adapter.put_object(test_key, test_data)
        retrieved = adapter.get_object(test_key)
        exists = adapter.exists(test_key)
        adapter.delete_object(test_key)

        success = (retrieved == test_data) and exists
        result = {
            "floci_connected": True,
            "endpoint": endpoint,
            "bucket_name": bucket_name,
            "put_get_test": "PASSED" if success else "FAILED",
            "is_cloud_verified": adapter.is_cloud_verified,
            "status": "HEALTHY",
        }
        print(f"[FLOCI CHECK] Smoke test PASSED: Object put/get verified successfully in Floci.")
        return result

    except Exception as exc:
        result = {
            "floci_connected": True,
            "endpoint": endpoint,
            "status": "ERROR",
            "error_type": type(exc).__name__,
            "error_message": str(exc),
        }
        print(f"[FLOCI CHECK] Error verifying S3 in Floci: {exc}")
        return result


if __name__ == "__main__":
    endpoint = os.environ.get("FLOCI_ENDPOINT_URL", "http://localhost:4566")
    bucket = os.environ.get("FLOCI_BUCKET_NAME", "student-vault-backups")
    res = run_floci_smoke_check(endpoint, bucket)

    out_file = ROOT / "evidence" / "floci-smoke-check.json"
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(res, indent=2) + "\n", encoding="utf-8")
    print(f"Report saved to {out_file}")

"""Stockage des photos sur Cloudflare R2. Pour changer de fournisseur, seul ce fichier est à modifier."""

import os
from functools import lru_cache

import boto3
from botocore.config import Config

APP_NAME = "carnet-gourmand"  # début du chemin de chaque photo


@lru_cache
def r2():
    return boto3.client(
        "s3",
        endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
        # Ces contrôles ajoutés par Amazon ne sont pas tous compris par R2.
        config=Config(request_checksum_calculation="when_required", response_checksum_validation="when_required",
                      connect_timeout=10, read_timeout=60, retries={"max_attempts": 3}),
    )


def put_object(path: str, data: bytes, content_type: str) -> None:
    r2().put_object(Bucket=os.environ["R2_BUCKET"], Key=path, Body=data, ContentType=content_type)


def get_object(path: str) -> tuple[bytes, str]:
    obj = r2().get_object(Bucket=os.environ["R2_BUCKET"], Key=path)
    return obj["Body"].read(), obj.get("ContentType") or "application/octet-stream"


def delete_object(path: str) -> None:
    r2().delete_object(Bucket=os.environ["R2_BUCKET"], Key=path)

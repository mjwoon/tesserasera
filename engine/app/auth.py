import os
from fastapi import Header

from .errors import APIError


async def require_token(x_engine_token: str = Header(alias="x-engine-token", default="")):
    token = os.getenv("ENGINE_TOKEN", "")
    if not token or x_engine_token != token:
        raise APIError(401, "UNAUTHORIZED", "Invalid or missing token", retryable=False)

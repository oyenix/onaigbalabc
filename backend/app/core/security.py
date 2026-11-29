import jwt
from fastapi import HTTPException

from app.core.config import settings

# Supabase publishes its public signing keys here (ES256 / RS256 projects).
# PyJWKClient fetches them once and caches them.
_jwks_client = (
    jwt.PyJWKClient(f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json")
    if settings.supabase_url
    else None
)


def decode_token(token: str) -> dict:
    """Verify a Supabase Auth access token.

    - ES256/RS256 (new Supabase signing keys): verified with the project's JWKS.
    - HS256 (legacy projects): verified with SUPABASE_JWT_SECRET.
    """
    try:
        alg = jwt.get_unverified_header(token).get("alg")

        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise HTTPException(500, "SUPABASE_JWT_SECRET is not set")
            key = settings.supabase_jwt_secret
        else:
            if _jwks_client is None:
                raise HTTPException(500, "SUPABASE_URL is not set")
            key = _jwks_client.get_signing_key_from_jwt(token).key

        return jwt.decode(
            token,
            key,
            algorithms=["HS256", "ES256", "RS256"],
            audience="authenticated",
        )
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

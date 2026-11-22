from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    supabase_jwt_secret: str = ""  # only needed for legacy HS256 projects
    cors_origins: str = "http://localhost:3000"

    # Needed for admin-generated logins, password changes and file uploads.
    # Read from .env like the rest (os.environ alone does not see .env).
    supabase_url: str = ""
    supabase_service_role_key: str = ""

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
from pathlib import Path
import pytest

from app.config import Settings
from app.main import create_app


@pytest.fixture(scope="module")
def test_app(tmp_path_factory: pytest.TempPathFactory):
    cache_dir: Path = tmp_path_factory.mktemp("exolens_api_cache")
    settings = Settings(
        cache_dir=cache_dir,
        ml_checkpoint_path=None,
        ml_config_path=None,
        auth_secret="test-secret-key",
    )
    return create_app(settings=settings)

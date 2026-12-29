from django.db import connections
import pytest

from apps.evaluations.services.evaluation_orchestrator import _EVAL_EXECUTOR


@pytest.fixture(autouse=True)
def _disable_unmanaged_eval_threads(settings):
    """Prevent unrelated tests from spawning post-commit daemon eval threads during DB teardown."""
    settings.EVALUATION_AUTO_BACKGROUND = False


@pytest.fixture(scope="session", autouse=True)
def _shutdown_eval_executor():
    yield
    _EVAL_EXECUTOR.shutdown(wait=True)
    connections.close_all()

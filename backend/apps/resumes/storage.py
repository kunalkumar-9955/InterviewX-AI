from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateResumeStorage(FileSystemStorage):
    """Store uploaded resumes outside MEDIA_ROOT with no public URL exposure."""

    def __init__(self, *args, **kwargs):
        location = kwargs.pop("location", None) or (Path(settings.PRIVATE_STORAGE_ROOT) / "resumes")
        kwargs.setdefault("base_url", None)
        super().__init__(location=str(location), *args, **kwargs)

    def url(self, name):
        raise NotImplementedError("Private resume files do not have public URLs.")


private_resume_storage = PrivateResumeStorage()

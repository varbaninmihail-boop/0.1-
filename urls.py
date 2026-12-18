from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from lessons import views as lessons_views

urlpatterns = [
    path("admin/", admin.site.urls),
    # service worker должен лежать в корне сайта, иначе он не видит все страницы
    path("sw.js", lessons_views.service_worker),
    path("manifest.webmanifest", lessons_views.manifest),
    path("", include("matching.urls")),
    path("", include("lessons.urls")),
    path("", include("pets.urls")),
    path("", include("friends.urls")),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

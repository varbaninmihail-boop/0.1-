from django.urls import path

from . import views

app_name = "pets"

urlpatterns = [
    path("pet/", views.pet_edit, name="edit"),
]

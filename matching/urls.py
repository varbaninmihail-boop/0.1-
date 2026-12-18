from django.contrib.auth import views as auth_views
from django.urls import path

from . import views

urlpatterns = [
    path("welcome/", views.welcome, name="welcome"),
    path("login/", auth_views.LoginView.as_view(template_name="matching/login.html"), name="login"),
    path("logout/", auth_views.LogoutView.as_view(), name="logout"),
    path("register/", views.register, name="register"),
    path("profile/edit/", views.profile_edit, name="profile_edit"),
    path("demo/", views.demo_list, name="demo"),
    path("demo/<int:pk>/", views.demo_login, name="demo_login"),
]

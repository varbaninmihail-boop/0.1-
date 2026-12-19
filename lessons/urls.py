from django.urls import path

from . import views

app_name = "lessons"

urlpatterns = [
    path("", views.leaders, name="leaders"),
    path("match/", views.matches, name="matches"),
    path("request/<int:student_id>/", views.request_create, name="request"),
    path("chats/", views.chats, name="chats"),
    path("chats/<int:pk>/", views.chat, name="chat"),
    path("meetings/<int:pk>/<str:action>/", views.meeting_action, name="action"),
    path("room/<int:pk>/", views.room, name="room"),
    path("review/<int:pk>/", views.review, name="review"),
    path("profile/", views.profile, name="profile"),
    path("people/<int:pk>/", views.person, name="person"),
    path("api/matches/", views.api_matches, name="api_matches"),
]

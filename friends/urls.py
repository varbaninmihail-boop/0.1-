from django.urls import path

from . import views

app_name = "friends"

urlpatterns = [
    path("friends/", views.friends, name="list"),
    path("friends/<int:pk>/<str:action>/", views.friend_action, name="action"),
    path("dm/<int:pk>/", views.dm, name="dm"),
    path("groups/new/", views.group_new, name="group_new"),
    path("groups/<int:pk>/", views.group, name="group"),
    path("groups/<int:pk>/call/", views.group_call, name="group_call"),
    path("groups/<int:pk>/call/poll/", views.group_call_poll, name="group_call_poll"),
    path("groups/<int:pk>/call/signal/", views.group_call_signal, name="group_call_signal"),
    path("groups/<int:pk>/call/leave/", views.group_call_leave, name="group_call_leave"),
    path("groups/<int:pk>/<str:action>/", views.group_action, name="group_action"),
    path("ping/", views.ping, name="ping"),
    path("call/to/<int:pk>/", views.call_page, name="call"),
    path("call/to/<int:pk>/start/", views.call_start, name="call_start"),
    path("call/<int:call_id>/", views.call_incoming, name="incoming"),
    path("call/<int:call_id>/state/", views.call_state, name="call_state"),
    path("call/<int:call_id>/answer/", views.call_answer, name="call_answer"),
    path("call/<int:call_id>/end/", views.call_end, name="call_end"),
]

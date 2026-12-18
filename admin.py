from django.contrib import admin

from .models import Call, Friendship, Group, GroupMessage, Message

admin.site.register(Friendship)
admin.site.register(Message)
admin.site.register(Call)
admin.site.register(Group)
admin.site.register(GroupMessage)

from django.contrib import admin

from .models import Lesson, Meeting, Message, Points, Review, RoomTask


class LessonInline(admin.TabularInline):
    model = Lesson
    extra = 0


@admin.register(Meeting)
class MeetingAdmin(admin.ModelAdmin):
    list_display = ["id", "from_student", "to_student", "exchange", "status", "created"]
    list_filter = ["status", "exchange"]
    inlines = [LessonInline]


admin.site.register(RoomTask)
admin.site.register(Review)
admin.site.register(Points)
admin.site.register(Message)

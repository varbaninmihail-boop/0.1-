from django.contrib import admin

from .models import Skill, Student


class SkillInline(admin.TabularInline):
    model = Skill
    extra = 0


@admin.register(Student)
class StudentAdmin(admin.ModelAdmin):
    list_display = ["name", "grade", "school", "city", "rating", "user"]
    search_fields = ["name", "school"]
    inlines = [SkillInline]

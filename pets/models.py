from django.db import models
from django.utils import timezone

from matching.models import Student


class Pet(models.Model):
    """Грушарик. Один на ученика, живёт в профиле."""

    student = models.OneToOneField(Student, on_delete=models.CASCADE, related_name="pet")
    name = models.CharField("Имя", max_length=30, default="Грушарик")
    shape = models.CharField(max_length=20, default="classic")
    color = models.CharField(max_length=20, default="green")
    material = models.CharField(max_length=20, default="plush")
    hat = models.CharField(max_length=20, blank=True, default="leaf")
    face = models.CharField(max_length=20, blank=True)
    neck = models.CharField(max_length=20, blank=True)
    emotion = models.CharField(max_length=20, default="calm")
    background = models.ImageField("Фон", upload_to="pets/", blank=True)  # своё фото или гифка
    owned = models.TextField(blank=True)  # купленное через запятую, бесплатное сюда не пишем
    seeds = models.PositiveIntegerField("Семечки", default=15)  # местная валюта
    last_help = models.DateTimeField(default=timezone.now)  # от этого зависит настроение
    revived = models.PositiveSmallIntegerField(default=0)

    def __str__(self):
        return f"{self.name} ({self.student.name})"

    def owned_list(self):
        return [k for k in self.owned.split(",") if k]

import os
from getpass import getpass

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError

from lessons.models import Points
from matching.models import Student
from pets import catalog
from pets.services import get_pet

INFINITE = 999_999_999  # «бесконечно»: столько семечек не потратить


class Command(BaseCommand):
    help = "Создаёт трёх админов admin1, admin2, admin3 с бесконечными семечками и очками"

    def add_arguments(self, parser):
        parser.add_argument("--password", help="пароль для всех трёх (или переменная ADMIN_PASSWORD)")

    def handle(self, *args, **options):
        # пароль в код не пишем: репозиторий публичный
        password = options["password"] or os.environ.get("ADMIN_PASSWORD") or getpass("Пароль для админов: ")
        if len(password) < 8:
            raise CommandError("Пароль хотя бы из 8 символов")

        for i in (1, 2, 3):
            user, _ = User.objects.get_or_create(username=f"admin{i}")
            user.is_staff = user.is_superuser = True
            user.set_password(password)
            user.save()

            student, _ = Student.objects.get_or_create(user=user, defaults={
                "name": f"Админ {i}", "grade": 11, "school": "Команда «Кабаны»",
            })
            pet = get_pet(student)
            pet.seeds = INFINITE
            # всё из магазина сразу куплено
            pet.owned = ",".join(k for group in catalog.GROUPS for k in group)
            pet.save()
            if not student.points.filter(reason="Админ").exists():
                Points.objects.create(student=student, amount=INFINITE, reason="Админ")

        self.stdout.write(self.style.SUCCESS("Готово: admin1, admin2, admin3 (заходить через /login/, админка /admin/)"))

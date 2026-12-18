import json
from datetime import timedelta
from pathlib import Path

from django.core.management.base import BaseCommand
from django.utils import timezone

from lessons.models import Points
from pets.models import Pet
from matching.models import Skill, Student

BASE = Path(__file__).resolve().parents[2] / "data" / "students_base.json"


class Command(BaseCommand):
    help = "Загружает 50 учеников из students_base.json (кейс) и даёт им стартовые очки для таблицы лидеров"

    def add_arguments(self, parser):
        parser.add_argument("--no-points", action="store_true", help="без демо-очков")

    def handle(self, *args, **options):
        rows = json.loads(BASE.read_text(encoding="utf-8"))
        for row in rows:
            student, created = Student.objects.update_or_create(id=row["id"], defaults={
                "name": row["name"], "grade": row["grade"], "school": row["school"],
                "format": row["format"], "available_days": row["available_days"], "rating": row["rating"],
                # в базе кейса города нет. для демо раскидываем часть по другим городам, чтобы фильтр «Город» что-то менял
                "city": row.get("city") or demo_city(row["id"]),
            })
            student.skills.all().delete()
            for kind, key in [(Skill.Kind.CAN_HELP, "can_help"), (Skill.Kind.NEED_HELP, "need_help")]:
                for item in row[key]:
                    Skill.objects.create(student=student, kind=kind, subject=item["subject"], topic=item["topic"])

            if not options["no_points"] and created:
                give_demo_points(student)
            # грушариков раздаём и в уже заполненной базе, но чужих не трогаем
            if not options["no_points"] and not Pet.objects.filter(student=student).exists():
                give_demo_pet(student)

        if options["verbosity"]:
            self.stdout.write(self.style.SUCCESS(f"Загрузили {len(rows)} учеников"))


def demo_city(i):
    return "Нерюнгри" if i % 5 == 0 else "Мирный" if i % 7 == 0 else "Якутск"


def give_demo_points(student):
    # чтобы таблица лидеров не была пустой на защите: очки раскиданы по последним 40 дням,
    # тогда фильтры «месяц» и «неделя» показывают разное. число зависит от id, без рандома
    now = timezone.now()
    for i in range(student.id % 7 + 1):
        p = Points.objects.create(student=student, amount=10 + (student.id * 7 + i * 13) % 40, reason="Стартовые очки (демо)")
        Points.objects.filter(pk=p.pk).update(created=now - timedelta(days=(student.id + i * 9) % 40))


def give_demo_pet(student):
    # грушарики у всех разные, а кто-то давно не помогал и уже загрустил или засох (видно на защите)
    i = student.id
    pet, _ = Pet.objects.update_or_create(student=student, defaults={
        "shape": ["classic", "slim", "belly", "round"][i % 4],
        "color": ["green", "lime", "yellow", "red", "mint", "purple", "night"][i % 7],
        "material": ["smooth", "ceramic", "plush", "gloss", "plush", "fluffy", "dots"][i * 3 % 7],
        "hat": ["leaf", "cap", "crown", "beanie", ""][i % 5],
        "face": ["", "glasses", "", "shades"][i % 4],
        "neck": ["bow", "", "band", "", "medal"][i % 5],
        "seeds": 10 + i * 3 % 50,
        "last_help": timezone.now() - timedelta(days=i * 5 % 11),
    })
    # надетое считаем купленным, чтобы в магазине не висела цена
    pet.owned = ",".join(k for k in [pet.shape, pet.color, pet.material, pet.hat, pet.face, pet.neck] if k)
    pet.save()

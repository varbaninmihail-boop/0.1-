from django.conf import settings
from django.db import models

SUBJECTS = [
    "Математика", "Физика", "Информатика", "Химия", "Биология", "География",
    "Русский язык", "Литература", "Английский язык", "История", "Обществознание", "Дизайн",
]

FORMATS = ["очно", "онлайн", "очно / онлайн"]


class Student(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    name = models.CharField("Имя", max_length=100)
    grade = models.PositiveSmallIntegerField("Класс", choices=[(9, "9"), (10, "10"), (11, "11")])
    school = models.CharField("Школа", max_length=100)
    city = models.CharField("Город", max_length=100, default="Якутск")
    country = models.CharField("Страна", max_length=100, default="Россия")
    format = models.CharField("Формат", max_length=20, choices=[(f, f) for f in FORMATS], default="очно / онлайн")
    available_days = models.CharField("Когда свободен", max_length=100, blank=True)
    rating = models.FloatField("Рейтинг", default=0)  # у новеньких 0, потом считается по отзывам
    avatar = models.ImageField("Аватар", upload_to="avatars/", blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    # берём из skills.all(), чтобы работал prefetch_related и не было кучи запросов
    @property
    def can_help(self):
        return [s for s in self.skills.all() if s.kind == Skill.Kind.CAN_HELP]

    @property
    def need_help(self):
        return [s for s in self.skills.all() if s.kind == Skill.Kind.NEED_HELP]


class Skill(models.Model):
    class Kind(models.TextChoices):
        CAN_HELP = "can", "Могу помочь"
        NEED_HELP = "need", "Нужна помощь"

    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="skills")
    kind = models.CharField(max_length=4, choices=Kind.choices)
    subject = models.CharField("Предмет", max_length=100)
    topic = models.CharField("Тема", max_length=200, blank=True)

    def __str__(self):
        return f"{self.get_kind_display()}: {self.subject}"

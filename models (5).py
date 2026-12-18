from django.db import models
from django.utils import timezone

from matching.models import Student


class Meeting(models.Model):
    """Заявка на занятие. После подтверждения это уже встреча."""

    class Status(models.TextChoices):
        WAIT = "wait", "Ждёт ответа"
        OK = "ok", "Подтверждена"
        NO = "no", "Отказ"
        DONE = "done", "Прошла"

    from_student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="sent_meetings")
    to_student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="got_meetings")
    exchange = models.BooleanField("Обмен", default=False)
    format = models.CharField("Формат", max_length=20)
    place = models.CharField("Место", max_length=100)
    when = models.CharField("Когда", max_length=100)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.WAIT)
    notes = models.TextField("Общие заметки", blank=True)  # заметки из комнаты
    # общий таймер комнаты: сколько всего, сколько осталось на паузе и когда кончится, если идёт
    timer_total = models.PositiveIntegerField(default=25 * 60)
    timer_left = models.PositiveIntegerField(default=25 * 60)
    timer_end = models.DateTimeField(null=True, blank=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]

    def __str__(self):
        return f"{self.from_student.name} → {self.to_student.name} ({self.get_status_display()})"

    def other(self, student):
        return self.to_student if self.from_student == student else self.from_student

    def has(self, student):
        return student in (self.from_student, self.to_student)

    def timer_now(self):
        """Сколько секунд осталось прямо сейчас и идёт ли таймер."""
        if not self.timer_end:
            return self.timer_left, False
        left = max(0, round((self.timer_end - timezone.now()).total_seconds()))
        return left, left > 0


class Lesson(models.Model):
    """Одно занятие внутри встречи. При обмене их два."""

    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="lessons")
    teacher = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    subject = models.CharField(max_length=100)


class RoomTask(models.Model):
    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="tasks")
    text = models.CharField(max_length=300)
    for_student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    done = models.BooleanField(default=False)


class Review(models.Model):
    TAGS = [
        "Понятно объясняет",
        "Терпеливый",
        "Много примеров",
        "Пунктуальный",
        "Хорошо готовится",
        "Дружелюбный",
        "Мотивирует",
    ]

    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="reviews")
    author = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="written_reviews")
    about = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="reviews")
    stars = models.PositiveSmallIntegerField()
    tags = models.CharField(max_length=300, blank=True)  # через запятую, так проще
    text = models.TextField(blank=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]
        # один отзыв на одну встречу от одного человека
        constraints = [models.UniqueConstraint(fields=["meeting", "author"], name="one_review_per_meeting")]

    def tag_list(self):
        return [t for t in self.tags.split(",") if t]


class Points(models.Model):
    """История начислений очков, сумму считаем на лету."""

    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="points")
    amount = models.IntegerField()
    reason = models.CharField(max_length=100)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created"]
        verbose_name_plural = "Points"


class Message(models.Model):
    """Сообщение в чате встречи."""

    meeting = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name="chat")
    author = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    text = models.TextField(max_length=1000)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created"]

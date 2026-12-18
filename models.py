from django.db import models

from matching.models import Student


class Friendship(models.Model):
    """Заявка в друзья. Пока accepted=False, это просто запрос."""

    from_student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="friend_requests_sent")
    to_student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="friend_requests_got")
    accepted = models.BooleanField(default=False)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["from_student", "to_student"], name="one_friend_request")]

    def __str__(self):
        return f"{self.from_student} → {self.to_student}{' (друзья)' if self.accepted else ''}"


class Message(models.Model):
    """Личное сообщение другу (не путать с чатом встречи в lessons)."""

    sender = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    receiver = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    text = models.TextField(max_length=1000)
    read = models.BooleanField(default=False)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]


class Call(models.Model):
    """Звонок. Через базу передаём только «рукопожатие» WebRTC (offer/answer),
    сам голос идёт напрямую между телефонами."""

    class Status(models.TextChoices):
        RING = "ring", "Звонит"
        TALK = "talk", "Разговор"
        END = "end", "Закончен"

    caller = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    callee = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    video = models.BooleanField(default=False)
    offer = models.TextField()
    answer = models.TextField(blank=True)
    status = models.CharField(max_length=4, choices=Status.choices, default=Status.RING)
    created = models.DateTimeField(auto_now_add=True)

    def has(self, student):
        return student.id in (self.caller_id, self.callee_id)


class Group(models.Model):
    """Группа друзей. Можно назначить общее занятие: предмет, когда и где."""

    name = models.CharField("Название", max_length=60)
    owner = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    members = models.ManyToManyField(Student, related_name="study_groups")
    subject = models.CharField("Предмет", max_length=100, blank=True)
    when = models.CharField("Когда", max_length=100, blank=True)
    place = models.CharField("Где", max_length=100, blank=True)
    # оформление группы: значок, цвет и фон полянки (варианты в friends/views.py)
    emoji = models.CharField(max_length=8, default="📚")
    color = models.CharField(max_length=10, default="lime")
    scene = models.CharField(max_length=10, default="meadow")
    created = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class GroupCallPeer(models.Model):
    """Кто сейчас в групповом звонке. Каждый отмечается опросом, кто пропал на 10 сек - вышел."""

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="call_peers")
    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    seen = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["group", "student"], name="one_peer_per_group")]


class GroupSignal(models.Model):
    """Записка от одного участника звонка другому (offer или answer). Прочитал - удалили."""

    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="+")
    sender = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    receiver = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    kind = models.CharField(max_length=6)  # offer / answer
    sdp = models.TextField()


class GroupMessage(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="chat")
    author = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="+")
    text = models.TextField(max_length=1000)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]

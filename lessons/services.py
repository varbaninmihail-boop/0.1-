# Логика без всяких view: подбор по формуле кейса, очки, теги отзывов
from collections import Counter

from django.db.models import Avg, Sum

from pets.services import care

from .models import Points, Review


def subjects(skills):
    return [s.subject for s in skills]


def common(a, b):
    return [x for x in a if x in b]


def formats(student):
    # "очно / онлайн" -> ["очно", "онлайн"]
    return [f.strip() for f in student.format.split("/")]


def common_formats(a, b):
    return common(formats(a), formats(b))


def score_pair(me, other, need=None, can=None):
    """Баллы по Приложению 1 кейса. None если пара не подходит.
    need/can - предметы из тегов в навигаторе, по умолчанию берём из профиля."""
    if me.id == other.id:
        return None
    if need is None:
        need = subjects(me.need_help)
    if can is None:
        can = subjects(me.can_help)

    useful = common(subjects(other.can_help), need)
    if not useful or not common_formats(me, other):
        return None

    mutual = common(can, subjects(other.need_help))

    score = 40
    if mutual:
        score += 30
    if abs(me.grade - other.grade) <= 1:
        score += 15
    if me.school == other.school:
        score += 10
    if other.rating >= 4.8:
        score += 5

    return {"student": other, "score": score, "useful": useful, "mutual": mutual}


def find_matches(me, students, need=None, can=None):
    pairs = [score_pair(me, s, need, can) for s in students]
    pairs = [p for p in pairs if p]
    # балл ↓, рейтинг ↓, id ↑
    pairs.sort(key=lambda p: (-p["score"], -p["student"].rating, p["student"].id))
    return pairs


# --- очки ---

LEVELS = ["Новичок", "Помощник", "Наставник", "Мастер", "Легенда"]


def add_points(student, amount, reason):
    Points.objects.create(student=student, amount=amount, reason=reason)


def get_points(student):
    return student.points.aggregate(total=Sum("amount"))["total"] or 0


def get_level(points):
    # каждые 100 очков новый уровень
    index = min(points // 100, len(LEVELS) - 1)
    return {"name": LEVELS[index], "number": index + 1, "progress": points % 100, "left": 100 - points % 100}


def finish_meeting(meeting):
    meeting.status = meeting.Status.DONE
    meeting.save()
    for lesson in meeting.lessons.all():
        add_points(lesson.teacher, 30, f"Объяснение: {lesson.subject}")
        add_points(lesson.student, 10, f"Занятие: {lesson.subject}")
        care(lesson.teacher, 10)  # семечки грушарику: помог - молодец
        care(lesson.student, 3)
    if meeting.exchange:
        add_points(meeting.from_student, 15, "Бонус за обмен знаниями")
        add_points(meeting.to_student, 15, "Бонус за обмен знаниями")


# --- отзывы ---

def top_tags(student, count=3):
    counter = Counter()
    for review in Review.objects.filter(about=student):
        counter.update(review.tag_list())
    return counter.most_common(count)


def average_stars(student):
    avg = Review.objects.filter(about=student).aggregate(a=Avg("stars"))["a"]
    return round(avg, 1) if avg else None

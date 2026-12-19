from datetime import timedelta

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.http import Http404, HttpResponse, JsonResponse, QueryDict
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_POST

from friends.models import Friendship
from matching.models import SUBJECTS, Student
from pets.services import care, get_pet, mood

from . import services
from .models import Lesson, Meeting, Message, Review, RoomTask

PLACES = ["В школе (кабинет или библиотека)", "Городская библиотека", "Коворкинг / ИТ-парк"]


def current_student(request):
    student = Student.objects.filter(user=request.user).prefetch_related("skills").first()
    if not student:
        raise Http404("К аккаунту не привязан профиль ученика")
    return student


def get_my_meeting(request, pk):
    me = current_student(request)
    meeting = get_object_or_404(Meeting, pk=pk)
    if not meeting.has(me):
        raise Http404
    return me, meeting


def done_count(student):
    return Meeting.objects.filter(Q(from_student=student) | Q(to_student=student), status="done").count()


# --- вкладка 1: таблица лидеров ---

@login_required
def leaders(request):
    me = current_student(request)
    where = request.GET.get("where", "country")
    period = request.GET.get("period", "year")

    if where == "city":
        students = Student.objects.filter(city=me.city)
    elif where == "school":
        students = Student.objects.filter(school=me.school)
    else:
        students = Student.objects.filter(country=me.country)

    in_period = Q()
    days = {"year": 365, "month": 30, "week": 7}.get(period)
    if days:
        in_period = Q(points__created__gte=timezone.now() - timedelta(days=days))

    # админы с бесконечными очками в общий рейтинг не попадают, иначе всегда первые
    students = students.exclude(user__is_staff=True)
    everyone = list(students.annotate(total=Coalesce(Sum("points__amount", filter=in_period), 0)).order_by("-total", "name"))
    for s in everyone[:3]:
        s.p = get_pet(s)  # на пьедестале стоят грушарики
    best = everyone[0].total if everyone and everyone[0].total else 1
    for s in everyone[:50]:
        s.bar = round(s.total * 100 / best)

    # своё место показываем внизу, даже если ты не в топе
    my_place = next((i for i, s in enumerate(everyone, 1) if s.id == me.id), None)
    my_total = everyone[my_place - 1].total if my_place else 0
    # сколько не хватает, чтобы обогнать того, кто выше
    gap = everyone[my_place - 2].total - my_total + 1 if my_place and my_place > 1 else 0

    return render(request, "lessons/leaders.html", {
        "me": me, "podium": everyone[:3], "top": everyone[3:50], "my_place": my_place, "my_total": my_total, "gap": gap,
        "where": where, "period": period, "tab": "leaders",
        "wheres": [("country", "Страна"), ("city", "Город"), ("school", "Школа")],
        "periods": [("year", "Год"), ("month", "Месяц"), ("week", "Неделя")],
    })


# --- вкладка 2: найти пару ---

@login_required
def matches(request):
    me = current_student(request)
    query = request.GET
    if query and "edit" not in query:
        request.session["match_filters"] = query.urlencode()  # запоминаем, чтобы в следующий раз не выбирать заново
    elif not query:
        query = QueryDict(request.session.get("match_filters", ""))
    # теги из формы; если ничего не выбрано - берём из профиля
    need = query.getlist("need") or services.subjects(me.need_help)
    can = query.getlist("can") or services.subjects(me.can_help)
    fmt = query.getlist("fmt")  # очно / онлайн, ничего не выбрано = любой
    topic = query.get("topic", "").strip()

    people = Student.objects.select_related("pet").prefetch_related("skills")
    pairs = services.find_matches(me, people, need, can)
    if len(fmt) == 1:
        pairs = [p for p in pairs if fmt[0] in services.common_formats(me, p["student"])]
    if topic:
        # кто знает нужную тему, тех поднимаем наверх (sort устойчивый, остальной порядок не ломается)
        word = topic.lower()
        pairs.sort(key=lambda p: not any(word in sk.topic.lower() for sk in p["student"].can_help))

    active = Meeting.objects.filter(Q(from_student=me) | Q(to_student=me), status__in=["wait", "ok"])
    busy = {m.other(me).id: m.id for m in active}

    for p in pairs:
        s = p["student"]
        p["topics"] = [sk for sk in s.can_help if sk.subject in p["useful"] and sk.topic]  # без темы пустой серый блок не рисуем
        p["tags"] = services.top_tags(s)
        p["busy"] = busy.get(s.id)
        p["pet"] = s.pet if hasattr(s, "pet") else get_pet(s)

    return render(request, "lessons/matches.html", {
        "me": me, "pairs": pairs, "subjects": SUBJECTS, "need": need, "can": can, "fmt": fmt, "topic": topic,
        # сначала только фильтры, лента появляется после «Начать поиск». edit=1 - вернуться к фильтрам
        # с другой вкладки по меню приходим без параметров: тогда сразу лента по прошлым фильтрам
        "searched": bool(query) and "edit" not in request.GET,
        "query": query.urlencode(), "tab": "match",
    })


@login_required
def request_create(request, student_id):
    me = current_student(request)
    other = get_object_or_404(Student.objects.prefetch_related("skills"), pk=student_id)
    # предметы берём из поиска (что отметил в «Ищу помощь» и «Могу помочь»), иначе из профиля
    pair = services.score_pair(me, other, request.GET.getlist("need") or None, request.GET.getlist("can") or None)
    if not pair:
        messages.error(request, "С этим человеком пара не складывается: проверь предметы в профиле")
        return redirect("lessons:matches")

    topics = [sk for sk in other.can_help if sk.subject in pair["useful"]]
    formats = services.common_formats(me, other)

    if request.method == "POST":
        # двойной тап по «Отправить» не должен создавать вторую такую же заявку
        already = Meeting.objects.filter(
            Q(from_student=me, to_student=other) | Q(from_student=other, to_student=me), status__in=["wait", "ok"]
        ).first()
        if already:
            return redirect("lessons:chat", pk=already.pk)

        subject = request.POST.get("subject")
        fmt = request.POST.get("format")
        place = request.POST.get("place")
        when = request.POST.get("when", "").strip()

        # проверяем, что прислали то, что мы сами предлагали
        if subject not in pair["useful"] or fmt not in formats or not when:
            messages.error(request, "Заполни все поля")
        else:
            # обмен только тем, что ты можешь и что ему нужно
            back_subject = request.POST.get("back_subject")
            exchange = request.POST.get("exchange") == "on" and back_subject in pair["mutual"]
            if fmt == "очно":
                place = place if place in PLACES else PLACES[0]
            else:
                place = "Онлайн-комната"

            meeting = Meeting.objects.create(
                from_student=me, to_student=other, exchange=exchange, format=fmt, place=place, when=when[:100]
            )
            Lesson.objects.create(meeting=meeting, teacher=other, student=me, subject=subject)
            if exchange:
                Lesson.objects.create(meeting=meeting, teacher=me, student=other, subject=back_subject)

            services.add_points(me, 5, "Заявка на занятие")
            messages.success(request, "Заявка отправлена!")
            return redirect("lessons:chat", pk=meeting.pk)

    return render(request, "lessons/request.html", {
        "other": other, "pair": pair, "topics": topics, "formats": formats, "places": PLACES, "tab": "match",
    })


# --- вкладка 3: чаты (у каждой заявки свой чат) ---

@login_required
def chats(request):
    me = current_student(request)
    mine = Meeting.objects.filter(Q(from_student=me) | Q(to_student=me)).exclude(status="no").select_related(
        "from_student", "to_student"
    ).prefetch_related("lessons", "chat")

    for m in mine:
        m.partner = m.other(me)
        last = list(m.chat.all())[-1:]
        m.last = last[0].text if last else None
        m.new_request = m.status == "wait" and m.to_student == me

    return render(request, "lessons/chats.html", {
        "me": me,
        "planned": [m for m in mine if m.status != "done"],
        "past": [m for m in mine if m.status == "done"],
        "tab": "chats",
    })


@login_required
def chat(request, pk):
    me, meeting = get_my_meeting(request, pk)

    if request.method == "POST":
        text = request.POST.get("text", "").strip()
        if text:
            Message.objects.create(meeting=meeting, author=me, text=text[:1000])
        return redirect("lessons:chat", pk=pk)

    context = {"me": me, "m": meeting, "partner": meeting.other(me), "chat": meeting.chat.select_related("author")}
    # кусок с сообщениями, его страница подтягивает раз в несколько секунд
    if request.GET.get("part"):
        return render(request, "lessons/_messages.html", context)

    context.update({
        "tab": "chats",
        "reviewed": Review.objects.filter(meeting=meeting, author=me).exists(),
    })
    return render(request, "lessons/chat.html", context)


@login_required
@require_POST
def meeting_action(request, pk, action):
    me, meeting = get_my_meeting(request, pk)

    if action == "accept" and meeting.status == "wait" and meeting.to_student == me:
        meeting.status = "ok"
        meeting.save()
        services.add_points(meeting.from_student, 10, "Встреча подтверждена")
        services.add_points(meeting.to_student, 10, "Встреча подтверждена")
    elif action == "decline" and meeting.status == "wait" and meeting.to_student == me:
        meeting.status = "no"
        meeting.save()
        return redirect("lessons:chats")
    elif action == "done" and meeting.status == "ok":
        services.finish_meeting(meeting)
        return redirect("lessons:review", pk=meeting.pk)

    return redirect("lessons:chat", pk=meeting.pk)


@login_required
def room(request, pk):
    me, meeting = get_my_meeting(request, pk)
    if meeting.status not in ("ok", "done"):
        messages.error(request, "Комната откроется после подтверждения")
        return redirect("lessons:chat", pk=pk)

    if request.GET.get("timer"):
        left, running = meeting.timer_now()
        return JsonResponse({"left": left, "running": running, "total": meeting.timer_total})

    if request.method == "POST":
        what = request.POST.get("what")
        if what == "timer":
            # таймер общий: кто нажал, у того и меняется у обоих
            left, running = meeting.timer_now()
            action = request.POST.get("action")
            if action == "start" and not running and left > 0:
                meeting.timer_end = timezone.now() + timedelta(seconds=left)
            elif action == "pause" and running:
                meeting.timer_left, meeting.timer_end = left, None
            elif action == "reset":
                meeting.timer_left, meeting.timer_end = meeting.timer_total, None
            elif action == "set" and request.POST.get("min") in ("15", "25", "45"):
                meeting.timer_total = meeting.timer_left = int(request.POST["min"]) * 60
                meeting.timer_end = None
            meeting.save()
            left, running = meeting.timer_now()
            return JsonResponse({"left": left, "running": running, "total": meeting.timer_total})
        if what == "notes":
            meeting.notes = request.POST.get("notes", "")
            meeting.save()
            # заметки сохраняются фоном через fetch, ответ не нужен
            return HttpResponse("ok")
        if what == "task" and request.POST.get("text", "").strip():
            for_id = request.POST.get("for_student", "")
            for_student = meeting.to_student if for_id == str(meeting.to_student_id) else meeting.from_student
            RoomTask.objects.create(meeting=meeting, text=request.POST["text"].strip()[:300], for_student=for_student)
        if what == "toggle":
            task_id = request.POST.get("task", "")
            task = get_object_or_404(RoomTask, pk=task_id if task_id.isdigit() else 0, meeting=meeting)
            task.done = not task.done
            task.save()
        return redirect("lessons:room", pk=meeting.pk)

    return render(request, "lessons/room.html", {
        "me": me,
        "meeting": meeting,
        "people": [meeting.from_student, meeting.to_student],
        "tasks": meeting.tasks.select_related("for_student"),
        "tab": "chats",
    })


@login_required
def review(request, pk):
    me, meeting = get_my_meeting(request, pk)
    other = meeting.other(me)

    if meeting.status != "done":
        messages.error(request, "Отзыв можно оставить только после занятия")
        return redirect("lessons:chat", pk=pk)
    if Review.objects.filter(meeting=meeting, author=me).exists():
        messages.info(request, "Ты уже оставил(а) отзыв, спасибо!")
        return redirect("lessons:chat", pk=pk)

    if request.method == "POST":
        stars = request.POST.get("stars", "")
        stars = int(stars) if stars.isdigit() else 0
        tags = [t for t in request.POST.getlist("tags") if t in Review.TAGS]
        if 1 <= stars <= 5:
            Review.objects.create(
                meeting=meeting, author=me, about=other, stars=stars,
                tags=",".join(tags), text=request.POST.get("text", "").strip(),
            )
            # рейтинг теперь считается по настоящим отзывам
            other.rating = services.average_stars(other)
            other.save()
            services.add_points(me, 5, "Отзыв после занятия")
            care(me, 2)
            messages.success(request, "Спасибо за отзыв!")
            return redirect("lessons:chat", pk=pk)
        messages.error(request, "Поставь оценку от 1 до 5")

    return render(request, "lessons/review.html", {
        "other": other, "tags": Review.TAGS, "stars": range(1, 6), "tab": "chats",
    })


# --- вкладка 4: профиль ---

@login_required
def profile(request):
    me = current_student(request)
    points = services.get_points(me)
    pet = get_pet(me)
    return render(request, "lessons/profile.html", {
        "me": me,
        "points": points,
        "level": services.get_level(points),
        "log": me.points.all()[:10],
        "reviews": Review.objects.filter(about=me).select_related("author"),
        "tags": services.top_tags(me, 5),
        "stars": services.average_stars(me),
        "pet": pet,
        "mood": mood(pet),
        "activity": done_count(me),
        "tab": "profile",
    })


@login_required
def person(request, pk):
    # чужой профиль: грушарик, предметы и отзывы
    me = current_student(request)
    other = get_object_or_404(Student.objects.prefetch_related("skills"), pk=pk)
    if other == me:
        return redirect("lessons:profile")
    pet = get_pet(other)
    f = Friendship.objects.filter(Q(from_student=me, to_student=other) | Q(from_student=other, to_student=me)).first()
    friend = "" if not f else "friend" if f.accepted else "sent" if f.from_student == me else "got"
    return render(request, "lessons/person.html", {
        "other": other,
        "friend": friend,
        "pet": pet,
        "mood": mood(pet),
        "points": services.get_points(other),
        "activity": done_count(other),
        "reviews": Review.objects.filter(about=other).select_related("author"),
        "tags": services.top_tags(other, 5),
        "stars": services.average_stars(other),
        "tab": "leaders",
    })


# --- API: тот же подбор, только в JSON ---

@login_required
def api_matches(request):
    # /api/matches/?need=Математика - кому подходишь ты, по формуле кейса. Удобно показать жюри и проверить без интерфейса
    me = current_student(request)
    people = Student.objects.prefetch_related("skills")
    pairs = services.find_matches(me, people, request.GET.getlist("need") or None, request.GET.getlist("can") or None)
    return JsonResponse({
        "me": {"id": me.id, "name": me.name},
        "matches": [{
            "id": p["student"].id, "name": p["student"].name, "grade": p["student"].grade, "school": p["student"].school,
            "rating": p["student"].rating, "score": p["score"], "helps_with": p["useful"], "exchange": p["mutual"],
        } for p in pairs],
    }, json_dumps_params={"ensure_ascii": False})


# --- PWA ---

STATIC = settings.BASE_DIR / "static"


def service_worker(request):
    return HttpResponse((STATIC / "sw.js").read_text(encoding="utf-8"), content_type="application/javascript")


def manifest(request):
    return HttpResponse((STATIC / "manifest.webmanifest").read_text(encoding="utf-8"), content_type="application/manifest+json")

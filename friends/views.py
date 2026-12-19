from datetime import timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db.models import Q
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils.http import url_has_allowed_host_and_scheme
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from lessons.models import Meeting
from lessons.models import Message as LessonMessage
from lessons.views import current_student
from matching.models import SUBJECTS, Student
from pets.services import get_pet

from .models import Call, Friendship, Group, GroupCallPeer, GroupMessage, GroupSignal, Message

RING_SECONDS = 40  # столько звонит входящий, потом считаем пропущенным
PEER_SECONDS = 10  # кто в групповом звонке не отмечался столько секунд - вышел
MAX_IN_CALL = 4  # каждый шлёт звук каждому напрямую, больше 4 телефон и интернет не вытянут

# оформление групп
EMOJIS = ["📚", "🧮", "🧪", "🌍", "💻", "🎨", "⚽", "🎮", "🍐", "🔥", "🎵", "📝"]
COLORS = {"lime": "#74D13B", "mint": "#4FE0B0", "sky": "#6CB8FF", "pink": "#FF8FB1", "sun": "#FFD23F", "grape": "#B48CFF"}
SCENES = {"meadow": "Полянка", "beach": "Пляж", "space": "Космос", "night": "Ночь", "class": "Класс"}


def friend_ids(me):
    pairs = Friendship.objects.filter(Q(from_student=me) | Q(to_student=me), accepted=True)
    return {f.to_student_id if f.from_student_id == me.id else f.from_student_id for f in pairs}


def get_friend(me, pk):
    if pk not in friend_ids(me):
        raise Http404("Это не твой друг")
    return get_object_or_404(Student, pk=pk)


def search(me, q):
    # shortcut: ищем в питоне, потому что LIKE в SQLite не понимает регистр русских букв.
    # На паре тысяч учеников норм, дальше переезжать на Postgres и искать запросом
    q = q.lower()
    found = []
    for s in Student.objects.exclude(pk=me.pk).select_related("user"):
        nick = s.user.username if s.user else ""
        if q in f"{s.name} {nick} {s.school}".lower():
            found.append(s)
    return found[:30]


@login_required
def friends(request):
    """Как в мессенджере: сверху поиск и заявки, ниже все диалоги и группы, свежие наверху."""
    me = current_student(request)
    ids = friend_ids(me)
    q = request.GET.get("q", "").strip()

    dialogs = []
    for p in Student.objects.filter(pk__in=ids):
        last = Message.objects.filter(Q(sender=me, receiver=p) | Q(sender=p, receiver=me)).last()
        dialogs.append({
            "student": p, "url": reverse("friends:dm", args=[p.id]), "last": last,
            "unread": Message.objects.filter(sender=p, receiver=me, read=False).count(),
        })
    for g in me.study_groups.all():
        last = g.chat.select_related("author").last()
        g.hex = COLORS.get(g.color, COLORS["lime"])
        dialogs.append({"group": g, "url": reverse("friends:group", args=[g.id]), "last": last, "unread": 0})
    # без сообщений - вниз
    dialogs.sort(key=lambda d: d["last"].created if d["last"] else timezone.now() - timedelta(days=9999), reverse=True)

    found = search(me, q) if q else []
    sent = set(Friendship.objects.filter(from_student=me, accepted=False).values_list("to_student_id", flat=True))
    for s in found:
        s.state = "friend" if s.id in ids else "sent" if s.id in sent else ""

    return render(request, "friends/friends.html", {
        "me": me, "dialogs": dialogs, "q": q, "found": found, "has_friends": bool(ids), "colors": COLORS,
        "incoming": Friendship.objects.filter(to_student=me, accepted=False).select_related("from_student"),
        "tab": "friends",
    })


@login_required
@require_POST
def friend_action(request, pk, action):
    me = current_student(request)
    other = get_object_or_404(Student, pk=pk)
    if other == me:
        raise Http404

    if action == "add":
        back = Friendship.objects.filter(from_student=other, to_student=me).first()
        if back:
            # он уже звал нас - значит сразу друзья
            back.accepted = True
            back.save()
            messages.success(request, f"Теперь вы с {other.name} друзья")
        else:
            Friendship.objects.get_or_create(from_student=me, to_student=other)
            messages.success(request, "Заявка отправлена")
    elif action == "accept":
        Friendship.objects.filter(from_student=other, to_student=me).update(accepted=True)
    elif action in ("decline", "remove"):
        Friendship.objects.filter(Q(from_student=me, to_student=other) | Q(from_student=other, to_student=me)).delete()

    # next приходит из формы, пускаем только на свой же сайт
    back = request.POST.get("next", "")
    if url_has_allowed_host_and_scheme(back, allowed_hosts={request.get_host()}):
        return redirect(back)
    return redirect("friends:list")


def message_json(m, me, author=None):
    author = author or m.sender
    return {
        "id": m.id, "text": m.text, "mine": author.id == me.id, "author": author.name,
        "time": timezone.localtime(m.created).strftime("%H:%M"),
    }


@never_cache
@login_required
def dm(request, pk):
    me = current_student(request)
    friend = get_friend(me, pk)
    between = Message.objects.filter(Q(sender=me, receiver=friend) | Q(sender=friend, receiver=me))

    if request.method == "POST":
        text = request.POST.get("text", "").strip()[:1000]
        if not text:
            return JsonResponse({"error": "пусто"}, status=400)
        m = Message.objects.create(sender=me, receiver=friend, text=text)
        return JsonResponse(message_json(m, me))

    # открыл чат - всё прочитано
    between.filter(sender=friend, read=False).update(read=True)

    # страница раз в пару секунд спрашивает «что нового после id такого-то»
    if "after" in request.GET:
        after = request.GET["after"]
        after = int(after) if after.isdigit() else 0  # мусор в адресе не должен ронять чат
        return JsonResponse({"messages": [message_json(m, me) for m in between.filter(id__gt=after)]})

    chat = list(between)[-100:]
    for m in chat:
        m.mine = m.sender_id == me.id
    return render(request, "friends/dm.html", {"me": me, "friend": friend, "chat": chat, "tab": "friends"})


@never_cache
@login_required
def ping(request):
    """Опрашивается со всех страниц: непрочитанное, заявки и входящий звонок."""
    me = current_student(request)
    data = {
        "unread": Message.objects.filter(receiver=me, read=False).count(),
        "requests": Friendship.objects.filter(to_student=me, accepted=False).count(),
        "meetings": Meeting.objects.filter(to_student=me, status="wait").count(),
        "call": None,
    }
    # «отпечаток» всего, что видно в списках чатов: поменялся - страница со списком перезагрузится
    last_dm = Message.objects.filter(Q(sender=me) | Q(receiver=me)).order_by("-id").values_list("id", flat=True).first()
    last_group = GroupMessage.objects.filter(group__members=me).order_by("-id").values_list("id", flat=True).first()
    my_meetings = Meeting.objects.filter(Q(from_student=me) | Q(to_student=me))
    data["stamp"] = "-".join(str(x) for x in [
        last_dm, last_group, data["requests"], len(friend_ids(me)), me.study_groups.count(),
        my_meetings.count(), my_meetings.filter(status="ok").count(), LessonMessage.objects.filter(meeting__in=my_meetings).count(),
    ])
    fresh = timezone.now() - timedelta(seconds=RING_SECONDS)
    call = Call.objects.filter(callee=me, status="ring", created__gte=fresh).select_related("caller").last()
    if call:
        data["call"] = {"id": call.id, "name": call.caller.name, "video": call.video}
    # в какой-то из моих групп идёт звонок, а меня там нет - позовём
    alive = GroupCallPeer.objects.filter(group__members=me, seen__gte=timezone.now() - timedelta(seconds=PEER_SECONDS))
    talking = alive.exclude(group__call_peers__student=me).select_related("group").first()
    if talking:
        data["group_call"] = {"id": talking.group_id, "name": talking.group.name}
    return JsonResponse(data)


# --- группы ---

@login_required
def group_new(request):
    me = current_student(request)
    friends_list = Student.objects.filter(pk__in=friend_ids(me))
    if not friends_list:
        messages.error(request, "Группу можно создать, когда есть хотя бы один друг")
        return redirect("friends:list")
    if request.method == "POST":
        name = request.POST.get("name", "").strip()[:60]
        if not name:
            messages.error(request, "Придумай название группы")
        else:
            subject = request.POST.get("subject", "")
            group = Group.objects.create(
                name=name, owner=me, subject=subject if subject in SUBJECTS else "",
                when=request.POST.get("when", "").strip()[:100], place=request.POST.get("place", "").strip()[:100],
            )
            # звать можно только своих друзей
            group.members.add(me, *friends_list.filter(pk__in=[i for i in request.POST.getlist("friends") if i.isdigit()]))
            return redirect("friends:group", pk=group.pk)
    return render(request, "friends/group_new.html", {"friends": friends_list, "subjects": SUBJECTS, "tab": "friends"})


def my_group(request, pk):
    me = current_student(request)
    group = get_object_or_404(Group, pk=pk)
    if not group.members.filter(pk=me.pk).exists():
        raise Http404("Ты не в этой группе")
    return me, group


@never_cache
@login_required
def group(request, pk):
    me, group = my_group(request, pk)

    if request.method == "POST":
        text = request.POST.get("text", "").strip()[:1000]
        if not text:
            return JsonResponse({"error": "пусто"}, status=400)
        m = GroupMessage.objects.create(group=group, author=me, text=text)
        return JsonResponse(message_json(m, me, me))

    chat = group.chat.select_related("author")
    if "after" in request.GET:
        after = request.GET["after"]
        after = int(after) if after.isdigit() else 0  # мусор в адресе не должен ронять чат
        return JsonResponse({"messages": [message_json(m, me, m.author) for m in chat.filter(id__gt=after)]})

    messages_list = list(chat)[-100:]
    for m in messages_list:
        m.mine = m.author_id == me.id
    members = list(group.members.all())
    for m in members:
        m.p = get_pet(m)
    in_group = {m.id for m in members}
    return render(request, "friends/group.html", {
        "me": me, "group": group, "members": members, "chat": messages_list,
        "can_invite": Student.objects.filter(pk__in=friend_ids(me) - in_group),
        "emojis": EMOJIS, "colors": COLORS, "scenes": SCENES, "color": COLORS.get(group.color, COLORS["lime"]),
        "in_call": GroupCallPeer.objects.filter(group=group, seen__gte=timezone.now() - timedelta(seconds=PEER_SECONDS)).count(),
        "tab": "friends",
    })


@login_required
@require_POST
def group_action(request, pk, action):
    me, group = my_group(request, pk)
    if action == "invite":
        # позвать в группу может любой участник, но только своих друзей
        group.members.add(*Student.objects.filter(pk__in=friend_ids(me) & {int(i) for i in request.POST.getlist("friends") if i.isdigit()}))
    elif action == "edit":
        # название и оформление может менять любой участник
        name = request.POST.get("name", "").strip()[:60]
        if name:
            group.name = name
        if request.POST.get("emoji") in EMOJIS:
            group.emoji = request.POST["emoji"]
        if request.POST.get("color") in COLORS:
            group.color = request.POST["color"]
        if request.POST.get("scene") in SCENES:
            group.scene = request.POST["scene"]
        group.save()
    elif action == "leave":
        group.members.remove(me)
        if not group.members.exists():
            group.delete()
        return redirect("friends:list")
    return redirect("friends:group", pk=pk)


# --- звонок в группе ---
# Без медиасервера: каждый соединяется с каждым напрямую (WebRTC mesh),
# а сервер только передаёт записки offer/answer и помнит, кто сейчас в звонке

def fresh_peers(group):
    old = timezone.now() - timedelta(seconds=PEER_SECONDS)
    gone = GroupCallPeer.objects.filter(group=group, seen__lt=old)
    GroupSignal.objects.filter(group=group, receiver__in=gone.values("student")).delete()
    gone.delete()
    return GroupCallPeer.objects.filter(group=group).select_related("student")


@login_required
def group_call(request, pk):
    me, group = my_group(request, pk)
    return render(request, "friends/group_call.html", {"group": group, "me": me, "video": request.GET.get("video") == "1"})


@never_cache
@login_required
@require_POST
def group_call_poll(request, pk):
    """Отмечаемся «я тут», получаем список участников и записки для нас."""
    me, group = my_group(request, pk)
    peers = fresh_peers(group)
    if not peers.filter(student=me).exists() and peers.count() >= MAX_IN_CALL:
        return JsonResponse({"error": f"В звонке уже {MAX_IN_CALL} человека, больше не потянет"}, status=409)
    GroupCallPeer.objects.update_or_create(group=group, student=me)

    mine = GroupSignal.objects.filter(group=group, receiver=me)
    signals = [{"from": x.sender_id, "kind": x.kind, "sdp": x.sdp} for x in mine]
    mine.delete()
    return JsonResponse({
        "me": me.id,
        "peers": [{"id": p.student_id, "name": p.student.name} for p in peers if p.student_id != me.id],
        "signals": signals,
    })


@login_required
@require_POST
def group_call_signal(request, pk):
    me, group = my_group(request, pk)
    to = fresh_peers(group).filter(student_id=request.POST.get("to")).first()
    if to and request.POST.get("kind") in ("offer", "answer"):
        GroupSignal.objects.create(group=group, sender=me, receiver=to.student, kind=request.POST["kind"], sdp=request.POST["sdp"])
    return JsonResponse({"ok": bool(to)})


@login_required
@require_POST
def group_call_leave(request, pk):
    me, group = my_group(request, pk)
    GroupCallPeer.objects.filter(group=group, student=me).delete()
    GroupSignal.objects.filter(Q(sender=me) | Q(receiver=me), group=group).delete()
    return JsonResponse({"ok": True})


# --- звонки ---

@login_required
def call_page(request, pk):
    """Звоним другу (pk - id друга)."""
    me = current_student(request)
    friend = get_friend(me, pk)
    return render(request, "friends/call.html", {"friend": friend, "call": None, "video": request.GET.get("video") == "1"})


@login_required
def call_incoming(request, call_id):
    me = current_student(request)
    call = get_object_or_404(Call, pk=call_id, callee=me)
    if call.status != "ring":
        messages.info(request, "Звонок уже закончился")
        return redirect("friends:dm", pk=call.caller_id)
    return render(request, "friends/call.html", {"friend": call.caller, "call": call, "video": call.video})


@login_required
@require_POST
def call_start(request, pk):
    me = current_student(request)
    friend = get_friend(me, pk)
    # если висят старые звонки этой пары - закрываем, чтобы не путались
    Call.objects.filter(Q(caller=me, callee=friend) | Q(caller=friend, callee=me)).exclude(status="end").update(status="end")
    call = Call.objects.create(caller=me, callee=friend, offer=request.POST["offer"], video=request.POST.get("video") == "1")
    return JsonResponse({"id": call.id})


def my_call(request, call_id):
    me = current_student(request)
    call = get_object_or_404(Call, pk=call_id)
    if not call.has(me):
        raise Http404
    return call


@never_cache
@login_required
def call_state(request, call_id):
    call = my_call(request, call_id)
    # никто не взял трубку - сами закрываем
    if call.status == "ring" and call.created < timezone.now() - timedelta(seconds=RING_SECONDS):
        call.status = "end"
        call.save()
    return JsonResponse({"status": call.status, "offer": call.offer, "answer": call.answer})


@login_required
@require_POST
def call_answer(request, call_id):
    call = my_call(request, call_id)
    if call.status == "ring" and call.callee == current_student(request):
        call.answer = request.POST["answer"]
        call.status = "talk"
        call.save()
    return JsonResponse({"status": call.status})


@login_required
@require_POST
def call_end(request, call_id):
    call = my_call(request, call_id)
    call.status = "end"
    call.save()
    return JsonResponse({"status": "end"})

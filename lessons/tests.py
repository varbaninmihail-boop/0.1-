from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase

from matching.models import Student

from .models import Meeting, Message, Review
from .services import find_matches, get_points, score_pair


def load_students():
    # грузим базу из кейса прямо в тестовую БД, без демо-очков
    call_command("load_students", "--no-points", verbosity=0)


class MatchTest(TestCase):
    def setUp(self):
        load_students()

    def test_example_from_case(self):
        a, b = Student.objects.get(id=6), Student.objects.get(id=37)
        self.assertEqual(score_pair(a, b)["score"], 100)
        self.assertEqual(score_pair(b, a)["score"], 100)

    def test_not_myself(self):
        a = Student.objects.get(id=1)
        self.assertIsNone(score_pair(a, a))

    def test_sorting(self):
        everyone = list(Student.objects.prefetch_related("skills"))
        for me in everyone:
            pairs = find_matches(me, everyone)
            keys = [(-p["score"], -p["student"].rating, p["student"].id) for p in pairs]
            self.assertEqual(keys, sorted(keys))


class FlowTest(TestCase):
    """Весь путь: заявка с обменом → подтверждение → занятие → отзыв."""

    def setUp(self):
        load_students()
        self.kyunney = Student.objects.get(id=6)
        self.algys = Student.objects.get(id=37)
        self.kyunney.user = User.objects.create_user("k", password="pass12345")
        self.kyunney.save()
        self.algys.user = User.objects.create_user("a", password="pass12345")
        self.algys.save()

    def test_full_flow(self):
        self.client.login(username="k", password="pass12345")
        # сначала только фильтры, лента после «Начать поиск»
        self.assertNotContains(self.client.get("/match/"), "Алгыс")
        self.assertContains(self.client.get("/match/?need=Математика"), "Алгыс")
        # ушёл на другую вкладку и вернулся по меню - снова лента, а не фильтры
        self.assertContains(self.client.get("/match/"), "Алгыс")
        self.assertNotContains(self.client.get("/match/?need=Математика&edit=1"), "swipe-card")

        # обмен предметом, который ему не нужен, не пройдёт: будет просто одно занятие
        self.client.post("/request/37/", {"subject": "Математика", "format": "онлайн", "when": "Ср 16:00", "exchange": "on", "back_subject": "Физика"})
        self.assertEqual(Meeting.objects.get().lessons.count(), 1)
        Meeting.objects.all().delete()

        self.client.post("/request/37/", {"subject": "Математика", "format": "онлайн", "when": "Ср 16:00", "exchange": "on", "back_subject": "Биология"})
        meeting = Meeting.objects.get()
        self.assertEqual(meeting.lessons.count(), 2)

        # чужую заявку принять нельзя
        self.client.post(f"/meetings/{meeting.id}/accept/")
        meeting.refresh_from_db()
        self.assertEqual(meeting.status, "wait")

        self.client.login(username="a", password="pass12345")
        self.client.post(f"/meetings/{meeting.id}/accept/")
        self.client.post(f"/room/{meeting.id}/", {"what": "notes", "notes": "P(A) = m/n"})
        self.client.post(f"/room/{meeting.id}/", {"what": "task", "text": "5 задач", "for_student": 6})
        self.assertContains(self.client.get(f"/room/{meeting.id}/"), "5 задач")

        self.client.post(f"/meetings/{meeting.id}/done/")
        self.client.post(f"/review/{meeting.id}/", {"stars": 5, "tags": ["Терпеливый", "левый тег"], "text": "спасибо"})
        review = Review.objects.get()
        self.assertEqual(review.tag_list(), ["Терпеливый"])

        # 10 (подтверждение) + 30 (объяснил биологию) + 10 (позанимался математикой) + 15 (обмен) + 5 (отзыв)
        self.assertEqual(get_points(self.algys), 70)

        self.client.login(username="k", password="pass12345")
        self.assertContains(self.client.get("/profile/"), "Терпеливый")

        # рейтинг пересчитался по отзыву
        self.kyunney.refresh_from_db()
        self.assertEqual(self.kyunney.rating, 5)

        # семечки Алгыса: 15 стартовых + 10 объяснил + 3 поучился + 2 за отзыв
        self.assertEqual(self.algys.pet.seeds, 30)
        # и его грушарика видно на чужом профиле
        self.assertContains(self.client.get("/people/37/"), "Счастлив")

    def test_chat_and_leaders(self):
        self.client.login(username="k", password="pass12345")
        self.client.post("/request/37/", {"subject": "Математика", "format": "онлайн", "when": "Ср 16:00"})
        meeting = Meeting.objects.get()
        self.client.post(f"/chats/{meeting.id}/", {"text": "привет! <b>"})
        self.assertEqual(Message.objects.get().text, "привет! <b>")
        part = self.client.get(f"/chats/{meeting.id}/?part=1")
        self.assertContains(part, "привет! &lt;b&gt;")  # html экранируется

        # чужой чат не открыть
        self.client.login(username="a", password="pass12345")
        other = Student.objects.get(id=1)
        other.user = User.objects.create_user("x", password="pass12345")
        other.save()
        self.client.login(username="x", password="pass12345")
        self.assertEqual(self.client.get(f"/chats/{meeting.id}/").status_code, 404)

        # в таблице лидеров за неделю есть Кюннэй с 5 очками за заявку
        self.client.login(username="k", password="pass12345")
        page = self.client.get("/?where=school&period=week")
        self.assertContains(page, self.kyunney.name)
        self.assertContains(page, "mine-bar")  # своё место внизу

        # заявка ещё не прошла, значит она в «Назначенных», а «Прошедшие» пустые
        page = self.client.get("/chats/")
        self.assertEqual(len(page.context["planned"]), 1)
        self.assertEqual(page.context["past"], [])

    def test_format_filter(self):
        self.client.login(username="k", password="pass12345")
        for fmt in ["очно", "онлайн"]:
            pairs = self.client.get("/match/", {"fmt": fmt}).context["pairs"]
            for p in pairs:
                self.assertIn(fmt, p["student"].format)


class AccountTest(TestCase):
    def setUp(self):
        load_students()

    def test_register(self):
        self.client.post("/register/", {
            "username": "new", "password1": "groosha123", "password2": "groosha123",
            "name": "Новенький Н.", "grade": 10, "school": "СОШ №2", "city": "Якутск",
            "format": "онлайн", "need": ["Химия"], "can": ["Физика"],
        })
        student = Student.objects.get(user__username="new")
        self.assertEqual([s.subject for s in student.need_help], ["Химия"])
        self.assertEqual(self.client.get("/match/").status_code, 200)

    def test_welcome(self):
        # без входа отправляет на приветствие, а оттуда после входа сразу дальше
        self.assertRedirects(self.client.get("/"), "/welcome/?next=/")
        self.assertContains(self.client.get("/welcome/"), "Учимся")
        self.client.post("/demo/6/")
        self.assertRedirects(self.client.get("/welcome/"), "/")

    def test_demo_login(self):
        self.client.post("/demo/6/")
        self.assertContains(self.client.get("/profile/"), Student.objects.get(id=6).name)


class LeadersTest(TestCase):
    def test_period_filter_and_no_admins(self):
        from datetime import timedelta

        from django.utils import timezone

        from lessons.models import Points

        me = Student.objects.create(user=User.objects.create_user("me", password="pass12345"), name="Я", grade=10, school="1")
        old = Student.objects.create(name="Старичок", grade=10, school="1")
        p = Points.objects.create(student=old, amount=500, reason="давно")
        Points.objects.filter(pk=p.pk).update(created=timezone.now() - timedelta(days=20))
        Points.objects.create(student=me, amount=5, reason="сейчас")
        boss = Student.objects.create(user=User.objects.create_user("boss", is_staff=True), name="Босс", grade=11, school="1")
        Points.objects.create(student=boss, amount=10**9, reason="Админ")

        self.client.login(username="me", password="pass12345")
        self.assertEqual(self.client.get("/?period=month").context["my_place"], 2)
        self.assertEqual(self.client.get("/?period=week").context["my_place"], 1)
        self.assertNotContains(self.client.get("/"), "Босс")


class RoomTimerTest(TestCase):
    def test_shared_timer_and_saved_filters(self):
        a = Student.objects.create(user=User.objects.create_user("a1", password="pass12345"), name="А", grade=10, school="1")
        b = Student.objects.create(user=User.objects.create_user("b1", password="pass12345"), name="Б", grade=10, school="1")
        m = Meeting.objects.create(from_student=a, to_student=b, format="онлайн", place="x", when="y", status="ok")
        self.client.force_login(a.user)
        self.client.post(f"/room/{m.id}/", {"what": "timer", "action": "set", "min": "15"})
        self.client.post(f"/room/{m.id}/", {"what": "timer", "action": "start"})
        # второй видит, что таймер идёт
        self.client.force_login(b.user)
        state = self.client.get(f"/room/{m.id}/?timer=1").json()
        self.assertTrue(state["running"])
        self.assertGreater(state["left"], 15 * 60 - 5)
        self.client.post(f"/room/{m.id}/", {"what": "timer", "action": "reset"})
        self.assertEqual(self.client.get(f"/room/{m.id}/?timer=1").json(), {"left": 900, "running": False, "total": 900})

        # фильтры поиска запоминаются
        self.client.get("/match/?need=Физика&fmt=онлайн")
        page = self.client.get("/match/")
        self.assertEqual(page.context["need"], ["Физика"])
        self.assertEqual(page.context["fmt"], ["онлайн"])


class StabilityTest(TestCase):
    """Чтобы на защите ничего не упало: все экраны открываются, кривые запросы не дают 500."""

    def setUp(self):
        load_students()
        self.client.post("/demo/6/")
        self.client.post("/request/37/", {"subject": "Математика", "format": "онлайн", "when": "Ср 16:00"})
        self.meeting = Meeting.objects.get()
        self.meeting.status = "ok"
        self.meeting.save()

    def test_all_screens_open(self):
        m = self.meeting.id
        for url in ["/", "/match/", "/match/?need=Математика", "/chats/", f"/chats/{m}/", f"/room/{m}/",
                    "/profile/", "/profile/edit/", "/people/37/", "/pet/", "/friends/", "/ping/", "/api/matches/"]:
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_double_tap_one_request(self):
        # второй раз «Отправить» просто открывает тот же чат
        r = self.client.post("/request/37/", {"subject": "Математика", "format": "онлайн", "when": "Ср 16:00"})
        self.assertRedirects(r, f"/chats/{self.meeting.id}/")
        self.assertEqual(Meeting.objects.count(), 1)

    def test_junk_input(self):
        m = self.meeting.id
        self.assertEqual(self.client.post(f"/room/{m}/", {"what": "task", "text": "x", "for_student": "abc"}).status_code, 302)
        self.assertEqual(self.client.post(f"/room/{m}/", {"what": "toggle", "task": "abc"}).status_code, 404)
        self.client.post(f"/meetings/{m}/done/")
        self.assertEqual(self.client.post(f"/review/{m}/", {"stars": "abc"}).status_code, 200)
        self.assertEqual(self.client.get("/dm/37/?after=abc").status_code, 404)  # не друзья, но и не 500

    def test_api_matches(self):
        data = self.client.get("/api/matches/").json()
        self.assertEqual(data["me"]["id"], 6)
        first = data["matches"][0]
        self.assertEqual((first["id"], first["score"]), (37, 100))  # пример из кейса

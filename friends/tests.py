from django.contrib.auth.models import User
from django.test import TestCase

from matching.models import Student

from django.core.management import call_command

from .models import Call, Friendship, Group


def make(name, school="Школа 1"):
    user = User.objects.create_user(name.lower(), password="pass12345")
    return Student.objects.create(user=user, name=name, grade=10, school=school)


class FriendsTest(TestCase):
    def setUp(self):
        self.kolya = make("Kolya")
        self.vitya = make("Vitya")
        self.vitya.name = "Виктор Федоров"
        self.vitya.save()

    def login(self, student):
        self.client.force_login(student.user)

    def test_search_russian_any_case(self):
        self.login(self.kolya)
        r = self.client.get("/friends/?q=викТОР")
        self.assertContains(r, "Виктор Федоров")
        r = self.client.get("/friends/?q=vitya")  # по нику тоже
        self.assertContains(r, "Виктор Федоров")

    def test_request_accept_dm_and_call(self):
        self.login(self.kolya)
        # пока не друзья - личка закрыта
        self.assertEqual(self.client.get(f"/dm/{self.vitya.id}/").status_code, 404)
        self.client.post(f"/friends/{self.vitya.id}/add/")

        self.login(self.vitya)
        self.assertEqual(self.client.get("/ping/").json()["requests"], 1)
        self.client.post(f"/friends/{self.kolya.id}/accept/")
        self.assertTrue(Friendship.objects.get().accepted)

        r = self.client.post(f"/dm/{self.kolya.id}/", {"text": "<b>привет</b>"})
        first = r.json()["id"]

        self.login(self.kolya)
        self.assertEqual(self.client.get("/ping/").json()["unread"], 1)
        msgs = self.client.get(f"/dm/{self.vitya.id}/?after=0").json()["messages"]
        self.assertEqual([m["text"] for m in msgs], ["<b>привет</b>"])
        self.assertEqual(self.client.get(f"/dm/{self.vitya.id}/?after={first}").json()["messages"], [])
        self.assertEqual(self.client.get("/ping/").json()["unread"], 0)

        # звонок: offer -> у друга видно входящий -> answer -> конец
        call_id = self.client.post(f"/call/to/{self.vitya.id}/start/", {"offer": "{}"}).json()["id"]
        self.login(self.vitya)
        self.assertEqual(self.client.get("/ping/").json()["call"]["id"], call_id)
        self.client.post(f"/call/{call_id}/answer/", {"answer": '{"x":1}'})
        self.assertEqual(self.client.get(f"/call/{call_id}/state/").json()["status"], "talk")
        self.client.post(f"/call/{call_id}/end/")
        self.assertEqual(Call.objects.get().status, "end")

    def test_stranger_cant_touch_call(self):
        Friendship.objects.create(from_student=self.kolya, to_student=self.vitya, accepted=True)
        call = Call.objects.create(caller=self.kolya, callee=self.vitya, offer="{}")
        self.login(make("Stranger"))
        self.assertEqual(self.client.get(f"/call/{call.id}/state/").status_code, 404)
        self.assertEqual(self.client.post(f"/call/{call.id}/end/").status_code, 404)


class GroupTest(TestCase):
    def test_group_only_friends_and_chat(self):
        a, b, c = make("A"), make("B"), make("C")
        Friendship.objects.create(from_student=a, to_student=b, accepted=True)
        self.client.force_login(a.user)
        # C не друг - его в группу не добавит
        self.client.post("/groups/new/", {"name": "Физика", "subject": "Физика", "friends": [b.id, c.id]})
        group = Group.objects.get()
        self.assertEqual(set(group.members.all()), {a, b})
        self.client.post(f"/groups/{group.id}/", {"text": "го в субботу"})

        self.client.force_login(b.user)
        msgs = self.client.get(f"/groups/{group.id}/?after=0").json()["messages"]
        self.assertEqual(msgs[0]["author"], "A")
        self.assertContains(self.client.get("/friends/"), "го в субботу")  # в списке чатов видно последнее

        self.client.force_login(c.user)
        self.assertEqual(self.client.get(f"/groups/{group.id}/").status_code, 404)


class AdminsTest(TestCase):
    def test_make_admins(self):
        call_command("make_admins", password="secret-pass-1", verbosity=0)
        user = User.objects.get(username="admin2")
        self.assertTrue(user.is_superuser and user.check_password("secret-pass-1"))
        self.assertGreater(user.student.pet.seeds, 10**8)


class GroupCallTest(TestCase):
    def setUp(self):
        self.people = [make(f"P{i}") for i in range(5)]
        self.group = Group.objects.create(name="ДЗ", owner=self.people[0])
        self.group.members.add(*self.people)

    def poll(self, who):
        self.client.force_login(who.user)
        return self.client.post(f"/groups/{self.group.id}/call/poll/")

    def test_no_group_without_friends(self):
        self.client.force_login(self.people[0].user)
        self.client.post("/groups/new/", {"name": "Одиночка"})
        self.assertEqual(Group.objects.count(), 1)

    def test_rename_and_look(self):
        self.client.force_login(self.people[1].user)
        self.client.post(f"/groups/{self.group.id}/edit/", {"name": "Домашка", "emoji": "🧮", "color": "sky", "scene": "<script>"})
        self.group.refresh_from_db()
        self.assertEqual((self.group.name, self.group.emoji, self.group.color, self.group.scene), ("Домашка", "🧮", "sky", "meadow"))

    def test_signals_and_limit(self):
        a, b = self.people[:2]
        self.poll(a)
        self.assertEqual(self.poll(b).json()["peers"], [{"id": a.id, "name": a.name}])
        # a звонит b: записка доходит один раз
        self.client.force_login(a.user)
        self.client.post(f"/groups/{self.group.id}/call/signal/", {"to": b.id, "kind": "offer", "sdp": "{}"})
        self.assertEqual(self.poll(b).json()["signals"], [{"from": a.id, "kind": "offer", "sdp": "{}"}])
        self.assertEqual(self.poll(b).json()["signals"], [])
        # пинг у тех, кто не в звонке, показывает групповой звонок
        self.client.force_login(self.people[4].user)
        self.assertEqual(self.client.get("/ping/").json()["group_call"]["id"], self.group.id)
        # больше четырёх нельзя
        self.poll(self.people[2])
        self.poll(self.people[3])
        self.assertEqual(self.poll(self.people[4]).status_code, 409)


class NavTest(TestCase):
    def test_friends_tab_is_lit(self):
        me = make("Nav")
        self.client.force_login(me.user)
        html = self.client.get("/friends/").content.decode()
        self.assertIn('class="active" aria-label="Друзья и группы"', html)
        self.assertIn('class="" aria-label="Встречи"', html)
        self.assertIn('hero dark search-form', html)  # тёмная шапка

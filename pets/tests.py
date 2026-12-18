import io
import tempfile
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone

from PIL import Image

from matching.models import Student

from . import services


class PetTest(TestCase):
    def setUp(self):
        user = User.objects.create_user("p", password="pass12345")
        self.student = Student.objects.create(user=user, name="Тест", grade=10, school="СОШ №1")
        self.pet = services.get_pet(self.student)
        self.client.login(username="p", password="pass12345")

    def days_ago(self, days):
        self.pet.last_help = timezone.now() - timedelta(days=days, hours=1)
        self.pet.save()

    def test_mood_goes_down(self):
        for days, key in [(0, "happy"), (3, "ok"), (6, "sad"), (7, "dead"), (30, "dead")]:
            self.days_ago(days)
            self.assertEqual(services.mood(self.pet)["key"], key, days)

    def test_help_makes_happy(self):
        self.days_ago(10)
        services.care(self.student, 10)
        self.pet.refresh_from_db()
        self.assertEqual(services.mood(self.pet)["key"], "happy")
        self.assertEqual(self.pet.seeds, 25)

    def test_revive_only_dead(self):
        self.assertFalse(services.revive(self.pet))
        self.days_ago(8)
        self.client.post("/pet/", {"action": "revive"})
        self.pet.refresh_from_db()
        self.assertEqual(services.mood(self.pet)["key"], "sad")  # ожил, но грустит
        self.assertEqual(self.pet.revived, 1)

    def test_shop(self):
        # корона за 60, а семечек 15
        self.client.post("/pet/", {"action": "pick", "key": "crown"})
        self.pet.refresh_from_db()
        self.assertEqual(self.pet.hat, "leaf")
        self.assertEqual(self.pet.seeds, 15)

        self.client.post("/pet/", {"action": "pick", "key": "bow"})
        self.pet.refresh_from_db()
        self.assertEqual((self.pet.neck, self.pet.seeds), ("bow", 0))

        # второй раз не списывает, а снимает
        self.client.post("/pet/", {"action": "pick", "key": "bow"})
        self.pet.refresh_from_db()
        self.assertEqual((self.pet.neck, self.pet.seeds), ("", 0))

        self.client.post("/pet/", {"action": "pick", "key": "чтото"})
        self.assertEqual(self.client.get("/pet/?step=items").status_code, 200)


class BackgroundTest(TestCase):
    def setUp(self):
        user = User.objects.create_user("bg", password="pass12345")
        self.student = Student.objects.create(user=user, name="Фон", grade=10, school="СОШ №1")
        self.client.login(username="bg", password="pass12345")
        self.media = tempfile.mkdtemp()

    def upload(self, name, content):
        with self.settings(MEDIA_ROOT=self.media):
            self.client.post("/pet/?step=bg", {"action": "bg", "background": SimpleUploadedFile(name, content)})
        return services.get_pet(self.student)

    def test_gif_ok(self):
        buf = io.BytesIO()
        Image.new("RGB", (4, 4), "green").save(buf, "GIF")
        pet = self.upload("vibe.gif", buf.getvalue())
        self.assertTrue(pet.background.name.endswith(".gif"))

    def test_not_image(self):
        self.assertFalse(self.upload("virus.gif", b"GIF89a not really").background)

    def test_too_big(self):
        buf = io.BytesIO()
        Image.new("RGB", (4, 4)).save(buf, "PNG")
        with patch("pets.forms.MAX_MB", 0):
            self.assertFalse(self.upload("big.png", buf.getvalue()).background)

    def test_emotion(self):
        pet = services.get_pet(self.student)
        pet.seeds = 100
        pet.save()
        self.client.post("/pet/", {"action": "pick", "key": "sassy"})
        pet.refresh_from_db()
        self.assertEqual((pet.emotion, pet.seeds), ("sassy", 75))

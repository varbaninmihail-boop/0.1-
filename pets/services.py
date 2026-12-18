# Настроение, семечки и покупки грушарика
from datetime import timedelta

from django.utils import timezone

from . import catalog
from .models import Pet

# сколько дней без помощи до каждого настроения. 7 дней = грушарик «засох»
MOODS = [
    (2, "happy", "Счастлив! Ты недавно кому-то помог"),
    (4, "ok", "Всё норм, но скучает по занятиям"),
    (7, "sad", "Грустит: давно никому не помогал"),
]
DEAD = ("dead", "Засох... Неделю без помощи")


def get_pet(student):
    pet, _ = Pet.objects.get_or_create(student=student)
    return pet


def mood(pet, now=None):
    days = ((now or timezone.now()) - pet.last_help).days
    for limit, key, text in MOODS:
        if days < limit:
            return {"key": key, "text": text, "days": days}
    return {"key": DEAD[0], "text": DEAD[1], "days": days}


def care(student, seeds):
    """Помог кому-то: даём семечки и грушарик радуется."""
    pet = get_pet(student)
    pet.seeds += seeds
    pet.last_help = timezone.now()
    pet.save()


def revive(pet):
    # бесплатно и вещи не пропадают, но оживает грустным: дальше надо помогать
    if mood(pet)["key"] != "dead":
        return False
    pet.last_help = timezone.now() - timedelta(days=MOODS[1][0])
    pet.revived += 1
    pet.save()
    return True


def has(pet, key):
    return key in catalog.FREE or key in pet.owned_list()


def buy(pet, key):
    """Возвращает текст ошибки или None, если купили."""
    cost = catalog.price(key)
    if cost is None:
        return "Такой вещи нет"
    if has(pet, key):
        return None
    if pet.seeds < cost:
        return f"Не хватает семечек: нужно {cost}, у тебя {pet.seeds}"
    pet.seeds -= cost
    pet.owned = ",".join(pet.owned_list() + [key])
    pet.save()
    return None


def put_on(pet, key):
    """Надеть/выбрать то, что уже есть. Повторный клик по вещи снимает её."""
    if key in catalog.SHAPES:
        pet.shape = key
    elif key in catalog.COLORS:
        pet.color = key
    elif key in catalog.MATERIALS:
        pet.material = key
    elif key in catalog.EMOTIONS:
        pet.emotion = key
    elif key in catalog.ITEMS:
        slot = catalog.ITEMS[key][2]
        setattr(pet, slot, "" if getattr(pet, slot) == key else key)
    pet.save()

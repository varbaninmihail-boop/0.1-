import json
from itertools import count

from django import template

from .. import catalog, services

register = template.Library()
ids = count()  # у каждой SVG на странице свои id градиентов, иначе они путаются


@register.inclusion_tag("pets/_pet.html")
def pet_view(pet, size="", show="", live=False):
    """Рисует грушарика: 3D через static/js/pet3d.js, а пока он грузится (или если нет WebGL) - SVG.
    show - ключ из каталога, чтобы показать «а если надеть это» в магазине.
    live - большой, которого можно крутить. Остальные рисуются картинкой."""
    shape, color, material, emotion = pet.shape, pet.color, pet.material, pet.emotion
    wear = {"hat": pet.hat, "face": pet.face, "neck": pet.neck}

    if show in catalog.SHAPES:
        shape = show
    elif show in catalog.COLORS:
        color = show
    elif show in catalog.MATERIALS:
        material = show
    elif show in catalog.EMOTIONS:
        emotion = show
    elif show in catalog.ITEMS:
        wear[catalog.ITEMS[show][2]] = show

    top, neck, belly, mod = catalog.SHAPES.get(shape, catalog.SHAPES["classic"])[2:]
    main, shade = catalog.COLORS.get(color, catalog.COLORS["green"])[2:]
    mood = services.mood(pet)["key"]

    # для 3D те же размеры, только в других единицах: 40 точек SVG = 1
    data = {
        "H": (128 - top) / 40, "b": belly / 40, "n": neck / 40,
        "mod": mod, "color": main, "material": material, "mood": mood, "emotion": emotion, **wear,
    }
    return {
        "uid": next(ids),
        "size": size,
        "live": live,
        "bg": pet.background.url if pet.background and size != "small" else "",
        "data": json.dumps(data),
        "mood": mood,
        "path": catalog.pear_path(top, neck, belly),
        "top": top - 30,  # насколько сдвинуть шапку относительно классической формы
        "main": main,
        "shade": shade,
        "material": material,
        **wear,
    }

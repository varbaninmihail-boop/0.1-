from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render

from lessons.views import current_student

from . import catalog, services
from .forms import BackgroundForm

STEPS = [
    ("shape", "Форма", catalog.SHAPES),
    ("color", "Цвет", catalog.COLORS),
    ("material", "Материал", catalog.MATERIALS),
    ("emotion", "Лицо", catalog.EMOTIONS),
    ("items", "Вещи", catalog.ITEMS),
    ("bg", "Фон", {}),
]


@login_required
def pet_edit(request):
    pet = services.get_pet(current_student(request))
    step = request.GET.get("step", "shape")
    if step not in dict((s[0], s) for s in STEPS):
        step = "shape"

    if request.method == "POST":
        action = request.POST.get("action")
        if action == "pick":
            key = request.POST.get("key", "")
            error = services.buy(pet, key)
            if error:
                messages.error(request, error)
            else:
                services.put_on(pet, key)
        elif action == "name":
            pet.name = request.POST.get("name", "").strip()[:30] or "Грушарик"
            pet.save()
        elif action == "revive" and services.revive(pet):
            messages.success(request, f"{pet.name} ожил! Но ему грустно, позанимайся с кем-нибудь")
        elif action == "bg":
            form = BackgroundForm(request.POST, request.FILES)
            if form.is_valid():
                pet.background.delete(save=False)  # старый файл не копим
                pet.background = form.cleaned_data["background"]
                pet.save()
            else:
                messages.error(request, " ".join(form.errors["background"]))
        elif action == "bg_clear":
            pet.background.delete(save=False)
            pet.background = ""
            pet.save()
        return redirect(f"{request.path}?step={step}")

    worn = {pet.shape, pet.color, pet.material, pet.emotion, pet.hat, pet.face, pet.neck}
    options = [
        {"key": key, "title": row[0], "price": row[1], "has": services.has(pet, key), "on": key in worn}
        for key, row in dict((s[0], s[2]) for s in STEPS)[step].items()
    ]
    return render(request, "pets/edit.html", {
        "pet": pet, "mood": services.mood(pet), "steps": STEPS, "step": step, "options": options, "tab": "profile",
    })

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from django.http import Http404
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST

from .forms import ProfileForm
from .models import Student


def welcome(request):
    # первый экран после заставки. Кто уже вошёл, тому он не нужен
    if request.user.is_authenticated:
        return redirect("lessons:leaders")
    return render(request, "matching/welcome.html")


def register(request):
    user_form = UserCreationForm(request.POST or None)
    profile_form = ProfileForm(request.POST or None, request.FILES or None)
    if request.method == "POST" and user_form.is_valid() and profile_form.is_valid():
        user = user_form.save()
        profile_form.instance.user = user
        profile_form.save()
        login(request, user)
        messages.success(request, "Ты в деле! Теперь найди себе пару")
        return redirect("lessons:matches")
    return render(request, "matching/register.html", {"user_form": user_form, "form": profile_form})


@login_required
def profile_edit(request):
    student = get_object_or_404(Student, user=request.user)
    form = ProfileForm(request.POST or None, request.FILES or None, instance=student)
    if request.method == "POST" and form.is_valid():
        form.save()
        messages.success(request, "Сохранили")
        return redirect("lessons:profile")
    return render(request, "matching/profile_edit.html", {"form": form})


# --- демо-вход: зайти за любого из 50 учеников кейса одной кнопкой ---

def demo_list(request):
    if not settings.DEMO_LOGIN:
        raise Http404
    students = Student.objects.filter(user__isnull=True) | Student.objects.filter(user__username__startswith="demo")
    return render(request, "matching/demo.html", {"students": students.order_by("id")})


@require_POST
def demo_login(request, pk):
    if not settings.DEMO_LOGIN:
        raise Http404
    student = get_object_or_404(Student, pk=pk)
    if student.user is None:
        student.user = User.objects.create_user(f"demo{student.id}")  # без пароля, войти можно только тут
        student.save()
    elif not student.user.username.startswith("demo"):
        raise Http404  # настоящий аккаунт так не открыть
    login(request, student.user)
    return redirect("lessons:leaders")

from django import forms

from .models import SUBJECTS, Skill, Student

CHOICES = [(s, s) for s in SUBJECTS]


class ProfileForm(forms.ModelForm):
    can = forms.MultipleChoiceField(label="С чем могу помочь", choices=CHOICES,
                                    widget=forms.CheckboxSelectMultiple, required=False)
    need = forms.MultipleChoiceField(label="С чем нужна помощь", choices=CHOICES,
                                     widget=forms.CheckboxSelectMultiple, required=False)

    class Meta:
        model = Student
        fields = ["avatar", "name", "grade", "school", "city", "format", "available_days"]
        widgets = {"available_days": forms.TextInput(attrs={"placeholder": "Например: Пн, Ср после 15:00"})}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.initial["can"] = [s.subject for s in self.instance.can_help]
            self.initial["need"] = [s.subject for s in self.instance.need_help]

    def clean_avatar(self):
        avatar = self.cleaned_data.get("avatar")
        if avatar and avatar.size > 3 * 1024 * 1024:
            raise forms.ValidationError("Картинка слишком большая, максимум 3 МБ")
        return avatar

    def save(self, commit=True):
        student = super().save()
        save_skills(student, Skill.Kind.CAN_HELP, self.cleaned_data["can"])
        save_skills(student, Skill.Kind.NEED_HELP, self.cleaned_data["need"])
        return student


def save_skills(student, kind, subjects):
    # темы из базы кейса не теряем, если предмет остался
    old = {s.subject: s.topic for s in student.skills.filter(kind=kind)}
    student.skills.filter(kind=kind).delete()
    for subject in subjects:
        Skill.objects.create(student=student, kind=kind, subject=subject, topic=old.get(subject, ""))

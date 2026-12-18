from django import forms

MAX_MB = 5
FORMATS = {"JPEG", "PNG", "GIF", "WEBP"}


class BackgroundForm(forms.Form):
    # ImageField сам открывает файл через Pillow, так что «картинка.exe» не пролезет
    background = forms.ImageField(label="Фон")

    def clean_background(self):
        file = self.cleaned_data["background"]
        if file.size > MAX_MB * 1024 * 1024:
            raise forms.ValidationError(f"Файл больше {MAX_MB} МБ")
        if file.image.format not in FORMATS:
            raise forms.ValidationError("Подойдёт только JPG, PNG, GIF или WEBP")
        return file

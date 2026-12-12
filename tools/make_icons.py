"""Рисует иконки приложения (icon-180/192/512.png): синий фон и белый список с галочками."""
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGB", (S, S), "#1F63D6")
d = ImageDraw.Draw(img)
# лист бумаги
d.rounded_rectangle((272, 200, 752, 840), radius=64, fill="#FFFFFF")
# зажим сверху
d.rounded_rectangle((402, 160, 622, 260), radius=40, fill="#DCE7FB", outline="#1F63D6", width=18)
# строки списка с галочками
for i, y in enumerate((380, 520, 660)):
    if i < 2:
        d.line((340, y, 380, y + 40, 450, y - 40), fill="#1F63D6", width=34, joint="curve")
    else:
        d.rounded_rectangle((340, y - 30, 420, y + 40), radius=14, outline="#9DB8EA", width=14)
    d.rounded_rectangle((490, y - 14, 690, y + 22), radius=18, fill="#C9D8F5")
for size in (180, 192, 512):
    img.resize((size, size), Image.LANCZOS).save(f"icon-{size}.png", optimize=True)

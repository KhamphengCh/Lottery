"""
Download animal images from Wikipedia for Lao MWF Lottery.
Saves 120x120 PNG files named by animal ID.
"""

import requests
import os
import time
from PIL import Image
from io import BytesIO

OUT_DIR = "/sessions/trusting-quirky-mendel/mnt/Lottery/Lottery-Prediction/animal-number-prediction/public/images/animals"

# Animal ID → (Wikipedia page title, fallback search term)
ANIMALS = {
    0:  ("Scolopendra",              "centipede"),
    1:  ("Fish",                     "small fish"),
    2:  ("Bivalvia",                 "shellfish clam"),
    3:  ("Goose",                    "goose bird"),
    4:  ("Peacock",                  "peacock"),
    5:  ("Lion",                     "lion"),
    6:  ("Tiger",                    "tiger"),
    7:  ("Domestic pig",             "pig"),
    8:  ("Rabbit",                   "rabbit"),
    9:  ("Water buffalo",            "water buffalo"),
    10: ("Otter",                    "otter"),
    11: ("Dog",                      "dog"),
    12: ("Horse",                    "horse"),
    13: ("Elephant",                 "elephant"),
    14: ("Cat",                      "domestic cat"),
    15: ("Rat",                      "rat"),
    16: ("Honey bee",                "bee"),
    17: ("Grey heron",               "heron bird"),
    18: ("Wildcat",                  "wild cat"),
    19: ("Butterfly",                "butterfly"),
    21: ("Barn swallow",             "swallow bird"),
    22: ("Pigeon",                   "pigeon bird"),
    23: ("Monkey",                   "monkey"),
    24: ("Frog",                     "frog"),
    25: ("Hawk",                     "hawk bird"),
    26: ("Naga (mythology)",         "naga dragon serpent"),
    27: ("Turtle",                   "turtle"),
    28: ("Chicken",                  "chicken"),
    29: ("Eel",                      "eel fish"),
    30: ("Common carp",              "big fish carp"),
    31: ("Shrimp",                   "shrimp"),
    32: ("Snake",                    "snake"),
    33: ("Spider",                   "spider"),
    34: ("Deer",                     "deer"),
    35: ("Goat",                     "goat"),
    36: ("Honey badger",             "honey badger"),
    37: ("Pangolin",                 "pangolin"),
    38: ("Porcupine",                "porcupine"),
    39: ("Crab",                     "crab"),
    40: ("Eagle",                    "eagle"),
}

HEADERS = {
    "User-Agent": "Mozilla/5.0 LaoLotteryApp/1.0 (educational)"
}

def get_wiki_image_url(title: str):
    url = "https://en.wikipedia.org/w/api.php"
    params = {
        "action": "query",
        "titles": title,
        "prop": "pageimages",
        "format": "json",
        "pithumbsize": 400,
        "pilicense": "any",
    }
    try:
        r = requests.get(url, params=params, headers=HEADERS, timeout=12)
        pages = r.json().get("query", {}).get("pages", {})
        for page in pages.values():
            src = page.get("thumbnail", {}).get("source")
            if src:
                return src
    except Exception as e:
        print(f"  wiki error: {e}")
    return None


def get_commons_image(query: str):
    url = "https://commons.wikimedia.org/w/api.php"
    params = {
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrsearch": f"filetype:bitmap {query}",
        "gsrlimit": "5",
        "prop": "imageinfo",
        "iiprop": "url|mime",
        "iiurlwidth": "400",
        "format": "json",
    }
    try:
        r = requests.get(url, params=params, headers=HEADERS, timeout=12)
        pages = r.json().get("query", {}).get("pages", {})
        for page in pages.values():
            for ii in page.get("imageinfo", []):
                if ii.get("mime") in ("image/jpeg", "image/png"):
                    return ii.get("thumburl") or ii.get("url")
    except Exception as e:
        print(f"  commons error: {e}")
    return None


def save_image(img_url: str, animal_id: int) -> bool:
    try:
        r = requests.get(img_url, headers=HEADERS, timeout=20)
        if r.status_code != 200:
            return False
        img = Image.open(BytesIO(r.content)).convert("RGBA")
        w, h = img.size
        side = min(w, h)
        img = img.crop(((w-side)//2, (h-side)//2, (w+side)//2, (h+side)//2))
        img = img.resize((120, 120), Image.LANCZOS)
        bg = Image.new("RGB", (120, 120), (255, 255, 255))
        if img.mode == "RGBA":
            bg.paste(img, mask=img.split()[3])
        else:
            bg.paste(img)
        path = os.path.join(OUT_DIR, f"{animal_id}.png")
        bg.save(path, "PNG")
        print(f"  ✅ {animal_id}.png saved ({os.path.getsize(path)//1024}KB) from {img_url[:60]}")
        return True
    except Exception as e:
        print(f"  ❌ {e}")
        return False


os.makedirs(OUT_DIR, exist_ok=True)
print(f"Output: {OUT_DIR}\n")

for aid, (wiki_title, fallback) in ANIMALS.items():
    print(f"[{aid:02d}] {wiki_title}")
    url = get_wiki_image_url(wiki_title)
    if url and save_image(url, aid):
        time.sleep(0.5)
        continue
    print(f"  ↪ fallback commons: {fallback}")
    url = get_commons_image(fallback)
    if url and save_image(url, aid):
        time.sleep(0.5)
        continue
    print(f"  ⚠ FAILED for animal {aid}")
    time.sleep(0.5)

print("\nDone!")

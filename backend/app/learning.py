import math
import re
from datetime import timedelta

from .models import now, today


def grade(card, q: int):
    """SM-2. Relearning passes on the same day don't advance the interval."""
    if not card.retry:
        if q < 3:
            card.repetitions = 0
            card.interval = 1
        else:
            card.repetitions += 1
            if card.repetitions == 1:
                card.interval = 1
            elif card.repetitions == 2:
                card.interval = 6
            else:
                card.interval = math.ceil(card.interval * card.ease)
        card.ease = max(
            1.3, round(card.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02), 3)
        )
    card.retry = q < 4
    card.next_review = today() + timedelta(days=0 if card.retry else card.interval)
    card.last_review = now()


def clean_subtitles(body):
    body = body.replace("\r", "").lstrip("\ufeff")
    if "-->" not in body:
        return body.strip()
    lines = []
    for block in re.split(r"\n\s*\n", body):
        if "-->" not in block or block.startswith(("NOTE", "STYLE", "REGION")):
            continue
        chunk = block.split("-->", 1)[1].partition("\n")[2]
        line = " ".join(re.sub(r"<[^>]*>", "", chunk).split())
        if line and (not lines or lines[-1] != line):
            lines.append(line)
    return "\n\n".join(lines)


def paginate(body):
    pages = []
    page = []
    total = 0
    for p in re.split(r"\n\s*\n", body):
        words = p.split()
        while words:
            if total >= 85 or (
                total and len(words) + total > 125 and len(words) <= 125
            ):
                pages.append("\n\n".join(page))
                page = []
                total = 0
            end = min(125 - total, len(words))
            if end < len(words):
                end = next(
                    (
                        i
                        for i in range(end, max(1, 60 - total), -1)
                        if words[i - 1].endswith((".", "?", "!"))
                    ),
                    end,
                )
            page.append(" ".join(words[:end]))
            total += end
            words = words[end:]
    if total:
        pages.append("\n\n".join(page))
    return pages

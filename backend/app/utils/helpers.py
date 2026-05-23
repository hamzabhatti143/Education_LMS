import random
import string
from datetime import datetime
from math import ceil


def generate_school_code(school_name: str) -> str:
    prefix = school_name.strip().upper().replace(" ", "")[:3]
    digits = "".join(random.choices(string.digits, k=4))
    return f"SCH-{prefix}-{digits}"


def generate_student_id(school_code: str, roll_no: str) -> str:
    clean_code = school_code.replace("SCH-", "").split("-")[0]
    return f"STU-{clean_code}-{roll_no}"


def generate_default_password(full_name: str) -> str:
    first_name = full_name.strip().split()[0].capitalize()
    year = datetime.utcnow().year
    return f"{first_name}@{year}"


def paginate(query, page: int, size: int) -> dict:
    total = query.count()
    items = query.offset((page - 1) * size).limit(size).all()
    return {
        "items": items,
        "total": total,
        "page": page,
        "size": size,
        "pages": ceil(total / size) if size else 1,
    }

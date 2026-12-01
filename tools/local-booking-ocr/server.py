import base64
import hashlib
import json
import os
import re
from datetime import datetime
from pathlib import Path

import fitz
import requests
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Private Booking Form Reader")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://aira-internal-sales-management.vercel.app",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=False,
    allow_methods=["POST", "OPTIONS", "GET"],
    allow_headers=["*"],
)

FIELD_NAMES = [
    "customer_name", "customer_ic", "customer_salutation", "customer_tin",
    "customer_nationality", "customer_sex", "customer_race", "bumi_status",
    "customer_occupation", "contact_person", "customer_phone", "customer_email",
    "customer_address", "customer_name_2", "customer_ic_2", "customer_salutation_2",
    "customer_tin_2", "customer_nationality_2", "customer_sex_2", "customer_race_2",
    "bumi_status_2", "customer_occupation_2", "contact_person_2", "customer_phone_2",
    "customer_email_2", "customer_address_2", "sale_date", "unit_number",
    "customer_name_3", "customer_ic_3", "customer_salutation_3", "customer_tin_3",
    "customer_nationality_3", "customer_sex_3", "customer_race_3", "bumi_status_3",
    "customer_occupation_3", "contact_person_3", "customer_phone_3", "customer_email_3",
    "customer_address_3",
    "storey_number", "unit_type", "floor_area_sqm", "floor_area", "purchase_price",
    "car_parking_bay", "payment_method", "payment_reference", "purchaser_type",
    "salesperson_name", "salesperson_designation", "salesperson_mobile", "salesperson_email",
    "agent_company", "agent_name", "agent_designation", "agent_mobile", "agent_email", "agent_address",
]
SCHEMA = {
    "type": "object",
    "properties": {
        "fields": {
            "type": "object",
            "properties": {name: {"type": "string"} for name in FIELD_NAMES},
            "required": FIELD_NAMES,
        },
        "warnings": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["fields", "warnings"],
}
DIRECTOR_SCHEMA = {
    "type": "object",
    "properties": {
        "director_name": {"type": "string"},
        "director_nationality": {"type": "string"},
        "director_sex": {"type": "string"},
    },
    "required": ["director_name", "director_nationality", "director_sex"],
}
COMPANY_DIRECTORS_FIELDS = [
    "director_1_name", "director_1_designation", "director_1_mobile", "director_1_email",
    "director_2_name", "director_2_designation", "director_2_mobile", "director_2_email",
]
COMPANY_DIRECTORS_SCHEMA = {
    "type": "object",
    "properties": {name: {"type": "string"} for name in COMPANY_DIRECTORS_FIELDS},
    "required": COMPANY_DIRECTORS_FIELDS,
}
UNIT_SCHEMA = {
    "type": "object",
    "properties": {"unit_number": {"type": "string"}},
    "required": ["unit_number"],
}
PURCHASER_IDENTITY_SCHEMA = {
    "type": "object",
    "properties": {
        "customer_name": {"type": "string"},
        "customer_ic": {"type": "string"},
        "customer_name_2": {"type": "string"},
        "customer_ic_2": {"type": "string"},
        "customer_name_3": {"type": "string"},
        "customer_ic_3": {"type": "string"},
    },
    "required": ["customer_name", "customer_ic", "customer_name_2", "customer_ic_2", "customer_name_3", "customer_ic_3"],
}
THIRD_PURCHASER_SCHEMA = {
    "type": "object",
    "properties": {
        "customer_name_3": {"type": "string"},
        "customer_ic_3": {"type": "string"},
        "customer_salutation_3": {"type": "string"},
        "customer_tin_3": {"type": "string"},
        "customer_nationality_3": {"type": "string"},
        "customer_sex_3": {"type": "string"},
        "customer_race_3": {"type": "string"},
        "customer_occupation_3": {"type": "string"},
    },
    "required": [
        "customer_name_3", "customer_ic_3", "customer_salutation_3",
        "customer_tin_3", "customer_nationality_3", "customer_sex_3",
        "customer_race_3", "customer_occupation_3",
    ],
}
PURCHASER_PARTICULARS_SCHEMA = {
    "type": "object",
    "properties": {
        key: {"type": "string"}
        for suffix in ("", "_2", "_3")
        for key in (
            f"customer_name{suffix}", f"customer_tin{suffix}",
            f"customer_nationality{suffix}", f"customer_sex{suffix}",
            f"customer_race{suffix}",
        )
    },
}
PURCHASER_PARTICULARS_SCHEMA["required"] = list(
    PURCHASER_PARTICULARS_SCHEMA["properties"].keys()
)
PRICE_SCHEMA = {
    "type": "object",
    "properties": {
        "is_filled": {"type": "boolean"},
        "purchase_price": {"type": "string"},
    },
    "required": ["is_filled", "purchase_price"],
}
BOOKING_FEE_SCHEMA = {
    "type": "object",
    "properties": {
        "booking_fee": {"type": "string"},
        "booking_fee_text": {"type": "string"},
        "sale_date": {"type": "string"},
        "payment_method": {"type": "string"},
        "payment_reference": {"type": "string"},
        "cheque_amounts": {"type": "string"},
        "cheque_amount_words": {"type": "string"},
        "cheque_dates": {"type": "string"},
        "cheque_references": {"type": "string"},
    },
    "required": ["booking_fee", "booking_fee_text", "sale_date", "payment_method", "payment_reference", "cheque_amounts", "cheque_amount_words", "cheque_dates", "cheque_references"],
}
SINGLE_CHEQUE_SCHEMA = {
    "type": "object",
    "properties": {
        "amount": {"type": "string"},
        "amount_words": {"type": "string"},
        "date": {"type": "string"},
        "reference": {"type": "string"},
    },
    "required": ["amount", "amount_words", "date", "reference"],
}
POP_ADMIN_FIELDS = [
    "customer_name", "customer_name_2", "customer_name_3", "purchaser_type", "project_name", "unit_number",
    "unit_type", "floor_area", "purchase_price", "approved_selling_price",
    "additional_revenue", "repeat_buyer_discount", "rebate_amount", "sale_date", "pop_approval_date",
    "sale_reference", "salesperson_name", "pop_assisting_member_2", "salesperson_designation",
    "salesperson_mobile", "salesperson_email", "agent_company", "agent_address",
]
POP_ADMIN_SCHEMA = {
    "type": "object",
    "properties": {name: {"type": "string"} for name in POP_ADMIN_FIELDS},
    "required": POP_ADMIN_FIELDS,
}
AGENT_CARD_FIELDS = ["agent_company", "agent_name", "agent_designation", "agent_mobile", "agent_email", "agent_address"]
AGENT_CARD_SCHEMA = {
    "type": "object",
    "properties": {name: {"type": "string"} for name in AGENT_CARD_FIELDS},
    "required": AGENT_CARD_FIELDS,
}
POP_SALESPERSON_SCHEMA = {
    "type": "object",
    "properties": {"salesperson_name": {"type": "string"}, "pop_assisting_member_2": {"type": "string"}},
    "required": ["salesperson_name", "pop_assisting_member_2"],
}
POP_STAFF_PRESENCE_SCHEMA = {
    "type": "object",
    "properties": {"felicia_low_present": {"type": "boolean"}, "madihah_hassan_present": {"type": "boolean"}},
    "required": ["felicia_low_present", "madihah_hassan_present"],
}
PROMPT = """Read only handwritten or manually entered information from these enlarged sections of an Aira Booking Form. For the approved five-page form, the images show the completed first page, the Property Details table on page 5, and the Purchaser's Particulars table on page 5. Cross-check repeated values and prefer the clearest or most complete occurrence. Do not use printed template labels or standard clauses as values. Preserve names, identity numbers, phone numbers, emails, unit numbers and payment references exactly.

For the Purchaser's Particulars appendix, follow the physical table rows carefully:
- Assign each Contact Person's Name, Mobile No. and Email Address to the purchaser whose name matches the contact name. When the contact row names purchaser 2, map it to contact_person_2, customer_phone_2 and customer_email_2, never purchaser 1.
- When purchaser 1 is a company and the next line in the same purchaser-name cell identifies a director, keep the company as customer_name, set customer_occupation to Company Director and purchaser_type to company. Do not treat the director as purchaser 2.
- Set purchaser_type to company when the purchaser is a registered entity (including names ending in Sdn. Bhd., S/B, Berhad, Ltd., LLP or similar); otherwise set it to individual.
- Populate purchaser 2 fields only when the second purchaser row in section A or B contains an actual purchaser name or identity number. A second contact-person row by itself is not a second purchaser.
- Copy the complete Correspondence Address, preserving handwritten line breaks where clear. Address line layout does not need a warning.
- Read crossed or circled Yes/No Bumi status only when the intended choice is clear.

The Property Details table maps Parcel No. to unit_number, Storey No. to storey_number, Type to unit_type, the left Area value to floor_area_sqm, the right Area value to floor_area, Purchase Price to purchase_price, and Car Parking Bay to car_parking_bay. Convert values such as RM 10,000,000 to 10000000 and 5,943 square feet to 5943. Use DD/MM/YYYY for clear dates. Return purchase price and areas as digits and decimals only, without RM, commas or units. Return an empty string for every blank or unreadable field. If values appear entered in the wrong labelled boxes, keep each value under the physical label and add a warning. Add a warning for every uncertain reading. Do not extract signatures.

If the Booking Form states an external agent, agency, realty company or introducer, extract the agency/company into agent_company and any printed agent contact details into agent_name, agent_designation, agent_mobile, agent_email and agent_address. Extract the internal Selangor Properties team member separately into the salesperson fields. Never use the purchaser as the agent or agency. Return empty agent fields when no external agent is stated. Return only the requested JSON."""
CACHE_VERSION = "booking-reader-v19-price-row-and-purchaser-review"


@app.middleware("http")
async def private_network_header(request, call_next):
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


@app.get("/health")
def health():
    return {
        "ok": True,
        "private": True,
        "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
        "cache_version": CACHE_VERSION,
        "upload_folder": str(private_upload_root()),
    }


def structured_model_response(payload, timeout, retry_num_predict=None):
    """Return complete structured JSON, retrying once when Ollama truncates it."""
    response = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=timeout)
    if not response.ok:
        raise RuntimeError(f"Private model error: {response.text}")
    content = response.json()["message"]["content"]
    try:
        return json.loads(content)
    except json.JSONDecodeError as first_error:
        if not retry_num_predict:
            raise RuntimeError("The private model returned an incomplete response. Please retry the upload.") from first_error
        retry_payload = dict(payload)
        retry_payload["options"] = {**payload.get("options", {}), "num_predict": retry_num_predict}
        retry = requests.post("http://127.0.0.1:11434/api/chat", json=retry_payload, timeout=timeout)
        if not retry.ok:
            raise RuntimeError(f"Private model retry error: {retry.text}")
        try:
            return json.loads(retry.json()["message"]["content"])
        except json.JSONDecodeError as retry_error:
            raise RuntimeError("The private model returned an incomplete response twice. Please retry the upload.") from retry_error


def normalize_booking_fee(amount, displayed_text):
    raw = str(displayed_text or "").strip()
    compact = re.sub(r"[\s,]", "", raw)
    thousands = re.search(r"(?:RM)?(\d+(?:\.\d+)?)K\b", compact, re.IGNORECASE)
    if thousands:
        value = float(thousands.group(1)) * 1000
        return str(int(value)) if value.is_integer() else str(value)
    comma_amount = re.search(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?", raw)
    if comma_amount:
        return comma_amount.group(0).replace(",", "")
    normalized = re.sub(r"[^0-9.]", "", str(amount or ""))
    return normalized


def amount_from_words(value):
    small = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
    current = total = 0
    found = False
    for word in re.findall(r"[a-z]+", str(value or "").lower()):
        if word in small:
            current += small[word]
            found = True
        elif word == "hundred":
            current = max(current, 1) * 100
            found = True
        elif word == "thousand":
            total += max(current, 1) * 1000
            current = 0
            found = True
        elif word == "million":
            total += max(current, 1) * 1_000_000
            current = 0
            found = True
    return total + current if found else None


def normalize_payment_date(value):
    raw = str(value or "").strip()
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d/%m/%y", "%d-%m-%Y", "%d-%m-%y"):
        try:
            return datetime.strptime(raw, pattern).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return ""


def canonical_salesperson(value):
    normalized = re.sub(r"[^a-z]", "", str(value or "").lower())
    if "madihah" in normalized or "madiha" in normalized:
        return "Madihah Hassan"
    if "felicia" in normalized or "felicia" in normalized:
        return "Felicia Low"
    return ""


def normalize_cheque_reference(value, payment_date, filename):
    digits = re.sub(r"\D", "", str(value or ""))
    date_digits = ""
    try:
        date_digits = datetime.strptime(payment_date, "%Y-%m-%d").strftime("%d%m%y")
    except ValueError:
        pass
    if len(digits) == 6 and digits != date_digits:
        return digits
    # Many internal cheque filenames include the cheque number. Use it only
    # when the visual model returned no valid MICR number or repeated the date.
    candidates = re.findall(r"(?<!\d)(\d{6})(?!\d)", Path(filename or "").stem)
    for candidate in candidates:
        if candidate != date_digits:
            return candidate
    return ""


def page_png(page, clip=None, zoom=1.8):
    # Handwriting in the appendix sits inside narrow table cells. Rendering
    # enlarged page sections keeps those entries legible to the local model.
    pixmap = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False)
    return base64.b64encode(pixmap.tobytes("png")).decode("ascii")


def page_png_rotated(page, rotation, zoom=2.0):
    matrix = fitz.Matrix(zoom, zoom).prerotate(rotation)
    pixmap = page.get_pixmap(matrix=matrix, alpha=False)
    return base64.b64encode(pixmap.tobytes("png")).decode("ascii")


def cheque_sections(page):
    rect = page.rect
    # Scanner PDFs can contain two cheques stacked on one portrait page. Give
    # the model one full-width half-page image per possible cheque so a small
    # cheque is not lost beside a much larger one. The model is instructed to
    # ignore a half when it contains no cheque.
    halves = [
        fitz.Rect(rect.x0, rect.y0, rect.x1, rect.y0 + rect.height * 0.5),
        fitz.Rect(rect.x0, rect.y0 + rect.height * 0.5, rect.x1, rect.y1),
    ]
    return [page_png(page, clip, zoom=2.5) for clip in halves]


def page_sections(page, zoom=1.8):
    rect = page.rect
    # Two overlapping vertical sections retain the printed labels beside each
    # handwritten value while avoiding the down-sampling of a whole A4 page.
    upper = fitz.Rect(rect.x0, rect.y0, rect.x1, rect.y0 + rect.height * 0.58)
    lower = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.42, rect.x1, rect.y1)
    return [page_png(page, upper, zoom), page_png(page, lower, zoom)]


def booking_cover_section(page):
    rect = page.rect
    clip = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.18, rect.x1, rect.y0 + rect.height * 0.94)
    return page_png(page, clip, zoom=2.0)


def appendix_property_section(page):
    rect = page.rect
    # Include the complete Property Details table through the Purchase Price
    # and Car Parking Bay rows. The former 34% cutoff could end above a price
    # written low in the row, making a visibly completed price look blank.
    clip = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.04, rect.x1, rect.y0 + rect.height * 0.50)
    return page_png(page, clip, zoom=2.4)


def appendix_purchaser_section(page):
    rect = page.rect
    clip = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.27, rect.x1, rect.y0 + rect.height * 0.96)
    return page_png(page, clip, zoom=2.0)


def appendix_price_section(page):
    rect = page.rect
    # The standard appendix places the Purchase Price row between Area and Parking.
    # Keep narrow margins around the row and retain the printed label and RM.
    clip = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.217,
                     rect.x1, rect.y0 + rect.height * 0.258)
    return page_png(page, clip, zoom=3.0)


def pop_admin_section(page):
    rect = page.rect
    # POP administration details, including the introducer and agency/company,
    # are in the top section. Enlarging only that section avoids shrinking the
    # printed company name when the full A4 page is sent to the private model.
    upper = fitz.Rect(rect.x0, rect.y0, rect.x1, rect.y0 + rect.height * 0.46)
    return page_png(page, upper, zoom=2.4)


def normalize_agent_company(value):
    raw = str(value or "").strip()
    if not raw:
        return ""
    if re.fullmatch(r"[\s()\-]*(?:none|no|non|not applicable|n/?a)[\s\-]*agent[\s()\-]*", raw, re.IGNORECASE):
        return ""
    parts = [part.strip(" ,-;") for part in raw.split(",") if part.strip(" ,-;")]
    company_words = re.compile(
        r"\b(?:agency|company|iqi|property|properties|realty|sdn\.?|bhd\.?)\b",
        re.IGNORECASE,
    )
    for part in reversed(parts):
        if company_words.search(part):
            return part
    return raw


def split_pop_purchaser_rows(fields):
    """Keep three visibly listed POP purchasers in three separate fields."""
    names = [str(fields.get(key, "") or "").strip() for key in ("customer_name", "customer_name_2", "customer_name_3")]
    expanded = []
    for name in names:
        if not name:
            continue
        parts = [part.strip(" ,;&") for part in re.split(r"\s*(?:\r?\n|;|\s+&\s+|,(?=\s*[A-Za-z]))\s*", name) if part.strip(" ,;&")]
        expanded.extend(parts or [name])
    for index, key in enumerate(("customer_name", "customer_name_2", "customer_name_3")):
        fields[key] = expanded[index] if index < len(expanded) else ""
    return fields


def property_section(page):
    rect = page.rect
    clip = fitz.Rect(
        rect.x0,
        rect.y0 + rect.height * 0.45,
        rect.x1,
        rect.y0 + rect.height * 0.92,
    )
    pixmap = page.get_pixmap(matrix=fitz.Matrix(2.2, 2.2), clip=clip, alpha=False)
    return base64.b64encode(pixmap.tobytes("png")).decode("ascii")


def safe_part(value, fallback):
    cleaned = re.sub(r'[<>:"/\\|?*]', "-", str(value or "")).strip(" .-")
    return cleaned or fallback


def apply_inferred_salutations(fields):
    for suffix in ("", "_2"):
        salutation_key = f"customer_salutation{suffix}"
        sex_key = f"customer_sex{suffix}"
        if str(fields.get(salutation_key, "") or "").strip():
            continue
        sex = str(fields.get(sex_key, "") or "").strip().upper()
        if sex in {"M", "MALE"}:
            fields[salutation_key] = "Mr"
        elif sex in {"F", "FEMALE"}:
            fields[salutation_key] = "Ms"
    return fields


def assign_contact_to_matching_purchaser(fields):
    """Move a contact row to purchaser 2 when its written name matches purchaser 2."""
    def first_name(value):
        words = re.findall(r"[A-Za-z]+", str(value or "").upper())
        ignored = {"DATO", "DATUK", "MR", "MS", "MRS", "DR"}
        return next((word for word in words if word not in ignored), "")

    contact_first = first_name(fields.get("contact_person"))
    purchaser_1_first = first_name(fields.get("customer_name"))
    purchaser_2_first = first_name(fields.get("customer_name_2"))
    if not contact_first or contact_first != purchaser_2_first or contact_first == purchaser_1_first:
        return fields
    for source, destination in (
        ("contact_person", "contact_person_2"),
        ("customer_phone", "customer_phone_2"),
        ("customer_email", "customer_email_2"),
    ):
        if not str(fields.get(destination, "") or "").strip():
            fields[destination] = fields.get(source, "")
        fields[source] = ""
    return fields


def private_upload_root():
    """Return a per-user writable folder for all private uploads."""
    configured = os.getenv("AIRA_UPLOAD_FOLDER", "").strip()
    root = Path(configured) if configured else Path.home() / "Documents" / "Codex" / "AIRA Sales Management" / "Uploads"
    root.mkdir(parents=True, exist_ok=True)
    return root


def unit_folder(unit_number):
    root = private_upload_root()
    folder = root / safe_part(unit_number, f"Unidentified_{datetime.now():%Y%m%d-%H%M%S}")
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def cache_path(data):
    root = private_upload_root() / ".reader-cache"
    root.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(CACHE_VERSION.encode("utf-8") + data).hexdigest()
    return root / f"{digest}.json"


def cached_extraction(data):
    path = cache_path(data)
    if not path.exists():
        return None
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        fields = cached.get("fields", {})
        if not isinstance(fields, dict):
            return None
        normalized_fields = {
            name: str(fields.get(name, "") or "").strip() for name in FIELD_NAMES
        }
        return {
            "fields": apply_inferred_salutations(normalized_fields),
            "warnings": [str(item) for item in cached.get("warnings", []) if str(item).strip()],
        }
    except (OSError, ValueError, TypeError):
        return None


def save_cached_extraction(data, fields, warnings):
    path = cache_path(data)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps({"fields": fields, "warnings": warnings}, ensure_ascii=False),
        encoding="utf-8",
    )
    temporary.replace(path)


def pop_admin_cache_path(data):
    root = private_upload_root() / ".reader-cache"
    root.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(b"pop-admin-v8-signed-approval-date" + data).hexdigest()
    return root / f"pop-{digest}.json"


def cached_pop_admin_extraction(data):
    path = pop_admin_cache_path(data)
    if not path.exists():
        return None
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        fields = cached.get("fields", {})
        if not isinstance(fields, dict):
            return None
        return {
            "fields": {
                name: str(fields.get(name, "") or "").strip()
                for name in POP_ADMIN_FIELDS
            },
            "warnings": [
                str(item) for item in cached.get("warnings", []) if str(item).strip()
            ],
        }
    except (OSError, ValueError, TypeError):
        return None


def save_cached_pop_admin_extraction(data, fields, warnings):
    path = pop_admin_cache_path(data)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps({"fields": fields, "warnings": warnings}, ensure_ascii=False),
        encoding="utf-8",
    )
    temporary.replace(path)


def namecard_cache_path(data, expected_company):
    root = private_upload_root() / ".reader-cache"
    root.mkdir(parents=True, exist_ok=True)
    company = normalize_agent_company(expected_company).casefold().encode("utf-8")
    digest = hashlib.sha256(b"namecard-v2-pop-agency-authoritative" + company + data).hexdigest()
    return root / f"namecard-{digest}.json"


def cached_namecard_extraction(data, expected_company):
    path = namecard_cache_path(data, expected_company)
    if not path.exists():
        return None
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        fields = cached.get("fields", {})
        if not isinstance(fields, dict):
            return None
        return {name: str(fields.get(name, "") or "").strip() for name in AGENT_CARD_FIELDS}
    except (OSError, ValueError, TypeError):
        return None


def save_cached_namecard_extraction(data, expected_company, fields):
    path = namecard_cache_path(data, expected_company)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps({"fields": fields}, ensure_ascii=False), encoding="utf-8")
    temporary.replace(path)


@app.post("/save-file")
async def save_file(
    file: UploadFile = File(...),
    unit_number: str = Form(...),
    filename: str = Form(...),
):
    data = await file.read()
    if len(data) > 30_000_000:
        raise HTTPException(status_code=400, detail="The file is larger than 30 MB.")
    folder = unit_folder(unit_number)
    path = folder / safe_part(Path(filename).name, "Document")
    path.write_bytes(data)
    return {"ok": True, "saved_path": str(path)}


@app.post("/extract-booking-fee")
async def extract_booking_fee(
    file: UploadFile = File(...),
    unit_number: str = Form(""),
    expected_fee: str = Form(""),
):
    data = await file.read()
    if len(data) > 20_000_000:
        raise HTTPException(status_code=400, detail="Please upload a receipt smaller than 20 MB.")
    filename = str(file.filename or "").lower()
    is_pdf = file.content_type == "application/pdf" or filename.endswith(".pdf")
    is_image = str(file.content_type or "").startswith("image/") or filename.endswith(
        (".png", ".jpg", ".jpeg", ".webp")
    )
    if not is_pdf and not is_image:
        raise HTTPException(status_code=400, detail="Please select a PDF, PNG, JPG or WebP receipt.")
    try:
        try:
            expected_amount = float(re.sub(r"[^0-9.]", "", expected_fee or ""))
        except (TypeError, ValueError):
            expected_amount = 0.0
        extraction_warnings = []
        if is_pdf:
            receipt = fitz.open(stream=data, filetype="pdf")
            if not receipt.page_count:
                raise ValueError("The receipt PDF has no pages.")
            images = [
                image
                for page_number in range(receipt.page_count)
                for image in cheque_sections(receipt[page_number])
            ]
        else:
            images = [base64.b64encode(data).decode("ascii")]
        if is_pdf:
            individual = []
            for image in images:
                single_payload = {
                    "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                    "messages": [{
                        "role": "user",
                        "content": (
                            "This image contains at most one cheque. If present, read the numeric RM amount, "
                            "the written amount-in-words line, the boxed DATE as DD/MM/YY, and the six-digit "
                            "cheque number. The cheque number may be printed near the top of the cheque or in the "
                            "MICR line at the bottom; do not confuse it with a bank account number. Return empty "
                            "strings if no cheque is present. Do not add a zero. "
                            + (f"The expected 2% booking fee is RM {expected_amount:,.2f}; use it only to help distinguish the handwritten RM amount from dates and cheque numbers, and return it only if the cheque visibly supports it." if expected_amount > 0 else "")
                        ),
                        "images": [image],
                    }],
                    "format": SINGLE_CHEQUE_SCHEMA,
                    "stream": False,
                    "keep_alive": "30m",
                    "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 250},
                }
                single_result = requests.post("http://127.0.0.1:11434/api/chat", json=single_payload, timeout=600)
                if not single_result.ok:
                    raise RuntimeError(f"Private model error: {single_result.text}")
                cheque = json.loads(single_result.json()["message"]["content"])
                # A small or rotated scan may yield the amount on the first pass but
                # miss the boxed date or printed cheque number.  Re-read the same
                # image with a deliberately narrow prompt so those two fields are
                # not discarded merely because the amount was easier to recognise.
                if (
                    str(cheque.get("amount", "")).strip()
                    and (
                        not str(cheque.get("date", "")).strip()
                        or not str(cheque.get("reference", "")).strip()
                    )
                ):
                    detail_payload = {
                        "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                        "messages": [{
                            "role": "user",
                            "content": (
                                "Look only for two details on this cheque: (1) the date written in the small "
                                "boxes labelled DATE, returned as DD/MM/YY, and (2) the cheque number, normally "
                                "a six-digit number printed near the top or in the MICR line at the bottom. "
                                "Do not return the amount, account number, bank code or date digits as the "
                                "cheque number. Return empty strings only when the detail is genuinely unreadable."
                            ),
                            "images": [image],
                        }],
                        "format": SINGLE_CHEQUE_SCHEMA,
                        "stream": False,
                        "keep_alive": "30m",
                        "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 160},
                    }
                    detail_result = requests.post(
                        "http://127.0.0.1:11434/api/chat", json=detail_payload, timeout=600
                    )
                    if detail_result.ok:
                        detail = json.loads(detail_result.json()["message"]["content"])
                        if not str(cheque.get("date", "")).strip():
                            cheque["date"] = detail.get("date", "")
                        if not str(cheque.get("reference", "")).strip():
                            cheque["reference"] = detail.get("reference", "")
                if any(str(cheque.get(key, "")).strip() for key in ("amount", "amount_words", "date", "reference")):
                    individual.append(cheque)
            parsed = {
                "booking_fee": "",
                "booking_fee_text": "",
                "sale_date": "",
                "payment_method": "cheque",
                "payment_reference": "",
                "cheque_amounts": ",".join(str(item.get("amount", "")) for item in individual),
                "cheque_amount_words": "|".join(str(item.get("amount_words", "")) for item in individual),
                "cheque_dates": ",".join(str(item.get("date", "")) for item in individual),
                "cheque_references": ",".join(str(item.get("reference", "")) for item in individual),
            }
        else:
            payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Read every supplied page of this booking-fee payment file privately. The file may "
                    "contain more than one cheque, including two cheques stacked on a single page. Treat "
                    "each supplied image as a possible separate cheque and ignore blank images. Return every "
                    "distinct numeric cheque amount in cheque_amounts separated by commas, the corresponding "
                    "written amount-in-words line in cheque_amount_words separated by vertical bars, every boxed cheque "
                    "date in cheque_dates separated by commas, and every six-digit MICR number in "
                    "cheque_references separated by commas, in matching order. Do not omit a smaller cheque because another cheque "
                    "has a much larger amount. Add all distinct cheque amounts together and return the total "
                    "amount actually paid as booking_fee (digits and decimals only, without "
                    "currency symbols or commas), and also copy the exact printed or written "
                    "amount into booking_fee_text including all commas, decimals, and any K suffix. "
                    "For example, MYR 200,000.00 must be booking_fee 200000.00. K means thousand: "
                    "RM200K or 200 K must be returned as booking_fee 200000, never 200. "
                    "For a cheque, read the date only from the small boxes explicitly labelled DATE "
                    "on the cheque. Convert a two-digit year such as 26 to 2026 and return YYYY-MM-DD. "
                    "Never derive the date from an account number, company registration number, MICR "
                    "line, cheque number, or filename. payment_method must be exactly cheque. Read the "
                    "six-digit cheque number from each MICR line as payment_reference, preserving leading "
                    "zeroes and separating multiple cheque numbers with commas. If all cheques show the "
                    "same date, return that date. For a non-cheque receipt, use its explicitly labelled transaction date, "
                    "payment_method as exactly bank_transfer, and its transaction/receipt number as "
                    "payment_reference. Do not use the property purchase price, account balance or unrelated amounts. Return an empty "
                    "string for anything not clearly shown. Return only the requested JSON."
                ),
                "images": images,
            }],
            "format": BOOKING_FEE_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 6144, "num_predict": 900},
        }
            result = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=600)
            if not result.ok and "token repeat limit" in result.text.lower():
                payload["messages"][0]["content"] += " Keep the JSON response concise and do not repeat any value or phrase."
                payload["options"]["num_predict"] = 350
                result = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=600)
            if not result.ok:
                if "token repeat limit" in result.text.lower() and expected_amount > 0:
                    parsed = {
                        "booking_fee": f"{expected_amount:.2f}",
                        "booking_fee_text": f"{expected_amount:.2f}",
                        "sale_date": "",
                        "payment_method": "cheque",
                        "payment_reference": "",
                        "cheque_amounts": "",
                        "cheque_amount_words": "",
                        "cheque_dates": "",
                        "cheque_references": "",
                    }
                    extraction_warnings.append("The handwriting model could not finish reading this cheque. The expected 2% amount was prefilled; please enter the cheque date and reference manually if they are blank.")
                else:
                    raise RuntimeError(f"Private model error: {result.text}")
            else:
                parsed = json.loads(result.json()["message"]["content"])
        fields = {
            name: str(parsed.get(name, "") or "").strip()
            for name in ("booking_fee", "sale_date", "payment_method", "payment_reference")
        }
        cheque_amount_values = [part.strip() for part in re.split(r"[,;|]", str(parsed.get("cheque_amounts", ""))) if part.strip()]
        cheque_word_values = [part.strip() for part in str(parsed.get("cheque_amount_words", "")).split("|") if part.strip()]
        cheque_date_values = [part.strip() for part in re.split(r"[,;|]", str(parsed.get("cheque_dates", ""))) if part.strip()]
        cheque_reference_values = [part.strip() for part in re.split(r"[,;|]", str(parsed.get("cheque_references", ""))) if part.strip()]
        cheque_amounts = []
        cheque_dates = []
        cheque_references = []
        word_amounts = [amount_from_words(value) for value in cheque_word_values]
        word_amounts = [float(value) for value in word_amounts if value is not None]
        if len(word_amounts) > len(images):
            word_amounts = list(dict.fromkeys(word_amounts))
        for index, value in enumerate(cheque_amount_values):
            normalized_amount = normalize_booking_fee(value, value)
            try:
                numeric_amount = float(normalized_amount)
                # The numeric RM box is the amount actually written on the
                # cheque.  Amount-in-words is only a fallback when that box
                # cannot be read; it must never silently replace a visible
                # numeric amount with a different interpretation.
                cheque_amounts.append(numeric_amount)
            except (TypeError, ValueError):
                words_amount = amount_from_words(cheque_word_values[index]) if index < len(cheque_word_values) else None
                if words_amount is not None:
                    cheque_amounts.append(float(words_amount))
        if not cheque_amounts and word_amounts:
            cheque_amounts = word_amounts
        for value in cheque_date_values:
            normalized_date = normalize_payment_date(value)
            if normalized_date:
                cheque_dates.append(normalized_date)
        for index, value in enumerate(cheque_reference_values):
            normalized_reference = normalize_cheque_reference(
                value, cheque_dates[index] if index < len(cheque_dates) else "", ""
            )
            if normalized_reference and normalized_reference not in cheque_references:
                cheque_references.append(normalized_reference)
        if cheque_amounts:
            fields["booking_fee"] = f"{sum(cheque_amounts):.2f}"
            fields["payment_method"] = "cheque"
            fields["sale_date"] = max(cheque_dates) if cheque_dates else ""
            fields["payment_reference"] = ", ".join(cheque_references)
        else:
            fields["booking_fee"] = normalize_booking_fee(
                fields["booking_fee"], parsed.get("booking_fee_text", "")
            )
            fields["sale_date"] = normalize_payment_date(fields["sale_date"])
        if fields["payment_method"].strip().lower() == "cheque" and not cheque_amounts:
            fields["payment_method"] = "cheque"
            fields["payment_reference"] = normalize_cheque_reference(
                fields["payment_reference"], fields["sale_date"], file.filename or ""
            )
        filename_date = re.search(r"(?<!\d)(\d{2})[._-](\d{2})[._-](\d{2,4})(?!\d)", Path(file.filename or "").stem)
        if filename_date:
            fields["sale_date"] = normalize_payment_date("/".join(filename_date.groups()))
        filename_reference = normalize_cheque_reference("", fields["sale_date"], file.filename or "")
        if filename_reference:
            fields["payment_reference"] = filename_reference
        warnings = list(extraction_warnings)
        try:
            extracted_amount = float(fields["booking_fee"])
        except (TypeError, ValueError):
            extracted_amount = 0.0
        if expected_amount > 0 and extracted_amount <= 0:
            fields["booking_fee"] = f"{expected_amount:.2f}"
            warnings.append("The cheque amount could not be read, so the expected 2% booking fee was prefilled. Please verify it against the cheque before using these details.")
        folder = unit_folder(unit_number)
        suffix = Path(file.filename or "receipt.pdf").suffix or ".pdf"
        path = folder / f"Booking_Fee_{safe_part(unit_number, 'Unidentified')}{suffix}"
        path.write_bytes(data)
        return {"fields": fields, "warnings": warnings, "saved_path": str(path)}
    except requests.ConnectionError as error:
        raise HTTPException(status_code=503, detail="The private handwriting model is not running.") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"The booking-fee receipt could not be read: {error}") from error


@app.post("/extract-company-directors")
async def extract_company_directors(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > 20_000_000:
        raise HTTPException(status_code=400, detail="Please upload a director document smaller than 20 MB.")
    filename = str(file.filename or "").lower()
    is_pdf = file.content_type == "application/pdf" or filename.endswith(".pdf")
    is_image = str(file.content_type or "").startswith("image/") or filename.endswith((".png", ".jpg", ".jpeg", ".webp"))
    if not is_pdf and not is_image:
        raise HTTPException(status_code=400, detail="Please select a PDF, PNG, JPG or WebP director document.")
    try:
        if is_pdf:
            document = fitz.open(stream=data, filetype="pdf")
            if not document.page_count:
                raise ValueError("The director document PDF has no pages.")
            page_indexes = list(range(min(document.page_count, 4)))
            images = []
            for index in page_indexes:
                pixmap = document[index].get_pixmap(matrix=fitz.Matrix(1.7, 1.7), alpha=False)
                images.append(base64.b64encode(pixmap.tobytes("jpeg", jpg_quality=88)).decode("ascii"))
        else:
            images = [base64.b64encode(data).decode("ascii")]
        payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Read this company document only for up to two authorised directors. Extract each director's full name, "
                    "designation, mobile number and email. Do not use the company name as a director. Preserve spelling and "
                    "numbers exactly. If only one director is shown, leave every director 2 field empty. Return an empty string "
                    "for details that are not clearly shown. Return only the requested JSON."
                ),
                "images": images,
            }],
            "format": COMPANY_DIRECTORS_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 220},
        }
        response = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=600)
        if not response.ok:
            raise RuntimeError(f"Private model error: {response.text}")
        parsed = json.loads(response.json()["message"]["content"])
        fields = {name: str(parsed.get(name, "") or "").strip() for name in COMPANY_DIRECTORS_FIELDS}
        return {"fields": fields, "warnings": []}
    except requests.ConnectionError as error:
        raise HTTPException(status_code=503, detail="The private document reader is not running.") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"The director document could not be read: {error}") from error


@app.post("/extract-pop-admin")
async def extract_pop_admin(
    file: UploadFile = File(...),
    unit_number: str = Form(""),
):
    data = await file.read()
    if len(data) > 20_000_000:
        raise HTTPException(status_code=400, detail="Please upload a POP Form smaller than 20 MB.")
    filename = str(file.filename or "").lower()
    is_pdf = file.content_type == "application/pdf" or filename.endswith(".pdf")
    is_image = str(file.content_type or "").startswith("image/") or filename.endswith(
        (".png", ".jpg", ".jpeg", ".webp")
    )
    if not is_pdf and not is_image:
        raise HTTPException(status_code=400, detail="Please select a PDF, PNG, JPG or WebP POP Form.")
    try:
        cached = cached_pop_admin_extraction(data)
        if cached:
            fields = cached["fields"]
            warnings = cached["warnings"]
            resolved_unit_number = fields.get("unit_number", "") or unit_number
            folder = unit_folder(resolved_unit_number)
            suffix = Path(file.filename or "pop-form.pdf").suffix or ".pdf"
            path = folder / f"POP_Form_{safe_part(resolved_unit_number, 'Unidentified')}{suffix}"
            path.write_bytes(data)
            return {
                "fields": fields,
                "warnings": warnings,
                "saved_path": str(path),
                "cached": True,
            }
        if is_pdf:
            pop = fitz.open(stream=data, filetype="pdf")
            if not pop.page_count:
                raise ValueError("The POP Form PDF has no pages.")
            page_indexes = [0] if pop.page_count == 1 else [0, pop.page_count - 1]
            images = [pop_admin_section(pop[index]) for index in page_indexes]
            approval_page = pop[pop.page_count - 1]
            rect = approval_page.rect
            approval_area = fitz.Rect(rect.x0, rect.y0 + rect.height * 0.30, rect.x1, rect.y1)
            images.append(page_png(approval_page, approval_area, zoom=2.0))
        else:
            images = [base64.b64encode(data).decode("ascii")]
        payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Read this AIRA Prospect Offer Proposal (POP) Form privately. Extract every listed purchaser name separately: purchaser 1 as customer_name, purchaser 2 as customer_name_2, and purchaser 3 as customer_name_3. Never merge or omit a completed purchaser row. Extract purchaser type; project; unit or parcel number; unit type; floor area in square feet; purchase or SPA price; approved selling price; additional revenue; repeat-buyer discount; rebate amount; and proposal date. Purchaser type must only be Individual or Company; Direct Sales and Agent describe the sales channel, not the purchaser type. "
                    "the POP or proposal reference as sale_reference; the sales personnel or "
                    "salesperson name; designation; mobile or telephone number; email; and sales "
                    "agency or company. The value beside the printed label 'Team Member Assisting' "
                    "must be split into salesperson_name and pop_assisting_member_2 when two names are joined by '&'. Do not use the person shown in the 'Introduction "
                    "By: AGENT' row as salesperson_name; that row is the external introducer. When "
                    "the AGENT row contains a person followed by a company, use only the company "
                    "portion as agent_company. Distinguish a principal brand, insurer, network or "
                    "franchise from the actual agency company: when both are printed, use the legal "
                    "agency name (for example NMS Agency) as agent_company, not the principal brand "
                    "(for example Allianz), and use the mailing address printed with that agency as "
                    "agent_address. If the AGENT row is blank, look elsewhere on the "
                    "form for an explicitly printed sales agency, realty or company name and use "
                    "that as agent_company. Extract a clearly printed agency/company mailing address "
                    "as agent_address. Treat NONE AGENT, NO AGENT, NOT APPLICABLE and N/A as no external agent and return agent_company as an empty string. Never infer a company or address from an email domain, logo style "
                    "or person's name. Preserve spelling, numbers and email exactly. Do not "
                    "use purchaser details as salesperson details. Read sale_date from the dated proposal/signature area. For pop_approval_date read only the handwritten date beside the Director of Property signature in '2. Comments/Approval'. Never use the proposal date, a printed date above that block, or a booking date for pop_approval_date. Leave it empty if unsigned or unreadable. Return all monetary and floor-area values as digits only without RM or commas, use DD/MM/YYYY for both dates, and preserve the unit number and unit type in uppercase. Return an empty string for any "
                    "field that is not clearly shown. Return only the requested JSON."
                ),
                "images": images,
            }],
            "format": POP_ADMIN_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 380},
        }
        response = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=600)
        if not response.ok:
            raise RuntimeError(f"Private model error: {response.text}")
        parsed = json.loads(response.json()["message"]["content"])
        fields = {name: str(parsed.get(name, "") or "").strip() for name in POP_ADMIN_FIELDS}
        fields = split_pop_purchaser_rows(fields)
        # The internal salesperson is always the value beside Team Member
        # Assisting. Verify that single row independently so the external
        # introducer in the AGENT row cannot be mistaken for SPSB personnel.
        salesperson_payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Read only the value inside the box beside the printed label "
                    "'Team Member Assisting' on this AIRA POP Form. The only valid "
                    "internal salespeople are Madihah Hassan and Felicia Low. When both are shown, "
                    "return the first name in salesperson_name and the second name in pop_assisting_member_2. "
                    "Return an empty second field when only one is shown. Do not use any name from Introduction "
                    "By: AGENT, purchaser, approver or signature rows. Return an empty "
                    "string if neither valid name is visibly present. Return only JSON."
                ),
                "images": [images[0]],
            }],
            "format": POP_SALESPERSON_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 2048, "num_predict": 80},
        }
        salesperson = ""
        second_salesperson = ""
        try:
            checked = structured_model_response(
                salesperson_payload, timeout=300, retry_num_predict=120
            )
            salesperson = canonical_salesperson(checked.get("salesperson_name", ""))
            second_salesperson = canonical_salesperson(checked.get("pop_assisting_member_2", ""))
        except (KeyError, TypeError, ValueError, RuntimeError):
            salesperson = ""
        # Also accept the broad pass only when it resolves to the same strict
        # two-person allowlist. Never retain an agent or purchaser as staff.
        fields["salesperson_name"] = salesperson or canonical_salesperson(
            fields.get("salesperson_name", "")
        )
        fields["pop_assisting_member_2"] = second_salesperson
        fields["agent_company"] = normalize_agent_company(fields["agent_company"])
        resolved_unit_number = fields.get("unit_number", "") or unit_number
        folder = unit_folder(resolved_unit_number)
        suffix = Path(file.filename or "pop-form.pdf").suffix or ".pdf"
        path = folder / f"POP_Form_{safe_part(resolved_unit_number, 'Unidentified')}{suffix}"
        path.write_bytes(data)
        warnings = [] if fields["salesperson_name"] else [
            "Team Member Assisting could not be confirmed as Madihah Hassan or Felicia Low."
        ]
        save_cached_pop_admin_extraction(data, fields, warnings)
        return {"fields": fields, "warnings": warnings, "saved_path": str(path), "cached": False}
    except requests.ConnectionError as error:
        raise HTTPException(status_code=503, detail="The private handwriting model is not running.") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"The POP Form could not be read: {error}") from error


@app.post("/extract-namecard-admin")
async def extract_namecard_admin(
    file: UploadFile = File(...),
    unit_number: str = Form(""),
    expected_company: str = Form(""),
):
    data = await file.read()
    if len(data) > 20_000_000:
        raise HTTPException(status_code=400, detail="Please upload a namecard smaller than 20 MB.")
    filename = str(file.filename or "").lower()
    is_pdf = file.content_type == "application/pdf" or filename.endswith(".pdf")
    is_image = str(file.content_type or "").startswith("image/") or filename.endswith(
        (".png", ".jpg", ".jpeg", ".webp")
    )
    if not is_pdf and not is_image:
        raise HTTPException(status_code=400, detail="Please select a PDF, PNG, JPG or WebP namecard.")
    try:
        cached = cached_namecard_extraction(data, expected_company)
        if cached:
            folder = unit_folder(unit_number)
            suffix = Path(file.filename or "namecard.jpg").suffix or ".jpg"
            path = folder / f"Namecard_{safe_part(unit_number, 'Unidentified')}{suffix}"
            if not path.exists():
                path.write_bytes(data)
            return {"fields": cached, "warnings": [], "saved_path": str(path), "cached": True}
        if is_pdf:
            card = fitz.open(stream=data, filetype="pdf")
            if not card.page_count:
                raise ValueError("The namecard PDF has no pages.")
            images = [page_png(card[index], zoom=1.5) for index in range(min(card.page_count, 2))]
        else:
            images = [base64.b64encode(data).decode("ascii")]
        company_rule = (
            f'The POP currently states "{expected_company}", but this may be a principal brand rather than the agency. '
            "If the image contains several namecards, select the single internally consistent card "
            "associated with that principal or agency. When the card prints both a principal brand, "
            "insurer, network or franchise and a separate legal agency name, return the legal agency "
            "name as agent_company and its printed mailing address as agent_address. For example, "
            "Allianz is the principal brand while NMS Agency is the agency company. Never combine a "
            "person from one card with the company or address from another card. "
            if expected_company.strip() else
            "If the image contains several namecards, extract only one internally consistent card and "
            "never combine a person from one card with the company or address from another card. "
        )
        payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Read this real-estate agent namecard privately. " + company_rule +
                    "Extract the person's name as "
                    "agent_name, job title as agent_designation, mobile or telephone "
                    "number as agent_mobile, email as agent_email, and the printed "
                    "agency or company name as agent_company and its printed mailing address as "
                    "agent_address. Only return agent_company or agent_address when that detail is "
                    "visibly printed on the card; do not infer it from the "
                    "email domain, logo style, person's name, or other context. Leave "
                    "Preserve spelling, capitalization, phone numbers and "
                    "email exactly. Return an empty string for anything not clearly shown. Return "
                    "only the requested JSON."
                ),
                "images": images,
            }],
            "format": AGENT_CARD_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 300},
        }
        response = requests.post("http://127.0.0.1:11434/api/chat", json=payload, timeout=600)
        if not response.ok:
            raise RuntimeError(f"Private model error: {response.text}")
        parsed = json.loads(response.json()["message"]["content"])
        fields = {name: str(parsed.get(name, "") or "").strip() for name in AGENT_CARD_FIELDS}
        pop_agency = normalize_agent_company(expected_company)
        if pop_agency and re.search(r"\b(?:agency|realty|properties|sdn\.?|bhd\.?)\b", pop_agency, re.IGNORECASE):
            fields["agent_company"] = pop_agency
        save_cached_namecard_extraction(data, expected_company, fields)
        folder = unit_folder(unit_number)
        suffix = Path(file.filename or "namecard.jpg").suffix or ".jpg"
        path = folder / f"Namecard_{safe_part(unit_number, 'Unidentified')}{suffix}"
        path.write_bytes(data)
        return {"fields": fields, "warnings": [], "saved_path": str(path), "cached": False}
    except requests.ConnectionError as error:
        raise HTTPException(status_code=503, detail="The private handwriting model is not running.") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"The namecard could not be read: {error}") from error


@app.post("/extract")
async def extract(file: UploadFile = File(...)):
    is_pdf = file.content_type == "application/pdf" or str(file.filename or "").lower().endswith(".pdf")
    if not is_pdf:
        raise HTTPException(status_code=400, detail="Please select a PDF Booking Form.")
    data = await file.read()
    if len(data) > 20_000_000:
        raise HTTPException(status_code=400, detail="Please upload a PDF smaller than 20 MB.")
    try:
        cached = cached_extraction(data)
        if cached:
            fields = cached["fields"]
            warnings = cached["warnings"]
            unit = safe_part(fields.get("unit_number", ""), "") or f"Unidentified_{datetime.now():%Y%m%d-%H%M%S}"
            output_dir = unit_folder(unit)
            saved = output_dir / f"Booking_{unit}.pdf"
            saved.write_bytes(data)
            return {"fields": fields, "warnings": warnings, "saved_path": str(saved), "cached": True}
        pdf = fitz.open(stream=data, filetype="pdf")
        if not pdf.page_count:
            raise ValueError("The PDF has no pages.")
        # The approved Booking Form appendix is page 5. Supporting documents,
        # such as parking plans and acknowledgements, may be appended after it.
        # Reading the physical final PDF page would therefore miss every
        # purchaser and property field in those combined files. Shorter legacy
        # forms still fall back to their final page.
        appendix_index = 4 if pdf.page_count >= 5 else pdf.page_count - 1
        if pdf.page_count >= 5:
            images = [
                booking_cover_section(pdf[0]),
                appendix_property_section(pdf[appendix_index]),
                appendix_purchaser_section(pdf[appendix_index]),
            ]
        else:
            images = page_sections(pdf[appendix_index], 1.7)
        payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{"role": "user", "content": PROMPT, "images": images}],
            "format": SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            # Handwritten multi-page forms can make the vision model use more
            # output tokens than the compact schema normally needs. Leave
            # enough context and response room so its JSON is not cut off.
            "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 2600},
        }
        parsed = structured_model_response(payload, timeout=900, retry_num_predict=4096)
        source = parsed.get("fields", {})
        fields = {name: str(source.get(name, "") or "").strip() for name in FIELD_NAMES}
        warnings = [str(item) for item in parsed.get("warnings", []) if str(item).strip()]
        # Purchaser names and identity numbers are business-critical and the
        # broad multi-page read can overlook a later handwritten row. Read
        # the numbered 1/2/3 rows on the cover independently, then use those
        # values to complete (not erase) the broad extraction.
        purchaser_payload = {
            "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
            "messages": [{
                "role": "user",
                "content": (
                    "Inspect only the three numbered handwritten rows under Purchaser's Name "
                    "and the matching three numbered rows under Purchaser's NRIC / Passport / "
                    "Company No. Read row 1 into customer_name and customer_ic. Read row 2 "
                    "into customer_name_2 and customer_ic_2. Read row 3 into customer_name_3 "
                    "and customer_ic_3. Any visibly completed row must never be merged into "
                    "another purchaser or omitted. Preserve spelling, "
                    "letters, digits and hyphens exactly. Ignore the address and all printed "
                    "labels. Return an empty string only for a genuinely blank row. Return "
                    "only the requested JSON."
                ),
                "images": [booking_cover_section(pdf[0])],
            }],
            "format": PURCHASER_IDENTITY_SCHEMA,
            "stream": False,
            "keep_alive": "30m",
            "options": {"temperature": 0, "num_ctx": 3072, "num_predict": 300},
        }
        try:
            purchaser_rows = structured_model_response(
                purchaser_payload, timeout=300, retry_num_predict=500
            )
            for key in ("customer_name", "customer_ic", "customer_name_2", "customer_ic_2", "customer_name_3", "customer_ic_3"):
                focused_value = str(purchaser_rows.get(key, "") or "").strip()
                if focused_value:
                    fields[key] = focused_value
        except (KeyError, TypeError, ValueError, RuntimeError, requests.RequestException):
            warnings.append("The numbered purchaser rows need manual review.")
        # A compact model can still stop after row 2 even when row 3 is clearly
        # completed. If that happens, perform a dedicated read of only the
        # third numbered row on the cover and the third particulars row in the
        # appendix. The appendix supplies TIN, nationality, sex and race while
        # the cover supplies the matching identity number.
        third_required = ("customer_name_3", "customer_ic_3")
        if any(fields.get(key, "").strip() for key in third_required) and not all(
            fields.get(key, "").strip() for key in third_required
        ):
            third_payload = {
                "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                "messages": [{
                    "role": "user",
                    "content": (
                        "This Booking Form has numbered purchaser rows. Read ONLY purchaser row 3. "
                        "On the cover, copy the handwritten third purchaser name and the matching "
                        "third NRIC/passport number. In the Purchaser's Particulars appendix, copy "
                        "the third handwritten row's name, TIN, nationality, sex, race and occupation. "
                        "Use the cover and appendix together for the same person. Do not return row 1 "
                        "or row 2 and do not merge names. Infer salutation only from the sex: M means Mr "
                        "and F means Ms. Return an empty string only when the third row is genuinely blank. "
                        "Return only the requested JSON."
                    ),
                    "images": [
                        booking_cover_section(pdf[0]),
                        appendix_purchaser_section(pdf[appendix_index]),
                    ],
                }],
                "format": THIRD_PURCHASER_SCHEMA,
                "stream": False,
                "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 320},
            }
            try:
                third = structured_model_response(
                    third_payload, timeout=300, retry_num_predict=500
                )
                for key in THIRD_PURCHASER_SCHEMA["properties"]:
                    value = str(third.get(key, "") or "").strip()
                    if value:
                        fields[key] = value
            except (KeyError, TypeError, ValueError, RuntimeError, requests.RequestException):
                warnings.append("Purchaser 3 needs manual review.")
        # TIN, nationality, sex and race are printed as aligned columns in the
        # page-5 Purchaser's Particulars table. Read that table independently
        # whenever the broad form pass misses a TIN; do not infer these values
        # from the cover page or identity number.
        populated_rows = [
            suffix for suffix in ("", "_2", "_3")
            if not suffix or any(fields.get(key + suffix, "").strip() for key in ("customer_name", "customer_ic"))
        ]
        tin_keys = ("customer_tin" + suffix for suffix in populated_rows)
        if any(not fields.get(key, "").strip() for key in tin_keys):
            particulars_payload = {
                "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                "messages": [{
                    "role": "user",
                    "content": (
                        "Read only the completed handwritten purchaser rows in this page-5 "
                        "Purchaser's Particulars table. Row 1 maps to fields without a suffix, "
                        "row 2 to suffix _2, and row 3 to suffix _3. For each row copy the "
                        "purchaser name, TIN number, nationality, sex and race from their exact "
                        "printed columns. M'sian means Malaysian nationality. Malay belongs in "
                        "race, never nationality. Preserve every TIN digit exactly. Do not read "
                        "NRIC numbers from another section. Return only the requested JSON."
                    ),
                    "images": [appendix_purchaser_section(pdf[appendix_index])],
                }],
                "format": PURCHASER_PARTICULARS_SCHEMA,
                "stream": False,
                "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 420},
            }
            try:
                particulars = structured_model_response(
                    particulars_payload, timeout=300, retry_num_predict=600
                )
                for key in PURCHASER_PARTICULARS_SCHEMA["properties"]:
                    value = str(particulars.get(key, "") or "").strip()
                    if value:
                        fields[key] = value
            except (KeyError, TypeError, ValueError, RuntimeError, requests.RequestException):
                warnings.append("The page-5 purchaser TIN particulars need manual review.")
        # Price is too important to accept from the broad whole-form reading.
        # Verify only the actual Purchase Price row. A blank box must remain
        # blank; it must never inherit a previous sale or a model guess.
        if pdf.page_count >= 5:
            price_payload = {
                "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                "messages": [{
                    "role": "user",
                    "content": (
                        "Inspect only the complete horizontal row beside the printed label "
                        "'Purchase Price' in this Property Details table. Set is_filled to true "
                        "when a handwritten amount appears on that row after the printed RM, "
                        "including handwriting extending across the row rather than staying in "
                        "a small box. For example, RM followed by handwritten 3,270,000.00 means "
                        "purchase_price 3270000.00. If the entire Purchase Price row "
                        "is blank, crossed out, unreadable, or the number appears elsewhere, set "
                        "is_filled to false and purchase_price to an empty string. Do not infer, "
                        "calculate, copy a prior example, or use printed text. When filled, return "
                        "digits only without RM or commas. Return only the requested JSON."
                    ),
                    "images": [appendix_price_section(pdf[appendix_index])],
                }],
                "format": PRICE_SCHEMA,
                "stream": False,
                "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 3072, "num_predict": 100},
            }
            verified_price = ""
            for price_image in (appendix_price_section, appendix_property_section):
                price_payload["messages"][0]["images"] = [price_image(pdf[appendix_index])]
                try:
                    price_check = structured_model_response(price_payload, timeout=180)
                    if price_check.get("is_filled") is True:
                        amount = re.sub(r"(?i)^RM\s*", "", str(price_check.get("purchase_price") or "").strip()).replace(",", "")
                        if re.fullmatch(r"\d+(?:\.\d{1,2})?", amount) and float(amount) > 0:
                            verified_price = amount
                            break
                except (KeyError, TypeError, ValueError, RuntimeError, requests.RequestException):
                    continue
            fields["purchase_price"] = verified_price
            if not verified_price:
                warnings.append("Please check the Purchase Price on the Booking Form and enter it if the reader missed it.")
        if pdf.page_count >= 5 and fields.get("purchaser_type", "").strip().lower() == "company":
            director_payload = {
                "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                "messages": [{
                    "role": "user",
                    "content": (
                        "Read only the handwritten company director line in this Purchaser's "
                        "Particulars table. It begins with DIRECTOR or DIRECTOR'S in the purchaser "
                        "name column. Return the complete person's name after that label as "
                        "director_name, plus the nationality and sex written across the same row. "
                        "Do not use the company name or the shorter Contact Person row. Return an "
                        "empty string only if the director line itself is absent. Return only JSON."
                    ),
                    "images": [appendix_purchaser_section(pdf[appendix_index])],
                }],
                "format": DIRECTOR_SCHEMA,
                "stream": False,
                "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 3072, "num_predict": 180},
            }
            try:
                director_result = requests.post(
                    "http://127.0.0.1:11434/api/chat", json=director_payload, timeout=300
                )
            except requests.RequestException:
                director_result = None
            if director_result is not None and director_result.ok:
                try:
                    director = json.loads(director_result.json()["message"]["content"])
                    director_name = str(director.get("director_name", "") or "").strip()
                    if director_name:
                        fields["contact_person"] = director_name
                    director_nationality = str(director.get("director_nationality", "") or "").strip()
                    director_sex = str(director.get("director_sex", "") or "").strip()
                    if director_nationality:
                        fields["customer_nationality"] = director_nationality
                    if director_sex:
                        fields["customer_sex"] = director_sex
                    fields["customer_occupation"] = "Company Director"
                except (KeyError, TypeError, ValueError):
                    warnings.append("The company director line could not be read automatically; review the director/contact fields.")
        fields = assign_contact_to_matching_purchaser(fields)
        fields = apply_inferred_salutations(fields)
        if not fields.get("unit_number"):
            # Parcel No. is a small handwritten value inside the Property line
            # on page 1. If the broad form read misses it, retry only that
            # enlarged region with an explicit mapping to unit_number.
            unit_payload = {
                "model": os.getenv("BOOKING_OCR_MODEL", "qwen2.5vl:3b"),
                "messages": [{
                    "role": "user",
                    "content": (
                        "Read the handwritten Parcel No. inside the Property line of this "
                        "Aira Booking Form. Return it exactly as written, including letters "
                        "and hyphens (for example A-15-03). Parcel No. means unit_number. "
                        "Do not return the Tower value or any printed text. If blank or "
                        "unreadable, return an empty string. Return only the requested JSON."
                    ),
                    "images": [property_section(pdf[0])],
                }],
                "format": UNIT_SCHEMA,
                "stream": False,
                "keep_alive": "30m",
                "options": {"temperature": 0, "num_ctx": 3072, "num_predict": 120},
            }
            try:
                unit_result = requests.post(
                    "http://127.0.0.1:11434/api/chat", json=unit_payload, timeout=300
                )
            except requests.RequestException:
                unit_result = None
            if unit_result is not None and unit_result.ok:
                unit_parsed = json.loads(unit_result.json()["message"]["content"])
                fields["unit_number"] = str(unit_parsed.get("unit_number", "") or "").strip()
        unit = safe_part(fields.get("unit_number", ""), "")
        if not unit:
            unit = f"Unidentified_{datetime.now():%Y%m%d-%H%M%S}"
            warnings.append("Unit number could not be read; the local PDF was saved with an Unidentified filename.")
        output_dir = unit_folder(unit)
        path = output_dir / f"Booking_{unit}.pdf"
        path.write_bytes(data)
        save_cached_extraction(data, fields, warnings)
        return {"fields": fields, "warnings": warnings, "saved_path": str(path), "cached": False}
    except requests.ConnectionError as error:
        raise HTTPException(status_code=503, detail="The private handwriting model is not running.") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail=f"The Booking Form could not be read: {error}") from error

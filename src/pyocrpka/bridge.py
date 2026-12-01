"""Electron 本地协议。每行一条 JSON，诊断写入 stderr。"""
from dataclasses import asdict
from datetime import date
from decimal import Decimal
import json
import os
from pathlib import Path
import sys

from .models import AppError, Invoice, Item, Submission, ValidationError, number, parse_date
from .paths import OUTPUT_DIR

INVOICE_TEXT = ("number", "code", "check_last6", "source", "source_digest")
INVOICE_NUMBERS = ("total", "net_total", "tax_total")
ITEM_TEXT = ("name", "specification", "unit", "tax_rate")
ITEM_NUMBERS = ("quantity", "unit_price", "net_amount", "tax")


def encode(value):
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, date):
        return value.isoformat()
    raise TypeError(type(value).__name__)


def read_invoice(data):
    fields = {key: (data.get(key) or "").strip() for key in INVOICE_TEXT}
    fields.update({key: number(data.get(key) or "", key) for key in INVOICE_NUMBERS})
    items = []
    for index, row in enumerate(data.get("items", ()), 1):
        values = {key: (row.get(key) or "").strip() for key in ITEM_TEXT}
        values.update({key: number(row.get(key) or "", f"第 {index} 行{key}") for key in ITEM_NUMBERS})
        if any(value not in ("", None) for value in values.values()):
            items.append(Item(**values))
    return Invoice(**fields, issued_on=parse_date(data.get("issued_on") or ""), items=items,
                   candidates=data.get("candidates", []), notices=data.get("notices", []))


def read_submission(data):
    return Submission(
        name=data["name"].strip(), payment=data["payment"].strip(), category=data["category"],
        invoice_pdf=Path(data["invoice_pdf"]) if data["invoice_pdf"] else None,
        verification_png=Path(data["verification_png"]) if data["verification_png"] else None,
        payments=[Path(path) for path in data["payments"]],
        photos=[Path(path) for path in data["photos"]],
        purchase_link=data["purchase_link"].strip(),
    )


def dispatch(method, params, progress, engine, output_dir):
    if method == "recognize":
        from .recognition import recognize_invoice
        progress({"phase": "recognizing"})
        invoice = recognize_invoice(Path(params["invoice_pdf"]), engine)
        if not (invoice.number or invoice.candidates or invoice.issued_on or invoice.total is not None
                or invoice.items or invoice.code or invoice.check_last6):
            raise AppError(next(iter(invoice.notices), "未识别到发票字段，请确认材料或手动填写"))
        return asdict(invoice)
    if method == "generate":
        from .output import generate
        if params["warnings_confirmed"] is not True:
            raise AppError("请先确认发票识别结果")
        progress({"phase": "generating"})
        result = generate(read_submission(params["submission"]), read_invoice(params["invoice"]),
                          warnings_confirmed=True, output_dir=output_dir)
        return {"output_directory": str(result)}
    if method == "send_mail":
        from .mail import send_zips
        return send_zips(params["sender"].strip(), params["recipient"].strip(), params["authorization"],
                         params["attachments"], progress, params["provider"])
    raise AppError("未知操作")


def serve():
    # 将 Python 和本地库的 stdout 一并改到 stderr，保留独立协议文件描述符。
    protocol = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", newline="\n")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdin.reconfigure(encoding="utf-8")
    from .ocr import LocalOCR
    engine = LocalOCR()
    override = os.environ.get("PKAOCR_OUTPUT_DIR")
    output_dir = Path(override) if override else OUTPUT_DIR
    if not output_dir.is_absolute():
        raise AppError("PKAOCR_OUTPUT_DIR 必须是绝对路径")

    def emit(event):
        print(json.dumps(event, ensure_ascii=False, default=encode), file=protocol, flush=True)

    with protocol:
        emit({"event": "ready"})
        for line in sys.stdin:
            request_id = None
            try:
                request = json.loads(line)
                request_id = request["id"]
                def progress(update):
                    emit({"id": request_id, "event": "progress", "progress": update})
                result = dispatch(request["method"], request["params"], progress, engine, output_dir)
                emit({"id": request_id, "ok": True, "result": result})
            except ValidationError as error:
                emit({"id": request_id, "ok": False, "error": {"message": str(error), "fields": error.errors}})
            except AppError as error:
                emit({"id": request_id, "ok": False, "error": {"message": str(error)}})
            except Exception as error:
                print(f"PKAOCR 本地任务异常：{type(error).__name__}", file=sys.stderr)
                emit({"id": request_id, "ok": False, "error": {"message": "本地任务失败，请检查输入和运行环境"}})
            finally:
                # 不在两次操作之间持有邮件请求或其授权码。
                request = None
                line = ""

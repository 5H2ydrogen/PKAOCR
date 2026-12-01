"""EmailIO 发信规则。账户和授权码仅用于本次 SMTP 会话。"""
from email.message import EmailMessage
from pathlib import Path
import re
import smtplib
import ssl

from .models import AppError

SMTP_SERVERS = {"163邮箱": "smtp.163.com", "Gmail": "smtp.gmail.com", "QQ邮箱": "smtp.qq.com"}
SERVICE_CHOICES = ("自动识别", *SMTP_SERVERS)


def mail_service(sender: str, selection: str = "自动识别") -> str:
    if selection not in SERVICE_CHOICES:
        raise AppError("请选择有效的邮箱服务")
    if selection != "自动识别":
        return selection
    domain = sender.rsplit("@", 1)[-1].lower()
    if domain in ("gmail.com", "googlemail.com"):
        return "Gmail"
    if domain in ("qq.com", "foxmail.com"):
        return "QQ邮箱"
    return "163邮箱"


def send_zips(sender, recipient, auth_code, paths, on_progress, service="自动识别"):
    """按顺序逐封发送，进度只在 SMTP 确认后计入成功。"""
    if not all(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", address) for address in (sender, recipient)):
        raise AppError("请填写有效的发件邮箱和收件邮箱")
    selected = mail_service(sender, service)
    auth_code = "".join(auth_code.split()) if selected == "Gmail" else auth_code.strip()
    if not auth_code:
        raise AppError("请填写邮箱授权码")
    paths = list(dict.fromkeys(Path(path).resolve() for path in paths))
    if not paths or any(path.suffix.lower() != ".zip" for path in paths):
        raise AppError("请添加 ZIP 附件")

    sent = 0
    error = None
    uncertain = False
    try:
        with smtplib.SMTP_SSL(
            SMTP_SERVERS[selected], 465, context=ssl.create_default_context(), timeout=20
        ) as server:
            server.login(sender, auth_code)
            for path in paths:
                try:
                    attachment = path.read_bytes()
                except OSError:
                    error = "无法读取下一封邮件的 ZIP，请检查文件是否已移动或删除"
                    break
                message = EmailMessage()
                message["From"] = sender
                message["To"] = recipient
                message["Subject"] = path.name
                message.set_content("")
                message.add_attachment(attachment, maintype="application", subtype="zip", filename=path.name)
                on_progress({"phase": "sending", "sent": sent, "total": len(paths)})
                try:
                    if server.send_message(message):
                        error = "邮箱服务器拒绝了收件地址，请核对后重试"
                        break
                except (smtplib.SMTPResponseException, smtplib.SMTPRecipientsRefused):
                    error = "邮箱服务器拒绝了这封邮件，请检查地址或附件后重试"
                    break
                except (OSError, smtplib.SMTPException):
                    error = "发送时连接中断，无法确认这一封是否送达"
                    uncertain = True
                    break
                sent += 1
                on_progress({"phase": "sent", "sent": sent, "total": len(paths), "filename": path.name})
    except smtplib.SMTPAuthenticationError:
        error = "邮箱认证失败，请核对发件邮箱、邮箱服务和授权码"
    except (OSError, smtplib.SMTPException):
        if sent < len(paths) and error is None:
            error = "无法连接邮箱服务器，请检查网络、邮箱服务或证书"
    return {"sent": sent, "total": len(paths), "uncertain": uncertain, "error": error}

import asyncio
import io
import logging
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, TemplateNotFound

from app.utils.gmail_oauth import send_email_async as _gmail_send

logger = logging.getLogger(__name__)

TEMPLATES_DIR = Path(__file__).resolve().parent.parent / "templates" / "emails"


class EmailTool:

    def __init__(self):
        self._jinja = Environment(
            loader=FileSystemLoader(str(TEMPLATES_DIR)),
            autoescape=True,
        )

    # ------------------------------------------------------------------
    # Core send
    # ------------------------------------------------------------------

    async def send_email(
        self,
        to_email: str,
        subject: str,
        template_name: str,
        context_dict: dict,
        attachments: list[dict] | None = None,
    ) -> bool:
        """
        Render *template_name* with *context_dict* and deliver via Gmail OAuth API.
        Retries once on failure.
        attachments: list of {"filename": str, "data": bytes}
        """
        try:
            html_body = self._render(template_name, context_dict)
        except TemplateNotFound:
            logger.error("Email template not found: %s", template_name)
            return False

        for attempt in (1, 2):
            try:
                await _gmail_send(
                    to_email=to_email,
                    subject=subject,
                    body=html_body,
                    html=True,
                    attachments=attachments or [],
                )
                return True
            except Exception as exc:
                logger.warning("Gmail send attempt %d failed: %s", attempt, exc)
                if attempt == 1:
                    await asyncio.sleep(2)

        logger.error("Failed to send email to %s after 2 attempts", to_email)
        return False

    # ------------------------------------------------------------------
    # Convenience methods
    # ------------------------------------------------------------------

    async def send_teacher_approval(self, teacher_email: str, teacher_name: str) -> bool:
        return await self.send_email(
            to_email=teacher_email,
            subject="Your Teacher Account Has Been Approved",
            template_name="teacher_approval.html",
            context_dict={"teacher_name": teacher_name},
        )

    async def send_teacher_rejection(self, teacher_email: str, reason: str) -> bool:
        return await self.send_email(
            to_email=teacher_email,
            subject="Update on Your Teacher Account Application",
            template_name="teacher_rejection.html",
            context_dict={"reason": reason},
        )

    async def send_student_credentials(
        self, teacher_email: str, students_list: list[dict]
    ) -> bool:
        """
        Email teacher a list of student credentials and attach a PDF summary.
        students_list: [{"full_name": str, "roll_no": str, "password": str}, ...]
        """
        pdf_bytes = self._build_credentials_pdf(students_list)
        return await self.send_email(
            to_email=teacher_email,
            subject="Student Account Credentials",
            template_name="student_credentials.html",
            context_dict={"students": students_list, "total": len(students_list)},
            attachments=[{"filename": "student_credentials.pdf", "data": pdf_bytes}],
        )

    async def send_welcome_school(
        self, admin_email: str, school_name: str, school_code: str
    ) -> bool:
        return await self.send_email(
            to_email=admin_email,
            subject=f"Welcome to EduLMS — {school_name}",
            template_name="welcome_school.html",
            context_dict={"school_name": school_name, "school_code": school_code},
        )

    # ------------------------------------------------------------------
    # Internals
    # ------------------------------------------------------------------

    def _render(self, template_name: str, context: dict) -> str:
        tmpl = self._jinja.get_template(template_name)
        return tmpl.render(**context)

    @staticmethod
    def _build_credentials_pdf(students: list[dict]) -> bytes:
        """Generate a simple PDF of student credentials using reportlab."""
        try:
            from reportlab.lib.pagesizes import A4
            from reportlab.pdfgen import canvas as rl_canvas

            buf = io.BytesIO()
            c = rl_canvas.Canvas(buf, pagesize=A4)
            width, height = A4
            y = height - 50

            c.setFont("Helvetica-Bold", 14)
            c.drawString(50, y, "Student Login Credentials")
            y -= 30

            c.setFont("Helvetica", 10)
            headers = ("Full Name", "Roll No", "Password")
            col_x = (50, 250, 400)
            for header, x in zip(headers, col_x):
                c.drawString(x, y, header)
            y -= 5
            c.line(50, y, width - 50, y)
            y -= 15

            for stu in students:
                if y < 60:
                    c.showPage()
                    y = height - 50
                c.drawString(col_x[0], y, str(stu.get("full_name", "")))
                c.drawString(col_x[1], y, str(stu.get("roll_no", "")))
                c.drawString(col_x[2], y, str(stu.get("password", "")))
                y -= 18

            c.save()
            return buf.getvalue()

        except ImportError:
            # reportlab not installed — return a plain-text PDF placeholder
            return b"%PDF-1.4 placeholder - install reportlab for real PDF output"

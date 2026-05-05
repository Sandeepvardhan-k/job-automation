"""
automation/form_filler.py
Dynamic form detection and auto-fill engine.
Maps detected fields to stored user profile data.
Handles text, dropdowns, checkboxes, file uploads, and AI-generated answers.
"""
import asyncio
from typing import Dict, List, Optional, Any
from loguru import logger
from automation.browser_engine import BrowserEngine
from ai.llm_service import detect_form_field_intent, batch_generate_answers


# ────────────────────────────────────────────────────────────
# Static field mapping (label → profile key)
# ────────────────────────────────────────────────────────────

FIELD_KEYWORD_MAP = {
    # Personal
    "full name": "full_name",
    "your name": "full_name",
    "name": "full_name",
    "first name": "first_name",
    "last name": "last_name",
    "email": "email",
    "email address": "email",
    "phone": "phone",
    "mobile": "phone",
    "telephone": "phone",
    "address": "location",
    "city": "city",
    "location": "location",
    "country": "country",
    # Professional links
    "linkedin": "linkedin_url",
    "github": "github_url",
    "portfolio": "portfolio_url",
    "website": "portfolio_url",
    # Experience
    "years of experience": "years_experience",
    "experience": "years_experience",
    "current role": "current_title",
    "current position": "current_title",
    "current company": "current_company",
    "current employer": "current_company",
    "notice period": "notice_period",
    "expected salary": "salary_expectation",
    "desired salary": "salary_expectation",
    # Education
    "degree": "education_degree",
    "qualification": "education_degree",
    "university": "education_institution",
    "college": "education_institution",
    "school": "education_institution",
    # Work auth
    "authorized to work": "work_authorization",
    "visa": "work_authorization",
    "work authorization": "work_authorization",
    "sponsorship": "sponsorship_required",
    # Application
    "cover letter": "cover_letter",
    "resume": "resume_file",
    "cv": "resume_file",
    "upload resume": "resume_file",
    "attach resume": "resume_file",
}

# Pre-defined answers for common yes/no questions
COMMON_ANSWERS = {
    "work_authorization": "Yes",
    "sponsorship_required": "No",
    "notice_period": "30 days",
    "salary_expectation": "Negotiable",
    "current_title": "",  # Will be filled from profile
}


class FormFiller:
    def __init__(self, browser: BrowserEngine):
        self.browser = browser

    def _build_user_data(self, profile: Dict, job_info: Dict = None) -> Dict:
        """Build a flat user data dictionary for field mapping."""
        exp = profile.get("experience", [{}])
        latest_exp = exp[0] if exp else {}
        edu = profile.get("education", [{}])
        latest_edu = edu[0] if edu else {}

        name_parts = (profile.get("full_name") or "").split(" ", 1)

        return {
            "full_name": profile.get("full_name", ""),
            "first_name": name_parts[0] if name_parts else "",
            "last_name": name_parts[1] if len(name_parts) > 1 else "",
            "email": profile.get("email", ""),
            "phone": profile.get("phone", ""),
            "location": profile.get("location", ""),
            "city": (profile.get("location") or "").split(",")[0].strip(),
            "country": "India",  # Default; customize per user
            "linkedin_url": profile.get("linkedin_url", ""),
            "github_url": profile.get("github_url", ""),
            "portfolio_url": profile.get("portfolio_url", ""),
            "years_experience": str(int(profile.get("years_experience", 0))),
            "current_title": latest_exp.get("title", profile.get("headline", "")),
            "current_company": latest_exp.get("company", ""),
            "education_degree": latest_edu.get("degree", ""),
            "education_institution": latest_edu.get("institution", ""),
            "summary": profile.get("summary", ""),
            "skills": ", ".join(profile.get("skills", [])[:10]),
            "cover_letter": job_info.get("cover_letter", "") if job_info else "",
            "resume_file": profile.get("resume_path", ""),
            "work_authorization": "Yes",
            "sponsorship_required": "No",
            "notice_period": "30 days",
            "salary_expectation": "Negotiable",
        }

    def _resolve_field_key(self, label: str) -> Optional[str]:
        """Match a form field label to a user data key."""
        label_lower = label.lower().strip()
        # Direct match
        if label_lower in FIELD_KEYWORD_MAP:
            return FIELD_KEYWORD_MAP[label_lower]
        # Partial match
        for keyword, key in FIELD_KEYWORD_MAP.items():
            if keyword in label_lower:
                return key
        return None

    async def _resolve_unknown_field(self, label: str, placeholder: str) -> Optional[str]:
        """Use AI to resolve ambiguous field labels."""
        try:
            result = await detect_form_field_intent(label, placeholder)
            return result if result != "other" else None
        except Exception:
            return None

    async def fill_form(
        self,
        page: Any,
        profile: Dict,
        job_info: Dict,
        ai_answers: Optional[Dict[str, str]] = None,
        resume_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Detect all form fields and fill them using user profile data.
        Returns a report of what was filled.
        """
        user_data = self._build_user_data(profile, job_info)
        if resume_path:
            user_data["resume_file"] = resume_path

        report = {"filled": [], "skipped": [], "ai_answered": [], "errors": []}

        # Get all form fields
        fields = await self.browser.get_all_form_fields(page)
        logger.info(f"Detected {len(fields)} form fields")

        for field in fields:
            label = field.get("label", "")
            selector = field.get("selector")
            field_type = field.get("type", "text")
            field_tag = field.get("tag", "input")

            if not selector:
                continue

            try:
                # Resolve what data this field needs
                data_key = self._resolve_field_key(label)
                if not data_key:
                    # Try AI resolution for unknown fields
                    data_key = await self._resolve_unknown_field(label, field.get("name", ""))

                if data_key == "resume_file":
                    # File upload
                    if user_data.get("resume_file"):
                        await self.browser.handle_file_upload(page, selector, user_data["resume_file"])
                        report["filled"].append(f"resume → {selector}")
                    continue

                if data_key == "cover_letter":
                    value = user_data.get("cover_letter", "")
                    if value:
                        await _fill_text_field(page, selector, value, field_tag, field_type)
                        report["filled"].append(f"cover_letter → {selector}")
                    continue

                # Check if this is an AI-answered question
                if ai_answers and label in ai_answers:
                    value = ai_answers[label]
                    await _fill_text_field(page, selector, value, field_tag, field_type)
                    report["ai_answered"].append(label[:50])
                    continue

                if data_key and data_key in user_data:
                    value = user_data[data_key]
                    if not value:
                        report["skipped"].append(f"{label} (empty)")
                        continue

                    if field_tag == "select":
                        await self.browser.select_option(page, selector, str(value))
                    elif field_type == "checkbox":
                        if value.lower() in ("yes", "true", "1"):
                            await page.check(selector)
                    else:
                        await _fill_text_field(page, selector, str(value), field_tag, field_type)

                    report["filled"].append(f"{data_key} → {selector}")
                    await asyncio.sleep(0.2)  # Human-like pause
                else:
                    report["skipped"].append(f"{label or selector} (unmapped)")

            except Exception as e:
                report["errors"].append(f"{label}: {e}")
                logger.error(f"Error filling field '{label}': {e}")

        logger.info(
            f"Form fill complete: {len(report['filled'])} filled, "
            f"{len(report['skipped'])} skipped, {len(report['errors'])} errors"
        )
        return report


async def _fill_text_field(page, selector: str, value: str, tag: str, field_type: str):
    """Fill a text-type field."""
    await page.wait_for_selector(selector, timeout=5000)
    if tag == "textarea" or field_type in ("text", "email", "tel", "url", "number"):
        await page.fill(selector, value)
    else:
        await page.fill(selector, value)

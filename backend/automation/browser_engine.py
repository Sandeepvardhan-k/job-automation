"""
automation/browser_engine.py
Playwright-based browser automation engine.
Handles navigation, waiting, screenshots, and error recovery.
"""
import asyncio
from pathlib import Path
from typing import Optional, Dict, List
from datetime import datetime
from loguru import logger
from core.config import settings

try:
    from playwright.async_api import async_playwright, Page, Browser, BrowserContext
    PLAYWRIGHT_AVAILABLE = True
except ImportError:
    PLAYWRIGHT_AVAILABLE = False
    logger.warning("Playwright not installed. Run: playwright install chromium")


class BrowserEngine:
    """Manages a persistent browser context for automation."""

    def __init__(self):
        self._playwright = None
        self._browser: Optional[Browser] = None
        self._context: Optional[BrowserContext] = None

    async def start(self):
        """Launch browser."""
        if not PLAYWRIGHT_AVAILABLE:
            raise RuntimeError("Playwright not available. Install with: pip install playwright && playwright install chromium")

        self._playwright = await async_playwright().start()
        self._browser = await self._playwright.chromium.launch(
            headless=settings.HEADLESS_BROWSER,
            args=[
                "--no-sandbox",
                "--disable-blink-features=AutomationControlled",
                "--disable-dev-shm-usage",
            ],
        )
        self._context = await self._browser.new_context(
            viewport={"width": 1366, "height": 768},
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            # Disable automation detection
            java_script_enabled=True,
        )
        # Stealth: hide webdriver property
        await self._context.add_init_script(
            "Object.defineProperty(navigator, 'webdriver', {get: () => undefined})"
        )
        logger.info("Browser started")

    async def stop(self):
        if self._context:
            await self._context.close()
        if self._browser:
            await self._browser.close()
        if self._playwright:
            await self._playwright.stop()
        logger.info("Browser stopped")

    async def new_page(self) -> Page:
        if not self._context:
            await self.start()
        return await self._context.new_page()

    async def navigate(self, page: Page, url: str, wait_for: str = "networkidle") -> bool:
        """Navigate to URL with error handling."""
        try:
            await page.goto(url, wait_until=wait_for, timeout=30000)
            await asyncio.sleep(1)  # Let JS settle
            return True
        except Exception as e:
            logger.error(f"Navigation failed for {url}: {e}")
            return False

    async def screenshot(self, page: Page, name: str) -> str:
        """Take a screenshot and save it."""
        screenshots_dir = Path("screenshots")
        screenshots_dir.mkdir(exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        path = str(screenshots_dir / f"{name}_{timestamp}.png")
        await page.screenshot(path=path, full_page=False)
        return path

    async def wait_and_click(self, page: Page, selector: str, timeout: int = 10000):
        """Wait for element and click it."""
        await page.wait_for_selector(selector, timeout=timeout)
        await page.click(selector)
        await asyncio.sleep(0.5)

    async def type_slowly(self, page: Page, selector: str, text: str, delay: int = 50):
        """Type text with human-like delay."""
        await page.wait_for_selector(selector, timeout=10000)
        await page.click(selector)
        await page.fill(selector, "")  # Clear first
        await page.type(selector, text, delay=delay)

    async def select_option(self, page: Page, selector: str, value: str):
        """Select a dropdown option by value or label."""
        try:
            await page.select_option(selector, value=value)
        except Exception:
            # Try by label
            try:
                await page.select_option(selector, label=value)
            except Exception as e:
                logger.warning(f"Could not select '{value}' in {selector}: {e}")

    async def handle_file_upload(self, page: Page, selector: str, file_path: str):
        """Upload a file to a file input element."""
        try:
            input_elem = await page.wait_for_selector(selector, timeout=10000)
            await input_elem.set_input_files(file_path)
            logger.info(f"Uploaded {file_path} to {selector}")
        except Exception as e:
            logger.error(f"File upload failed: {e}")

    async def detect_and_handle_captcha(self, page: Page) -> bool:
        """Detect CAPTCHA presence (returns True if detected)."""
        captcha_indicators = [
            "[class*='captcha']",
            "[id*='captcha']",
            "iframe[src*='recaptcha']",
            "iframe[src*='hcaptcha']",
        ]
        for selector in captcha_indicators:
            try:
                elem = await page.query_selector(selector)
                if elem:
                    logger.warning("CAPTCHA detected - requires manual intervention")
                    return True
            except Exception:
                pass
        return False

    async def scroll_to_element(self, page: Page, selector: str):
        """Scroll element into view."""
        await page.evaluate(
            f"document.querySelector('{selector}')?.scrollIntoView({{behavior: 'smooth', block: 'center'}})"
        )
        await asyncio.sleep(0.5)

    async def get_all_form_fields(self, page: Page) -> List[Dict]:
        """Extract all visible form fields from the current page."""
        return await page.evaluate("""
            () => {
                const fields = [];
                const inputs = document.querySelectorAll('input, textarea, select');
                inputs.forEach(el => {
                    if (el.offsetParent === null) return; // Skip hidden
                    const label = el.labels?.[0]?.textContent?.trim()
                        || el.getAttribute('placeholder')
                        || el.getAttribute('aria-label')
                        || el.getAttribute('name')
                        || '';
                    fields.push({
                        tag: el.tagName.toLowerCase(),
                        type: el.type || 'text',
                        name: el.name || '',
                        id: el.id || '',
                        label: label,
                        required: el.required,
                        selector: el.id ? `#${el.id}` : (el.name ? `[name="${el.name}"]` : ''),
                    });
                });
                return fields;
            }
        """)


# Singleton instance (start/stop around tasks)
browser_engine = BrowserEngine()

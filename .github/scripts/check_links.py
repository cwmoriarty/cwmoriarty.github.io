#!/usr/bin/env python3
"""Check external links in _data/optout.yml and optout-guide.md."""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SOURCE_FILES = [
    REPO_ROOT / "_data" / "optout.yml",
    REPO_ROOT / "optout-guide.md",
]
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
)
HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}
BOT_BLOCK_CODES = {403, 406, 429, 503}
DEAD_CODES = {404, 410}
URL_PATTERN = re.compile(r"https?://[^\s\"'<>)\]]+")


def build_ssl_context() -> ssl.SSLContext:
    """Create a single shared SSL context for all worker threads."""
    ctx = ssl.create_default_context()
    if hasattr(ssl, "OP_IGNORE_UNEXPECTED_EOF"):
        ctx.options |= ssl.OP_IGNORE_UNEXPECTED_EOF
    return ctx


SHARED_SSL_CONTEXT = build_ssl_context()


class PermanentRedirectTracker(urllib.request.HTTPRedirectHandler):
    """Record permanent redirects while following redirects."""

    def __init__(self) -> None:
        self.permanent_target: str | None = None

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if code in (301, 308) and self.permanent_target is None:
            self.permanent_target = newurl
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def check_url(url: str) -> dict:
    """Check a single URL with retries and classify its status."""
    last_error = ""

    for attempt in range(2):
        tracker = PermanentRedirectTracker()
        opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=SHARED_SSL_CONTEXT), tracker
        )
        req = urllib.request.Request(url, headers=HEADERS, method="GET")
        try:
            with opener.open(req, timeout=12) as resp:
                code = resp.getcode()
                if (
                    tracker.permanent_target
                    and tracker.permanent_target.rstrip("/") != url.rstrip("/")
                ):
                    return {
                        "url": url,
                        "status": "REDIRECT",
                        "detail": f"HTTP {code} (permanent redirect -> {tracker.permanent_target})",
                    }
                return {"url": url, "status": "OK", "detail": f"HTTP {code}"}
        except urllib.error.HTTPError as exc:
            if exc.code in BOT_BLOCK_CODES:
                return {
                    "url": url,
                    "status": "BOT_BLOCKED",
                    "detail": f"HTTP {exc.code} (likely WAF/bot protection)",
                }
            if exc.code in DEAD_CODES:
                return {"url": url, "status": "BROKEN", "detail": f"HTTP {exc.code}"}
            last_error = f"HTTP {exc.code}"
        except Exception as exc:
            msg = str(exc)
            if (
                "UNEXPECTED_EOF_WHILE_READING" in msg
                or "TLS/SSL connection has been closed" in msg
                or "Connection reset by peer" in msg
            ):
                return {
                    "url": url,
                    "status": "BOT_BLOCKED",
                    "detail": f"TLS/connection reset ({msg})",
                }
            if "timed out" in msg.lower():
                last_error = f"TIMEOUT:{msg}"
            else:
                last_error = msg

        if attempt == 0:
            time.sleep(1.5)

    if last_error.startswith("TIMEOUT:"):
        return {
            "url": url,
            "status": "TIMEOUT",
            "detail": last_error.removeprefix("TIMEOUT:"),
        }
    return {"url": url, "status": "BROKEN", "detail": last_error}


def extract_urls(files: list[Path]) -> list[str]:
    """Extract unique external http(s) URLs from YAML and Markdown sources."""
    seen: set[str] = set()
    urls: list[str] = []
    for path in files:
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        for match in URL_PATTERN.findall(text):
            cleaned = match.rstrip(".,;:")
            if cleaned not in seen:
                seen.add(cleaned)
                urls.append(cleaned)
    return urls


def build_markdown_report(results: list[dict]) -> str:
    """Render a concise markdown summary of link check results."""
    broken = [r for r in results if r["status"] == "BROKEN"]
    redirects = [r for r in results if r["status"] == "REDIRECT"]
    blocked = [r for r in results if r["status"] == "BOT_BLOCKED"]
    timeouts = [r for r in results if r["status"] == "TIMEOUT"]
    ok = [r for r in results if r["status"] == "OK"]

    lines = [
        "## Opt-Out Guide Link Check",
        f"- **Checked:** {len(results)}",
        f"- **OK:** {len(ok)}",
        f"- **Permanent Redirects:** {len(redirects)}",
        f"- **Bot-Blocked (403/429/503/TLS reset):** {len(blocked)}",
        f"- **Timed Out:** {len(timeouts)}",
        f"- **Broken:** {len(broken)}",
        "",
    ]
    if broken:
        lines.append("### Broken Links")
        for item in broken:
            lines.append(f"- `{item['url']}` — {item['detail']}")
        lines.append("")
    if timeouts:
        lines.append("### Timed Out")
        for item in timeouts:
            lines.append(f"- `{item['url']}` — {item['detail']}")
        lines.append("")
    if redirects:
        lines.append("### Permanent Redirects")
        for item in redirects:
            lines.append(f"- `{item['url']}` — {item['detail']}")
        lines.append("")
    if blocked:
        lines.append("<details><summary>Bot-Blocked URLs (manual spot-check)</summary>\n")
        for item in blocked:
            lines.append(f"- `{item['url']}` — {item['detail']}")
        lines.append("\n</details>\n")

    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate optout-guide external links.")
    parser.add_argument("--report-file", help="Optional path to write markdown report.")
    args = parser.parse_args()

    urls = extract_urls(SOURCE_FILES)
    print(f"Checking {len(urls)} unique external URLs...")

    results: list[dict] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        future_map = {pool.submit(check_url, u): u for u in urls}
        for future in as_completed(future_map):
            results.append(future.result())

    results.sort(key=lambda r: (r["status"], r["url"]))
    for r in results:
        print(f"[{r['status']}] {r['url']} -> {r['detail']}")

    report = build_markdown_report(results)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write(report)
    if args.report_file:
        Path(args.report_file).write_text(report, encoding="utf-8")

    broken = [r for r in results if r["status"] == "BROKEN"]
    if broken:
        print(f"\nFound {len(broken)} broken link(s).", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

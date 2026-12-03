"""captions.py — per-platform captions for the daily KC Housing post."""
import os
from urllib.parse import urlencode
from datetime import datetime

HUB = os.environ.get("HOUSING_HUB_URL", "https://tolley.io/housing")


def _fit_line(fit_url: str | None, src: str) -> str:
    """Shoppable-fit line (persona-shoppable-fits, 2026-08-16). The persona's
    exact outfit for THIS video lives at tolley.io/fit/<code>; the renderer
    speaks "if you like the fit, check the link below" at the end of every
    housing short, so the link MUST be in every caption (Jared 2026-08-19:
    "there is no link to the fit in these or any video from real estate")."""
    if not fit_url:
        return ""
    sep = "&" if "?" in fit_url else "?"
    return f"\n👗 Like the fit? Shop her look: {fit_url}{sep}utm_source={src}&utm_medium=social&utm_campaign=fit"


def build_captions(pulse: dict, youtube_url: str | None = None,
                   fit_url: str | None = None) -> dict:
    b = pulse["brief"]
    date_label = datetime.strptime(pulse["date"], "%Y-%m-%d").strftime("%b %-d")
    stats = "\n".join(f"• {s['label']}: {s['value']} ({s['delta']})" for s in b["stat_card"][:3])

    social = (
        f"{b['headline']}\n\n"
        f"KC Housing Daily — {date_label}:\n{stats}\n\n"
        f"{b['take']}\n\n"
        f"Full daily breakdown + free home-value check → {HUB}"
        f"{_fit_line(fit_url, 'social')}\n\n"
        f"#KansasCity #RealEstate #Independence"
    )

    yt_title = f"{b['headline']} | KC Housing Daily {date_label} #Shorts"[:95]
    yt_desc = (
        f"{b['take']}\n\n"
        + "\n".join(f"• {x}" for x in (b["national_bullets"] + b["local_bullets"]))
        + f"\n\nFull daily breakdown + free home-value check: {HUB}"
        f"{_fit_line(fit_url, 'youtube')}\n"
        f"Jared Tolley · Your KC Homes · Independence, MO\n\n"
        f"#Shorts #KansasCity #RealEstate #HousingMarket #Independence"
    )

    pin_title = f"KC Housing Market Update — {date_label}"[:95]
    pin_fit = f" 👗 Like the fit? Shop her look: {fit_url}" if fit_url else ""
    pin_desc = (f"{b['headline']} {b['take']} "
                f"Fresh Kansas City + Independence MO numbers every weekday.")[:480 - len(pin_fit)] + pin_fit

    def offer(channel):
        query = urlencode({"utm_source": channel, "utm_medium": "organic_social", "utm_campaign": "kc-housing-" + pulse["date"]})
        return ("\n\nBuying in the KC metro? Find a home: https://www.tolley.io/housing/search?" + query
                + "\nThinking about selling? Talk through your options: https://www.tolley.io/housing/sell?" + query
                + "\nCall Jared: 913-283-3826\nJared Tolley | Your KC Homes LLC | United Real Estate Kansas City | Equal Housing Opportunity")

    return {
        "linkedin": social + offer("linkedin"),
        # "bay" kept as an alias so already-written out/<date>/captions.json
        # files (and anything still reading them) keep working after the Back
        # At You teardown 2026-07-31.
        "bay": social + offer("facebook"),
        "youtube": {"title": yt_title, "description": yt_desc + offer("youtube"),
                    "tags": ["kansas city", "real estate", "housing market", "independence mo",
                             "kc housing", "mortgage rates", "home prices", "shorts"]},
        # ?ref=pinterest → lead attribution in /hq (Circle funnel)
        "pinterest": {"title": pin_title, "description": pin_desc,
                      "link": f"{HUB}?ref=pinterest"},
        "youtube_url": youtube_url,
        "fit_url": fit_url,
    }

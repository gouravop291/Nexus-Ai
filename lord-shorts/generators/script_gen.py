"""Script & metadata generator for lord-shorts.

Generates punchy short-form video scripts plus full YouTube metadata
(title, description, tags) via an OpenAI-compatible chat endpoint
(FREE_LLM_API_URL + Bearer FREELLM_API_KEY).

Content modes
-------------
trending    Viral-style hooks adapted into punchy short scripts.
mythology   Indian history / Hindu & Indian mythology narratives with a
            strong hook, one story beat, and a sharp twist ending.
meme        Funny, witty, dark-but-tasteful, relatable observational jokes
            (e.g. science facts twisted into a personal punchline).
mix         Rotates across the three, picking the least-recently-used one
            so the channel varies naturally.

Every script also carries a video `format_type` archetype (mystery,
history_story, economics_money, science_explainer, mythology, top_list,
plot_twist) and, for each on-screen scene, the parallel metadata arrays
`anim_style`, `motion`, `sfx` and `visual_theme` that drive the renderer's
multi-style 2D / 3D-parallax / kinetic animation engine.

Offline fallback: `--sample` skips the API entirely and returns one of the
built-in sample scripts so the rest of the pipeline (render, upload
dry-run) can be tested with zero configuration.

Usage
-----
    python generators/script_gen.py --mode mythology --topic "Ravana"
    python generators/script_gen.py --mode mix --sample
    python generators/script_gen.py --mode trending --topic "AI" --json-only
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
import uuid
from pathlib import Path
from typing import Optional

import requests

# Make the project root importable when this module is run directly.
_ROOT = str(Path(__file__).resolve().parent.parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from config.config import get_config  # noqa: E402
from config.history import History, get_history  # noqa: E402

MODES = ("trending", "mythology", "meme", "mix")

# Words/sec target so the narration lands in the 25-45s window.
WPS_LOW, WPS_HIGH = 70, 110

# ---------------------------------------------------------------------------
# Video archetypes (format_type) and the animation vocabulary they draw from.
# These are emitted as structured, renderer-readable metadata: each on-screen
# scene gets a matching entry in anim_style / motion / sfx / visual_theme.
# ---------------------------------------------------------------------------

FORMAT_TYPES = (
    "mystery", "history_story", "economics_money", "science_explainer",
    "mythology", "top_list", "plot_twist",
)

ANIM_STYLES = (
    "2d_comic", "3d_parallax", "kinetic_type", "data_motion",
    "cinematic_spotlight",
)

MOTIONS = ("zoom_in", "pan_left_right", "tilt_3d", "punch_pop", "orbit_drift")
SFX_TYPES = ("whoosh", "pop", "boom", "riser", "none")

# Each archetype prefers a signature animation style, so consecutive videos
# and scenes read as varied rather than repetitive.
FORMAT_DEFAULT_STYLE = {
    "mystery": "cinematic_spotlight",
    "history_story": "3d_parallax",
    "economics_money": "data_motion",
    "science_explainer": "data_motion",
    "mythology": "cinematic_spotlight",
    "top_list": "kinetic_type",
    "plot_twist": "2d_comic",
}
DEFAULT_STYLE = "kinetic_type"

# When the LLM omits / returns an invalid format_type, fall back to the
# archetype that best matches the resolved content mode.
_MODE_FORMAT = {
    "mythology": "mythology",
    "meme": "science_explainer",
    "trending": "mystery",
    "mix": "plot_twist",
}
DEFAULT_FORMAT = "mystery"

_FORMAT_GUIDE = {
    "mystery": ("Mystery: open on a tantalising question or 'impossible' "
                "claim, withhold the answer, and reveal it only in the final "
                "two beats."),
    "history_story": ("History/Story: a clear timeline of one real event or "
                      "figure — set the scene, the turning point, and the "
                      "aftermath that still matters today."),
    "economics_money": ("Economics/Money: a money concept explained with "
                        "concrete numbers, an everyday example, and one "
                        "counter-intuitive lesson."),
    "science_explainer": ("Science Explainer: one phenomenon, a clear "
                          "step-by-step mechanism, and a surprising fact "
                          "to end on."),
    "mythology": ("Mythology: one Indian myth / historical legend with a "
                  "strong hook, one story beat, and a timeless takeaway. "
                  "Treat the source respectfully and flag it as retelling."),
    "top_list": ("Top List: a ranked countdown (top 5/3) of one theme — "
                 "each item one tight beat, building to the best."),
    "plot_twist": ("Plot Twist: set up a normal story, lead with confidence, "
                   "then flip the ending on its head in the last line."),
}


def _format_hint_line(formats: list[str]) -> str:
    return "\n".join(f"  - {f}: {_FORMAT_GUIDE[f]}" for f in formats)


# ---------------------------------------------------------------------------
# Built-in offline samples (used by --sample and as a last-resort fallback)
# ---------------------------------------------------------------------------

SAMPLE_SCRIPTS = {
    "mythology": {
        "mode": "mythology",
        "format_type": "mythology",
        "topic": "शनि देव और धैर्य की ताकत",
        "hook": "ब्रह्मांड में सबसे डरावना ग्रह? वो सूरज नहीं।",
        "narration_script": (
            "पुरातन भारत के आसमान में एक ऐसा देवता जिससे देवता भी डरते थे। "
            "शनि, समय के देव। जब उनकी नज़र किसी पर पड़ती थी, कुछ तेज़ी से नहीं, "
            "बल्कि हमेशा के लिए बदल जाता था। कहानी है एक अहंकार से भरे राजा की, "
            "जिनने शनि के धीमे रथ का मज़ाक उड़ाया। सालों बाद वही राजा रास्ते में "
            "घुटनों पर झुका, अपना फैसला सुनाने के लिए। शनि कभी जल्दी नहीं करते, "
            "पर हर कोई एक दिन उनका साया बन जाता है। यही समय की असली ताकत है—"
            "वो शोर नहीं मचाता, वो सज़ा पहुँचाता है।"
        ),
        "on_screen_lines": [
            "ब्रह्मांड का सबसे डरावना ग्रह?",
            "शनि।",
            "समय के देव।",
            "उनकी नज़र से बदलाव तेज़ नहीं...",
            "...हमेशा का होता है।",
            "एक अहंकारी राजा ने मज़ाक उड़ाया।",
            "सालों बाद, वही राजा घुटनों पर।",
            "समय शोर नहीं मचाता।",
            "वो सज़ा पहुँचाता है।",
        ],
        "anim_style": [
            "cinematic_spotlight", "3d_parallax", "cinematic_spotlight",
            "cinematic_spotlight", "2d_comic", "3d_parallax",
            "cinematic_spotlight", "kinetic_type", "data_motion",
        ],
        "motion": [
            "zoom_in", "orbit_drift", "tilt_3d", "zoom_in",
            "punch_pop", "pan_left_right", "orbit_drift", "punch_pop", "zoom_in",
        ],
        "sfx": ["riser", "whoosh", "whoosh", "boom", "pop", "whoosh", "boom", "pop", "boom"],
        "visual_theme": [
            "midnight blue, a lone glowing red planet fills the sky",
            "dark gold palace, a giant figure's shadow falls over a city",
            "deep indigo, an ornate chakra / spinning wheel motif",
            "charcoal, slow drifting cosmic shadow over a marble city",
            "gold on black, an arrogant king in a dhoti, laughing",
            "amber, the same king on knees, head bowed, a giant shadow",
            "violet, a calm figure (Shani) seated, time as a river",
            "crimson, bold word card: शोर नहीं, सज़ा",
            "teal, a scale of justice tipping, the number 10000s",
        ],
        "visual_prompt_or_style": (
            "Cinematic dark gold tones; a lone glowing planet dominating a night "
            "sky, silhouette of a king in dhoti kneeling on marble, slow zoom, "
            "dramatic shadow of a giant figure falling over the city."
        ),
        "youtube_title": "शनि देव: वो धीमा देव जिसने सब पर राज किया #Shorts",
        "youtube_description": (
            "भगवान शनि की कहानी — और समय ही एकमात्र शक्ति क्यों है जो कभी "
            "छोटी नहीं। एक छोटा सा पौराणिक सत्य।\n\n"
            "यह एक कथा-पुनर्व्यन्याय है, धार्मिक परामर्श नहीं।\n\n"
            "#Shorts #Mythology #Shani #HinduMythology"
        ),
        "tags": [
            "shani", "saturn", "indian mythology", "hindu gods",
            "mythology shorts", "hindu mythology", "shani dev",
        ],
    },
    "meme": {
        "mode": "meme",
        "format_type": "science_explainer",
        "topic": "चाँद धीरे-धीरे पृथ्वी से दूर जा रहा है (drift-relationship)",
        "hook": "चाँद धीरे-धीरे हमें छोड़ रहा है। और ये तो बहुत relatable है।",
        "narration_script": (
            "हर साल चाँद पृथ्वी से तीन सेंटीमीटर और दूर चला जाता है। तीन "
            "सेंटिमीटर। कम लगता है? ठीक उसी गति से लोग तुम्हारा reply band कर "
            "दिए हैं। विज्ञान कहता है चाँद हमेशा के लिए जा रहा है, और तुम्हारा "
            "group chat भी बोल रहा है वही बात। फ़र्क़? चाँद का तो कम से कम एक "
            "सफ़र पूरा हुआ—पाँच अरब साल। फिर भी दूर होना धोखा लगता है, यार। "
            "और हाँ, एक दिन चाँद भी गायब हो जाएगा। तो जो हाथ में है, उसे "
            "पकड़ो। वरना ब्रह्मांड खुद फ़ाइलिंग कर लेगा।"
        ),
        "on_screen_lines": [
            "चाँद हमें छोड़ रहा है।",
            "3 cm. हर साल।",
            "जितनी तेज़ी से reply band हो जाता है।",
            "चाँद का कम से कम सफ़र पूरा हुआ।",
            "4.5 अरब साल।",
            "चाँद भी एक दिन गायब होगा।",
            "जो हाथ में है, उसे पकड़ो।",
            "वरना ब्रह्मांड कर लेगा।",
        ],
        "anim_style": [
            "3d_parallax", "data_motion", "kinetic_type", "2d_comic",
            "data_motion", "2d_comic", "cinematic_spotlight", "2d_comic",
        ],
        "motion": [
            "pan_left_right", "zoom_in", "punch_pop", "punch_pop",
            "zoom_in", "pan_left_right", "orbit_drift", "punch_pop",
        ],
        "sfx": ["whoosh", "pop", "pop", "whoosh", "boom", "whoosh", "riser", "boom"],
        "visual_theme": [
            "deep space, a big glowing moon with a soft drifting haze",
            "dark blue, a distance ruler ticking 3cm, a small arrow",
            "charcoal, a chat bubble going 'read', yellow highlight",
            "comic frame, a moon with sunglasses floating in space",
            "amber, a 4.5 billion year timeline bar",
            "violet, an empty black screen with a tiny shrinking moon",
            "teal, a hand reaching to grab the moon, spotlight",
            "black, a tiny moon, faint 'gg' caption, last laugh",
        ],
        "visual_prompt_or_style": (
            "Meme aesthetic: big glowing moon with a subtle 'vape cloud' of "
            "detachment, dark space background, text cards with bold yellow "
            "highlights, slow zoom out where the moon keeps shrinking, final "
            "frame is an empty black screen with tiny moon and a faint 'gg' "
            "caption."
        ),
        "youtube_title": "चाँद हमें छोड़ रहा है। हर साल 3cm। #Shorts",
        "youtube_description": (
            "Science facts, relationship edition। चाँद सच में पृथ्वी से ~3.8cm/साल "
            "दूर जा रहा है, और internet इससे ख़ुश नहीं।\n\n"
            "शैक्षणिक व्यंग्य। इस short के बने जाने में कोई चाँद नहीं कमाया।\n\n"
            "#Shorts #SpaceFacts #Moon #Meme #Funny"
        ),
        "tags": [
            "moon", "space facts", "science meme", "funny science",
            "relatable", "space shorts", "viral",
        ],
    },
    "trending": {
        "mode": "trending",
        "format_type": "mystery",
        "topic": "क्या तुम बादलों से बने घर में रहोगे?",
        "hook": "अगर तुम्हारा घर बादलों से बना होता?",
        "narration_script": (
            "अगर तुम्हारा घर बादलों से बना होता? उठो, खिड़की खोलो, और घर "
            "खत्म। नाश्ता? हवा में तैर रहा। सोफ़ा एक cumulus है और सर्दी में "
            "दक्षिण की ओर shift हो जाता है। property value: अज्ञात। insurance: "
            "सीधे मुमकिन नहीं। बारिश? यानी तुम्हारा घर रो रहा है। scientists "
            "ने lab में बादल बनाया था, वो सिर्फ़ नब्बे सेकंड चला। मतलब फ़िक्र "
            "नहीं, बस ठहराव नहीं। खरीदोगे? बादल खुद ही खुद को बेच देगा। वो "
            "हमेशा करताने।"
        ),
        "on_screen_lines": [
            "घर बादलों से बना?",
            "उठो। खिड़की खोलो। ख़त्म।",
            "सोफ़ा सर्दी में दक्षिण चला जाता है।",
            "Insurance: सीधे मुमकिन नहीं।",
            "बारिश = घर का रونا।",
            "Scientists ने बादल बनाया। 90 सेकंड।",
            "खरीदोगे?",
            "बादल खुद को बेच देगा।",
        ],
        "anim_style": [
            "3d_parallax", "2d_comic", "cinematic_spotlight", "data_motion",
            "2d_comic", "data_motion", "kinetic_type", "3d_parallax",
        ],
        "motion": [
            "tilt_3d", "punch_pop", "orbit_drift", "zoom_in",
            "punch_pop", "pan_left_right", "zoom_in", "orbit_drift",
        ],
        "sfx": ["riser", "pop", "whoosh", "boom", "pop", "whoosh", "boom", "whoosh"],
        "visual_theme": [
            "pastel sky, a cozy house built of fluffy cumulus clouds",
            "bright, a window opening and the house vanishing, comic pop",
            "soft pink, a cumulus sofa drifting south, floating",
            "teal, an insurance card with a big red X, comparison",
            "comic frame, a cloud crying rain over a house",
            "amber, a lab timer counting 90 seconds, a meter",
            "gold, bold word card: खरीदोगे?",
            "violet, a FOR SALE sign on a cloud, the cloud selling itself",
        ],
        "visual_prompt_or_style": (
            "Bright, whimsical 3D-render style: a cozy suburban house built out "
            "of fluffy cumulus, pastel sky palette, the house slowly dissolving "
            "into vapor mid-scene, quick cuts, playful zoom on the 'listing "
            "sign' reading FOR SALE."
        ),
        "youtube_title": "बादलों का घर? यही वज़ह है क्यों ये doomed है #Shorts",
        "youtube_description": (
            "क्या सच में बादलों के घर में रह सकते हैं? हमने numbers निकले "
            "(बहुत loosely)। तैरते सोफ़े, रोने वाली दीवारें, और 90-सेकंड का "
            "lab record।\n\n#Shorts #WouldYou #Science #Clouds"
        ),
        "tags": [
            "cloud house", "would you", "science", "fun facts",
            "shorts", "whimsical", "trend",
        ],
    },
}


# ---------------------------------------------------------------------------
# Prompt construction
# ---------------------------------------------------------------------------

def _system_prompt(hindi: bool = True) -> str:
    base = (
        "You are a world-class YouTube Shorts writer AND a motion-designer. "
        "You produce scripts that are tight, punchy, and made for a vertical "
        "9:16 screen. You never waste words. You never moralize. You always "
        "end on a line that hits. For every scene you also choose a visual "
        "animation style, camera motion, and a transition sound effect so the "
        "clip feels dynamic. You respond ONLY with a single valid JSON "
        "object. No markdown, no code fences, no commentary."
    )
    if hindi:
        base += (
            " LANGUAGE RULE (mandatory): write the hook, narration_script, "
            "on_screen_lines, topic and youtube_title in NATURAL, "
            "CONVERSATIONAL Hindi using Devanagari script (e.g. 'सोना, "
            "सुन रहे हो?'). It must sound like a real person speaking Hindi, "
            "NOT a stiff translation from English. Use colloquial, punchy "
            "Hinglish-adjacent Hindi where it reads naturally. The "
            "visual_prompt_or_style and tags may stay in English/roman "
            "script."
        )
    return base


def _output_schema(hindi: bool = True) -> str:
    lang_field = (
        "NATURAL conversational Hindi in Devanagari script"
        if hindi
        else "the same language as the topic"
    )
    return (
        'Return a JSON object with EXACTLY these keys: '
        '{"mode": string, "format_type": string, "topic": string, '
        '"hook": string, "narration_script": string, '
        '"on_screen_lines": [string, ...], "anim_style": [string, ...], '
        '"motion": [string, ...], "sfx": [string, ...], '
        '"visual_theme": [string, ...], "visual_prompt_or_style": string, '
        '"youtube_title": string, "youtube_description": string, '
        '"tags": [string, ...]}. '
        f"LANGUAGE: hook, narration_script, on_screen_lines, topic and "
        f"youtube_title must be in {lang_field}. "
        "Rules: hook must be a punchy 2-3 second opener of under 12 words. "
        f"narration_script must be {WPS_LOW}-{WPS_HIGH} words, natural spoken "
        "voiceover with no stage directions. on_screen_lines must be 6-10 "
        "short punchy captions of at most 8 words each, one per beat of the "
        "script. PER-SCENE METADATA: anim_style, motion, sfx and visual_theme "
        "are each arrays with EXACTLY as many entries as on_screen_lines "
        "(same order). anim_style[i] is one of: "
        f"{', '.join(ANIM_STYLES)}. "
        f"motion[i] is one of: {', '.join(MOTIONS)}. "
        f"sfx[i] is one of: {', '.join(SFX_TYPES)}. "
        "visual_theme[i] is a short English cue: a rich color palette plus a "
        "key visual motif / icon / diagram for that scene (e.g. 'deep teal "
        "gradient, floating DNA helix icon, comparison bars'). Vary the "
        f"styles across scenes but lead with the format's signature style. "
        "format_type is one of: "
        f"{', '.join(FORMAT_TYPES)}. "
        "visual_prompt_or_style is a 2-3 sentence art direction "
        "for the frame backgrounds (English ok). youtube_title under 100 "
        "characters, include the #Shorts hashtag, no clickbait beyond what "
        "the content earns. youtube_description is 2 short paragraphs with "
        "a #Shorts hashtag line at the end. tags is a list of 6-10 clean "
        "lowercase tags."
    )


def _user_prompt(
    mode: str, topic: Optional[str], recent: list[dict], hindi: bool = True
) -> str:
    recent_list = "\n".join(
        f"  - [{s.get('mode')}] {s.get('topic')}" for s in recent[-8:]
    ) or "  (none yet)"
    topic_line = (
        f"The topic/seed to build the script around: \"{topic}\". "
        "(The seed may be in any language; the script itself must still "
        f"follow the LANGUAGE rule in the schema.)"
        if topic
        else "Pick a strong, specific topic yourself that fits the mode."
    )
    mode_guidance = {
        "trending": (
            "Mode TRENDING: use a viral-style hook structure (pattern-interrupt, "
            "bold claim, or 'what if' question) and adapt it into a punchy "
            "script with a surprising turn in the last two lines."
        ),
        "mythology": (
            "Mode MYTHOLOGY: pick from Indian history or Hindu/Indian "
            "mythology (Vedas, Ramayana, Mahabharata, Puranas, Jain, "
            "Buddhist, or historical dynasties and figures). Structure: "
            "powerful 1-line hook, one tight story beat (the character, the "
            "action, the consequence), and a sharp twist or timeless "
            "takeaway at the end. Treat the source material respectfully; "
            "flag it as retelling in the description."
        ),
        "meme": (
            "Mode MEME: a funny, witty, dark-but-tasteful, relatable "
            "observational joke. Twist a real fact (science, space, "
            "economics, everyday life) into an emotional/personal punchline "
            "(e.g. the Moon drifting from Earth compared to a friend "
            "drifting away). Keep the dark humor playful and self-aware, "
            "never abusive toward a group of people, and always safe for a "
            "general YouTube audience."
        ),
        "mix": (
            "Mode MIX: pick ONE flavor (trending / mythology / meme), decide "
            "which serves the best script for the chosen topic, and write "
            "that one. Do not blend modes in a single script."
        ),
    }[mode]

    # For MIX, rotate the video archetype (format_type) so the channel varies
    # naturally across story styles; otherwise pick the least-recently-used one.
    if mode == "mix":
        chosen_format = _pick_format(recent)
        format_line = (
            f"FORMAT: for this script set format_type to \"{chosen_format}\" "
            f"and lead its scenes with that archetype's signature animation "
            f"style. Archetypes:\n{_format_hint_line([chosen_format])}"
        )
    else:
        format_line = (
            "FORMAT: choose the single best format_type for the topic from the "
            f"list in the schema. Archetypes:\n{_format_hint_line(list(FORMAT_TYPES))}"
        )

    return (
        f"{mode_guidance}\n\n{topic_line}\n\n{format_line}\n\n"
        "Avoid topics that were already covered recently:\n"
        f"{recent_list}\n\n{_output_schema(hindi)}"
    )


# ---------------------------------------------------------------------------
# LLM calls
# ---------------------------------------------------------------------------

def _chat_completion(api_url: str, api_key: str, model: str,
                     system: str, user: str, timeout: int = 90) -> str:
    url = api_url if api_url.endswith("chat/completions") else (
        api_url.rstrip("/") + "/chat/completions"
    )
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": model,
            "temperature": 0.9,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        },
        timeout=timeout,
    )
    if resp.status_code >= 400:
        raise RuntimeError(
            f"LLM API HTTP {resp.status_code}: {resp.text[:300]}"
        )
    payload = resp.json()
    content = payload["choices"][0]["message"]["content"]
    if not content or not content.strip():
        raise RuntimeError("LLM returned an empty completion.")
    return content.strip()


def _extract_json(text: str) -> dict:
    """Parse the model's JSON, tolerating accidental code fences."""
    text = text.strip()
    if text.startswith("```"):
        text = text.split("```", 2)[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.rsplit("```", 1)[0]
    # Some models wrap the object in prose; find the outermost braces.
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("No JSON object found in LLM response.")
    return json.loads(text[start : end + 1])


def _resolve_mode(mode: str, history: History) -> str:
    """For `mix`, pick the flavor that has not been used most recently."""
    if mode != "mix":
        return mode
    flavors = ["trending", "mythology", "meme"]
    recent = history.recent_topics(9)
    last = [s.get("mode") for s in recent]
    for flavor in reversed(flavors):
        if flavor not in last:
            return flavor
    return random.choice(flavors)


def _pick_format(recent: list[dict]) -> str:
    """For MIX, rotate the video archetype by picking the least-recently-used
    format_type, so consecutive videos vary their story style naturally."""
    seen = [str(s.get("format_type", "")).lower() for s in recent]
    for fmt in reversed(list(FORMAT_TYPES)):
        if fmt not in seen:
            return fmt
    return random.choice(list(FORMAT_TYPES))


REQUIRED_KEYS = (
    "mode", "topic", "hook", "narration_script", "on_screen_lines",
    "visual_prompt_or_style", "youtube_title", "youtube_description", "tags",
)
SCENE_KEYS = ("anim_style", "motion", "sfx", "visual_theme")


def _align_scene_arrays(raw: dict, count: int) -> dict:
    """Build anim_style / motion / sfx / visual_theme as length-`count` lists.

    The LLM should emit one entry per on-screen line. Here we normalize every
    entry to the allowed vocabulary and pad/truncate to exactly `count` so the
    renderer can index scene metadata by position without a bounds check.
    """
    n = count
    out: dict[str, list] = {}

    def _col(key: str, valid: tuple[str, ...], default: str,
             to_lower: bool = True, per_line: bool = False) -> list:
        vals = raw.get(key)
        if not isinstance(vals, list):
            vals = [str(vals)] if vals not in (None, "") else []
        norm = []
        for v in vals:
            s = str(v).strip().lower()
            if key == "visual_theme":  # free-form cue, keep as-is
                s = str(v).strip()
            elif s not in valid:
                s = default
            norm.append(s)
        if len(norm) < n:
            pad = default if not per_line else "none"
            norm += [pad] * (n - len(norm))
        return norm[:n]

    out["anim_style"] = _col("anim_style", ANIM_STYLES, DEFAULT_STYLE)
    out["motion"] = _col("motion", MOTIONS, "zoom_in")
    out["sfx"] = _col("sfx", SFX_TYPES, "whoosh")
    out["visual_theme"] = _col("visual_theme", (), "", per_line=True)
    return out


def _normalize_script(raw: dict, requested_mode: str) -> dict:
    out = {}
    for key in REQUIRED_KEYS:
        out[key] = raw.get(key, "")
    # Normalize mode to lowercase (models often return "MYTHOLOGY"/"TRENDING").
    mode_val = str(out["mode"]).strip() or requested_mode
    out["mode"] = mode_val.lower() if mode_val.lower() in ("trending", "mythology", "meme", "mix") else requested_mode
    if not isinstance(out["on_screen_lines"], list):
        out["on_screen_lines"] = [str(out["on_screen_lines"])]
    if not out["on_screen_lines"]:
        out["on_screen_lines"] = []
    if not isinstance(out["tags"], list):
        out["tags"] = [str(out["tags"])]
    out["tags"] = [str(t).strip().lower() for t in out["tags"]]

    # format_type: accept the LLM's value if valid, else the archetype that
    # fits the resolved mode.
    fmt = str(raw.get("format_type", "")).strip().lower()
    out["format_type"] = fmt if fmt in FORMAT_TYPES else _MODE_FORMAT.get(mode_val, DEFAULT_FORMAT)

    # Per-scene metadata arrays, aligned to the on-screen lines.
    scene = _align_scene_arrays(raw, len(out["on_screen_lines"]))
    out.update(scene)
    out["script_id"] = uuid.uuid4().hex[:12]
    out["generated_at"] = time.time()
    return out


def generate_script(
    mode: str = "mix",
    topic: Optional[str] = None,
    sample: bool = False,
    force_topic: bool = True,
    hindi: Optional[bool] = None,
) -> dict:
    """Generate one script.

    sample=True returns a built-in offline script (no API needed).
    force_topic=False lets the LLM pick its own topic when `topic` is None.
    hindi=None means "use FORCE_HINDI from .env" (True here by default).
    Falls back to a sample script if every LLM endpoint fails.
    """
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}, got {mode!r}")
    if hindi is None:
        hindi = get_config().force_hindi

    history = get_history()
    if sample:
        chosen = _resolve_mode(mode, history)
        script = json.loads(json.dumps(SAMPLE_SCRIPTS[chosen]))
        if topic:
            script["topic"] = topic
        script["mode"] = mode
        script["script_id"] = uuid.uuid4().hex[:12]
        script["generated_at"] = time.time()
        script["source"] = "sample"
        history.record_topic(
            mode=mode, topic=script["topic"], hook=script["hook"],
            script_id=script["script_id"], source="sample",
        )
        return script

    cfg = get_config()
    ok, reason = cfg.freellm_ready()
    if not ok:
        print(f"[script_gen] WARNING: {reason}", file=sys.stderr)
        print(
            f"[script_gen] Falling back to an offline sample script for mode "
            f"'{mode}'.",
            file=sys.stderr,
        )
        return generate_script(mode=mode, topic=topic, sample=True)

    if history.topic_exists(topic or "", window=100) and topic:
        print(
            f"[script_gen] Note: topic {topic!r} was used recently; generating "
            f"anyway but the prompt asks the model for a fresh angle.",
            file=sys.stderr,
        )

    chosen_mode = _resolve_mode(mode, history)
    user_prompt = _user_prompt(chosen_mode, topic, history.recent_topics(8),
                               hindi=hindi)
    last_error: Optional[Exception] = None
    for i, (api_url, api_key, model) in enumerate(cfg.freellm_endpoints()):
        label = "primary" if i == 0 else "fallback"
        try:
            print(f"[script_gen] Calling {label} LLM endpoint ({model})...")
            raw_text = _chat_completion(
                api_url, api_key, model, _system_prompt(hindi=hindi), user_prompt
            )
            raw = _extract_json(raw_text)
            script = _normalize_script(raw, chosen_mode)
            script["source"] = f"freellm:{label}"
            history.record_topic(
                mode=script["mode"], topic=script["topic"],
                hook=script["hook"], script_id=script["script_id"],
                source=script["source"],
            )
            return script
        except Exception as exc:  # noqa: BLE001 - fall through to fallback
            last_error = exc
            print(
                f"[script_gen] {label} endpoint failed: {exc}", file=sys.stderr
            )

    print(
        f"[script_gen] All LLM endpoints failed "
        f"(last error: {last_error}). Using offline sample.",
        file=sys.stderr,
    )
    return generate_script(mode=mode, topic=topic, sample=True)


# ---------------------------------------------------------------------------
# Output helpers
# ---------------------------------------------------------------------------

def format_human_readable(script: dict) -> str:
    """Render a script dict as a clean human-readable text block."""
    lines = [
        f"MODE:    {script.get('mode')}",
        f"FORMAT:  {script.get('format_type', '')}",
        f"TOPIC:   {script.get('topic')}",
        "",
        f"HOOK ({'first 2-3s'}):  {script.get('hook')}",
        "",
        "NARRATION:",
        f"  {script.get('narration_script')}",
        "",
        "ON-SCREEN LINES + SCENE METADATA:",
    ]
    onlines = script.get("on_screen_lines", [])
    anims = script.get("anim_style", [])
    motions = script.get("motion", [])
    sfxs = script.get("sfx", [])
    themes = script.get("visual_theme", [])
    for i, line in enumerate(onlines):
        lines.append(
            f"  {i + 1}. {line}"
            f"   [{anims[i] if i < len(anims) else '—'} / "
            f"{motions[i] if i < len(motions) else '—'} / "
            f"sfx:{sfxs[i] if i < len(sfxs) else '—'}]"
        )
    if themes:
        lines.append("")
        lines.append("VISUAL THEMES (per scene):")
        lines += [f"  {i + 1}. {t}" for i, t in enumerate(themes)]
    lines += [
        "",
        f"VISUAL DIRECTION:\n  {script.get('visual_prompt_or_style')}",
        "",
        f"YOUTUBE TITLE: {script.get('youtube_title')}",
        "",
        f"YOUTUBE DESCRIPTION:\n  {script.get('youtube_description', '').strip()}",
        "",
        "TAGS: " + ", ".join(script.get("tags", [])),
    ]
    return "\n".join(lines)


def save_script(script: dict, save_dir: Optional[Path] = None) -> Path:
    """Write the script as JSON + .txt. Returns the JSON path."""
    save_dir = Path(save_dir) if save_dir else get_config().data_dir / "scripts"
    save_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(script.get("generated_at", time.time())))
    base = f"{stamp}-{script.get('mode')}-{script.get('script_id')}"
    json_path = save_dir / f"{base}.json"
    with open(json_path, "w", encoding="utf-8") as fh:
        json.dump(script, fh, indent=2, ensure_ascii=False)
    with open(save_dir / f"{base}.txt", "w", encoding="utf-8") as fh:
        fh.write(format_human_readable(script) + "\n")
    return json_path


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=MODES, default="mix")
    parser.add_argument("--topic", help="Custom topic/prompt seed")
    parser.add_argument("--sample", action="store_true",
                        help="Skip the API; use a built-in offline sample")
    parser.add_argument("--json-only", action="store_true",
                        help="Print only the JSON object")
    parser.add_argument("--save", action="store_true",
                        help="Also write JSON+TXT to data/scripts/")
    args = parser.parse_args(argv)

    script = generate_script(mode=args.mode, topic=args.topic, sample=args.sample)

    if args.json_only:
        print(json.dumps(script, indent=2, ensure_ascii=False))
    else:
        print(format_human_readable(script))
        print()
        print(json.dumps(script, indent=2, ensure_ascii=False))

    if args.save:
        path = save_script(script)
        print(f"\nSaved: {path}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

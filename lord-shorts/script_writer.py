"""Hindi-only dual-mode Shorts script writer (freellmapi + offline fallbacks).

Two modes, two hard timings:

    --mode myth   Indian mythology, ~40s voiceover (85-105 Hindi words).
                  3s shocking hook -> 30s goosebump story -> 7s climax + CTA.
                  Voice: hi-IN-MadhurNeural.
    --mode meme   Personal fact-twist meme, ~20s voiceover (35-48 Hindi words).
                  Real fact -> pause -> personal heartbreak/relatable roast.
                  Voice: hi-IN-MadhurNeural (deadpan, slightly slow).

Every script, voiceover and caption is NATURAL, PUNCHY Hindi (Devanagari).
The LLM call goes to the OpenAI-compatible endpoint from .env
(FREELLM_API_URL / FREELLM_API_KEY / FREELLM_MODEL — local freellmapi by
default). If the API is unreachable or the word count stays out of range
after one corrective retry, a built-in offline Hindi template for that mode
is used instead, so the pipeline never dead-ends.

Output JSON (saved under data/shorts/ with --save, always):
    mode, topic, hook, narration_script (Hindi), on_screen_lines (Hindi),
    on_screen_lines_hinglish (romaji mirror of on_screen_lines),
    youtube_title, youtube_description, hashtags, target_duration, voice,
    cta, script_id, generated_at, source

Usage
-----
    python script_writer.py --mode myth
    python script_writer.py --mode meme --topic "चाँद और last seen" --save
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Optional

import requests

_ROOT = str(Path(__file__).resolve().parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from config.config import get_config  # noqa: E402

MODES = ("myth", "meme")

# (min_words, max_words, target_seconds, voice, edge-tts rate) per mode.
# Word targets are the directive's spec: myth 85-105 (-> ~40s),
# meme 35-48 (-> ~20s). Measured edge-tts hi-IN-MadhurNeural on this
# device lands myth ~40-44s and meme ~20-24s within those ranges.
SPECS = {
    "myth": {"words": (85, 105), "duration": 40, "voice": "hi-IN-MadhurNeural",
             "rate": "+0%"},
    "meme": {"words": (35, 48), "duration": 20, "voice": "hi-IN-MadhurNeural",
             "rate": "-5%"},    # slightly slower, deadpan delivery
}

OUTPUT_KEYS = (
    "topic", "hook", "narration_script", "on_screen_lines",
    "on_screen_lines_hinglish", "youtube_title", "youtube_description",
    "hashtags",
)


def _word_count(text: str) -> int:
    return len((text or "").split())


DEVANAGARI = re.compile(r"[\u0900-\u097F]")

def _has_devanagari(text: str) -> bool:
    """True if `text` contains Devanagari script. Used to reject romanized
    output that slipped past the prompt instructions."""
    return bool(DEVANAGARI.search(text or ""))


# ---------------------------------------------------------------------------
# Built-in offline Hindi templates (fallback when the API is down)
# ---------------------------------------------------------------------------

BUILTIN_TEMPLATES: dict[str, dict] = {
    "myth": {
        "topic": "कर्ण — सच का शत्रु नहीं, अहंकार का शिकार",
        "hook": "ऐसा वीर जिसकी माँ सोने जैसी थी, पर उसे उसने ही छोड़ा।",
        "narration_script": (
            "एक वीर था जिसकी माँ सोने जैसी थी, नाम था कर्ण। उसे छोड़ दिया "
            "गया, पर उसने कभी अपना हृदय नहीं छोड़ा। कृष्ण ने दौलत दी, "
            "द्रोण ने गुरुत्व दिया — पर कवच-कुंडल का दान उससे नहीं छूटा। "
            "कुरुक्षेत्र में जब सत्य का इज़हार हुआ — 'मेरी माँ साधारण थी, "
            "मैं कुल में कहीं नहीं हूँ' — उसने अपना अहंकार धरती पर रख "
            "दिया। और अंत में? स्वर्ग का सिंहासन नहीं, धरती का एक मोती — "
            "अपनी माँ को वापस। कर्ण को नहीं जानना, इतिहास अधूरा है।"
        ),
        "on_screen_lines": [
            "इस वीर की माँ सोने जैसी थी",
            "उसे छोड़ दिया गया",
            "पर हृदय कभी नहीं छोड़ा",
            "दौलत मिली, गुरुत्व मिला",
            "पर कवच-कुंडल का दान नहीं छूटा",
            "'मैं कुल में कहीं नहीं हूँ'",
            "अहंकार धरती पर रख दिया",
            "अंत में माँ के पाँव पड़े",
            "कर्ण = सच्चा वीर",
            "Comment में 'Jai Karna' zaroor likhein",
        ],
        "on_screen_lines_hinglish": [
            "Is veer ki maa sone jaisi thi",
            "use chhod diya gaya",
            "par hriday kabhi nahi chhoda",
            "daulat mili, gurutva mila",
            "par kachch-kundal ka daan nahi chhoota",
            "'mujhe kul mein kahin nahi hoon'",
            "ahankaar dharti par rakh diya",
            "ant mein maa ke paan pade",
            "Karna = sachcha veer",
            "Comment mein 'Jai Karna' likhein",
        ],
        "cta": "Comment में 'Jai Karna' zaroor likhein",
        "youtube_title": "कर्ण का वो इज़हार जो आज भी सुनाता है #Shorts",
        "youtube_description": (
            "वो वीर जिसने सच को अहंकार से ऊपर रखा — कर्ण की कहानी।\n\n"
            "यह एक कथा-पुनर्व्यन्याय है।\n\n#Shorts #Karna #Mahabharata "
            "#Mythology"
        ),
        "hashtags": ["#Shorts", "#Karna", "#Mahabharata", "#Mythology",
                     "#KarnaStory", "#HinduMythology", "#JaiKarna"],
    },
    "meme": {
        "topic": "22 घंटे की याद + 5G का last seen",
        "hook": "वैज्ञानिकों ने पाया है — आपकी आधी बात 22 घंटे में हवा हो जाती है।",
        "narration_script": (
            "वैज्ञानिकों ने पाया है — 22 घंटे बाद, नई यादों का आधा भाग "
            "दिमाग से हट जाता है। यानी 'मैं कल बात करूँगा' वाला सच में "
            "भूल चुका है। और सबसे अच्छी बात? कम से कम 5G नेटवर्क रिचार्ज "
            "हो जाता है — वही इंसान कभी नहीं।"
        ),
        "on_screen_lines": [
            "22 घंटे बाद...",
            "आधी यादें ही बचती हैं",
            "'कल बात करूँगा' वाला?",
            "वो सच में भूल चुका है",
            "कम से कम नेटवर्क रिचार्ज होता है",
            "वही इंसान — कभी नहीं",
        ],
        "on_screen_lines_hinglish": [
            "22 ghante baad...",
            "aadhi yaadein hi bachti hain",
            "'kal baat karunga' wala?",
            "wo sach mein bhool chuka hai",
            "kam se kam network recharge hota hai",
            "wah insaan — kabhi nahi",
        ],
        "cta": "अपने 5G की story comment में daalo",
        "youtube_title": "Fact जो दिल पे जलेगा 💔 #Shorts",
        "youtube_description": (
            "22 घंटे में आधी यादें घुट जाती हैं — नेटवर्क से बेहतर इंसान "
            "मिलना मुश्किल है।\n\nशैक्षणिक व्यंग्य है, कोई network nahi "
            "kamaaya gaya.\n\n#Shorts #Meme #Relatable #ScienceFact"
        ),
        "hashtags": ["#Shorts", "#Meme", "#Relatable", "#ScienceFacts",
                     "#LastSeen", "#5G", "#Funny"],
    },
}


# ---------------------------------------------------------------------------
# LLM prompt
# ---------------------------------------------------------------------------

def _llm_prompt(mode: str) -> tuple[str, str]:
    spec = SPECS[mode]
    lo, hi = spec["words"]

    if mode == "myth":
        topic_line = (
            "Pick ONE specific Indian mythology figure/story "
            "(Karna, Hanuman, Ravana, Ashwatthama, Kalki, Shiva, Ram, "
            "Krishna, Duryodhana, Gandhari...). Avoid topics I recently "
            "covered (listed below) unless I ask."
        )
        style_block = (
            "STRUCTURE (strict, ~40s total at normal dramatic pace):\n"
            "  1) First 3 seconds: ONE shocking, goosebump hook line.\n"
            "  2) Middle ~30 seconds: tight dramatic story — the character, "
            "the betrayal/trial, the consequence. No filler, no 'इस वीडियो "
            "में' type meta-lines.\n"
            "  3) Last 7 seconds: powerful climax line + CTA — MUST end with "
            "a Hindi CTA like 'Comment mein Har Har Mahadev / Jai Shri Ram "
            "/ Jai Karna zaroor likhein' (pick the one fitting the figure)."
        )
    else:
        topic_line = (
            "Pick ONE real, verifiable science/space/psychology/everyday "
            "fact. Avoid topics I recently covered (listed below)."
        )
        style_block = (
            "REFERENCE (vibe/structure ONLY — DO NOT copy the wording, and "
            "DO NOT write in romanized/English script):\n"
            "  \"Kya aapko pata hai ki har mahine chaand Earth se 4 "
            "centimeter dur ja raha hai... bilkul waise hi, jaise wo "
            "dheere-dheere aapse dur chali gayi thi. Farq bas itna hai ki "
            "chaand phir bhi raat ko dikh jata hai, aur unka last seen bhi "
            "off hai.\"\n"
            "FORMULA: open with the real fact in Hindi -> a small dramatic "
            "beat/pause (ellipsis) -> sudden personal, emotional, "
            "heartbreak/relatable roast twist that hits home (ex-lovers, "
            "friends, family, WFH, last seen, reply delay...). The twist "
            "must be funny-yet-hurt, playful, never abusive toward any "
            "group. Last line: a soft, relatable CTA (e.g. 'apni story "
            "comment mein daalo').\n"
            "SCRIPT RULE (mandatory): write narration_script AND every "
            "on_screen_lines entry in Hindi DEVANAGARI script (like the "
            "reference below). The on_screen_lines_hinglish field is the "
            "ONLY field that may use romanized/English.\n"
            "Devanagari example of a caption line: "
            "'चाँद धीरे-धीरे दूर हो रहा है...'"
        )

    sys_prompt = (
        "तुम एक YouTube Shorts writer हो जो सिर्फ़ NATURAL, PUNCHY Hindi "
        "(Devanagari, conversational — जैसे दोस्त बात कर रहा हो, stiff "
        "translation नहीं) में लिखता है। आप सिर्फ़ एक valid JSON object "
        "देते हो — कोई markdown, कोई code fence, कोई commentary नहीं।"
    )

    user_prompt = f"""MODE: {mode.upper()}
{topic_line}

{style_block}

WORD COUNT RULE (mandatory): narration_script must be {lo}-{hi} Hindi words "
"so edge-tts speaks it in ~{spec['duration']} seconds. Count words before "
"replying.

Return EXACTLY this JSON shape (all user-facing text in Hindi Devanagari):
{{
  "topic": "<short Hindi topic>",
  "hook": "<the 3-second shocking hook, one line, Hindi, <15 words>",
  "narration_script": "<FULL voiceover, Hindi, {lo}-{hi} words, no stage "
                      "directions, ends with the CTA>",
  "on_screen_lines": ["<6-10 short punchy Hindi caption lines, max 8 words "
                      "each, one per beat, SAME COUNT AS NEEDED>"],
  "on_screen_lines_hinglish": ["<romaji/Hinglish mirror of EVERY line above, "
                               "same order, same count>"],
  "youtube_title": "<<100 chars, Hindi/Devanagari ok, include #Shorts>",
  "youtube_description": "<2 short Hindi paragraphs + hashtag line>",
  "hashtags": ["#Shorts", "<6-9 more lowercase English tags>"]
}}
"""
    return sys_prompt, user_prompt


def _extract_json(text: str) -> dict:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("```", 2)[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.rsplit("```", 1)[0]
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("No JSON object in LLM response.")
    return json.loads(text[start:end + 1])


def _llm_call(cfg, mode: str, topic: Optional[str],
              retry_hint: str = "") -> dict:
    sys_prompt, user_prompt = _llm_prompt(mode)
    if topic:
        user_prompt = (f'TOPIC OVERRIDE: build the script around "{topic}" '
                       f"instead of picking your own.\n\n" + user_prompt)
    if retry_hint:
        user_prompt = (f"CORRECTION: your previous narration_script was "
                       f"{retry_hint}. Fix the word count and return the "
                       f"full corrected JSON again.\n\n" + user_prompt)

    url = cfg.freellm_api_url
    url = url if url.endswith("chat/completions") else url.rstrip("/") + "/chat/completions"
    resp = requests.post(
        url,
        headers={"Authorization": f"Bearer {cfg.freellm_api_key}",
                 "Content-Type": "application/json"},
        json={
            "model": cfg.freellm_model,
            "temperature": 0.9,
            "max_tokens": 1400,
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
        timeout=120,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"LLM HTTP {resp.status_code}: {resp.text[:300]}")
    return _extract_json(resp.json()["choices"][0]["message"]["content"])


def _normalize(raw: dict, mode: str) -> dict:
    spec = SPECS[mode]
    out = {k: raw.get(k, "") for k in OUTPUT_KEYS}
    lines = out["on_screen_lines"]
    if not isinstance(lines, list):
        lines = [str(lines)]
    lines = [str(x).strip() for x in lines if str(x).strip()]
    out["on_screen_lines"] = lines

    hing = out["on_screen_lines_hinglish"]
    if not isinstance(hing, list):
        hing = [str(hing)] if hing else []
    hing = [str(x).strip() for x in hing if str(x).strip()]
    if len(hing) != len(lines):
        # mirror what we can, fall back to the Hindi line itself
        out["on_screen_lines_hinglish"] = [
            hing[i] if i < len(hing) else lines[i] for i in range(len(lines))
        ]
    else:
        out["on_screen_lines_hinglish"] = hing

    tags = out["hashtags"]
    if not isinstance(tags, list):
        tags = [str(tags)]
    out["hashtags"] = [str(t).strip() for t in tags if str(t).strip()]
    # always lead with #Shorts
    if not any(str(t).lower() == "#shorts" for t in out["hashtags"]):
        out["hashtags"].insert(0, "#Shorts")

    out["mode"] = mode
    out["cta"] = raw.get("cta", lines[-1] if lines else "")
    out["target_duration"] = spec["duration"]
    out["voice"] = spec["voice"]
    out["rate"] = spec["rate"]
    out["script_id"] = uuid.uuid4().hex[:12]
    out["generated_at"] = time.time()
    return out


def _writeout(script: dict) -> Path:
    out_dir = get_config().data_dir / "shorts"
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(script["generated_at"]))
    p = out_dir / f"{stamp}-{script['mode']}-{script['script_id']}.json"
    p.write_text(json.dumps(script, indent=2, ensure_ascii=False),
                 encoding="utf-8")
    return p


def generate(mode: str = "myth", topic: Optional[str] = None,
             save: bool = True, allow_api: bool = True) -> dict:
    """Generate one script. LLM first (if allow_api + endpoint ready),
    corrective retry on word-count miss, then offline template."""
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    spec = SPECS[mode]
    lo, hi = spec["words"]
    cfg = get_config()

    script: Optional[dict] = None
    if allow_api and cfg.freellm_ready()[0]:
        hint = ""
        for attempt in (1, 2, 3):
            try:
                raw = _llm_call(cfg, mode, topic, retry_hint=hint)
                candidate = _normalize(raw, mode)
                nar = candidate["narration_script"]
                # Devanagari gate: narration must be Hindi, not romanized.
                if not _has_devanagari(nar):
                    hint = ("written in romanized/English script, not Hindi "
                            "Devanagari. Rewrite narration_script and "
                            "on_screen_lines in Hindi Devanagari (a-z Roman "
                            "is allowed ONLY in on_screen_lines_hinglish). "
                            "Return the full corrected JSON.")
                    print(f"[script_writer] romanized output; retrying "
                          f"(Devanagari required).", file=sys.stderr)
                    continue
                wc = _word_count(nar)
                if lo <= wc <= hi:
                    candidate["source"] = "freellm"
                    script = candidate
                    break
                wc_hint = (f"too long ({wc} words, need {lo}-{hi}) — "
                            f"cut it down to fit {lo}-{hi} words; the twist "
                            f"must still land in the final two lines"
                            if wc > hi
                            else f"too short ({wc} words, need {lo}-{hi})")
                hint = (f"{hint}; ".rstrip("; ") + wc_hint if hint else wc_hint)
                print(f"[script_writer] {wc_hint}; retrying.", file=sys.stderr)
            except Exception as exc:  # noqa: BLE001
                print(f"[script_writer] LLM attempt {attempt} failed: {exc}",
                      file=sys.stderr)
        if script is None:
            ok, reason = cfg.freellm_ready()
            print(f"[script_writer] Using offline template "
                  f"({reason if not ok else 'requirements not met after 3 '
                  f'LLM attempts'})", file=sys.stderr)

    if script is None:
        script = json.loads(json.dumps(BUILTIN_TEMPLATES[mode]))
        script["mode"] = mode
        script["target_duration"] = spec["duration"]
        script["voice"] = spec["voice"]
        script["rate"] = spec["rate"]
        script["topic"] = topic or script.get("topic", "")
        script["source"] = f"fallback:{mode}"
        script["script_id"] = uuid.uuid4().hex[:12]
        script["generated_at"] = time.time()
        if save:
            p = _writeout(script)
            print(f"[script_writer] Saved offline template -> {p}",
                  file=sys.stderr)
        return script

    print(f"[script_writer] LLM ok, {_word_count(script['narration_script'])} "
          f"words", file=sys.stderr)
    if save:
        p = _writeout(script)
        print(f"[script_writer] Saved -> {p}", file=sys.stderr)
    return script


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--mode", choices=MODES, default="myth")
    ap.add_argument("--topic", help="Topic/prompt seed for this script")
    ap.add_argument("--save", action="store_true",
                    help="Also write JSON to data/shorts/")
    ap.add_argument("--no-api", action="store_true",
                    help="Skip the LLM; use the offline template directly")
    ap.add_argument("--json-only", action="store_true")
    args = ap.parse_args(argv)

    script = generate(mode=args.mode, topic=args.topic,
                      save=args.save or args.json_only,
                      allow_api=not args.no_api)

    if args.json_only:
        print(json.dumps(script, indent=2, ensure_ascii=False))
    else:
        print(json.dumps(script, indent=2, ensure_ascii=False))
        print()
        print("NARRATION:", file=sys.stderr)
        print(script["narration_script"], file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

import os
import re
import time
from pathlib import Path
from flask import Flask, jsonify, request, send_from_directory
from google import genai
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
ENV_PATH = BASE_DIR / ".env"


def load_local_env():
    """Load key=value pairs from a local .env file if present."""
    if not ENV_PATH.exists():
        return
    for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_local_env()

app = Flask(__name__, static_folder=str(BASE_DIR / "static"))

GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_FALLBACK_MODELS = (GEMINI_MODEL, "gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemma-4-31b-it")
TRANSIENT_MARKERS = ("503", "429", "service_unavailable", "high demand", "overloaded", "unavailable", "resource_exhausted", "timeout", "timed out")
FALLBACK_MARKERS = TRANSIENT_MARKERS + ("404", "not_found", "no longer available")


def build_client(api_key: str) -> genai.Client:
    return genai.Client(
        api_key=api_key,
        http_options={
            "timeout": 25000,
            "retry_options": {"attempts": 1},
        },
    )


def is_transient_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(marker in msg for marker in TRANSIENT_MARKERS)


def should_fallback(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(marker in msg for marker in FALLBACK_MARKERS)


def create_interaction_with_fallback(client: genai.Client, *, input_text: str, response_format=None):
    """Call Gemini Interactions API with fast retry + model fallback on 503/429/timeout/404 spikes."""
    last_exc = None
    for idx, model_name in enumerate(GEMINI_FALLBACK_MODELS):
        attempts = 2 if idx == 0 else 1
        for attempt in range(attempts):
            try:
                kwargs = {
                    "model": model_name,
                    "input": input_text,
                    "generation_config": {"thinking_level": "low"},
                    "store": False,
                }
                if response_format is not None:
                    kwargs["response_format"] = response_format
                interaction = client.interactions.create(**kwargs)
                return interaction, model_name
            except Exception as exc:
                last_exc = exc
                if not should_fallback(exc):
                    raise
                if attempt + 1 < attempts:
                    time.sleep(0.6)
    raise last_exc


BASELINE_BANK_SLABS = {
    "home": [
        ("Bank of Baroda", "Public Sector", 8.40, 10.60, "Up to 0.50% + GST", "Competitive public-sector home loan rates for strong CIBIL profiles."),
        ("State Bank of India (SBI)", "Public Sector", 8.50, 9.65, "0.35% + GST", "Lowest starting spreads for salaried & govt applicants with 750+ CIBIL."),
        ("Kotak Mahindra Bank", "Private Bank", 8.70, 9.60, "Up to 0.50% + GST", "Fast digital sanction and doorstep documentation."),
        ("HDFC Bank", "Private Bank", 8.75, 9.65, "Up to 0.50% + GST", "Wide property approval network and quick disbursement."),
        ("ICICI Bank", "Private Bank", 8.75, 9.80, "0.50% - 1.00% + GST", "Flexible tenure options and instant pre-approved offers."),
        ("Axis Bank", "Private Bank", 8.75, 9.65, "Up to 1.00% + GST", "Good balance-transfer and top-up options."),
    ],
    "car": [
        ("Bank of Baroda", "Public Sector", 8.70, 11.45, "0.50% + GST", "Lower public-sector auto rates with minimal foreclosure charges."),
        ("State Bank of India (SBI)", "Public Sector", 8.85, 9.80, "Nil - ₹1,500", "Zero/low processing fee promos and up to 90% on-road financing."),
        ("Canara Bank", "Public Sector", 8.85, 11.30, "0.25% + GST", "Attractive rates for salaried and govt borrowers."),
        ("HDFC Bank", "Private Bank", 9.20, 11.50, "Up to ₹5,500", "Rapid dealer-desk approval for new cars."),
        ("ICICI Bank", "Private Bank", 9.10, 11.65, "Up to 1.00%", "Instant digital pre-approval for existing account holders."),
        ("Axis Bank", "Private Bank", 9.20, 11.80, "₹3,500 - ₹7,000", "Flexible 1-to-7 year auto loan tenures."),
    ],
    "education": [
        ("State Bank of India (SBI)", "Public Sector", 8.15, 11.15, "Nil (up to ₹20L)", "Scholar Loan scheme offers subsidized rates for premier institutes."),
        ("Bank of Baroda", "Public Sector", 8.15, 11.05, "Nil", "Zero processing fee for domestic and abroad study loans."),
        ("Punjab National Bank (PNB)", "Public Sector", 8.55, 11.15, "Nil", "Wide Vidyalakshmi portal coverage for Indian & overseas courses."),
        ("HDFC Credila", "NBFC", 9.50, 13.25, "1.00% + GST", "Covers 100% of tuition and living expenses for abroad programs."),
        ("Axis Bank", "Private Bank", 9.75, 13.70, "Up to 2.00% + GST", "Quick unsecured limits for top global universities."),
    ],
    "gold": [
        ("State Bank of India (SBI)", "Public Sector", 8.75, 9.85, "0.50% + GST", "Among the lowest gold loan rates in India."),
        ("Bank of Baroda", "Public Sector", 9.15, 10.90, "0.25% + GST", "High per-gram LTV with bullet and EMI repayment."),
        ("HDFC Bank", "Private Bank", 9.50, 14.50, "Up to 1.00%", "Same-day branch disbursal against gold ornaments."),
        ("Muthoot Finance", "NBFC", 11.90, 22.00, "Nil - 0.50%", "Instant walk-in gold loan with minimal paperwork."),
        ("Manappuram Finance", "NBFC", 12.00, 24.00, "Nominal", "Flexible short-tenure doorstep gold loan plans."),
    ],
    "business": [
        ("State Bank of India (SBI)", "Public Sector", 9.50, 13.50, "0.50% - 1.00%", "Lower rates for CGTMSE/collateral-backed MSME facilities."),
        ("Bank of Baroda", "Public Sector", 9.75, 13.85, "0.50% - 1.00%", "Good working capital and term loan options for established businesses."),
        ("HDFC Bank", "Private Bank", 10.75, 18.00, "Up to 2.00% + GST", "Fast collateral-free business loans with 2+ yrs ITR."),
        ("ICICI Bank", "Private Bank", 11.00, 18.50, "Up to 2.00% + GST", "Overdraft and term facilities linked to current account turnover."),
        ("Bajaj Finserv", "NBFC", 14.00, 24.00, "Up to 2.95% + GST", "Quick digital approval with Flexi hybrid overdraft."),
    ],
    "personal": [
        ("State Bank of India (SBI)", "Public Sector", 10.30, 14.50, "Up to 1.50% + GST", "Lowest rates for salaried employees with salary account."),
        ("HDFC Bank", "Private Bank", 10.75, 18.00, "Up to ₹4,999 + GST", "10-second pre-approved disbursal for existing salary customers."),
        ("ICICI Bank", "Private Bank", 10.80, 17.50, "Up to 2.00% + GST", "Fast digital KYC and flexible 12–60 month tenure."),
        ("Axis Bank", "Private Bank", 10.99, 18.50, "Up to 2.00% + GST", "Competitive rates for 750+ CIBIL salaried applicants."),
        ("Kotak Mahindra Bank", "Private Bank", 10.99, 17.99, "Up to 3.00% + GST", "Quick online sanction for salaried profiles."),
        ("Bajaj Finserv", "NBFC", 11.50, 22.00, "Up to 3.93% + GST", "Broader eligibility if bank norms are tight."),
    ],
}


def build_baseline_indian_banks(
    *,
    loan_purpose: str,
    loan_amount: float,
    tenure: int,
    credit_score: int,
    employment: str,
    eligibility: str,
) -> dict:
    p_low = loan_purpose.lower()
    key = "personal"
    for k in ("home", "car", "education", "gold", "business"):
        if k in p_low:
            key = k
            break

    # Score position factor (0.0 = best rate near min_rate, 1.0 = near max_rate)
    if credit_score >= 800:
        pos = 0.08
    elif credit_score >= 750:
        pos = 0.22
    elif credit_score >= 700:
        pos = 0.45
    elif credit_score >= 650:
        pos = 0.72
    else:
        pos = 0.95

    emp_low = employment.lower()
    if "govt" in emp_low:
        pos = max(0.0, pos - 0.12)
    elif "freelancer" in emp_low or "self" in emp_low:
        pos = min(1.0, pos + 0.12)

    chance = "High" if eligibility == "approved" and credit_score >= 720 else ("Moderate" if credit_score >= 650 and eligibility != "declined" else "Low")

    banks_out = []
    for name, btype, min_r, max_r, fee, note in BASELINE_BANK_SLABS[key]:
        est_r = round(min_r + (max_r - min_r) * pos, 2)
        emi = calc_emi(loan_amount, est_r, tenure)
        total_int = max(0.0, emi * tenure - loan_amount)
        bank_chance = chance
        if btype == "NBFC" and chance == "Moderate":
            bank_chance = "High"
        banks_out.append({
            "bank_name": name,
            "bank_type": btype,
            "min_rate": round(min_r, 2),
            "max_rate": round(max_r, 2),
            "estimated_rate": est_r,
            "processing_fee": fee,
            "approval_chance": bank_chance,
            "highlight": note,
            "monthly_emi": round(emi),
            "total_interest": round(total_int),
        })

    banks_out.sort(key=lambda b: b["estimated_rate"])
    return {
        "ok": True,
        "model": "baseline-india-fallback",
        "fallback": True,
        "summary": (
            f"Gemini AI servers are temporarily busy (503/429). Based on your {credit_score} CIBIL score and {employment} profile for a {loan_purpose}, "
            f"public sector banks start around {banks_out[0]['estimated_rate']:.2f}% p.a., while private banks offer faster digital processing."
        ),
        "banks": banks_out,
        "disclaimer": "Indicative Indian bank baseline estimates (shown while Gemini AI is temporarily busy). Click Retry Live AI to fetch fresh Gemini insights.",
    }


class BankOffer(BaseModel):
    bank_name: str = Field(description="Official Indian bank or lender name, e.g. State Bank of India (SBI)")
    bank_type: str = Field(description="One of: Public Sector, Private Bank, NBFC")
    min_rate: float = Field(description="Minimum typical annual interest rate percentage in India")
    max_rate: float = Field(description="Maximum typical annual interest rate percentage in India")
    estimated_rate: float = Field(description="Estimated personalized annual interest rate percentage for this applicant")
    processing_fee: str = Field(description="Typical processing fee in India, e.g. '0.35% + GST' or 'Up to 1%'")
    approval_chance: str = Field(description="One of: High, Moderate, Low")
    highlight: str = Field(description="Short 1-sentence reason why this bank fits or what to watch out for")


class IndianBankReport(BaseModel):
    summary: str = Field(description="2-sentence personalized summary of Indian bank options for this applicant")
    banks: list[BankOffer] = Field(description="5 to 6 major Indian banks/lenders sorted from lowest to highest estimated_rate")
    disclaimer: str = Field(description="Short disclaimer that interest rates are indicative and subject to bank verification")


def get_api_key(override_key: str | None = None) -> str:
    if override_key and override_key.strip():
        return override_key.strip()
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


def save_api_key(api_key: str) -> None:
    os.environ["GEMINI_API_KEY"] = api_key
    lines = []
    if ENV_PATH.exists():
        lines = [
            line for line in ENV_PATH.read_text(encoding="utf-8").splitlines()
            if not line.strip().startswith("GEMINI_API_KEY=")
        ]
    lines.append(f"GEMINI_API_KEY={api_key}")
    ENV_PATH.write_text("\n".join(lines).strip() + "\n", encoding="utf-8")


def calc_emi(principal: float, annual_rate: float, months: int) -> float:
    if months <= 0 or principal <= 0:
        return 0.0
    mr = annual_rate / 12.0 / 100.0
    if mr == 0:
        return principal / months
    factor = (1.0 + mr) ** months
    return principal * mr * factor / (factor - 1.0)


@app.before_request
def handle_preflight():
    if request.method == "OPTIONS" and request.path.startswith("/api/"):
        return ("", 204)


@app.after_request
def add_cors_headers(response):
    if request.path.startswith("/api/"):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Gemini-Api-Key"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.route("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/static/<path:path>")
def static_files(path):
    return send_from_directory(BASE_DIR / "static", path)


@app.route("/api/gemini-status", methods=["GET"])
def gemini_status():
    return jsonify({"configured": bool(get_api_key()), "model": GEMINI_MODEL})


@app.route("/api/gemini-key", methods=["POST"])
def set_gemini_key():
    data = request.get_json(silent=True) or {}
    api_key = (data.get("apiKey") or "").strip()
    if not api_key:
        return jsonify({"ok": False, "error": "Please provide a valid Gemini API key."}), 400
    save_api_key(api_key)
    return jsonify({"ok": True, "configured": True})


@app.route("/api/indian-bank-rates", methods=["POST"])
def indian_bank_rates():
    data = request.get_json(silent=True) or {}
    api_key = get_api_key(request.headers.get("X-Gemini-Api-Key"))
    if not api_key:
        return jsonify({
            "ok": False,
            "code": "MISSING_API_KEY",
            "error": "Gemini API key is not configured yet. Add GEMINI_API_KEY to .env or enter it in settings."
        }), 400

    try:
        loan_amount = float(data.get("loanAmount") or 0)
        tenure = int(data.get("tenure") or 0)
        income = float(data.get("income") or 0)
        existing_emi = float(data.get("existingEMI") or 0)
        credit_score = int(data.get("creditScore") or 700)
        employment = str(data.get("employment") or "Salaried")
        loan_purpose = str(data.get("loanPurpose") or "Personal Loan")
        eligibility = str(data.get("eligibility") or "approved")
        estimated_rate = float(data.get("estimatedRate") or 9.5)
    except (TypeError, ValueError):
        return jsonify({"ok": False, "error": "Invalid loan profile parameters."}), 400

    if loan_amount <= 0 or tenure <= 0:
        return jsonify({"ok": False, "error": "Loan amount and tenure must be positive."}), 400

    prompt = f"""You are an expert Indian banking & loan advisor.
Given the following applicant profile in India, recommend 5 to 6 major Indian banks/NBFCs that offer this type of loan, with realistic current Indian interest rate ranges (% p.a.) and a personalized estimated rate for this applicant's CIBIL score and employment type.

Applicant Profile (India):
- Loan Type / Purpose: {loan_purpose}
- Loan Amount Requested: ₹{loan_amount:,.0f}
- Preferred Tenure: {tenure} months ({tenure / 12:.1f} years)
- Monthly Income: ₹{income:,.0f}
- Existing Monthly EMIs: ₹{existing_emi:,.0f}
- Employment Type: {employment}
- CIBIL / Credit Score: {credit_score}
- Pre-Eligibility Status: {eligibility}
- Baseline Calculator Rate: {estimated_rate:.2f}% p.a.

Instructions:
1. Include relevant major Indian lenders for {loan_purpose} (such as SBI, HDFC Bank, ICICI Bank, Bank of Baroda, Punjab National Bank, Axis Bank, Kotak Mahindra Bank, Canara Bank, or Bajaj Finserv / Muthoot for NBFC/gold/personal loans where appropriate).
2. For each bank, provide realistic Indian market interest rate slabs (min_rate, max_rate) and a personalized estimated_rate (% p.a.) based on their CIBIL score ({credit_score}) and employment ({employment}).
3. Ensure estimated_rate is between min_rate and max_rate (or close to max_rate/slightly above if credit score < 650).
4. Sort banks from lowest estimated_rate to highest estimated_rate.
5. Keep highlights concise, practical, and tailored to Indian banking norms."""

    try:
        client = build_client(api_key)
        interaction, used_model = create_interaction_with_fallback(
            client,
            input_text=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": IndianBankReport.model_json_schema(),
            },
        )
        parsed = IndianBankReport.model_validate_json(interaction.output_text)

        banks_out = []
        for bank in sorted(parsed.banks, key=lambda b: b.estimated_rate):
            emi = calc_emi(loan_amount, bank.estimated_rate, tenure)
            total_interest = max(0.0, emi * tenure - loan_amount)
            banks_out.append({
                "bank_name": bank.bank_name,
                "bank_type": bank.bank_type,
                "min_rate": round(bank.min_rate, 2),
                "max_rate": round(bank.max_rate, 2),
                "estimated_rate": round(bank.estimated_rate, 2),
                "processing_fee": bank.processing_fee,
                "approval_chance": bank.approval_chance,
                "highlight": bank.highlight,
                "monthly_emi": round(emi),
                "total_interest": round(total_interest),
            })

        return jsonify({
            "ok": True,
            "model": used_model,
            "summary": parsed.summary,
            "banks": banks_out,
            "disclaimer": parsed.disclaimer,
        })
    except Exception as exc:
        if is_transient_error(exc):
            return jsonify(build_baseline_indian_banks(
                loan_purpose=loan_purpose,
                loan_amount=loan_amount,
                tenure=tenure,
                credit_score=credit_score,
                employment=employment,
                eligibility=eligibility,
            ))
        return jsonify({
            "ok": False,
            "error": f"Gemini API error: {str(exc)}"
        }), 502


LOAN_ONLY_REFUSAL = (
    "I am LoanBot AI, so I can only answer loan-related questions "
    "(such as loan eligibility, EMIs, interest rates, CIBIL score, and Indian banks). "
    "Please ask me something about your loan!"
)

LOAN_KEYWORDS = (
    "loan", "emi", "interest", "rate", "bank", "nbfc", "cibil", "credit",
    "score", "foir", "tenure", "repay", "prepay", "prepayment", "foreclos",
    "eligible", "eligibility", "sanction", "disburs", "processing", "fee",
    "collateral", "mortgage", "home", "car", "personal", "education", "gold",
    "business", "sbi", "hdfc", "icici", "axis", "kotak", "bob", "baroda", "pnb",
    "rbi", "itr", "salary", "income", "co-applicant", "guarantor", "principal",
)

MATH_EXPR_RE = re.compile(r"^\s*(?:what\s+is\s+|calculate\s+|solve\s+)?[0-9\.\s\+\-\*\/\%\(\)\^\=]+\??\s*$", re.I)


def is_offtopic_math(question: str) -> bool:
    q = question.strip().lower()
    if any(kw in q for kw in LOAN_KEYWORDS):
        return False
    if MATH_EXPR_RE.match(q) and any(op in q for op in ("+", "-", "*", "/", "%", "^", "=")):
        return True
    return False


@app.route("/api/ask-gemini", methods=["POST"])
def ask_gemini():
    data = request.get_json(silent=True) or {}
    api_key = get_api_key(request.headers.get("X-Gemini-Api-Key"))
    if not api_key:
        return jsonify({
            "ok": False,
            "code": "MISSING_API_KEY",
            "error": "Gemini API key is not configured yet."
        }), 400

    question = (data.get("question") or "").strip()
    if not question:
        return jsonify({"ok": False, "error": "Question cannot be empty."}), 400

    if is_offtopic_math(question):
        return jsonify({"ok": True, "model": "guard", "answer": LOAN_ONLY_REFUSAL})

    profile = data.get("profile") or {}
    banks = data.get("banks") or []

    bank_lines = "\n".join(
        f"- {b.get('bank_name')} ({b.get('bank_type')}): {b.get('estimated_rate')}% p.a. "
        f"(slab {b.get('min_rate')}%-{b.get('max_rate')}%), EMI ₹{b.get('monthly_emi')}, "
        f"Approval: {b.get('approval_chance')}"
        for b in banks
    ) or "No bank list fetched yet."

    prompt = f"""You are LoanBot AI, a strict Indian loan & banking assistant.
STRICT SCOPE RULE:
- You ONLY answer questions related to loans, loan eligibility, EMIs, interest rates, CIBIL/credit scores, FOIR, Indian banks/NBFCs, loan prepayment, and loan documentation.
- If the user asks ANYTHING unrelated to loans or loan banking (for example: general math like "2+2", coding, weather, jokes, sports, recipes, trivia, general chat, etc.), DO NOT answer it. Instead reply ONLY with this exact sentence:
"{LOAN_ONLY_REFUSAL}"
- For valid loan-related questions, answer concisely (under 140 words) in clear, friendly plain text with bullet points if helpful, tailored to India (INR ₹, CIBIL, RBI/Indian bank norms).

User's Loan Profile:
- Loan Purpose: {profile.get('loanPurpose')}
- Amount: ₹{profile.get('loanAmount')}
- Tenure: {profile.get('tenure')} months
- Monthly Income: ₹{profile.get('income')}
- Existing EMIs: ₹{profile.get('existingEMI')}
- Employment: {profile.get('employment')}
- CIBIL Score: {profile.get('creditScore')}
- Eligibility: {profile.get('eligibility')}

Indian Bank Estimates Shown:
{bank_lines}

User Question: {question}"""

    try:
        client = build_client(api_key)
        interaction, used_model = create_interaction_with_fallback(client, input_text=prompt)
        return jsonify({"ok": True, "model": used_model, "answer": (interaction.output_text or "").strip()})
    except Exception as exc:
        status = 503 if is_transient_error(exc) else 502
        return jsonify({
            "ok": False,
            "error": f"Gemini API error: {str(exc)}"
        }), status


if __name__ == "__main__":
    print("🏦 LoanBot AI running at http://localhost:5000")
    app.run(debug=True, port=5000)

import re
import json
import os
from dataclasses import dataclass, field
from typing import Optional
 
 
# ─────────────────────────────────────────────
#  CONFIGURATION GROK / xAI
# ─────────────────────────────────────────────
 
GROK_BASE_URL = "https://api.x.ai/v1"
GROK_DEFAULT_MODEL = os.getenv("XAI_MODEL", "grok-3")
GROK_MAX_TOKENS = int(os.getenv("XAI_MAX_TOKENS", "8192"))
 
 
# ─────────────────────────────────────────────
#  MODÈLES DE DONNÉES
# ─────────────────────────────────────────────
 
@dataclass
class CodeReview:
    """Résultat structuré d'une analyse de code."""
    score: int
    bugs: list[str] = field(default_factory=list)
    suggestions: list[str] = field(default_factory=list)
    refactored_code: str = ""
    language: str = "unknown"
    model_used: str = GROK_DEFAULT_MODEL
    error: Optional[str] = None
 
    def to_dict(self) -> dict:
        return {
            "score": self.score,
            "bugs": self.bugs,
            "suggestions": self.suggestions,
            "refactored_code": self.refactored_code,
            "language": self.language,
            "model_used": self.model_used,
            "error": self.error,
        }
 
 
# ─────────────────────────────────────────────
#  1. DÉTECTION DU LANGAGE
# ─────────────────────────────────────────────
 
_LANGUAGE_SIGNATURES: dict[str, list[str]] = {
    "python":     [r"\bdef\b", r"\bimport\b", r"\bprint\s*\(", r":\s*$", r"\bself\b"],
    "javascript": [r"\bconst\b", r"\blet\b", r"\bvar\b", r"=>\s*{", r"console\.log"],
    "typescript": [r":\s*(string|number|boolean|any)\b", r"\binterface\b", r"\btype\b.*="],
    "java":       [r"\bpublic\s+class\b", r"\bSystem\.out\b", r"\bvoid\b", r"\bimport\s+java"],
    "go":         [r"\bfunc\b", r"\bpackage\b", r":=", r"\bfmt\.Print"],
    "rust":       [r"\bfn\b", r"\blet\s+mut\b", r"\bprintln!", r"\buse\s+std"],
    "php":        [r"<\?php", r"\$[a-zA-Z_]", r"echo\s+"],
    "ruby":       [r"\bdef\b", r"\bend\b", r"\bputs\b", r"\brequire\b"],
    "c":          [r"#include\s*<", r"\bprintf\s*\(", r"\bint\s+main\s*\("],
    "cpp":        [r"#include\s*<iostream>", r"\bstd::", r"\bcout\s*<<"],
}
 
def detect_language(code: str) -> str:
    """
    Détecte automatiquement le langage de programmation
    en analysant les signatures syntaxiques du code.
 
    Args:
        code: Code source à analyser.
 
    Returns:
        Nom du langage détecté, ex: "python", ou "unknown".
 
    Exemple:
        >>> detect_language("func main() { fmt.Println('hi') }")
        'go'
    """
    if not code or not code.strip():
        return "unknown"
 
    scores: dict[str, int] = {}
    for lang, patterns in _LANGUAGE_SIGNATURES.items():
        count = sum(1 for p in patterns if re.search(p, code, re.MULTILINE))
        if count > 0:
            scores[lang] = count
 
    return max(scores, key=lambda l: scores[l]) if scores else "unknown"
 
 
# ─────────────────────────────────────────────
#  2. CONSTRUCTION DU PROMPT
# ─────────────────────────────────────────────
 
def build_prompt(code: str, language: str) -> str:
    """
    Construit le prompt d'analyse pour le modèle (JSON strict).
    """
    return f"""Analyse ce code {language} et retourne un JSON avec :
{{ "score": 0-100, "bugs": [...], "suggestions": [...], "refactored_code": "..." }}

Règles :
- Réponds UNIQUEMENT avec un objet JSON valide (pas de markdown, pas de texte hors JSON).
- "score" : entier de 0 à 100 (qualité globale : lisibilité, robustesse, bonnes pratiques).
- "bugs" : liste de chaînes décrivant bugs potentiels ou risques (sécurité, logique, edge cases).
- "suggestions" : liste de chaînes (refactoring, nommage, structure, performance, tests).
- "refactored_code" : une seule chaîne contenant le code source amélioré (tu peux utiliser de vrais retours ligne dans la valeur JSON).

Barème indicatif du score :
90-100 production-ready ; 70-89 solide avec détails à peaufiner ; 50-69 correct mais perfectible ;
30-49 problèmes notables ; 0-29 à revoir en profondeur.

Code à analyser ({language}) :

{code}
"""
 
 
# ─────────────────────────────────────────────
#  3. APPEL À L'API GROK (xAI)
# ─────────────────────────────────────────────
 
def call_grok_api(
    prompt: str,
    api_key: Optional[str] = None,
    model: str = GROK_DEFAULT_MODEL,
    max_tokens: int = GROK_MAX_TOKENS,
    temperature: float = 0.2,       # Faible temp pour réponses JSON stables
) -> str:
    """
    Envoie le prompt à l'API xAI (Grok) via le SDK OpenAI.
 
    L'API xAI est 100% compatible OpenAI — il suffit de changer
    le base_url et la clé API.
 
    Args:
        prompt:      Prompt complet à envoyer.
        api_key:     Clé API xAI. Si None, lit XAI_API_KEY
                     depuis les variables d'environnement.
        model:       Modèle Grok ("grok-3", "grok-2", "grok-beta").
        max_tokens:  Nombre max de tokens en réponse.
        temperature: Température de génération (0.0 → 1.0).
 
    Returns:
        Texte brut de la réponse de Grok.
 
    Raises:
        ValueError:  Si aucune clé API n'est trouvée.
        RuntimeError: Si l'appel API échoue.
 
    Exemple:
        >>> raw = call_grok_api("Analyse ce code python : def foo(): pass")
        >>> print(raw[:100])
        '{"score": 70, "bugs": [], ...'
    """
    try:
        from openai import OpenAI, APIError
    except ImportError:
        raise RuntimeError(
            "SDK OpenAI manquant. Installez-le : pip install openai"
        )
 
    key = api_key or os.getenv("XAI_API_KEY")
    if not key:
        raise ValueError(
            "Clé API xAI manquante.\n"
            "Obtenez-la sur https://console.x.ai\n"
            "Puis : export XAI_API_KEY='xai-...'"
        )
 
    client = OpenAI(
        api_key=key,
        base_url=GROK_BASE_URL,     # ← Seul changement vs OpenAI standard
    )
 
    try:
        response = client.chat.completions.create(
            model=model,
            max_tokens=max_tokens,
            temperature=temperature,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Tu es un expert en review de code. "
                        "Tu réponds UNIQUEMENT en JSON valide, "
                        "sans aucun texte supplémentaire."
                    ),
                },
                {
                    "role": "user",
                    "content": prompt,
                },
            ],
        )
        return response.choices[0].message.content or ""
 
    except APIError as exc:
        raise RuntimeError(f"Erreur API Grok (xAI) : {exc}") from exc
 
 
# ─────────────────────────────────────────────
#  4. PARSING DE LA RÉPONSE JSON
# ─────────────────────────────────────────────
 
def parse_ai_response(raw_text: str) -> dict:
    """
    Extrait et valide le JSON retourné par Grok.
 
    3 stratégies de parsing dans l'ordre :
      1. Parsing direct (réponse déjà propre)
      2. Suppression des blocs markdown ```json ... ```
      3. Extraction par accolades { ... }
 
    Args:
        raw_text: Texte brut retourné par Grok.
 
    Returns:
        Dictionnaire validé avec : score, bugs, suggestions, refactored_code.
 
    Raises:
        ValueError: Si aucune stratégie ne produit un JSON valide.
    """
    if not raw_text or not raw_text.strip():
        raise ValueError("Réponse Grok vide.")
 
    # Stratégie 1 — parsing direct
    try:
        return _validate_review_dict(json.loads(raw_text.strip()))
    except (json.JSONDecodeError, KeyError):
        pass
 
    # Stratégie 2 — suppression markdown
    cleaned = re.sub(r"```(?:json)?", "", raw_text).replace("```", "").strip()
    try:
        return _validate_review_dict(json.loads(cleaned))
    except (json.JSONDecodeError, KeyError):
        pass
 
    # Stratégie 3 — extraction par accolades
    first = cleaned.find("{")
    last = cleaned.rfind("}")
    if first != -1 and last > first:
        try:
            return _validate_review_dict(json.loads(cleaned[first : last + 1]))
        except (json.JSONDecodeError, KeyError):
            pass
 
    raise ValueError(
        f"Impossible de parser la réponse Grok en JSON.\n"
        f"Réponse brute : {raw_text[:400]}"
    )
 
 
def _validate_review_dict(data: dict) -> dict:
    """
    Valide et normalise le dictionnaire de review.
    Applique des valeurs par défaut pour les champs manquants.
    """
    return {
        "score":           max(0, min(100, int(data.get("score", 50)))),
        "bugs":            [str(b) for b in data.get("bugs", [])],
        "suggestions":     [str(s) for s in data.get("suggestions", [])],
        "refactored_code": str(data.get("refactored_code", "")),
    }
 
 
# ─────────────────────────────────────────────
#  5. MÉTHODE PRINCIPALE — ORCHESTRATION
# ─────────────────────────────────────────────
 
def analyze_code(
    code: str,
    language: Optional[str] = None,
    api_key: Optional[str] = None,
    model: str = GROK_DEFAULT_MODEL,
) -> CodeReview:
    """
    Méthode principale du AI Code Reviewer (version Grok).
 
    Orchestre toutes les étapes :
      1. Validation de l'entrée
      2. Détection du langage (si non fourni)
      3. Construction du prompt
      4. Appel à l'API Grok (xAI)
      5. Parsing de la réponse JSON
      6. Retour d'un objet CodeReview
 
    Args:
        code:     Code source à analyser.
        language: Langage (optionnel, auto-détecté si absent).
        api_key:  Clé API xAI (optionnel, lit XAI_API_KEY sinon).
        model:    Modèle Grok à utiliser (défaut: grok-3).
 
    Returns:
        Objet CodeReview complet.
 
    Exemple:
        >>> review = analyze_code('''
        ...     def divide(a, b):
        ...         return a / b
        ...     print(divide(10, 0))
        ... ''', language="python")
        >>> print(review.score)      # ex: 35
        >>> print(review.bugs[0])    # "Division par zéro non gérée"
    """
    if not code or not code.strip():
        return CodeReview(score=0, error="Le code fourni est vide.")
 
    # Étape 1 — Détection du langage
    detected_lang = language or detect_language(code)
 
    try:
        # Étape 2 — Prompt
        prompt = build_prompt(code, detected_lang)
 
        # Étape 3 — Appel Grok
        raw_response = call_grok_api(prompt, api_key=api_key, model=model)
 
        # Étape 4 — Parsing
        parsed = parse_ai_response(raw_response)
 
        # Étape 5 — Résultat
        return CodeReview(
            score=parsed["score"],
            bugs=parsed["bugs"],
            suggestions=parsed["suggestions"],
            refactored_code=parsed["refactored_code"],
            language=detected_lang,
            model_used=model,
        )
 
    except (ValueError, RuntimeError) as exc:
        return CodeReview(
            score=0,
            language=detected_lang,
            model_used=model,
            error=str(exc),
        )
 
 
# ─────────────────────────────────────────────
#  6. FORMATAGE DE L'AFFICHAGE
# ─────────────────────────────────────────────
 
def format_review(review: CodeReview) -> str:
    """
    Formate un objet CodeReview en texte lisible pour
    le terminal ou les logs.
    """
    if review.error:
        return f"\n[ERREUR] {review.error}"
 
    def score_label(s: int) -> str:
        if s >= 80: return f"✅ Excellent ({s}/100)"
        if s >= 60: return f"🟡 Correct ({s}/100)"
        if s >= 40: return f"🟠 Moyen ({s}/100)"
        return f"🔴 Critique ({s}/100)"
 
    lines = [
        f"\n{'='*52}",
        f"  AI Code Review · Grok ({review.model_used})",
        f"  Langage : {review.language.upper()}",
        f"{'='*52}",
        f"\n📊 Score qualité : {score_label(review.score)}",
    ]
 
    if review.bugs:
        lines.append(f"\n🐛 Bugs détectés ({len(review.bugs)}) :")
        for i, bug in enumerate(review.bugs, 1):
            lines.append(f"  {i}. {bug}")
    else:
        lines.append("\n🐛 Aucun bug détecté.")
 
    if review.suggestions:
        lines.append(f"\n💡 Suggestions ({len(review.suggestions)}) :")
        for i, sug in enumerate(review.suggestions, 1):
            lines.append(f"  {i}. {sug}")
 
    if review.refactored_code:
        lines += [
            "\n🔧 Code refactorisé :",
            "-" * 40,
            review.refactored_code,
            "-" * 40,
        ]
 
    return "\n".join(lines)
 
 
# ─────────────────────────────────────────────
#  7. SERVEUR FASTAPI
# ─────────────────────────────────────────────
#
# Lancement :
#   uvicorn methodes.methode:app --reload --port 8000
#   (depuis le dossier backend : python -m uvicorn methodes.methode:app --reload)
 
try:
    from fastapi import FastAPI, HTTPException
    from fastapi.middleware.cors import CORSMiddleware
    from pydantic import BaseModel
 
    app = FastAPI(
        title="AI Code Reviewer — Grok",
        description="Analyse de code propulsée par Grok (xAI)",
        version="1.0.0",
    )
 
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
 
    SUGGESTED_MODELS = list(
        dict.fromkeys(
            [
                GROK_DEFAULT_MODEL,
                "grok-4",
                "grok-3",
                "grok-3-mini",
                "grok-2",
                "grok-beta",
            ]
        )
    )
 
    class AnalyzeRequest(BaseModel):
        code: str
        language: Optional[str] = None
        model: str = GROK_DEFAULT_MODEL
 
    class AnalyzeResponse(BaseModel):
        score: int
        bugs: list[str]
        suggestions: list[str]
        refactored_code: str
        language: str
        model_used: str
        error: Optional[str] = None
 
    @app.get("/health")
    def health():
        return {
            "status": "ok",
            "service": "AI Code Reviewer",
            "provider": "xAI / Grok",
            "default_model": GROK_DEFAULT_MODEL,
        }
 
    @app.get("/models")
    def list_models():
        """Exemples de noms de modèles (l'API xAI valide le nom réel)."""
        return {"models": SUGGESTED_MODELS, "default": GROK_DEFAULT_MODEL}
 
    @app.post("/analyze", response_model=AnalyzeResponse)
    def analyze_endpoint(req: AnalyzeRequest):
        """
        Body JSON : { "code": "...", "language": "python" | null, "model": "grok-3" | null }
        """
        if not req.code.strip():
            raise HTTPException(status_code=400, detail="Le champ 'code' est vide.")
 
        review = analyze_code(
            code=req.code,
            language=req.language,
            model=req.model,
        )
 
        if review.error and "Clé API" in review.error:
            raise HTTPException(status_code=500, detail=review.error)
 
        return AnalyzeResponse(**review.to_dict())
 
except ImportError:
    app = None  # type: ignore[misc, assignment]
 
 
def run_fastapi_app(host: str = "0.0.0.0", port: int = 8000) -> None:
    """Démarre uvicorn sur l'application `app` (si les dépendances sont installées)."""
    if app is None:
        print("Installez : pip install fastapi uvicorn pydantic openai")
        return
    import uvicorn
 
    uvicorn.run(app, host=host, port=port)
 
 
# ─────────────────────────────────────────────
#  POINT D'ENTRÉE
# ─────────────────────────────────────────────
 
if __name__ == "__main__":
    import sys
 
    if len(sys.argv) > 1 and sys.argv[1] in ("serve", "server", "--serve"):
        run_fastapi_app(port=int(os.getenv("PORT", "8000")))
    else:
        sample_code = """
def calculate_total(items):
    total = 0
    for i in range(len(items)):
        total = total + items[i]['price'] * items[i]['qty']
    return total
 
result = calculate_total([{'price': 10, 'qty': 2}, {'price': 5, 'qty': 3}])
print('Total: ' + result)   # BUG : TypeError — int + str
"""
        print("🤖 Analyse avec Grok (xAI)...\n")
        review = analyze_code(sample_code, language="python")
        print(format_review(review))
        print("\n--- Serveur API : python methodes/methode.py serve ---")
# Backend — Documentation complète

> **AI Code Reviewer** — Backend FastAPI + Groq (Llama 3.3)
> Projet n°6, Café Cursor Yaoundé #1 (18 avril 2026)

---

## Table des matières

1. [Vue d'ensemble](#1-vue-densemble)
2. [Stack technique](#2-stack-technique)
3. [Architecture du code](#3-architecture-du-code)
4. [Flux d'une requête](#4-flux-dune-requête)
5. [Configuration & variables d'environnement](#5-configuration--variables-denvironnement)
6. [Référence API](#6-référence-api)
7. [Modèles de données (Pydantic)](#7-modèles-de-données-pydantic)
8. [Prompt engineering](#8-prompt-engineering)
9. [Gestion d'erreurs](#9-gestion-derreurs)
10. [Sécurité](#10-sécurité)
11. [Performance & coûts](#11-performance--coûts)
12. [Intégration frontend](#12-intégration-frontend)
13. [Installation & exécution](#13-installation--exécution)
14. [Tests manuels](#14-tests-manuels)
15. [Troubleshooting](#15-troubleshooting)
16. [Roadmap & hors scope MVP](#16-roadmap--hors-scope-mvp)

---

## 1. Vue d'ensemble

Le backend expose une API REST minimaliste qui prend en entrée un extrait
de code source et un langage, l'envoie à un modèle Llama 3.3 hébergé sur
**Groq**, et renvoie une revue de code structurée en JSON.

**Caractéristiques** :

- **Stateless** : aucune base de données, chaque requête est indépendante.
- **Asynchrone** : tout le pipeline (`FastAPI` + `AsyncGroq`) est non-bloquant.
- **Validation stricte** : entrée et sortie validées par Pydantic v2.
- **JSON garanti** : `response_format=json_object` côté Groq + system prompt
  imposant un schéma strict + validation Pydantic post-réception.

**Périmètre fonctionnel** :

| Fonctionnalité MVP du cahier des charges | Prise en charge backend |
| ---------------------------------------- | ----------------------- |
| Analyse via IA au clic                   | `POST /api/review`      |
| Score de qualité du code                 | Champ `score` (0-100)   |
| Bugs potentiels détectés                 | Tableau `bugs[]`        |
| Suggestions de refactoring               | Tableau `suggestions[]` |
| Code corrigé (copie en un clic)          | Champ `refactored_code` |
| Sélection du langage                     | Enum `Language` (14 langages) |

---

## 2. Stack technique

| Couche | Technologie | Version | Rôle |
| ------ | ----------- | ------- | ---- |
| Runtime | Python | 3.10+ | Langage |
| Framework | FastAPI | 0.115.6 | API REST + OpenAPI auto |
| Serveur ASGI | Uvicorn (extras `standard`) | 0.32.1 | Hot reload, websockets, httptools |
| Validation | Pydantic | 2.10.4 | Modèles request/response |
| Config | pydantic-settings | 2.7.0 | Lecture `.env` typée |
| LLM SDK | groq | 0.13.1 | Client async Groq |
| Env loader | python-dotenv | 1.0.1 | (utilisé indirectement par pydantic-settings) |

**Modèle LLM par défaut** : `llama-3.3-70b-versatile`
**Alternatives** : `llama-3.1-8b-instant` (plus rapide, moins précis),
`mixtral-8x7b-32768`, `gemma2-9b-it`.

---

## 3. Architecture du code

```
backend/
├─ app/
│  ├─ __init__.py
│  ├─ main.py            # Point d'entrée FastAPI
│  ├─ config.py          # Settings (pydantic-settings)
│  ├─ schemas.py         # Modèles Pydantic (DTO)
│  ├─ prompts.py         # System prompt + builder
│  ├─ services/
│  │  ├─ __init__.py
│  │  └─ groq_client.py  # Wrapper async autour du SDK Groq
│  └─ routers/
│     ├─ __init__.py
│     └─ review.py       # Endpoints /api/health, /api/review
├─ .env                  # Secrets locaux (gitignored, à créer)
├─ .env.example          # Template
├─ openapi.json          # Schéma OpenAPI exporté (pour le frontend)
├─ requirements.txt
├─ README.md             # Quickstart
└─ DOCUMENTATION.md      # Ce fichier
```

### Responsabilités par fichier

| Fichier | Responsabilité |
| ------- | -------------- |
| [`app/main.py`](app/main.py) | Création de l'app FastAPI, CORS, exception handlers globaux, montage des routers, route racine `/`. |
| [`app/config.py`](app/config.py) | Classe `Settings` (lecture `.env`), helper `get_settings()` mémoïsé via `lru_cache`. |
| [`app/schemas.py`](app/schemas.py) | DTO Pydantic : `ReviewRequest`, `ReviewResponse`, `Bug`, `Suggestion`, enum `Language`, `ErrorResponse`. |
| [`app/prompts.py`](app/prompts.py) | `SYSTEM_PROMPT` (impose le schéma JSON), `build_user_prompt(code, language)`. |
| [`app/services/groq_client.py`](app/services/groq_client.py) | `GroqClient.review(code, language)` : appel Groq, parsing JSON, validation Pydantic. Lève `GroqServiceError`. |
| [`app/routers/review.py`](app/routers/review.py) | Routes `GET /api/health`, `POST /api/review`. Garde-fou taille code. |

### Pattern d'injection de dépendances

Toutes les dépendances (settings, client Groq) passent par
`fastapi.Depends`. Cela permet :

- Tester en remplaçant facilement (`app.dependency_overrides`)
- Mémoïsation via `@lru_cache` sur les factories
- Pas de variables globales mutables

```python
async def review_code(
    payload: ReviewRequest,
    settings: Settings = Depends(get_settings),
    groq: GroqClient = Depends(get_groq_client),
) -> ReviewResponse: ...
```

---

## 4. Flux d'une requête

```mermaid
flowchart TB
    Client[Frontend Monaco] -->|"POST /api/review"| API[FastAPI Router]
    API --> Validate[Pydantic ReviewRequest]
    Validate -->|"422 si invalide"| Error422[ErrorResponse]
    Validate --> SizeCheck{taille code &lt;= MAX_CODE_CHARS ?}
    SizeCheck -->|non| Error413[413 Payload Too Large]
    SizeCheck -->|oui| Build[build_user_prompt]
    Build --> GroqCall[GroqClient.review]
    GroqCall -->|"messages + json_object"| Llama[Groq Llama 3.3 70B]
    Llama --> RawJSON[Réponse JSON brute]
    RawJSON --> ParseJSON[json.loads]
    ParseJSON -->|"erreur"| Error502a[502 Bad Gateway]
    ParseJSON --> Validate2[ReviewResponse.model_validate]
    Validate2 -->|"schema mismatch"| Error502b[502 Bad Gateway]
    Validate2 --> Success[200 ReviewResponse]
    Success --> Client
```

### Étapes détaillées

1. **Réception HTTP** : FastAPI reçoit `POST /api/review` avec un body JSON.
2. **Validation entrée** (`ReviewRequest`) :
   - `code` : `str` non vide après strip
   - `language` : doit être dans l'enum `Language`
   - Erreur ⇒ `422 Unprocessable Entity` avec détail des champs fautifs
3. **Garde-fou taille** : si `len(code) > MAX_CODE_CHARS` ⇒ `413`.
4. **Construction du prompt** :
   - `SYSTEM_PROMPT` (rôle + schéma JSON exigé)
   - `user_prompt` = `f"Language: {language}\n...{code}"`
5. **Appel Groq** (`AsyncGroq.chat.completions.create`) :
   - `model` : configurable via `GROQ_MODEL`
   - `temperature=0.2` (faible variabilité, reproductible)
   - `max_tokens=2048` (suffisant pour ~500 lignes refactorisées)
   - `response_format={"type": "json_object"}` (force JSON)
   - Timeout : `GROQ_TIMEOUT_SECONDS` (30s)
6. **Parsing réponse** :
   - Extrait `completion.choices[0].message.content`
   - `json.loads(...)` → erreur ⇒ `502`
   - Force `payload["language"] = language` si absent (filet de sécurité)
   - `ReviewResponse.model_validate(payload)` → erreur ⇒ `502`
7. **Sérialisation sortie** : FastAPI sérialise `ReviewResponse` en JSON.

---

## 5. Configuration & variables d'environnement

Toute la configuration passe par [`app/config.py`](app/config.py) qui lit
le fichier `.env` au démarrage via `pydantic-settings`.

| Variable | Type | Défaut | Obligatoire | Description |
| -------- | ---- | ------ | ----------- | ----------- |
| `GROQ_API_KEY` | str | — | **OUI** | Clé Groq (format `gsk_...`). Récupérable sur <https://console.groq.com/keys>. |
| `GROQ_MODEL` | str | `llama-3.3-70b-versatile` | non | Identifiant du modèle Groq. |
| `GROQ_TIMEOUT_SECONDS` | float | `30.0` | non | Timeout de l'appel HTTP vers Groq. |
| `MAX_CODE_CHARS` | int | `20000` | non | Limite stricte sur la taille du code soumis. |
| `ALLOWED_ORIGINS` | str (CSV) | `localhost:5173,3000 + 127.0.0.1:5173,3000` | non | Liste d'origines CORS autorisées. |

**Règles** :

- Les noms de variables sont **case-insensitive** (`groq_api_key` fonctionne).
- Toute variable inconnue dans `.env` est ignorée (`extra="ignore"`).
- `get_settings()` est `@lru_cache` ⇒ chargé une seule fois au démarrage.
- Pour modifier en cours d'exécution : redémarrer Uvicorn (`--reload` détecte
  le changement de `.env`).

---

## 6. Référence API

Base URL en dev : `http://localhost:8000`
Documentation interactive : `http://localhost:8000/docs` (Swagger)
Schéma OpenAPI : `http://localhost:8000/openapi.json` (également exporté
dans [`backend/openapi.json`](openapi.json))

### `GET /`

Réponse 200 :

```json
{ "service": "ai-code-reviewer", "docs": "/docs", "health": "/api/health" }
```

### `GET /api/health`

Healthcheck. Pas d'appel Groq, latence ~1ms.

Réponse 200 :

```json
{ "status": "ok" }
```

### `POST /api/review`

Endpoint principal. Effectue un appel synchrone (du point de vue du client)
à Groq.

**Headers** :

```
Content-Type: application/json
```

**Body** :

```json
{
  "code": "string (1..MAX_CODE_CHARS chars, non blank)",
  "language": "python | javascript | typescript | java | go | csharp | cpp | c | rust | php | ruby | kotlin | swift | sql"
}
```

**Réponse 200** :

```json
{
  "score": 75,
  "language": "python",
  "bugs": [
    {
      "line": 12,
      "severity": "high",
      "message": "Off-by-one error in loop boundary"
    }
  ],
  "suggestions": [
    {
      "title": "Use list comprehension",
      "description": "The loop on lines 8-10 can be replaced by a list comprehension."
    }
  ],
  "refactored_code": "def my_func(...):\n    ..."
}
```

**Codes d'erreur** :

| Code | Cas | Body |
| ---- | --- | ---- |
| 422  | Body invalide (langage inconnu, code vide…) | `{"detail": [...], "type": "validation_error"}` |
| 413  | `len(code) > MAX_CODE_CHARS` | `{"detail": "Code exceeds maximum size of 20000 characters"}` |
| 502  | Erreur Groq, JSON invalide ou non conforme au schéma | `{"detail": "Groq API call failed: ..."}` |
| 500  | Exception non gérée | `{"detail": "Internal server error", "type": "internal_error"}` |

---

## 7. Modèles de données (Pydantic)

Définis dans [`app/schemas.py`](app/schemas.py).

### `Language` (Enum)

```
python, javascript, typescript, java, go, csharp, cpp, c, rust,
php, ruby, kotlin, swift, sql
```

### `Severity` (Literal)

```
"low" | "medium" | "high"
```

### `ReviewRequest`

```python
class ReviewRequest(BaseModel):
    code: str = Field(..., min_length=1)       # validator strip non vide
    language: Language
```

### `Bug`

```python
class Bug(BaseModel):
    line: int | None = None        # 1-indexed, null si inconnu
    severity: Severity = "medium"
    message: str
```

### `Suggestion`

```python
class Suggestion(BaseModel):
    title: str
    description: str
```

### `ReviewResponse`

```python
class ReviewResponse(BaseModel):
    score: int                     # ge=0, le=100
    language: str
    bugs: list[Bug] = []
    suggestions: list[Suggestion] = []
    refactored_code: str = ""
```

### `ErrorResponse`

```python
class ErrorResponse(BaseModel):
    detail: str
    type: str
```

---

## 8. Prompt engineering

Implémentation dans [`app/prompts.py`](app/prompts.py).

### `SYSTEM_PROMPT`

Définit le rôle (« senior software engineer ») et **impose** un schéma JSON
strict, identique à `ReviewResponse`. Règles imposées :

- Sortie JSON unique, **sans** markdown fences ni texte hors JSON
- `bugs[].severity` ∈ `{low, medium, high}`
- `bugs[].line` est un entier 1-indexed ou `null`
- `refactored_code` : code valide dans le langage demandé, sans fences
- Si le code est correct ⇒ `bugs: []` et `score` élevé

### `build_user_prompt(code, language)`

Génère le message utilisateur :

```text
Language: python
Review the following code and return the JSON object as specified.

```python
<le code>
``` 
```

### Pourquoi ce design ?

- **Double sécurité JSON** : `response_format=json_object` côté Groq
  + system prompt explicite + validation Pydantic post-réception
- **Reproductibilité** : `temperature=0.2` réduit la variabilité
- **Robustesse** : si Groq dévie du schéma, on lève `GroqServiceError`
  ⇒ le client reçoit une erreur claire au lieu d'un payload corrompu

---

## 9. Gestion d'erreurs

### Hiérarchie

```mermaid
flowchart TB
    Inbound[Requête entrante] --> Pydantic[RequestValidationError]
    Inbound --> SizeGuard[HTTPException 413]
    Inbound --> ServiceErr[GroqServiceError]
    Inbound --> Other[Exception non gérée]

    Pydantic --> H422["validation_exception_handler -> 422"]
    SizeGuard --> H413[FastAPI default -> 413]
    ServiceErr --> H502["router try/except -> 502"]
    Other --> H500["unhandled_exception_handler -> 500"]
```

### Format des erreurs

Toutes les erreurs renvoient un body JSON avec **au minimum** un champ
`detail`. Les handlers globaux ([`app/main.py`](app/main.py)) ajoutent un
champ `type` :

```json
{ "detail": "...", "type": "validation_error | internal_error" }
```

### Causes typiques de `502`

- Clé Groq invalide ou expirée (`groq.AuthenticationError`)
- Quota Groq dépassé (`groq.RateLimitError`)
- Timeout dépassé (`GROQ_TIMEOUT_SECONDS`)
- Modèle indisponible / nom de modèle erroné
- Llama renvoie un JSON malformé ou ne respecte pas le schéma

Tous ces cas sont logués via `logger.exception(...)` (visible dans la
console Uvicorn).

---

## 10. Sécurité

### Bonnes pratiques actuelles

- **Clé API** chargée via `.env`, jamais hardcodée
- **CORS** restreint à une liste blanche d'origines (`ALLOWED_ORIGINS`)
- **Taille code** plafonnée (`MAX_CODE_CHARS`) pour éviter les abus
- **Pas de logs de secrets** : la clé n'apparaît jamais dans les logs
  (Pydantic ne log pas les `Settings` par défaut)
- **Pas de SSRF** : aucune URL fournie par l'utilisateur n'est suivie

### À faire avant production

- [ ] Mettre `.env` dans `.gitignore` (vérifier au niveau racine)
- [ ] Activer un **rate limiter** (ex. `slowapi` + Redis)
- [ ] Authentification (token API, OAuth) si exposition publique
- [ ] Reverse proxy (nginx, Caddy) avec HTTPS
- [ ] Restreindre `allow_methods=["POST", "GET"]` au lieu de `["*"]`
- [ ] Logger structuré (JSON) au lieu du format texte par défaut
- [ ] Monitoring (Sentry, Datadog) pour les `502`/`500`

### Réflexe en cas de fuite de clé

Si la `GROQ_API_KEY` est exposée (commit accidentel, partage en chat, etc.) :

1. Aller sur <https://console.groq.com/keys>
2. **Delete** la clé compromise
3. Générer une nouvelle clé
4. Mettre à jour `.env`
5. Redémarrer Uvicorn

---

## 11. Performance & coûts

### Latence typique

| Étape | Temps |
| ----- | ----- |
| Validation Pydantic | < 5 ms |
| Construction prompt | < 1 ms |
| **Appel Groq (Llama 3.3 70B)** | **400 – 2000 ms** (selon taille code) |
| Parsing + validation réponse | < 10 ms |
| **Total p50** | **~1 s** |
| **Total p95** | **~3 s** |

Groq est **réputé pour sa vitesse** (200-500 tokens/s sur Llama 3.3 70B vs
~50 tokens/s sur OpenAI), ce qui rend l'expérience interactive.

### Coût indicatif Groq (free tier au 18/04/2026)

- Free tier généreux pour le développement
- Vérifier les limites actuelles sur <https://console.groq.com/settings/limits>
- Pour démo en live : aucun risque de coût sur quelques dizaines de requêtes

### Recommandations

- Pour des démos rapides : utiliser `llama-3.1-8b-instant` (×3 plus rapide,
  qualité légèrement inférieure)
- Pour production : `llama-3.3-70b-versatile` (équilibre qualité/vitesse)

---

## 12. Intégration frontend

### URL de base (dev)

```
http://localhost:8000
```

### CORS pré-configuré pour

| Origine | Cas d'usage |
| ------- | ----------- |
| `http://localhost:5173` | Vite (React/Vue) |
| `http://localhost:3000` | Next.js, Create React App |
| `http://127.0.0.1:5173` | Variante IP |
| `http://127.0.0.1:3000` | Variante IP |

Pour ajouter une origine, éditer `ALLOWED_ORIGINS` dans `.env` (CSV).

### Génération du client TypeScript

Avec le serveur lancé :

```bash
npx openapi-typescript http://localhost:8000/openapi.json -o frontend/src/types/api.ts
```

Ou en utilisant le fichier exporté :

```bash
npx openapi-typescript backend/openapi.json -o frontend/src/types/api.ts
```

### Exemple d'appel (React + fetch)

```typescript
type Severity = "low" | "medium" | "high";

interface Bug {
  line: number | null;
  severity: Severity;
  message: string;
}

interface Suggestion {
  title: string;
  description: string;
}

interface ReviewResponse {
  score: number;
  language: string;
  bugs: Bug[];
  suggestions: Suggestion[];
  refactored_code: string;
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000";

export async function reviewCode(
  code: string,
  language: string,
): Promise<ReviewResponse> {
  const res = await fetch(`${API_BASE}/api/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, language }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(typeof err.detail === "string" ? err.detail : "Review failed");
  }

  return res.json();
}
```

### Exemple d'usage React

```tsx
const [result, setResult] = useState<ReviewResponse | null>(null);
const [loading, setLoading] = useState(false);
const [error, setError] = useState<string | null>(null);

async function handleAnalyze() {
  setLoading(true);
  setError(null);
  try {
    const res = await reviewCode(code, language);
    setResult(res);
  } catch (e) {
    setError(e instanceof Error ? e.message : "Unknown error");
  } finally {
    setLoading(false);
  }
}
```

### Mapping suggéré pour l'UI

| Champ API | Composant suggéré |
| --------- | ----------------- |
| `score` | Jauge circulaire ou badge coloré (rouge < 50, orange 50-75, vert > 75) |
| `bugs[]` | Liste avec icône par sévérité, lien vers la ligne dans Monaco |
| `suggestions[]` | Cards avec titre + description |
| `refactored_code` | Onglet « Code corrigé » + bouton « Copier » |

---

## 13. Installation & exécution

### Prérequis

- Python 3.10 ou supérieur
- Une clé API Groq (gratuite sur <https://console.groq.com/keys>)

### Installation (Windows / PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
copy .env.example .env
# Éditer .env pour mettre GROQ_API_KEY
```

### Installation (macOS / Linux)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
# Éditer .env pour mettre GROQ_API_KEY
```

### Lancer le serveur

```bash
python -m uvicorn app.main:app --reload --port 8000
```

Options utiles :

| Flag | Effet |
| ---- | ----- |
| `--reload` | Hot reload sur changement de fichier (dev) |
| `--port 8000` | Port d'écoute |
| `--host 0.0.0.0` | Écoute sur toutes les interfaces (LAN) |
| `--log-level debug` | Logs détaillés |
| `--workers 4` | Multi-process (production, sans `--reload`) |

---

## 14. Tests manuels

### Healthcheck

```bash
curl http://localhost:8000/api/health
# {"status":"ok"}
```

### Review (PowerShell)

```powershell
$body = @{
  code = "def add(a, b):`n    return a - b"
  language = "python"
} | ConvertTo-Json

Invoke-RestMethod -Uri http://localhost:8000/api/review `
  -Method Post -ContentType "application/json" -Body $body |
  ConvertTo-Json -Depth 6
```

### Review (bash / curl)

```bash
curl -X POST http://localhost:8000/api/review \
  -H "Content-Type: application/json" \
  -d '{"code":"def add(a,b):\n    return a-b","language":"python"}'
```

### Cas d'erreur attendus

```bash
# 422 - langage non supporté
curl -X POST http://localhost:8000/api/review \
  -H "Content-Type: application/json" \
  -d '{"code":"x=1","language":"brainfuck"}'

# 422 - code vide
curl -X POST http://localhost:8000/api/review \
  -H "Content-Type: application/json" \
  -d '{"code":"   ","language":"python"}'

# 413 - code trop long (>20000 chars)
python -c "print('a'*25000)" > big.txt
# ... envoyer big.txt
```

### Swagger interactif

Ouvrir <http://localhost:8000/docs> dans un navigateur. Cliquer sur
`POST /api/review` → `Try it out` → modifier le body → `Execute`.

---

## 15. Troubleshooting

### `pip.exe : Accès refusé` (Windows)

Windows Defender bloque souvent les `.exe` créés dans le venv,
particulièrement sous `Documents/` (souvent sous OneDrive).

**Workaround** : utiliser la forme module.

```powershell
python -m pip install <package>
python -m uvicorn app.main:app --reload --port 8000
```

**Solution permanente** (PowerShell admin) :

```powershell
Add-MpPreference -ExclusionPath "C:\chemin\vers\projet"
```

### `ValidationError: GROQ_API_KEY field required` au démarrage

Le fichier `.env` n'existe pas ou ne contient pas `GROQ_API_KEY`.
Vérifier :

```powershell
type .env  # doit contenir GROQ_API_KEY=gsk_...
```

### `502 Bad Gateway: Groq API call failed: AuthenticationError`

La clé Groq est invalide ou révoquée. Régénérer sur
<https://console.groq.com/keys> et mettre à jour `.env`.

### `502 Bad Gateway: Model did not return valid JSON`

Le modèle a renvoyé du texte au lieu de JSON. Causes possibles :

- `response_format` non supporté par ce modèle ⇒ changer `GROQ_MODEL`
- Code soumis très inhabituel qui dérégle Llama
- Vérifier les logs Uvicorn pour voir le payload brut

### CORS bloqué dans le navigateur

Vérifier que l'origine du frontend est dans `ALLOWED_ORIGINS`.
Attention : `localhost` et `127.0.0.1` sont **deux origines distinctes**
pour les navigateurs.

### Port 8000 déjà utilisé

```powershell
# trouver le PID
netstat -ano | findstr :8000
# tuer le process
Stop-Process -Id <PID> -Force
```

Ou lancer sur un autre port : `--port 8001`.

---

## 16. Roadmap & hors scope MVP

### Hors scope volontaire pour le MVP

| Fonctionnalité | Pourquoi reporté | Quand l'ajouter |
| -------------- | ---------------- | --------------- |
| Authentification | Démo locale, pas d'utilisateurs | Avant exposition publique |
| Rate limiting | Démo contrôlée | Si abuses constatés ou prod |
| Persistance / historique | Stateless suffit pour démo | Si besoin de re-consulter |
| Streaming SSE | UX one-shot acceptable en démo | Pour gros codes (>500 lignes) |
| Tests unitaires | Budget temps 3-4h | Avant CI/CD |
| Multi-providers | Groq suffit, code modulaire | Si dépendance Groq devient problématique |

### Pistes d'évolution

1. **Cache Redis** : mettre en cache `(hash(code), language) -> ReviewResponse`
   pendant 1h pour éviter de réinterroger Groq sur les mêmes snippets.
2. **Streaming SSE** : afficher progressivement les `bugs[]` au fur et à
   mesure que Llama les génère (UX plus fluide sur gros codes).
3. **Diff structuré** : remplacer `refactored_code` par un diff unifié
   (plus facile à appliquer côté frontend Monaco).
4. **Multi-fichiers** : accepter un dict `{filename: code}` au lieu d'un
   simple string, pour reviewer un mini-projet.
5. **Custom rules** : permettre au client d'envoyer des règles
   organisationnelles supplémentaires (style guide interne).
6. **Score multi-axes** : décomposer le score en `correctness`,
   `readability`, `performance`, `security`.

### Si on devait passer en production

- Containeriser (Dockerfile multi-stage)
- Reverse proxy + HTTPS (Caddy / nginx)
- Logger structuré JSON (loguru ou structlog)
- Monitoring Sentry pour 5xx
- Rate limiter avec backend Redis
- Healthcheck étendu (`/api/health/ready` qui ping Groq)
- CI/CD : pytest + ruff + mypy + bandit

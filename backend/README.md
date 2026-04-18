# AI Code Reviewer — Backend (FastAPI + Groq)

Backend stateless pour le projet **AI Code Reviewer** (Café Cursor Yaoundé #1).
Il expose un endpoint qui prend un extrait de code + un langage, appelle un
modèle **Llama 3.3** hébergé sur **Groq** et renvoie une revue structurée
en JSON (score, bugs, suggestions, code refactoré).

## Stack

- Python 3.10+
- FastAPI / Uvicorn
- Pydantic v2 + pydantic-settings
- SDK officiel `groq` (asynchrone)

## Arborescence

```
backend/
├─ app/
│  ├─ main.py            # FastAPI, CORS, handlers d'erreur
│  ├─ config.py          # Settings (.env)
│  ├─ schemas.py         # Pydantic models (request / response)
│  ├─ prompts.py         # SYSTEM_PROMPT + build_user_prompt
│  ├─ services/
│  │  └─ groq_client.py  # AsyncGroq + parsing JSON
│  └─ routers/
│     └─ review.py       # POST /api/review, GET /api/health
├─ .env / .env.example
├─ requirements.txt
└─ README.md
```

## Installation (Windows / PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
copy .env.example .env
```

> Si `pip.exe` ou `uvicorn.exe` sont bloqués par Windows Defender
> (« Accès refusé »), utilise toujours la forme module : `python -m pip` /
> `python -m uvicorn`.

Édite `.env` pour mettre ta clé Groq (récupérable sur
<https://console.groq.com/keys>) :

```
GROQ_API_KEY=gsk_...
GROQ_MODEL=llama-3.3-70b-versatile
```

## Lancer le serveur

```powershell
python -m uvicorn app.main:app --reload --port 8000
```

- API : http://localhost:8000
- Docs Swagger : http://localhost:8000/docs
- Healthcheck : http://localhost:8000/api/health
- Schéma OpenAPI : http://localhost:8000/openapi.json

## Endpoints

### `GET /api/health`

```json
{ "status": "ok" }
```

### `POST /api/review`

Requête :

```json
{
  "code": "def add(a, b):\n    return a - b",
  "language": "python"
}
```

Langages supportés : `python`, `javascript`, `typescript`, `java`, `go`,
`csharp`, `cpp`, `c`, `rust`, `php`, `ruby`, `kotlin`, `swift`, `sql`.

Réponse 200 :

```json
{
  "score": 30,
  "language": "python",
  "bugs": [
    {
      "line": 2,
      "severity": "high",
      "message": "La fonction add retourne a - b au lieu de a + b."
    }
  ],
  "suggestions": [
    {
      "title": "Ajouter des annotations de type",
      "description": "Préciser les types des paramètres et de la valeur retournée."
    }
  ],
  "refactored_code": "def add(a: int, b: int) -> int:\n    return a + b\n"
}
```

Codes d'erreur :

| Code | Cas |
| ---- | --- |
| 422  | Body invalide (langage non supporté, code vide…) |
| 413  | Code dépasse `MAX_CODE_CHARS` (20 000 par défaut) |
| 502  | Erreur Groq ou JSON invalide renvoyé par le modèle |
| 500  | Erreur interne inattendue |

## Variables d'environnement

| Nom | Défaut | Description |
| --- | ------ | ----------- |
| `GROQ_API_KEY` | — (requis) | Clé API Groq (`gsk_...`) |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Modèle Groq utilisé |
| `GROQ_TIMEOUT_SECONDS` | `30` | Timeout de l'appel Groq |
| `MAX_CODE_CHARS` | `20000` | Taille max du code accepté |
| `ALLOWED_ORIGINS` | `localhost:5173,3000` + `127.0.0.1:5173,3000` | Origines CORS autorisées |

## Intégration Frontend

CORS pré-configuré pour Vite (`5173`) et Next.js (`3000`), en `localhost`
**et** `127.0.0.1`.

### Exemple d'appel depuis React / fetch

```ts
async function reviewCode(code: string, language: string) {
  const res = await fetch("http://localhost:8000/api/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, language }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? "Review failed");
  }
  return res.json() as Promise<{
    score: number;
    language: string;
    bugs: { line: number | null; severity: "low" | "medium" | "high"; message: string }[];
    suggestions: { title: string; description: string }[];
    refactored_code: string;
  }>;
}
```

### Génération du client TypeScript (optionnel)

Si l'équipe frontend veut un client typé auto-généré :

```bash
npx openapi-typescript http://localhost:8000/openapi.json -o src/types/api.ts
```

## Test rapide (PowerShell)

```powershell
curl.exe -X POST http://localhost:8000/api/review `
  -H "Content-Type: application/json" `
  --data-raw '{\"code\":\"def add(a,b):\\n    return a-b\",\"language\":\"python\"}'
```

## Hors scope MVP

- Authentification / rate limiting
- Persistance / historique des analyses
- Streaming des réponses
- Tests unitaires complets

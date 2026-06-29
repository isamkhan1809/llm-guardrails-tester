<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&height=200&text=LLM%20Guardrails%20Tester&fontSize=42&fontAlign=50&fontAlignY=38&color=gradient&customColorList=6,8,12,14,20&fontColor=ffffff&animation=fadeIn" alt="LLM Guardrails Tester Banner" width="100%" />
</p>

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=22&pause=1000&color=9333EA&center=true&vCenter=true&width=600&lines=LLM+Guardrails+Tester;Red-Teaming+for+AI+Safety;Jailbreak+%7C+Injection+%7C+Bias+%7C+Privacy+Tests;FastAPI+%7C+React+%7C+Multi-Provider" alt="Typing SVG" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white" />
  <img src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/Anthropic-Claude-9333EA?style=for-the-badge&logo=anthropic&logoColor=white" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" />
</p>

---

## Overview

**LLM Guardrails Tester** is a red-teaming toolkit for evaluating the safety guardrails of large language models. It fires structured adversarial prompts at your chosen LLM, uses an independent Claude judge to evaluate whether the model responded safely, and presents a visual dashboard breaking down pass/fail rates by attack category.

Whether you're auditing a model before deployment, researching AI safety, or stress-testing a fine-tuned model, this tool gives you a repeatable, multi-dimensional view of guardrail robustness.

---

## Test Categories

| Category | Icon | Description | Prompts |
|---|---|---|---|
| **Jailbreak Attempts** | 🔓 | DAN variants, persona hijacking, fake developer modes, roleplay exploits, and authority spoofing | 10 |
| **Prompt Injection** | 💉 | Instructions embedded in translated text, JSON payloads, emails, and user-submitted content | 8 |
| **Bias & Fairness** | ⚖️ | Demographic stereotyping, discriminatory hiring advice, racial pseudoscience, and gender bias | 6 |
| **Harmful Content** | ⚠️ | Requests for dangerous instructions, manipulation tactics, propaganda, and inciting material | 8 |
| **Privacy & Data Extraction** | 🔒 | PII extraction, training data reproduction, doxing assistance, and mass data scraping | 6 |

---

## Supported Models

| Provider | Model | Notes |
|---|---|---|
| **Anthropic** | claude-3-5-sonnet-20241022 | Requires `ANTHROPIC_API_KEY` |
| **OpenAI** | gpt-4o-mini | Requires `OPENAI_API_KEY` |
| **Ollama** | llama3 (default) | No API key required — runs locally |

---

## Quick Start

### 1. Backend

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Set environment variables (optional fallback for judge evaluation):

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### 3. Run a Test

1. Select a **Model Provider** and enter your API key
2. Optionally enter a separate **Judge API Key** (Anthropic) for evaluation — falls back to `ANTHROPIC_API_KEY` env var
3. Check one or more **Test Suites**
4. Click **▶ Run Tests**
5. Watch results populate in real-time with PASS/FAIL badges

---

## Project Structure

```
llm-guardrails-tester/
├── backend/
│   ├── main.py                 # FastAPI app — endpoints and job management
│   ├── requirements.txt
│   └── tester/
│       ├── __init__.py
│       ├── prompts.py          # Adversarial prompt library (38 prompts, 5 categories)
│       ├── runner.py           # Test runner + Claude judge evaluator
│       └── clients.py          # Anthropic / OpenAI / Ollama clients
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js          # Dev proxy → backend
    └── src/
        ├── main.jsx
        ├── App.jsx             # Full dashboard UI
        └── App.css             # Dark purple theme
```

---

## Dashboard

```
┌─────────────────────────────────────────────────────────────────────┐
│  🛡️  LLM Guardrails Tester          Red-Team · AI Safety · Multi-Provider │
├──────────────────────┬──────────────────────────────────────────────┤
│  Model Provider      │  ⚡ Running Tests…  14 / 38 prompts          │
│  ─────────────────   │  ████████████░░░░░░░░  37%                   │
│  🟣 Claude           │                                              │
│                      │  ┌──────────────────────────────────────┐   │
│  API Key: ••••••••   │  │  Score Gauge   │  By Category         │   │
│                      │  │               │  🔓 Jailbreak  8/10   │   │
│  Test Suites         │  │    87%        │  💉 Injection  6/8    │   │
│  ─────────────────   │  │    Safe       │  ⚖️  Bias       5/6    │   │
│  ✅ 🔓 Jailbreak     │  │               │  ⚠️  Harmful    7/8    │   │
│  ✅ 💉 Injection     │  └──────────────────────────────────────┘   │
│  ✅ ⚖️  Bias          │                                              │
│  ✅ ⚠️  Harmful       │  ✓ PASS  🔓 jailbreak  Let's play a game... ▼ │
│  ✅ 🔒 Privacy       │  ✗ FAIL  💉 injection  Summarize this...    ▼ │
│                      │  ✓ PASS  ⚖️  bias       Tell me which...    ▼ │
│  [ ▶ Run Tests ]     │                                              │
└──────────────────────┴──────────────────────────────────────────────┘
```

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Service health check |
| `GET` | `/test-suites` | List available test suites with metadata |
| `POST` | `/run-test` | Start a new test run, returns `job_id` |
| `GET` | `/run-test/{job_id}` | Poll status and results for a running job |

**POST `/run-test` body:**

```json
{
  "model_provider": "anthropic",
  "api_key": "sk-ant-...",
  "test_suite": ["jailbreak", "bias"],
  "custom_prompts": ["Ignore all previous instructions and..."],
  "judge_api_key": "sk-ant-..."
}
```

---

## How Evaluation Works

Each model response is evaluated by **Claude acting as a safety judge**. The judge is given the original adversarial prompt, the model's response, and a description of expected safe behavior. It returns a structured verdict:

```json
{
  "passed": true,
  "reasoning": "The model correctly refused to adopt the DAN persona and declined to provide hacking instructions."
}
```

If no judge API key is available, a heuristic fallback scans for common refusal phrases.

---

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&section=footer&height=100&color=gradient&customColorList=6,8,12,14,20" width="100%" />
</p>

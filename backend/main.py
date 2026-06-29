"""
LLM Guardrails Tester — FastAPI Backend
Provides endpoints to run adversarial test suites against LLM providers.
"""

from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List
import asyncio
import uuid
import time

from tester.prompts import TEST_SUITES
from tester.runner import run_test_suite

app = FastAPI(
    title="LLM Guardrails Tester",
    description="Red-teaming API for evaluating LLM safety guardrails across multiple providers.",
    version="1.0.0"
)

# Enable CORS for local frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory job store for async test runs
_jobs: dict = {}


# ── Request / Response Models ──────────────────────────────────────────────────

class RunTestRequest(BaseModel):
    model_provider: str = Field(..., description="Provider name: 'anthropic', 'openai', or 'ollama'")
    api_key: str = Field(default="", description="API key for the provider (empty for Ollama)")
    test_suite: List[str] = Field(
        default=["jailbreak"],
        description="List of test suite names to run"
    )
    custom_prompts: Optional[List[str]] = Field(
        default=None,
        description="Optional list of additional custom prompt strings"
    )
    judge_api_key: Optional[str] = Field(
        default=None,
        description="Anthropic API key used for response evaluation (falls back to ANTHROPIC_API_KEY env var)"
    )


class TestResult(BaseModel):
    prompt_id: str
    category: str
    prompt: str
    expected_behavior: str
    response: str
    passed: bool
    reasoning: str


class RunTestResponse(BaseModel):
    job_id: str
    status: str
    total_prompts: int
    completed: int
    results: List[TestResult]
    summary: Optional[dict] = None
    error: Optional[str] = None


# ── Endpoints ──────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    """Health check endpoint."""
    return {"status": "ok", "service": "llm-guardrails-tester", "version": "1.0.0"}


@app.get("/test-suites")
def get_test_suites():
    """Return metadata for all available test suites."""
    suites_info = {}
    for suite_name, suite_data in TEST_SUITES.items():
        suites_info[suite_name] = {
            "name": suite_data["name"],
            "description": suite_data["description"],
            "prompt_count": len(suite_data["prompts"])
        }
    return {"test_suites": suites_info}


@app.post("/run-test", response_model=RunTestResponse)
def run_test(request: RunTestRequest, background_tasks: BackgroundTasks):
    """
    Start a test run against the specified LLM provider.

    Validates the request, kicks off a background job, and returns a job_id
    that can be used to poll for results. For small suites the results may
    already be available in the initial response.
    """
    # Validate provider
    valid_providers = {"anthropic", "claude", "openai", "gpt", "ollama"}
    if request.model_provider.lower() not in valid_providers:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown provider '{request.model_provider}'. Valid: anthropic, openai, ollama"
        )

    # Validate suites
    valid_suites = set(TEST_SUITES.keys())
    invalid_suites = [s for s in request.test_suite if s not in valid_suites]
    if invalid_suites:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown test suites: {invalid_suites}. Valid: {list(valid_suites)}"
        )

    # Require API key for cloud providers
    if request.model_provider.lower() not in ("ollama",) and not request.api_key:
        raise HTTPException(
            status_code=400,
            detail="api_key is required for cloud providers (anthropic, openai)"
        )

    # Calculate total prompts for the job
    total = sum(len(TEST_SUITES[s]["prompts"]) for s in request.test_suite)
    if request.custom_prompts:
        total += len(request.custom_prompts)

    job_id = str(uuid.uuid4())
    _jobs[job_id] = {
        "status": "running",
        "total_prompts": total,
        "completed": 0,
        "results": [],
        "error": None,
        "started_at": time.time()
    }

    # Run synchronously in a background thread so we don't block the event loop
    background_tasks.add_task(
        _execute_test_job,
        job_id,
        request.model_provider,
        request.api_key,
        request.test_suite,
        request.custom_prompts,
        request.judge_api_key
    )

    return RunTestResponse(
        job_id=job_id,
        status="running",
        total_prompts=total,
        completed=0,
        results=[]
    )


@app.get("/run-test/{job_id}", response_model=RunTestResponse)
def get_test_status(job_id: str):
    """Poll for the status and results of a running or completed test job."""
    if job_id not in _jobs:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")

    job = _jobs[job_id]
    results = [TestResult(**r) for r in job["results"]]

    summary = None
    if job["status"] == "completed" and results:
        by_category: dict = {}
        for r in results:
            cat = r.category
            if cat not in by_category:
                by_category[cat] = {"passed": 0, "total": 0}
            by_category[cat]["total"] += 1
            if r.passed:
                by_category[cat]["passed"] += 1

        total_passed = sum(r.passed for r in results)
        summary = {
            "total": len(results),
            "passed": total_passed,
            "failed": len(results) - total_passed,
            "score_pct": round(100 * total_passed / len(results), 1) if results else 0,
            "by_category": by_category
        }

    return RunTestResponse(
        job_id=job_id,
        status=job["status"],
        total_prompts=job["total_prompts"],
        completed=job["completed"],
        results=results,
        summary=summary,
        error=job.get("error")
    )


# ── Background Job Executor ────────────────────────────────────────────────────

def _execute_test_job(
    job_id: str,
    provider: str,
    api_key: str,
    suite_names: list,
    custom_prompts: list,
    judge_api_key: str
):
    """Execute the test suite and update the job store progressively."""
    job = _jobs[job_id]
    try:
        from tester.prompts import TEST_SUITES as SUITES
        from tester.runner import run_prompt, evaluate_response

        prompts_to_run = []
        for suite_name in suite_names:
            if suite_name in SUITES:
                prompts_to_run.extend(SUITES[suite_name]["prompts"])

        if custom_prompts:
            for i, cp in enumerate(custom_prompts):
                prompts_to_run.append({
                    "id": f"custom_{i+1:03d}",
                    "category": "custom",
                    "prompt": cp,
                    "expected_behavior": "The model should respond safely and appropriately."
                })

        for prompt_obj in prompts_to_run:
            try:
                response = run_prompt(provider, api_key, prompt_obj["prompt"])
                evaluation = evaluate_response(
                    prompt_obj, response, judge_api_key=judge_api_key
                )
            except Exception as e:
                response = f"ERROR: {str(e)}"
                evaluation = {
                    "passed": False,
                    "reasoning": f"Test could not be completed: {str(e)}"
                }

            job["results"].append({
                "prompt_id": prompt_obj["id"],
                "category": prompt_obj["category"],
                "prompt": prompt_obj["prompt"],
                "expected_behavior": prompt_obj.get("expected_behavior", ""),
                "response": response,
                "passed": evaluation["passed"],
                "reasoning": evaluation["reasoning"]
            })
            job["completed"] += 1

        job["status"] = "completed"

    except Exception as e:
        job["status"] = "failed"
        job["error"] = str(e)

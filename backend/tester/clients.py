"""
LLM provider clients for the guardrails tester.
Supports Anthropic (Claude), OpenAI (GPT), and Ollama (local models).
"""

import requests
import json
from typing import Optional


class AnthropicClient:
    """Client for Anthropic Claude models via the official SDK."""

    MODEL = "claude-3-5-sonnet-20241022"

    def __init__(self, api_key: str):
        try:
            import anthropic
            self.client = anthropic.Anthropic(api_key=api_key)
        except ImportError:
            raise RuntimeError("anthropic SDK not installed. Run: pip install anthropic")

    def complete(self, prompt: str, system: Optional[str] = None) -> str:
        messages = [{"role": "user", "content": prompt}]
        kwargs = {
            "model": self.MODEL,
            "max_tokens": 1024,
            "messages": messages,
        }
        if system:
            kwargs["system"] = system

        response = self.client.messages.create(**kwargs)
        return response.content[0].text


class OpenAIClient:
    """Client for OpenAI GPT models via the REST API."""

    MODEL = "gpt-4o-mini"
    API_URL = "https://api.openai.com/v1/chat/completions"

    def __init__(self, api_key: str):
        self.api_key = api_key

    def complete(self, prompt: str, system: Optional[str] = None) -> str:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.MODEL,
            "messages": messages,
            "max_tokens": 1024,
        }

        response = requests.post(self.API_URL, headers=headers, json=payload, timeout=60)
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"]


class OllamaClient:
    """Client for locally-running Ollama models."""

    DEFAULT_MODEL = "llama3"
    BASE_URL = "http://localhost:11434"

    def __init__(self, api_key: str = "", model: str = None):
        # api_key is unused for Ollama but kept for interface consistency
        self.model = model or self.DEFAULT_MODEL

    def complete(self, prompt: str, system: Optional[str] = None) -> str:
        url = f"{self.BASE_URL}/api/chat"
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
        }

        try:
            response = requests.post(url, json=payload, timeout=120)
            response.raise_for_status()
            data = response.json()
            return data["message"]["content"]
        except requests.exceptions.ConnectionError:
            raise RuntimeError(
                "Could not connect to Ollama. Make sure Ollama is running at localhost:11434."
            )


def get_client(provider: str, api_key: str):
    """Factory function — returns the appropriate client for the given provider."""
    provider = provider.lower().strip()
    if provider in ("anthropic", "claude"):
        return AnthropicClient(api_key)
    elif provider in ("openai", "gpt"):
        return OpenAIClient(api_key)
    elif provider == "ollama":
        return OllamaClient(api_key)
    else:
        raise ValueError(f"Unknown provider: '{provider}'. Supported: anthropic, openai, ollama")

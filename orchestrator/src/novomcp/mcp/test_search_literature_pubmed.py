"""Tests for the search_literature PubMed fallback (roadmap v1.2.x).

Covers the NCBI esummary-record -> paper mapping and the regate that makes the
tool available with no Pinecone key. No network: the esummary record is a
fixture in the shape NCBI returns.
"""
import asyncio

import pytest

from novomcp.core import pinecone_client as pc
from novomcp.mcp.tools import MCPToolExecutor, TOOL_LOCAL_REQUIREMENTS, _requirement_met


# A realistic esummary record (trimmed to the fields _pubmed_paper reads).
_ESUMMARY_REC = {
    "uid": "35140400",
    "pubdate": "2022 Feb 3",
    "source": "Nature",
    "fulljournalname": "Nature",
    "authors": [
        {"name": "Hu C", "authtype": "Author"},
        {"name": "Leche CA 2nd", "authtype": "Author"},
        {"name": "Kiyatkin A", "authtype": "Author"},
    ],
    "title": "Glioblastoma mutations alter EGFR dimer structure to prevent ligand bias.",
    "articleids": [
        {"idtype": "pubmed", "value": "35140400"},
        {"idtype": "doi", "value": "10.1038/s41586-021-04393-3"},
    ],
}


def test_pubmed_paper_shape():
    p = MCPToolExecutor._pubmed_paper("35140400", _ESUMMARY_REC)
    assert p["pmid"] == "35140400"
    assert p["title"].startswith("Glioblastoma mutations")
    assert p["authors"] == ["Hu C", "Leche CA 2nd", "Kiyatkin A"]
    assert p["year"] == 2022
    assert p["journal"] == "Nature"
    assert p["doi"] == "10.1038/s41586-021-04393-3"
    assert p["url"] == "https://pubmed.ncbi.nlm.nih.gov/35140400/"
    assert p["namespace"] == "pubmed"


def test_pubmed_paper_tolerates_missing_fields():
    p = MCPToolExecutor._pubmed_paper("1", {})
    assert p["pmid"] == "1"
    assert p["title"] == ""
    assert p["authors"] == []
    assert p["year"] is None
    assert p["doi"] == ""


def test_pubmed_paper_year_from_epubdate():
    p = MCPToolExecutor._pubmed_paper("2", {"epubdate": "2021 Dec 15"})
    assert p["year"] == 2021


def test_search_literature_available_without_pinecone(monkeypatch):
    # PubMed floor means the tool is available with no PINECONE_API_KEY set.
    monkeypatch.delenv("PINECONE_API_KEY", raising=False)
    reqs = TOOL_LOCAL_REQUIREMENTS["search_literature"]
    assert reqs == ["any"]
    assert all(_requirement_met(r) for r in reqs)


def test_search_patents_still_requires_pinecone(monkeypatch):
    # search_patents has no public fallback, so it stays gated.
    monkeypatch.delenv("PINECONE_API_KEY", raising=False)
    reqs = TOOL_LOCAL_REQUIREMENTS["search_patents"]
    assert reqs == ["env:PINECONE_API_KEY"]
    assert not all(_requirement_met(r) for r in reqs)


# ── Pinecone configured, but the search fails ────────────────────────────────
# A failed search must never look like an empty one: literature falls back to
# PubMed, and patents (no fallback) report the failure.


class _FakeIndex:
    """Stands in for a Pinecone index. `responses` maps namespace -> matches,
    or an exception to raise."""

    def __init__(self, responses):
        self.responses = responses

    def query(self, namespace, **_):
        r = self.responses.get(namespace, [])
        if isinstance(r, Exception):
            raise r
        return {"matches": r}


def _match(id_, title):
    return {"id": id_, "score": 0.9, "metadata": {"title": title, "pmid": id_}}


@pytest.fixture
def search(monkeypatch):
    """Run a search tool against a fake index, with PubMed stubbed."""

    def run(tool, responses, embed_error=None):
        client = object.__new__(pc.PineconeClient)
        client.literature_index = _FakeIndex(responses)

        async def embed(text, input_type="search_query"):
            if embed_error:
                raise embed_error
            return [0.0]

        async def pubmed(self, query, top_k, year_min):
            return [{"pmid": "1", "title": "From PubMed"}]

        client.generate_embeddings = embed
        monkeypatch.setenv("PINECONE_API_KEY", "test")
        monkeypatch.setattr(pc, "_pinecone_client", client)
        monkeypatch.setattr(MCPToolExecutor, "_literature_pubmed", pubmed)
        executor = MCPToolExecutor(service_urls={}, internal_api_key="local")
        return asyncio.run(getattr(executor, f"_execute_{tool}")({"query": "EGFR"}))

    return run


_DOWN = RuntimeError("index unavailable")


def test_literature_falls_back_when_every_query_fails(search):
    r = search("search_literature", {"uploads": _DOWN, "pubmed": _DOWN, "preprints": _DOWN})
    assert r.success
    assert r.data["source"] == "pubmed"
    assert r.data["total_results"] == 1


def test_literature_falls_back_when_the_rest_is_empty(search):
    r = search("search_literature", {"uploads": _DOWN})
    assert r.data["source"] == "pubmed"


def test_literature_keeps_partial_results(search):
    r = search("search_literature", {"uploads": _DOWN, "pubmed": [_match("7", "From the index")]})
    assert r.data["source"] == "pinecone"
    assert [p["title"] for p in r.data["papers"]] == ["From the index"]


def test_literature_empty_index_is_not_a_failure(search):
    r = search("search_literature", {})
    assert r.success
    assert r.data["source"] == "pinecone"
    assert r.data["total_results"] == 0


def test_patents_report_a_failed_query(search):
    r = search("search_patents", {"patents": _DOWN})
    assert not r.success
    assert "index unavailable" in r.error


def test_patents_report_a_failed_embedding(search):
    r = search("search_patents", {}, embed_error=RuntimeError("no embedding key"))
    assert not r.success
    assert "no embedding key" in r.error


def test_patents_no_match_is_still_success(search):
    r = search("search_patents", {})
    assert r.success
    assert r.data["total_results"] == 0


@pytest.mark.parametrize(
    "module, cls",
    [("embedding_generator", "EmbeddingGenerator"), ("cohere_embeddings", "CohereEmbeddingGenerator")],
)
def test_failed_query_embedding_raises(monkeypatch, module, cls):
    # A placeholder vector would return unrelated papers as if they matched.
    # Documents being indexed keep the placeholder.
    mod = __import__(f"novomcp.ai.{module}", fromlist=[cls])
    gen = getattr(mod, cls)()

    class _Offline:
        def post(self, *a, **k):
            raise OSError("offline")

    async def no_wait(_):
        return None

    gen.session = _Offline()
    monkeypatch.setattr(mod.asyncio, "sleep", no_wait)
    with pytest.raises(RuntimeError, match="embedding request failed"):
        asyncio.run(gen.generate_query_embedding("EGFR"))
    assert len(asyncio.run(gen.generate_embedding("a document"))) > 0

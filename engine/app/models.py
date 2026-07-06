from typing import Optional, Any
from pydantic import BaseModel


class ProjectRef(BaseModel):
    id: str
    name: str


class SummaryOut(BaseModel):
    tldr: Optional[str] = None
    contribution: Optional[str] = None
    method: Optional[str] = None
    results: Optional[str] = None
    model: Optional[str] = None
    generated_at: Optional[str] = None


class PaperListItem(BaseModel):
    id: str
    source_type: str
    title: str
    authors: str
    year: Optional[int] = None
    projects: list[ProjectRef] = []
    summary_status: str
    embed_status: str
    created_at: str


class PaperDetail(BaseModel):
    id: str
    source_type: str
    source_url: Optional[str] = None
    pdf_path: Optional[str] = None
    title: str
    authors: str
    authors_full: Optional[str] = None
    year: Optional[int] = None
    abstract: Optional[str] = None
    summary: Optional[SummaryOut] = None
    summary_status: str
    embed_status: str
    embed_source: Optional[str] = None
    projects: list[ProjectRef] = []
    created_at: str
    updated_at: str


class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None
    color: Optional[str] = None


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    color: Optional[str] = None
    count: int = 0
    created_at: str
    updated_at: str


class LinkCreate(BaseModel):
    project_id: str
    rationale: Optional[str] = None
    relevance_section: Optional[str] = None


class LinkUpdate(BaseModel):
    rationale: Optional[str] = None
    relevance_section: Optional[str] = None


class LinkOut(BaseModel):
    id: int
    paper_id: str
    project_id: str
    rationale: Optional[str] = None
    relevance_section: Optional[str] = None
    created_at: str


class PaperWithLink(PaperListItem):
    link: Optional[dict[str, Any]] = None


class ProjectDetailOut(BaseModel):
    project: ProjectOut
    recommendations: list[Any] = []
    papers: list[PaperWithLink] = []


class SearchRequest(BaseModel):
    query: str
    limit: int = 20


class SearchResult(BaseModel):
    rank: int
    paper_id: str
    title: str
    authors: str
    year: Optional[int] = None
    projects: list[ProjectRef] = []
    score: float
    why: str


class IngestRequest(BaseModel):
    arxiv_id: str


class ClassificationItem(BaseModel):
    project_id: str
    name: str
    score: float
    recommended: bool


class RelatedCandidate(BaseModel):
    paper_id: str
    title: str
    authors: str
    year: Optional[int] = None
    sim: float

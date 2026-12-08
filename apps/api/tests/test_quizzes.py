from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fakes import FakeTable
from fastapi.testclient import TestClient

from src.database import database_dependency
from src.dependencies.profile import current_user_id
from src.main import app
from src.pills import quizzes
from src.services import quizzes as generation

BASE = "/api/v1/pills/study/quizzes"


@pytest.fixture
def workspace(monkeypatch):
    db = SimpleNamespace(
        pills=FakeTable(
            [
                dict(
                    _id="study",
                    user_id="local-workspace",
                    title="Art",
                    subject="Color",
                    status="ready",
                    notes_revision_id="revision",
                )
            ]
        ),
        pill_note_revisions=FakeTable(
            [
                {
                    "_id": "revision",
                    "pill_id": "study",
                    "user_id": "local-workspace",
                    "recommended_sections": ["painting"],
                    "references": {},
                    "document": None,
                    "generated": {
                        "summary": "Color theory",
                        "sections": [
                            {
                                "id": "painting",
                                "title": "Painting",
                                "citationIds": [],
                                "markdown": (
                                    "Pigments\n\n### Mixing\nMix blue and yellow.\n\n"
                                    "### Brushes\nUse a flat brush."
                                ),
                            }
                        ],
                    },
                }
            ]
        ),
        pill_quizzes=FakeTable(),
    )
    user = ["local-workspace"]
    monkeypatch.setitem(app.dependency_overrides, database_dependency, lambda: db)
    monkeypatch.setitem(app.dependency_overrides, current_user_id, lambda: user[0])
    queue = Mock()
    monkeypatch.setattr(quizzes.generate_quiz_task, "delay", queue)
    with_client = TestClient(app)
    yield with_client, db, queue, user
    with_client.close()


async def test_generate_resume_score_reset_and_isolation(workspace, monkeypatch):
    client, db, queue, user = workspace
    outline = client.get(BASE + "/topics").json()
    summary, root, mixing, brushes = outline["topics"]
    assert root["recommended"] and mixing["parents"] == [root["id"]]
    body = dict(
        requestId=str(uuid4()),
        revisionId=outline["revisionId"],
        count=2,
        difficulty="hard",
        topics=[mixing["id"]],
    )
    for count in (0, 21):
        assert client.post(BASE, json={**body, "count": count}).status_code == 422
    assert client.post(BASE, json={**body, "revisionId": "stale"}).status_code == 409
    quiz = client.post(BASE, json=body).json()
    assert client.post(BASE, json=body).json()["id"] == quiz["id"]
    queue.assert_called_once()

    row = dict(
        question="Which colors?",
        choices=["Blue and yellow", "Red and pink", "Green and gray"],
        correctIndex=0,
        explanation="The note specifies blue and yellow.",
        excerpt="blue and yellow",
        topicId=mixing["id"],
        referenceIds=[],
    )

    class Client:
        async def generate_json(self, prompt, schema, **kwargs):
            assert "Mix blue and yellow." in prompt and "Use a flat brush." not in prompt
            assert generation.DIFFICULTY["hard"] in prompt
            return {"questions": [row, {**row, "question": "Which color goes with blue?"}]}

    monkeypatch.setattr(generation, "resolve_generation", AsyncMock(return_value=(None, Client())))
    await generation.build_quiz(db, *queue.call_args.args)
    url = BASE + "/" + quiz["id"]
    assert "correctIndex" not in client.get(url).json()["questions"][0]
    answer = dict(attempt=1, index=0, choice=0)
    assert client.put(url + "/answer", json=answer).json()["score"] == 1
    assert client.put(url + "/answer", json=answer).json()["score"] == 1
    assert client.post(url + "/reset", json={"attempt": 1}).status_code == 409
    assert client.get(url).json()["answered"] == 1
    assert client.get(url + "/questions/0/passage").json()["text"] == "Mix blue and yellow."
    result = client.put(url + "/answer", json={**answer, "index": 1, "choice": 2}).json()
    assert result["answered"] == 2 and result["score"] == 1
    second = client.post(BASE, json={**body, "requestId": str(uuid4())}).json()
    reset = client.post(url + "/reset", json={"attempt": 1}).json()
    assert reset["attempt"] == 2 and reset["answered"] == reset["score"] == 0
    assert [q["question"] for q in reset["questions"]] == [
        q["question"] for q in result["questions"]
    ]
    assert client.put(url + "/answer", json=answer).status_code == 409
    assert client.get(BASE + "/" + second["id"]).json()["attempt"] == 1
    user[0] = "other"
    assert client.get(url).status_code == client.get(BASE).status_code == 404


async def test_grounding_duplicates_and_exact_count():
    topic = dict(id="a", title="Color", text="Primary colors.", references={})
    row = dict(
        question="Color?",
        choices=["A", "B", "C"],
        correctIndex=0,
        explanation="Explanation",
        topicId="a",
        referenceIds=[],
        excerpt="Primary",
    )
    client = AsyncMock()
    client.generate_json.return_value = {"questions": [row, row, {**row, "excerpt": "Absent"}]}
    with pytest.raises(generation.InsufficientEvidence):
        await generation.generate_questions(client, [topic], 2, "easy")
    assert client.generate_json.await_count == 3
    client.generate_json.return_value = {
        "questions": [{**row, "question": str(i)} for i in range(21)]
    }
    for count in (1, 20):
        assert len(await generation.generate_questions(client, [topic], count, "medium")) == count


def test_edited_outline_includes_new_headings_and_preserves_recommendations():
    def block(kind, value, **attrs):
        return dict(type=kind, attrs=attrs, content=[dict(type="text", text=value)])

    snapshot = dict(
        references={},
        recommended_sections=["old"],
        document={
            "content": [
                dict(
                    type="noteSection",
                    attrs={"id": "old"},
                    content=[
                        block("heading", "Renamed", level=2),
                        block("paragraph", "New introduction"),
                        block("heading", "Subtopic", level=3),
                        block("codeBlock", "# example"),
                    ],
                ),
            ]
        },
    )
    root, child = generation.topic_outline(snapshot)
    assert root["recommended"] and root["title"] == "Renamed"
    assert root["text"] == "New introduction" and child["text"] == "# example"
    assert child["parents"] == [root["id"]] and not child["references"]


def test_original_quiz_preserves_all_questions_and_progress(workspace):
    client, db, _, _ = workspace
    citation = dict(sourceId="source", sourceName="Art notes", locator="p1", excerpt="Pigment")
    questions = [
        dict(
            id=f"q{i}",
            question=f"Color {i}?",
            choices=["Red", "Blue", "Yellow"],
            correctIndex=i,
            explanation="See the source.",
            citations=[citation],
        )
        for i in range(2)
    ]
    db.pills.documents["study"]["artifact"] = {
        "summary": "Color",
        "sections": [],
        "mcqs": questions,
    }
    (original,) = client.get(BASE).json()
    url = BASE + "/" + original["id"]
    assert len(client.get(url).json()["questions"]) == 2
    feedback = client.put(url + "/answer", json={"index": 0, "choice": 0, "attempt": 1}).json()
    assert feedback["questions"][0]["citations"] == [citation]
    (original,) = client.get(BASE).json()
    assert original["answered"] == 1


async def test_worker_failure_and_retry_stay_on_pinned_revision(workspace, monkeypatch):
    client, db, queue, _ = workspace
    topic = client.get(BASE + "/topics").json()["topics"][-1]
    body = dict(
        requestId=str(uuid4()),
        revisionId="revision",
        count=1,
        difficulty="easy",
        topics=[topic["id"]],
    )
    quiz = client.post(BASE, json=body).json()
    model = AsyncMock()
    monkeypatch.setattr(generation, "resolve_generation", AsyncMock(return_value=(None, model)))
    model.generate_json.return_value = {"questions": []}
    await generation.build_quiz(db, *queue.call_args.args)
    url = BASE + "/" + quiz["id"]
    assert client.get(url).json()["status"] == "failed"
    assert db.pills.documents["study"]["status"] == "ready"
    db.pills.documents["study"]["notes_revision_id"] = "newer"
    assert client.post(url + "/retry").json()["status"] == "queued"
    model.generate_json.return_value = {
        "questions": [
            dict(
                question="Which brush?",
                choices=["Flat", "Round", "Fan"],
                correctIndex=0,
                explanation="The notes say flat.",
                topicId=topic["id"],
                excerpt="flat brush",
                referenceIds=[],
            )
        ]
    }
    await generation.build_quiz(db, *queue.call_args.args)
    assert client.get(url).json()["status"] == "ready"

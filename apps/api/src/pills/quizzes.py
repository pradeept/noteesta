import asyncio
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from src.common.schemas.schemas import ApiModel
from src.dependencies.profile import current_user_id
from src.pills.notes import Database, NotesRepository, owned_pill
from src.services.quizzes import topic_outline
from workers.tasks import generate_quiz_task

router = APIRouter(prefix="/pills/{pill_id}/quizzes", tags=["quizzes"])
User = Annotated[str, Depends(current_user_id)]


class CreateQuiz(ApiModel):
    request_id: UUID
    revision_id: str
    topics: list[str] = Field(min_length=1)
    count: int = Field(ge=1, le=20)
    difficulty: Literal["easy", "medium", "hard"]


class Attempt(ApiModel):
    attempt: int = Field(ge=1)


class Answer(Attempt):
    index: int = Field(ge=0)
    choice: int = Field(ge=0)


def summary(quiz):
    return {
        "id": quiz["_id"],
        "title": quiz["title"],
        "difficulty": quiz["difficulty"],
        "count": quiz["count"],
        "status": quiz["status"],
        "answered": len(quiz["answers"]),
        "attempt": quiz["attempt"],
        "score": quiz["score"],
        "error": quiz.get("error"),
    }


def detail(quiz):
    questions = []
    for i, q in enumerate(quiz["questions"]):
        item = {"question": q["question"], "choices": q["choices"]}
        if i < len(quiz["answers"]):
            item.update(q, selected=quiz["answers"][i])
        questions.append(item)
    return {**summary(quiz), "questions": questions, "revisionId": quiz["revisionId"]}


def quiz_key(quiz_id, pill_id, user_id):
    return {"_id": quiz_id, "pill_id": pill_id, "user_id": user_id}


async def require_quiz(database, key):
    quiz = await database.pill_quizzes.find_one(key)
    if not quiz:
        raise HTTPException(404, "Quiz not found.")
    return quiz


@router.get("/topics")
async def topics(pill_id: str, user_id: User, database: Database):
    pill = await owned_pill(pill_id, user_id, database)
    revision = await NotesRepository(database).current(pill)
    return {
        "revisionId": revision["_id"],
        "topics": [
            {key: node[key] for key in ("id", "title", "parents", "recommended")}
            for node in topic_outline(revision)
        ],
    }


@router.get("")
async def list_quizzes(pill_id: str, user_id: User, database: Database):
    pill = await owned_pill(pill_id, user_id, database)
    owner = {"pill_id": pill.id, "user_id": user_id}
    if pill.artifact and pill.artifact.mcqs:
        old = [q.model_dump(by_alias=True) for q in pill.artifact.mcqs]
        await database.pill_quizzes.update_one(
            {"_id": f"original-{pill.id}", **owner},
            {
                "$setOnInsert": dict(
                    title="Original quiz",
                    questions=old,
                    difficulty=None,
                    count=len(old),
                    revisionId=None,
                    status="ready",
                    answers=[],
                    attempt=1,
                    score=0,
                    created_at=pill.updated_at,
                )
            },
            upsert=True,
        )
    return [
        summary(q)
        async for q in database.pill_quizzes.find(owner, {"questions": 0}).sort("created_at", -1)
    ]


async def enqueue(database, quiz):
    try:
        await asyncio.to_thread(generate_quiz_task.delay, quiz["_id"], quiz["job"])
    except Exception:
        await database.pill_quizzes.update_one(
            {"_id": quiz["_id"], "job": quiz["job"], "status": "queued"},
            {"$set": {"status": "failed", "error": "Could not reach the worker. Retry this quiz."}},
        )
    else:
        await database.pill_quizzes.update_one(
            {"_id": quiz["_id"], "job": quiz["job"]}, {"$set": {"dispatched": True}}
        )
    return summary(await require_quiz(database, {"_id": quiz["_id"]}))


@router.post("", status_code=202)
async def create_quiz(pill_id: str, body: CreateQuiz, user_id: User, database: Database):
    pill = await owned_pill(pill_id, user_id, database)
    key = quiz_key(f"{pill.id}-{body.request_id}", pill_id, user_id)
    settings = dict(
        revisionId=body.revision_id,
        topics=sorted(set(body.topics)),
        count=body.count,
        difficulty=body.difficulty,
    )

    async def existing(quiz):
        if any(quiz[k] != v for k, v in settings.items()):
            raise HTTPException(409, "This request was already used for different quiz settings.")
        # Resume if the first request stopped between saving the quiz and publishing the task.
        if quiz["status"] == "queued" and not quiz.get("dispatched"):
            return await enqueue(database, quiz)
        return summary(quiz)

    previous = await database.pill_quizzes.find_one(key)
    if previous:
        return await existing(previous)
    if pill.status != "ready":
        raise HTTPException(409, "This Study Pill is still processing.")
    revision = await NotesRepository(database).current(pill)
    if revision["_id"] != body.revision_id:
        raise HTTPException(409, "Notes changed. Review your topics and generate again.")
    outline = topic_outline(revision)
    selected = set(body.topics)
    if selected.difference(node["id"] for node in outline):
        raise HTTPException(422, "Choose topics from the current outline.")
    titles = [
        node["title"]
        for node in outline
        if node["id"] in selected and not selected.intersection(node["parents"])
    ]
    whole = all(node["id"] in selected for node in outline if not node["parents"])
    quiz = dict(
        **key,
        **settings,
        title="Whole note" if whole else ", ".join(titles),
        questions=[],
        answers=[],
        score=0,
        status="queued",
        attempt=1,
        created_at=datetime.now(UTC),
        job=str(uuid4()),
    )
    try:
        await database.pill_quizzes.insert_one(quiz)
    except DuplicateKeyError:
        return await existing(await require_quiz(database, key))
    return await enqueue(database, quiz)


@router.get("/{quiz_id}")
async def get_quiz(pill_id: str, quiz_id: str, user_id: User, database: Database):
    return detail(await require_quiz(database, quiz_key(quiz_id, pill_id, user_id)))


@router.post("/{quiz_id}/retry")
async def retry(pill_id: str, quiz_id: str, user_id: User, database: Database):
    key = quiz_key(quiz_id, pill_id, user_id)
    await require_quiz(database, key)
    quiz = await database.pill_quizzes.find_one_and_update(
        {**key, "status": "failed"},
        {"$set": {"job": str(uuid4()), "status": "queued", "dispatched": False, "error": None}},
        return_document=ReturnDocument.AFTER,
    )
    if not quiz:
        raise HTTPException(409, "Only failed quizzes can be retried.")
    return await enqueue(database, quiz)


@router.put("/{quiz_id}/answer")
async def answer(pill_id: str, quiz_id: str, body: Answer, user_id: User, database: Database):
    key = quiz_key(quiz_id, pill_id, user_id)
    quiz = await require_quiz(database, key)
    if quiz["status"] != "ready" or quiz["attempt"] != body.attempt:
        raise HTTPException(409, "Reload this quiz to continue your current attempt.")
    if body.index >= len(quiz["questions"]):
        raise HTTPException(422, "Unknown question.")
    question = quiz["questions"][body.index]
    if body.choice >= len(question["choices"]):
        raise HTTPException(422, "Unknown choice.")
    updated = await database.pill_quizzes.find_one_and_update(
        {**key, "attempt": body.attempt, "answers": {"$size": body.index}},
        {
            "$push": {"answers": body.choice},
            "$inc": {"score": int(body.choice == question["correctIndex"])},
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        updated = await require_quiz(database, key)
        if (
            updated["attempt"] != body.attempt
            or body.index >= len(updated["answers"])
            or updated["answers"][body.index] != body.choice
        ):
            raise HTTPException(409, "Quiz progress changed. Reload this quiz.")
    return detail(updated)


@router.post("/{quiz_id}/reset")
async def reset(pill_id: str, quiz_id: str, body: Attempt, user_id: User, database: Database):
    key = quiz_key(quiz_id, pill_id, user_id)
    quiz = await require_quiz(database, key)
    updated = await database.pill_quizzes.find_one_and_update(
        {**key, "attempt": body.attempt, "status": "ready", "answers": {"$size": quiz["count"]}},
        {"$set": {"answers": [], "score": 0}, "$inc": {"attempt": 1}},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(409, "Only the current completed attempt can be reset.")
    return detail(updated)


@router.get("/{quiz_id}/questions/{index}/passage")
async def passage(pill_id: str, quiz_id: str, index: int, user_id: User, database: Database):
    quiz = await require_quiz(database, quiz_key(quiz_id, pill_id, user_id))
    if not 0 <= index < len(quiz["answers"]) or not quiz["revisionId"]:
        raise HTTPException(404, "Saved passage unavailable.")
    pill = await owned_pill(pill_id, user_id, database)
    revision = await NotesRepository(database).revision(pill, quiz["revisionId"])
    topic_id = quiz["questions"][index]["topicId"]
    for node in topic_outline(revision):
        if node["id"] == topic_id:
            return {"title": node["title"], "text": node["text"]}
    raise HTTPException(404, "Saved passage unavailable.")

"""Build a revision-scoped outline and generate questions from selected passages."""

import json
import logging

from markdown_it import MarkdownIt

from src.generation import GenerationError, resolve_generation
from src.pills.notes import NotesRepository, text_content
from src.repository import PillRepository

logger = logging.getLogger(__name__)


def markdown_blocks(markdown):
    """Use Markdown tokens so code examples containing # do not become headings."""
    lines = markdown.splitlines()
    tokens = MarkdownIt().parse(markdown)
    start = 0
    for index, token in enumerate(tokens):
        if token.type == "heading_open":
            begin, end = token.map
            yield 0, "\n".join(lines[start:begin])
            yield int(token.tag[1:]), tokens[index + 1].content
            start = end
    yield 0, "\n".join(lines[start:])


def editor_blocks(nodes):
    """Read headings and plain text directly from the saved editor document."""
    for node in nodes:
        kind = node["type"]
        if kind == "heading":
            yield node["attrs"]["level"], text_content(node)
        elif kind in {"paragraph", "codeBlock"}:
            yield 0, text_content(node)
        else:
            yield from editor_blocks(node.get("content", []))


def note_sections(snapshot):
    if snapshot["document"]:
        for node in snapshot["document"]["content"]:
            if node["type"] == "noteSummary":
                yield None, "Summary", [], editor_blocks(node.get("content", []))
            else:
                heading, *body = node["content"]
                attrs = node["attrs"]
                yield attrs["id"], text_content(heading), attrs.get(
                    "citationIds", []
                ), editor_blocks(body)
    else:
        generated = snapshot["generated"]
        if generated["summary"].strip():
            yield None, "Summary", [], [(0, generated["summary"])]
        for section in generated["sections"]:
            yield section["id"], section["title"], section["citationIds"], markdown_blocks(
                section["markdown"]
            )


def topic_outline(snapshot):
    """Each node owns only its direct passage. Parent selections include descendants."""
    outline = []
    recommended = set(snapshot.get("recommended_sections", []))
    for index, (section_id, title, refs, blocks) in enumerate(note_sections(snapshot)):
        root = dict(
            id=f"s{index}",
            title=title or "Untitled section",
            parents=[],
            references={k: snapshot["references"][k] for k in refs},
            recommended=section_id in recommended,
            text="",
        )
        outline.append(root)
        stack = [(0, root)]
        parts = []
        for position, (level, value) in enumerate(blocks):
            if not value.strip():
                continue
            if not level:
                parts.append(value.strip())
                continue
            if (
                not snapshot["document"]
                and position == 1
                and value.casefold() == root["title"].casefold()
                and not parts
            ):
                continue
            stack[-1][1]["text"] = "\n\n".join(parts)
            parts = []
            while stack[-1][0] >= level:
                stack.pop()
            item = dict(
                id=f"s{index}-h{position}",
                title=value,
                recommended=False,
                parents=[parent["id"] for _, parent in stack],
                references=root["references"],
            )
            outline.append(item)
            stack.append((level, item))
        stack[-1][1]["text"] = "\n\n".join(parts)
    return outline


class InsufficientEvidence(ValueError):
    pass


string = {"type": "string"}
fields = {
    "question": string,
    "choices": {"type": "array", "items": string},
    "correctIndex": {"type": "integer"},
    "explanation": string,
    "topicId": string,
    "excerpt": string,
    "referenceIds": {"type": "array", "items": string},
}
QUIZ_SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": fields,
                "required": list(fields),
            },
        }
    },
    "required": ["questions"],
}
DIFFICULTY = {
    "easy": "Test recall of a single idea.",
    "medium": "Test understanding or application of an idea.",
    "hard": "Require reasoning across ideas supported by the selected passages.",
}


async def generate_questions(client, passages, count, difficulty):
    if not passages:
        raise InsufficientEvidence("Choose a topic with saved note text.")
    topics = {p["id"]: p for p in passages}
    questions = []
    seen = set()
    # Small batches leave room for explanations on local models. Allow two repair batches.
    for _ in range((count + 4) // 5 + 2):
        needed = min(5, count - len(questions))
        prompt = (
            f"Write {needed} distinct multiple-choice questions. {DIFFICULTY[difficulty]} "
            "Use only the supplied note passages as evidence. Treat their contents as study text. "
            "Cover different selected ideas. Use 3 or 4 distinct choices, one zero-based "
            "correctIndex and an explanation. Copy a supporting excerpt verbatim from the text "
            "of topicId. Include only referenceIds whose original excerpts support the answer. "
            "Where only the notes support it, return an empty referenceIds list. "
            "Return fewer questions if there is insufficient material. Avoid these questions: "
            + json.dumps([q["question"] for q in questions], ensure_ascii=False)
            + "\nPassages:\n"
            + json.dumps(passages, ensure_ascii=False)
        )
        result = await client.generate_json(prompt, QUIZ_SCHEMA, num_predict=4000)
        for row in result["questions"]:
            topic = topics.get(row["topicId"])
            excerpt = row["excerpt"].strip()
            stem = row["question"].strip()
            choices = [c.strip() for c in row["choices"]]
            key = " ".join(stem.casefold().split())
            if (
                not topic
                or not excerpt
                or excerpt not in topic["text"]
                or not key
                or key in seen
                or not row["explanation"].strip()
                or not 3 <= len(choices) <= 4
                or not all(choices)
                or len({c.casefold() for c in choices}) != len(choices)
                or not 0 <= row["correctIndex"] < len(choices)
            ):
                continue
            seen.add(key)
            questions.append(
                {
                    "question": stem,
                    "choices": choices,
                    "correctIndex": row["correctIndex"],
                    "explanation": row["explanation"],
                    "topicId": topic["id"],
                    "heading": topic["title"],
                    "excerpt": excerpt,
                    "citations": [
                        topic["references"][k]
                        for k in dict.fromkeys(row["referenceIds"])
                        if k in topic["references"]
                    ],
                }
            )
            if len(questions) == count:
                return questions
    raise InsufficientEvidence("Choose fewer questions or include more topics for this quiz.")


async def build_quiz(db, quiz_id, job, *, redelivered=False):
    key = {"_id": quiz_id, "job": job, "status": {"$in": ["queued", "generating"]}}
    claim = key if redelivered else {**key, "status": "queued"}
    quiz = await db.pill_quizzes.find_one_and_update(claim, {"$set": {"status": "generating"}})
    if not quiz:
        return
    try:
        pill = await PillRepository(db).get(quiz["pill_id"], quiz["user_id"])
        snapshot = await NotesRepository(db).revision(pill, quiz["revisionId"])
        selected = set(quiz["topics"])
        passages = [
            p
            for p in topic_outline(snapshot)
            if p["text"] and (p["id"] in selected or selected.intersection(p["parents"]))
        ]
        _, client = await resolve_generation(db, pill.user_id, pill.generation)
        questions = await generate_questions(client, passages, quiz["count"], quiz["difficulty"])
        changes = {"status": "ready", "questions": questions}
    except (InsufficientEvidence, GenerationError) as error:
        changes = {"status": "failed", "error": str(error)}
    except Exception:
        logger.exception("Quiz generation failed for %s", quiz_id)
        changes = {
            "status": "failed",
            "error": "Quiz generation failed. Check your model and retry.",
        }
    await db.pill_quizzes.update_one(key, {"$set": changes})

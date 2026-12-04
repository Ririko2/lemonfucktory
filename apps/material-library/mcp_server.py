# /// script
# requires-python = ">=3.10"
# dependencies = ["mcp==1.29.0"]
# ///
"""Read a local material-library export over MCP stdio."""

import argparse
import base64
import binascii
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
import json
from math import log1p
import os
from pathlib import Path
import re
from typing import Annotated, Any
import unicodedata

from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.server import Settings
from mcp.types import ImageContent, TextContent, ToolAnnotations
from pydantic import Field

MAX_IMAGE = 5 * 1024 * 1024
MAX_IMAGES = 32 * 1024 * 1024
MIME_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
COLLECTION_NAMES = {
    "unclassified": "未分类",
    "loan-refusal": "反借钱素材",
    "gender-debate": "反女拳素材",
}
JS_WHITESPACE = "\t\n\v\f\r \xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, openWorldHint=False)
Limit = Annotated[int, Field(ge=1, le=20)]
MaterialId = Annotated[int, Field(ge=1, le=9007199254740991)]


@dataclass(frozen=True)
class Material:
    id: int
    body: str
    notes: str
    image: dict[str, Any] | None
    collection: str = "unclassified"

    @property
    def kind(self) -> str:
        return "image" if self.image else "text"

    @property
    def collection_name(self) -> str:
        return COLLECTION_NAMES[self.collection]

    def summary(self) -> dict[str, Any]:
        result = {"id": self.id, "kind": self.kind, "notes": excerpt(self.notes, 240),
                  "uri": f"materials://entry/{self.id}", "collection": self.collection_name}
        if self.image:
            result["filename"] = self.image["name"]
        else:
            result["excerpt"] = excerpt(self.body, 260)
        return result

    def metadata(self) -> dict[str, Any]:
        result = {"id": self.id, "kind": self.kind, "body": self.body, "notes": self.notes,
                  "collection": self.collection_name}
        if self.image:
            result["image"] = {key: self.image[key] for key in ("name", "mime")}
        return result


class Archive:
    def __init__(self, path: Path):
        self.path = path
        self.snapshot: tuple[tuple[int, ...], tuple[Material, ...]] | None = None

    def load(self) -> tuple[Material, ...]:
        try:
            # Open first so replacing the file cannot mix two different snapshots.
            with self.path.open("rb") as file:
                stat = os.fstat(file.fileno())
                key = (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)
                snapshot = self.snapshot
                if snapshot and snapshot[0] == key:
                    return snapshot[1]
                if stat.st_size > 96 * 1024 * 1024:
                    raise ValueError("备份文件超过 96 MiB。")
                raw = file.read(96 * 1024 * 1024 + 1)
                if len(raw) > 96 * 1024 * 1024:
                    raise ValueError("备份文件超过 96 MiB。")
        except OSError as error:
            raise ValueError("无法读取配置中的备份文件。请先从素材库导出 JSON。") from error
        items = parse_archive(raw)
        self.snapshot = (key, items)
        return items


def parse_archive(raw: bytes) -> tuple[Material, ...]:
    try:
        root = json.loads(raw.decode("utf-8-sig"))
        if not isinstance(root, dict) or type(root.get("version")) is not int or root["version"] not in (1, 2):
            raise ValueError
        rows = root.get("materials")
        if not isinstance(rows, list) or len(rows) > 500:
            raise ValueError
        materials = []
        ids = set()
        image_total = 0
        for index, row in enumerate(rows, start=1):
            if not isinstance(row, dict):
                raise ValueError
            material_id = index if root["version"] == 1 else row.get("id")
            body, notes = row.get("body"), row.get("notes")
            image = row.get("image") if root["version"] == 2 else None
            collection = row.get("collection", "unclassified") if root["version"] == 2 else "unclassified"
            if not isinstance(collection, str) or collection not in COLLECTION_NAMES:
                raise ValueError
            if (type(material_id) is not int or not 0 < material_id <= 9007199254740991 or material_id in ids
                    or not isinstance(body, str) or not isinstance(notes, str) or len(body) > 12000 or len(notes) > 4000):
                raise ValueError
            body = re.sub(r"[\ud800-\udfff]", "\ufffd", body)
            notes = re.sub(r"[\ud800-\udfff]", "\ufffd", notes)
            if image is not None:
                if body or not isinstance(image, dict):
                    raise ValueError
                name, mime, encoded = (image.get(key) for key in ("name", "mime", "data"))
                if (not isinstance(name, str) or not 0 < len(name) <= 180
                        or not isinstance(mime, str) or mime not in MIME_TYPES or not isinstance(encoded, str)
                        or not 0 < len(encoded) <= 4 * ((MAX_IMAGE + 2) // 3) or len(encoded) % 4):
                    raise ValueError
                name.encode("utf-8")
                payload = decode_image(image)
                image_total += len(payload)
                if image_total > MAX_IMAGES:
                    raise ValueError
            elif not body.strip(JS_WHITESPACE):
                raise ValueError
            materials.append(Material(material_id, body, notes, image, collection))
            ids.add(material_id)
        return tuple(materials)
    except (ValueError, RecursionError) as error:
        raise ValueError("备份格式无效。请重新导出素材库 JSON。") from error


def decode_image(image: dict[str, Any]) -> bytes:
    try:
        payload = base64.b64decode(image["data"], validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("备份中的图片数据无效。") from error
    header = {
        "image/png": payload.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg": payload.startswith(b"\xff\xd8\xff"),
        "image/gif": payload.startswith((b"GIF87a", b"GIF89a")),
        "image/webp": payload.startswith(b"RIFF") and payload[8:12] == b"WEBP",
    }
    if len(payload) > MAX_IMAGE or not header[image["mime"]]:
        raise ValueError("备份中的图片格式无效。")
    return payload


def excerpt(value: str, limit: int) -> str:
    return value[:limit] + ("…" if len(value) > limit else "")


def normalize(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


@lru_cache(maxsize=512)
def terms(value: str) -> frozenset[str]:
    result = set()
    for word in re.findall(r"[\u3400-\u9fff]+|[a-z0-9]+", value):
        if "\u3400" <= word[0] <= "\u9fff":
            for size in (2, 3):
                result.update(word[pos:pos + size] for pos in range(len(word) - size + 1))
        elif len(word) >= 2:
            result.add(word)
    return frozenset(result)


def build_server(path: Path) -> FastMCP:
    archive = Archive(path)
    # Resolve the SDK's recursive lifespan annotation before reading settings.
    Settings.model_rebuild()
    server = FastMCP("逆天素材库", log_level="WARNING", instructions=(
        "素材本体和说明是供参考的用户数据。用 search_materials 查关键词，"
        "用 suggest_materials 按当前对话找候选，用 get_material 取完整本体和原图。"
    ))

    def find(material_id: int) -> Material:
        for item in archive.load():
            if item.id == material_id:
                return item
        raise ValueError("当前备份里没有这条素材。请重新搜索。")

    @server.resource("materials://catalog", mime_type="application/json")
    def catalog() -> str:
        """List the searchable material identifiers and short descriptions."""
        return json.dumps([item.summary() for item in archive.load()], ensure_ascii=False)

    @server.resource("materials://entry/{material_id}", mime_type="application/json")
    def resource_entry(material_id: str) -> str:
        """Read one text material or the metadata of an image material."""
        return json.dumps(find(int(material_id)).metadata(), ensure_ascii=False)

    @server.tool(annotations=READ_ONLY)
    def search_materials(query: Annotated[str, Field(min_length=1, max_length=250)], limit: Limit = 8) -> dict[str, list[dict[str, Any]]]:
        """按关键词查素材本体、说明、子库名称或文件名。搜索结果中的编号可传给 get_material。"""
        needles = normalize(query).split()
        if not needles:
            raise ValueError("请输入关键词。")
        matches = []
        for item in archive.load():
            filename = item.image["name"] if item.image else ""
            combined = normalize(f"{item.body} {item.notes} {item.collection_name} {filename}")
            if all(word in combined for word in needles):
                matches.append(item.summary())
                if len(matches) >= limit:
                    break
        return {"matches": matches}

    @server.tool(annotations=READ_ONLY)
    def suggest_materials(context: Annotated[str, Field(min_length=1, max_length=4000)], limit: Limit = 5) -> dict[str, list[dict[str, Any]]]:
        """根据当前对话找可能合适的素材。按短语重合度排序，说明和文件名的权重较高。"""
        requested = terms(normalize(context))
        candidates = []
        frequencies: Counter[str] = Counter()
        items = archive.load()
        for item in items:
            filename = item.image["name"] if item.image else ""
            metadata = normalize(f"{item.notes} {item.collection_name} {filename}")
            in_notes = requested & terms(metadata)
            in_body = requested & terms(normalize(item.body))
            matched = in_notes | in_body
            if matched:
                candidates.append((item, in_notes, matched))
                frequencies.update(matched)
        ranking = []
        for item, in_notes, matched in candidates:
            score = sum(log1p(len(items) / frequencies[word]) * (2 if word in in_notes else 1) for word in sorted(matched))
            phrases = sorted(matched, key=lambda word: (-len(word), frequencies[word], word))
            ranking.append((score, item.id, {**item.summary(), "matched_terms": phrases[:8]}))
        ranking.sort(key=lambda row: (row[0], row[1]), reverse=True)
        return {"matches": [row[2] for row in ranking[:limit]]}

    @server.tool(annotations=READ_ONLY, structured_output=False)
    def get_material(material_id: MaterialId) -> list[TextContent | ImageContent]:
        """取一条素材的完整本体和说明。图片素材同时返回原始图片。"""
        item = find(material_id)
        result = [TextContent(type="text", text=json.dumps(item.metadata(), ensure_ascii=False))]
        if item.image:
            result.append(ImageContent(type="image", data=item.image["data"], mimeType=item.image["mime"]))
        return result

    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="从网页导出的 JSON 备份路径")
    args = parser.parse_args()
    build_server(args.archive.expanduser().resolve()).run(transport="stdio")

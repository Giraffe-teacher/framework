"""
DragonLearn Framework - Analytics Service Router
学习行为分析：事件采集、学习报告、数据导出
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from typing import Optional, List
import json, os
from datetime import datetime, timedelta
from collections import defaultdict

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

DATA_DIR = "./data"
EVENTS_FILE = "./data/events.jsonl"

def init_dirs(data_dir: str):
    global DATA_DIR, EVENTS_FILE
    DATA_DIR = data_dir
    EVENTS_FILE = os.path.join(data_dir, "events.jsonl")
    os.makedirs(data_dir, exist_ok=True)


# ========== Models ==========

class EventRecord(BaseModel):
    event_type: str      # 14种: page_view, level_start, code_run, code_error, code_submit, ...
    student_id: str
    timestamp: Optional[str] = None
    level_id: Optional[str] = None
    data: Optional[dict] = {}

class BatchEvents(BaseModel):
    events: List[EventRecord]


# ========== Helpers ==========

def _append_event(event: dict):
    """追加写入事件到 JSONL 文件"""
    if not event.get("timestamp"):
        event["timestamp"] = datetime.now().isoformat()
    with open(EVENTS_FILE, "a", encoding="utf-8") as f:
        f.write(json.dumps(event, ensure_ascii=False) + "\n")

def _load_events(student_id: str = None, days: int = None) -> list:
    """读取事件，支持按学生ID和时间范围过滤"""
    events = []
    if not os.path.exists(EVENTS_FILE):
        return events

    cutoff = None
    if days:
        cutoff = (datetime.now() - timedelta(days=days)).isoformat()

    with open(EVENTS_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if student_id and e.get("student_id") != student_id:
                continue
            if cutoff and e.get("timestamp", "") < cutoff:
                continue
            events.append(e)
    return events


# ========== Routes ==========

@router.post("/event")
async def record_event(event: EventRecord):
    """记录单个学习事件"""
    _append_event(event.dict())
    return {"success": True}


@router.post("/events/batch")
async def record_events_batch(batch: BatchEvents):
    """批量记录学习事件"""
    for e in batch.events:
        _append_event(e.dict())
    return {"success": True, "count": len(batch.events)}


@router.get("/events/{student_id}")
async def get_student_events(
    student_id: str,
    days: int = Query(default=30, ge=1, le=365),
    event_type: Optional[str] = None,
):
    """查询学生事件流"""
    events = _load_events(student_id, days)
    if event_type:
        events = [e for e in events if e.get("event_type") == event_type]
    return {"student_id": student_id, "events": events, "count": len(events)}


@router.get("/dashboard/{student_id}")
async def student_dashboard(student_id: str):
    """学生个人学习仪表盘"""
    events = _load_events(student_id, days=90)

    # 基础统计
    total_events = len(events)
    code_runs = [e for e in events if e.get("event_type") == "code_run"]
    code_errors = [e for e in events if e.get("event_type") == "code_error"]
    submissions = [e for e in events if e.get("event_type") == "code_submit"]
    ai_chats = [e for e in events if e.get("event_type") == "ai_interaction"]

    # 每日活跃度
    daily = defaultdict(int)
    for e in events:
        if e.get("timestamp"):
            daily[e["timestamp"][:10]] += 1

    # 按关卡分布
    level_dist = defaultdict(int)
    for e in events:
        lid = e.get("level_id", "unknown")
        level_dist[lid] += 1

    # 错误率
    error_rate = len(code_errors) / max(len(code_runs), 1)

    # AI求助倾向
    ai_rate = len(ai_chats) / max(total_events, 1)

    return {
        "student_id": student_id,
        "summary": {
            "total_events": total_events,
            "code_runs": len(code_runs),
            "code_errors": len(code_errors),
            "error_rate": round(error_rate, 3),
            "submissions": len(submissions),
            "ai_interactions": len(ai_chats),
            "ai_usage_rate": round(ai_rate, 3),
            "active_days": len(daily),
        },
        "daily_activity": dict(sorted(daily.items())),
        "level_distribution": dict(level_dist),
    }


@router.get("/report/class")
async def class_report(
    class_name: Optional[str] = None,
    days: int = Query(default=30, ge=1, le=365),
):
    """班级/全体学习报告"""
    events = _load_events(days=days)

    # 按学生聚合
    students = defaultdict(lambda: {"total": 0, "code_runs": 0, "submissions": 0, "errors": 0, "ai": 0})
    for e in events:
        sid = e.get("student_id", "anonymous")
        students[sid]["total"] += 1
        t = e.get("event_type", "")
        if t == "code_run":
            students[sid]["code_runs"] += 1
        elif t == "code_submit":
            students[sid]["submissions"] += 1
        elif t == "code_error":
            students[sid]["errors"] += 1
        elif t == "ai_interaction":
            students[sid]["ai"] += 1

    # 汇总指标
    total_students = len(students)
    total_events = len(events)
    avg_events = total_events / max(total_students, 1)
    avg_error_rate = (
        sum(s["errors"] / max(s["code_runs"], 1) for s in students.values()) / max(total_students, 1)
    )

    # 活跃天数分布
    student_daily = defaultdict(set)
    for e in events:
        if e.get("timestamp"):
            student_daily[e.get("student_id", "")].add(e["timestamp"][:10])
    avg_active_days = sum(len(d) for d in student_daily.values()) / max(total_students, 1)

    return {
        "period_days": days,
        "total_students": total_students,
        "total_events": total_events,
        "avg_events_per_student": round(avg_events, 1),
        "avg_error_rate": round(avg_error_rate, 3),
        "avg_active_days": round(avg_active_days, 1),
        "students": dict(students),
    }


@router.get("/export/{student_id}")
async def export_student_data(student_id: str, format: str = "json"):
    """导出学生学习数据"""
    events = _load_events(student_id)
    if format == "json":
        return {"student_id": student_id, "events": events}
    elif format == "csv":
        import io, csv
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=["timestamp", "event_type", "level_id", "student_id"])
        writer.writeheader()
        for e in events:
            writer.writerow({
                "timestamp": e.get("timestamp", ""),
                "event_type": e.get("event_type", ""),
                "level_id": e.get("level_id", ""),
                "student_id": e.get("student_id", ""),
            })
        from fastapi.responses import PlainTextResponse
        return PlainTextResponse(
            output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename={student_id}_analytics.csv"},
        )
    raise HTTPException(400, "不支持的格式，可选: json, csv")


@router.get("/snapshot")
async def take_snapshot():
    """数据快照：当前系统整体状态"""
    events = _load_events(days=1)
    students_dir = os.path.join(DATA_DIR, "students")
    student_count = 0
    if os.path.exists(students_dir):
        student_count = len([f for f in os.listdir(students_dir) if f.endswith(".json")])

    return {
        "timestamp": datetime.now().isoformat(),
        "today_events": len(events),
        "total_students": student_count,
        "event_types": dict(
            defaultdict(int, {e.get("event_type"): sum(1 for ev in events if ev.get("event_type") == e["event_type"]) for e in events})
        ),
    }

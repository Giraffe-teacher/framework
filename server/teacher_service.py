"""
DragonLearn Framework - Teacher Service Router
教师服务：班级管理、学生监控、数据看板、导出报告
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from typing import Optional, List
import json, os, csv, io
from datetime import datetime, timedelta
from collections import defaultdict

router = APIRouter(prefix="/api/teacher", tags=["teacher"])

DATA_DIR = "./data"
STUDENTS_DIR = "./data/students"
EVENTS_FILE = "./data/events.jsonl"
MASTERY_DIR = "./data/mastery"

def init_dirs(data_dir: str):
    global DATA_DIR, STUDENTS_DIR, EVENTS_FILE, MASTERY_DIR
    DATA_DIR = data_dir
    STUDENTS_DIR = os.path.join(data_dir, "students")
    EVENTS_FILE = os.path.join(data_dir, "events.jsonl")
    MASTERY_DIR = os.path.join(data_dir, "mastery")


# ========== Models ==========

class ClassConfig(BaseModel):
    name: str
    subject: str
    levels: Optional[List[str]] = []


# ========== Helpers ==========

def _load_all_students() -> list:
    students = []
    if not os.path.exists(STUDENTS_DIR):
        return students
    for fname in os.listdir(STUDENTS_DIR):
        if not fname.endswith(".json"):
            continue
        try:
            with open(os.path.join(STUDENTS_DIR, fname), "r", encoding="utf-8") as f:
                students.append(json.load(f))
        except (json.JSONDecodeError, IOError):
            continue
    return students

def _load_events(days: int = None) -> list:
    events = []
    if not os.path.exists(EVENTS_FILE):
        return events
    cutoff = (datetime.now() - timedelta(days=days)).isoformat() if days else None
    with open(EVENTS_FILE, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if cutoff and e.get("timestamp", "") < cutoff:
                continue
            events.append(e)
    return events


# ========== Routes ==========

@router.get("/overview")
async def class_overview(days: int = Query(default=7, ge=1, le=365)):
    """班级概览：核心指标汇总"""
    students = _load_all_students()
    events = _load_events(days)

    # 基础指标
    total_students = len(students)
    active_students = len(set(e.get("student_id") for e in events))

    # 关卡完成情况
    completed_levels = defaultdict(int)
    total_completions = 0
    for s in students:
        for lid, p in s.get("progress", {}).items():
            if p.get("status") == "completed":
                completed_levels[lid] += 1
                total_completions += 1

    # 成就统计
    all_achievements = defaultdict(int)
    for s in students:
        for aid in s.get("achievements", []):
            all_achievements[aid] += 1

    # 事件类型分布
    event_types = defaultdict(int)
    for e in events:
        event_types[e.get("event_type", "unknown")] += 1

    # 平均完成度
    avg_levels_per_student = total_completions / max(total_students, 1)

    return {
        "period_days": days,
        "total_students": total_students,
        "active_students": active_students,
        "completion_rate": round(active_students / max(total_students, 1), 3),
        "total_completions": total_completions,
        "avg_levels_per_student": round(avg_levels_per_student, 1),
        "level_breakdown": dict(completed_levels),
        "top_achievements": dict(sorted(all_achievements.items(), key=lambda x: x[1], reverse=True)[:10]),
        "event_distribution": dict(event_types),
    }


@router.get("/students")
async def list_students(
    sort_by: str = Query(default="exp", enum=["exp", "level", "name", "completions"]),
    order: str = Query(default="desc", enum=["asc", "desc"]),
    limit: int = Query(default=50, ge=1, le=200),
):
    """学生列表：支持排序和分页"""
    students = _load_all_students()

    for s in students:
        s["_completions"] = sum(1 for p in s.get("progress", {}).values() if p.get("status") == "completed")

    reverse = order == "desc"
    if sort_by == "exp":
        students.sort(key=lambda s: s.get("exp", 0), reverse=reverse)
    elif sort_by == "level":
        students.sort(key=lambda s: s.get("level", 1), reverse=reverse)
    elif sort_by == "name":
        students.sort(key=lambda s: s.get("name", ""), reverse=reverse)
    elif sort_by == "completions":
        students.sort(key=lambda s: s.get("_completions", 0), reverse=reverse)

    result = []
    for s in students[:limit]:
        result.append({
            "student_id": s["id"],
            "name": s["name"],
            "class_name": s.get("class_name", ""),
            "level": s.get("level", 1),
            "exp": s.get("exp", 0),
            "completed_levels": s["_completions"],
            "total_achievements": len(s.get("achievements", [])),
            "last_login": s.get("last_login"),
        })

    return {"students": result, "total": len(students)}


@router.get("/student/{student_id}")
async def student_detail(student_id: str):
    """单个学生详细报告"""
    # 加载学生数据
    student_path = os.path.join(STUDENTS_DIR, f"{student_id}.json")
    if not os.path.exists(student_path):
        raise HTTPException(404, "学生不存在")

    with open(student_path, "r", encoding="utf-8") as f:
        student = json.load(f)

    # 加载事件
    events = _load_events(days=90)
    student_events = [e for e in events if e.get("student_id") == student_id]

    # 加载掌握度
    mastery_path = os.path.join(MASTERY_DIR, f"{student_id}.json")
    mastery = {}
    if os.path.exists(mastery_path):
        with open(mastery_path, "r", encoding="utf-8") as f:
            mastery = json.load(f)

    # 事件分析
    event_summary = defaultdict(int)
    for e in student_events:
        event_summary[e.get("event_type", "unknown")] += 1

    # 错误分析
    code_errors = [e for e in student_events if e.get("event_type") == "code_error"]
    error_types = defaultdict(int)
    for e in code_errors:
        err = e.get("data", {}).get("error_type", "unknown")
        error_types[err] += 1

    # 活跃时间分布（按小时）
    hourly = defaultdict(int)
    for e in student_events:
        ts = e.get("timestamp", "")
        if len(ts) >= 13 and ts[11:13].isdigit():
            hourly[int(ts[11:13])] += 1

    return {
        "profile": {
            "id": student["id"],
            "name": student["name"],
            "class_name": student.get("class_name", ""),
            "level": student.get("level", 1),
            "exp": student.get("exp", 0),
            "created_at": student.get("created_at"),
            "last_login": student.get("last_login"),
        },
        "progress": student.get("progress", {}),
        "achievements": student.get("achievements", []),
        "knowledge_mastery": {k: v.get("mastery", 0) for k, v in mastery.items()},
        "activity": {
            "total_events_90d": len(student_events),
            "event_breakdown": dict(event_summary),
            "error_types": dict(error_types),
            "hourly_distribution": dict(sorted(hourly.items())),
        },
    }


@router.get("/scenario-analysis")
async def scenario_analysis(days: int = Query(default=30, ge=1, le=365)):
    """按关卡/场景分析"""
    events = _load_events(days)

    # 按关卡聚合
    levels = defaultdict(lambda: {
        "attempts": 0,
        "completions": 0,
        "failures": 0,
        "avg_score": [],
        "avg_time": [],
        "students": set(),
    })

    for e in events:
        lid = e.get("level_id")
        if not lid:
            continue
        levels[lid]["students"].add(e.get("student_id", ""))
        t = e.get("event_type", "")

        if t == "level_start":
            levels[lid]["attempts"] += 1
        elif t == "code_submit":
            d = e.get("data", {})
            if d.get("passed"):
                levels[lid]["completions"] += 1
                if d.get("score") is not None:
                    levels[lid]["avg_score"].append(d["score"])
            else:
                levels[lid]["failures"] += 1
            if d.get("time_spent") is not None:
                levels[lid]["avg_time"].append(d["time_spent"])

    result = {}
    for lid, data in levels.items():
        result[lid] = {
            "unique_students": len(data["students"]),
            "attempts": data["attempts"],
            "completions": data["completions"],
            "failures": data["failures"],
            "pass_rate": round(data["completions"] / max(data["completions"] + data["failures"], 1), 3),
            "avg_score": round(sum(data["avg_score"]) / max(len(data["avg_score"]), 1), 2) if data["avg_score"] else None,
            "avg_time_sec": round(sum(data["avg_time"]) / max(len(data["avg_time"]), 1), 1) if data["avg_time"] else None,
        }

    return {"scenario_analysis": result}


@router.get("/export/report")
async def export_report(format: str = "json"):
    """导出完整教学报告"""
    students = _load_all_students()
    events = _load_events(days=90)

    report = {
        "generated_at": datetime.now().isoformat(),
        "total_students": len(students),
        "total_events_90d": len(events),
        "students": [],
    }

    for s in students:
        completions = sum(1 for p in s.get("progress", {}).values() if p.get("status") == "completed")
        s_events = [e for e in events if e.get("student_id") == s["id"]]
        report["students"].append({
            "id": s["id"],
            "name": s["name"],
            "level": s.get("level", 1),
            "exp": s.get("exp", 0),
            "completed_levels": completions,
            "achievements": len(s.get("achievements", [])),
            "events_90d": len(s_events),
            "last_login": s.get("last_login"),
        })

    if format == "json":
        return report
    elif format == "csv":
        output = io.StringIO()
        fields = ["id", "name", "level", "exp", "completed_levels", "achievements", "events_90d", "last_login"]
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for s in report["students"]:
            writer.writerow(s)

        from fastapi.responses import PlainTextResponse
        return PlainTextResponse(
            output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=report_{datetime.now().strftime('%Y%m%d')}.csv"},
        )

    raise HTTPException(400, "不支持的格式")


@router.get("/knowledge/heatmap")
async def knowledge_heatmap():
    """全班知识掌握热力图数据"""
    students = _load_all_students()
    heatmap = []

    for s in students:
        mastery_path = os.path.join(MASTERY_DIR, f"{s['id']}.json")
        mastery = {}
        if os.path.exists(mastery_path):
            with open(mastery_path, "r", encoding="utf-8") as f:
                mastery = json.load(f)

        heatmap.append({
            "student_id": s["id"],
            "name": s["name"],
            "mastery": {k: round(v.get("mastery", 0), 2) for k, v in mastery.items()},
        })

    return {"heatmap": heatmap}

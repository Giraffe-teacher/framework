"""
DragonLearn Framework - Student Service Router
学生服务：登录、进度保存、成就管理、实验数据提交
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
import json, os, uuid
from datetime import datetime

router = APIRouter(prefix="/api/student", tags=["student"])

# ---------- 路径配置（由 create_app 注入） ----------
DATA_DIR = "./data"
STUDENTS_DIR = "./data/students"

def init_dirs(data_dir: str):
    global DATA_DIR, STUDENTS_DIR
    DATA_DIR = data_dir
    STUDENTS_DIR = os.path.join(data_dir, "students")
    os.makedirs(STUDENTS_DIR, exist_ok=True)


# ========== Models ==========

class LoginRequest(BaseModel):
    student_id: str
    name: str
    class_name: Optional[str] = ""

class LoginResponse(BaseModel):
    success: bool
    student_id: str
    name: str
    progress: dict

class ProgressUpdate(BaseModel):
    student_id: str
    level_id: str
    status: str  # "completed" | "attempted" | "failed"
    score: Optional[float] = None
    time_spent: Optional[int] = None
    code: Optional[str] = None
    ai_interactions: Optional[int] = 0

class AchievementUnlock(BaseModel):
    student_id: str
    achievement_id: str

class ExperimentSubmit(BaseModel):
    student_id: str
    experiment_id: str
    group: str  # "control" | "experimental"
    responses: dict


# ========== Helpers ==========

def _student_path(student_id: str) -> str:
    return os.path.join(STUDENTS_DIR, f"{student_id}.json")

def _load_student(student_id: str) -> dict:
    path = _student_path(student_id)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return None

def _save_student(student_id: str, data: dict):
    path = _student_path(student_id)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ========== Routes ==========

@router.post("/login", response_model=LoginResponse)
async def login(req: LoginRequest):
    """学生登录：首次登录自动注册，返回已有进度"""
    student = _load_student(req.student_id)
    if student is None:
        student = {
            "id": req.student_id,
            "name": req.name,
            "class_name": req.class_name,
            "created_at": datetime.now().isoformat(),
            "last_login": datetime.now().isoformat(),
            "level": 1,
            "exp": 0,
            "progress": {},       # {level_id: {status, score, attempts, best_score, first_completed, last_attempt}}
            "achievements": [],   # [achievement_id, ...]
            "total_time": 0,
            "total_code_runs": 0,
            "total_ai_chats": 0,
            "knowledge_mastery": {},  # {concept_id: mastery_score}
        }
    else:
        student["name"] = req.name
        student["class_name"] = req.class_name
        student["last_login"] = datetime.now().isoformat()

    _save_student(req.student_id, student)
    return LoginResponse(
        success=True,
        student_id=student["id"],
        name=student["name"],
        progress=student["progress"],
    )


@router.post("/progress")
async def update_progress(req: ProgressUpdate):
    """更新关卡进度"""
    student = _load_student(req.student_id)
    if not student:
        raise HTTPException(404, "学生不存在，请先登录")

    level_id = req.level_id
    current = student["progress"].get(level_id, {})

    # 更新关卡进度
    entry = {
        "status": req.status,
        "attempts": current.get("attempts", 0) + 1,
        "best_score": max(current.get("best_score", 0), req.score or 0),
        "last_attempt": datetime.now().isoformat(),
        "time_spent": (current.get("time_spent", 0) or 0) + (req.time_spent or 0),
    }

    if req.status == "completed" and "first_completed" not in current:
        entry["first_completed"] = datetime.now().isoformat()

    if req.code:
        entry["last_code"] = req.code

    student["progress"][level_id] = entry

    # 累计统计
    student["total_code_runs"] += 1
    if req.ai_interactions:
        student["total_ai_chats"] += req.ai_interactions

    _save_student(req.student_id, student)
    return {"success": True, "progress": student["progress"][level_id]}


@router.get("/{student_id}/progress")
async def get_progress(student_id: str):
    """获取学生全部进度"""
    student = _load_student(student_id)
    if not student:
        raise HTTPException(404, "学生不存在")
    return {
        "student_id": student["id"],
        "name": student["name"],
        "level": student["level"],
        "exp": student["exp"],
        "progress": student["progress"],
        "achievements": student["achievements"],
        "knowledge_mastery": student.get("knowledge_mastery", {}),
    }


@router.post("/achievement")
async def unlock_achievement(req: AchievementUnlock):
    """解锁成就"""
    student = _load_student(req.student_id)
    if not student:
        raise HTTPException(404, "学生不存在")

    if req.achievement_id not in student["achievements"]:
        student["achievements"].append(req.achievement_id)
        _save_student(req.student_id, student)

    return {"success": True, "achievements": student["achievements"]}


@router.get("/{student_id}/achievements")
async def get_achievements(student_id: str):
    student = _load_student(student_id)
    if not student:
        raise HTTPException(404, "学生不存在")
    return {"achievements": student["achievements"]}


@router.post("/experiment")
async def submit_experiment(req: ExperimentSubmit):
    """提交教学实验数据"""
    exp_dir = os.path.join(DATA_DIR, "experiments")
    os.makedirs(exp_dir, exist_ok=True)

    record = {
        "student_id": req.student_id,
        "experiment_id": req.experiment_id,
        "group": req.group,
        "responses": req.responses,
        "submitted_at": datetime.now().isoformat(),
    }

    record_path = os.path.join(exp_dir, f"{req.student_id}_{req.experiment_id}.json")
    with open(record_path, "w", encoding="utf-8") as f:
        json.dump(record, f, ensure_ascii=False, indent=2)

    return {"success": True, "record_id": f"{req.student_id}_{req.experiment_id}"}


@router.get("/ranking")
async def get_ranking(limit: int = 20):
    """学生排行榜"""
    rankings = []
    if not os.path.exists(STUDENTS_DIR):
        return {"rankings": []}

    for fname in os.listdir(STUDENTS_DIR):
        if not fname.endswith(".json"):
            continue
        with open(os.path.join(STUDENTS_DIR, fname), "r", encoding="utf-8") as f:
            s = json.load(f)
        rankings.append({
            "student_id": s["id"],
            "name": s["name"],
            "level": s["level"],
            "exp": s["exp"],
            "completed_levels": sum(1 for p in s["progress"].values() if p.get("status") == "completed"),
        })

    rankings.sort(key=lambda x: x["exp"], reverse=True)
    return {"rankings": rankings[:limit]}

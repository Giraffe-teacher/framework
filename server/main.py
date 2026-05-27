"""
龙城智能教学平台 · 统一后端服务
Unified Teaching Framework Backend

合并 Python数据站 + 嵌入式实验室 的后端功能
支持多科目、AI对话/评分/出题、学习分析、知识图谱
"""
import json, os, csv, io, datetime
from pathlib import Path
from typing import Optional, List

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

# ===== 应用初始化 =====
app = FastAPI(title="龙城智能教学平台", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

# ===== 配置 =====
DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY", "")
DEEPSEEK_MODEL = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")
OLLAMA_BASE = os.getenv("OLLAMA_BASE", "http://localhost:11434")
LOCAL_MODEL = os.getenv("LOCAL_MODEL", "qwen3.5:9b")
USE_LOCAL = os.getenv("USE_LOCAL_MODEL", "0") == "1"

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)

# ===== 工具函数 =====
def load_json(fname):
    path = DATA_DIR / fname
    if path.exists():
        try:
            return json.loads(path.read_text("utf-8"))
        except: pass
    return [] if not fname.endswith(".json") or "[" in (DATA_DIR / fname).read_text("utf-8")[:1] else {}

def save_json(fname, data):
    (DATA_DIR / fname).write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")

def ensure_data_files():
    for f in ["students.json", "results.json", "events.json",
              "progress.json", "mission_attempts.json", "ai_interactions.json",
              "knowledge_states.json", "experiment_groups.json"]:
        p = DATA_DIR / f
        if not p.exists():
            p.write_text("[]", "utf-8")

ensure_data_files()

# ===== 数据模型 =====
class ChatRequest(BaseModel):
    message: str
    subject_id: Optional[str] = None
    player_level: int = 1
    player_rank: str = "见习工程师"
    current_mission: Optional[dict] = None
    current_code: str = ""
    chat_history: list = []
    system_prompt: Optional[str] = None

class EvaluateRequest(BaseModel):
    code: str
    mission: Optional[dict] = None
    execution_result: Optional[dict] = None
    scoring_dimensions: list = []
    system_prompt: Optional[str] = None
    player_level: int = 1

class AnalyzeCodeRequest(BaseModel):
    code: str
    mission: Optional[dict] = None
    system_prompt: Optional[str] = None
    player_level: int = 1
    error_history: list = []

class GenerateRequest(BaseModel):
    type: str = "mission"
    subject_id: Optional[str] = None
    knowledge_point: str = ""
    scene: str = ""
    difficulty: int = 1
    system_prompt: Optional[str] = None
    player_profile: Optional[dict] = None

class StudentLoginRequest(BaseModel):
    student_id: str
    name: str
    subject_id: Optional[str] = None

class SubmitResultRequest(BaseModel):
    student_id: str
    mission_id: str
    code: str
    score: int = 0
    result: dict = {}

class EventBatchRequest(BaseModel):
    events: list = []

class MasteryUpdateRequest(BaseModel):
    kp_id: str
    mastery: float
    student_id: Optional[str] = None

# ===== AI 推理层 =====
async def call_ollama(messages, temperature=0.7, max_tokens=2048):
    async with httpx.AsyncClient(timeout=120.0) as client:
        resp = await client.post(f"{OLLAMA_BASE}/api/chat", json={
            "model": LOCAL_MODEL, "messages": messages, "stream": False,
            "options": {"temperature": temperature, "num_predict": max_tokens},
        })
        resp.raise_for_status()
        return resp.json()["message"]["content"]

async def call_deepseek(messages, temperature=0.7, max_tokens=2048):
    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post("https://api.deepseek.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {DEEPSEEK_API_KEY}", "Content-Type": "application/json"},
            json={"model": DEEPSEEK_MODEL, "messages": messages, "temperature": temperature, "max_tokens": max_tokens},
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]

async def call_ai(messages, temperature=0.7, max_tokens=2048):
    """统一AI调用：本地优先 → DeepSeek回退"""
    if USE_LOCAL:
        try: return await call_ollama(messages, temperature, max_tokens)
        except: pass
    if DEEPSEEK_API_KEY:
        try: return await call_deepseek(messages, temperature, max_tokens)
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"AI调用失败: {e}")
    raise HTTPException(status_code=503, detail="无可用的AI后端，请配置DEEPSEEK_API_KEY或启动Ollama")

def parse_json_response(text):
    """从AI回复中提取JSON"""
    if "```json" in text:
        text = text.split("```json")[1].split("```")[0].strip()
    try: return json.loads(text)
    except: return None

# ===== 健康检查 =====
@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "version": "2.0.0",
        "model": LOCAL_MODEL if USE_LOCAL else DEEPSEEK_MODEL,
        "local": USE_LOCAL,
        "deepseek_configured": bool(DEEPSEEK_API_KEY),
    }

# ===== AI 导师对话 =====
@app.post("/api/chat")
async def ai_chat(req: ChatRequest):
    mission_info = ""
    if req.current_mission:
        m = req.current_mission
        mission_info = f"\n当前任务：{m.get('title','')}\n场景：{m.get('scene','')}\n知识点：{m.get('knowledge_point','')}"

    code_info = f"\n学生当前代码：\n```\n{req.current_code[:2000]}\n```" if req.current_code else ""

    system = req.system_prompt or "你是龙城智能教学平台的AI导师。使用苏格拉底式提问引导学生，不要直接给完整答案。"

    messages = [{"role": "system", "content": system + mission_info}]
    for h in req.chat_history[-8:]:
        messages.append({"role": h.get("role", "user"), "content": h.get("content", "")})
    messages.append({"role": "user", "content": req.message + code_info})

    reply = await call_ai(messages, temperature=0.8)
    model_name = LOCAL_MODEL if USE_LOCAL else DEEPSEEK_MODEL
    return {"reply": reply, "model": model_name}

# ===== 代码评分 =====
@app.post("/api/evaluate")
async def evaluate_code(req: EvaluateRequest):
    dims_desc = ""
    if req.scoring_dimensions:
        dims_desc = "\n评分维度：" + "、".join(
            f"{d.get('name',d.get('id',''))}({int(d.get('weight',0)*100)}%)"
            for d in req.scoring_dimensions
        )

    system = req.system_prompt or f"""你是代码评审专家。从以下维度评价学生代码：{dims_desc}
输出JSON格式：{{"total_score":85,"dimensions":{{"维度名":{{"score":90,"comment":"评价"}}}},"feedback":"总体评语","weak_points":["薄弱点"]}}"""

    code_block = f"```\n{req.code}\n```"
    context = ""
    if req.execution_result:
        out = req.execution_result.get("output", "")[:500]
        err = req.execution_result.get("error", "")
        context = f"\n运行结果：{out}" + (f"\n错误：{err}" if err else "")

    messages = [{"role": "system", "content": system}, {"role": "user", "content": code_block + context}]
    reply = await call_ai(messages, temperature=0.4, max_tokens=1024)

    result = parse_json_response(reply)
    if result and "total_score" in result:
        return result
    return {"total_score": 75, "dimensions": {}, "feedback": reply[:500], "weak_points": [], "model": "ai"}

# ===== 代码分析 =====
@app.post("/api/analyze-code")
async def analyze_code(req: AnalyzeCodeRequest):
    system = req.system_prompt or "你是代码分析专家。分析代码中的错误，给出行号和修复建议。输出JSON：{errors:[], suggestions:[]}"

    messages = [{"role": "system", "content": system}, {"role": "user", "content": f"```\n{req.code}\n```"}]
    reply = await call_ai(messages, temperature=0.3, max_tokens=1024)

    result = parse_json_response(reply)
    if result:
        return result
    return {"errors": [], "suggestions": [{"type": "info", "message": reply[:300]}], "modified_code": None}

# ===== AI出题 =====
@app.post("/api/generate-level")
async def generate_level(req: GenerateRequest):
    system = req.system_prompt or f"""你是教学关卡设计专家。设计一个{req.subject_id or '通用'}科目的教学关卡。
知识点：{req.knowledge_point}，难度：{req.difficulty}/5。
输出JSON格式的关卡数据。"""

    messages = [{"role": "system", "content": system}, {"role": "user", "content": f"设计一个关卡，知识点：{req.knowledge_point}，难度：{req.difficulty}"}]
    reply = await call_ai(messages, temperature=0.8, max_tokens=2048)

    result = parse_json_response(reply)
    if result:
        return result
    return {"mission_title": f"{req.knowledge_point}练习", "story_background": reply[:300], "model": "ai"}

# ===== 学生管理 =====
@app.post("/api/student/login")
async def student_login(req: StudentLoginRequest):
    students = load_json("students.json")
    existing = next((s for s in students if s.get("student_id") == req.student_id), None)
    if existing:
        existing["name"] = req.name
        existing["last_login"] = datetime.datetime.now().isoformat()
    else:
        students.append({
            "student_id": req.student_id, "name": req.name,
            "subject_id": req.subject_id,
            "created_at": datetime.datetime.now().isoformat(),
            "last_login": datetime.datetime.now().isoformat(),
        })
    save_json("students.json", students)
    return {"success": True, "student_id": req.student_id}

@app.post("/api/student/submit")
async def student_submit(req: SubmitResultRequest):
    results = load_json("results.json")
    results.append({
        "student_id": req.student_id, "mission_id": req.mission_id,
        "score": req.score, "code": req.code[:1000],
        "result": req.result,
        "timestamp": datetime.datetime.now().isoformat(),
    })
    save_json("results.json", results)
    return {"success": True}

# ===== 教师看板 =====
@app.get("/api/teacher/dashboard")
async def teacher_dashboard():
    students = load_json("students.json")
    results = load_json("results.json")
    return {
        "total_students": len(students),
        "total_submissions": len(results),
        "avg_score": round(sum(r.get("score", 0) for r in results) / max(len(results), 1), 1),
        "recent": results[-20:],
        "students": students,
    }

@app.get("/api/teacher/students")
async def list_students():
    return load_json("students.json")

# ===== 学习分析 =====
@app.post("/api/analytics/events")
async def ingest_events(req: EventBatchRequest):
    events = req.events
    if not events:
        return {"success": False}
    existing = load_json("events.json")
    existing.extend(events)
    if len(existing) > 50000:
        existing = existing[-50000:]
    save_json("events.json", existing)
    return {"success": True, "count": len(events)}

@app.post("/api/analytics/attempt")
async def record_attempt(data: dict):
    attempts = load_json("mission_attempts.json")
    attempts.append(data)
    save_json("mission_attempts.json", attempts)
    return {"success": True}

@app.post("/api/analytics/ai-interaction")
async def record_ai_interaction(data: dict):
    interactions = load_json("ai_interactions.json")
    interactions.append(data)
    save_json("ai_interactions.json", interactions)
    return {"success": True}

@app.post("/api/analytics/knowledge-snapshot")
async def record_knowledge_snapshot(data: dict):
    states = load_json("knowledge_states.json")
    idx = next((i for i, s in enumerate(states)
                if s.get("student_id") == data.get("student_id")
                and s.get("kp_id") == data.get("kp_id")), None)
    if idx is not None:
        states[idx] = data
    else:
        states.append(data)
    save_json("knowledge_states.json", states)
    return {"success": True}

@app.get("/api/analytics/dashboard")
async def analytics_dashboard():
    events = load_json("events.json")
    results = load_json("results.json")
    students = load_json("students.json")

    event_types = {}
    for e in events[-2000:]:
        t = e.get("event_type", "UNKNOWN")
        event_types[t] = event_types.get(t, 0) + 1

    return {
        "total_students": len(students),
        "total_submissions": len(results),
        "avg_score": round(sum(r.get("score", 0) for r in results) / max(len(results), 1), 1),
        "event_count": len(events),
        "event_types": event_types,
        "recent": results[-20:],
    }

@app.get("/api/analytics/report/{student_id}")
async def student_report(student_id: str):
    events = [e for e in load_json("events.json") if e.get("student_id") == student_id]
    attempts = [a for a in load_json("mission_attempts.json") if a.get("student_id") == student_id]
    results = [r for r in load_json("results.json") if r.get("student_id") == student_id]

    return {
        "student_id": student_id,
        "total_events": len(events),
        "total_attempts": len(attempts),
        "avg_score": round(sum(r.get("score", 0) for r in results) / max(len(results), 1), 1),
        "pass_rate": round(sum(1 for r in results if r.get("score", 0) >= 60) / max(len(results), 1) * 100, 1),
        "recent_results": results[-10:],
    }

@app.get("/api/analytics/export")
async def export_analytics(format: str = "csv"):
    results = load_json("results.json")
    if format == "csv":
        output = io.StringIO()
        if results:
            writer = csv.DictWriter(output, fieldnames=results[0].keys())
            writer.writeheader()
            writer.writerows(results)
        return Response(content=output.getvalue(), media_type="text/csv",
                       headers={"Content-Disposition": "attachment;filename=analytics.csv"})
    return results

# ===== 知识图谱 =====
@app.get("/api/knowledge-graph")
async def get_knowledge_graph(subject_id: Optional[str] = None):
    # 返回通用的知识图谱结构
    return {"knowledge_points": [], "edges": [], "subject_id": subject_id}

@app.get("/api/knowledge-graph/mastery")
async def get_mastery(student_id: Optional[str] = None):
    states = load_json("knowledge_states.json")
    mastery = {}
    for s in states:
        if student_id and s.get("student_id") != student_id:
            continue
        mastery[s.get("kp_id", "")] = s.get("mastery", 0.3)
    return {"masteries": mastery}

@app.post("/api/knowledge-graph/update-mastery")
async def update_mastery(req: MasteryUpdateRequest):
    states = load_json("knowledge_states.json")
    idx = next((i for i, s in enumerate(states) if s.get("kp_id") == req.kp_id), None)
    entry = {"kp_id": req.kp_id, "mastery": req.mastery, "updated_at": datetime.datetime.now().isoformat()}
    if idx is not None:
        states[idx] = entry
    else:
        states.append(entry)
    save_json("knowledge_states.json", states)
    return {"success": True, "kp_id": req.kp_id, "mastery": req.mastery}

# ===== 实验分组 =====
@app.post("/api/experiment/assign")
async def assign_group(data: dict):
    groups = load_json("experiment_groups.json")
    student_id = data.get("student_id")
    existing = next((g for g in groups if g.get("student_id") == student_id), None)
    if existing:
        return existing
    import random
    assignment = {
        "student_id": student_id,
        "group": random.choice(["A", "B", "C", "D"]),
        "assigned_at": datetime.datetime.now().isoformat(),
    }
    groups.append(assignment)
    save_json("experiment_groups.json", groups)
    return assignment

@app.get("/api/experiment/results")
async def experiment_results():
    groups = load_json("experiment_groups.json")
    results = load_json("results.json")
    grouped = {}
    for g in groups:
        gid = g.get("group", "unknown")
        if gid not in grouped:
            grouped[gid] = {"count": 0, "scores": []}
        grouped[gid]["count"] += 1
        student_results = [r for r in results if r.get("student_id") == g.get("student_id")]
        grouped[gid]["scores"].extend(r.get("score", 0) for r in student_results)
    for gid in grouped:
        scores = grouped[gid]["scores"]
        grouped[gid]["avg_score"] = round(sum(scores) / max(len(scores), 1), 1) if scores else 0
    return grouped

# ===== 启动 =====
if __name__ == "__main__":
    import uvicorn
    print(f"  龙城智能教学平台后端 v2.0")
    print(f"  模型: {LOCAL_MODEL if USE_LOCAL else DEEPSEEK_MODEL}")
    print(f"  本地模型: {'启用' if USE_LOCAL else '禁用'}")
    print(f"  DeepSeek: {'已配置' if DEEPSEEK_API_KEY else '未配置'}")
    uvicorn.run(app, host="0.0.0.0", port=8765)

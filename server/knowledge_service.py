"""
DragonLearn Framework - Knowledge Service Router
知识图谱服务：概念推荐、掌握度更新、学习路径规划、BKT追踪
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List, Dict
import json, os
from datetime import datetime

router = APIRouter(prefix="/api/knowledge", tags=["knowledge"])

DATA_DIR = "./data"
KNOWLEDGE_GRAPH_FILE = "./data/knowledge-graph.json"
MASTERY_DIR = "./data/mastery"

def init_dirs(data_dir: str):
    global DATA_DIR, KNOWLEDGE_GRAPH_FILE, MASTERY_DIR
    DATA_DIR = data_dir
    KNOWLEDGE_GRAPH_FILE = os.path.join(data_dir, "knowledge-graph.json")
    MASTERY_DIR = os.path.join(data_dir, "mastery")
    os.makedirs(MASTERY_DIR, exist_ok=True)


# ========== Models ==========

class MasteryUpdate(BaseModel):
    student_id: str
    concept_id: str
    score: float       # 0.0 ~ 1.0
    source: str = "manual"  # "manual" | "code_eval" | "quiz" | "bkt"

class BKTObservation(BaseModel):
    """BKT 贝叶斯知识追踪观察输入"""
    student_id: str
    concept_id: str
    is_correct: bool   # 本次答题/提交是否正确

class RecommendRequest(BaseModel):
    student_id: str
    current_level: Optional[str] = None
    top_n: int = 3


# ========== BKT Engine ==========

class BKTEngine:
    """贝叶斯知识追踪：根据答题序列更新概念掌握概率"""

    # 默认BKT参数（可按概念配置）
    DEFAULT_PARAMS = {
        "p_init": 0.3,      # 初始掌握概率
        "p_learn": 0.1,      # 学习概率（每次正确答对后的增量）
        "p_guess": 0.25,    # 猜对概率
        "p_slip": 0.1,      # 失误概率（已掌握但答错）
    }

    @classmethod
    def update(cls, p_prior: float, is_correct: bool, params: dict = None) -> float:
        """单步BKT更新，返回后验概率"""
        if params is None:
            params = cls.DEFAULT_PARAMS

        p_init = p_prior
        p_learn = params.get("p_learn", 0.1)
        p_guess = params.get("p_guess", 0.25)
        p_slip = params.get("p_slip", 0.1)

        if is_correct:
            p_correct_given_learned = 1 - p_slip
            p_correct_given_not = p_guess
        else:
            p_correct_given_learned = p_slip
            p_correct_given_not = 1 - p_guess

        # 贝叶斯更新
        p_posterior_nolearn = (p_correct_given_not * (1 - p_init)) / \
            (p_correct_given_learned * p_init + p_correct_given_not * (1 - p_init))

        # 考虑学习转移
        p_posterior = p_posterior_nolearn + (1 - p_posterior_nolearn) * p_learn

        return max(0.0, min(1.0, p_posterior))


# ========== Helpers ==========

def _load_graph() -> dict:
    if os.path.exists(KNOWLEDGE_GRAPH_FILE):
        with open(KNOWLEDGE_GRAPH_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"concepts": [], "edges": []}

def _mastery_path(student_id: str) -> str:
    return os.path.join(MASTERY_DIR, f"{student_id}.json")

def _load_mastery(student_id: str) -> dict:
    path = _mastery_path(student_id)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}

def _save_mastery(student_id: str, data: dict):
    path = _mastery_path(student_id)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def _topological_sort(concepts: list, edges: list) -> list:
    """拓扑排序：返回学习路径顺序"""
    concept_map = {c["id"]: c for c in concepts}
    in_degree = {c["id"]: 0 for c in concepts}
    adjacency = {c["id"]: [] for c in concepts}

    for e in edges:
        src, dst = e.get("from"), e.get("to")
        if src in in_degree and dst in in_degree:
            adjacency[src].append(dst)
            in_degree[dst] += 1

    queue = [cid for cid, deg in in_degree.items() if deg == 0]
    result = []

    while queue:
        # 按难度排序选择下一个
        queue.sort(key=lambda cid: concept_map[cid].get("difficulty", 0))
        node = queue.pop(0)
        result.append(node)
        for neighbor in adjacency[node]:
            in_degree[neighbor] -= 1
            if in_degree[neighbor] == 0:
                queue.append(neighbor)

    return result


# ========== Routes ==========

@router.get("/graph")
async def get_knowledge_graph():
    """获取完整知识图谱"""
    graph = _load_graph()
    return graph


@router.post("/recommend")
async def get_recommendations(req: RecommendRequest):
    """基于掌握度的自适应推荐"""
    graph = _load_graph()
    mastery = _load_mastery(req.student_id)

    # 按拓扑排序获取学习路径
    path = _topological_sort(graph.get("concepts", []), graph.get("edges", []))

    # 找到最需要学习的概念：已开始但掌握度低，或前置已掌握可以开始的新概念
    recommendations = []
    for concept_id in path:
        m = mastery.get(concept_id, {}).get("mastery", 0.0)
        concept_info = next((c for c in graph["concepts"] if c["id"] == concept_id), {})

        # 推荐策略：掌握度 < 0.7 的概念优先
        if m < 0.7:
            recommendations.append({
                "concept_id": concept_id,
                "name": concept_info.get("name", concept_id),
                "mastery": round(m, 3),
                "difficulty": concept_info.get("difficulty", 0),
                "reason": "掌握度不足" if m > 0 else "尚未开始学习",
                "related_levels": concept_info.get("levels", []),
            })
            if len(recommendations) >= req.top_n:
                break

    # 如果全部掌握度 >= 0.7，推荐复习最低的
    if not recommendations:
        for concept_id in path:
            m = mastery.get(concept_id, {}).get("mastery", 0.0)
            concept_info = next((c for c in graph["concepts"] if c["id"] == concept_id), {})
            recommendations.append({
                "concept_id": concept_id,
                "name": concept_info.get("name", concept_id),
                "mastery": round(m, 3),
                "difficulty": concept_info.get("difficulty", 0),
                "reason": "建议巩固复习",
                "related_levels": concept_info.get("levels", []),
            })
            if len(recommendations) >= req.top_n:
                break

    return {"recommendations": recommendations}


@router.post("/update-mastery")
async def update_mastery(req: MasteryUpdate):
    """直接更新概念掌握度"""
    mastery = _load_mastery(req.student_id)

    now = datetime.now().isoformat()
    concept_data = mastery.get(req.concept_id, {
        "mastery": 0.0,
        "history": [],
    })

    # 滑动平均更新（防止单次极端值）
    alpha = 0.3
    new_mastery = concept_data["mastery"] * (1 - alpha) + req.score * alpha

    concept_data["mastery"] = round(new_mastery, 4)
    concept_data["history"].append({
        "score": req.score,
        "source": req.source,
        "timestamp": now,
    })

    # 只保留最近50条历史
    concept_data["history"] = concept_data["history"][-50:]
    concept_data["last_updated"] = now

    mastery[req.concept_id] = concept_data
    _save_mastery(req.student_id, mastery)

    return {
        "success": True,
        "concept_id": req.concept_id,
        "mastery": concept_data["mastery"],
    }


@router.post("/bkt-observe")
async def bkt_observe(req: BKTObservation):
    """BKT贝叶斯知识追踪：根据一次答题结果更新掌握概率"""
    mastery = _load_mastery(req.student_id)

    concept_data = mastery.get(req.concept_id, {
        "mastery": BKTEngine.DEFAULT_PARAMS["p_init"],
        "history": [],
    })

    new_mastery = BKTEngine.update(concept_data["mastery"], req.is_correct)

    now = datetime.now().isoformat()
    concept_data["mastery"] = round(new_mastery, 4)
    concept_data["history"].append({
        "correct": req.is_correct,
        "source": "bkt",
        "timestamp": now,
        "posterior": round(new_mastery, 4),
    })
    concept_data["history"] = concept_data["history"][-50:]
    concept_data["last_updated"] = now

    mastery[req.concept_id] = concept_data
    _save_mastery(req.student_id, mastery)

    return {
        "success": True,
        "concept_id": req.concept_id,
        "prior": mastery.get(req.concept_id, {}).get("history", [])[-2]["posterior"] if len(concept_data["history"]) >= 2 else BKTEngine.DEFAULT_PARAMS["p_init"],
        "posterior": new_mastery,
        "delta": round(new_mastery - (mastery.get(req.concept_id, {}).get("history", [])[-2]["posterior"] if len(concept_data["history"]) >= 2 else BKTEngine.DEFAULT_PARAMS["p_init"]), 4),
    }


@router.get("/mastery/{student_id}")
async def get_mastery(student_id: str):
    """获取学生所有概念的掌握度"""
    mastery = _load_mastery(student_id)
    graph = _load_graph()

    result = {}
    for concept in graph.get("concepts", []):
        cid = concept["id"]
        if cid in mastery:
            result[cid] = {
                "name": concept.get("name", cid),
                "mastery": mastery[cid]["mastery"],
                "history_count": len(mastery[cid].get("history", [])),
                "last_updated": mastery[cid].get("last_updated"),
            }
        else:
            result[cid] = {
                "name": concept.get("name", cid),
                "mastery": 0.0,
                "history_count": 0,
                "last_updated": None,
            }

    return {"student_id": student_id, "mastery": result}


@router.get("/learning-path/{student_id}")
async def get_learning_path(student_id: str):
    """获取个性化学习路径"""
    graph = _load_graph()
    mastery = _load_mastery(student_id)
    path = _topological_sort(graph.get("concepts", []), graph.get("edges", []))

    concept_map = {c["id"]: c for c in graph["concepts"]}
    result = []
    for cid in path:
        m = mastery.get(cid, {}).get("mastery", 0.0)
        info = concept_map.get(cid, {})
        result.append({
            "concept_id": cid,
            "name": info.get("name", cid),
            "difficulty": info.get("difficulty", 0),
            "mastery": round(m, 3),
            "status": "mastered" if m >= 0.8 else "learning" if m > 0 else "locked",
        })

    return {"student_id": student_id, "learning_path": result}

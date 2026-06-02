"""
DragonLearn Framework · Cross-Subject Router
跨学科迁移引擎的 FastAPI 路由层
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
from .cross_subject_service import CrossSubjectEngine

# 全局引擎实例（由 create_app 初始化）
_engine: Optional[CrossSubjectEngine] = None


def get_engine() -> CrossSubjectEngine:
    if _engine is None:
        raise HTTPException(500, "CrossSubjectEngine 未初始化")
    return _engine


def create_cross_subject_router(data_dir: str, mapping_file: str = None) -> APIRouter:
    """创建跨学科服务路由"""
    global _engine
    _engine = CrossSubjectEngine(data_dir, mapping_file)

    router = APIRouter(prefix="/api/cross-subject", tags=["跨学科"])

    class TransferQuery(BaseModel):
        student_id: str
        target_subject: str
        target_concept: Optional[str] = None

    class DifficultyQuery(BaseModel):
        student_id: str
        subject_id: str
        base_difficulty: float = 1.0

    # ========== 路由 ==========

    @router.get("/profile/{student_id}")
    async def get_cross_profile(student_id: str):
        """获取学生跨学科统一画像"""
        profile = _engine.get_student_cross_profile(student_id)
        if "error" in profile:
            raise HTTPException(404, profile["error"])
        return profile

    @router.post("/transfer-bonus")
    async def compute_transfer(req: TransferQuery):
        """计算 BKT 跨学科先验加成"""
        if req.target_concept:
            return _engine.compute_transfer_bonus(
                req.student_id, req.target_subject, req.target_concept
            )
        else:
            return _engine.get_all_transfer_adjustments(
                req.student_id, req.target_subject
            )

    @router.post("/adaptive-difficulty")
    async def compute_difficulty(req: DifficultyQuery):
        """计算自适应难度系数"""
        return _engine.compute_adaptive_difficulty(
            req.student_id, req.subject_id, req.base_difficulty
        )

    @router.get("/learning-path/{student_id}")
    async def cross_subject_path(student_id: str):
        """推荐跨学科学习路径"""
        path = _engine.recommend_cross_subject_path(student_id)
        if "error" in path:
            raise HTTPException(404, path["error"])
        return path

    @router.post("/ai-context/{student_id}")
    async def build_ai_context(student_id: str, target_subject: str = "embedded-stm32"):
        """构建 AI 教学所需的跨学科上下文（供 AI 提示词注入使用）"""
        profile = _engine.get_student_cross_profile(student_id)
        if "error" in profile:
            raise HTTPException(404, profile["error"])

        strategy = profile.get("recommended_strategy", {})
        transfer = _engine.get_all_transfer_adjustments(student_id, target_subject)

        related_concepts = []
        for concept_id, adj in transfer.get("concept_adjustments", {}).items():
            for src in adj.get("transfer_sources", []):
                related_concepts.append({
                    "target_concept": concept_id,
                    "source_concept": src["source_concept"],
                    "source_subject": src["source_subject"],
                    "source_mastery": src["source_mastery"],
                    "transfer_strength": src["transfer_bonus"],
                })

        return {
            "student_id": student_id,
            "target_subject": target_subject,
            "strategy": strategy,
            "cross_metrics": profile.get("cross_subject_metrics", {}),
            "learning_style": profile.get("learning_profile", {}).get("style_tags", []),
            "related_concepts": related_concepts,
            "difficulty_adjustment": _engine.compute_adaptive_difficulty(
                student_id, target_subject
            ),
        }

    return router

"""
DragonLearn Framework · Adaptive AI Router
自适应 AI 教学的 FastAPI 路由层
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, Dict, List
from .adaptive_ai_service import AdaptiveAIService
from .cross_subject_service import CrossSubjectEngine


_adaptive_service: Optional[AdaptiveAIService] = None


def create_adaptive_ai_router(cross_engine: CrossSubjectEngine) -> APIRouter:
    """创建自适应 AI 路由"""
    global _adaptive_service
    _adaptive_service = AdaptiveAIService(cross_engine)

    router = APIRouter(prefix="/api/adaptive-ai", tags=["自适应AI"])

    class PromptRequest(BaseModel):
        student_id: str
        target_subject: str
        base_prompt: Optional[str] = ""
        current_level: Optional[dict] = None

    class QuestionRequest(BaseModel):
        student_id: str
        target_subject: str
        concept_id: str
        question_type: str = "practice"

    class InteractionAnalysis(BaseModel):
        student_id: str
        target_subject: str
        concept_id: str
        interaction_type: str  # "chat", "question", "hint", "evaluation"
        student_response_correct: Optional[bool] = None

    @router.post("/build-prompt")
    async def build_prompt(req: PromptRequest):
        """构建自适应 System Prompt"""
        prompt = _adaptive_service.build_adaptive_system_prompt(
            student_id=req.student_id,
            base_prompt=req.base_prompt,
            target_subject=req.target_subject,
            current_level=req.current_level,
        )
        return {"system_prompt": prompt}

    @router.post("/question-context")
    async def question_context(req: QuestionRequest):
        """获取自适应出题上下文"""
        ctx = _adaptive_service.build_adaptive_question_context(
            student_id=req.student_id,
            target_subject=req.target_subject,
            concept_id=req.concept_id,
            question_type=req.question_type,
        )
        return ctx

    @router.post("/analyze-interaction")
    async def analyze_interaction(req: InteractionAnalysis):
        """分析 AI 交互效果"""
        result = _adaptive_service.analyze_ai_interaction(
            student_id=req.student_id,
            target_subject=req.target_subject,
            concept_id=req.concept_id,
            interaction_type=req.interaction_type,
            student_response_correct=req.student_response_correct,
        )
        return result

    @router.get("/strategy/{student_id}")
    async def get_strategy(student_id: str):
        """获取学生的教学策略建议"""
        profile = _adaptive_service.cross_engine.get_student_cross_profile(student_id)
        if "error" in profile:
            raise HTTPException(404, profile["error"])
        return {
            "student_id": student_id,
            "strategy": profile.get("recommended_strategy", {}),
            "learning_style": profile.get("learning_profile", {}).get("style_tags", []),
            "cross_metrics": profile.get("cross_subject_metrics", {}),
        }

    return router

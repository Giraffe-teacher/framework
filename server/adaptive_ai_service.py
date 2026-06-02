"""
DragonLearn Framework · Adaptive AI Teaching Service
自适应 AI 教学增强层：根据跨学科画像动态调整 AI 提示词、教学策略、出题难度

核心设计:
- 包装已有的 AI Provider，注入跨学科上下文
- 不为每个学科重新训练模型，而是通过 System Prompt 工程实现个性化
- 支持 4 种教学策略模式: challenge_mode / analogy_bridge / hardware_metaphor / scaffold_mode
"""

import json
from typing import Optional, Dict, List
from pathlib import Path

from .cross_subject_service import CrossSubjectEngine


class AdaptiveAIService:
    """自适应 AI 教学服务"""

    def __init__(self, cross_engine: CrossSubjectEngine):
        self.cross_engine = cross_engine

    # ========== 核心：构建自适应 System Prompt ==========

    def build_adaptive_system_prompt(
        self,
        student_id: str,
        base_prompt: str,
        target_subject: str,
        current_level: Optional[dict] = None,
    ) -> str:
        """
        构建注入跨学科上下文的自适应 System Prompt。
        这个 prompt 会替换/增强原有的系统提示词。
        """
        profile = self.cross_engine.get_student_cross_profile(student_id)
        if "error" in profile:
            return base_prompt  # 新学生，用默认提示词

        strategy = profile.get("recommended_strategy", {})
        style_tags = profile.get("learning_profile", {}).get("style_tags", [])
        metrics = profile.get("cross_subject_metrics", {})

        # 获取跨学科相关概念
        transfer = self.cross_engine.get_all_transfer_adjustments(
            student_id, target_subject
        )

        # 识别已掌握的关联概念（用于类比教学）
        mastered_related = []
        for concept_id, adj in transfer.get("concept_adjustments", {}).items():
            for src in adj.get("transfer_sources", []):
                if src.get("source_mastery", 0) >= 0.7:
                    mastered_related.append({
                        "target": concept_id,
                        "source": src["source_concept"],
                        "source_subject": src["source_subject"],
                        "mastery": src["source_mastery"],
                    })

        # 构建注入段
        cross_subject_block = self._build_cross_subject_block(
            strategy, style_tags, metrics, mastered_related, current_level
        )

        # 注入到基础 prompt 中（在开头插入）
        return cross_subject_block + "\n\n---\n\n" + base_prompt

    def _build_cross_subject_block(
        self,
        strategy: dict,
        style_tags: List[str],
        metrics: dict,
        mastered_related: List[dict],
        current_level: Optional[dict],
    ) -> str:
        """构建跨学科上下文块"""

        strategy_id = strategy.get("profile_id", "dual_beginner")
        strategy_name = strategy.get("strategy_name", "")
        strategy_desc = strategy.get("description", "")
        adjustments = strategy.get("adjustments", {})

        # 教学策略描述
        strategy_lines = {
            "dual_master": "该学生跨学科能力很强，可以给予更大挑战。鼓励创新解法，提出开放式工程问题，减少基础提示。",
            "python_strong": "该学生在 Python 编程方面基础扎实，但在嵌入式领域是初学者。多用 Python 概念做类比来引入嵌入式概念（例如用 Python变量 ↔ C变量、Python循环 ↔ 定时器循环、Python函数 ↔ C函数）。每个新嵌入式概念先用 Python 伪代码展示逻辑，再转换为 C 代码。",
            "embedded_strong": "该学生在嵌入式开发方面有基础，但 Python 编程较弱。用硬件/嵌入式比喻来解释 Python 抽象概念（例如用寄存器类比变量、用中断类比异常处理、用串口通信类比 HTTP 请求）。从底层原理出发引导理解高层抽象。",
            "dual_beginner": "该学生在两个学科都处于起步阶段。降低教学节奏，多用具体例子，给予更多正面鼓励。每个新概念先完整示范一次，再让学生模仿。提示可以更直接一些。",
        }

        strategy_text = strategy_lines.get(strategy_id, "")

        # 难度调整
        difficulty_instruction = ""
        diff_mod = float(adjustments.get("difficulty_modifier", 1.0))
        if diff_mod > 1.1:
            difficulty_instruction = "出题和回答时可以适当增加难度，减少直接提示。"
        elif diff_mod < 0.9:
            difficulty_instruction = "出题和回答时降低难度，提供更多中间步骤和引导。"

        # 教学风格
        teaching_style = adjustments.get("teaching_style", "")
        example_pref = adjustments.get("example_preference", "")

        # 关联概念
        related_block = ""
        if mastered_related:
            related_items = []
            for item in mastered_related[:5]:
                related_items.append(
                    f"  - 已掌握 [{item['source']}]({item['source_subject']}) 掌握度 {item['mastery']:.0%}，"
                    f"可用于类比教学 [{item['target']}]"
                )
            related_block = "**可利用的知识迁移：**\n" + "\n".join(related_items)

        # 学习风格
        style_desc = {
            "ai_dependent": "学生倾向于频繁使用 AI 求助，需要逐渐引导独立思考。先反问再给答案。",
            "independent_solver": "学生偏好独立解决问题，AI 应答以确认和微调为主，不要过度引导。",
            "balanced_learner": "学生学习风格均衡，可采用标准教学节奏。",
            "uneven_mastery": "学生对某些概念掌握特别好而对另一些特别弱，教学时注意弥补薄弱环节。",
            "fast_learner": "学生学习速度快，可以较快推进，减少重复性练习。",
            "typical_learner": "标准教学模式。",
        }

        style_text = " ".join(
            style_desc.get(tag, "") for tag in style_tags if style_desc.get(tag)
        )

        # 组装
        parts = [
            "## 跨学科自适应教学指令",
            f"**教学策略 [{strategy_name}]**：{strategy_text}",
        ]

        if difficulty_instruction:
            parts.append(f"**难度调整**：{difficulty_instruction}")
        if teaching_style:
            parts.append(f"**教学方式**：{teaching_style}")
        if example_pref:
            parts.append(f"**示例偏好**：{example_pref}")
        if style_text:
            parts.append(f"**学习风格**：{style_text}")
        if related_block:
            parts.append(related_block)

        # 当前关卡上下文
        if current_level:
            level_name = current_level.get("title", current_level.get("id", ""))
            concepts = current_level.get("concepts", [])
            parts.append(
                f"**当前关卡**: {level_name}，涉及概念: {', '.join(concepts)}"
            )

        return "\n\n".join(parts)

    # ========== 自适应问题生成 ==========

    def build_adaptive_question_context(
        self,
        student_id: str,
        target_subject: str,
        concept_id: str,
        question_type: str = "practice",
    ) -> dict:
        """
        生成自适应出题的上下文参数。
        返回难度、题型偏好、提示策略等，供 AI 出题时使用。
        """
        profile = self.cross_engine.get_student_cross_profile(student_id)
        difficulty = self.cross_engine.compute_adaptive_difficulty(
            student_id, target_subject
        )
        transfer = self.cross_engine.compute_transfer_bonus(
            student_id, target_subject, concept_id
        )

        strategy = profile.get("recommended_strategy", {})

        # 题型推荐
        question_types = []
        strategy_id = strategy.get("profile_id", "")

        if strategy_id == "dual_master":
            question_types = ["open_ended", "optimization", "debugging", "design"]
        elif strategy_id in ("python_strong", "embedded_strong"):
            question_types = ["analogy_bridge", "fill_in", "guided_practice", "debugging"]
        else:
            question_types = ["multiple_choice", "fill_in", "imitation", "guided_practice"]

        # 提示策略
        hint_strategy = "direct"
        if strategy_id == "dual_master":
            hint_strategy = "minimal_socratic"
        elif strategy_id in ("python_strong", "embedded_strong"):
            hint_strategy = "analogy_first"
        else:
            hint_strategy = "step_by_step"

        return {
            "student_id": student_id,
            "target_subject": target_subject,
            "concept_id": concept_id,
            "question_type": question_type,
            "adaptive_difficulty": difficulty,
            "transfer_bonus": transfer["transfer_bonus"],
            "adjusted_p_init": transfer["adjusted_p_init"],
            "recommended_question_types": question_types,
            "hint_strategy": hint_strategy,
            "strategy_profile": strategy_id,
            "transfer_sources": transfer.get("transfer_sources", []),
        }

    # ========== AI 回答后分析 ==========

    def analyze_ai_interaction(
        self,
        student_id: str,
        target_subject: str,
        concept_id: str,
        interaction_type: str,  # "chat", "question", "hint", "evaluation"
        student_response_correct: Optional[bool] = None,
    ) -> dict:
        """
        分析一次 AI 交互后的效果，返回教学策略微调建议。
        """
        profile = self.cross_engine.get_student_cross_profile(student_id)

        suggestions = []

        if interaction_type == "chat":
            ai_chats = profile.get("subject_details", {}).get(target_subject, {}).get("total_ai_chats", 0)
            if ai_chats > 20:
                suggestions.append({
                    "type": "reduce_ai_dependency",
                    "message": "学生 AI 对话频繁，建议下次减少直接回答，多用反问引导独立思考",
                })

        if interaction_type == "evaluation" and student_response_correct is not None:
            if student_response_correct:
                suggestions.append({
                    "type": "increase_difficulty",
                    "message": "学生回答正确，可以适当提高后续题目难度",
                })
            else:
                suggestions.append({
                    "type": "provide_scaffolding",
                    "message": "学生回答有误，下次给出更多中间步骤引导",
                })
                # 检查是否有跨学科迁移可帮助
                transfer = self.cross_engine.compute_transfer_bonus(
                    student_id, target_subject, concept_id
                )
                if transfer["transfer_bonus"] > 0.1:
                    suggestions.append({
                        "type": "use_cross_subject_analogy",
                        "message": f"可以利用跨学科技能迁移：{transfer['transfer_sources'][0]['description'] if transfer['transfer_sources'] else ''}",
                    })

        return {
            "student_id": student_id,
            "interaction_type": interaction_type,
            "suggestions": suggestions,
        }

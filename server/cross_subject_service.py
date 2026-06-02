"""
DragonLearn Framework · Cross-Subject Transfer Engine
跨学科知识迁移引擎：统一学生画像、技能迁移计算、自适应难度调整、教学策略匹配

核心功能:
1. 加载技能迁移映射表 (skill_mapping.json)
2. 计算跨学科 BKT 初始参数调整
3. 生成统一学生画像（跨所有学科）
4. 匹配最佳教学策略
5. 自适应难度调整
"""

import json
import os
from pathlib import Path
from datetime import datetime
from typing import Optional, Dict, List
from collections import defaultdict


class CrossSubjectEngine:
    """跨学科知识迁移引擎"""

    def __init__(self, data_dir: str, mapping_file: str = None):
        self.data_dir = data_dir
        self.students_dir = os.path.join(data_dir, "students")
        self.mastery_dir = os.path.join(data_dir, "mastery")

        if mapping_file is None:
            mapping_file = os.path.join(os.path.dirname(__file__), "skill_mapping.json")

        with open(mapping_file, "r", encoding="utf-8") as f:
            self.mapping = json.load(f)

        self.transfer_rules = self.mapping.get("transfer_rules", {}).get("rules", [])
        self.strategies = self.mapping.get("teaching_strategies", {}).get("profiles", [])
        self.adaptive_config = self.mapping.get("adaptive_difficulty", {})

    # ========== 学生数据加载 ==========

    def _load_student(self, student_id: str) -> Optional[dict]:
        path = os.path.join(self.students_dir, f"{student_id}.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        return None

    def _load_mastery(self, student_id: str) -> dict:
        path = os.path.join(self.mastery_dir, f"{student_id}.json")
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        return {}

    # ========== 跨学科掌握度聚合 ==========

    def get_student_cross_profile(self, student_id: str) -> dict:
        """获取学生在所有学科的统一画像"""
        student = self._load_student(student_id)
        mastery = self._load_mastery(student_id)

        if not student:
            return {"student_id": student_id, "error": "学生不存在"}

        # 按学科聚合掌握度
        subject_mastery = defaultdict(dict)

        for concept_id, data in mastery.items():
            m = data.get("mastery", 0)
            # 从 concept_id 推断所属学科（通过 skills_mapping 中的规则反查）
            subject = self._infer_subject(concept_id)
            subject_mastery[subject][concept_id] = {
                "mastery": round(m, 4),
                "last_updated": data.get("last_updated"),
                "history_count": len(data.get("history", [])),
            }

        # 计算各学科综合掌握度
        subject_scores = {}
        for subj, concepts in subject_mastery.items():
            if concepts:
                subject_scores[subj] = round(
                    sum(c["mastery"] for c in concepts.values()) / len(concepts), 4
                )
            else:
                subject_scores[subj] = 0.0

        # 计算跨学科综合指标
        all_scores = list(subject_scores.values())
        cross_avg = round(sum(all_scores) / max(len(all_scores), 1), 4)
        cross_max = max(all_scores) if all_scores else 0
        cross_min = min(all_scores) if all_scores else 0

        # 学习速率评估（基于进度完成速度）
        learning_speed = self._estimate_learning_speed(student)

        # 错误恢复能力
        error_resilience = self._estimate_error_resilience(student_id)

        # 学习风格标签
        style_tags = self._infer_learning_style(student, mastery)

        # 匹配教学策略
        strategy = self._match_strategy(subject_scores)

        return {
            "student_id": student_id,
            "name": student.get("name", ""),
            "generated_at": datetime.now().isoformat(),

            "subject_mastery": {
                subj: {
                    "score": score,
                    "concepts": subject_mastery.get(subj, {}),
                }
                for subj, score in subject_scores.items()
            },

            "cross_subject_metrics": {
                "average_mastery": cross_avg,
                "max_mastery": cross_max,
                "min_mastery": cross_min,
                "mastery_gap": round(cross_max - cross_min, 4),
                "subjects_count": len(subject_scores),
            },

            "learning_profile": {
                "learning_speed": learning_speed,
                "error_resilience": error_resilience,
                "style_tags": style_tags,
            },

            "recommended_strategy": strategy,

            "subject_details": {
                subj: {
                    "total_levels": student.get("progress", {}).get(f"{subj}_levels_total", 0),
                    "completed_levels": sum(
                        1 for k, v in student.get("progress", {}).items()
                        if v.get("status") == "completed"
                    ),
                    "total_attempts": student.get("total_code_runs", 0),
                    "total_ai_chats": student.get("total_ai_chats", 0),
                    "achievements": len(student.get("achievements", [])),
                }
                for subj in subject_scores
            },
        }

    def _infer_subject(self, concept_id: str) -> str:
        """根据 concept_id 推断学科"""
        python_concepts = {
            "py_basics", "data_structures", "control_flow", "file_io",
            "data_processing", "functions", "api_network", "iot_integration", "automation",
        }
        embedded_concepts = {
            "gpio_basics", "pwm_control", "sensor_read", "timer_interrupt",
            "uart_comm", "control_algorithm", "system_integration",
        }
        if concept_id in python_concepts:
            return "python-data"
        if concept_id in embedded_concepts:
            return "embedded-stm32"
        return "unknown"

    def _estimate_learning_speed(self, student: dict) -> str:
        """评估学习速率"""
        progress = student.get("progress", {})
        completed = [
            v for v in progress.values()
            if v.get("status") == "completed" and v.get("attempts", 0) > 0
        ]
        if not completed:
            return "unknown"

        avg_attempts = sum(v.get("attempts", 1) for v in completed) / len(completed)

        if avg_attempts <= 1.5:
            return "fast"
        elif avg_attempts <= 3:
            return "normal"
        else:
            return "slow"

    def _estimate_error_resilience(self, student_id: str) -> float:
        """通过事件流估算错误恢复能力：修正后成功的比例"""
        events_file = os.path.join(self.data_dir, "events.jsonl")
        if not os.path.exists(events_file):
            return 0.5

        errors = []
        fixes = []
        with open(events_file, "r", encoding="utf-8") as f:
            for line in f:
                try:
                    e = json.loads(line.strip())
                except json.JSONDecodeError:
                    continue
                if e.get("student_id") != student_id:
                    continue
                if e.get("event_type") == "code_error":
                    errors.append(e)
                elif e.get("event_type") == "code_submit":
                    data = e.get("data", {})
                    if data.get("passed"):
                        fixes.append(e)

        if not errors:
            return 0.8  # 很少犯错 = 高恢复力
        return round(len(fixes) / max(len(errors), 1), 4)

    def _infer_learning_style(self, student: dict, mastery: dict) -> List[str]:
        """推断学习风格标签"""
        tags = []

        # 根据 AI 求助频率判断
        ai_chats = student.get("total_ai_chats", 0)
        code_runs = student.get("total_code_runs", 1)
        ai_ratio = ai_chats / max(code_runs, 1)

        if ai_ratio > 0.5:
            tags.append("ai_dependent")
        elif ai_ratio < 0.1:
            tags.append("independent_solver")

        # 根据掌握度分布判断
        values = [d.get("mastery", 0) for d in mastery.values()]
        if values:
            avg = sum(values) / len(values)
            variance = sum((v - avg) ** 2 for v in values) / len(values)
            if variance < 0.05 and avg > 0.7:
                tags.append("balanced_learner")
            elif variance > 0.1:
                tags.append("uneven_mastery")

        # 根据完成模式判断
        completed = [
            v for v in student.get("progress", {}).values()
            if v.get("status") == "completed"
        ]
        if len(completed) >= 3:
            first_attempts = [
                v for v in completed if v.get("attempts", 0) <= 1
            ]
            if len(first_attempts) / len(completed) > 0.7:
                tags.append("fast_learner")

        if not tags:
            tags.append("typical_learner")

        return tags

    # ========== 教学策略匹配 ==========

    def _match_strategy(self, subject_scores: dict) -> dict:
        """根据跨学科掌握度匹配最佳教学策略"""
        py_score = subject_scores.get("python-data", 0)
        emb_score = subject_scores.get("embedded-stm32", 0)

        profile_id = None
        if py_score > 0.8 and emb_score > 0.8:
            profile_id = "dual_master"
        elif py_score > 0.7 and emb_score < 0.4:
            profile_id = "python_strong"
        elif emb_score > 0.7 and py_score < 0.4:
            profile_id = "embedded_strong"
        else:
            profile_id = "dual_beginner"

        strategy = next(
            (s for s in self.strategies if s["id"] == profile_id),
            self.strategies[-1] if self.strategies else {},
        )

        return {
            "profile_id": profile_id,
            "strategy_name": strategy.get("strategy", "unknown"),
            "description": strategy.get("description", ""),
            "adjustments": strategy.get("adjustments", {}),
        }

    # ========== BKT 跨学科先验调整 ==========

    def compute_transfer_bonus(
        self, student_id: str, target_subject: str, target_concept: str
    ) -> dict:
        """计算目标概念的跨学科 BKT 先验加成"""
        mastery = self._load_mastery(student_id)

        # 查找与目标概念相关的所有迁移规则
        relevant_rules = [
            r for r in self.transfer_rules
            if r["target_subject"] == target_subject
            and r["target_concept"] == target_concept
        ]

        bonuses = []
        total_bonus = 0.0

        for rule in relevant_rules:
            source_concept = rule["source_concept"]
            source_mastery = mastery.get(source_concept, {}).get("mastery", 0)

            if source_mastery >= rule.get("threshold", 0.5):
                bonus = source_mastery * rule["transfer_coefficient"]
                total_bonus += bonus
                bonuses.append({
                    "rule_id": rule["id"],
                    "source_subject": rule["source_subject"],
                    "source_concept": source_concept,
                    "source_mastery": round(source_mastery, 4),
                    "similarity": rule["similarity"],
                    "transfer_bonus": round(bonus, 4),
                    "description": rule["description"],
                })

        # 合并多个来源的加成（使用加权平均避免溢出）
        if len(bonuses) > 1:
            weights = [b["similarity"] for b in bonuses]
            total_weight = sum(weights)
            total_bonus = sum(b["transfer_bonus"] * b["similarity"] for b in bonuses) / total_weight

        total_bonus = min(total_bonus, 0.5)  # 最多加成 0.5

        return {
            "target_subject": target_subject,
            "target_concept": target_concept,
            "base_p_init": 0.3,
            "transfer_bonus": round(total_bonus, 4),
            "adjusted_p_init": round(0.3 + total_bonus, 4),
            "transfer_sources": bonuses,
        }

    def get_all_transfer_adjustments(
        self, student_id: str, target_subject: str
    ) -> dict:
        """获取学生在目标学科所有概念的跨学科先验调整"""
        all_concepts = set(
            r["target_concept"] for r in self.transfer_rules
            if r["target_subject"] == target_subject
        )

        adjustments = {}
        for concept_id in all_concepts:
            adjustments[concept_id] = self.compute_transfer_bonus(
                student_id, target_subject, concept_id
            )

        # 计算整体迁移强度
        total_bonus = sum(a["transfer_bonus"] for a in adjustments.values())
        avg_bonus = total_bonus / max(len(adjustments), 1)

        return {
            "student_id": student_id,
            "target_subject": target_subject,
            "overall_transfer_strength": round(avg_bonus, 4),
            "concept_adjustments": adjustments,
        }

    # ========== 自适应难度计算 ==========

    def compute_adaptive_difficulty(
        self, student_id: str, subject_id: str, base_difficulty: float = 1.0
    ) -> dict:
        """计算自适应难度系数"""
        profile = self.get_student_cross_profile(student_id)
        if "error" in profile:
            return {"modifier": 1.0, "error": "学生不存在"}

        metrics = profile.get("cross_subject_metrics", {})
        learning = profile.get("learning_profile", {})

        cross_avg = metrics.get("average_mastery", 0)
        target_mastery = profile.get("subject_mastery", {}).get(subject_id, {}).get("score", 0)

        speed_map = {"fast": 0.3, "normal": 0.2, "slow": 0.1, "unknown": 0.2}
        learning_speed_score = speed_map.get(learning.get("learning_speed", "normal"), 0.2)

        error_resilience = learning.get("error_resilience", 0.5)

        factors = self.adaptive_config.get("factors", {})
        modifier = (
            factors.get("cross_subject_mastery_avg", {}).get("weight", 0.3) * cross_avg +
            factors.get("target_subject_mastery", {}).get("weight", 0.4) * target_mastery +
            factors.get("learning_speed", {}).get("weight", 0.2) * learning_speed_score +
            factors.get("error_resilience", {}).get("weight", 0.1) * error_resilience
        )

        # 掌握度越高 → 难度越高，掌握度越低 → 难度越低
        modifier = 1.0 + (modifier - 0.5) * 2

        modifier_range = self.adaptive_config.get("modifier_range", [0.5, 1.5])
        modifier = max(modifier_range[0], min(modifier_range[1], modifier))

        return {
            "student_id": student_id,
            "subject_id": subject_id,
            "base_difficulty": base_difficulty,
            "adaptive_modifier": round(modifier, 4),
            "adjusted_difficulty": round(base_difficulty * modifier, 2),
            "breakdown": {
                "cross_subject_avg": round(cross_avg, 4),
                "target_subject_mastery": round(target_mastery, 4),
                "learning_speed": learning.get("learning_speed", "unknown"),
                "error_resilience": round(error_resilience, 4),
            },
        }

    # ========== 跨学科学习路径推荐 ==========

    def recommend_cross_subject_path(self, student_id: str) -> dict:
        """推荐跨学科学习路径：根据学生在所有学科的表现，推荐下一步该学什么"""
        profile = self.get_student_cross_profile(student_id)
        if "error" in profile:
            return {"error": "学生不存在"}

        subject_scores = profile.get("subject_mastery", {})
        strategy = profile.get("recommended_strategy", {})

        # 找最弱学科优先补强
        weakest_subject = min(
            subject_scores.items(),
            key=lambda x: x[1].get("score", 0),
            default=(None, {"score": 0}),
        )

        # 找最强学科中未掌握的概念
        strongest_subject = max(
            subject_scores.items(),
            key=lambda x: x[1].get("score", 0),
            default=(None, {"score": 0}),
        )

        recommendations = []

        # 弱项优先
        if weakest_subject[1].get("score", 1.0) < 0.6:
            weak_concepts = weakest_subject[1].get("concepts", {})
            low_concepts = [
                {"subject": weakest_subject[0], "concept_id": cid, "mastery": cd["mastery"]}
                for cid, cd in weak_concepts.items()
                if cd["mastery"] < 0.6
            ]
            low_concepts.sort(key=lambda x: x["mastery"])
            recommendations.extend(low_concepts[:3])

        # 利用迁移优势：推荐与已掌握概念关联的新概念
        mastery = self._load_mastery(student_id)
        mastered = [
            cid for cid, data in mastery.items()
            if data.get("mastery", 0) >= 0.7
        ]

        for rule in self.transfer_rules:
            if rule["source_concept"] in mastered:
                target_m = mastery.get(rule["target_concept"], {}).get("mastery", 0)
                if target_m < 0.5:
                    recommendations.append({
                        "subject": rule["target_subject"],
                        "concept_id": rule["target_concept"],
                        "mastery": target_m,
                        "reason": f"基于你在 {rule['source_concept']}({rule['source_subject']}) 的掌握，建议学习相关概念",
                        "transfer_strength": rule["similarity"],
                    })

        # 去重
        seen = set()
        unique_recs = []
        for r in recommendations:
            key = f"{r.get('subject', '')}_{r['concept_id']}"
            if key not in seen:
                seen.add(key)
                unique_recs.append(r)

        return {
            "student_id": student_id,
            "strategy": strategy["strategy_name"],
            "weakest_subject": weakest_subject[0],
            "strongest_subject": strongest_subject[0],
            "recommendations": unique_recs[:5],
        }

"""
DragonLearn Framework · AI Provider
统一的多 AI 提供商接口 — DeepSeek API / Ollama 本地 / OpenAI 兼容
"""

import json
import httpx
from fastapi import APIRouter, Request
from pydantic import BaseModel
from typing import Optional


class ChatRequest(BaseModel):
    message: str
    current_scenario: Optional[str] = None
    current_code: str = ""
    chat_history: list = []
    # Python AI game 兼容字段
    current_mission: Optional[dict] = None
    player_level: int = 1
    player_rank: str = "见习"
    mission_context: Optional[dict] = None


class EvaluateRequest(BaseModel):
    code: str
    scenario_id: str = ""
    mission: Optional[dict] = None
    criteria: Optional[dict] = None
    execution_result: Optional[dict] = None
    player_level: int = 1


class AnalyzeCodeRequest(BaseModel):
    code: str
    mission: Optional[dict] = None
    player_level: int = 1
    player_rank: str = "见习"
    error_history: list = []


class GenerateRequest(BaseModel):
    topic: Optional[str] = None
    knowledge_point: Optional[str] = None
    scene: Optional[str] = None
    difficulty: int = 1
    player_profile: Optional[dict] = None


def create_ai_router(ai_config: dict, manifest: dict) -> APIRouter:
    """创建 AI 路由，根据 manifest 中的 ai 配置和 ai_config 构建"""
    router = APIRouter()
    
    deepseek_api_key = ai_config.get("deepseek_api_key", "")
    deepseek_model = ai_config.get("deepseek_model", "deepseek-chat")
    deepseek_base_url = ai_config.get("deepseek_base_url", "https://api.deepseek.com")
    local_model = ai_config.get("local_model", "qwen3.5:9b")
    use_local = ai_config.get("use_local", False)
    
    # 从 manifest 获取提示词（学科可覆盖）
    ai_manifest = manifest.get("ai", {})
    mentor_prompt = ai_manifest.get("mentor_prompt", "")
    evaluator_prompt = ai_manifest.get("evaluator_prompt", "")
    
    # ========== AI 调用函数 ==========
    async def call_deepseek(messages: list, temperature: float = 0.7, max_tokens: int = 2048) -> str:
        if not deepseek_api_key:
            raise ValueError("DeepSeek API Key not configured")
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(
                f"{deepseek_base_url}/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {deepseek_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": deepseek_model,
                    "messages": messages,
                    "temperature": temperature,
                    "max_tokens": max_tokens,
                },
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"]

    async def call_ollama(messages: list, temperature: float = 0.7, max_tokens: int = 2048) -> str:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(
                "http://localhost:11434/api/chat",
                json={
                    "model": local_model,
                    "messages": messages,
                    "stream": False,
                    "options": {"temperature": temperature, "num_predict": max_tokens},
                },
            )
            resp.raise_for_status()
            return resp.json()["message"]["content"]

    async def call_ai(messages: list, temperature: float = 0.7, max_tokens: int = 2048) -> tuple:
        """统一 AI 调用，返回 (reply, model_name)"""
        if use_local:
            try:
                reply = await call_ollama(messages, temperature, max_tokens)
                return reply, local_model
            except Exception as e:
                print(f"[AI] 本地模型不可用: {e}, 回退 DeepSeek")
        
        try:
            reply = await call_deepseek(messages, temperature, max_tokens)
            return reply, deepseek_model
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"AI 服务不可用: {str(e)}")

    def _build_system_prompt(template: str, req, extra: str = "") -> str:
        """构建系统提示词"""
        if template:
            return template
        
        # 默认通用导师提示词
        plugin_name = manifest.get("name", "DragonLearn")
        code_lang = manifest.get("code_language", "未知")
        
        return f"""你是 {plugin_name} 的 AI 导师。
教学原则：你是引导者不是代劳者，从思路提示开始，不给完整代码。
编程语言：{code_lang}
当前学生等级：{getattr(req, 'player_rank', '见习')} Lv.{getattr(req, 'player_level', 1)}
{extra}"""

    def _parse_json_reply(reply: str) -> dict:
        """从 AI 回复中提取 JSON"""
        try:
            if "```json" in reply:
                json_str = reply.split("```json")[1].split("```")[0].strip()
            elif "```" in reply:
                json_str = reply.split("```")[1].split("```")[0].strip()
            else:
                json_str = reply
            return json.loads(json_str)
        except (json.JSONDecodeError, IndexError):
            return {"raw": reply}

    # ========== 路由 ==========
    
    @router.post("/api/chat")
    async def ai_chat(req: ChatRequest):
        """AI 导师对话"""
        context = ""
        if req.current_scenario:
            context += f"\n当前场景：{req.current_scenario}"
        if req.current_mission:
            m = req.current_mission
            context += f"\n当前任务：{m.get('title', '无')}\n知识点：{m.get('knowledgePoint', '未知')}"
        
        code_info = ""
        if req.current_code:
            code_info = f"\n学生当前代码：\n```{manifest.get('code_language', '')}\n{req.current_code[:2000]}\n```"
        
        system = _build_system_prompt(mentor_prompt, req, context)
        
        messages = [{"role": "system", "content": system}]
        for h in req.chat_history[-8:]:
            messages.append({"role": h.get("role", "user"), "content": h.get("content", "")})
        messages.append({"role": "user", "content": req.message + code_info})
        
        reply, model = await call_ai(messages, temperature=0.8, max_tokens=2048)
        return {"reply": reply, "model": model}

    @router.post("/api/evaluate")
    async def evaluate_code(req: EvaluateRequest):
        """代码评价"""
        code_lang = manifest.get("code_language", "python")
        
        eval_prompt = evaluator_prompt or f"""你是代码评审专家。从三个维度评价学生 {code_lang} 代码：
1. 功能正确性（50%）
2. 逻辑完整性（30%）
3. 代码规范（20%）
输出 JSON：{{"total_score":85,"dimensions":{{"correctness":{{"score":90,"comment":""}},"logic":{{}},"style":{{}}}},"feedback":"评语"}}"""
        
        mission_info = ""
        if req.mission:
            mission_info = f"\n任务：{req.mission.get('title', '')}\n验收标准：{json.dumps(req.mission.get('acceptanceCriteria', []), ensure_ascii=False)}"
        
        exec_info = ""
        if req.execution_result:
            exec_info = f"\n运行结果：{json.dumps(req.execution_result, ensure_ascii=False)[:500]}"
        
        messages = [
            {"role": "system", "content": eval_prompt + mission_info + exec_info},
            {"role": "user", "content": f"```{code_lang}\n{req.code}\n```"},
        ]
        
        reply, model = await call_ai(messages, temperature=0.4, max_tokens=1024)
        result = _parse_json_reply(reply)
        result.setdefault("total_score", 80)
        result.setdefault("feedback", reply[:300])
        result["model"] = model
        return result

    @router.post("/api/analyze-code")
    async def analyze_code(req: AnalyzeCodeRequest):
        """代码分析（Python AI game 兼容）"""
        code_lang = manifest.get("code_language", "python")
        
        system = f"""你是代码分析模块。分析学生的 {code_lang} 代码。
1. 识别语法错误（定位行号和错误类型）
2. 识别逻辑错误
3. 根据学生等级决定反馈深度
输出 JSON：{{"errors": [], "suggestions": [], "modified_code": "", "explanation": ""}}"""
        
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": f"```{code_lang}\n{req.code}\n```"},
        ]
        
        reply, model = await call_ai(messages, temperature=0.3, max_tokens=4096)
        result = _parse_json_reply(reply)
        result.setdefault("errors", [])
        result.setdefault("suggestions", [{"message": reply[:200]}])
        result["model"] = model
        return result

    @router.post("/api/generate-scenario")
    async def generate_scenario(req: GenerateRequest):
        """AI 生成新教学场景"""
        code_lang = manifest.get("code_language", "python")
        topic = req.topic or req.knowledge_point or "基础编程"
        
        system = f"""你是教学场景设计专家。基于 {code_lang}，设计一个教学关卡。
知识点：{topic}，难度：{req.difficulty}/5。
输出 JSON：{{"name":"场景名","description":"描述","hardwareMap":{{}},"missionPrompt":"代码模板"}}"""
        
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": f"设计一个 {topic} 场景"},
        ]
        
        reply, model = await call_ai(messages, temperature=0.8, max_tokens=2048)
        result = _parse_json_reply(reply)
        result.setdefault("name", f"{topic} 场景")
        result.setdefault("description", reply[:200])
        result["model"] = model
        return result

    @router.post("/api/generate-level")
    async def generate_level(req: GenerateRequest):
        """AI 生成关卡（Python AI game 兼容）"""
        code_lang = manifest.get("code_language", "python")
        kp = req.knowledge_point or req.topic or "基础"
        scene = req.scene or "default"
        
        system = f"""你是关卡生成模块。为 {code_lang} 教学生成关卡。
知识点：{kp}，场景：{scene}，难度：{req.difficulty}/5。
输出 JSON：{{"mission_title":"...","story_background":"...","scene":"...","sensors":[],"dataset":"...","acceptance_criteria":[],"hints":{{}}}}"""
        
        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": f"生成 {kp} 关卡"},
        ]
        
        reply, model = await call_ai(messages, temperature=0.7, max_tokens=4096)
        result = _parse_json_reply(reply)
        result.setdefault("mission_title", f"{kp} 数据处理")
        result["model"] = model
        return result

    return router

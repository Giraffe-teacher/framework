"""
DragonLearn Framework · FastAPI App Factory
统一的后端应用 — 通过加载不同插件 manifest 支持多学科

用法:
    from framework.server.app import create_app
    app = create_app(
        plugin_dir="../plugins/embedded-stm32",
        server_port=8766,
        ai_config={...},
    )
"""

import json
import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware


def load_manifest(plugin_dir: str) -> dict:
    """加载插件的 manifest.json"""
    manifest_path = Path(plugin_dir) / "manifest.json"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Plugin manifest not found: {manifest_path}")
    with open(manifest_path, "r", encoding="utf-8") as f:
        return json.load(f)


def create_app(
    plugin_dir: str,
    server_port: int = 8765,
    ai_config: dict = None,
    data_dir: str = None,
    extra_routes: list = None,
) -> FastAPI:
    """
    创建 DragonLearn 应用实例。
    
    参数:
        plugin_dir: 插件目录路径（包含 manifest.json）
        server_port: 服务端口
        ai_config: AI 配置 {
            "deepseek_api_key": "...",
            "deepseek_model": "deepseek-chat",
            "deepseek_base_url": "https://api.deepseek.com",
            "local_model": "qwen3.5:9b",
            "use_local": True,
        }
        data_dir: 数据存储目录（默认为 plugin_dir/server/data）
        extra_routes: 额外的路由注册函数列表
    """
    # 加载插件 manifest
    manifest = load_manifest(plugin_dir)
    plugin_id = manifest.get("id", "unknown")
    plugin_name = manifest.get("name", "DragonLearn")
    
    # 创建 FastAPI 应用
    app = FastAPI(
        title=f"{plugin_name} · DragonLearn",
        version=manifest.get("version", "1.0.0"),
        description=f"DragonLearn Framework · {plugin_name}",
    )
    
    # CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # 数据目录
    if data_dir is None:
        data_dir = str(Path(plugin_dir) / "server" / "data")
    Path(data_dir).mkdir(parents=True, exist_ok=True)
    
    # AI 配置
    ai_cfg = ai_config or {}
    ai_cfg.setdefault("deepseek_api_key", os.getenv("DEEPSEEK_API_KEY", ""))
    ai_cfg.setdefault("deepseek_model", os.getenv("DEEPSEEK_MODEL", "deepseek-chat"))
    ai_cfg.setdefault("deepseek_base_url", "https://api.deepseek.com")
    ai_cfg.setdefault("local_model", "qwen3.5:9b")
    ai_cfg.setdefault("use_local", os.getenv("USE_LOCAL_MODEL", "0") == "1")
    
    # 存储到 app state（各路由模块可访问）
    app.state.manifest = manifest
    app.state.data_dir = data_dir
    app.state.ai_config = ai_cfg
    
    # ========== 注册路由模块 ==========
    from framework.server.student_service import create_student_router
    from framework.server.analytics import create_analytics_router
    from framework.server.knowledge_service import create_knowledge_router
    from framework.server.teacher_service import create_teacher_router
    from framework.server.ai_provider import create_ai_router
    from framework.server.cross_subject_router import create_cross_subject_router
    from framework.server.adaptive_ai_router import create_adaptive_ai_router
    from framework.server.cross_subject_service import CrossSubjectEngine

    # 跨学科迁移引擎（单例，共享给 adaptive AI）
    cross_engine = CrossSubjectEngine(data_dir)

    app.include_router(create_student_router(data_dir), tags=["学生"])
    app.include_router(create_analytics_router(data_dir), tags=["学习分析"])
    app.include_router(create_knowledge_router(data_dir, plugin_dir), tags=["知识图谱"])
    app.include_router(create_teacher_router(data_dir), tags=["教师看板"])
    app.include_router(create_ai_router(ai_cfg, manifest), tags=["AI"])
    app.include_router(create_cross_subject_router(data_dir), tags=["跨学科"])
    app.include_router(create_adaptive_ai_router(cross_engine), tags=["自适应AI"])
    
    # 额外路由（学科特有）
    if extra_routes:
        for route_fn in extra_routes:
            route_fn(app)
    
    # ========== 健康检查 ==========
    @app.get("/api/health")
    async def health():
        return {
            "status": "ok",
            "plugin": plugin_id,
            "plugin_name": plugin_name,
            "version": manifest.get("version", "1.0.0"),
            "model": ai_cfg.get("local_model") if ai_cfg.get("use_local") else ai_cfg.get("deepseek_model"),
        }
    
    # ========== 启动事件 ==========
    @app.on_event("startup")
    async def on_startup():
        # 确保数据文件存在
        for fname in ["students.json", "progress.json", "results.json",
                      "learning_events.json", "mission_attempts.json",
                      "ai_interactions.json", "knowledge_states.json"]:
            fpath = Path(data_dir) / fname
            if not fpath.exists():
                fpath.write_text("[]", encoding="utf-8")
        
        print(f"\n{'='*50}")
        print(f"  {plugin_name}")
        print(f"  Plugin: {plugin_id} v{manifest.get('version', '1.0.0')}")
        print(f"  Port: {server_port}")
        ai_label = ai_cfg.get("local_model") if ai_cfg.get("use_local") else ai_cfg.get("deepseek_model")
        print(f"  AI: {ai_label}")
        print(f"  Data: {data_dir}")
        print(f"{'='*50}\n")
    
    return app


def run_app(
    plugin_dir: str,
    server_port: int = 8765,
    host: str = "0.0.0.0",
    ai_config: dict = None,
    **kwargs,
):
    """创建并运行应用（用于 if __name__ == '__main__'）"""
    import uvicorn
    app = create_app(plugin_dir, server_port, ai_config, **kwargs)
    uvicorn.run(app, host=host, port=server_port)

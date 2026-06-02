"""
DragonLearn Framework - 统一游戏化AI教学框架
核心 + 插件架构，支持 Python / 嵌入式 / 可扩展学科
v2.0: 新增跨学科自适应教学系统

用法：
    from server.app import create_app
    app = create_app(plugin_dir="./plugins/python-ai-game")

启动：
    uvicorn server.app:create_app --factory --reload
"""

__version__ = "2.0.0"
__author__ = "CCIT DragonLearn Team"
